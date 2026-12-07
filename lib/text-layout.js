// Browser geometry shared by the readability gate and layout regression tests.
// Measure DOM ranges after fonts load: character counts cannot predict shaped text width.
(() => {
  const ctx = document.createElement('canvas').getContext('2d');
  const segmenters = new Map();
  function words(el) {
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement, txt = n.textContent;
      if (p.closest('[data-read-ignore], [data-hidden], script, style') || !txt.trim()) continue;
      const cs = getComputedStyle(p);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      ctx.direction = cs.direction;
      ctx.textAlign = 'left';
      const fm = ctx.measureText(txt);
      const contentH = fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent;
      const lang = p.closest('[lang]')?.lang || document.documentElement.lang || undefined;
      if (!segmenters.has(lang)) {
        try { segmenters.set(lang, new Intl.Segmenter(lang, { granularity: 'word' })); }
        catch { segmenters.set(lang, new Intl.Segmenter(undefined, { granularity: 'word' })); }
      }
      const parts = txt.includes('\u200b')
        ? [...txt.matchAll(/[^\u200b\s]+/g)].map(m => ({ segment: m[0], index: m.index }))
        : [...segmenters.get(lang).segment(txt)];
      for (const s of parts) {
        if (!s.segment.trim()) continue;
        const range = document.createRange();
        range.setStart(n, s.index); range.setEnd(n, s.index + s.segment.length);
        // A word can wrap. Keep every fragment, rather than silently ignoring later rows.
        const rects = [...range.getClientRects()].filter(r => r.width > 0);
        for (const q of rects) {
          const k = q.height / contentH || 1;
          const m = ctx.measureText(s.segment);
          const baseline = q.top + fm.fontBoundingBoxAscent * k;
          // Include overhanging ink; DOM ranges already include shaping and letter spacing.
          const overLeft = rects.length === 1 ? Math.max(0, m.actualBoundingBoxLeft) * k : 0;
          const overRight = rects.length === 1 ? Math.max(0, m.actualBoundingBoxRight - m.width) * k : 0;
          out.push({ el: p, text: s.segment, x0: q.left, x1: q.right, top: q.top, bottom: q.bottom,
            baseline, size: parseFloat(cs.fontSize) * k, inkTop: baseline - m.actualBoundingBoxAscent * k,
            inkBottom: baseline + m.actualBoundingBoxDescent * k, inkLeft: q.left - overLeft,
            inkRight: q.right + overRight, color: cs.color, family: cs.fontFamily });
        }
      }
    }
    return out;
  }
  const name = el => el.id ? `#${el.id}` : el.tagName.toLowerCase();
  function issues(el, { width = 1080, height = 1920, safe = { left: 80, right: 940, top: 250, bottom: 1440 } } = {}) {
    const out = new Set();
    for (const w of words(el)) {
      const ink = { left: w.inkLeft, right: w.inkRight, top: w.inkTop, bottom: w.inkBottom };
      if (ink.left < -2 || ink.right > width + 2 || ink.top < -2 || ink.bottom > height + 2)
        out.add(`text ink outside the frame: "${w.text}"`);
      if (ink.left < safe.left - 2 || ink.right > safe.right + 2 || ink.top < safe.top - 2 || ink.bottom > safe.bottom + 2)
        out.add(`text ink outside the social safe zone: "${w.text}"`);
      for (let a = w.el; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a), r = a.getBoundingClientRect();
        const cutX = cs.overflowX !== 'visible' && (ink.left < r.left - 2 || ink.right > r.right + 2);
        const cutY = cs.overflowY !== 'visible' && (ink.top < r.top - 2 || ink.bottom > r.bottom + 2);
        if (cutX || cutY) out.add(`text ink clipped by ${name(a)}: "${w.text}"`);
        // A centered line must fit its layout box even when overflow is visible.
        if (cs.textAlign === 'center' && ['block', 'flex', 'grid'].includes(cs.display)
            && (ink.left < r.left - 2 || ink.right > r.right + 2))
          out.add(`centered text exceeds ${name(a)}: "${w.text}"; wrap at a word boundary or shorten the line`);
      }
    }
    const hosts = new Set([...el.querySelectorAll('[data-center="frame"], .safe-center')]);
    const parent = el.closest('[data-center="frame"], .safe-center');
    if (parent) hosts.add(parent);
    for (const host of hosts) {
      const r = host.getBoundingClientRect(), center = (r.left + r.right) / 2;
      if (Math.abs(center - width / 2) > 2)
        out.add(`${name(host)} is off-center by ${(center - width / 2).toFixed(1)}px; frame center is ${width / 2}px`);
      // Check each centered visual row as well as the box: nowrap overflow and child offsets can shift ink.
      const rows = [];
      for (const w of words(host).filter(w => getComputedStyle(w.el).textAlign === 'center')) {
        // Inline content in a flex lockup is centered as a group (logo + site name).
        if (w.el.parentElement && ['flex', 'inline-flex'].includes(getComputedStyle(w.el.parentElement).display)) continue;
        let row = rows.find(v => Math.abs(v.top - w.top) < 0.3 * w.size);
        if (!row) { row = { top: w.top, left: w.x0, right: w.x1 }; rows.push(row); }
        row.left = Math.min(row.left, w.x0); row.right = Math.max(row.right, w.x1);
      }
      for (const row of rows) {
        const offset = (row.left + row.right) / 2 - width / 2;
        if (Math.abs(offset) > 8) out.add(`${name(host)} text row is off-center by ${offset.toFixed(1)}px`);
      }
    }
    return [...out];
  }
  window.TextLayout = { words, issues };
})();
