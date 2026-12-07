import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanFontPrefs, setFontPrefs, allowedFonts, fontAllowed, fontPairs, roleWeights, firstFamily, scriptOf, scriptsOf } from '../lib/fonts.js';
import { describe } from './fonts.mjs';

test('a language without a list allows any font; a list allows only its families', () => {
  try {
    setFontPrefs({ fonts: { km: ['Kantumruy Pro', 'Bayon', 'Bayon'], xx: ['Nope'], th: 'not a list' } });
    assert.deepEqual(allowedFonts('km'), ['Kantumruy Pro', 'Bayon']);
    assert.equal(allowedFonts('en'), null);
    assert.equal(allowedFonts('xx'), null);
    assert.equal(fontAllowed('Noto Serif Khmer', 'km'), false);
    assert.equal(fontAllowed('Anything', 'en'), true);
  } finally { setFontPrefs({}); }
});

test('family names are cleaned so they are safe in CSS', () => {
  assert.deepEqual(cleanFontPrefs({ fonts: { km: ["Evil'); } body { x", '  Kantumruy   Pro '] } }).fonts.km, ['Evil body x', 'Kantumruy Pro']);
});

test('the first family of a font stack and the script of a word', () => {
  assert.equal(firstFamily('"Kantumruy Pro", sans-serif'), 'Kantumruy Pro');
  assert.equal(firstFamily("'Bayon'"), 'Bayon');
  assert.equal(scriptOf('ការ'), 'khmer');
  assert.equal(scriptOf('example.org'), 'latin');
  assert.equal(scriptOf('១២'), 'khmer');
  assert.deepEqual(scriptsOf('km'), ['khmer']);
  assert.deepEqual(scriptsOf('en'), ['latin']);
});

test('a TrueType font describes its family, weight and languages', { skip: !fs.existsSync('/System/Library/Fonts/Supplemental/Khmer Sangam MN.ttf') && 'no macOS Khmer font here' }, () => {
  const d = describe(fs.readFileSync('/System/Library/Fonts/Supplemental/Khmer Sangam MN.ttf'));
  assert.equal(d.family, 'Khmer Sangam MN');
  assert.equal(d.weight, 400);
  assert.ok(d.languages.includes('km'));
});

test('anything that is not a font is refused', () => {
  assert.throws(() => describe(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), /not a font file/);
});

test('font pairs are cleaned, de-duplicated and kept per language', () => {
  try {
    setFontPrefs({ fontPairs: { km: [{ display: 'Koulen', displayWeight: 400, text: 'Kantumruy Pro', textWeight: 430, note: ' Bold  and calm. ' },
      { display: 'Koulen', displayWeight: 400, text: 'Kantumruy Pro', textWeight: 450 }, { display: '', text: 'x' }], zz: [{ display: 'A', text: 'B' }] } });
    assert.deepEqual(fontPairs('km'), [{ display: 'Koulen', displayWeight: 400, text: 'Kantumruy Pro', textWeight: 450, note: 'Bold and calm.' }]);
    assert.deepEqual(fontPairs('en'), []);
  } finally { setFontPrefs({}); }
});

test('headline and text weights come from what a family has', () => {
  assert.deepEqual(roleWeights({ weights: [100, 700], variable: true }), { display: 700, text: 400 });
  assert.deepEqual(roleWeights({ weights: [400] }), { display: 400, text: 400 });
  assert.deepEqual(roleWeights({ weights: [300, 500, 800] }), { display: 800, text: 300 });
});
