// Shared reading profiles for the builder, editor and command-line checks.
// cps is Netflix's children's reading speed for the language (its Timed Text Style Guides count characters per
// second; none uses words), adultCps its adult speed; the workspace can choose its own in Settings → Reading.
// Motion graphics also get stricter density limits: a full-screen composition is harder to scan than a subtitle.
// Checked against the live guides 2026-09-29 (docs/reading-guidance.md has the quotes).

export const MIN_HOLD = 2.5;     // the default; Settings → Reading can change it (readingPrefs().minHold)
export const MIN_TEXT_PX = 64;   // smallest readable text on the 1080 px frame; Settings → Reading (readingPrefs().minTextPx)
export const MAX_HOLD = 7;
export const MAX_BLOCK_LINES = 3;
export const MAX_SCREEN_LINES = 4;
export const MAX_SCREEN_BLOCKS = 2;
export const CPS_RANGE = [2, 30];
export const MIN_HOLD_RANGE = [0.8, 5];   // 0.8 s is about Netflix's 5/6 s subtitle minimum
export const TEXT_PX_RANGE = [32, 120];

const SOURCES = {
  netflix: 'https://partnerhelp.netflixstudios.com/hc/en-us/sections/22463232153235-Timed-Text-Style-Guides',
  thai: 'https://partnerhelp.netflixstudios.com/hc/en-us/articles/220448308-Thai-Timed-Text-Style-Guide',
};
const guide = (id, name) => `https://partnerhelp.netflixstudios.com/hc/en-us/articles/${id}-${name}-Timed-Text-Style-Guide`;

