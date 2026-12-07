import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseEnv } from '../lib/env.mjs';
import { ensureEnv } from './setup.mjs';
import { collectChecks, printChecks, supportedNode } from './doctor.mjs';

test('Node minimum accepts 22.12+ and newer majors', () => {
  for (const version of ['20.19.0', '22.11.0']) assert(!supportedNode(version));
  for (const version of ['22.12.0', '22.20.0', '24.0.0']) assert(supportedNode(version));
});

test('JS and Python agree on blank keys, inline comments, quoting and spaces', () => {
  const fixture = '# ignored\nGEMINI_API_KEY= # or GOOGLE_GEMINI_API_KEY\nOPENROUTER_API_KEY="test#value" # comment\nFAL_KEY = test-value # comment\nELEVENLABS_API_KEY=\n';
  const expected = { GEMINI_API_KEY: '', OPENROUTER_API_KEY: 'test#value', FAL_KEY: 'test-value', ELEVENLABS_API_KEY: '' };
  assert.deepEqual(parseEnv(fixture), expected);
  const output = execFileSync('python3', ['-c', 'import json, sys; sys.path.insert(0, "tools"); from keys import parse_env; print(json.dumps(parse_env(sys.stdin.read())))'],
    { input: fixture, cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), expected);
  assert(Object.values(parseEnv(fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8'))).every(value => value === ''), 'Example does not count any comments as configured keys');
});

test('setup creates private .env once and preserves existing content and mode', t => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gladframe-setup-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.writeFileSync(path.join(repo, '.env.example'), 'GEMINI_API_KEY=\n');
  assert(ensureEnv(repo));
  assert.equal(fs.statSync(path.join(repo, '.env')).mode & 0o777, 0o600);
  fs.writeFileSync(path.join(repo, '.env'), 'GEMINI_API_KEY=existing-test-key\n');
  fs.chmodSync(path.join(repo, '.env'), 0o640);
  assert(!ensureEnv(repo));
  assert.equal(fs.readFileSync(path.join(repo, '.env'), 'utf8'), 'GEMINI_API_KEY=existing-test-key\n');
  assert.equal(fs.statSync(path.join(repo, '.env')).mode & 0o777, 0o640);
});

function workspace(t) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gladframe-doctor-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const name of ['gsap', 'puppeteer-core']) {
    fs.mkdirSync(path.join(repo, 'node_modules', name), { recursive: true });
    fs.writeFileSync(path.join(repo, 'node_modules', name, 'package.json'), '{}');
  }
  const chrome = path.join(repo, 'Chrome with spaces');
  fs.writeFileSync(chrome, '', { mode: 0o700 });
  return { repo, chrome };
}

test('fresh clone reports missing tools and assistant with actionable, redacted output', async t => {
  const { repo, chrome } = workspace(t);
  fs.writeFileSync(path.join(repo, '.env'), 'GEMINI_API_KEY= # legacy blank example\n');
  const checks = await collectChecks({ repo, env: { CHROME_PATH: chrome }, platform: 'darwin', version: '22.12.0',
    run: async () => ({ ok: false, output: '' }) });
  const output = [];
  assert(!printChecks(checks, line => output.push(line)));
  assert(!checks.find(check => check.name === 'Music API key').ok);
  assert(!checks.find(check => check.name === 'AI assistant').ok);
  assert(output.join('\n').includes('npm run setup'));
  assert(output.join('\n').includes('Settings > API keys'));
  assert(output.join('\n').includes('npm run editor'));
});

test('OpenRouter path and alias Gemini key pass without Claude or optional sound keys', async t => {
  const { repo, chrome } = workspace(t);
  fs.writeFileSync(path.join(repo, '.env'), 'GOOGLE_GEMINI_API_KEY=fake-gemini-secret\nOPENROUTER_API_KEY=fake-router-secret\n');
  const probes = [];
  const checks = await collectChecks({ repo, env: { CHROME_PATH: chrome }, platform: 'darwin', version: '24.0.0', run: async (bin, args) => {
    probes.push([bin, args]);
    return { ok: bin !== 'claude', output: '' };
  } });
  const output = [];
  assert(printChecks(checks, line => output.push(line)));
  assert(!checks.find(check => check.name === 'Sound effects').ok);
  assert(!output.join('\n').includes('fake-gemini-secret'));
  assert(!output.join('\n').includes('fake-router-secret'));
  assert(probes.every(([bin]) => !['curl', 'node', 'fetch'].includes(bin)), 'Only local command probes');
});

test('explicit OpenRouter choice needs its own key even when Claude is signed in', async t => {
  const { repo, chrome } = workspace(t);
  fs.mkdirSync(path.join(repo, 'editor', 'state'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'editor', 'state', 'settings.json'), '{"provider":"openrouter"}');
  const checks = await collectChecks({ repo, env: { CHROME_PATH: chrome, GEMINI_API_KEY: 'fake-key' }, platform: 'darwin', version: '24.0.0',
    run: async bin => ({ ok: true, output: bin === 'claude' ? '{"loggedIn":true}' : '' }) });
  assert(!checks.find(check => check.name === 'AI assistant').ok);
  assert(checks.find(check => check.name === 'AI assistant').detail.includes('OpenRouter key'));
});
