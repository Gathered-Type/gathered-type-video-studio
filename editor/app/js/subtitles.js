import { openGuidedRoute, stepGuide } from './wizard.js';
import { api } from './api.js';
import { classifyFillers, normalizeFillerPhrase, suggestFillers } from './subtitle-fillers.js';
import { canonicalFillerLanguage, captionModes, isSubtitleLanguage, styles, subtitleLanguageForMode, subtitleLanguageLabel, subtitleLanguageOptions } from './subtitle-options.js';
import { confirmDialog, fill, h, icon, logoMark, spinner, toast } from './ui.js';

const base = '/api/subtitles';
const route = '#/subtitles';
const statuses = { ready: 'Ready', running: 'Processing', done: 'Exported', error: 'Needs attention' };
const wordPageSize = 40;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const profile = (options, code) => options.find(([value]) => value === code);
const optionsFor = options => options.map(([value, label]) => h('option', { value }, label));
const resultDownload = (url, label) =>
  h('a.btn', { href: `${url}${url.includes('?') ? '&' : '?'}download=1`, download: true }, icon('download'), label);

function statusBadge(status) {
  const tone = { ready: '', running: '.warn', done: '.ok', error: '.bad' }[status] || '';
  return h('span.chip' + tone, statuses[status] || status);
}

