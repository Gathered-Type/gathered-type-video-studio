// Install project-local Python dependencies; never replace keys or preferences.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { REPO, supportedNode, collectChecks, printChecks } from './doctor.mjs';

export function ensureEnv(repo = REPO) {
  try {
    fs.copyFileSync(path.join(repo, '.env.example'), path.join(repo, '.env'), fs.constants.COPYFILE_EXCL);
    fs.chmodSync(path.join(repo, '.env'), 0o600);
    return true;
  } catch (error) { if (error.code === 'EEXIST') return false; throw error; }
}

const run = (bin, args) => new Promise((resolve, reject) => {
  const child = spawn(bin, args, { cwd: REPO, stdio: 'inherit' });
  child.on('error', () => reject(new Error(`Could not run ${path.basename(bin)}. See docs/GETTING_STARTED.md.`)));
  child.on('close', code => code === 0 ? resolve() : reject(new Error(`${path.basename(bin)} failed. Fix the error above and rerun npm run setup.`)));
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (!supportedNode(process.versions.node)) throw new Error('Install Node.js 22.12 or newer, then rerun npm run setup.');
    if (process.platform === 'win32') throw new Error('Native Windows is not supported. See the platform notes in docs/GETTING_STARTED.md.');
    console.log(ensureEnv() ? 'Created .env. Add keys later in Settings > API keys.' : 'Kept your existing .env unchanged.');
    const python = path.join(REPO, '.venv', 'bin', 'python');
    if (!fs.existsSync(python)) await run('python3', ['-m', 'venv', '.venv']);
    await run(python, ['-m', 'pip', 'install', '-r', 'requirements.txt']);
    console.log('\nProject setup finished. The check below lists any tools or keys still missing.');
    printChecks(await collectChecks());
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
