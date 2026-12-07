// Frame-accurate renderer for a video composition (videos/<slug>/index.html).
//
//   node tools/render.mjs videos/<slug> preview 1.2 4.5 9.0    -> videos/<slug>/preview/t1.20.png ...
//   node tools/render.mjs videos/<slug> video                  -> videos/<slug>/build/frames/00000.jpg ...
//   node tools/render.mjs videos/<slug> video 20 24.5          -> only the frames from 20 s up to 24.5 s
//   node tools/render.mjs videos/<slug> draft                  -> videos/<slug>/build/draft.mp4 (half size, with
//                                                                 audio/mix.wav, ~15 s): watch a cut with sound
//
// `video` renders with RENDER_WORKERS headless Chromes in parallel (default 4 - the M1 has 4 performance
// cores; one page per browser, because background tabs of one browser stop firing requestAnimationFrame).
// Each worker takes a contiguous chunk, so it only ever seeks forward. Frames are written as JPEG q96 files:
// there is no intermediate video encode, tools/encode.sh makes the one lossy encode (BT.709) with the audio,
// and after a small fix only the affected seconds need re-rendering. renderFrame(t) must be a pure function
// of t for that - tools/verify.mjs checks it.
//
// Motion blur: a page may declare `window.BLUR = [[t0, t1], ...]` (seconds) around fast moves - wipes, swipes,
// page flips. Frames inside get RENDER_SUB (default 8) samples spread over half a frame (a 180 degree shutter)
// averaged into one; everything else, including all held text, renders from a single sample and stays sharp.
// Samples fall inside [frame, frame + 0.5), so anything keyed on Math.floor(t * FPS) (grain, shake) keeps its
// value. 4 samples band visibly on a 150 px/frame wipe; 8 is close to smooth.
//
// The page must define top-level `DURATION` and `FPS` constants and a `window.renderFrame(t)` that
// puts the whole composition into its state at time t (GSAP timeline seek + canvas draws), plus a
// `window.ready` promise that resolves once fonts and images are loaded.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [dir, mode = 'preview', ...rest] = process.argv.slice(2);
if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) {
  console.error('usage: node tools/render.mjs videos/<slug> (preview <t>... | video [from to] | draft)');
  process.exit(1);
}
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCALE = mode === 'draft' ? 0.5 : 1;
const SUB = parseInt(process.env.RENDER_SUB || '8', 10), SHUTTER = 0.5;

async function open() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });
  await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'networkidle0' });
  const ready = await page.evaluate(() => window.ready);
  return { browser, page, ready, cdp: await page.createCDPSession() };
}

