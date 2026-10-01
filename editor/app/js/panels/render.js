// Render: a quick half-size draft with sound, and the final render - gates (readcheck, verify), mix, every frame,
// the one lossy encode, the QA sheet and delivery to the configured folder under ~/Movies - with live progress. The state comes
// from the jobs store, so a render that is already running (e.g. after a reload) shows as running.
import { h, icon, spinner, toast, ago, lightbox, fill, debounce } from '../ui.js';
import { startJob, on, api } from '../api.js';
import { jobs } from '../jobs.js';

export function renderPanel(E) {
  const el = h('div');
  const player = h('video.player', { controls: true, playsinline: true, style: { marginTop: '12px' } });
  const loudness = new Map();     // final job id -> loudness lines from its log
  const active = j => j && ['running', 'queued'].includes(j.status);
  let starting = null;

  async function go(kind) {
    starting = kind; draw();
    try { if (E.dirty()) await E.save(); await startJob(E.slug, kind); }
    catch (e) { toast(e.message, { type: 'bad' }); }
    starting = null; draw();
  }
  function steps(j) {
    return h('div.steps', (j.steps || []).map((label, i) => {
      const state = j.status === 'done' || i < j.step ? 'ok' : i === j.step ? (j.status === 'failed' ? 'bad' : j.status === 'running' ? 'on' : '') : '';
      return h('div.' + (state || 'x'), state === 'ok' ? icon('check') : state === 'bad' ? icon('alert') : state === 'on' ? spinner() : h('span.dot'), label,
        state === 'on' && j.progress != null && label.startsWith('Render') ? h('span.muted.num', `${Math.round(j.progress * 100)}%`) : null);
    }));
  }
  // the player stays in the page (moving a <video> pauses it); only the controls above it are redrawn
  const draftControls = h('div');
  const draftEl = h('div.sec', h('h2', 'Draft'), h('p.lead', 'Half size, with sound - to watch the cut. About 15-40 seconds.'), draftControls, player);
  const finalEl = h('div'), captionEl = h('div');
  el.append(draftEl, finalEl, captionEl);
  function drawDraft() {
    const d = E.status.draft, j = jobs.latest(E.slug, 'draft'), busy = active(j) || starting === 'draft';
    if (d) { const src = `${d.url}?${d.at}`; if (player.getAttribute('src') !== src) player.setAttribute('src', src); }
    player.hidden = !d;
    fill(draftControls,
      h('div.row', h('button', { disabled: busy || !E.status.page, onclick: () => go('draft') }, busy ? spinner() : icon('play'), busy ? 'Rendering…' : 'Render a draft'),
        active(j) && j.progress != null && h('span.muted.num', `${Math.round(j.progress * 100)}%`),
        d && !busy && h('span.muted', ago(d.at))),
      j?.status === 'failed' && h('div.callout.bad', { style: { marginTop: '10px' } }, j.error));
  }
  function finalSec() {
    const f = E.status.final, j = jobs.latest(E.slug, 'final'), busy = active(j) || starting === 'final';
    if (j?.status === 'done' && !loudness.has(j.id)) {
      loudness.set(j.id, []);
      api.get(`/api/jobs/${j.id}`).then(full => { loudness.set(j.id, (full?.log || []).filter(l => /\bI:\s|Peak:/.test(l)).map(l => l.trim())); draw(); });
    }
    const loud = j ? loudness.get(j.id) || [] : [];
    return h('div.sec', h('h2', 'Final video'),
      h('p.lead', 'Checks readability and determinism first (CLAUDE.md), mixes, renders every frame on 4 Chrome workers, encodes once (H.264, BT.709), makes a QA sheet and copies it to the configured folder under ~/Movies. A previous render is kept beside it.'),
      h('div.row', h('button.primary', { disabled: busy || !E.status.page, onclick: () => go('final') }, busy ? spinner() : icon('film'), busy ? 'Rendering…' : 'Render the final video'),
        active(j) && h('button.sm', { onclick: () => api.del(`/api/jobs/${j.id}`) }, 'Stop')),
      j && (active(j) || j.status === 'failed' || j.status === 'done') && steps(j),
      active(j) && j.progress != null && h('div.bar', h('i', { style: { width: `${j.progress * 100}%` } })),
      j?.status === 'failed' && h('div.callout.bad', { style: { marginTop: '8px' } }, j.error,
        /readcheck|verify|Determinism|Readability/i.test(j.error || '') && h('div', { style: { marginTop: '8px' } }, h('button.sm', { onclick: () => E.setTab('checks') }, 'Open Checks'))),
      f && h('div.stack', { style: { marginTop: '12px' } },
        h('div.callout.ok', icon('check'), ' ', h('b', 'Delivered '), ago(f.at), h('div.mono', { style: { marginTop: '4px', wordBreak: 'break-all' } }, f.file),
          h('div.muted', { style: { fontSize: '12px', marginTop: '2px' } }, 'with caption.txt beside it (the caption below)'),
          h('div.row', { style: { marginTop: '8px' } }, h('button.sm', { onclick: () => api.post('/api/reveal', { file: f.file }) }, icon('folder'), 'Show in Finder'))),
        loud.length ? h('pre.mono', { style: { color: 'var(--muted)' } }, loud.join('\n')) : null,
        h('img.strip', { src: `/videos/${E.slug}/check/sheet.png?${f.at}`, alt: 'QA contact sheet', style: { cursor: 'zoom-in' }, onclick: e => lightbox(e.target.src), onerror: e => e.target.remove() })),
    );
  }
  // The post's caption: links in the video can't be clicked, so the caption carries the article - its title and a
  // Khmer invitation with the link (project.json "caption"; the default comes from article.json). Saved next to the
  // MP4 as caption.txt when the final render is delivered.
  const saveCaption = debounce(() => E.saveProject(), 600);
  let captionBox = null;
  function drawCaption() {
    if (captionBox && document.activeElement === captionBox) return;   // never redraw under the cursor
    fill(captionEl, captionSec());
  }
  function captionSec() {
    const def = E.caption?.default || '', text = E.project?.caption ?? def;
    captionBox = h('textarea.km', { rows: 5, style: { fontSize: '15px', lineHeight: 1.7 }, spellcheck: false, disabled: !E.project, oninput: e => {
      const v = e.target.value;
      if (v.trim() === def.trim()) delete E.project.caption; else E.project.caption = v;
      saveCaption();
    } }, text);
    return h('div.sec',
      h('h2', 'Caption for the post'),
      captionBox,
      h('div.row.wrap', { style: { marginTop: '8px' } },
        h('button.sm', { onclick: () => { navigator.clipboard.writeText(captionBox.value); toast('Caption copied', { type: 'ok' }); } }, icon('download'), 'Copy'),
        h('button.sm.ghost', { disabled: !E.project?.caption, onclick: () => { delete E.project.caption; E.saveProject(); captionBox = null; drawCaption(); } }, 'Reset to the default'),
        h('button.sm.ghost', { onclick: () => E.ask('Write the social-media caption for this video in Khmer and save it as "caption" in project.json: the article title, one short line from the article that makes people want to read it (its own words), then "អានអត្ថបទពេញនៅទីនេះ៖" and the article link. Keep it short (3-4 lines), no hashtags unless I ask. Show me the caption and say in English what it says.') },
          icon('sparkles'), 'Write it with the assistant')),
      h('div.hint', 'Instagram, TikTok and YouTube Shorts don’t make links in captions or comments tappable (people copy them), so put the link in the profile bio as well. “អានអត្ថបទពេញនៅទីនេះ៖” is our own wording - have a Khmer reader check it once. The final render saves this as caption.txt beside the video.'));
  }
  let raf = 0;
  const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { drawDraft(); fill(finalEl, finalSec()); }); };
  const offs = [jobs.subscribe(draw), E.on('status', () => { draw(); drawCaption(); }), E.on('project', drawCaption), on(e => {
    if (e.type !== 'job:end' || e.slug !== E.slug) return;
    if (e.kind === 'final' && e.status === 'done') toast('The final video is in ~/Movies', { type: 'ok', action: { label: 'Show', run: () => api.post('/api/reveal', { file: e.result?.file }) } });
    if (e.kind === 'draft' && e.status === 'done') E.refresh({ project: false });
  })];
  return { el, show: () => { draw(); drawCaption(); }, destroy: () => { offs.forEach(f => f()); cancelAnimationFrame(raf); } };
}
