// The editor for one video: preview stage, sidebar panels, timeline, assistant. Owns the video's state (the
// page's JSON block, project.json, takes, sounds), undo history, autosave and reloading when files change.
import { videosApi, on, runJob } from './api.js';
import { h, icon, logoMark, toast, confirmDialog, spinner, debounce, fill, notFound } from './ui.js';
import { jobsButton } from './jobs.js';
import { openSettings, getSettings, onSettings } from './settings.js';
import { createTimeline } from './timeline.js';
import { createAudio, peaks } from './audio.js';
import { measure, isShort } from './reading.js';
import { editPanel } from './panels/edit.js';
import { musicPanel } from './panels/music.js';
import { soundPanel } from './panels/sound.js';
import { checksPanel } from './panels/checks.js';
import { renderPanel } from './panels/render.js';
import { assistantPanel } from './assistant.js';
import { stepGuide } from './wizard.js';
import { costPill } from './costs.js';

const TABS = [['edit', 'Edit', 'edit'], ['music', 'Music', 'music'], ['sound', 'Sound', 'volume'], ['checks', 'Checks', 'shield'], ['render', 'Render', 'film']];

export async function mountEditor(root, slug, guided = false) {
  let det;
  const settingsIn = getSettings().catch(() => {});   // the workspace's reading speed, before anything measures reading
  try { det = await videosApi.get(slug); }
  catch (e) {
    root.append(e.status === 404 || /no such|bad video name/i.test(e.message)
      ? notFound('There’s no video by that name', h('span', 'Nothing is in ', h('code', `videos/${slug}`), '. It may have been renamed or deleted.'))
      : notFound('This video didn’t open', e.message));
    return () => {};
  }
  await settingsIn;

  const audio = createAudio();
  const E = {
    slug, status: det.status, V: det.data, project: det.project, takes: det.takes, sounds: det.sounds, editable: !!det.data, caption: det.caption,
    t: +(sessionStorage.getItem(`t:${slug}`) || 0), sel: 0, tab: localStorage.getItem('ed:tab') || 'edit', reading: null, cues: [], musicEnv: null, notInArticle: null, selSound: null,
    PW: null, CW: null, pageView: null, audio, assistantRunning: false,
  };
  // what the timeline shows: the editable data itself, or a read-only view built from a page's globals
  Object.defineProperty(E, 'view', { get: () => (E.editable ? E.V : E.pageView) });
  const listeners = new Map();
  E.on = (ev, f) => { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(f); return () => listeners.get(ev).delete(f); };
  const fire = (ev, x) => listeners.get(ev)?.forEach(f => f(x));
  E.fire = fire;

  // ---------- history + autosave ----------
  let saved = JSON.stringify(E.V), hist = [saved], hi = 0, saving = null, saveError = null, paused = false, destroyed = false;
  E.dirty = () => E.editable && JSON.stringify(E.V) !== saved;
  E.commit = () => {
    if (!E.editable) return;
    const s = JSON.stringify(E.V);
    if (s === hist[hi]) return;
    hist = hist.slice(0, hi + 1); hist.push(s); hi++;
    if (hist.length > 300) { hist.shift(); hi--; }
    drawStatus(); autosave();
  };
  const restore = k => { hi = k; E.V = JSON.parse(hist[hi]); E.apply(); E.renderAll(); drawStatus(); autosave(); };
  const autosave = debounce(() => { if (!paused) E.save().catch(() => {}); }, 1200);
  E.save = async ({ force = false } = {}) => {
    if (!E.editable || !E.dirty() || (paused && !force)) return;
    if (saving) { await saving; if (!E.dirty()) return; }
    const sent = JSON.stringify(E.V);
    drawStatus('saving');
    saving = (async () => {
      try {
        const r = await videosApi.saveData(slug, E.V, saved, force);
        saved = JSON.stringify(r.data); saveError = null;
        E.notInArticle = r.notInArticle;
        if (saved !== sent && JSON.stringify(E.V) === sent) {        // the server added the article's word boundaries
          E.V = r.data; hist[hi] = saved; E.apply(); fire('data');
        }
        fire('saved');
      } catch (e) {
        if (e.status === 409) { conflict(e.data.data); throw e; }
        saveError = e.message; toast('Could not save: ' + e.message, { type: 'bad' }); throw e;
      } finally { saving = null; drawStatus(); }
    })();
    return saving;
  };
  // The file changed on disk under unsaved edits (the assistant, another window): stop autosaving and let the user pick.
  // Loading the disk version keeps theirs in the undo history, one ⌘Z away.
  function conflict(diskData, codeChanged = false) {
    paused = true;
    saveError = 'conflict';
    fill(banner, icon('alert'), h('span', 'This video was changed outside the editor (probably by the assistant) while you had unsaved edits.'),
      h('button.sm', { onclick: async () => {
        banner.hidden = true; paused = false; saveError = null; takeData(diskData, true);
        if (codeChanged) await loadPreview(); else { E.apply(); E.renderAll(); }
        toast('Loaded the new version · ⌘Z brings your edits back', { type: 'ok' });
      } }, 'Load the new version'),
      h('button.sm.ghost', { onclick: async () => { banner.hidden = true; paused = false; saveError = null; if (codeChanged) await loadPreview(); await E.save({ force: true }); } }, 'Keep my edits'));
    banner.hidden = false;
    drawStatus();
  }
  // project.json: kept as one object (the panels hold on to it); saves carry the version they are based on.
  let projectSaved = JSON.stringify(E.project);
  E.saveProject = async proj => {
    if (proj) E.project = proj;
    try {
      const r = await videosApi.saveProject(slug, E.project, projectSaved === 'null' ? null : projectSaved);
      projectSaved = JSON.stringify(r.project);
      if (proj) fire('project');
    } catch (e) {
      if (e.status !== 409) { toast('Could not save project.json: ' + e.message, { type: 'bad' }); throw e; }
      E.project = e.data.project; projectSaved = JSON.stringify(E.project); fire('project');
      toast('project.json was changed outside the editor - loaded that version; make your change again', { type: 'bad' });
    }
  };

  // ---------- preview ----------
  const iframe = h('iframe', { title: 'Preview' }), checker = h('iframe', { title: 'Reading-time checker', 'aria-hidden': 'true',
    style: { position: 'fixed', left: '-3000px', top: 0, width: '1080px', height: '1920px', border: 0, visibility: 'hidden' } });
  // the social safe zone (tools/readcheck.mjs): x 80-940, y 250-1440
  const safe = h('div.safe', { hidden: true }, h('div.shade', { style: { left: 0, top: 0, width: '1080px', height: '250px' } }),
    h('div.shade', { style: { left: 0, top: '1440px', width: '1080px', height: '480px' } }), h('div.shade', { style: { left: '940px', top: '250px', width: '140px', height: '1190px' } }),
    h('div.shade', { style: { left: 0, top: '250px', width: '80px', height: '1190px' } }), h('div.box'));
  const phone = h('div.phone', iframe, safe);
  const loading = h('div.stage-loading', h('div.row', spinner(), 'Loading the preview…'));
  const banner = h('div.banner', { hidden: true });
  const safeBtn = h('button.sm', { onclick: () => { safe.hidden = !safe.hidden; safeBtn.classList.toggle('on', !safe.hidden); }, title: 'Show the safe area (text must stay inside)' }, 'Safe zone');
  const stageMeta = h('div.stage-meta');
  const stage = h('div.stage', phone, loading, banner, stageMeta, h('div.stage-tools', safeBtn));

  const loadFrame = (f, src) => new Promise((resolve, reject) => {
    f.onload = async () => {
      try {
        if (!f.contentWindow.ready) throw new Error('the page has no window.ready (see lib/video.js)');
        await f.contentWindow.ready;
        resolve(f.contentWindow);
      } catch (e) { reject(e); }
    };
    f.src = src;
  });
  async function loadPreview() {
    if (!E.status.page) { showEmptyStage(); return; }
    stage.querySelector('.stage-empty')?.remove();
    phone.hidden = false;
    loading.hidden = false;
    const src = `/videos/${slug}/index.html?v=${Date.now()}`;
    try {
      const [pw, cw] = await Promise.all([loadFrame(iframe, src), loadFrame(checker, src)]);
      if (destroyed) return;
      E.PW = pw; E.CW = cw;
      cw.drawFx = () => {};
      buildView();
      if (E.editable) { E.PW.setVideo(structuredClone(E.V), E.t); }
      E.cues = [...(E.PW.CUES || [])];
      pw.document.addEventListener('click', onPreviewClick);
      loading.hidden = true;
      fit(); E.seek(E.t); E.renderAll(); scheduleReading();
    } catch (e) {
      fill(loading, h('div.callout.bad', { style: { maxWidth: '420px' } }, h('b', 'The preview did not load. '), e.message));
    }
  }
  function buildView() {
    if (E.editable) return;
    // a page without a JSON block: a read-only view from its globals (T, BEAT, DURATION)
    const W = E.PW, T = W.eval('typeof T !== "undefined" ? T : {}'), dur = W.eval('DURATION');
    const beat = W.eval('typeof BEAT === "function" ? { phase: BEAT(0), period: BEAT(1) - BEAT(0) } : null') || { phase: 0, period: 1, none: true };
    const starts = Object.entries(T).sort((a, b) => a[1] - b[1]);
    if (!starts.length || starts[0][1] > 0.01) starts.unshift(['s1', 0]);
    E.pageView = { duration: dur, beat, scenes: starts.map(([id, t]) => ({ id, name: id, start: (t - beat.phase) / beat.period })), text: {}, labels: {} };
  }
  function showEmptyStage() {
    loading.hidden = true;
    phone.hidden = true;
    stage.querySelector('.stage-empty')?.remove();
    if (E.assistantRunning) {
      stage.append(h('div.stage-empty.stage-generating', { role: 'status', 'aria-live': 'polite' },
        h('div.stage-generation-spinner', { 'aria-hidden': true }, spinner()),
        h('h2', 'Creating your video'),
        h('p', 'The assistant is preparing your first preview. It will appear here automatically.')));
      return;
    }
    const url = h('input', { placeholder: 'https://example.org/article', spellcheck: false, value: E.status.url || '' });
    const note = h('div.hint');
    const fetchIt = async () => {
      fill(note, h('span.row', spinner(), 'Fetching the article…'));
      try {
        const j = await videosApi.fetchArticle(slug, url.value.trim());
        const end = await new Promise(res => { const off = on(e => { if (e.type === 'job:end' && e.id === j.id) { off(); res(e); } }); });
        if (end.status !== 'done') throw new Error(end.error || 'the fetch failed');
        await E.refresh(); showEmptyStage();
      } catch (err) { fill(note, h('span', { style: { color: 'var(--bad)' } }, err.message)); }
    };
    stage.append(h('div.stage-empty', icon('film'), h('h2', 'No composition yet'),
      E.status.article
        ? [h('p', 'The article is here. Ask the assistant to build the video from it - it follows the playbook and stops before the final render.'),
          h('button.primary', { onclick: () => E.askBuild() }, icon('sparkles'), 'Build it with the assistant')]
        : [h('p', 'First fetch the article this video is about.'), h('div.row', { style: { width: '100%' } }, url, h('button.primary', { onclick: fetchIt }, 'Fetch')), note]));
  }
  E.setAssistantRunning = running => {
    if (destroyed || E.assistantRunning === running) return;
    E.assistantRunning = running;
    if (!E.status.page) showEmptyStage();
    drawStatus();
  };
  function fit() {
    if (phone.hidden) return;
    const r = stage.getBoundingClientRect(), k = Math.min((r.height - 56) / 1920, (r.width - 40) / 1080);
    phone.style.width = 1080 * k + 'px'; phone.style.height = 1920 * k + 'px';
    iframe.style.transform = safe.style.transform = `scale(${k})`;
    timeline.render();
  }
  function onPreviewClick(e) {
    const el = e.target.closest('[data-t],[data-lines]');
    if (!el || !E.editable) return;
    const key = (el.dataset.t || el.dataset.lines), i = E.V.scenes.findIndex(s => s.id === el.closest('[id]')?.closest('.scene, section')?.id);
    if (i >= 0) E.select(i);
    E.setTab('edit');
    fire('focus-text', key);
  }

  // ---------- state changes ----------
  E.apply = () => {
    if (!E.PW) return;
    if (E.editable) { E.PW.setVideo(structuredClone(E.V), E.t); E.cues = [...(E.PW.CUES || [])]; }
    scheduleReading();
  };
  let raf = 0;
  E.liveApply = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { E.apply(); timeline.render(); fire('change'); }); };
  E.change = () => { E.apply(); E.commit(); E.renderAll(); };
  E.seek = s => {
    if (!E.view) return;
    E.t = Math.max(0, Math.min(E.view.duration - 1 / 30, s));
    E.PW?.renderFrame(E.t);
    timeline.renderPlayhead();
    stageMeta.textContent = `${E.t.toFixed(2)} s`;
    sessionStorage.setItem(`t:${slug}`, E.t.toFixed(3));
    if (!E.isPlaying()) {
      const i = E.view.scenes.findLastIndex((sc, k) => (k ? E.view.beat.phase + sc.start * E.view.beat.period : 0) <= E.t + 1e-6);
      if (i >= 0 && i !== E.sel && !document.activeElement?.closest?.('.side input, .side textarea')) { E.sel = i; timeline.renderScenes(); fire('select'); }
    }
    fire('seek');
  };
  E.select = i => { E.sel = i; timeline.renderScenes(); fire('select'); };
  E.sceneT = i => (i ? E.view.beat.phase + E.view.scenes[i].start * E.view.beat.period : 0);
  E.sceneEnd = i => (i + 1 < E.view.scenes.length ? E.sceneT(i + 1) : E.view.duration);
  E.renderAll = () => { timeline.render(); fire('change'); };
  E.setTab = name => { E.tab = name; localStorage.setItem('ed:tab', name); drawTabs(); };
  E.openSound = name => { E.selSound = name; E.setTab('sound'); fire('sound-select', name); timeline.renderSound(); };
  E.soundLength = name => E.soundInfo?.[name]?.duration ?? null;
  E.fadeOut = () => +(E.project?.mix?.fade_out ?? 0.5);          // the mix's end fade (tools/mixlib.py default 0.5 s)

  // reading-time estimate
  let readJob = 0;
  const scheduleReading = debounce(async () => {
    if (!E.CW) return;
    const job = ++readJob;
    fire('reading-start');
    const r = await measure(E.CW, E.editable ? E.V : null, () => job === readJob, E.view?.duration);
    if (!r) return;
    E.reading = r;
    timeline.renderReading(); fire('reading');
  }, 300);

  // ---------- playback ----------
  E.isPlaying = () => audio.playing;
  E.subscribeAudio = f => audio.subscribe(f);
  E.stopPlayback = () => audio.stop();
  E.soundUrls = () => Object.fromEntries(Object.values(E.sounds || {}).filter(s => s.file).map(s => [s.name, { url: s.file + `?${E.status.modified}`, loudest_at: s.loudest_at }]));
  E.togglePlay = async () => {
    if (audio.playing) return audio.stop();
    if (!E.view) return;
    if (E.t >= E.view.duration - 0.1) E.seek(0);
    await audio.play({ from: E.t, duration: E.view.duration, music: E.status.music.edit ? `/videos/${slug}/audio/music_edit.wav?${musicStamp}` : null,
      cues: E.cues, sounds: E.soundUrls(), fadeOut: E.fadeOut(), onTick: s => E.seek(s), onEnd: () => {} });
  };
  let musicStamp = Date.now();
  async function loadMusicEnv() {
    E.musicEnv = null;
    if (!E.status.music.edit) { timeline.renderWave(); return; }
    const buf = await audio.load(`/videos/${slug}/audio/music_edit.wav?${musicStamp}`);
    E.musicEnv = buf ? peaks(buf) : null;
    timeline.renderWave();
  }
  E.reloadMusic = () => { audio.invalidate('music_edit'); musicStamp = Date.now(); loadMusicEnv(); };

  // ---------- reloading from disk ----------
  E.refresh = async (what = {}) => {
    const d = await videosApi.get(slug);
    const pageAppeared = !E.status.page && d.status.page;
    E.status = d.status; E.takes = d.takes; E.sounds = d.sounds; E.caption = d.caption;
    if (what.project !== false && JSON.stringify(d.project) !== projectSaved) { E.project = d.project; projectSaved = JSON.stringify(d.project); fire('project'); }
    fire('status');
    if (pageAppeared) { location.reload(); return d; }
    return d;
  };
  // index.html changed on disk (the assistant, a text editor, zwsp): new data is applied live and can be undone;
  // new animation code reloads the preview; if we have unsaved edits the user decides.
  const BLOCK = /<script type="application\/json" id="video">\n?([\s\S]*?)\n?<\/script>/;
  let pageCode = null;
  async function readPage() {
    const html = await (await fetch(`/videos/${slug}/index.html?raw=${Date.now()}`)).text();
    const m = html.match(BLOCK);
    return { code: html.replace(BLOCK, ''), data: m ? JSON.parse(m[1]) : null };
  }
  if (E.status.page) readPage().then(p => { pageCode = p.code; }).catch(() => {});
  function takeData(data, keepHistory = true) {
    const was = E.editable;
    E.V = data; E.editable = !!data;
    saved = JSON.stringify(data);
    if (!E.editable || !was || !keepHistory) { hist = [saved]; hi = 0; }            // undo never crosses into another kind of page
    else { hist = hist.slice(0, hi + 1); if (hist[hi] !== saved) { hist.push(saved); hi++; } }
    drawStatus(); fire('data');
  }
  async function pageChanged() {
    if (!E.status.page) { await E.refresh(); return; }
    const p = await readPage();
    const codeChanged = pageCode !== null && p.code !== pageCode, dataChanged = JSON.stringify(p.data) !== saved;
    pageCode = p.code;
    if (!codeChanged && !dataChanged) return;
    if (dataChanged && E.dirty()) { conflict(p.data, codeChanged); return; }
    if (dataChanged) takeData(p.data, !codeChanged);
    if (codeChanged || !E.PW?.setVideo) { await E.refresh({ project: false }); await loadPreview(); }
    else { E.apply(); E.renderAll(); }
    toast(codeChanged ? 'The page’s code changed - preview reloaded' : 'Updated from disk · ⌘Z undoes it', { type: 'ok' });
  }
  // after the event stream reconnects (sleep, a server restart) anything may have changed: catch up
  const offReconnect = on(async e => {
    if (e.type !== 'connection' || !e.up || !e.again || destroyed) return;
    await E.refresh();
    if (E.status.page) await pageChanged();
  });
  const offEvents = on(async e => {
    if (e.type === 'brand:changed' && E.status.page) return loadPreview();   // a new logo (Settings → Brand) - lib/brand/brand.js is a script: reload
    if (e.slug !== slug) return;
    if (e.type === 'files:changed') {
      const f = e.files;
      if (f.includes('index.html')) await pageChanged();
      if (f.includes('costs.jsonl') && !f.some(x => x === 'project.json' || x.startsWith('audio'))) E.refresh({ project: false });
      if (f.some(x => x === 'project.json' || x.startsWith('audio'))) {
        await E.refresh();
        if (f.some(x => x.startsWith('audio/music_edit'))) E.reloadMusic();
        for (const x of f) { const m = /^audio\/sfx_(.+)\.(flac|json)$/.exec(x); if (m) audio.invalidate(`sfx_${m[1]}`); }
      }
      if (f.some(x => /\.(png|jpe?g|webp)$/.test(x) && !x.includes('/'))) loadPreview();
    }
    if (e.type === 'job:end' && ['mix', 'draft', 'final', 'edit', 'sfx', 'choose', 'music'].includes(e.kind)) E.refresh({ project: e.kind !== 'mix' });
  });

  // ---------- layout ----------
  const statusPill = h('span.pill');
  function drawStatus(state) {
    if (!E.status.page && E.assistantRunning) { statusPill.className = 'pill'; fill(statusPill, spinner(), 'Creating video…'); }
    else if (!E.editable) { statusPill.className = 'pill'; statusPill.textContent = E.status.page ? 'Preview only' : 'No composition'; }
    else if (state === 'saving') { statusPill.className = 'pill'; fill(statusPill, spinner(), 'Saving…'); }
    else if (saveError) { statusPill.className = 'pill bad'; statusPill.textContent = 'Not saved'; }
    else if (E.dirty()) { statusPill.className = 'pill warn'; statusPill.textContent = 'Edited'; }
    else { statusPill.className = 'pill ok'; fill(statusPill, icon('check'), 'Saved'); }
    undoBtn.disabled = hi === 0; redoBtn.disabled = hi >= hist.length - 1;
    const v = E.view || E.V;
    fill(titleEl, h('b.km', E.status.title), h('small', slug, v ? ` · ${v.duration.toFixed(1)} s${v.beat ? ` · ${Math.round(60 / v.beat.period)} bpm` : ''}` : ''));
  }
  const undoBtn = h('button.ghost.icon', { onclick: () => hi > 0 && restore(hi - 1), title: 'Undo (⌘Z)' }, icon('undo'));
  const redoBtn = h('button.ghost.icon', { onclick: () => hi < hist.length - 1 && restore(hi + 1), title: 'Redo (⇧⌘Z)' }, icon('redo'));
  const titleEl = h('div.vtitle');
  const readPill = h('button.pill', { onclick: () => E.setTab('checks'), title: 'Live reading-time estimate - the Checks panel runs the full check' }, 'Reading time…');
  const jb = jobsButton(slug);
  const aiBtn = h('button', { onclick: () => toggleAI(), title: 'Assistant (⌘J)' }, icon('sparkles'), 'Assistant');
  const top = h('div.top',
    h('button.ghost.icon', { onclick: () => (location.hash = '#/'), title: 'All videos' }, icon('back')), logoMark(), titleEl, statusPill,
    h('div.sep'), undoBtn, redoBtn, h('div.spacer'), readPill, costPill(E), jb,
    h('button', { onclick: () => E.setTab('render') }, icon('film'), 'Render'), aiBtn,
    h('button.ghost.icon', { onclick: openSettings, title: 'Settings' }, icon('settings')));
  E.on('reading', () => {
    const short = (E.reading || []).filter(isShort);
    readPill.className = 'pill ' + (short.length ? 'bad' : 'ok');
    fill(readPill, icon(short.length ? 'alert' : 'check'), short.length ? `${short.length} block${short.length > 1 ? 's' : ''} too short to read` : `Reading time OK · ${E.reading.length} blocks`);
  });
  E.on('reading-start', () => { if (!E.reading) readPill.textContent = 'Reading time…'; });

  const tabsEl = h('div.tabs'), pane = h('div.pane');
  const panels = {};
  const make = { edit: editPanel, music: musicPanel, sound: soundPanel, checks: checksPanel, render: renderPanel };
  function drawTabs() {
    fill(tabsEl, ...TABS.map(([k, label, ic]) => h('button' + (E.tab === k ? '.on' : ''), { onclick: () => E.setTab(k) }, icon(ic), label)));
    panels[E.tab] ??= make[E.tab](E);
    fill(pane, panels[E.tab].el);
    panels[E.tab].show?.();
  }
  const guide = guided && E.editable && stepGuide([
    ['Preview a scene', 'Press Play to watch the video. Select a scene in the timeline below to work on it.'],
    ['Try editing the text', 'In Edit, select a text field for your scene. Changes save as you type. Use Undo to reverse an edit.'],
    ['Check the video', 'Use Checks to review timing and text before you export.'],
    ['Export your video', 'The Render panel lists the steps to create an MP4. Start the render when you’re ready.'],
  ], { select: i => E.setTab(['edit', 'edit', 'checks', 'render'][i]) });
  if (guide) E.tab = 'edit';
  const side = h('div.side', guide && guide.box, tabsEl, pane);
  const timeline = createTimeline(E);
  const assistant = assistantPanel(E);
  let aiOpen = localStorage.getItem('ed:ai') !== '0';
  const aiWrap = h('div', { style: { display: 'flex', minHeight: 0 } }, assistant.el);
  function toggleAI(open = !aiOpen) {
    aiOpen = open; localStorage.setItem('ed:ai', open ? '1' : '0');
    aiWrap.hidden = !open; aiBtn.classList.toggle('on', open);
    requestAnimationFrame(fit);
    if (open) assistant.focus();
  }
  E.openAssistant = () => toggleAI(true);
  E.ask = (text, opts) => { toggleAI(true); return assistant.send(text, opts); };
  E.draft = (text) => { toggleAI(true); assistant.draft(text); };
  E.askAbout = (about, text) => { toggleAI(true); return assistant.askAbout(about, text); };
  E.askBuild = notes => { toggleAI(true); assistant.build(notes); };
  const ed = h('div.ed', top, h('div.ed-mid', stage, side, aiWrap), timeline.el);
  root.append(ed, checker);
  if (!E.status.page) { timeline.el.hidden = true; readPill.hidden = true; stage.querySelector('.stage-tools').hidden = true; }
  toggleAI(aiOpen);
  drawTabs(); drawStatus();

  // ---------- keys ----------
  const onKey = e => {
    if (destroyed) return;
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); E.save(); return; }
    if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); toggleAI(); return; }
    if (typing) return;
    if (e.key === ' ') { e.preventDefault(); E.togglePlay(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { audio.stop(); E.seek(E.t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey && E.view?.beat ? E.view.beat.period : 1 / 30)); }
    else if (e.key === 'Home') E.seek(0);
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redoBtn.click() : undoBtn.click(); }
  };
  addEventListener('keydown', onKey);
  const onResize = debounce(fit, 60);
  addEventListener('resize', onResize);
  const beforeUnload = e => { if (E.dirty()) { E.save(); e.preventDefault(); } };
  addEventListener('beforeunload', beforeUnload);

  // the preview loads in the background: the view is usable (and can be left) right away
  loadPreview().then(() => { if (!destroyed) loadMusicEnv(); });
  E.on('saved', drawStatus);
  const offSettings = onSettings(() => scheduleReading());   // Settings → Reading changes what each block needs
  const pending = sessionStorage.getItem(`build:${slug}`);
  if (pending) { sessionStorage.removeItem(`build:${slug}`); const b = JSON.parse(pending); assistant.build(b.notes, b.provider); }

  const unmount = () => {
    destroyed = true;
    audio.stopAll();
    offEvents(); offReconnect(); offSettings(); jb.cleanup?.(); audio.close(); assistant.destroy?.();
    Object.values(panels).forEach(p => p.destroy?.());
    removeEventListener('keydown', onKey); removeEventListener('resize', onResize); removeEventListener('beforeunload', beforeUnload);
    checker.remove();
  };
  unmount.canLeave = async () => { if (E.dirty()) { try { await E.save(); } catch { return confirmDialog('Leave without saving?', 'Your last edits could not be saved.', 'Leave', true); } } return true; };
  return unmount;
}
