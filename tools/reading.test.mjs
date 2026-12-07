import test from 'node:test';
import assert from 'node:assert/strict';
import { countChars, profileFor, readingStats, readingPrefs, setReadingPrefs } from '../lib/reading.js';

test('uses explicit and script-detected language profiles', () => {
  assert.equal(profileFor('en-US').code, 'en');
  assert.equal(profileFor('', '中文').code, 'zh');
  assert.equal(profileFor('', 'ភាសាខ្មែរ').code, 'km');
});

test('Khmer subscript and nonspacing marks are not independent reading units', () => {
  assert.equal(countChars('ក', 'km'), 1);
  assert.equal(countChars('កិ', 'km'), 1);
  assert.equal(countChars('ក្រ', 'km'), 1);
});

test('grapheme scripts count base letters with marks once', () => {
  assert.equal(countChars('é', 'fr'), 1);
  assert.equal(countChars('e\u0301', 'fr'), 1);
});

test('over-capacity copy is rejected instead of silently passing at seven seconds', () => {
  const stat = readingStats('x'.repeat(120), 'en');
  assert.equal(stat.need, 7);
  assert.equal(stat.capacity, 119);
  assert.equal(stat.overlong, true);
  assert.ok(stat.rawHold > 7);
});

test('Japanese and Korean use Netflix standard rates, not the SDH ones', () => {
  assert.equal(profileFor('ja').cps, 4);
  assert.equal(profileFor('ja').maxLineChars, 13);
  assert.equal(profileFor('ko').cps, 9);
  assert.equal(profileFor('ko').adultCps, 12);
  assert.equal(profileFor('tl-PH').code, 'fil');
});

test('the workspace reading speed and minimum hold replace the defaults', () => {
  try {
    const p = setReadingPrefs({ readingCps: { km: 17, en: 17 }, readingMinHold: 1.5 });
    assert.deepEqual(p.cps, { km: 17 });              // English 17 is the recommended rate, so nothing is stored
    assert.equal(profileFor('km').cps, 17);
    assert.equal(profileFor('km').recommendedCps, 13);
    assert.equal(profileFor('km').custom, true);
    assert.equal(profileFor('en').custom, false);
    assert.equal(readingStats('ក'.repeat(10), 'km').need, 1.5);   // short blocks: the minimum decides
    assert.equal(readingStats('ក'.repeat(34), 'km').need, 2);     // 34 / 17
    assert.equal(setReadingPrefs({ readingCps: { km: 99, xx: 5 }, readingMinHold: 0.1 }).minHold, 0.8);
    assert.deepEqual(readingPrefs().cps, { km: 30 });
    assert.equal(setReadingPrefs({ readingMinTextPx: 80 }).minTextPx, 80);
    assert.equal(setReadingPrefs({ readingMinTextPx: 10 }).minTextPx, 32);
  } finally { setReadingPrefs({}); }
  assert.equal(readingPrefs().minTextPx, 64);
  assert.equal(readingStats('ក', 'km').need, 2.5);
});
