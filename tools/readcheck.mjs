// Readability audit for a composition - run before every full render:
//
//   node tools/readcheck.mjs videos/<slug>          (READCHECK_DEBUG=<seconds> explains failures at that time)
//   node tools/readcheck.mjs videos/<slug> --json   machine-readable result on stdout (exit code 2 on failure)
//
// Every element marked data-read="<label>" is one text block read as a unit; children marked
// data-read-ignore (decorative echoes, the fading teaser snippet) are skipped. For each block it checks:
//
//   1. Reading time - the longest stretch where ALL its text is visible, opacity >= 0.9 (incl. parents),
//      unblurred, unclipped, inside the frame and still (<= 3 px between samples) must be
//      >= requiredHold(text) from lib/reading.js: max(minimum hold, characters ÷ the language's rate), with the
//      workspace's rate and minimum from Settings → Reading (Khmer default: 13 characters/s, 2.5 s minimum).
//   2. Line spacing - no two stacked lines may touch: for every pair of words on neighbouring lines that
//      overlap horizontally, the real glyph ink (canvas measureText with the actual font) must leave a gap
//      of at least 0.06 em. Khmer stacks never span word boundaries, so words are the right unit.
//   3. Clipped effects - text-shadow / box-shadow / drop-shadow glows must not be cut off by an ancestor
//      with overflow, clip-path or mask (e.g. a reveal mask left closed after the text has landed).
//   4. Contrast - text colour against the pixels actually behind it (frame re-rendered with the block's
//      text hidden): the worst 10% of pixels must reach 3:1 (WCAG AA large text); under 4.5:1 is a warning.
//   5. Safe zone - text should stay inside x 80-940, y 250-1440: the combined margins of Instagram Reels, TikTok and
//      YouTube Shorts (top tabs/header ~110-270 px, caption + buttons at the bottom ~320-480 px, the action column on
//      the right ~120-140 px; README "Format"). Any other visible text (a brand badge, a counter) is swept too, at the
//      middle of every scene - outside the zone it's a warning.
//   6. Line breaks - a manual break must fall on a word boundary the article marks with a zero-width space
//      or space (checked against videos/<slug>/article.json when the words appear there).
//   8. Size - every word people should read is at least the workspace's smallest text size (Settings → Reading,
//      64 px by default at 1080 px wide; a phone shows the frame about 360 px wide, so 64 px becomes ~21 px). Smaller text belongs in data-read-ignore (texture, not content).
//   9. Fonts - the page language's own words are set in a web font that actually loaded (not a system fallback) and,
//      when Settings → Fonts has a list for the language, in one of the fonts turned on for it (lib/fonts.js).
//   7. Room for Khmer marks - no opaque element painted above the text (later in the document: a card, photo,
//      button, finger) may touch a word's glyph ink or come within 0.25 em of it, and no word's ink may poke
//      out of the opaque box it sits in (a pill, badge or card). Khmer ink reaches 1.15 em above and 0.59 em
//      below the baseline, well outside the line box, so a card placed "just under the line" lands on the
//      subscripts. Checked on every frame: covered text doesn't count as readable.
//
// Text ink bounds and declared frame centering are checked on every steady, visible frame.
// Checks 2-6 run at the middle of each block's readable stretch.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { countChars, readingStats, profileFor, readingPrefs, MAX_BLOCK_LINES, MAX_SCREEN_LINES, MAX_SCREEN_BLOCKS } from '../lib/reading.js';
import { applyWorkspaceSettings } from './readtime.mjs';
import { allowedFonts, fontPairs, scriptsOf, scriptOf, firstFamily, GENERIC } from '../lib/fonts.js';

const MIN_GAP_EM = 0.06;
const CLEAR_EM = 0.25;    // check 7: clear space between glyph ink and a box painted above it
const SAFE = { top: 250, bottom: 1440, left: 80, right: 940 };
const dir = process.argv[2];
applyWorkspaceSettings();
const MIN_PX = readingPrefs().minTextPx;   // check 8: smallest readable text (Settings → Reading)
if (!dir) { console.error('usage: node tools/readcheck.mjs videos/<slug>'); process.exit(1); }
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'networkidle0' });
await page.evaluate(() => window.ready);
await page.evaluate(() => document.fonts.ready);
await page.addScriptTag({ path: fileURLToPath(new URL('../lib/text-layout.js', import.meta.url)) });
const DURATION = await page.evaluate('DURATION');
const LANGUAGE = await page.evaluate(() => document.documentElement.lang || window.VIDEO?.language || window.VIDEO?.lang || '');
const READING = profileFor(LANGUAGE, await page.evaluate(() => document.body.innerText));   // no lang: the script decides
const DEBUG_AT = process.env.READCHECK_DEBUG ? Math.round(parseFloat(process.env.READCHECK_DEBUG) * 30) / 30 : null;
page.on('console', m => { if (m.text().startsWith('[')) console.log('  debug', m.text()); });
const cdp = await page.createCDPSession();

