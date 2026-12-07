import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanArticleTitle } from '../editor/server/videos.mjs';

test('article titles follow configured brands without stripping unrelated text', () => {
  const brand = { organizationName: 'A+B Studio', articleHost: 'articles.example.org' };
  assert.equal(cleanArticleTitle('A useful idea – articles.example.org', brand), 'A useful idea');
  assert.equal(cleanArticleTitle('A useful idea | A+B Studio', brand), 'A useful idea');
  assert.equal(cleanArticleTitle('A useful idea – articlesXexample.org', brand), 'A useful idea – articlesXexample.org');
  assert.equal(cleanArticleTitle('A useful idea – another publication', brand), 'A useful idea – another publication');
  assert.equal(cleanArticleTitle('An idea – details', { organizationName: '', articleHost: '' }), 'An idea – details');
});

test('a new workspace opens with neutral Gladframe branding and writing', async t => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'gladframe-branding-'));
  const previous = process.env.GLADFRAME_EDITOR_STATE;
  process.env.GLADFRAME_EDITOR_STATE = state;
  t.after(() => {
    if (previous === undefined) delete process.env.GLADFRAME_EDITOR_STATE;
    else process.env.GLADFRAME_EDITOR_STATE = previous;
    fs.rmSync(state, { recursive: true, force: true });
  });
  // Query string imports isolate module state from the earlier caption import.
  const settings = await import('../editor/server/settings.mjs?fresh-brand-test');
  const fresh = settings.read();
  assert.equal(fresh.organizationName, 'Gladframe');
  assert.equal(fresh.articleHost, '');
  assert.equal(fresh.outputPrefix, 'gladframe');
  assert.equal(fresh.adaptAudience, false);
  assert.equal(fresh.audience, 'Readers interested in the article topic');
  assert.deepEqual(fs.readdirSync(state), [], 'Reading defaults does not create user preferences');
});
