// Determinism gate: a frame must look the same however the timeline got there.
//
//   node tools/verify.mjs videos/<slug>
//
// Renders a frame just after every tween boundary of the page's `tl` three times - forward from a fresh page,
// backward, and forward again after rewinding - and fails where they differ (PSNR < 40 dB; GPU raster noise
// is 1-2 levels, far above that). The renderer only ever seeks forward, but readcheck.mjs seeks backward and
// any parallel or motion-blurred render depends on renderFrame(t) being a pure function of t.
// Typical bug: `visibility: 'visible'` set only in a fromTo's from-vars - after a backward seek GSAP restores
// the element's hidden state and the element never shows again. Use show() / tl.set() for visibility.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/verify.mjs videos/<slug>'); process.exit(1); }
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'networkidle0' });
await page.evaluate(() => window.ready);
const cdp = await page.createCDPSession();

async function shot(t) {
  await page.evaluate(t => window.renderFrame(t), t);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
}

// every tween boundary is where seek-order bugs live; test two frames after each (at most one per 0.5 s)
const edges = await page.evaluate(() => [...new Set(tl.getChildren(true, true, true)
  .flatMap(c => [c.startTime(), c.startTime() + c.totalDuration()]))].filter(t => t > 0.05 && t < DURATION - 0.05).sort((a, b) => a - b));
const times = [];
for (const e of edges) { const t = Math.round((e + 2 / 30) * 30) / 30; if (!times.length || t - times.at(-1) > 0.5) times.push(t); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-'));
function psnr(a, b) {
  const pa = path.join(tmp, 'a.png'), pb = path.join(tmp, 'b.png');
  fs.writeFileSync(pa, a); fs.writeFileSync(pb, b);
  let out = '';
  try { execFileSync('ffmpeg', ['-v', 'info', '-i', pa, '-i', pb, '-lavfi', 'psnr', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] }); }
  catch (e) { out = String(e.stderr || ''); }
  // ffmpeg prints its stats on stderr even on success; run again capturing it when execFileSync didn't throw
  if (!out) out = execFileSync('sh', ['-c', `ffmpeg -v info -i "${pa}" -i "${pb}" -lavfi psnr -f null - 2>&1`]).toString();
  const m = /average:(inf|[\d.]+)/.exec(out);
  return m ? (m[1] === 'inf' ? Infinity : parseFloat(m[1])) : 0;
}

const fwd = []; for (const t of times) fwd.push(await shot(t));
const back = []; for (const t of [...times].reverse()) back.push(await shot(t)); back.reverse();
const again = []; for (const t of times) again.push(await shot(t));
let bad = 0;
for (let i = 0; i < times.length; i++) {
  const d = Math.min(psnr(fwd[i], back[i]), psnr(fwd[i], again[i]));
  if (d < 40) { bad++; console.log(`  t=${times[i].toFixed(2)}s looks different depending on seek order (PSNR ${d.toFixed(1)} dB)`); }
}
await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${dir}: ${times.length} frames at tween boundaries - ${bad ? `NOT deterministic at ${bad}` : 'deterministic'}`);
process.exit(bad ? 2 : 0);