// ---------- in-page helpers ----------
await page.evaluate((SAFE, MIN_GAP_EM, CLEAR_EM, MIN_PX) => {
  const blur = f => { const m = /blur\(([\d.]+)px\)/.exec(f || ''); return m ? parseFloat(m[1]) : 0; };
  window.__qa = {};
  // blocks switched off in the editor (lib/video.js "hidden": the block, or all of its text) aren't read
  const shown = el => !el.closest('[data-hidden]') && [...el.querySelectorAll('[data-t],[data-lines]')].concat(el.matches('[data-t],[data-lines]') ? [el] : []).some(n => !n.closest('[data-hidden]'))
    || (!el.closest('[data-hidden]') && !el.querySelector('[data-t],[data-lines]'));
  window.__qa.blocks = () => [...document.querySelectorAll('[data-read]')].filter(shown);
  window.__qa.textOf = el => {
    const c = el.cloneNode(true);
    c.querySelectorAll('[data-read-ignore]').forEach(n => n.remove());
    c.querySelectorAll('br').forEach(n => n.replaceWith(' '));
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  window.__qa.state = (t, dbg) => window.__qa.blocks().map(el => {
    const leaves = [...el.querySelectorAll('*')].filter(n => !n.closest('[data-read-ignore]') && [...n.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()));
    if ([...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) leaves.push(el);
    let ok = leaves.length > 0, visible = leaves.length > 0;
    const boxes = [];
    for (const leaf of leaves) {
      let op = 1, bl = 0, vis = true;
      for (let n = leaf; n && n.nodeType === 1; n = n.parentElement) {
        const cs = getComputedStyle(n);
        op *= parseFloat(cs.opacity);
        bl = Math.max(bl, blur(cs.filter));
        if (cs.visibility === 'hidden' || cs.display === 'none') vis = false;
      }
      if (!(vis && op >= 0.9 && bl <= 1)) visible = false;
      const r = leaf.getBoundingClientRect();
      const inFrame = r.width > 0 && r.left >= -2 && r.right <= 1082 && r.top >= -2 && r.bottom <= 1922;
      const mask = leaf.closest('.m');
      let unclipped = true;
      if (mask) {   // compare the element that slides inside the reveal mask
        const inner = [...mask.children].find(c => c.contains(leaf)) || leaf;
        const mr = mask.getBoundingClientRect(), ir = inner.getBoundingClientRect();
        unclipped = getComputedStyle(mask).overflow === 'visible' || (ir.top >= mr.top - 2 && ir.bottom <= mr.bottom + 2);
      }
      if (!(vis && op >= 0.9 && bl <= 1 && inFrame && unclipped)) {
        ok = false;
        if (dbg === t) console.log(`[${el.dataset.read}] "${leaf.textContent.trim().slice(0, 20)}" vis=${vis} opacity=${op.toFixed(2)} blur=${bl} inFrame=${inFrame} unclipped=${unclipped}`);
      }
      boxes.push([r.left, r.top, r.width, r.height]);
    }
    const cov = ok ? window.__qa.covered(el) : null;
    if (cov && dbg === t) console.log(`[${el.dataset.read}] "${cov.word}" ${cov.what}`);
    // A scene parked completely offscreen after its exit is no longer reading content.
    const inView = boxes.some(([x, y, w, h]) => w > 0 && h > 0 && x < 1080 && x + w > 0 && y < 1920 && y + h > 0);
    return { ok: ok && !cov, boxes, cov: cov && cov.what, layout: visible && inView ? window.TextLayout.issues(el, { safe: SAFE }) : [] };
  });

  // words with their ink extents, grouped into lines
  window.__qa.words = window.TextLayout.words;
  window.__qa.lines = words => {
    const sorted = [...words].sort((a, b) => a.baseline - b.baseline);
    const lines = [];
    for (const w of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last[0].baseline - w.baseline) < 0.3 * Math.min(last[0].size, w.size)) last.push(w); else lines.push([w]);
    }
    return lines;
  };
  // For density and authored line-break checks, group by the visual row. Khmer
  // glyph metrics vary substantially within one line, so calculated baselines
  // can make words on the same row look like separate lines.
  window.__qa.visualLines = words => {
    const rows = [];
    for (const w of [...words].sort((a, b) => a.top - b.top || a.x0 - b.x0)) {
      const cy = (w.top + w.bottom) / 2, h = w.bottom - w.top;
      let row = rows.find(r => Math.abs(r.cy - cy) <= 0.35 * Math.min(r.h, h));
      if (!row) { row = { cy, h, words: [] }; rows.push(row); }
      row.words.push(w);
      row.cy = row.words.reduce((n, q) => n + (q.top + q.bottom) / 2, 0) / row.words.length;
      row.h = Math.max(row.h, h);
    }
    return rows.sort((a, b) => a.cy - b.cy).map(r => r.words);
  };
  window.__qa.lineTexts = el => window.__qa.visualLines(window.__qa.words(el)).map(l => l.sort((a, b) => a.x0 - b.x0).map(w => w.text));
  window.__qa.collisions = el => {
    const lines = window.__qa.lines(window.__qa.words(el));
    let worst = null;
    for (let i = 0; i + 1 < lines.length; i++) {
      for (const a of lines[i]) for (const b of lines[i + 1]) {
        if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) <= 0) continue;
        const gap = b.inkTop - a.inkBottom, need = MIN_GAP_EM * Math.max(a.size, b.size);
        if (!worst || gap - need < worst.gap - worst.need) worst = { upper: a.text, lower: b.text, gap, need, size: Math.max(a.size, b.size) };
      }
    }
    return worst;
  };

  // shadows/glows cut off by clipping ancestors
  const extent = v => {
    if (!v || v === 'none') return null;
    const e = { l: 0, r: 0, t: 0, b: 0 };
    const parts = v.split(/,(?![^(]*\))/);
    for (const p of parts) {
      const nums = (p.replace(/rgba?\([^)]*\)/g, '').match(/-?[\d.]+px/g) || []).map(parseFloat);
      if (nums.length < 2) continue;
      const [x, y, bl = 0, sp = 0] = nums, g = bl + sp;
      e.l = Math.max(e.l, g - x); e.r = Math.max(e.r, g + x); e.t = Math.max(e.t, g - y); e.b = Math.max(e.b, g + y);
    }
    return e;
  };
  const dropShadow = f => { const m = /drop-shadow\(([^)]*\)[^)]*)\)/.exec(f || ''); return m ? extent(m[1]) : null; };
  window.__qa.clipped = el => {
    const out = [];
    for (const n of [el, ...el.querySelectorAll('*')]) {
      if (n.closest('[data-read-ignore]')) continue;
      const cs = getComputedStyle(n);
      const exts = [extent(cs.textShadow), extent(cs.boxShadow), dropShadow(cs.filter)].filter(Boolean);
      if (!exts.length) continue;
      const e = exts.reduce((a, b) => ({ l: Math.max(a.l, b.l), r: Math.max(a.r, b.r), t: Math.max(a.t, b.t), b: Math.max(a.b, b.b) }));
      const r = n.getBoundingClientRect();
      if (!r.width) continue;
      for (let a = n.parentElement; a && a.id !== 'stage' && a !== document.body; a = a.parentElement) {
        const as = getComputedStyle(a);
        const clips = as.overflow !== 'visible' || as.clipPath !== 'none' || (as.webkitMaskImage && as.webkitMaskImage !== 'none');
        if (!clips) continue;
        const ar = a.getBoundingClientRect();
        const cut = Math.max(ar.top - (r.top - e.t), (r.bottom + e.b) - ar.bottom, ar.left - (r.left - e.l), (r.right + e.r) - ar.right);
        if (cut > 4) out.push({ el: (n.id ? '#' + n.id : n.className || n.tagName).toString().slice(0, 30), text: n.textContent.trim().slice(0, 16), by: (a.id ? '#' + a.id : '.' + a.className).slice(0, 30), cut: Math.round(cut) });
      }
    }
    return out;
  };

  // 7. room for Khmer marks: opaque boxes painted above the text must stay clear of its glyph ink, and ink
  // must stay inside the opaque box the text sits in
  const alphaOf = c => { const m = (c || '').match(/[\d.]+/g); return !m ? 0 : m.length > 3 ? parseFloat(m[3]) : 1; };
  const opaque = n => {
    let op = 1;
    for (let a = n; a && a.nodeType === 1; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
      op *= parseFloat(cs.opacity);
    }
    if (op < 0.5) return false;
    if (n instanceof SVGElement) return n.tagName !== 'svg';   // drawn shapes; an <svg> box is mostly empty
    if (['IMG', 'CANVAS', 'VIDEO'].includes(n.tagName)) return true;
    const cs = getComputedStyle(n);
    return alphaOf(cs.backgroundColor) >= 0.5 || cs.backgroundImage.includes('url(');
  };
  const nameOf = n => {
    const host = n instanceof SVGElement && n.ownerSVGElement ? n.ownerSVGElement : n;
    return host.id ? '#' + host.id : `${host.tagName.toLowerCase()}${host.className && typeof host.className === 'string' ? '.' + host.className.split(' ')[0] : ''}`;
  };
  window.__qa.covered = el => {
    for (const w of window.__qa.words(el)) {
      const m = CLEAR_EM * w.size;
      for (const y of [w.inkTop - m, w.inkTop, (w.inkTop + w.inkBottom) / 2, w.inkBottom, w.inkBottom + m]) {
        for (let k = 0; k < 6; k++) {
          const x = w.x0 + 2 + (w.x1 - w.x0 - 4) * k / 5;
          if (x < 0 || y < 0 || x >= 1080 || y >= 1920) continue;
          for (const n of document.elementsFromPoint(x, y)) {
            if (n.contains(el)) break;                  // reached the text's own ancestors: nothing is above it here
            if (el.contains(n) || !(el.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
            if (opaque(n)) {
              const where = y < w.inkTop ? `within ${CLEAR_EM}em above its ink` : y > w.inkBottom ? `within ${CLEAR_EM}em below its ink` : 'over its ink';
              return { word: w.text, what: `${nameOf(n)} ${where} ("${w.text}" at ${Math.round(x)},${Math.round(y)})` };
            }
          }
        }
      }
    }
    return null;
  };
  window.__qa.pokesOut = el => {
    const out = [];
    for (const w of window.__qa.words(el)) {
      let box = null;
      for (let a = w.el; a && a.id !== 'stage' && a !== document.body; a = a.parentElement) if (opaque(a) && !(a instanceof SVGElement)) { box = a; break; }
      if (!box) continue;
      const r = box.getBoundingClientRect();
      const over = Math.max(r.top - w.inkTop, w.inkBottom - r.bottom, r.left - w.x0, w.x1 - r.right);
      if (over > 1) out.push(`ink of "${w.text}" pokes ${Math.round(over)}px out of ${nameOf(box)}`);
    }
    return out;
  };

  // the fonts a block's words are set in, and which web fonts actually loaded (check 9)
  window.__qa.fonts = el => window.__qa.words(el).map(w => ({ text: w.text, family: w.family }));
  window.__qa.loaded = () => [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/^["']|["']$/g, '')))];
  window.__qa.small = el => window.__qa.words(el).filter(w => w.size < MIN_PX - 0.5).map(w => `${w.text} (${Math.round(w.size)} px)`);

  window.__qa.unsafe = el => window.__qa.words(el).filter(w => w.top < SAFE.top || w.bottom > SAFE.bottom || w.x0 < SAFE.left || w.x1 > SAFE.right).map(w => w.text);

  // contrast: sample the frame (text hidden) inside every word's box
  const lum = (r, g, b) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  window.__qa.contrast = async (el, png) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, 1080, 1920).data;
    let worst = null;
    for (const w of window.__qa.words(el)) {
      const col = (w.color.match(/[\d.]+/g) || []).map(Number);
      const lt = lum(col[0], col[1], col[2]);
      const ratios = [];
      for (let y = Math.max(0, Math.round(w.inkTop)); y < Math.min(1920, w.inkBottom); y += 3)
        for (let x = Math.max(0, Math.round(w.x0)); x < Math.min(1080, w.x1); x += 3) {
          const i = (y * 1080 + x) * 4, lb = lum(px[i], px[i + 1], px[i + 2]);
          ratios.push((Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05));
        }
      if (!ratios.length) continue;
      ratios.sort((a, b) => a - b);
      const p10 = ratios[Math.floor(ratios.length * 0.1)];
      if (!worst || p10 < worst.ratio) worst = { ratio: p10, word: w.text, box: [Math.round(w.x0), Math.round(w.inkTop), Math.round(w.x1), Math.round(w.inkBottom)], textLum: lt.toFixed(3), color: w.color };
    }
    return worst;
  };
  const style = document.createElement('style');
  style.textContent = '[data-qa-hide], [data-qa-hide] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';
  document.head.appendChild(style);
}, SAFE, MIN_GAP_EM, CLEAR_EM, MIN_PX);

