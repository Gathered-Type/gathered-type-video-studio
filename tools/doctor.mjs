// Local checks only: no provider requests, generated assets, or printed credentials.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readEnvFile } from '../lib/env.mjs';

export const REPO = fileURLToPath(new URL('../', import.meta.url));
const exec = promisify(execFile);
export const supportedNode = version => {
  const [major, minor] = version.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 12);
};

export async function probe(bin, args) {
  try {
    const { stdout } = await exec(bin, args, { timeout: 15000, maxBuffer: 1024 * 1024 });
    return { ok: true, output: stdout.trim() };
  } catch { return { ok: false, output: '' }; }
}

export async function collectChecks({ repo = REPO, env = process.env, platform = process.platform,
  version = process.versions.node, run = probe } = {}) {
  const checks = [];
  const add = (name, ok, detail, required = true) => checks.push({ name, ok, detail, required });
  add('Node.js', supportedNode(version), supportedNode(version) ? version : 'Install Node.js 22.12 or newer.');
  add('Platform', platform === 'darwin', platform === 'darwin'
    ? 'macOS (tested setup)' : 'macOS is the tested platform; Linux needs CHROME_PATH and zsh. Native Windows is not supported.', false);
  const commands = [
    ['Git', 'git', ['--version'], 'Install Git before cloning or updating Gladframe.'],
    ['Python 3', 'python3', ['--version'], 'Install Python 3, then run npm run setup.'],
    ['FFmpeg', 'ffmpeg', ['-version'], 'Install FFmpeg (macOS: brew install ffmpeg).'],
    ['FFprobe', 'ffprobe', ['-version'], 'Install FFmpeg; it also includes ffprobe.'],
    ['Zsh', 'zsh', ['--version'], 'Install zsh; the rendering and QA scripts use it.'],
  ];
  const results = await Promise.all(commands.map(([, bin, args]) => run(bin, args)));
  commands.forEach(([name, , , fix], i) => add(name, results[i].ok, results[i].ok ? 'Available' : fix));
  const dependencies = ['gsap', 'puppeteer-core'].every(name => fs.existsSync(path.join(repo, 'node_modules', name, 'package.json')));
  add('Node dependencies', dependencies, dependencies ? 'Installed' : 'Run npm install from the Gladframe folder.');
  const python = path.join(repo, '.venv', 'bin', 'python');
  const numpy = await run(python, ['-c', 'import numpy; print(numpy.__version__)']);
  add('Python environment + NumPy', numpy.ok, numpy.ok ? 'Ready' : 'Run npm run setup to create .venv and install NumPy.');
  const chrome = env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  let chromeOk = false;
  try { fs.accessSync(chrome, fs.constants.X_OK); chromeOk = true; } catch {}
  add('Google Chrome', chromeOk, chromeOk ? 'Executable found' : 'Install Google Chrome, or export CHROME_PATH pointing to its executable.');

  const fileEnv = readEnvFile(path.join(repo, '.env'));
  const has = (...names) => names.some(name => !!(env[name] || fileEnv[name]));
  const music = has('GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY');
  add('Music API key', music, music ? 'Configured (billing and access not tested)' : 'Add a Gemini key in Settings > API keys; enable billing in Google AI Studio.');
  const claude = await run('claude', ['auth', 'status', '--json']);
  let signedIn = false;
  try { signedIn = claude.ok && JSON.parse(claude.output).loggedIn === true; } catch {}
  let stored = {};
  const state = env.GLADFRAME_EDITOR_STATE || path.join(repo, 'editor', 'state');
  try { stored = JSON.parse(fs.readFileSync(path.join(state, 'settings.json'), 'utf8')); } catch {}
  const openrouter = has('OPENROUTER_API_KEY');
  const provider = stored.provider === 'openrouter' || (!signedIn && openrouter) ? 'openrouter' : 'claude';
  add('AI assistant', provider === 'openrouter' ? openrouter : signedIn, provider === 'openrouter'
    ? (openrouter ? 'OpenRouter key configured (credits and access not tested)' : 'Add an OpenRouter key in Settings > API keys, or select a signed-in Claude Code in Settings > Assistant.')
    : (signedIn ? 'Claude Code is signed in' : 'Install and sign in to Claude Code, or add an OpenRouter key in Settings > API keys.'));
  const sound = has('FAL_AI_API_KEY', 'FAL_KEY', 'ELEVENLABS_API_KEY');
  add('Sound effects', sound, sound ? 'Provider configured (access not tested)' : 'Optional; skip for your first video or add fal.ai / ElevenLabs in Settings > API keys.', false);
  return checks;
}

export function printChecks(checks, log = console.log) {
  log('\nGladframe setup check (local checks; no paid API calls)\n');
  for (const check of checks) log(`${check.ok ? 'OK' : check.required ? 'MISSING' : 'OPTIONAL'}  ${check.name}: ${check.detail}`);
  const missing = checks.filter(check => check.required && !check.ok);
  log(missing.length ? `\n${missing.length} required item(s) need attention before the full AI video workflow.` : '\nLocal prerequisites are ready. Provider billing, credits and model access are checked when you use them.');
  log('You can explore the editor without API keys: npm run editor → http://localhost:3351');
  log('Step-by-step help: docs/GETTING_STARTED.md\n');
  return missing.length === 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = printChecks(await collectChecks()) ? 0 : 1; }
  catch { console.error('Could not inspect local configuration. Check .env permissions and docs/GETTING_STARTED.md.'); process.exitCode = 1; }
}