export function mountSubtitles(root, id, guided = false) {
  document.title = 'Subtitles · Gladframe';
  let active = true, pollTimer, project, result, transcript, draft, wordPage = 0, versions = [], sourcePreview = false;
  let busy = false, pendingEdits = false, removedWord;
  let showFillerTimings = false, expandedWord, fillerSettingsLanguage;
  let fillerRows = [], fillerTimingButton;
  const fillerLists = new Map();
  const url = id && `${base}/${encodeURIComponent(id)}`;
  const historyList = h('div.sub-history-list');
  const work = h('div.sub-work', { 'aria-busy': Boolean(id) });
  const browse = h('a.sub-back', { href: '#/' }, icon('back'), 'Videos');
  const newProject = h('a.btn', { href: route }, icon('plus'), 'New subtitle project');

  const guide = guided && stepGuide([
    ['Choose your recording', 'Select a video with someone speaking, then choose Upload video.'],
    ['Generate captions', 'Choose the spoken language and a style. Standard runs on this computer. Then choose Generate subtitles.'],
    ['Review and download', 'Play the captioned video and check the words. Render again after corrections, then download the MP4 or the SRT subtitle file.'],
  ], { start: id ? 1 : 0 });
  const heading = h('h1', { tabindex: -1 }, 'Subtitles');
  root.append(h('div.home.subtitles',
    h('header.top', browse, h('div.sep'), logoMark(), h('span.brand', 'Gladframe')),
    h('main.sub-scroll',
      h('div.sub-layout',
        h('header.sub-heading',
          h('div', heading, h('p.muted', 'Turn speech in a video into styled subtitles.')),
          id && newProject),
        h('section.sub-workspace', { 'aria-label': 'Subtitle workspace' }, guide && guide.box, work),
        h('aside.sub-history', { 'aria-labelledby': 'sub-history-title' },
          h('h2#sub-history-title', 'Subtitle projects'), historyList)))));
  heading.focus({ preventScroll: true });

  async function loadHistory() {
    try {
      const projects = await api.get(base);
      if (!active) return;
      fill(historyList, projects.length ? projects.map(item =>
        h('a.sub-history-entry', { href: `${route}/${item.id}`, 'aria-current': item.id === id ? 'page' : null },
          h('span.sub-history-name', { title: item.name, dir: 'auto' }, item.name),
          statusBadge(item.status))) : h('p.muted', 'No videos uploaded yet.'));
    } catch (error) {
      if (active) fill(historyList, h('p.hint.bad', error.message),
        h('button.sm', { onclick: loadHistory }, 'Reload projects'));
    }
  }
  fill(historyList, h('p.muted', 'Loading projects…'));
  loadHistory();

  const cleanup = () => { active = false; clearTimeout(pollTimer); removeEventListener('beforeunload', warnOnReload); };
  cleanup.canLeave = () => !pendingEdits || window.confirm('Leave this project and discard unrendered transcript edits?');
  function warnOnReload(event) {
    if (!pendingEdits) return;
    event.preventDefault();
    event.returnValue = '';
  }
  addEventListener('beforeunload', warnOnReload);

  if (!id) {
    const file = h('input#sub-file', { type: 'file', accept: 'video/*,.mkv,.mov,.mp4,.m4v,.webm,.avi', required: true });
    const uploadButton = h('button.primary', { type: 'submit' }, icon('upload'), 'Upload video');
    const uploadStatus = h('p.hint', { role: 'status' });
    const form = h('form.sub-upload', { onsubmit: async event => {
      event.preventDefault();
      const value = file.files[0];
      if (!value || busy) return;
      busy = file.disabled = uploadButton.disabled = true;
      uploadStatus.className = 'hint';
      fill(uploadStatus, 'Uploading video…');
      try {
        const body = value.slice(0, value.size, 'application/octet-stream');
        const uploaded = await api.upload(`${base}/upload?name=${encodeURIComponent(value.name)}`, body);
        if (active) {
          const destination = `${route}/${uploaded.id}`;
          if (guide && !guide.box.hidden) openGuidedRoute(destination);
          else location.hash = destination;
        }
      } catch (error) {
        if (active) {
          uploadStatus.className = 'hint bad';
          fill(uploadStatus, error.message);
          busy = file.disabled = uploadButton.disabled = false;
        }
      }
    } },
    h('div.sub-upload-mark', { 'aria-hidden': 'true' }, icon('captions')),
    h('div', h('h2', 'Start with a video'),
      h('p.muted', 'Choose a local video with spoken audio.')),
    h('label.field', { for: 'sub-file' }, 'Video file', file),
    h('div.row.wrap', uploadButton, uploadStatus));
    fill(work, form);
    return cleanup;
  }

  const state = h('div.sub-status', { role: 'status' });
  const requestError = h('p.hint.bad', { role: 'alert', hidden: true });
  const previewError = h('p.hint.bad', { role: 'status', hidden: true });
  const player = h('video.player', {
    controls: true, playsinline: true, preload: 'metadata', 'aria-label': 'Video preview',
    onerror: () => {
      previewError.hidden = false;
      fill(previewError, 'This video could not play in your browser.');
    },
  });
  const playerHeading = h('h2', 'Source video');
  const playheadNotice = h('p.hint', { role: 'status', hidden: true });
  const currentWord = h('button.sm', { type: 'button', hidden: true, onclick: () => {
    const ms = player.currentTime * 1000;
    const index = draft.words.findLastIndex(word => word.startMs <= ms && ms < word.endMs);
    playheadNotice.hidden = index >= 0;
    if (index < 0) {
      fill(playheadNotice, 'No transcript word at this point in the video.');
      return;
    }
    player.pause();
    focusWord(index, '.sub-filler-tag');
  } }, 'Go to current word');
  const switchPreview = h('button.sm', { hidden: true, onclick: () => {
    sourcePreview = !sourcePreview;
    drawPreview();
  } }, 'View source');
  const exportLinks = h('div.row.wrap');
  const versionPicker = h('select#sub-version', { onchange: () => {
    result = versions.find(version => version.id === versionPicker.value);
    sourcePreview = false;
    drawPreview();
    drawTranscript();
    updateControls();
  } });
  const versionField = h('label.field.sub-version', { hidden: true, for: 'sub-version' }, 'Export version', versionPicker);
  let languageBackend;
  const rememberedLanguages = new Map();
  const language = h('select#sub-language', { onchange: () => {
    rememberedLanguages.set(languageBackend, language.value);
    updateControls();
  }, 'aria-describedby': 'sub-detection' });
  const style = h('select#sub-style', { onchange: updateControls, 'aria-describedby': 'sub-style-hint' }, optionsFor(styles));
  const captionMode = h('select#sub-mode', { onchange: () => {
    showLanguages(language.value);
    updateControls();
  }, 'aria-describedby': 'sub-mode-hint' }, optionsFor(captionModes));
  const styleHint = h('p.hint#sub-style-hint');
  const detection = h('p.hint#sub-detection');
  const modeHint = h('p.hint#sub-mode-hint', { 'aria-live': 'polite' });
  const generate = h('button.primary', { type: 'submit' });
  const remove = h('button.ghost.danger.sm', { type: 'button', onclick: async () => {
    const confirmed = await confirmDialog('Delete subtitle project?',
      `This permanently deletes the uploaded copy of “${project.name}” and all exports saved in this project.`, 'Delete project', true);
    if (!confirmed || !active || busy || project.status === 'running') return;
    busy = true;
    showError(null);
    updateControls();
    try {
      await api.del(url);
      if (active) {
        pendingEdits = false;
        location.hash = route;
        toast('Subtitle project deleted.', { type: 'ok' });
      }
    } catch (error) {
      if (active) showError(error);
    } finally {
      busy = false;
      if (active) updateControls();
    }
  } }, icon('trash'), 'Delete project');
  const transcriptBody = h('div.sub-transcript-body');
  const suggestions = h('div.sub-filler-suggestions', { hidden: true });
  const fillerStatus = h('p.hint.sub-filler-status', { role: 'status' });
  const fillerSummary = h('summary', 'Filler phrases');
  const fillerSettingsBody = h('div.sub-filler-settings-body');
  const fillerSettings = h('details.sub-filler-settings', fillerSummary, fillerSettingsBody, fillerStatus);
  const transcriptError = h('p.hint.bad', { role: 'alert', hidden: true });
  const transcriptNotice = h('div.row.wrap.sub-transcript-notice', { role: 'status', hidden: true });
  const transcriptSection = h('section.sub-transcript', { hidden: true, 'aria-labelledby': 'sub-transcript-title' },
    h('header', h('h2#sub-transcript-title', 'Transcript'), h('p.muted', 'Edit the text and timing or use the eye controls to hide or keep individual words before rendering.')),
    transcriptError, transcriptNotice, suggestions, transcriptBody);

  const transcriptLanguage = () => canonicalFillerLanguage(draft?.language);
  const settingsLanguage = () => (canReuseTranscript() && transcriptLanguage()) || canonicalFillerLanguage(language.value);
  const fillerEndpoint = code => `${base}/fillers/${encodeURIComponent(code)}`;

  async function loadFillers(code) {
    if (!code || fillerLists.has(code)) return;
    const entry = { loading: true };
    fillerLists.set(code, entry);
    try {
      entry.phrases = (await api.get(fillerEndpoint(code))).phrases;
    } catch (error) {
      entry.error = error.message;
    } finally {
      entry.loading = false;
      if (active) {
        if (settingsLanguage() === code) drawFillerSettings();
        if (transcriptLanguage() === code) refreshTranscriptFillers();
        updateControls();
      }
    }
  }

  async function changeFiller(code, phrase, action) {
    const entry = fillerLists.get(code);
    if (!entry?.phrases || entry.saving || busy || project.status === 'running') return false;
    entry.saving = true;
    updateControls();
    try {
      entry.phrases = (await api.put(fillerEndpoint(code), { phrase, action })).phrases;
      if (active) {
        toast(action === 'add' ? `Saved to ${subtitleLanguageLabel(code)} filler phrases.` : 'Filler phrase removed.', { type: 'ok' });
        if (settingsLanguage() === code) drawFillerSettings();
        if (transcriptLanguage() === code) refreshTranscriptFillers();
      }
      return true;
    } catch (error) {
      if (active) toast(error.message, { type: 'bad' });
      return false;
    } finally {
      entry.saving = false;
      if (active) updateControls();
    }
  }

  function drawFillerSettings() {
    const code = settingsLanguage();
    fillerSettingsLanguage = code;
    const entry = fillerLists.get(code);
    const phrases = entry?.phrases;
    fill(fillerSummary, 'Filler phrases', phrases?.length ? h('span.num.muted', String(phrases.length)) : null);
    fill(fillerStatus, !code ? 'Choose a speech language to manage saved phrases before generating.'
      : entry?.error || (!phrases ? 'Loading saved phrases…' : ''));
    fillerStatus.classList.toggle('bad', Boolean(entry?.error));
    if (!phrases) {
      fill(fillerSettingsBody, entry?.error && h('button.sm', { type: 'button', onclick: () => {
        fillerLists.delete(code);
        loadFillers(code);
        drawFillerSettings();
      } }, 'Retry'));
      return;
    }
    const input = h('input#sub-filler-phrase.km', { dir: 'auto', autocomplete: 'off', required: true });
    fill(fillerSettingsBody,
      h('p.hint', `Saved phrases are hidden when you render ${subtitleLanguageLabel(code)} captions.`),
      h('form.sub-filler-form', { onsubmit: async event => {
        event.preventDefault();
        const phrase = input.value.trim();
        if (phrase && await changeFiller(code, phrase, 'add') && settingsLanguage() === code) {
          fillerSettingsBody.querySelector('input')?.focus();
        }
      } }, h('label.field', 'Add a word or phrase', input), h('button.sm', { type: 'submit', dataset: { fillerCode: code } }, 'Add')),
      phrases.length > 0 && h('ul.sub-filler-list', phrases.map(phrase => h('li',
        h('bdi.km', phrase), h('button.icon.sm.ghost', {
          type: 'button', 'aria-label': `Remove filler phrase ${phrase}`, dataset: { fillerCode: code },
          onclick: async () => {
            if (await changeFiller(code, phrase, 'remove') && settingsLanguage() === code) {
              fillerSettingsBody.querySelector('input')?.focus();
            }
          },
        }, icon('x'))))));
  }

  function refreshTranscriptFillers() {
    if (!draft || transcriptSection.hidden) return;
    const code = transcriptLanguage();
    const phrases = fillerLists.get(code)?.phrases;
    const hidden = phrases ? classifyFillers(draft.words, code, phrases) : null;
    let hiddenCount = 0;
    for (const row of fillerRows) {
      const word = draft.words[row.index];
      const isHidden = word.fillerOverride === 'hide' || (word.fillerOverride !== 'keep' && (hidden?.[row.index] ?? word.hiddenAsFiller));
      if (isHidden) hiddenCount++;
      row.update(Boolean(isHidden), code, phrases);
    }
    if (fillerTimingButton) {
      fillerTimingButton.hidden = !hiddenCount;
      fillerTimingButton.setAttribute('aria-pressed', String(showFillerTimings));
      fill(fillerTimingButton, showFillerTimings ? 'Collapse filler timings' : `Show filler timings (${hiddenCount})`);
    }
    const picks = phrases ? suggestFillers(draft.words, code, phrases) : [];
    const signature = JSON.stringify([code, picks]);
    if (suggestions.dataset.picks === signature) return;
    suggestions.dataset.picks = signature;
    suggestions.hidden = !picks.length;
    fill(suggestions, picks.length > 0 && h('h3', 'Suggested fillers'),
      picks.length > 0 && h('p.hint', 'Check these against the audio before saving them for this language.'),
      picks.length > 0 && h('div.row.wrap', picks.map(({ phrase, count }) => h('button.sm.sub-filler-suggestion', {
        type: 'button', dataset: { fillerCode: code }, 'aria-label': `Save ${phrase} as a filler phrase, ${count} possible ${count === 1 ? 'occurrence' : 'occurrences'}`,
        onclick: async () => {
          if (await changeFiller(code, phrase, 'add')) (suggestions.querySelector('button') || fillerSummary).focus();
        },
      }, icon('plus'), h('bdi.km', phrase), h('span.num.muted', String(count))))));
  }

  function showError(error) {
    requestError.hidden = !error;
    fill(requestError, error?.message || '');
  }

  function drawPreview() {
    const current = sourcePreview ? null : result;
    const src = current?.videoUrl || project.sourceUrl;
    fill(playerHeading, current ? 'Subtitled video' : 'Source video');
    switchPreview.hidden = !result;
    fill(switchPreview, current ? 'View source' : 'View export');
    if (player.getAttribute('src') !== src) {
      previewError.hidden = true;
      player.src = src;
    }
    fill(exportLinks, result && resultDownload(result.videoUrl, 'Download MP4'), result && resultDownload(result.srtUrl, 'Download SRT'));
  }

  function canReuseTranscript() {
    const current = project.result;
    return current?.language === language.value &&
      (current.captionMode === 'clean') === (captionMode.value === 'clean');
  }

  function showLanguages(previous) {
    const mode = captionMode.value;
    const backend = mode === 'clean' ? 'scribe' : 'local';
    if (languageBackend === backend) return;
    const initialSelection = !languageBackend && isSubtitleLanguage(previous, mode)
      ? previous : subtitleLanguageForMode(previous, mode);
    const selection = rememberedLanguages.get(backend) ?? initialSelection;
    languageBackend = backend;
    rememberedLanguages.set(backend, selection);
    fill(language, optionsFor(subtitleLanguageOptions(mode, selection)));
    language.value = selection;
  }

  function updateControls() {
    if (!project) return;
    const code = settingsLanguage();
    loadFillers(code);
    if (fillerSettingsLanguage !== code) drawFillerSettings();
    const running = project.status === 'running';
    const existing = Boolean(project.result);
    const reuse = canReuseTranscript();
    const retranscribe = existing && !reuse;
    const hosted = captionMode.value === 'clean' && !reuse;
    const hostedUnavailable = !project.scribeAvailable && hosted;
    const historical = existing && result?.id !== project.result.id;
    language.disabled = style.disabled = captionMode.disabled = busy || running || historical;
    remove.disabled = busy || running;
    versionPicker.disabled = pendingEdits || busy;
    currentWord.hidden = !draft || historical;
    currentWord.disabled = running || busy;
    const needsWords = captionMode.value === 'standard' && !draft?.words.length;
    generate.disabled = style.disabled || hostedUnavailable || [...fillerLists.values()].some(entry => entry.saving)
      || (reuse && (!draft || needsWords)) || (retranscribe && pendingEdits);
    fill(styleHint, profile(styles, style.value)?.[2] || '');
    fill(detection, historical ? 'Select the latest export to edit or render again.'
      : retranscribe && pendingEdits ? 'Reset your transcript edits or switch back to settings that can reuse them.'
      : !reuse && !hosted && language.value === 'km' ? 'Uses a dedicated Khmer speech model (60 MB on first use).'
      : !reuse && !hosted ? 'First use downloads the multilingual speech model (about 1.6 GB).' : '');
    const modeDescription = captionMode.value === 'standard' ? 'Uses local speech recognition.'
      : captionMode.value === 'pauses' ? 'Keeps captions offscreen during long pauses. Processes audio locally.'
      : reuse ? 'This export uses the existing transcript and renders locally.'
      : hostedUnavailable ? 'Add an ElevenLabs API key in Settings to transcribe this video’s audio with ElevenLabs.'
      : 'Hides captions during long pauses and omits fillers such as “um.” Generating uploads this video’s audio to ElevenLabs.';
    if (modeHint.textContent !== modeDescription) fill(modeHint, modeDescription);
    fill(generate, busy || running ? 'Processing…' : hosted ? 'Generate with ElevenLabs'
      : retranscribe ? 'Transcribe again' : existing ? 'Render subtitles' : 'Generate subtitles');
    for (const input of transcriptBody.querySelectorAll('input')) input.disabled = running || busy;
    for (const button of transcriptSection.querySelectorAll('button[data-edit]')) button.disabled = running || busy;
    for (const input of fillerSettings.querySelectorAll('input')) input.disabled = running || busy || Boolean(fillerLists.get(code)?.saving);
    for (const button of projectContent.querySelectorAll('button[data-filler-code]')) {
      button.disabled = running || busy || Boolean(fillerLists.get(button.dataset.fillerCode)?.saving);
    }
    const reset = transcriptBody.querySelector('.sub-reset');
    if (reset) reset.disabled = running || busy || !pendingEdits;
  }

  function drawState() {
    const running = project.status === 'running';
    const phase = {
      setup: 'Installing local subtitle tools…',
      transcribe: captionMode.value === 'clean' ? 'Transcribing audio with ElevenLabs…'
        : 'Loading the speech model and transcribing audio…',
      detect: 'Detecting speech and pauses locally…',
      render: 'Rendering the captioned video…',
    }[project.phase];
    fill(state,
      running ? h('div.row', spinner(), h('span', phase || 'Preparing your video…'))
        : project.status === 'error' ? h('p.hint.bad', project.error || 'Subtitle processing failed. Please try again.')
          : project.status === 'done' ? h('div.row', icon('check'), 'Export ready')
            : null);
    updateControls();
  }

  function seek(ms) {
    if (player.readyState >= 1) player.currentTime = Math.min(player.duration, ms / 1000);
    else player.addEventListener('loadedmetadata', () => { player.currentTime = Math.min(player.duration, ms / 1000); }, { once: true });
  }

  function focusWord(index, selector = 'input') {
    wordPage = Math.floor(index / wordPageSize);
    expandedWord = draft.words[index];
    drawTranscript();
    const row = transcriptBody.querySelectorAll('.sub-word')[index % wordPageSize];
    (row?.querySelector(selector) || transcriptBody.querySelector('.sub-insert-first'))?.focus();
  }

  function markTranscriptEdited() {
    pendingEdits = true;
    transcriptError.hidden = true;
    updateControls();
  }

  function insertWord(index) {
    const previous = draft.words[index - 1];
    const next = draft.words[index];
    const duration = draft.source?.durationMs ?? (Number.isFinite(player.duration) ? Math.round(player.duration * 1000) : Infinity);
    const upper = Number.isFinite(next?.startMs) ? next.startMs : duration;
    const lower = Number.isFinite(previous?.startMs) ? previous.startMs : 0;
    const preferred = Number.isFinite(previous?.endMs) ? previous.endMs : Number.isFinite(next?.startMs) ? next.startMs - 250 : 0;
    const startMs = Math.max(lower, Math.min(preferred, upper - 250));
    draft.words.splice(index, 0, { text: '', startMs, endMs: Math.max(startMs, Math.min(startMs + 250, upper)) });
    if (removedWord && index <= removedWord.index) removedWord.index++;
    drawTranscriptNotice('Word added. Enter its text and adjust the timing as needed.');
    markTranscriptEdited();
    focusWord(index);
  }

  function deleteWord(index) {
    const [word] = draft.words.splice(index, 1);
    removedWord = { index, word };
    drawTranscriptNotice(draft.words.length ? `Word ${index + 1} removed from the draft.`
      : 'Transcript is empty.');
    markTranscriptEdited();
    focusWord(Math.max(0, Math.min(index, draft.words.length - 1)));
  }

  function drawTranscriptNotice(message) {
    transcriptNotice.hidden = !message;
    fill(transcriptNotice, message && h('span.muted', message), removedWord && h('button.sm', {
      type: 'button', dataset: { edit: 'true' }, onclick: () => {
        const { index, word } = removedWord;
        draft.words.splice(index, 0, word);
        removedWord = null;
        drawTranscriptNotice('Word restored.');
        focusWord(index);
      },
    }, 'Undo removal'));
  }

  function drawTranscript() {
    transcriptSection.hidden = !project.result || result?.id !== project.result.id;
    if (transcriptSection.hidden) return;
    if (!draft) {
      fillerRows = [];
      suggestions.hidden = true;
      delete suggestions.dataset.picks;
      fill(transcriptBody, h('p.muted', 'Loading transcript…'));
      return;
    }
    loadFillers(transcriptLanguage());
    fillerRows = [];
    const pageCount = Math.max(1, Math.ceil(draft.words.length / wordPageSize));
    const first = wordPage * wordPageSize;
    const rows = draft.words.slice(first, first + wordPageSize).map((word, offset) => {
      const index = first + offset;
      const field = (label, key, numeric = false) => h('label.field', label, h('input', {
        'aria-label': `Word ${index + 1}, ${label}`, type: numeric ? 'number' : 'text',
        min: numeric ? 0 : null, step: numeric ? 'any' : null, dir: numeric ? null : 'auto',
        class: numeric ? 'mono' : 'km', value: String(word[key]),
        oninput: event => {
          word[key] = numeric ? event.target.valueAsNumber : event.target.value;
          expandedWord = word;
          refreshTranscriptFillers();
          markTranscriptEdited();
        },
      }));
      const collapsedLabel = h('bdi.km');
      const fillerLabel = h('span.sub-filler-word-note', 'Hidden as filler');
      const collapsed = h('div.sub-filler-word', collapsedLabel, fillerLabel);
      const fields = [field('Text', 'text'), field('Start (ms)', 'startMs', true), field('End (ms)', 'endMs', true)];
      let hidden = false, fillerCode;
      const setOverride = override => {
        if (override) word.fillerOverride = override;
        else delete word.fillerOverride;
        expandedWord = undefined;
        refreshTranscriptFillers();
        markTranscriptEdited();
      };
      const tag = h('button.icon.sm.ghost.sub-filler-tag', { type: 'button', dataset: { edit: 'true' }, onclick: () => setOverride(hidden ? 'keep' : 'hide') });
      const resetFiller = h('button.icon.sm.ghost', { type: 'button', dataset: { edit: 'true' }, title: 'Use saved phrases for this word',
        'aria-label': `Clear the filler override for word ${index + 1}`, onclick: () => { setOverride(); tag.focus(); } }, icon('undo'));
      const saveFiller = h('button.sm.ghost.sub-filler-save', { type: 'button', onclick: async () => {
        if (await changeFiller(fillerCode, word.text, 'add') && saveFiller.hidden) tag.focus();
      } }, icon('list'), h('span', 'Save phrase'));
      const editActions = h('div.sub-word-actions',
          h('button.icon.sm.ghost', { type: 'button', dataset: { edit: 'true' }, title: 'Insert after this word',
            'aria-label': `Insert after word ${index + 1}`, onclick: () => insertWord(index + 1) }, icon('plus')),
          h('button.icon.sm.ghost.danger', { type: 'button', dataset: { edit: 'true' }, title: 'Remove this word',
            'aria-label': `Remove word ${index + 1}`, onclick: () => deleteWord(index) }, icon('trash')));
      const row = h('div.sub-word',
        h('button.icon.sm', { type: 'button', 'aria-label': `Go to word ${index + 1}`, onclick: () => {
          if (Number.isFinite(word.startMs) && word.startMs >= 0) seek(word.startMs);
        } }, icon('play')),
        fields, h('div.sub-word-actions', tag, resetFiller, saveFiller, editActions), collapsed);
      fillerRows.push({ index, update(isHidden, code, phrases) {
        const compact = isHidden && !showFillerTimings && expandedWord !== word;
        row.classList.toggle('sub-word-hidden', isHidden);
        row.classList.toggle('sub-word-compact', compact);
        fields.forEach(field => { field.hidden = compact; });
        editActions.hidden = compact;
        collapsed.hidden = !compact;
        if (compact) collapsedLabel.textContent = word.text;
        if (hidden !== isHidden || !tag.firstChild) fill(tag, icon(isHidden ? 'eye' : 'eyeOff'));
        hidden = isHidden;
        tag.title = hidden ? 'Keep this occurrence' : 'Hide this occurrence as filler';
        tag.setAttribute('aria-label', `${tag.title} (word ${index + 1})`);
        resetFiller.hidden = !word.fillerOverride;
        fillerCode = code;
        const normalized = word.fillerOverride === 'hide' && phrases ? normalizeFillerPhrase(word.text, code) : '';
        saveFiller.hidden = !normalized || phrases.includes(normalized);
        if (code) saveFiller.dataset.fillerCode = code;
        saveFiller.title = code ? `Save “${word.text}” to ${subtitleLanguageLabel(code)} filler phrases` : '';
        saveFiller.setAttribute('aria-label', saveFiller.title);
      } });
      return row;
    });
    const reset = h('button.sm.sub-reset', { type: 'button', disabled: !pendingEdits, onclick: () => {
      draft = structuredClone(transcript);
      pendingEdits = false;
      removedWord = null;
      wordPage = Math.min(wordPage, Math.max(0, Math.floor((draft.words.length - 1) / wordPageSize)));
      drawTranscriptNotice('Transcript edits reset.');
      transcriptError.hidden = true;
      drawTranscript();
      transcriptBody.querySelector('.sub-word button')?.focus();
      showError(null);
    } }, 'Reset edits');
    const go = step => { wordPage += step; drawTranscript(); transcriptBody.querySelector('.sub-word button')?.focus(); };
    fillerTimingButton = h('button.sm', { type: 'button', onclick: () => {
      showFillerTimings = !showFillerTimings;
      expandedWord = undefined;
      refreshTranscriptFillers();
    } });
    fill(transcriptBody,
      h('div.row.wrap.sub-transcript-tools',
        h('span.muted', draft.language ? `Transcript language: ${subtitleLanguageLabel(draft.language)}` : ''),
        h('span.spacer'), fillerTimingButton, wordPage === 0 && h('button.sm.sub-insert-first', {
          type: 'button', dataset: { edit: 'true' }, onclick: () => insertWord(0),
        }, icon('plus'), rows.length ? 'Insert before first word' : 'Add word'), reset),
      rows.length ? h('div.sub-word-list', rows) : h('p.muted', 'No words in the transcript.'),
      pageCount > 1 && h('nav.row.wrap.sub-word-nav', { 'aria-label': 'Transcript pages' },
        h('button.sm', { disabled: wordPage === 0, onclick: () => go(-1) }, icon('back'), 'Previous words'),
        h('span.muted.num', `${first + 1}–${first + rows.length} of ${draft.words.length}`),
        h('button.sm', { disabled: wordPage + 1 >= pageCount, onclick: () => go(1) }, 'Next words', icon('chevRight'))));
    refreshTranscriptFillers();
    updateControls();
  }

  async function loadTranscript(expected) {
    try {
      const data = await api.get(expected.wordsUrl);
      if (!active || project?.result?.id !== expected.id) return;
      if (!Array.isArray(data?.words)) throw new Error('The timed transcript could not be read.');
      transcript = data;
      draft = structuredClone(data);
      drawTranscript();
      updateControls();
    } catch (error) {
      if (!active || project?.result?.id !== expected.id) return;
      fill(transcriptBody, h('p.hint.bad', error.message),
        h('button.sm', { onclick: () => loadTranscript(expected) }, 'Reload transcript'));
    }
  }

  async function loadVersions(expected) {
    try {
      const previous = await api.get(`${url}/results`);
      if (!active || project?.result?.id !== expected.id) return;
      versions = [expected, ...previous.filter(version => version.id !== expected.id)];
      fill(versionPicker, ...versions.map((version, index) => h('option', { value: version.id },
        `${index === 0 ? 'Latest' : version.createdAt ? dateFormat.format(new Date(version.createdAt)) : `Export ${versions.length - index}`} · ${profile(styles, version.style)?.[1] || version.style}${version.captionMode && version.captionMode !== 'standard' ? ` · ${profile(captionModes, version.captionMode)?.[1] || version.captionMode}` : ''}`)));
      versionPicker.value = result.id;
      versionField.hidden = versions.length < 2;
    } catch {
      // Latest export stays usable if the version list is temporarily unavailable.
    }
  }

  async function requestRender(event) {
    event.preventDefault();
    if (generate.disabled) return;
    const current = project.result;
    const selection = language.value;
    const reuse = canReuseTranscript();
    if (reuse) {
      const invalid = draft.words.findIndex((word, index) =>
        !word.text.trim() || !Number.isFinite(word.startMs) || !Number.isFinite(word.endMs) ||
        word.startMs < 0 || word.endMs < word.startMs || (index > 0 && word.startMs < draft.words[index - 1].startMs));
      if (invalid !== -1) {
        focusWord(invalid);
        transcriptError.hidden = false;
        fill(transcriptError, `Check the text and times for word ${invalid + 1}. Start times must be in order, and end times must be at or after the start.`);
        return;
      }
    }
    const body = { language: selection, style: style.value, captionMode: captionMode.value };
    if (reuse) {
      body.words = draft;
      body.expectedResult = current.id;
    }
    showError(null);
    transcriptError.hidden = true;
    busy = true;
    updateControls();
    try {
      const next = await api.post(`${url}/render`, body);
      if (active) {
        setProject(next);
        loadHistory();
      }
    } catch (error) {
      if (active) showError(error);
    } finally {
      busy = false;
      if (active) updateControls();
    }
  }

  const projectHeading = h('h2.sub-project-name', { dir: 'auto' });
  const panels = h('div.sub-panels',
    h('section.sub-preview', { 'aria-label': 'Preview and downloads' },
      h('div.sub-section-head.row.wrap', playerHeading, h('span.spacer'), switchPreview),
      player, previewError,
        h('div.row.wrap.sub-export-bar', exportLinks, versionField, currentWord), playheadNotice),
    h('section.sub-controls', { 'aria-labelledby': 'sub-settings-title' },
      h('h2#sub-settings-title', 'Subtitle settings'),
      h('form.stack', { onsubmit: requestRender },
        h('label.field', { for: 'sub-language' }, 'Speech language', language), detection,
        h('label.field', { for: 'sub-mode' }, 'Caption mode', captionMode), modeHint,
        h('label.field', { for: 'sub-style' }, 'Subtitle style', style), styleHint,
        generate, state, requestError), fillerSettings));
  const projectContent = h('div.stack.sub-project',
    h('div.row.sub-project-head', projectHeading, h('span.spacer'), remove), panels, transcriptSection);

  function setProject(next) {
    const firstLoad = !project;
    const changedResult = next.result?.id !== project?.result?.id;
    project = next;
    if (guide) guide.update(next.result ? 2 : 1);
    if (firstLoad) {
      fill(projectHeading, project.name);
      style.value = project.style || 'bottom';
      captionMode.value = project.captionMode || 'standard';
      showLanguages(project.language || 'auto');
      fill(work, projectContent);
    }
    if (changedResult) {
      result = next.result;
      transcript = draft = null;
      pendingEdits = sourcePreview = false;
      removedWord = null;
      showFillerTimings = false;
      expandedWord = undefined;
      drawTranscriptNotice();
      wordPage = 0;
      versionField.hidden = true;
      playheadNotice.hidden = true;
      drawTranscript();
      if (result) {
        loadTranscript(result);
        loadVersions(result);
      }
    }
    if (firstLoad || changedResult) drawPreview();
    work.setAttribute('aria-busy', 'false');
    drawState();
    clearTimeout(pollTimer);
    if (next.status === 'running') pollTimer = setTimeout(loadProject, 1800);
  }

  async function loadProject() {
    try {
      const next = await api.get(url);
      if (!active) return;
      const previousStatus = project?.status;
      setProject(next);
      if (previousStatus && previousStatus !== next.status) loadHistory();
    } catch (error) {
      if (!active) return;
      if (project) {
        fill(state, h('p.hint.warn', 'Connection interrupted. Checking again…'));
        pollTimer = setTimeout(loadProject, 3000);
      } else {
        work.setAttribute('aria-busy', 'false');
        fill(work, h('div.sub-upload', h('p.hint.bad', { role: 'alert' }, error.message),
          h('button', { onclick: loadProject }, 'Reload project')));
      }
    }
  }

  fill(work, h('div.sub-upload.row', { role: 'status' }, spinner(), 'Loading project…'));
  loadProject();
  return cleanup;
}
