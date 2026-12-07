#!/usr/bin/env node
// A font specimen sheet for choosing font pairs (Settings → Fonts → Suggest pairs): one tile per font with a headline
// in its display weight, a supporting line in its text weight and the web address in Latin, at the sizes a 1080 px
// video uses, plus measurements the eye can't read off an image: letter height and whether the font has Latin.
//
//   node tools/fontsheet.mjs <lang> <out.jpg> "<Family>" "<Family>" …     (Google Fonts, or custom ones in lib/fonts/)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { scriptsOf, roleWeights, LINES } from '../lib/fonts.js';
export { roleWeights, LINES };

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

// a letter of each script whose ink height stands for the script's body height
export const PROBE = { khmer: 'ក', thai: 'ก', han: '中', kana: 'あ', hangul: '가', devanagari: 'क', bengali: 'ক', latin: 'x' };

// fonts: [{ family, weights, variable, custom }]; lines: [headline, supporting]; host: the site shown in Latin
export async function renderSheet({ lang, fonts, lines, host = 'example.org', out }) {
  const puppeteer = require('puppeteer-core');
  const script = scriptsOf(lang)[0], probe = PROBE[script] || 'x';
  const tiles = fonts.map(f => ({ ...f, ...roleWeights(f) }));
  const google = tiles.filter(f => !f.custom).map(f => {
    const ws = [...new Set([f.display, f.text])].sort((a, b) => a - b);
    return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.family).replace(/%20/g, '+')}:wght@${ws.join(';')}&display=block">`;
  }).join('\n');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const cols = 4, rows = Math.ceil(tiles.length / cols), W = 620, H = 360;
  const html = `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8">
${google}
<link rel="stylesheet" href="file://${path.join(REPO, 'lib', 'fonts', 'fonts.css')}">
<style>
  body { margin: 0; background: #16161a; width: ${cols * W}px; display: grid; grid-template-columns: repeat(${cols}, ${W}px); font-family: sans-serif; }
  .t { box-sizing: border-box; height: ${H}px; padding: 22px 26px; border: 1px solid #2c2c33; overflow: hidden; color: #f3eee6; }
  .n { font: 600 22px/1.2 sans-serif; color: #f0b35a; margin-bottom: 8px; white-space: nowrap; }
  .h { font-size: 64px; line-height: 1.5; white-space: nowrap; overflow: hidden; }
  .s { font-size: 34px; line-height: 1.7; }
  .l { font-size: 30px; line-height: 1.4; color: #c9c2b8; margin-top: 4px; }
</style></head><body>
${tiles.map((f, i) => `<div class="t"><div class="n">${i + 1}. ${esc(f.family)} · ${f.display} / ${f.text}</div>
<div class="h" style="font-family:'${esc(f.family)}';font-weight:${f.display}">${esc(lines[0])}</div>
<div class="s" style="font-family:'${esc(f.family)}';font-weight:${f.text}">${esc(lines[1])}</div>
<div class="l" style="font-family:'${esc(f.family)}';font-weight:${f.text}">${esc(host)} · 1 2 3</div></div>`).join('\n')}
</body></html>`;
  const tmp = out.replace(/\.\w+$/, '.html');
  fs.writeFileSync(tmp, html);
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: cols * W, height: rows * H, deviceScaleFactor: 1 });
    await page.goto('file://' + tmp, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise(r => setTimeout(r, 500));
    // letter height (ink of one letter of the script, in em), whether the font has Latin letters, and whether it loaded
    const metrics = await page.evaluate((tiles, probe, host) => {
      const c = document.createElement('canvas').getContext('2d');
      const loaded = new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/^["']|["']$/g, '')));
      return tiles.map(f => {
        c.font = `${f.text} 100px "${f.family}", monospace`;
        const m = c.measureText(probe), withFont = c.measureText(host).width;
        c.font = `${f.text} 100px monospace`;
        const fallback = c.measureText(host).width;
        return { family: f.family, letterHeight: +((m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100).toFixed(2),
          latin: Math.abs(withFont - fallback) > 0.5, loaded: loaded.has(f.family) };
      });
    }, tiles, probe, host);
    await page.screenshot({ path: out, type: 'jpeg', quality: 85, fullPage: true });
    return tiles.map((f, i) => ({ family: f.family, weights: f.weights, display: f.display, text: f.text, custom: !!f.custom, ...metrics[i] }));
  } finally { await browser.close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [lang, out, ...families] = process.argv.slice(2);
  if (!lang || !out || !families.length) { console.error('usage: node tools/fontsheet.mjs <lang> <out.jpg> "<Family>" …'); process.exit(1); }
  const r = await renderSheet({ lang, out: path.resolve(out), lines: LINES[lang] || LINES.default, fonts: families.map(family => ({ family, weights: [400, 700] })) });   // assumed weights; the editor passes the real ones
  console.log(JSON.stringify(r, null, 1));
}
