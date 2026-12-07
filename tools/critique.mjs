// Review sheets straight from the composition (no full render needed) - look at them before every full render.
//
//   node tools/critique.mjs videos/<slug>        -> videos/<slug>/critique/*.jpg
//
//   hook.jpg      frame 0 and opening moments at 360 px wide: subject, hook clarity and first development.
//                 Stills check composition; use playback to judge pacing and motion.
//   beats.jpg     one frame on every beat (BEAT(n) in index.html, else every second): trace meaningful development
//                 and intentional pauses. Background activity alone does not establish engagement.
//   phone.jpg     the middle of every scene and the last frame at 360 px wide - roughly how big a phone shows it.
//                 Everything the viewer should read must be legible here.
//   strip_<t>.jpg the 12 frames around each scene start in T (every frame, 6 before, 6 after): pops, overlaps,
//                 text on top of text, a blank frame.
//   onion_<t>.jpg the first 1.2 s of each scene blended into one image: the path, spacing and easing of the
//                 entrance (even spacing = linear, bunching at the end = ease-out, a trail past the rest = overshoot).
//
// Every frame is labelled in-page with its time and scene ("s3 +0.40s"). Times are sorted within each sheet;
// the composition's deterministic renderFrame(t) allows seeking back for the next sheet.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/critique.mjs videos/<slug>'); process.exit(1); }
const out = path.join(dir, 'critique');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920 });
await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'networkidle0' });
await page.evaluate(() => window.ready);
const cdp = await page.createCDPSession();
const info = await page.evaluate(() => ({
  D: DURATION, T: typeof T !== 'undefined' ? T : {}, beat: typeof BEAT === 'function' ? [BEAT(0), BEAT(1) - BEAT(0)] : null,
}));
const scenes = [...(Object.values(info.T).some(t => t < 0.01) ? [] : [['s1', 0]]), ...Object.entries(info.T)].sort((a, b) => a[1] - b[1]);   // T may hold the first scene (lib/video.js)
const sceneAt = t => scenes.filter(([, s]) => s <= t + 1e-6).at(-1);
const labelOf = t => { const [name, s] = sceneAt(t); return `${t.toFixed(2)}s  ${name} +${(t - s).toFixed(2)}s`; };

async function capture(t, label) {
  await page.evaluate(t => window.renderFrame(t), t);
  await page.evaluate(label => {
    let el = document.getElementById('__qa_label');
    if (!el) {
      el = document.createElement('div');
      el.id = '__qa_label';
      el.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;padding:6px 18px 10px;background:rgba(0,0,0,.78);color:#ffe066;font:600 54px/1.2 Menlo,monospace;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = label;
  }, label);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data, 'base64');
}

function ffmpeg(args) {
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', ...args]);
  return { ff, done: new Promise(r => ff.on('close', r)) };
}

async function sheet(times, file, w, cols) {
  const h = Math.round(w * 16 / 9), rows = Math.ceil(times.length / cols);
  const { ff, done } = ffmpeg(['-vf', `scale=${w}:${h}:flags=area,pad=${w + 4}:${h + 4}:2:2:gray,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', file]);
  for (const t of [...times].sort((a, b) => a - b)) ff.stdin.write(await capture(t, labelOf(t)));
  ff.stdin.end();
  await done;
  console.log(path.basename(file), times.length, 'frames');
}

async function onion(t0, file, n = 6, span = 1.2) {
  const times = Array.from({ length: n }, (_, k) => t0 + span * k / (n - 1));
  const { ff, done } = ffmpeg(['-vf', `tmix=frames=${n},select='eq(n\\,${n - 1})',scale=540:960`, '-frames:v', '1', '-q:v', '3', file]);
  for (const t of times) ff.stdin.write(await capture(t, `onion ${labelOf(t0)} .. +${span}s`));
  ff.stdin.end();
  await done;
  console.log(path.basename(file), `${n} frames blended`);
}

const beats = [];
if (info.beat) for (let n = 0; info.beat[0] + n * info.beat[1] < info.D; n++) beats.push(info.beat[0] + n * info.beat[1]);
else for (let t = 0.5; t < info.D; t += 1) beats.push(t);
const hook = [0, 0.5, 1, 1.5, 3, 5].filter(t => t < info.D);
await sheet(hook, path.join(out, 'hook.jpg'), 360, 3);
await sheet(beats, path.join(out, 'beats.jpg'), 180, 8);
const ends = [...scenes.map(([, s]) => s), info.D];
await sheet(scenes.map(([, s], i) => (s + ends[i + 1]) / 2).concat([info.D - 0.05]), path.join(out, 'phone.jpg'), 360, 4);
for (const [, c] of scenes.slice(1)) await sheet(Array.from({ length: 12 }, (_, k) => Math.max(0, c + (k - 6) / 30)), path.join(out, `strip_${c.toFixed(2)}.jpg`), 180, 6);
for (const [, c] of scenes) await onion(c, path.join(out, `onion_${c.toFixed(2)}.jpg`));
await browser.close();
console.log(`sheets in ${out}`);
process.exit(0);
