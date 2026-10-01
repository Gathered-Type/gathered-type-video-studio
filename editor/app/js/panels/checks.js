// Checks: the gates CLAUDE.md sets before any full render (readcheck, verify), the Khmer wording check, the review
// sheets (critique) and the snapshot test - each with its result, and a "fix it" hand-off to the assistant.
import { h, icon, spinner, toast, lightbox, ago, fill, confirmDialog } from '../ui.js';
import { runJob, api, on } from '../api.js';
import { jobs } from '../jobs.js';
import { referenceReviewPrompt } from '../production-prompts.js';

export function checksPanel(E) {
  const el = h('div');
  const state = {};         // kind -> { running, result, error, at }
  let sheets = null;

  // a finished check - started here, by the assistant or before a reload - updates the panel and the editor
  function took(kind, j) {
    state[kind] = j.status === 'done' ? { result: j.result, at: j.ended || Date.now() } : { error: j.error || j.status, result: j.result, at: j.ended || Date.now() };
    if (kind === 'check' && j.result?.blocks) {
      E.reading = j.result.blocks.filter(b => b.label !== '(screen density)').map(b => ({ label: b.label, text: b.text, need: b.need, has: b.has, from: b.readableFrom, capacity: b.capacity, overlong: b.issues.some(x => x.startsWith('too much text')), exact: true }));
      E.renderAll(); E.fire?.('reading');
    }
    if (kind === 'zwsp' && j.result) E.notInArticle = j.result.missing || [];
    if (kind === 'critique') sheets = null;
    if (kind === 'snapshot') diffs = null;
  }
  async function run(kind) {
    if (E.dirty()) await E.save();
    state[kind] = { running: true };
    draw();
    try { const r = await runJob(E.slug, kind); took(kind, r); }
    catch (e) { took(kind, e.job || { status: 'failed', error: e.message }); }
    draw();
  }
  // show the latest result of each check from the jobs history (e.g. after a reload)
  for (const kind of ['check', 'verify', 'zwsp', 'snapshot']) {
    const j = jobs.latest(E.slug, kind);
    if (j && j.status === 'done') state[kind] = { result: j.result, at: j.ended };
  }

  const busy = kind => state[kind]?.running || ['running', 'queued'].includes(jobs.latest(E.slug, kind)?.status);
  const head = (title, kind, desc, label = 'Run') => h('div.row', { style: { marginBottom: '8px' } },
    h('b', title), h('div.spacer'), state[kind]?.at && !busy(kind) && h('span.muted', { style: { fontSize: '12px' } }, ago(state[kind].at)),
    h('button.sm', { disabled: busy(kind) || !E.status.page, onclick: () => run(kind) }, busy(kind) ? spinner() : icon('refresh'), busy(kind) ? 'Running…' : label));

  function readability() {
    const s = state.check, r = s?.result;
    const body = [];
    if (s?.error && !r) body.push(h('div.callout.bad', s.error));
    if (r?.blocks) {
      body.push(h('div.callout' + (r.pass ? (r.warned ? '.warn' : '.ok') : '.bad'), icon(r.pass ? 'check' : 'alert'), ' ',
        h('b', r.pass ? `All ${r.blocks.length} blocks pass` : `${r.failed} of ${r.blocks.length} blocks fail`), r.warned ? ` · ${r.warned} warning${r.warned > 1 ? 's' : ''}` : ''));
      body.push(h('table.t', { style: { marginTop: '10px' } }, h('tr', h('th', 'Block'), h('th', 'Readable'), h('th', 'Contrast'), h('th', '')),
        r.blocks.map(b => {
          const bad = b.issues.length, warn = b.warnings.length;
          return [h('tr.clickable', { onclick: () => E.seek((b.readableFrom ?? 0) + Math.min(0.5, (b.has || 0) / 2)), title: b.text },
            h('td', h('span.row', h('span.dot' + (bad ? '.bad' : warn ? '.warn' : '.ok')), b.label)),
            h('td.num', `${(b.has ?? 0).toFixed(1)} / ${b.need.toFixed(1)} s`), h('td.num', b.contrast ? `${b.contrast.toFixed(1)}:1` : ''), h('td', icon('target'))),
          (bad || warn) ? h('tr', h('td', { colspan: 4, style: { color: bad ? 'var(--bad)' : 'var(--warn)', paddingTop: 0 } }, [...b.issues, ...b.warnings].join(' · '))) : null];
        })));
      if (!r.pass || r.warned) body.push(h('button.sm', { style: { marginTop: '10px' }, onclick: () => E.ask('Fix the readcheck failures and warnings of this video (run node tools/readcheck.mjs first). Prefer lengthening scenes by whole beats or shortening text with the article’s own words; keep the story. Run readcheck again at the end.') },
        icon('sparkles'), 'Fix with the assistant'));
    } else if (!s?.running) body.push(h('p.lead', 'Language-aware reading speed, no more than three lines per block or four readable lines on screen, line spacing, contrast, the safe area and script-specific marks. Must pass before a full render.'));
    return h('div.sec', head('Readability', 'check'), body);
  }
  function determinism() {
    const s = state.verify, r = s?.result;
    return h('div.sec', head('Determinism', 'verify'),
      r?.verdict ? h('div.callout' + (r.ok ? '.ok' : '.bad'), icon(r.ok ? 'check' : 'alert'), ' ', r.verdict)
        : s?.error ? h('div.callout.bad', s.error) : h('p.lead', 'Every frame must look the same however the timeline got there - the parallel renderer depends on it.'),
      r && !r.ok && h('button.sm', { style: { marginTop: '10px' }, onclick: () => E.ask('node tools/verify.mjs reports frames that differ depending on seek order. Consult the motion lessons in knowledge/README.md, find and fix the actual cause, then run verify again.') }, icon('sparkles'), 'Fix with the assistant'));
  }
  function wording() {
    const s = state.zwsp, missing = E.notInArticle ?? s?.result?.missing;
    return h('div.sec', head('Wording', 'zwsp', '', 'Check'),
      missing == null ? h('p.lead', 'Lists every line that isn’t in the article, for a native reader to check. For Khmer it also copies the article’s word boundaries (zero-width spaces) into the text.')
        : missing.length ? h('div.stack', h('div.callout.warn', h('b', `${missing.length} line${missing.length > 1 ? 's are' : ' is'} not in the article. `), 'Have a native reader check:'),
          h('div.list', missing.map(t => h('div.item', h('span.km', { style: { fontSize: '15px', lineHeight: 1.7 } }, t)))))
          : h('div.callout.ok', icon('check'), ' Every line is the article’s own wording.'));
  }
  function review() {
    const s = state.critique;
    if (!sheets && !s?.running) api.get(`/api/videos/${E.slug}/files?dir=critique`).then(list => { sheets = list; draw(); }).catch(() => { sheets = []; });
    const names = { 'hook.jpg': 'Opening at phone size', 'beats.jpg': 'A frame on every beat', 'phone.jpg': 'Phone size' };
    return h('div.sec', head('Review sheets', 'critique', '', 'Make sheets'),
      h('button.sm', { onclick: () => E.ask(referenceReviewPrompt()) }, icon('sparkles'), 'Review quality against examples'),
      s?.error && h('div.callout.bad', s.error),
      sheets?.length ? h('div.gallery', sheets.map(f => h('figure', { onclick: () => lightbox(`/videos/${E.slug}/critique/${f.name}?${f.mtime}`) },
        h('img', { src: `/videos/${E.slug}/critique/${f.name}?${f.mtime}`, alt: f.name, loading: 'lazy' }), h('figcaption', names[f.name] || f.name.replace(/\.jpg$/, '').replace(/_/g, ' '))))) : null,
      !sheets?.length && h('p.lead', 'Opening and phone-size frames, a frame on every beat, strips across cuts and onion skins of entrances. Check the reason to keep watching as well as readability and clean transitions.'));
  }
  let diffs = null;
  function snapshots() {
    const s = state.snapshot, r = s?.result;
    if (r && !r.ok && !diffs) api.get(`/api/videos/${E.slug}/files?dir=snapshots&diff=1`).then(l => { diffs = l; draw(); });
    if (r?.ok) diffs = null;
    const approve = async () => {
      if (!(await confirmDialog('Approve the current frames?', 'They become the reference this video is compared with from now on. Look at the changed frames first: approve only what you meant to change (usually right after a final render).', 'Approve'))) return;
      await run('approve');
      diffs = null;
      await run('snapshot');
    };
    return h('div.sec', head('Snapshots', 'snapshot', '', 'Compare'),
      r?.verdict ? h('div.callout' + (r.ok ? '.ok' : '.warn'), r.verdict) : s?.error ? h('div.callout.bad', s.error)
        : h('p.lead', 'Compares approved frames (videos/<slug>/snapshots) so a change to shared code can’t quietly break this video.'),
      r && !r.ok && diffs?.length ? h('div.stack', { style: { marginTop: '10px' } }, h('div.hint', 'What changed (bright = different):'),
        h('div.gallery', diffs.map(f => h('figure', { onclick: () => lightbox(`/videos/${E.slug}/snapshots/${f.name}?${f.mtime}`) },
          h('img', { src: `/videos/${E.slug}/snapshots/${f.name}?${f.mtime}`, alt: f.name }), h('figcaption', f.name.replace('.diff.png', ' s')))))) : null,
      r && !r.ok && h('button.sm', { style: { marginTop: '10px' }, onclick: approve }, icon('check'), 'Approve the current frames'));
  }
  function draw() {
    fill(el, !E.status.page ? h('div.sec', h('div.empty', 'Checks run once the video has a composition.')) : h('div', readability(), determinism(), wording(), review(), snapshots()));
  }
  const KINDS = ['check', 'verify', 'zwsp', 'critique', 'snapshot'];
  const offs = [E.on('saved', () => { if (E.notInArticle) draw(); }), E.on('status', draw),
    on(e => {
      if (e.slug !== E.slug || !KINDS.includes(e.kind)) return;
      if (e.type === 'job:end' && !state[e.kind]?.running) { took(e.kind, e); draw(); }
      else if (e.type === 'job:start' || e.type === 'job:queued') draw();
    })];
  return { el, show: draw, destroy: () => offs.forEach(f => f()) };
}
export { toast };
