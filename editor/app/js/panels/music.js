// Music: the take in use and its cut (start offset, or bars dropped), the takes on disk (audition, waveform,
// quiet-intro check), and the Lyria prompt (project.json "music") with Generate.
// Using a take = measure it, cut it so beat 0 lands at 0.05 s, measure the cut, and move the timeline's beat grid
// to it. Scenes are in beats, so they stay on the music.
import { h, icon, toast, spinner, debounce, ago, confirmDialog, modelName, fill } from '../ui.js';
import { runJob, startJob, on, api, removeWithUndo } from '../api.js';
import { jobs } from '../jobs.js';
import { peaks, drawWave } from '../audio.js';
import { getSettings, onSettings } from '../settings.js';

const MODELS = [['', 'Default (Lyria 3.5 · Gemini API)'], ['lyria-3.5', 'Lyria 3.5 · Gemini API']];
const START = 'Starts right away on the first beat, clearly audible from the very first second: no silence, no fade-in, no quiet ambient intro.';
// A blank prompt to fill in (or let the assistant write from the article): the sections are 4-bar phrases at 80 bpm,
// the only fixed part is that a short opens at full level.
const STARTER = {
  model: null, seconds: 36, bpm: 80, key: null, reference_image: false, gain: 0.9, offset: 0, segments: null, take: null,
  style: '',
  sections: [['0:00', '0:12', 'Opening', START, 5], ['0:12', '0:24', 'Middle', '', 6], ['0:24', '0:36', 'Ending', '', 7]],
};
const phrase = bpm => (16 * 60 / (bpm || 80)).toFixed(1).replace(/\.0$/, '');   // seconds in 4 bars of 4/4

