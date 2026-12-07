// Use the editor's exact matching rules when producing the MP4 and SRT.
import { readFileSync } from 'node:fs';
import { classifyFillers } from '../editor/app/js/subtitle-fillers.js';
import { canonicalFillerLanguage } from '../editor/app/js/subtitle-options.js';

const { words, language, library, savedPhrases } = JSON.parse(readFileSync(0, 'utf8'));
const code = canonicalFillerLanguage(language);
const lists = library === null ? [savedPhrases] : Object.entries(library)
  .filter(([key]) => code && canonicalFillerLanguage(key) === code)
  .map(([, phrases]) => phrases);
if (!lists.every(list => Array.isArray(list) && list.every(phrase => typeof phrase === 'string'))) {
  throw new Error('Filler phrases must be a list of strings.');
}
const phrases = [...new Set(lists.flat())];
process.stdout.write(JSON.stringify({ phrases, hidden: classifyFillers(words, language, phrases) }));
