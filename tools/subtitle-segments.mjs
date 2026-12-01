// Whisper token boundaries do not necessarily match dictionary words or syllables.
import {readFileSync} from 'node:fs';

const {runs, language} = JSON.parse(readFileSync(0, 'utf8'));
const scripts = [
  ['km', /\p{Script=Khmer}/u],
  ['th', /\p{Script=Thai}/u],
  ['lo', /\p{Script=Lao}/u],
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ['zh', /\p{Script=Han}/u],
  ['my', /\p{Script=Myanmar}/u],
];
const result = runs.flatMap((words) => {
  const source = words.map(({text}) => text).join('');
  const available = scripts.filter(([, script]) => script.test(source));
  const locale = available.find(([name]) => name === language)?.[0] ?? available[0]?.[0];
  if (!locale) {
    return words.map(({text, ...word}) => ({...word, text: text.trim()})).filter(({text}) => text);
  }

  const segmenter = new Intl.Segmenter(locale, {granularity: 'word'});
  const pieces = [];
  let offset = 0;
  for (const word of words) {
    pieces.push({...word, offset});
    offset += word.text.length;
  }
  function time(piece, index) {
    const remaining = piece.text.slice(0, index - piece.offset).replace(/[\s\u200B]/gu, '');
    const total = piece.text.replace(/[\s\u200B]/gu, '').length;
    const fraction = remaining.length / Math.max(1, total);
    return Math.round(piece.startMs + fraction * (piece.endMs - piece.startMs));
  }

  let i = 0;
  let spaceBefore = false;
  const output = [];
  for (const part of segmenter.segment(source)) {
    if (/^[\s\u200B]+$/u.test(part.segment)) {
      spaceBefore ||= /\s/u.test(part.segment);
      continue;
    }
    const end = part.index + part.segment.length;
    while (pieces[i + 1]?.offset <= part.index) i++;
    const first = pieces[i];
    while (pieces[i + 1]?.offset < end) i++;
    const last = pieces[i];
    output.push({
      text: part.segment,
      startMs: time(first, part.index),
      endMs: time(last, end),
      spaceBefore,
    });
    spaceBefore = false;
  }
  return output;
});

process.stdout.write(JSON.stringify(result));