export function musicPanel(E) {
  const el = h('div');
  const analysis = new Map();        // take tag -> analyze_music result
  const envs = new Map();            // take tag -> waveform envelope
  let open = null, busy = null, busyLocal = false, genJob = null, takesN = null;   // takesN: the count picked here (else the settings' default)
  let defaultN = 1, hasGemini = false;
  getSettings().then(s => { defaultN = s.musicTakes || 1; hasGemini = !!s.capabilities?.music; if (takesN == null) draw(); }).catch(() => {});
  const m = () => E.project?.music;
  const saveSoon = debounce(async () => { await E.saveProject(); flash('Prompt saved'); }, 700);
  const flash = t => { const s = el.querySelector('[data-saved]'); if (s) { s.textContent = t; setTimeout(() => (s.textContent = ''), 1500); } };

  async function measureTake(tag) {
    if (analysis.has(tag)) return analysis.get(tag);
    const take = E.takes.find(t => t.tag === tag);
    const r = await runJob(E.slug, 'analyze', { file: take.file });
    analysis.set(tag, r.result);
    return r.result;
  }
  // Both run as one server job (measure, cut, measure the cut, move the page's beat grid), so they finish even if this
  // page is closed; the new grid reaches the editor as a change on disk (⌘Z undoes it).
  function done(r) {
    const g = r.result?.grid, old = r.result?.old;
    E.reloadMusic();
    if (g && r.result.onGrid != null && r.result.onGrid < 0.6) toast(`Beat grid moved to ${g.bpm.toFixed(1)} bpm, but only ${Math.round(r.result.onGrid * 100)}% of the cut’s beats sit on it - a splice may be off the beat. Check the log.`, { type: 'bad' });
    else if (g) toast(`Beat grid: ${g.bpm.toFixed(1)} bpm, beat 0 at ${g.phase.toFixed(3)} s${old ? ` (was ${(60 / old.period).toFixed(1)} bpm)` : ''}. ⌘Z puts the old grid back; the cut stays.`, { type: 'ok' });
    else toast('No steady beat found in the cut - the timeline keeps its grid', { type: 'bad' });
  }
  async function cutAndMeasure(label) {
    busy = label; busyLocal = true; draw();
    try {
      if (E.dirty()) await E.save();
      await E.saveProject();                    // the cut is made from project.json on disk
      done(await runJob(E.slug, 'cut'));
    } catch (e) { toast('Cutting the music failed: ' + e.message, { type: 'bad' }); }
    busy = null; busyLocal = false; draw();
  }
  async function useTake(tag) {
    busy = `Using take ${tag}: measuring, cutting, moving the beat grid…`; busyLocal = true; draw();
    try {
      if (E.dirty()) await E.save();
      await E.saveProject();
      done(await runJob(E.slug, 'use', { tag }));
      await E.refresh();
    } catch (e) { toast('Could not use the take: ' + e.message, { type: 'bad' }); }
    busy = null; busyLocal = false; draw();
  }

  function takeRow(t) {
    const inUse = m()?.take === t.tag, key = `take:${t.tag}`, playing = E.audio.clipKey === key;
    const badges = [];
    if (t.model) badges.push(h('span.chip', modelName(t.model)));
    if (t.seconds) badges.push(h('span.chip', `${t.seconds.toFixed(0)} s`));
    if (t.ramp != null) badges.push(t.ramp > 1 ? h('span.chip.bad', { title: 'Takes this long from its first sound to full level - a quiet intro. Try a prompt with a clearly audible opening.' }, `Quiet intro ${t.ramp.toFixed(1)} s${t.roll ? ' · best of 3 tries' : ''}`)
      : h('span.chip.ok', { title: `Full level within ${t.ramp.toFixed(1)} s of the first sound` }, 'Starts at full level'));
    const row = h('div.item' + (inUse ? '.sel' : '') + '.clickable', { onclick: e => { if (e.target.closest('button')) return; open = open === t.tag ? null : t.tag; draw(); } },
      h('button.play' + (playing ? '.on' : ''), { title: playing ? 'Stop' : 'Play this take', onclick: () => (playing ? E.audio.stopClip() : E.audio.playClip(`/videos/${E.slug}/${t.file}`, key).catch(err => toast(err.message, { type: 'bad' }))) },
        icon(playing ? 'stop' : 'play')),
      h('div.grow', h('div.t1', `Take ${t.tag}`, inUse && h('span.chip.accent', 'In use')), h('div.row.wrap', { style: { gap: '4px', marginTop: '3px' } }, badges, h('span.t2', ago(t.mtime)))),
      inUse ? null : h('button.sm', { disabled: !!busy, onclick: () => useTake(t.tag) }, 'Use'),
      inUse ? null : h('button.icon.ghost', { title: 'Delete this take', onclick: () => removeWithUndo(`/api/videos/${E.slug}/takes/${t.tag}`, `take ${t.tag}`, () => E.refresh()) }, icon('trash')));
    if (open !== t.tag) return row;
    const cv = h('canvas.wave', { title: 'Click to play from here' });
    const a = analysis.get(t.tag);
    const drawCv = () => drawWave(cv, envs.get(t.tag), { to: Math.min(60, t.seconds || 60),
      marks: a?.bars?.map(b => ({ t: b.t, color: 'rgba(255,255,255,.18)' })) || [], playhead: E.audio.clipKey === key ? E.audio.clipTime() : null });
    cv.onclick = e => { const r = cv.getBoundingClientRect(); E.audio.playClip(`/videos/${E.slug}/${t.file}`, key, { from: (e.clientX - r.left) / r.width * Math.min(60, t.seconds || 60) }); };
    if (!envs.has(t.tag)) E.audio.load(`/videos/${E.slug}/${t.file}`).then(b => { if (b) { envs.set(t.tag, peaks(b, 50)); drawCv(); } });
    requestAnimationFrame(drawCv);
    const detail = h('div', { style: { padding: '4px 12px 12px', background: 'var(--bg-2)', borderTop: '1px solid var(--line)' } }, cv,
      h('div.hint', a?.grid ? `${a.grid.bpm.toFixed(1)} bpm · ${a.grid.used}/${a.grid.total} onsets on the grid · lines mark bars` : 'Lines mark bars once the take is measured.',
        !a && h('button.xs.ghost', { style: { marginLeft: '6px' }, onclick: async () => { await measureTake(t.tag); draw(); } }, 'Measure')),
      t.prompt && h('details', { style: { marginTop: '6px' } }, h('summary.muted', { style: { cursor: 'pointer', fontSize: '12px' } }, 'Prompt'), h('pre.mono', { style: { whiteSpace: 'pre-wrap', color: 'var(--muted)', marginTop: '6px' } }, t.prompt)));
    return h('div', row, detail);
  }

  function cutEditor() {
    const mm = m(), a = analysis.get(mm.take);
    const period = E.editable ? E.V.beat.period : a?.grid?.period || 0.75;
    const mode = mm.segments ? 'bars' : 'offset';
    const off = h('input', { type: 'number', step: 0.01, value: (+mm.offset || 0).toFixed(3), style: { width: '96px' },
      onchange: e => { m().offset = Math.max(0, +e.target.value || 0); E.saveProject(); } });
    const nudge = d => { const cur = m(); cur.offset = Math.max(0, +((+cur.offset || 0) + d).toFixed(4)); off.value = cur.offset.toFixed(3); E.saveProject(); };
    const offsetUi = h('div.stack',
      h('div.row', h('span.muted', 'Start the take at'), off, h('span.muted', 's')),
      h('div.row.wrap', h('button.xs', { onclick: () => nudge(-period) }, '−1 beat'), h('button.xs', { onclick: () => nudge(-0.05) }, '−0.05 s'),
        h('button.xs', { onclick: () => nudge(0.05) }, '+0.05 s'), h('button.xs', { onclick: () => nudge(period) }, '+1 beat')),
      h('div.hint', 'The cut starts here; the measured beat 0 should land at about 0.05 s.'));
    let barsUi;
    if (!a) barsUi = h('div.row', h('button.sm', { disabled: !!busy, onclick: async () => { busy = 'Measuring…'; draw(); try { await measureTake(mm.take); } catch (e) { toast(e.message, { type: 'bad' }); } busy = null; draw(); } },
      icon('wave'), 'Measure the take to drop bars'));
    else if (!a.grid) barsUi = h('div.hint.bad', 'No steady beat in this take, so bars can’t be dropped.');
    else {
      const dropped = new Set(droppedBars(mm, a));
      const rows = a.bars.map(b => h('tr', { class: dropped.has(b.beat) ? 'muted' : '' },
        h('td', h('input', { type: 'checkbox', checked: dropped.has(b.beat), onchange: e => { e.target.checked ? dropped.add(b.beat) : dropped.delete(b.beat); m().segments = segmentsFrom(a, dropped); m().offset = 0; E.saveProject(); draw(); } })),
        h('td.num', `${b.beat}-${b.beat + 4}`), h('td.num', `${b.t.toFixed(2)} s`), h('td', b.top.join(' ')), h('td.num', b.db.toFixed(0)),
        h('td.num', b.sim == null ? '' : h('span' + (b.sim > 0.95 ? '.chip.blue' : ''), { title: b.sim > 0.95 ? 'Same harmony as the bar before: dropping it joins cleanly' : '' }, b.sim.toFixed(2)))));
      barsUi = h('div.stack', h('div.hint', 'Tick bars to drop them. A high “same as before” (blue) means the bar repeats the one before it, so it drops cleanly.'),
        h('div', { style: { maxHeight: '260px', overflowY: 'auto', border: '1px solid var(--line)', borderRadius: '8px' } },
          h('table.t', h('tr', h('th', 'Drop'), h('th', 'Beats'), h('th', 'Starts'), h('th', 'Notes'), h('th', 'dB'), h('th', 'Same as before')), rows)),
        mm.segments && h('div.hint.mono', 'Segments: ' + mm.segments.map(([x, y]) => `${x.toFixed(2)}-${y.toFixed(2)}`).join(', ')));
    }
    const modeSeg = h('div.seg', h('button' + (mode === 'offset' ? '.on' : ''), { onclick: () => { if (m().segments) { m().segments = null; m().offset = a?.grid ? Math.max(0, a.grid.suggested_offset) : 0; E.saveProject(); draw(); } } }, 'Trim the start'),
      h('button' + (mode === 'bars' ? '.on' : ''), { onclick: () => { if (!m().segments) { if (a?.grid) { m().segments = segmentsFrom(a, new Set()); m().offset = 0; E.saveProject(); } draw(); } } }, 'Drop bars'));
    return h('div.stack', { style: { gap: '10px' } }, modeSeg, mode === 'offset' ? offsetUi : barsUi,
      h('div.row', h('button.primary', { disabled: !!busy, onclick: () => cutAndMeasure('Cutting the music…') }, icon('scissors'), 'Apply the cut'),
        h('span.hint', 'Re-measures the beat and moves the timeline to it.')));
  }

  // Optional presets for a user who wants a starting point; new builds invent their own music direction.
  let styles = null;
  api.get('/api/music-styles').then(r => { styles = r; if (!el.contains(document.activeElement)) draw(); }).catch(() => {});
  function stylePicker() {
    if (!styles) return null;
    const cur = m().style_id;
    const sel = h('select', { onchange: async e => {
      const st = styles.styles.find(x => x.id === e.target.value);
      if (!st) return;
      if (!(await confirmDialog(`Use the “${st.name}” style?`, 'This replaces the style paragraph and the sections of the prompt (you can edit them after). Takes already made stay.', 'Use this style'))) { e.target.value = cur || ''; return; }
      Object.assign(m(), { style_id: st.id, style: st.style, sections: structuredClone(st.sections), bpm: st.bpm });
      await E.saveProject(); draw();
    } }, h('option', { value: '' }, cur && cur !== 'custom' ? '—' : 'Custom prompt'),
      styles.styles.map(st => h('option', { value: st.id, selected: cur === st.id }, `${st.name} · ${st.moods.slice(0, 3).join(', ')}`)));
    const info = styles.styles.find(x => x.id === cur);
    return h('div.stack', { style: { gap: '4px' } }, h('label.field', 'Optional music preset', sel),
      h('div.hint', info ? info.suits : 'Leave this as a custom prompt for an original direction, or choose a preset when you want a starting point.'));
  }
  // How the music ends: a fade over the last seconds (project.json "mix": {"fade_out"}), used by the mix, the renders
  // and the editor's playback; the timeline's waveform shows the taper.
  const saveMix = debounce(() => E.saveProject(), 500);
  function endingSec() {
    const mix = E.project.mix || (E.project.mix = {});
    const cur = +(mix.fade_out ?? 0.5), val = h('span.muted.num', { style: { width: '48px', textAlign: 'right' } }, `${cur.toFixed(1)} s`);
    const set = v => { (E.project.mix ||= {}).fade_out = v; val.textContent = `${v.toFixed(1)} s`; E.renderAll(); saveMix(); };
    return h('div.sec', h('h2', 'Ending'),
      h('div.trim', h('span.muted', { style: { fontSize: '12px', width: '64px' } }, 'Fade out'),
        h('input', { type: 'range', min: 0, max: 5, step: 0.1, value: cur, 'aria-label': 'Fade-out length', oninput: e => set(+e.target.value) }), val),
      h('div.row.wrap', { style: { gap: '4px' } }, [0.5, 1, 2, 3].map(v => h('button.xs', { onclick: () => { set(v); draw(); } }, `${v} s`)),
        E.editable && h('button.xs', { title: 'Fade over the last bar of music', onclick: () => { set(+(E.V.beat.period * 4).toFixed(2)); draw(); } }, 'Last bar')),
      h('div.hint', 'The music fades to silence over the last seconds of the video (the sound effects don’t). Play near the end to hear it; renders use it too.'));
  }
  function promptEditor() {
    const mm = m();
    const set = (k, v) => { m()[k] = v; saveSoon(); };   // looked up when it fires: project.json may have been reloaded
    const sections = h('div.sections', mm.sections.map((s, i) => h('div.section-row',
      h('input', { value: s[0], title: 'Start (m:ss)', oninput: e => { m().sections[i][0] = e.target.value; saveSoon(); } }),
      h('input', { value: s[1], title: 'End (m:ss)', oninput: e => { m().sections[i][1] = e.target.value; saveSoon(); } }),
      h('input', { value: s[2], title: 'Section name', oninput: e => { m().sections[i][2] = e.target.value; saveSoon(); } }),
      h('select', { title: 'Intensity 1-10', onchange: e => { m().sections[i][4] = +e.target.value; saveSoon(); } }, Array.from({ length: 10 }, (_, k) => h('option', { value: k + 1, selected: s[4] === k + 1 }, `${k + 1}/10`))),
      h('button.xs.ghost', { title: 'Remove this section', onclick: () => { m().sections.splice(i, 1); saveSoon(); draw(); } }, icon('x')),
      h('textarea', { rows: 2, oninput: e => { m().sections[i][3] = e.target.value; saveSoon(); } }, s[3]))));
    return h('div.stack', { style: { gap: '12px' } },
      stylePicker(),
      h('div.row', h('label.field', { style: { flex: 2 } }, 'Model', h('select', { onchange: e => set('model', e.target.value || null) }, MODELS.map(([v, l]) => h('option', { value: v, selected: (mm.model || '') === v }, l)))),
        h('label.field', { style: { flex: 1 } }, 'BPM', h('input', { type: 'number', value: mm.bpm, onchange: e => set('bpm', +e.target.value) })),
        h('label.field', { style: { flex: 1 } }, 'Seconds', h('input', { type: 'number', value: mm.seconds, onchange: e => set('seconds', +e.target.value) }))),
      h('label.field', 'Style: genre, instruments, mood, production', h('textarea', { rows: 5, placeholder: 'What the music is, in plain words, from the article’s mood and the video’s concept.', oninput: e => set('style', e.target.value) }, mm.style)),
      h('div.stack', h('div.row', h('span.muted', { style: { fontSize: '12px' } }, `Sections (4-bar planning reference: ${phrase(mm.bpm)} s at ${mm.bpm || 80} bpm)`), h('div.spacer'),
        h('button.xs', { onclick: () => { const secs = m().sections, last = secs.at(-1); secs.push([last?.[1] || '0:00', '', 'New section', '', 5]); saveSoon(); draw(); } }, icon('plus'), 'Section')), sections),
      h('label.check', h('input', { type: 'checkbox', checked: !!mm.reference_image, onchange: e => set('reference_image', e.target.checked) }), 'Also send the cover image (og.png) as a mood reference'),
      h('label.field', 'Notes (what the take does where)', h('textarea', { rows: 2, oninput: e => set('notes', e.target.value) }, mm.notes || '')),
      h('div.hint', `Shape the prompt from the article and your production preference. Measure each take before aligning scenes; Improve with AI can consult the relevant music lessons.`));
  }

  // a take or cut job already running (started before a reload, or by the assistant) shows as busy too
  const cutJob = () => ['use', 'cut'].map(k => jobs.latest(E.slug, k)).find(j => j && ['running', 'queued'].includes(j.status));
  function draw() {
    const cutting = cutJob();
    if (!busy && cutting) busy = `${cutting.title}…`;
    else if (busy && !cutting && !busyLocal) busy = null;
    if (!E.project) {
      fill(el, h('div.sec', h('div.callout', h('b', 'No project.json yet. '), 'It holds this video’s music and sound-effect setup (tools/project.py).'),
        h('div.row', { style: { marginTop: '12px' } }, h('button.primary', { onclick: async () => { await E.saveProject({ article: { url: E.status.url }, music: structuredClone(STARTER), sfx: {}, sfx_variants: 3, mix: { fade_out: 1.0 } }); draw(); } }, 'Set up music'),
          h('button', { onclick: () => E.ask('Create project.json for this video with music and sound-effect prompts that fit the article and what the page shows. Consult knowledge/README.md for relevant lessons and the music and sound guides under knowledge/techniques/. Don’t generate anything yet.') }, icon('sparkles'), 'Ask the assistant'))));
      return;
    }
    if (!m()) { E.project.music = structuredClone(STARTER); }
    const mm = m(), cur = E.takes.find(t => t.tag === mm.take);
    const running = genJob && ['running', 'queued'].includes(genJob.status);
    const count = h('select', { style: { width: '96px' }, 'aria-label': 'How many takes', onchange: e => { takesN = +e.target.value; } },
      [1, 2, 3, 4].map(n => h('option', { value: n, selected: n === (takesN ?? defaultN) }, `${n} take${n > 1 ? 's' : ''}`)));
    fill(el,
      h('div.sec', h('h2', 'In use'),
        cur ? h('div.stack',
          h('div.row', h('b', `Take ${mm.take}`), cur.model && h('span.chip', modelName(cur.model)), E.status.music.edit ? h('span.chip.ok', 'Cut ready') : h('span.chip.warn', 'Not cut yet')),
          E.editable && h('div.muted', `Beat grid: ${(60 / E.V.beat.period).toFixed(1)} bpm · beat 0 at ${E.V.beat.phase.toFixed(3)} s`),
          busy ? h('div.row', spinner(), h('span.muted', busy)) : cutEditor(),
          mm.notes && h('div.hint', mm.notes))
          : h('div.hint', E.takes.length ? 'Pick a take below with “Use”.' : 'No takes yet - write the prompt below and generate some.')),
      endingSec(),
      h('div.sec', h('h2', `Takes (${E.takes.length})`, h('div.spacer'), count,
        h('button.sm.primary', { disabled: running || !hasGemini, title: hasGemini ? 'Generate music' : 'Add a Gemini API key in Settings first', onclick: async () => {
          if (!m()?.style?.trim()) return toast('Describe the music in the prompt below first, or use Improve with AI.', { type: 'bad' });
          const n = +count.value;
          await E.saveProject();                   // the takes are made from project.json on disk
          genJob = await startJob(E.slug, 'music', { n });
          draw();
        } }, running ? spinner() : icon('sparkles'), running ? 'Generating…' : 'Generate')),
        !hasGemini && h('div.callout.warn', { style: { marginBottom: '10px' } }, 'A Gemini API key is required to generate music. Add it in Settings.'),
        h('div.hint', { style: { marginTop: '-4px', marginBottom: '10px' } }, 'About $0.08 and 20-40 s per take. Takes with a quiet intro are re-rolled automatically. The default count is in Settings.'),
        E.takes.length ? h('div.list', [...E.takes].reverse().map(takeRow)) : h('div.empty', 'No takes yet.')),
      h('div.sec', h('h2', 'Prompt', h('div.spacer'), h('span.muted', { dataset: { saved: '' }, style: { textTransform: 'none', letterSpacing: 0 } }),
        h('button.xs', { onclick: () => E.ask('Improve the music prompt in project.json so it fits this article and the video’s scenes. Consult knowledge/README.md for relevant music lessons and knowledge/techniques/music.md, respecting scope and current Settings. Explain the change in two sentences; don’t generate takes.') },
          icon('sparkles'), 'Improve with AI')), promptEditor()));
  }

  const offs = [onSettings(s => { defaultN = s.musicTakes || 1; hasGemini = !!s.capabilities?.music; if (takesN == null) draw(); }),
    E.on('project', () => { if (!el.contains(document.activeElement)) draw(); }), E.on('status', draw), E.audio.subscribe(() => { if (!el.contains(document.activeElement)) draw(); }),
    on(e => { if (e.slug === E.slug && ['use', 'cut'].includes(e.kind) && ['job:start', 'job:end'].includes(e.type) && !busyLocal) { if (e.type === 'job:end') E.reloadMusic(); draw(); } }),
    on(e => { if (genJob && e.id === genJob.id && e.type === 'job:end') { genJob = e; draw(); if (e.status === 'done') toast('New music takes are ready', { type: 'ok' }); } })];
  return { el, show: draw, destroy: () => offs.forEach(f => f()) };
}

// Which bars a segment list leaves out (for the checkboxes), and the segments for a set of dropped bars.
function droppedBars(mm, a) {
  if (!mm.segments) return [];
  return a.bars.filter(b => !mm.segments.some(([x, y]) => b.t + 0.1 >= x && b.t + 0.1 < y)).map(b => b.beat);
}
function segmentsFrom(a, dropped) {
  const segs = [];
  let start = null, first = true;
  for (const b of a.bars) {
    if (!dropped.has(b.beat)) { if (start == null) { start = Math.max(0, b.t - (first ? 0.05 : 0.02)); first = false; } }
    else if (start != null) { segs.push([+start.toFixed(4), +(b.t - 0.02).toFixed(4)]); start = null; }
  }
  if (start != null) segs.push([+start.toFixed(4), +a.duration.toFixed(3)]);
  return segs;
}
export { confirmDialog };