// A graceful close can take 10+ s on a busy Mac; the frames are on disk by then, so don't wait for it.
async function close(w) {
  await Promise.race([w.browser.close().catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
  w.browser.process()?.kill('SIGKILL');
}

async function frame(w, t, fmt = 'jpeg') {
  await w.page.evaluate(t => window.renderFrame(t), t);
  await w.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const clip = SCALE !== 1 ? { clip: { x: 0, y: 0, width: 1080, height: 1920, scale: SCALE } } : {};   // draft: half size
  const { data } = await w.cdp.send('Page.captureScreenshot', { format: fmt, quality: fmt === 'jpeg' ? 96 : undefined, ...clip });
  return Buffer.from(data, 'base64');
}

// average JPEG samples into one JPEG (ffmpeg tmix; the last output frame is the one that mixes all of them)
function average(samples) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-',
      '-vf', `tmix=frames=${samples.length},select='eq(n\\,${samples.length - 1})'`, '-frames:v', '1',
      '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '1', '-']);
    const out = [];
    ff.stdout.on('data', d => out.push(d));
    ff.on('close', code => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg tmix exited ${code}`))));
    for (const s of samples) ff.stdin.write(s);
    ff.stdin.end();
  });
}

const T0 = Date.now(), since = () => `${((Date.now() - T0) / 1000).toFixed(1)}s`;
const first = await open();
const DURATION = await first.page.evaluate('DURATION');
const FPS = await first.page.evaluate('typeof FPS !== "undefined" ? FPS : 30');
const BLUR = mode === 'video' ? await first.page.evaluate('window.BLUR || []') : [];
console.log('ready', JSON.stringify(first.ready), `duration ${DURATION}s @ ${FPS}fps`);
if (first.ready && (first.ready.bayon === false || first.ready.kantumruy === false)) console.log('WARNING: a Khmer web font did not load - check network access to Google Fonts');

async function renderFrames(out, todo) {
  const n = Math.max(1, Math.min(parseInt(process.env.RENDER_WORKERS || '4', 10), Math.ceil(todo.length / 30)));
  const workers = [first, ...await Promise.all(Array.from({ length: n - 1 }, open))];
  console.log(`${n} browsers ready after ${since()}` + (BLUR.length ? `; motion blur (${SUB} samples) in ${BLUR.map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}s`).join(', ')}` : ''));
  const size = Math.ceil(todo.length / n);
  const t0 = Date.now();
  let done = 0, blurred = 0;
  await Promise.all(workers.map(async (w, k) => {
    for (const i of todo.slice(k * size, (k + 1) * size)) {
      const t = i / FPS;
      let jpg;
      if (BLUR.some(([a, b]) => t >= a - 1e-9 && t < b)) {
        const samples = [];
        for (let s = 0; s < SUB; s++) samples.push(await frame(w, (i + (s + 0.5) / SUB * SHUTTER) / FPS));
        jpg = await average(samples);
        blurred++;
      } else jpg = await frame(w, t);
      await fs.promises.writeFile(path.join(out, `${String(i).padStart(5, '0')}.jpg`), jpg);
      if (++done % 150 === 0) console.log(`frame ${done}/${todo.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    }
  }));
  const took = (Date.now() - t0) / 1000;
  await Promise.all(workers.map(close));
  return { n, took, blurred };
}

if (mode === 'preview') {
  const out = path.join(dir, 'preview');
  fs.mkdirSync(out, { recursive: true });
  for (const t of rest.map(Number)) {
    fs.writeFileSync(path.join(out, `t${t.toFixed(2)}.png`), await frame(first, t, 'png'));
  }
  console.log(`wrote ${rest.length} preview frame(s) to ${out}`);
  await close(first);
} else if (mode === 'video' || mode === 'draft') {
  const out = path.join(dir, 'build', mode === 'video' ? 'frames' : 'draft');
  if (mode === 'draft') fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const total = Math.round(DURATION * FPS);
  const [from, to] = mode === 'video' && rest.length >= 2 ? rest.map(Number) : [0, DURATION];
  const todo = [];
  for (let i = 0; i < total; i++) if (i / FPS >= from - 1e-9 && i / FPS < to - 1e-9) todo.push(i);
  // frames past the end (the video got shorter) would end up in the encode
  for (const f of fs.readdirSync(out)) if (/^\d{5}\.jpg$/.test(f) && parseInt(f) >= total) fs.unlinkSync(path.join(out, f));
  fs.writeFileSync(path.join(out, 'fps'), String(FPS));
  const { n, took, blurred } = await renderFrames(out, todo);
  if (mode === 'video') {
    const missing = [...Array(total).keys()].filter(i => !fs.existsSync(path.join(out, `${String(i).padStart(5, '0')}.jpg`)));
    console.log(`done: ${todo.length} frames (${blurred} motion-blurred) with ${n} workers in ${took.toFixed(0)}s (${since()} in all) -> ${out}`
      + (missing.length ? ` (still missing ${missing.length} of ${total} frames: render the rest before encoding)` : ''));
  } else {
    const mp4 = path.join(dir, 'build', 'draft.mp4'), wav = path.join(dir, 'audio', 'mix.wav');
    const audio = fs.existsSync(wav) ? ['-i', wav, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '128k', '-shortest'] : [];
    await new Promise(r => spawn('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', path.join(out, '%05d.jpg'), ...audio,
      '-vf', 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', mp4],
      { stdio: 'inherit' }).on('close', r));
    console.log(`draft: ${mp4} (540x960${audio.length ? ', with audio/mix.wav' : ', no audio yet'}) in ${since()}`);
  }
} else {
  console.error('mode must be preview, video or draft');
  await close(first);
}
process.exit(0);   // the killed browsers can leave sockets that keep node alive for ~10 s
