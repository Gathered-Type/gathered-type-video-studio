import { canonicalFillerLanguage } from './subtitle-options.js';

const pauseMs = 600;
const suggestionsByLanguage = {
  de: ['äh', 'ähm'],
  en: ['erm', 'uh', 'uhh', 'uhm', 'um', 'umm'],
  es: ['eh', 'em'],
  fr: ['euh'],
  km: ['អឺ', 'អឹម', 'អ៊ើ'],
  pt: ['hã', 'hum'],
};

const unspacedScripts = [
  /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u,
  /\p{Script_Extensions=Khmer}/u,
  /\p{Script_Extensions=Thai}/u,
  /\p{Script_Extensions=Lao}/u,
  /\p{Script_Extensions=Myanmar}/u,
];
const punctuationOnly = /^[\p{P}\s\u200b]+$/u;

function separator(left, right) {
  const first = right.match(/^./u)[0];
  const last = left.match(/.$/u)[0];
  return unspacedScripts.some(script => script.test(last) && script.test(first)) ? '' : ' ';
}

function normalizeText(value, locale) {
  const text = value.normalize('NFKC').toLocaleLowerCase(locale).normalize('NFC')
    .replace(/ς/g, 'σ').replace(/[‘’ʼ]/g, "'").replace(/[‐‑]/g, '-');
  const tokens = text.match(/[\p{L}\p{N}\p{M}]+(?:['-][\p{L}\p{N}\p{M}]+)*/gu) ?? [];
  return tokens.reduce((phrase, token, index) =>
    index ? phrase + separator(tokens[index - 1], token) + token : token, '');
}

export function normalizeFillerPhrase(text, language) {
  return normalizeText(text, canonicalFillerLanguage(language) ?? 'und');
}

function makeRules(phrases) {
  const root = { children: new Map() };
  for (const phrase of phrases) {
    let node = root;
    for (const character of phrase) {
      if (!node.children.has(character)) node.children.set(character, { children: new Map() });
      node = node.children.get(character);
    }
    node.phrase = phrase;
  }
  return root;
}

function pauseBetween(words, index) {
  return words[index].startMs - words[index - 1].endMs >= pauseMs;
}

function scanMatches(words, normalized, phrases, onMatch) {
  if (!phrases.size) return;
  // A transcript can split a word across records without a space. Keep both
  // ends of a match on lexical boundaries, including dictionary-script records
  // that the recognizer intentionally segments without spaces.
  const glued = words.map((word, index) => index > 0 && word.spaceBefore === false &&
    normalized[index - 1] && normalized[index] &&
    /^[\p{L}\p{N}\p{M}]/u.test(word.text) && /[\p{L}\p{N}\p{M}]$/u.test(words[index - 1].text) &&
    separator(normalized[index - 1], normalized[index]) === ' ' && !pauseBetween(words, index));
  const rules = makeRules(phrases);
  for (let start = 0; start < words.length; start++) {
    if (!normalized[start] || glued[start]) continue;
    let node = rules;
    let previous = '';
    for (let end = start; end < words.length && node; end++) {
      if (end > start && pauseBetween(words, end)) break;
      const text = normalized[end];
      if (!text) {
        if (!punctuationOnly.test(words[end].text)) break;
        continue;
      }
      const prefix = previous && !glued[end] ? separator(previous, text) : '';
      for (const character of prefix + text) {
        node = node.children.get(character);
        if (!node) break;
      }
      if (node?.phrase && !glued[end + 1]) onMatch(node.phrase, start, end);
      if (!node?.children.size) break;
      previous = text;
    }
  }
}

export function classifyFillers(words, language, phrases = []) {
  const locale = canonicalFillerLanguage(language) ?? 'und';
  const accepted = new Set(phrases.map(phrase => normalizeText(phrase, locale)).filter(Boolean));
  const normalized = words.map(word => normalizeText(word.text, locale));
  const ranges = new Int32Array(words.length + 1);
  scanMatches(words, normalized, accepted, (_phrase, start, end) => {
    ranges[start]++;
    ranges[end + 1]--;
  });

  let active = 0;
  let previousHidden = false;
  return words.map((word, index) => {
    active += ranges[index];
    const orphan = previousHidden && punctuationOnly.test(word.text) && !pauseBetween(words, index);
    previousHidden = word.fillerOverride === 'hide' ||
      (word.fillerOverride !== 'keep' && (active > 0 || orphan));
    return previousHidden;
  });
}

export function suggestFillers(words, language, phrases = []) {
  const locale = canonicalFillerLanguage(language) ?? 'und';
  const accepted = new Set(phrases.map(phrase => normalizeText(phrase, locale)));
  const normalized = words.map(word => normalizeText(word.text, locale));
  const candidates = new Map();
  for (const phrase of suggestionsByLanguage[locale] ?? []) {
    candidates.set(normalizeText(phrase, locale), { phrase, count: 0 });
  }
  words.forEach((word, index) => {
    if (word.fillerOverride === 'hide' && normalized[index] && !candidates.has(normalized[index])) {
      candidates.set(normalized[index], { phrase: normalized[index], count: 0 });
    }
  });
  const pending = new Set([...candidates.keys()].filter(phrase => !accepted.has(phrase)));
  scanMatches(words, normalized, pending, phrase => candidates.get(phrase).count++);
  return [...candidates.values()].filter(({ count }) => count)
    .sort((left, right) => right.count - left.count);
}
