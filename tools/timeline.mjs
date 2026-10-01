// The video's timeline as text: scenes, beats, sound cues and motion-blur windows, read from the page itself.
//
//   node tools/timeline.mjs videos/<slug>          -> prints the timeline, writes videos/<slug>/audio/cues.json
//   node tools/timeline.mjs videos/<slug> --json   -> only writes audio/cues.json (used by mixlib.page_cues())
//
// Sound cues live in index.html next to the animation they belong to, so sound can't drift from picture:
//   cue('flip', BEAT(6.5), 0.22)                     the effect's loudest point hits at t
//   cue('birds', T.s3 - 0.2, 0.19, { start: true, af: 'afade=t=in:d=1.2' })   ambiences: t is the start
// The report shows each cue's beat number (b12.0 = on beat 12, b12.5 = on the off-beat) and scene, so a cue
// that missed the grid or a scene start stands out without watching the video.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const [dir, flag] = process.argv.slice(2);
if (!dir) { console.error('usage: node tools/timeline.mjs videos/<slug> [--json]'); process.exit(1); }
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: [],
});
const page = await browser.newPage();
await page.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'domcontentloaded' });
const info = await page.evaluate(() => ({
  duration: DURATION, fps: typeof FPS !== 'undefined' ? FPS : 30,
  T: typeof T !== 'undefined' ? T : {},
  beat: typeof BEAT === 'function' ? { phase: BEAT(0), period: BEAT(1) - BEAT(0) } : null,
  cues: window.CUES || [], blur: window.BLUR || [],
}));
browser.process()?.kill('SIGKILL');

const scenes = [...(Object.values(info.T).some(t => t < 0.01) ? [] : [['s1', 0]]), ...Object.entries(info.T)].sort((a, b) => a[1] - b[1]);   // T may hold the first scene (lib/video.js)
const out = { duration: info.duration, beat: info.beat, scenes: scenes.map(([name, t]) => ({ name, t })), blur: info.blur,
  cues: [...info.cues].sort((a, b) => a.t - b.t) };
fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
fs.writeFileSync(path.join(dir, 'audio', 'cues.json'), JSON.stringify(out, null, 1));
if (flag === '--json') process.exit(0);

const b = t => (info.beat ? `b${((t - info.beat.phase) / info.beat.period).toFixed(1)}` : '');
const sc = t => { const [n, s] = scenes.filter(([, s]) => s <= t + 0.005).at(-1); return `${n}+${(t - s).toFixed(2)}`; };
console.log(`${dir}: ${info.duration}s` + (info.beat ? `, beat ${info.beat.period.toFixed(4)}s from ${info.beat.phase.toFixed(3)}s (${(60 / info.beat.period).toFixed(1)} bpm)` : ''));
console.log('\nscenes');
scenes.forEach(([n, t], i) => console.log(`  ${n.padEnd(4)} ${t.toFixed(2).padStart(6)}s  ${b(t).padEnd(6)} ${((scenes[i + 1]?.[1] ?? info.duration) - t).toFixed(2)}s long`));
console.log(`\nsound cues (${out.cues.length}; time = loudest point, or start for "start")`);
for (const c of out.cues) console.log(`  ${c.t.toFixed(2).padStart(6)}s  ${b(c.t).padEnd(6)} ${sc(c.t).padEnd(9)} ${c.name.padEnd(9)} x${c.gain}${c.start ? '  start' : ''}${c.af ? '  ' + c.af : ''}`);
if (out.blur.length) console.log(`\nmotion blur: ${out.blur.map(([a, z]) => `${a.toFixed(2)}-${z.toFixed(2)}s`).join(', ')}`);
console.log(`\nwrote ${path.join(dir, 'audio', 'cues.json')}`);
process.exit(0);
