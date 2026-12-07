// Snapshot tests: approved frames of each finished video, so a change to shared code (lib/khmer.css,
// lib/khmer.js, lib/motion.js, a font update) can't quietly break an older video.
//
//   node tools/snapshot.mjs videos/<slug>            -> compare with videos/<slug>/snapshots/*.jpg, exit 2 on a change
//   node tools/snapshot.mjs videos/<slug> --update   -> (re)approve: look at the frames before committing them
//   for v in videos/*/; do node tools/snapshot.mjs $v; done
//
// Frames: the middle of every scene in T and the last frame, at 540x960 JPEG (~60 KB each, committed). Rendering
// is deterministic (tools/verify.mjs), so an unchanged video matches to within JPEG noise; a changed frame fails
// below 40 dB PSNR and gets a <t>.diff.png beside it (bright = changed; git-ignored) to look at.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [dir, flag] = process.argv.slice(2);
if (!dir) { console.error('usage: node tools/snapshot.mjs videos/<slug> [--update]'); process.exit(1); }
const snaps = path.join(dir, 'snapshots');
fs.mkdirSync(snaps, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'networkidle0' });
await page.evaluate(() => window.ready);
const cdp = await page.createCDPSession();
const { D, T } = await page.evaluate(() => ({ D: DURATION, T: typeof T !== 'undefined' ? T : {} }));
const starts = [...new Set([0, ...Object.values(T)])].sort((a, b) => a - b);   // T may hold the first scene at 0 (lib/video.js)
const times = starts.map((s, i) => Math.round(((s + (starts[i + 1] ?? D)) / 2) * 30) / 30).concat([Math.round((D - 1 / 30) * 30) / 30]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-'));
const psnr = (a, b) => {
  let out = '';
  try { out = execFileSync('sh', ['-c', `ffmpeg -v info -i "${a}" -i "${b}" -lavfi psnr -f null - 2>&1`]).toString(); } catch (e) { out = String(e.stdout || ''); }
  const m = /average:(inf|[\d.]+)/.exec(out);
  return m ? (m[1] === 'inf' ? Infinity : parseFloat(m[1])) : 0;
};
let changed = 0;
for (const t of times) {
  await page.evaluate(t => window.renderFrame(t), t);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 0, y: 0, width: 1080, height: 1920, scale: 0.5 } });
  const name = `${t.toFixed(2)}.jpg`, ref = path.join(snaps, name), cur = path.join(tmp, name);
  fs.writeFileSync(cur, Buffer.from(data, 'base64'));
  if (flag === '--update' || !fs.existsSync(ref)) {
    fs.copyFileSync(cur, ref);
    console.log(`  ${name} approved`);
    continue;
  }
  const d = psnr(cur, ref);
  if (d < 40) {
    changed++;
    const diff = path.join(snaps, `${t.toFixed(2)}.diff.png`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cur, '-i', ref, '-lavfi', 'blend=all_mode=difference,eq=brightness=0.1:contrast=4', diff]);
    console.log(`  ${name} CHANGED (PSNR ${d.toFixed(1)} dB) -> ${diff}`);
  } else console.log(`  ${name} ok (${d === Infinity ? 'identical' : d.toFixed(1) + ' dB'})`);
}
browser.process()?.kill('SIGKILL');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(flag === '--update' ? `${dir}: snapshots approved - look at them before committing` : changed ? `${dir}: ${changed} frame(s) changed` : `${dir}: all ${times.length} snapshots match`);
process.exit(changed ? 2 : 0);