// ---------- line breaks must fall on the article's word boundaries (zero-width spaces or spaces) ----------
let ARTICLE = '';
try { ARTICLE = JSON.parse(fs.readFileSync(path.join(dir, 'article.json'), 'utf8')).article.normalize('NFC'); } catch { /* no article text */ }
function breakVerdict(before, after) {
  if (!ARTICLE || !before || !after) return 'unknown';
  const strip = x => x.replace(/[\u200b\s.…?!]+$/g, '').replace(/^[\u200b\s]+/g, '');
  const a = strip(before).normalize('NFC'), z = strip(after).normalize('NFC');
  if (!a || !z) return 'unknown';
  let separated = false, joined = false, from = 0;
  for (let i = ARTICLE.indexOf(a, from); i >= 0; i = ARTICLE.indexOf(a, i + 1)) {
    let j = i + a.length, sep = '';
    while (j < ARTICLE.length && /[\u200b\s]/.test(ARTICLE[j])) sep += ARTICLE[j++];
    if (!ARTICLE.startsWith(z, j)) continue;
    if (sep) { separated = true; continue; }
    // only trust a "no boundary here" if the surrounding text is marked up with zero-width spaces at all
    // (titles and headings are often typed without them)
    const lineStart = ARTICLE.lastIndexOf('\n', i) + 1, lineEnd = ARTICLE.indexOf('\n', j);
    const line = ARTICLE.slice(lineStart, lineEnd < 0 ? ARTICLE.length : lineEnd);
    if (line.includes('\u200b')) joined = true;
  }
  return separated ? 'ok' : joined ? 'inside' : 'unknown';
}

