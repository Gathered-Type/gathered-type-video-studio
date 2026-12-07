// Editor preferences (editor/state/settings.json, git-ignored) and API keys (.env, git-ignored). Key values never
// leave the server: the page only learns whether each key is set.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MIN_HOLD, MIN_TEXT_PX, cleanReadingPrefs, normalizeLang } from '../../lib/reading.js';
import { cleanFontPrefs } from '../../lib/fonts.js';
import { readEnvFile } from '../../lib/env.mjs';
export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

export const STATE = path.resolve(process.env.GLADFRAME_EDITOR_STATE || path.join(REPO, 'editor', 'state'));   // tests use their own
const FILE = path.join(STATE, 'settings.json'), ENV = path.join(REPO, '.env');
// perspective / audience: how the assistant writes (CLAUDE.md has the same defaults for sessions outside the editor);
// a video's project.json "brief" overrides them.
export const WRITING_DEFAULTS = {
  perspective: 'Faithful to the source article; clear, respectful and accessible',
  audience: 'Readers interested in the article topic',
  seekerAudience: 'Readers new to the article topic',   // for evangelistic articles
  adaptAudience: false,
};
// musicTakes: how many Lyria takes Generate (and the assistant's build) makes at a time - one is usually enough, since
// takes with a quiet intro are re-rolled automatically. musicFeel guides the production vocabulary without changing
// the emotional tone the assistant reads from the article.
// readingCps / readingMinHold / readingMinTextPx: the workspace's reading standard (lib/reading.js): characters per
// second per language profile, only where it differs from the recommended rate, the shortest hold for any block and
// the smallest text size. readcheck, readtime, the editor's meters and the assistant all use it.
// fonts: {<language>: [allowed family names]} (lib/fonts.js); a language with no list allows any font that covers it.
// fontPairs: {<language>: [{display, displayWeight, text, textWeight, note}]}: when set, the assistant builds with one.
const DEFAULTS = { showStartupWizard: true, provider: 'claude', claudeModel: 'opus', openrouterModel: 'anthropic/claude-opus-5.5', claudeEffort: 'xhigh', musicTakes: 1, musicFeel: 'modern',
  organizationName: 'Gladframe', articleHost: '', outputPrefix: 'gladframe', readingCps: {}, readingMinHold: MIN_HOLD, readingMinTextPx: MIN_TEXT_PX, fonts: {}, fontPairs: {}, ...WRITING_DEFAULTS };

