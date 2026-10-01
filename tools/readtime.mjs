// Reading-time rule for on-screen text (see README "Reading-time rule").
//
// The rate comes from the language's profile in lib/reading.js - for Khmer, Netflix's Thai Timed Text Style Guide,
// the closest published standard to Khmer script, counting only characters that take their own horizontal space
// ("tone marks, top and bottom vowels are not counted"; for Khmer, marks above/below and subscript consonants) - or
// from the workspace's own rate and minimum hold in the editor's Settings → Reading. The hold is measured from the
// moment a text block is fully on screen and still: max(minimum hold, characters ÷ rate).
//
//   node tools/readtime.mjs "សូមការពារ និងរក្សាទូលបង្គំ"      -> counted characters and required hold
//   node tools/readtime.mjs --beat 0.7501 "<text>" "<text>"   -> also the shortest scene in whole beats for each
//   node tools/readtime.mjs videos/<slug>                     -> every text key in the page's JSON block, with its beat
//   node tools/readtime.mjs --beat 0.75 --file lines.txt       -> one block per line of a file (candidate copy)
// The last two keep Khmer off the command line: the editor's headless assistant can't run commands containing
// invisible characters such as the zero-width spaces between Khmer words.
//   import { countChars, requiredHold, sceneBeats } from './readtime.mjs'

export { countChars, requiredHold, readingStats, profileFor, MIN_HOLD, MAX_HOLD } from '../lib/reading.js';
import fs from 'node:fs';
import path from 'node:path';
import { requiredHold, readingStats, profileFor, setReadingPrefs } from '../lib/reading.js';
import { setFontPrefs } from '../lib/fonts.js';
export const CPS = 13; // backwards-compatible Khmer default

// The workspace's reading standard and fonts from the editor's settings file (same place as editor/server/settings.mjs
// STATE), so the command line, the editor's jobs and its assistant all check against what Settings says.
export function applyWorkspaceSettings() {
  const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const state = path.resolve(process.env.GLADFRAME_EDITOR_STATE || path.join(repo, 'editor', 'state'));
  let s = {};
  try { s = JSON.parse(fs.readFileSync(path.join(state, 'settings.json'), 'utf8')); } catch {}
  setFontPrefs(s);
  return setReadingPrefs(s);
}

// Storyboarding: a scene = entrance (last line landed) + reading hold + exit, rounded up to whole beats so cuts
// stay on the music. ENTER assumes lib/motion.js text springs with a 0.1 s line stagger.
export const ENTER = 0.7, LEAVE = 0.35;
export function sceneBeats(text, beat, lang = '') {
  const need = ENTER + requiredHold(text, lang) + LEAVE;
  const beats = Math.ceil(need / beat - 1e-9);
  return { need, beats, seconds: beats * beat };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  applyWorkspaceSettings();
  let texts = process.argv.slice(2), beat = null, labels = null, lang = '';   // '' = each line's script decides
  if (texts[0] === '--lang') { lang = texts[1]; texts = texts.slice(2); }
  if (texts[0] === '--beat') { beat = parseFloat(texts[1]); texts = texts.slice(2); }
  if (texts[0] === '--file') {
    texts = fs.readFileSync(texts[1], 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
  } else if (texts.length === 1 && fs.existsSync(path.join(texts[0], 'index.html'))) {
    const html = fs.readFileSync(path.join(texts[0], 'index.html'), 'utf8');
    const m = html.match(/<script type="application\/json" id="video">\n?([\s\S]*?)\n?<\/script>/);
    if (!m) { console.error(`${texts[0]}/index.html has no JSON block (lib/video.js)`); process.exit(1); }
    const V = JSON.parse(m[1]);
    lang = V.language || V.lang || html.match(/<html[^>]+lang=["']([^"']+)/i)?.[1] || lang;
    beat ??= V.beat?.period ?? null;
    labels = Object.keys(V.text);
    texts = labels.map(k => [].concat(V.text[k]).join(' '));
  }
  if (!texts.length) { console.error('usage: node tools/readtime.mjs [--lang <code>] [--beat <seconds>] "<text>" ... | videos/<slug> | --file <lines.txt>'); process.exit(1); }
  let total = 0;
  for (const [i, t] of texts.entries()) {
    const stat = readingStats(t, lang);
    let line = `${String(stat.chars).padStart(3)} chars -> hold ${stat.need.toFixed(2)}s`;
    if (stat.overlong) line += `  SPLIT/SHORTEN (needs ${Math.max(stat.minHold, stat.rawHold).toFixed(2)}s; ${stat.capacity}-char capacity)`;
    if (beat) {
      const s = sceneBeats(t, beat, lang);
      total += s.beats;
      line += `, scene >= ${s.need.toFixed(2)}s -> ${s.beats} beats (${s.seconds.toFixed(2)}s)`;
    }
    console.log(`${labels ? labels[i].padEnd(12) + ' ' : ''}${line}  ${t.replace(/\s+/g, ' ')}`);
  }
  if (beat && texts.length > 1) console.log(`total ${total} beats = ${(total * beat).toFixed(2)}s (entrance ${ENTER}s + hold + exit ${LEAVE}s per scene)`);
  const p = profileFor(lang, texts.join(' ')), stat = readingStats('', lang);
  console.log(`profile ${p.code}: ${p.name}, ${p.cps} CPS${p.custom ? ` (workspace setting; recommended ${p.recommendedCps})` : ''}, minimum hold ${stat.minHold}s`);
}
