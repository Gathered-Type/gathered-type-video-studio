import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyFillers, normalizeFillerPhrase, suggestFillers } from './app/js/subtitle-fillers.js';

const words = (...texts) => texts.map((text, index) => ({
  text, startMs: index * 180, endMs: index * 180 + 120,
}));

test('matches full transcript words, ignoring punctuation and case', () => {
  const transcript = words('“UM!”', 'umbrella', 'datum', 'um-like', 'um okay', 'ｕｍ',
    'You,', 'KNOW', 'knows', 'you\u200bknow', 'you know', 'you know that');
  assert.deepEqual(classifyFillers(transcript, 'en', ['um', 'you know']),
    [true, false, false, false, false, true, true, true, false, true, true, false]);
});

test('matches whole Khmer records whether the dictionary phrase uses spaces, ZWSP or neither', () => {
  const transcript = words('អ្នក', 'ដឹង', 'អ្នកដឹង', 'អ្នកដឹងហើយ', 'អ្នក\u200bដឹង');
  for (const phrase of ['អ្នក ដឹង', 'អ្នក\u200bដឹង', 'អ្នកដឹង']) {
    assert.deepEqual(classifyFillers(transcript, 'khm', [phrase]), [true, true, true, false, true]);
  }
});

test('uses locale case and preserves meaningful accents', () => {
  assert.equal(normalizeFillerPhrase('E\u0301', 'fr'), normalizeFillerPhrase('é', 'fr'));
  assert.deepEqual(classifyFillers(words('I', 'İ', 'i', 'ı'), 'tr', ['ı']),
    [true, false, false, true]);
  assert.deepEqual(classifyFillers(words('e', 'é'), 'fr', ['é']), [false, true]);
});

test('matches through standalone punctuation within a phrase and hides trailing orphan punctuation', () => {
  const transcript = words('you', ',', 'know', '…', 'okay', 'you', '🙂', 'know');
  assert.deepEqual(classifyFillers(transcript, 'en', ['you know']),
    [true, true, true, true, false, false, false, false]);
});

test('breaks a phrase at pauses of 600 ms or longer', () => {
  const transcript = words('you', 'know', 'you', 'know');
  transcript[1].startMs = transcript[0].endMs + 599;
  transcript[2].startMs = transcript[1].startMs + 100;
  transcript[2].endMs = transcript[2].startMs + 100;
  transcript[3].startMs = transcript[2].endMs + 600;
  assert.deepEqual(classifyFillers(transcript, 'en', ['you know']), [true, true, false, false]);
});

test('honors per-record overrides and recalculates earlier classifications', () => {
  const transcript = words('uh', ',', 'you', 'know', 'okay');
  transcript[0].fillerOverride = 'hide';
  transcript[2].fillerOverride = 'keep';
  transcript[4].hiddenAsFiller = true;
  assert.deepEqual(classifyFillers(transcript, 'en', ['you know']), [true, true, false, true, false]);
});

test('suggests observed local fillers, omits accepted phrases and avoids cross-language guesses', () => {
  const transcript = words('um', 'UM,', 'uh', 'like', 'you know', 'euh', 'hã', 'អឹម។');
  assert.deepEqual(suggestFillers(transcript, 'eng', ['UH!']), [{ phrase: 'um', count: 2 }]);
  assert.deepEqual(suggestFillers(transcript, 'por'), [{ phrase: 'hã', count: 1 }]);
  assert.deepEqual(suggestFillers(transcript, 'khm'), [{ phrase: 'អឹម', count: 1 }]);
  assert.deepEqual(suggestFillers(transcript, 'auto'), []);
  assert.deepEqual(classifyFillers(transcript, 'en'), transcript.map(() => false));
});

test('counts explicitly hidden expressions in any language', () => {
  const transcript = words('ka pēnei', 'ka', 'pēnei', 'pēnei', 'ka pēneinei');
  transcript[0].fillerOverride = 'hide';
  assert.deepEqual(suggestFillers(transcript, 'mi'), [{ phrase: 'ka pēnei', count: 2 }]);
});

test('combines overlapping matches', () => {
  assert.deepEqual(classifyFillers(words('you', 'know', 'what'), 'en', ['you know', 'know what']),
    [true, true, true]);
});

test('checks the lexical boundary of adjacent Latin records with explicit spacing', () => {
  const transcript = words('um', 'brella', 'um', 'hello', 'អ្នក', 'ដឹង');
  transcript[1].spaceBefore = false;
  transcript[3].spaceBefore = true;
  transcript[5].spaceBefore = false;
  assert.deepEqual(classifyFillers(transcript, 'en', ['um', 'អ្នកដឹង']),
    [false, false, true, false, true, true]);
  assert.deepEqual(classifyFillers(transcript, 'en', ['umbrella']),
    [true, true, false, false, false, false]);
});
