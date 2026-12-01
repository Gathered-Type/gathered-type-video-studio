import scribeLanguageData from './scribe-languages.json' with { type: 'json' };

// Language tokens understood by the multilingual Whisper model used by Subtle.
// Whisper uses the historical "jw" code for Javanese.
const whisperCodes = `
af am ar as az ba be bg bn bo br bs ca cs cy da de el es et eu fa fi fo fr gl gu ha haw
he hi hr ht hu hy id is it ja jw ka kk kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt
my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk
tl tr tt uk ur uz vi yi yo yue zh`.trim().split(/\s+/);
const displayNames = new Intl.DisplayNames(['en'], {type: 'language'});
const scribeCodes = new Map(Object.entries(scribeLanguageData.codes));
const scribeShortCodes = new Set(scribeCodes.values());
const cleanAliases = new Map(Object.entries(scribeLanguageData.aliases));
const localAliases = new Map([['jv', 'jw'], ['fil', 'tl']]);
const localCodes = new Set(['en', 'km', ...whisperCodes]);
const localLabel = new Map([['auto', 'Auto-detect'], ['km', 'Khmer · ភាសាខ្មែរ'], ['jw', 'Javanese']]);
const common = ['auto', 'km', 'en'];

function shortScribeCode(code) {
  return scribeCodes.get(cleanAliases.get(code) ?? code) ?? code;
}

export function canonicalFillerLanguage(code) {
  if (typeof code !== 'string' || !/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(code)) return null;
  try {
    const canonical = new Intl.Locale(shortScribeCode(code.toLowerCase().replaceAll('_', '-'))).language;
    return localCodes.has(canonical) || scribeShortCodes.has(canonical) ? canonical : null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function subtitleLanguageLabel(code) {
  return localLabel.get(code) ?? (/^[a-z]{2,3}$/.test(code) ? displayNames.of(shortScribeCode(code)) : code);
}

function languageOptions(codes) {
  const pair = code => [code, subtitleLanguageLabel(code)];
  return [...common.map(pair), ...[...codes].filter(code => !common.includes(code))
    .map(pair).sort((a, b) => a[1].localeCompare(b[1], 'en'))];
}

export const languages = languageOptions(localCodes);
const cleanLanguages = languageOptions(scribeShortCodes);

export function isSubtitleLanguage(code, mode) {
  return code === 'auto' || (mode === 'clean'
    ? scribeCodes.has(code) || scribeShortCodes.has(code) || cleanAliases.has(code)
    : localCodes.has(code));
}

export function subtitleLanguageOptions(mode, selected) {
  const options = mode === 'clean' ? cleanLanguages : languages;
  if (mode !== 'clean' || !isSubtitleLanguage(selected, mode)) return options;
  const canonical = shortScribeCode(selected);
  return selected === canonical ? options
    : options.map(option => option[0] === canonical ? [selected, option[1]] : option);
}

export function subtitleLanguageForMode(code, mode) {
  if (mode === 'clean') {
    const canonical = shortScribeCode(code);
    return scribeShortCodes.has(canonical) ? canonical : 'auto';
  }
  const canonical = shortScribeCode(code);
  const local = localAliases.get(canonical) ?? canonical;
  return localCodes.has(local) ? local : 'auto';
}

export const styles = [
  ['bottom', 'Bottom', 'Words appear along the bottom as they are spoken.'],
  ['karaoke', 'Karaoke', 'Upcoming words are dimmed until they are spoken.'],
  ['cinema', 'Cinema', 'Centered captions fade in and out on a dark background.'],
];

export const captionModes = [
  ['standard', 'Standard'],
  ['pauses', 'Pauses only (local)'],
  ['clean', 'Clean captions (ElevenLabs)'],
];