// ---------- 1. reading time ----------
const blocks = await page.evaluate(() => window.__qa.blocks().map(el => ({ label: el.dataset.read, text: window.__qa.textOf(el) })));
const STEP = 1 / 30;
const runs = blocks.map(() => ({ cur: 0, best: 0, bestStart: 0, curStart: 0, covered: 0, cover: null, layoutRuns: new Map(), layoutIssues: new Map() }));
let worstDensity = null;
let prev = null;
for (let t = 0, frame = 0; t <= DURATION + 1e-6; t += STEP, frame++) {
  const tq = Math.round(t * 30) / 30;
  const sampleDensity = frame % 8 === 0;
  const measured = await page.evaluate((t, dbg, sampleDensity) => {
    window.renderFrame(t);
    const state = window.__qa.state(t, dbg);
    const density = sampleDensity ? window.__qa.blocks().map((el, i) => {
      if (!state[i]?.ok) return null;
      return { index: i, label: el.dataset.read, text: window.__qa.textOf(el), lines: window.__qa.lineTexts(el).map(line => line.join(' ')) };
    }).filter(Boolean) : null;
    return { state, density };
  }, tq, DEBUG_AT === tq ? tq : null, sampleDensity);
  const state = measured.state;
  const stillFlags = state.map((s, i) => !prev || !prev[i] || prev[i].length !== s.boxes.length || s.boxes.every((b, j) => b.every((v, k) => Math.abs(v - prev[i][j][k]) <= 3)));
  if (measured.density) {
    const readable = measured.density.filter(b => stillFlags[b.index]);
    const lines = readable.reduce((n, b) => n + b.lines.length, 0);
    const chars = readable.reduce((n, b) => n + countChars(b.text, LANGUAGE), 0);
    const score = Math.max(0, lines - MAX_SCREEN_LINES) * 1000 + Math.max(0, readable.length - MAX_SCREEN_BLOCKS) * 100 + chars;
    if (!worstDensity || score > worstDensity.score) worstDensity = { at: tq, lines, chars, blocks: readable, score };
  }
  state.forEach((s, i) => {
    const still = stillFlags[i];
    const R = runs[i];
    const active = new Set(still ? s.layout : []);
    for (const key of R.layoutRuns.keys()) if (!active.has(key)) R.layoutRuns.delete(key);
    for (const issue of active) {
      const duration = (R.layoutRuns.get(issue) || 0) + STEP;
      R.layoutRuns.set(issue, duration);
      // Ignore moving entrances/exits; fail persistent defects during reading holds.
      if (duration >= 0.2 && !R.layoutIssues.has(issue)) R.layoutIssues.set(issue, tq);
    }
    if (s.cov && still) { R.covered += STEP; R.cover = R.cover || `${s.cov} at ${tq.toFixed(2)}s`; }   // not while sliding in/out
    if (s.ok && still) {
      if (R.cur === 0) R.curStart = tq;
      R.cur += STEP;
      if (R.cur > R.best) { R.best = R.cur; R.bestStart = R.curStart; }
    } else R.cur = 0;
  });
  prev = state.map(s => s.boxes);
}