export const PROFILES = Object.freeze({
  km: { name: 'Khmer', cps: 13, adultCps: 17, maxLineChars: 35, source: 'Netflix Thai guide', sourceUrl: SOURCES.thai,
    note: 'Netflix has no Khmer guide, so these are its rates for Thai, the closest script it covers. Marks above and below and subscript consonants aren’t counted.' },
  th: { name: 'Thai', cps: 13, adultCps: 17, maxLineChars: 35, source: 'Netflix Thai', sourceUrl: SOURCES.thai,
    note: 'Tone marks and vowels written above or below aren’t counted.' },
  en: { name: 'English', cps: 17, adultCps: 20, maxLineChars: 42, source: 'Netflix English (USA)', sourceUrl: guide('217350977', 'English-USA') },
  es: { name: 'Spanish', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix Spanish (Latin America & Spain)', sourceUrl: guide('217349997', 'Spanish-Latin-America-Spain') },
  fr: { name: 'French', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix French (France)', sourceUrl: guide('217351577', 'French-France') },
  pt: { name: 'Portuguese', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix Portuguese (Brazil)', sourceUrl: guide('215600497', 'Portuguese-Brazil') },
  de: { name: 'German', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix German', sourceUrl: guide('217351587', 'German') },
  vi: { name: 'Vietnamese', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix Vietnamese', sourceUrl: guide('220447048', 'Vietnamese') },
  id: { name: 'Indonesian', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix Indonesian', sourceUrl: guide('216009727', 'Indonesian') },
  fil: { name: 'Filipino', cps: 13, adultCps: 17, maxLineChars: 42, source: 'Netflix Filipino', sourceUrl: guide('4480978897939', 'Filipino') },
  zh: { name: 'Chinese', cps: 7, adultCps: 9, maxLineChars: 16, source: 'Netflix Chinese (Simplified)', sourceUrl: guide('215986007', 'Chinese-Simplified') },
  ja: { name: 'Japanese', cps: 4, adultCps: 4, maxLineChars: 13, source: 'Netflix Japanese', sourceUrl: guide('215767517', 'Japanese'),
    note: 'Netflix gives one rate for Japanese, with no separate children’s rate; it counts half-width characters as half.' },
  ko: { name: 'Korean', cps: 9, adultCps: 12, maxLineChars: 16, source: 'Netflix Korean', sourceUrl: guide('216001127', 'Korean'),
    note: 'Netflix counts Latin letters, spaces and punctuation as half a character.' },
  hi: { name: 'Hindi', cps: 18, adultCps: 22, maxLineChars: 42, source: 'Netflix Hindi', sourceUrl: guide('115003196707', 'Hindi') },
  bn: { name: 'Bangla', cps: 18, adultCps: 22, maxLineChars: 42, source: 'Netflix Bangla', sourceUrl: guide('4483351778963', 'Bangla') },
  default: { name: 'Other languages', cps: 13, adultCps: 17, maxLineChars: 42, source: 'The most common Netflix rates', sourceUrl: SOURCES.netflix,
    note: 'Netflix has no guide for this language: 13 and 17 are the children’s and adult rates most of its guides share.' },
});
const ALIASES = { tl: 'fil' };

const SCRIPT_LANG = [
  [/\p{Script=Khmer}/u, 'km'], [/\p{Script=Thai}/u, 'th'],
  [/\p{Script=Han}/u, 'zh'], [/\p{Script=Hiragana}|\p{Script=Katakana}/u, 'ja'],
  [/\p{Script=Hangul}/u, 'ko'], [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Bengali}/u, 'bn'],
];

export function normalizeLang(lang = '', text = '') {
  const tag = String(lang).trim().toLowerCase().split(/[-_]/)[0], base = ALIASES[tag] || tag;
  if (PROFILES[base]) return base;
  for (const [re, code] of SCRIPT_LANG) if (re.test(text)) return code;
  return base || 'default';
}

// The workspace's own reading speed (editor Settings → Reading, saved in editor/state/settings.json as
// readingCps {<code or "default">: cps}, readingMinHold and readingMinTextPx): the editor applies it from
// /api/settings, the command-line tools from the settings file (tools/readtime.mjs applyWorkspaceReading()).
let prefs = { cps: {}, minHold: MIN_HOLD, minTextPx: MIN_TEXT_PX };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
export function cleanReadingPrefs({ readingCps, readingMinHold, readingMinTextPx } = {}) {
  const cps = {};
  for (const [code, v] of Object.entries(readingCps || {})) {
    if (!PROFILES[code] || !Number.isFinite(+v) || +v <= 0) continue;
    const r = Math.round(clamp(+v, CPS_RANGE) * 10) / 10;
    if (r !== PROFILES[code].cps) cps[code] = r;    // the recommended rate isn't stored, so it follows the profile
  }
  const hold = Number.isFinite(+readingMinHold) && +readingMinHold > 0 ? Math.round(clamp(+readingMinHold, MIN_HOLD_RANGE) * 10) / 10 : MIN_HOLD;
  const px = Number.isFinite(+readingMinTextPx) && +readingMinTextPx > 0 ? Math.round(clamp(+readingMinTextPx, TEXT_PX_RANGE)) : MIN_TEXT_PX;
  return { readingCps: cps, readingMinHold: hold, readingMinTextPx: px };
}
export function setReadingPrefs(settings) {
  const c = cleanReadingPrefs(settings);
  prefs = { cps: c.readingCps, minHold: c.readingMinHold, minTextPx: c.readingMinTextPx };
  return readingPrefs();
}
export const readingPrefs = () => ({ cps: { ...prefs.cps }, minHold: prefs.minHold, minTextPx: prefs.minTextPx });

// { code, name, cps (what the checks use), recommendedCps, adultCps, custom, … }
export function profileFor(lang = '', text = '') {
  const code = normalizeLang(lang, text), key = PROFILES[code] ? code : 'default', base = PROFILES[key];
  const custom = prefs.cps[key];
  return { code, key, ...base, recommendedCps: base.cps, cps: custom ?? base.cps, custom: custom != null };
}

// Thai and Khmer guides exclude composite marks. Intl.Segmenter graphemes give
// the same useful behavior for other combining-mark scripts without counting
// their accents/diacritics as independent reading units.
const KHMER_COENG = 0x17d2;
const KHMER_NON_SPACING = new Set([
  0x17b4, 0x17b5, 0x17b7, 0x17b8, 0x17b9, 0x17ba, 0x17bb, 0x17bc, 0x17bd, 0x17c6,
  0x17c9, 0x17ca, 0x17cb, 0x17cc, 0x17cd, 0x17ce, 0x17cf, 0x17d0, 0x17d1, 0x17d3, 0x17dd,
  0x200b, 0x200c, 0x200d, 0xfeff,
]);

function countKhmer(text) {
  const points = [...text.normalize('NFC')].map(c => c.codePointAt(0));
  let n = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i] === KHMER_COENG) { i++; continue; }
    if (!KHMER_NON_SPACING.has(points[i])) n++;
  }
  return n;
}

function visibleText(text) {
  return String(text).normalize('NFC').replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

export function countChars(text, lang = '') {
  const clean = visibleText(text);
  if (!clean) return 0;
  const code = normalizeLang(lang, clean);
  if (code === 'km') return countKhmer(clean);
  return [...new Intl.Segmenter(code === 'default' ? undefined : code, { granularity: 'grapheme' }).segment(clean)].length;
}

export function readingStats(text, lang = '') {
  const profile = profileFor(lang, text);
  const chars = countChars(text, profile.code);
  const rawHold = chars / profile.cps;
  const need = Math.max(prefs.minHold, rawHold);
  return { ...profile, minHold: prefs.minHold, chars, rawHold, need: Math.min(MAX_HOLD, need), overlong: need > MAX_HOLD + 1e-9,
    capacity: Math.floor(profile.cps * MAX_HOLD) };
}

export function requiredHold(text, lang = '') { return readingStats(text, lang).need; }

export function lineCount(text) { return String(text).split(/\r?\n/).filter(x => x.trim()).length || (String(text).trim() ? 1 : 0); }
