// Sound: every effect the page plays (its cue() calls) with a level trim and mute (the JSON block's "sound",
// applied by lib/video.js), its generated takes and prompt (project.json "sfx"), new effects, the library, and
// the mix with its level report.
import { h, icon, toast, spinner, debounce, modal, humanize, fill, confirmDialog } from '../ui.js';
import { runJob, startJob, on, videosApi, api, removeWithUndo } from '../api.js';
import { getSettings, onSettings } from '../settings.js';

const MODELS = [['elevenlabs', 'ElevenLabs v2 · body, resonance, pitch, designed & UI'], ['mmaudio', 'MMAudio v2 · crisp small detail, hissy nature beds'],
  ['sonilo', 'Sonilo · even whooshes, soft UI']];

export function soundPanel(E) {
  const el = h('div');
  let openName = E.selSound, lib = null, libQuery = '', mixState = null, jobsBySound = new Map();
  let caps = { sfx: false, fal: false, elevenlabs: false };
  getSettings().then(s => { caps = s.capabilities || caps; draw(); }).catch(() => {});
  const saveSoon = debounce(() => E.saveProject(), 700);
  const models = () => caps.fal ? MODELS : MODELS.slice(0, 1);

  const names = () => {
    const used = [...new Set(E.cues.map(c => c.name))];
    const spec = Object.keys(E.project?.sfx || {}).filter(n => !used.includes(n));
    return [...used, ...spec];
  };
  const trim = n => E.V?.sound?.[n] || {};
  function setTrim(n, patch) {
    if (!E.editable) return;
    const cur = { ...trim(n), ...patch };
    if (!cur.db) delete cur.db;
    if (!cur.mute) delete cur.mute;
    E.V.sound = { ...(E.V.sound || {}) };
    if (Object.keys(cur).length) E.V.sound[n] = cur; else delete E.V.sound[n];
    if (!Object.keys(E.V.sound).length) delete E.V.sound;
    E.apply(); E.renderAll();
  }
  const commitSoon = debounce(() => E.commit(), 400);

  async function generate(n) {
    await E.saveProject();                     // effects are made from project.json on disk
    const j = await startJob(E.slug, 'sfx', { names: [n] });
    jobsBySound.set(n, j.id); draw();
  }
  async function choose(n, take) {
    try { await runJob(E.slug, 'choose', { name: n, take }); E.audio.invalidate(`sfx_${n}`); await E.refresh(); toast(`“${n}” now uses take ${take}`, { type: 'ok' }); }
    catch (e) { toast(e.message, { type: 'bad' }); }
  }

  function soundCard(n) {
    const info = E.sounds?.[n], spec = E.project?.sfx?.[n], uses = E.cues.filter(c => c.name === n), t = trim(n), isOpen = openName === n;
    const key = `sfx:${n}`, playing = E.audio.clipKey === key, jobId = jobsBySound.get(n), busy = jobId && ['running', 'queued'].includes(jobStatus.get(jobId));
    const src = info?.source === 'generated' ? (info.model === 'mmaudio' ? 'MMAudio' : info.model === 'sonilo' ? 'Sonilo' : 'ElevenLabs') : info?.source === 'library' ? 'Library' : 'Missing';
    const db = h('span.db', `${(t.db || 0) > 0 ? '+' : ''}${(t.db || 0).toFixed(1)} dB`);
    const slider = h('input', { type: 'range', min: -12, max: 12, step: 0.5, value: t.db || 0, disabled: !E.editable, 'aria-label': `${n} level`,
      oninput: e => { setTrim(n, { db: +e.target.value }); db.textContent = `${+e.target.value > 0 ? '+' : ''}${(+e.target.value).toFixed(1)} dB`; commitSoon(); } });
    const head = h('div.sound-head',
      h('button.play' + (playing ? '.on' : ''), { disabled: !info?.file, title: 'Play the effect', onclick: () => (playing ? E.audio.stopClip() : E.audio.playClip(info.file + `?${E.status.modified}`, key).catch(err => toast(err.message, { type: 'bad' }))) },
        icon(playing ? 'stop' : 'play')),
      h('div.grow', { style: { flex: 1, minWidth: 0 } },
        h('div.row', h('span.name', n), h('span.chip' + (src === 'Missing' ? '.bad' : src === 'Library' ? '.blue' : ''), src),
          busy && h('span.row', { style: { gap: '4px' } }, spinner(), h('span.muted', { style: { fontSize: '11px' } }, 'generating'))),
        h('div.t2.muted', { style: { fontSize: '12px', marginTop: '2px' } }, uses.length ? `${uses.length} cue${uses.length > 1 ? 's' : ''}: ` : 'Not used by the page yet',
          uses.slice(0, 6).map((c, k) => h('a', { href: '#', onclick: e => { e.preventDefault(); E.seek(c.t); }, style: { marginRight: '6px' } }, `${c.t.toFixed(2)}s`)), uses.length > 6 ? '…' : '')),
      h('button.icon.ghost' + (t.mute ? '.on' : ''), { disabled: !E.editable, title: t.mute ? 'Unmute' : 'Mute every cue of this sound', onclick: () => { setTrim(n, { mute: !t.mute }); E.commit(); draw(); } }, icon(t.mute ? 'mute' : 'volume')),
      (info?.source === 'generated' || spec) && h('button.icon.ghost', { title: 'Delete this effect', onclick: () => deleteEffect(n, uses.length) }, icon('trash')),
      h('button.icon.ghost', { title: isOpen ? 'Close' : 'Takes and prompt', onclick: () => { openName = isOpen ? null : n; E.selSound = openName; E.renderAll(); draw(); } }, icon(isOpen ? 'chevDown' : 'chevRight')));
    const card = h('div.sound' + (isOpen ? '.sel' : ''), head, h('div.trim', { style: { padding: '0 12px 10px' } }, h('span.muted', { style: { fontSize: '12px', width: '38px' } }, 'Level'), slider, db));
    if (!isOpen) return card;
    const body = h('div.sound-body');
    if (spec) {
      const set = (k, v) => { const cur = E.project.sfx[n]; if (v === undefined) delete cur[k]; else cur[k] = v; saveSoon(); };   // looked up when it fires
      const modelAvailable = caps.fal || (spec.model || 'elevenlabs') === 'elevenlabs';
      body.append(
        h('label.field', 'Prompt', h('textarea', { rows: 3, oninput: e => set('prompt', e.target.value) }, spec.prompt)),
        h('div.row', h('label.field', { style: { flex: 3 } }, 'Model', h('select', { onchange: e => set('model', e.target.value === 'elevenlabs' ? undefined : e.target.value) },
          models().map(([v, l]) => h('option', { value: v, selected: (spec.model || 'elevenlabs') === v }, l)))),
          h('label.field', { style: { flex: 1 } }, 'Seconds', h('input', { type: 'number', step: 0.1, value: spec.seconds, onchange: e => set('seconds', +e.target.value) }))),
        !modelAvailable && h('div.callout.warn', 'This effect uses a fal.ai-only model. Add a fal.ai key or change it to ElevenLabs.'),
        h('div.row', h('button.sm.primary', { disabled: busy || !caps.sfx || !modelAvailable, onclick: () => generate(n) }, busy ? spinner() : icon('sparkles'), info?.takes?.length ? 'Regenerate' : 'Generate'),
          h('span.hint', 'Unchanged takes come from the cache; a new prompt costs about $0.01.')));
    } else if (info?.source === 'library') body.append(h('div.hint', 'A library sound (library/sfx). Swap it by asking the assistant, or add a generated effect.'));
    if (info?.takes?.length) {
      if (info.strip) body.append(h('img.strip', { src: info.strip, alt: 'Waveforms of the takes' }));
      body.append(h('div.list', info.takes.map(tk => {
        const k2 = `sfxtake:${n}:${tk.take}`, p2 = E.audio.clipKey === k2, chosen = tk.take === info.chosen;
        return h('div.item' + (chosen ? '.sel' : ''),
          h('button.play' + (p2 ? '.on' : ''), { onclick: () => (p2 ? E.audio.stopClip() : E.audio.playClip(tk.file + `?${E.status.modified}`, k2)) }, icon(p2 ? 'stop' : 'play')),
          h('div.grow', h('div.t1', `Take ${tk.take}`, chosen && h('span.chip.accent', 'In use'), tk.clipped && h('span.chip.bad', 'Clipped')),
            h('div.t2', `${tk.length?.toFixed?.(2) ?? '?'} s · loudest at ${tk.loudest_at?.toFixed?.(2) ?? '?'} s${tk.snr != null ? ` · SNR ${tk.snr} dB` : ''}`)),
          chosen ? null : h('button.sm', { onclick: () => choose(n, tk.take) }, 'Use'),
          chosen ? null : h('button.icon.ghost', { title: 'Delete this take', onclick: () => removeWithUndo(`/api/videos/${E.slug}/sounds/${encodeURIComponent(n)}/takes/${tk.take}`, `take ${tk.take} of “${n}”`, () => E.refresh()) }, icon('trash')));
      })));
    }
    body.append(h('div.row', h('button.sm', { onclick: () => E.ask(`About the “${n}” sound effect: `) }, icon('sparkles'), 'Ask about this sound')));
    card.append(body);
    return card;
  }
  const jobStatus = new Map();

  async function deleteEffect(n, cues) {
    const ok = await confirmDialog(`Delete “${n}”?`, `Its takes go to the Trash and it leaves project.json.${cues ? ` The page still has ${cues} cue${cues > 1 ? 's' : ''} for it: they're muted now (Sound trims), and the assistant can take them out of the code.` : ''} You can undo right after.`, 'Delete', true);
    if (!ok) return;
    if (E.dirty()) await E.save();
    await removeWithUndo(`/api/videos/${E.slug}/sounds/${encodeURIComponent(n)}`, `“${n}”`, () => E.refresh());
    if (openName === n) openName = null;
  }
  async function addSound() {
    const name = h('input', { placeholder: 'e.g. door-knock', spellcheck: false, class: 'mono' });
    const prompt = h('textarea', { rows: 3, placeholder: 'ElevenLabs: describe the envelope - “A single soft knock on a wooden door, close and dry, one-shot.” MMAudio: a short caption - “knocking on a wooden door”.' });
    const model = h('select', models().map(([v, l]) => h('option', { value: v }, l)));
    const secs = h('input', { type: 'number', value: 1.5, step: 0.1 });
    const ok = await modal({ title: 'New sound effect', body: h('div.stack', { style: { gap: '12px' } },
      h('label.field', 'Name (used in cue() calls)', name), h('label.field', 'Prompt', prompt),
      h('div.row', h('label.field', { style: { flex: 3 } }, 'Model', model), h('label.field', { style: { flex: 1 } }, 'Seconds', secs)),
      h('div.hint', 'Model comparisons are a starting point. Audition important sounds and check clipping; the assistant can consult the sound lessons.')),
    actions: [{ label: 'Cancel', value: false }, { label: 'Add and generate', primary: true, run: () => {
      const n = name.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
      if (!n || !prompt.value.trim()) { toast('Give it a name and a prompt', { type: 'bad' }); return false; }
      return n;
    } }] });
    if (!ok) return;
    E.project.sfx = { ...(E.project.sfx || {}), [ok]: { prompt: prompt.value.trim(), seconds: +secs.value, ...(model.value !== 'elevenlabs' ? { model: model.value } : {}) } };
    await E.saveProject();
    openName = ok;
    await generate(ok);
    toast(`Generating “${ok}”. To place it, ask the assistant where it should play.`, { action: { label: 'Ask now', run: () => E.draft(`Add the “${ok}” sound effect with cue() when `) } });
  }

  async function mix() {
    mixState = { running: true };
    draw();
    try {
      const r = await runJob(E.slug, 'mix');
      const full = await api.get(`/api/jobs/${r.id}`);
      mixState = { done: true, report: full.log.filter(l => /vs music|LUFS|->|peak/i.test(l)).slice(-30), at: Date.now() };
    } catch (e) { mixState = { error: e.message }; }
    draw();
  }

  function library() {
    const list = h('div.list');
    const drawList = () => {
      const q = libQuery.toLowerCase();
      const items = (lib || []).filter(s => !q || s.name.includes(q) || s.tags.some(t => t.includes(q)) || s.title.toLowerCase().includes(q)).slice(0, 60);
      fill(list, ...(items.length ? items.map(s => {
        const k = `lib:${s.name}`, p = E.audio.clipKey === k;
        return h('div.item', h('button.play' + (p ? '.on' : ''), { disabled: !s.available, onclick: () => (p ? E.audio.stopClip() : E.audio.playClip(s.url, k)) }, icon(p ? 'stop' : 'play')),
          h('div.grow', h('div.t1.mono', s.name, !s.available && h('span.chip', 'not downloaded')), h('div.t2', [s.title, s.tags.slice(0, 3).join(', ')].filter(Boolean).join(' · '))),
          h('button.sm', { onclick: () => E.draft(`Use the library sound “${s.name}” (cue('${s.name}', …)) when `) }, 'Use…'));
      }) : [h('div.empty', lib ? 'Nothing matches.' : 'Loading…')]));
    };
    if (!lib) api.get('/api/library').then(l => { lib = l; drawList(); });
    drawList();
    return h('details', h('summary', { style: { cursor: 'pointer', color: 'var(--muted)' } }, 'Sound library'),
      h('div.stack', { style: { marginTop: '10px' } }, h('input', { placeholder: 'Search by name or tag…', value: libQuery, oninput: e => { libQuery = e.target.value; drawList(); } }), list));
  }

  function draw() {
    const list = names();
    fill(el,
      h('div.sec', h('h2', 'Sound effects', h('div.spacer'), E.project && h('button.xs', { disabled: !caps.sfx, onclick: addSound }, icon('plus'), 'New effect')),
        !caps.sfx && h('div.callout', { style: { marginBottom: '10px' } }, 'Sound effects are optional. Add a fal.ai or ElevenLabs key in Settings to generate them; renders will skip unavailable cues.'),
        !E.editable && h('div.callout', { style: { marginBottom: '10px' } }, 'Level trims need an editable video; takes and prompts work.'),
        list.length ? list.map(soundCard) : h('div.empty', E.status.page ? 'This page plays no sound effects yet.' : 'No composition yet.')),
      h('div.sec', h('h2', 'Mix'),
        h('p.lead', 'The mix puts the music cut and every cue together at -14 LUFS (tools/mixlib.py). Drafts and final renders mix first automatically.'),
        h('div.row', h('button', { disabled: mixState?.running, onclick: mix }, mixState?.running ? spinner() : icon('wave'), mixState?.running ? 'Mixing…' : 'Mix now'),
          E.status.mix && h('span.chip' + (E.status.mix.fresh ? '.ok' : '.warn'), E.status.mix.fresh ? 'Up to date' : 'Older than the latest edit')),
        mixState?.error && h('div.callout.bad', { style: { marginTop: '10px' } }, mixState.error),
        mixState?.done && h('div.stack', { style: { marginTop: '10px' } },
          h('img.strip', { src: `/videos/${E.slug}/audio/mix.png?${mixState.at}`, alt: 'Mix waveform: scene starts in cyan, cues in yellow' }),
          h('pre.mono', { style: { whiteSpace: 'pre-wrap', color: 'var(--muted)', fontSize: '11px' } }, mixState.report.join('\n')))),
      h('div.sec', library()));
  }

  const offs = [onSettings(s => { caps = s.capabilities || caps; draw(); }),
    E.on('project', () => { if (!el.contains(document.activeElement)) draw(); }), E.on('status', () => { if (!el.contains(document.activeElement)) draw(); }),
    E.on('sound-select', n => { openName = n; draw(); setTimeout(() => el.querySelector('.sound.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }),
    E.audio.subscribe(() => { if (!el.contains(document.activeElement) || document.activeElement.tagName === 'BUTTON') draw(); }),
    on(e => {
      if (!e.type.startsWith('job:') || e.slug !== E.slug) return;
      if (e.status) jobStatus.set(e.id, e.status);
      if (e.type === 'job:end' && [...jobsBySound.values()].includes(e.id)) { draw(); if (e.status === 'done') toast('Sound effect ready', { type: 'ok' }); }
    })];
  return { el, show: draw, destroy: () => offs.forEach(f => f()) };
}
export { humanize, videosApi };
