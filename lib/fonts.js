// Which fonts a workspace allows for each language (editor Settings → Fonts), shared by the editor, readcheck and the
// assistant's instructions. A language with no list allows any Google font that covers its script, plus the custom
// fonts in lib/fonts/ that cover it (tools/fonts.mjs); a list allows exactly the families in it.

import { PROFILES } from './reading.js';

// the Google Fonts subset that covers each reading profile's script
export const SUBSET = {
  km: 'khmer', th: 'thai', en: 'latin', es: 'latin', fr: 'latin', pt: 'latin', de: 'latin', vi: 'vietnamese', id: 'latin',
  fil: 'latin', zh: 'chinese-simplified', ja: 'japanese', ko: 'korean', hi: 'devanagari', bn: 'bengali', default: 'latin',
};

// a short line to preview a font in each language
export const SAMPLE = {
  km: 'ការលើកទឹកចិត្ត', th: 'กำลังใจ', en: 'Encouragement', es: 'Ánimo y esperanza', fr: 'Courage et espérance',
  pt: 'Ânimo e esperança', de: 'Ermutigung', vi: 'Lời khích lệ', id: 'Dorongan semangat', fil: 'Pampalakas-loob',
  zh: '鼓励与盼望', ja: '励ましと希望', ko: '격려와 소망', hi: 'प्रोत्साहन', bn: 'উৎসাহ', default: 'Encouragement',
};

// a headline and a supporting line for previewing font pairs when the workspace has no article in the language
export const LINES = {
  km: ['ការលើកទឹកចិត្ត', 'របៀបអធិស្ឋាន៧យ៉ាងដ៏សាមញ្ញប្រចាំថ្ងៃ'],
  th: ['ทำไมการอธิษฐานจึงยากนัก', 'เจ็ดวิธีง่าย ๆ ในการอธิษฐานทุกวัน'],
  en: ['Why is prayer so hard?', 'Seven simple ways to pray every day'],
  es: ['¿Por qué cuesta tanto orar?', 'Siete maneras sencillas de orar cada día'],
  fr: ['Pourquoi prier est-il si difficile ?', 'Sept façons simples de prier chaque jour'],
  pt: ['Por que é tão difícil orar?', 'Sete maneiras simples de orar todos os dias'],
  de: ['Warum fällt Beten so schwer?', 'Sieben einfache Wege, jeden Tag zu beten'],
  vi: ['Tại sao cầu nguyện lại khó đến vậy?', 'Bảy cách đơn giản để cầu nguyện mỗi ngày'],
  id: ['Mengapa berdoa begitu sulit?', 'Tujuh cara sederhana untuk berdoa setiap hari'],
  fil: ['Bakit napakahirap manalangin?', 'Pitong simpleng paraan ng pananalangin araw-araw'],
  zh: ['为什么祷告这么难？', '每天祷告的七个简单方法'],
  ja: ['なぜ祈るのは難しいのか', '毎日祈るための七つの方法'],
  ko: ['왜 기도는 이렇게 어려울까요?', '매일 기도하는 일곱 가지 방법'],
  hi: ['प्रार्थना करना इतना कठिन क्यों है?', 'हर दिन प्रार्थना करने के सात सरल तरीके'],
  bn: ['প্রার্থনা করা কেন এত কঠিন?', 'প্রতিদিন প্রার্থনা করার সাতটি সহজ উপায়'],
  default: ['Why is prayer so hard?', 'Seven simple ways to pray every day'],
};

// the weight a font shows as a headline (nearest 700) and as supporting text (nearest 400); a variable font's weights
// are its [min, max]
export function roleWeights({ weights, variable } = {}) {
  const ws = weights?.length ? weights : [400];
  if (variable) { const at = w => Math.min(ws[1], Math.max(ws[0], w)); return { display: at(700), text: at(400) }; }
  const near = t => ws.reduce((b, w) => (Math.abs(w - t) < Math.abs(b - t) ? w : b), ws[0]);
  return { display: near(700), text: near(400) };
}

// the scripts a language's own text is written in (readcheck checks the fonts of those words only: a Latin web
// address inside a Khmer video isn't Khmer text)
const SCRIPTS = { km: ['khmer'], th: ['thai'], zh: ['han'], ja: ['kana', 'han'], ko: ['hangul', 'han'], hi: ['devanagari'], bn: ['bengali'] };
export const scriptsOf = lang => SCRIPTS[lang] || ['latin'];
const SCRIPT_RE = [['khmer', /\p{Script=Khmer}/u], ['thai', /\p{Script=Thai}/u], ['kana', /\p{Script=Hiragana}|\p{Script=Katakana}/u],
  ['hangul', /\p{Script=Hangul}/u], ['han', /\p{Script=Han}/u], ['devanagari', /\p{Script=Devanagari}/u],
  ['bengali', /\p{Script=Bengali}/u], ['latin', /\p{Script=Latin}/u]];
export function scriptOf(text) {
  for (const [name, re] of SCRIPT_RE) if (re.test(text)) return name;
  return null;
}

let prefs = {}, pairs = {};
const cleanName = s => String(s).replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80);
// fontPairs: {<language>: [{ display, displayWeight, text, textWeight, note }]}: the pairs the assistant builds with
export function cleanFontPrefs({ fonts, fontPairs } = {}) {
  const out = {}, outPairs = {};
  const obj = x => (x && typeof x === 'object' ? x : {});
  for (const [lang, list] of Object.entries(obj(fonts))) {
    if (!PROFILES[lang] || !Array.isArray(list)) continue;
    out[lang] = [...new Set(list.map(cleanName).filter(Boolean))].slice(0, 2500);
  }
  const weight = w => Math.min(900, Math.max(100, Math.round((+w || 400) / 50) * 50));
  for (const [lang, list] of Object.entries(obj(fontPairs))) {
    if (!PROFILES[lang] || !Array.isArray(list)) continue;
    const seen = new Set();
    outPairs[lang] = list.map(p => ({ display: cleanName(p?.display), displayWeight: weight(p?.displayWeight), text: cleanName(p?.text),
      textWeight: weight(p?.textWeight), note: String(p?.note || '').replace(/\s+/g, ' ').trim().slice(0, 240) }))
      .filter(p => p.display && p.text && !seen.has(pairKey(p)) && seen.add(pairKey(p))).slice(0, 12);
    if (!outPairs[lang].length) delete outPairs[lang];
  }
  return { fonts: out, fontPairs: outPairs };
}
export const pairKey = p => `${p.display}:${p.displayWeight}+${p.text}:${p.textWeight}`;
export function setFontPrefs(settings) { const c = cleanFontPrefs(settings); prefs = c.fonts; pairs = c.fontPairs; return fontPrefs(); }
export const fontPairs = lang => structuredClone(pairs[lang] || []);
export const fontPrefs = () => structuredClone(prefs);
// null = any font that covers the language; otherwise the allowed family names
export const allowedFonts = lang => (prefs[lang] ? [...prefs[lang]] : null);
export const fontAllowed = (family, lang) => !prefs[lang] || prefs[lang].includes(family);

// the first family of a CSS font-family list, without quotes ('"Kantumruy Pro", sans-serif' -> 'Kantumruy Pro')
export const firstFamily = stack => String(stack).split(',')[0].trim().replace(/^["']|["']$/g, '');
export const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif',
  'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong']);