// ---------- 2-5. layout checks at the middle of each readable stretch ----------
let fails = 0, warns = 0;
const rows = [];
const usedFamilies = new Set();   // the families the language's own words use, for the saved font pairs (check 9)
for (let i = 0; i < blocks.length; i++) {
  const b = blocks[i], R = runs[i];
  const stat = readingStats(b.text, LANGUAGE), need = stat.need, has = R.best;
  const r = { label: b.label, text: b.text, chars: stat.chars, need, has, from: R.bestStart, issues: [], warnings: [] };
  for (const [issue, at] of R.layoutIssues) r.issues.push(`${issue} at ${at.toFixed(2)}s`);
  if (stat.overlong) r.issues.push(`too much text for one event: ${stat.chars} characters need ${stat.rawHold.toFixed(2)}s; shorten or split it (max ${stat.capacity} at ${stat.cps} CPS)`);
  if (has + 1e-6 < need - STEP) r.issues.push(`reading time ${has.toFixed(2)}s < ${need.toFixed(2)}s${R.cover ? ` - covered for ${R.covered.toFixed(1)}s by ${R.cover}` : ''}`);
  else if (R.cover && R.covered >= 0.2) r.warnings.push(`covered for ${R.covered.toFixed(1)}s outside its readable stretch by ${R.cover}`);
  if (has > 0) {
    const mid = R.bestStart + has / 2;
    await page.evaluate(t => window.renderFrame(t), mid);
    const res = await page.evaluate(i => {
      const el = window.__qa.blocks()[i];
      return { col: window.__qa.collisions(el), clip: window.__qa.clipped(el), unsafe: window.__qa.unsafe(el), lines: window.__qa.lineTexts(el), poke: window.__qa.pokesOut(el), small: window.__qa.small(el),
        fonts: window.__qa.fonts(el), loaded: window.__qa.loaded() };
    }, i);
    if (res.lines.length > MAX_BLOCK_LINES) r.issues.push(`${res.lines.length} lines in one reading block (max ${MAX_BLOCK_LINES}); shorten it or reveal separate phrases`);
    res.lines.forEach((line, lineIndex) => {
      const units = countChars(line.join(' '), LANGUAGE);
      if (units > READING.maxLineChars) r.issues.push(`line ${lineIndex + 1} has ${units} characters (max ${READING.maxLineChars} for ${READING.name})`);
    });
    if (res.col && res.col.gap < res.col.need)
      r.issues.push(`lines touch: "${res.col.upper}" above "${res.col.lower}" gap ${res.col.gap.toFixed(0)}px (needs ${res.col.need.toFixed(0)}px = ${MIN_GAP_EM}em) - raise line-height by ~${((res.col.need - res.col.gap) / res.col.size + 0.02).toFixed(2)}`);
    for (const c of res.clip) r.issues.push(`glow/shadow of ${c.el} "${c.text}" cut off by ${c.by} (${c.cut}px)`);
    for (const p of res.poke) r.issues.push(p);
    if (res.small.length) r.issues.push(`text under ${MIN_PX} px is too small on a phone: ${[...new Set(res.small)].slice(0, 4).join(', ')}`);
    // 9. fonts: the language's own words are in a font Settings → Fonts allows for it, and that font loaded
    const own = scriptsOf(READING.key), allowed = allowedFonts(READING.key);
    const families = new Map();
    for (const w of res.fonts) if (own.includes(scriptOf(w.text))) families.set(firstFamily(w.family), w.text);
    for (const fam of families.keys()) usedFamilies.add(fam);
    for (const [fam, word] of families) {
      if (GENERIC.has(fam.toLowerCase()) || !res.loaded.includes(fam)) r.issues.push(`"${word}" is set in ${GENERIC.has(fam.toLowerCase()) ? `the generic ${fam}` : `'${fam}', which didn't load`}: it falls back to a system font - load a web font (Google Fonts or lib/fonts/fonts.css)`);
      else if (allowed && !allowed.includes(fam)) r.issues.push(`'${fam}' isn't turned on for ${READING.name} in Settings → Fonts ("${word}")`);
    }
    for (let k = 0; k + 1 < res.lines.length; k++) {
      const a = res.lines[k][res.lines[k].length - 1], z = res.lines[k + 1][0];
      const verdict = breakVerdict(a, z);
      if (verdict === 'inside') r.issues.push(`line break inside a word: "${a}|${z}" is one word in the article`);
    }
    if (res.unsafe.length) r.warnings.push(`outside the social safe zone: ${[...new Set(res.unsafe)].slice(0, 4).join(' ')}`);
    // contrast: hide this block's text, capture, sample
    await page.evaluate(i => window.__qa.blocks()[i].setAttribute('data-qa-hide', ''), i);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    await page.evaluate(i => window.__qa.blocks()[i].removeAttribute('data-qa-hide'), i);
    const con = await page.evaluate((i, png) => window.__qa.contrast(window.__qa.blocks()[i], png), i, data);
    if (con) {
      if (process.env.READCHECK_VERBOSE) console.log(`  [contrast ${b.label}] worst "${con.word}" ratio ${con.ratio.toFixed(2)} ink box ${con.box} text ${con.color} (lum ${con.textLum})`);
      r.contrast = con.ratio;
      if (con.ratio < 3) r.issues.push(`contrast ${con.ratio.toFixed(1)}:1 behind "${con.word}" (min 3:1)`);
      else if (con.ratio < 4.5) r.warnings.push(`contrast ${con.ratio.toFixed(1)}:1 behind "${con.word}" (aim for 4.5:1)`);
    }
  }
  if (r.issues.length) fails++;
  if (r.warnings.length) warns++;
  rows.push(r);
}
if (worstDensity && (worstDensity.lines > MAX_SCREEN_LINES || worstDensity.blocks.length > MAX_SCREEN_BLOCKS)) {
  fails++;
  const labels = worstDensity.blocks.map(b => b.label).join(', ');
  const issues = [];
  if (worstDensity.lines > MAX_SCREEN_LINES) issues.push(`${worstDensity.lines} readable lines visible together at ${worstDensity.at.toFixed(2)}s (max ${MAX_SCREEN_LINES})`);
  if (worstDensity.blocks.length > MAX_SCREEN_BLOCKS) issues.push(`${worstDensity.blocks.length} separate reading blocks visible together at ${worstDensity.at.toFixed(2)}s (max ${MAX_SCREEN_BLOCKS})`);
  issues.push(`replace or remove text instead of accumulating it: ${labels}`);
  rows.push({ label: '(screen density)', text: labels, chars: worstDensity.chars, need: 0, has: 0, from: worstDensity.at, issues, warnings: [] });
}
// the whole video's fonts for its language should be one of the pairs saved in Settings → Fonts, when there are any
const pairs = fontPairs(READING.key);
if (pairs.length && usedFamilies.size && !pairs.some(p => [...usedFamilies].every(f => f === p.display || f === p.text))) {
  warns++;
  rows.push({ label: '(font pair)', text: '', chars: 0, need: 0, has: 0, from: 0, issues: [],
    warnings: [`${READING.name} text uses ${[...usedFamilies].join(' + ')}, which isn't one of the saved pairs: ${pairs.map(p => `${p.display} + ${p.text}`).join('; ')} (Settings → Fonts)`] });
}
// ---------- 5b. any other visible text outside the safe zone (badges, counters, labels outside data-read, logos) ----------
const times = await page.evaluate(() => {
  const starts = [...new Set([0, ...Object.values(typeof T !== 'undefined' ? T : {})])].sort((a, b) => a - b);
  return starts.map((s, i) => (s + (starts[i + 1] ?? DURATION)) / 2);
});
const stray = new Map();
for (const t of times) {
  await page.evaluate(t => window.renderFrame(t), t);
  const found = await page.evaluate(SAFE => {
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const logo = el.hasAttribute('data-brand');      // the brand's logo (lib/brand) counts as text: it has the name in it
      if (el.closest('[data-read], script, style') || (!logo && el.closest('[data-read-ignore]'))) continue;      // the brand's logo (lib/brand) counts as text: it has the name in it
      if (!logo && ![...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim())) continue;
      let op = 1, vis = true;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); op *= parseFloat(cs.opacity); if (cs.visibility === 'hidden' || cs.display === 'none') vis = false; }
      const r = el.getBoundingClientRect();
      if (!vis || op < 0.3 || r.width < 1 || r.bottom < 0 || r.top > 1920 || r.right < 0 || r.left > 1080) continue;
      if (r.top < SAFE.top || r.bottom > SAFE.bottom || r.left < SAFE.left || r.right > SAFE.right)
        out.push(`${logo ? `logo “${el.dataset.brand}”` : el.textContent.trim().slice(0, 30)} (${el.id || el.className || el.tagName.toLowerCase()} at y ${Math.round(r.top)}-${Math.round(r.bottom)}, x ${Math.round(r.left)}-${Math.round(r.right)})`);
    }
    return out;
  }, SAFE);
  for (const f of found) if (!stray.has(f.split(' (')[0])) stray.set(f.split(' (')[0], `${f} at ${t.toFixed(2)}s`);
}
const noLogo = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-brand]')].map(el => el.dataset.brand).filter(n => !(window.BRAND || {})[n]))]);
if (noLogo.length) {
  warns++;
  rows.push({ label: '(logo)', text: '', chars: 0, need: 0, has: 0, from: 0, issues: [], warnings: noLogo.map(n => `logo “${n}” not loaded: add <script src="../../lib/brand/brand.js"></script> before lib/video.js (and a logo in lib/brand/, tools/brand.mjs)`) });
}
if (stray.size) {
  warns++;
  rows.push({ label: '(other text)', text: '', chars: 0, need: 0, has: 0, from: 0, issues: [], warnings: [...stray.values()].map(v => `outside the social safe zone: ${v}`) });
}
await browser.close();

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ dir, language: LANGUAGE || READING.code, profile: { code: READING.code, name: READING.name, cps: READING.cps, recommendedCps: READING.recommendedCps, custom: READING.custom, minHold: readingPrefs().minHold, maxLineChars: READING.maxLineChars }, pass: !fails, failed: fails, warned: warns, blocks: rows.map(r => ({ label: r.label, text: r.text, chars: r.chars,
    need: +r.need.toFixed(2), has: +r.has.toFixed(2), readableFrom: +r.from.toFixed(2), contrast: r.contrast ? +r.contrast.toFixed(2) : null,
    capacity: r.label === '(screen density)' ? null : Math.floor(READING.cps * 7), issues: r.issues, warnings: r.warnings })) }, null, 1));
  process.exit(fails ? 2 : 0);
}
console.log(`readability audit: ${dir} (${DURATION}s; ${READING.name} ${READING.cps} CPS${READING.custom ? ` (workspace setting; recommended ${READING.recommendedCps})` : ''}, ${readingPrefs().minHold}s minimum; max ${MAX_BLOCK_LINES} lines/block and ${MAX_SCREEN_LINES} lines/${MAX_SCREEN_BLOCKS} blocks on screen; line gap >= ${MIN_GAP_EM}em; ${CLEAR_EM}em clear of boxes above; text >= ${MIN_PX}px; contrast >= 3:1; fonts: ${allowedFonts(READING.key) ? allowedFonts(READING.key).join(', ') : `any web font for ${READING.name}`})\n`);
console.log('block'.padEnd(20), 'chars'.padStart(5), 'needs'.padStart(6), 'has'.padStart(6), 'contrast'.padStart(9), '  result');
for (const r of rows) {
  console.log(r.label.padEnd(20), String(r.chars).padStart(5), `${r.need.toFixed(2)}s`.padStart(6), `${r.has.toFixed(2)}s`.padStart(6),
    (r.contrast ? `${r.contrast.toFixed(1)}:1` : '-').padStart(9), r.issues.length ? '  FAIL' : r.warnings.length ? '  ok (warning)' : '  ok', ' ', r.text.slice(0, 40));
  for (const s of r.issues) console.log('      x', s);
  for (const s of r.warnings) console.log('      !', s);
}
console.log(fails ? `\n${fails} block(s) fail` : `\nall blocks pass${warns ? ` (${warns} with warnings)` : ''}`);
process.exit(fails ? 2 : 0);