// What each key unlocks, in the order the settings page lists them. `alt` names are accepted too (tools/keys.py).
export const KEYS = [
  { name: 'OPENROUTER_API_KEY', label: 'OpenRouter', use: 'Required when Claude Code is not signed in · assistant with Opus 5.5', url: 'https://openrouter.ai/settings/keys' },
  { name: 'GEMINI_API_KEY', alt: ['GOOGLE_GEMINI_API_KEY'], label: 'Google Gemini', use: 'Required · music with Lyria 3.5', required: true, url: 'https://aistudio.google.com/apikey' },
  { name: 'FAL_AI_API_KEY', alt: ['FAL_KEY'], label: 'fal.ai', use: 'Optional · sound effects with ElevenLabs v2, MMAudio or Sonilo', url: 'https://fal.ai/dashboard/keys' },
  { name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', use: 'Optional · sound effects and clean subtitle transcription', url: 'https://elevenlabs.io/app/settings/api-keys' },
];

export function readEnv() {
  return readEnvFile(ENV);
}
export const key = name => process.env[name] || readEnv()[name] || '';

export function capabilities() {
  const env = readEnv(), has = name => !!(process.env[name] || env[name]);
  const gemini = has('GEMINI_API_KEY') || has('GOOGLE_GEMINI_API_KEY');
  const fal = has('FAL_AI_API_KEY') || has('FAL_KEY');
  const elevenlabs = has('ELEVENLABS_API_KEY');
  return { ready: gemini, music: gemini, sfx: fal || elevenlabs, fal, elevenlabs };
}

export function setKey(name, value) {
  if (!KEYS.some(k => k.name === name)) throw new Error(`unknown key ${name}`);
  if (/[\r\n]/.test(value)) throw new Error('a key is one line');
  let text = '';
  try { text = fs.readFileSync(ENV, 'utf8'); } catch {}
  const re = new RegExp(`^\\s*${name}\\s*=.*$`, 'm');
  text = re.test(text) ? text.replace(re, value ? `${name}=${value}` : '') : text.replace(/\n?$/, '\n') + `${name}=${value}\n`;
  fs.writeFileSync(ENV, text, { mode: 0o600 });
}

export function read() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
  if (s.openrouterModel === 'anthropic/claude-sonnet-5.5') s.openrouterModel = 'anthropic/claude-opus-5.5';
  if (!s.claudeEffort) s.claudeEffort = DEFAULTS.claudeEffort;
  return { ...DEFAULTS, ...s };
}
export function write(patch) {
  if ('showStartupWizard' in patch && typeof patch.showStartupWizard !== 'boolean') throw new Error('The startup guide preference must be true or false.');
  const s = { ...read(), ...Object.fromEntries(Object.entries(patch).filter(([k]) => k in DEFAULTS)) };
  if (!['low', 'medium', 'high', 'xhigh', 'max'].includes(s.claudeEffort)) s.claudeEffort = DEFAULTS.claudeEffort;
  s.musicTakes = Math.min(4, Math.max(1, Math.round(+s.musicTakes) || 1));
  if (!['modern', 'timeless', 'traditional'].includes(s.musicFeel)) s.musicFeel = DEFAULTS.musicFeel;
  Object.assign(s, cleanReadingPrefs(s), cleanFontPrefs(s));
  s.organizationName = String(s.organizationName || 'Gladframe').trim().slice(0, 60);
  s.articleHost = String(s.articleHost || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').slice(0, 200);
  s.outputPrefix = String(s.outputPrefix || 'gladframe').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'gladframe';
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(s, null, 2));
  return s;
}

let claude = null;
export function claudeCli() {
  claude ??= new Promise(resolve => execFile('claude', ['--version'], { timeout: 15000 }, (err, out) => {
    if (err) return resolve({ installed: false, authenticated: false });
    execFile('claude', ['auth', 'status', '--json'], { timeout: 15000 }, (authErr, authOut) => {
      let auth = null;
      try { auth = JSON.parse(authOut); } catch {}
      resolve({ installed: true, version: out.trim(), authenticated: auth?.loggedIn ?? (authErr ? null : false), authMethod: auth?.authMethod || null });
    });
  }));
  return claude;
}

// the language most of the workspace's articles are in (Settings → Reading and Fonts open on it)
function mainLanguage() {
  const counts = {}, dir = path.join(REPO, 'videos');
  for (const slug of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    try { const a = JSON.parse(fs.readFileSync(path.join(dir, slug, 'article.json'), 'utf8')); const l = normalizeLang(a.language || '', a.title || ''); counts[l] = (counts[l] || 0) + 1; } catch {}
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

export async function publicSettings() {
  const env = readEnv();
  const has = k => !!(process.env[k] || env[k]);
  const cli = await claudeCli(), caps = capabilities();
  caps.assistant = cli.authenticated !== false || has('OPENROUTER_API_KEY');
  caps.ready = caps.music && caps.assistant;
  const stored = read(), effective = stored.provider === 'claude' && cli.authenticated === false && has('OPENROUTER_API_KEY')
    ? { ...stored, provider: 'openrouter' } : stored;
  return { ...effective, writingDefaults: WRITING_DEFAULTS, mainLanguage: mainLanguage(), claude: cli, capabilities: caps,
    keys: KEYS.map(k => ({ name: k.name, label: k.label, use: k.use, required: !!k.required, url: k.url,
      set: has(k.name) || (k.alt || []).some(has) })) };
}
