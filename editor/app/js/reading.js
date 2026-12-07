// Live reading-time estimate (tools/readcheck.mjs check 1, ported): in a hidden copy of the page, the longest
// stretch where each [data-read] block is visible, opaque, unblurred, unclipped and still. 10 samples per second.
// The full readcheck (Checks panel) is the gate; this keeps the timeline and the text meters honest while you edit.

export { countChars, requiredHold, readingStats, profileFor, readingPrefs, setReadingPrefs, PROFILES, MIN_HOLD, CPS_RANGE, MIN_HOLD_RANGE, MIN_TEXT_PX, TEXT_PX_RANGE } from '../../../lib/reading.js';
import { requiredHold, readingStats } from '../../../lib/reading.js';
// Too short to read? The live estimate samples every 0.1 s and can read one sample short, so it gets that much slack;
// results from the full readcheck (exact: true) don't.
export const isShort = b => b.overlong || b.has + (b.exact ? 0.005 : 0.12) < b.need;

function blockStates(W) {
  const blur = f => { const m = /blur\(([\d.]+)px\)/.exec(f || ''); return m ? parseFloat(m[1]) : 0; };
  const shown = el => !el.closest('[data-hidden]') && (!el.querySelector('[data-t],[data-lines]') || [...el.querySelectorAll('[data-t],[data-lines]')].some(n => !n.closest('[data-hidden]')));
  return [...W.document.querySelectorAll('[data-read]')].filter(shown).map(el => {
    const leaves = [...el.querySelectorAll('*')].filter(n => !n.closest('[data-read-ignore]') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()));
    if ([...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) leaves.push(el);
    let ok = leaves.length > 0;
    const boxes = [];
    for (const leaf of leaves) {
      let op = 1, bl = 0, vis = true;
      for (let n = leaf; n && n.nodeType === 1; n = n.parentElement) {
        const cs = W.getComputedStyle(n);
        op *= parseFloat(cs.opacity); bl = Math.max(bl, blur(cs.filter));
        if (cs.visibility === 'hidden' || cs.display === 'none') vis = false;
      }
      const r = leaf.getBoundingClientRect(), mask = leaf.closest('.m');
      let unclipped = true;
      if (mask) {
        const inner = [...mask.children].find(c => c.contains(leaf)) || leaf, mr = mask.getBoundingClientRect(), ir = inner.getBoundingClientRect();
        unclipped = W.getComputedStyle(mask).overflow === 'visible' || (ir.top >= mr.top - 2 && ir.bottom <= mr.bottom + 2);
      }
      if (!(vis && op >= 0.9 && bl <= 1 && r.width > 0 && unclipped)) ok = false;
      boxes.push([r.left, r.top, r.width, r.height]);
    }
    return { ok, boxes };
  });
}

// measure(W, V, isCurrent) -> [{ label, text, need, has, from }] or null if superseded
export async function measure(W, V, isCurrent, duration) {
  const STEP = 0.1;
  if (V && W.setVideo) W.setVideo(structuredClone(V), 0);
  duration = V?.duration ?? duration ?? W.eval('typeof DURATION !== "undefined" ? DURATION : 30');   // a page's const isn't on window
  const shown = el => !el.closest('[data-hidden]') && (!el.querySelector('[data-t],[data-lines]') || [...el.querySelectorAll('[data-t],[data-lines]')].some(n => !n.closest('[data-hidden]')));
  const lang = V?.language || V?.lang || W.document.documentElement.lang || '';   // '' = from the text's script
  const blockEls = [...W.document.querySelectorAll('[data-read]')].filter(shown);   // hidden blocks aren't read
  const blocks = blockEls.map(el => {
    const c = el.cloneNode(true);
    c.querySelectorAll('[data-read-ignore]').forEach(n => n.remove());
    c.querySelectorAll('br').forEach(n => n.replaceWith(' '));
    const text = c.textContent.replace(/\s+/g, ' ').trim();
    const stats = readingStats(text, lang);
    return { label: el.dataset.read, text, need: stats.need, overlong: stats.overlong, capacity: stats.capacity, best: 0, from: 0, cur: 0, curFrom: 0 };
  });
  let prev = null;
  for (let s = 0, k = 0; s <= duration; s += STEP, k++) {
    if (k % 25 === 0) { await new Promise(r => setTimeout(r)); if (!isCurrent()) return null; }
    W.renderFrame(s);
    const st = blockStates(W);
    st.forEach((b, i) => {
      const still = !prev || prev[i].length !== b.boxes.length || b.boxes.every((q, j) => q.every((v, m) => Math.abs(v - prev[i][j][m]) <= 3));
      const R = blocks[i];
      if (b.ok && still) { if (!R.cur) R.curFrom = s; R.cur += STEP; if (R.cur > R.best) { R.best = R.cur; R.from = R.curFrom; } } else R.cur = 0;
    });
    prev = st.map(b => b.boxes);
  }
  return blocks.map(b => ({ label: b.label, text: b.text, need: b.need, overlong: b.overlong, capacity: b.capacity, has: Math.max(0, b.best - STEP), from: b.from }));   // the last sample may be mid-exit
}
