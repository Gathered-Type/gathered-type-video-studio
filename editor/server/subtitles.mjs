// Local subtitle projects. Each successful render has its own immutable set of files.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { key, STATE } from './settings.mjs';
import { REPO } from './videos.mjs';
import { canonicalFillerLanguage, captionModes, isSubtitleLanguage, styles } from '../app/js/subtitle-options.js';
import { normalizeFillerPhrase } from '../app/js/subtitle-fillers.js';

const ROOT = path.join(STATE, 'subtitles');
const FILLER_LIBRARY = path.join(ROOT, 'fillers.json');
const FILLER_BODY_LIMIT = 4096;
const FILLER_PHRASE_LIMIT = 120;
const FILLER_LIST_LIMIT = 200;
const UPLOAD_LIMIT = 2 * 1024 ** 3;
const WORDS_LIMIT = 5 * 1024 ** 2;
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const WORK_DIRECTORY = /^\.(?:upload|delete)-(\d+)-(.+)$/;
const MEDIA = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime',
  '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
};
const ARTIFACTS = {
  'output.mp4': 'video/mp4', 'output.srt': 'application/x-subrip',
  'output.words.json': 'application/json; charset=utf-8',
};
const STYLES = new Set(styles.map(([name]) => name));
const CAPTION_MODES = new Set(captionModes.map(([name]) => name));
const children = new Map();
let stopping = false;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function respond(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function write(file, value) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function projectFile(dir) {
  return path.join(dir, 'project.json');
}

function resultDirectory(dir, id) {
  return path.join(dir, 'results', id);
}

function listProjects() {
  if (!fs.existsSync(ROOT)) return [];
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(item => item.isDirectory() && ID.test(item.name))
    .map(item => read(projectFile(path.join(ROOT, item.name))))
    .filter(Boolean)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function resultLinks(project, result) {
  if (!result) return null;
  const base = `/api/subtitles/${project.id}/results/${result.id}/`;
  return {
    ...result, videoUrl: base + 'output.mp4', srtUrl: base + 'output.srt',
    wordsUrl: base + 'output.words.json',
  };
}

function publicProject(project) {
  const { extension, pending, ownerPid, ...publicFields } = project;
  return {
    captionMode: 'standard', ...publicFields, sourceUrl: `/api/subtitles/${project.id}/source`,
    scribeAvailable: Boolean(key('ELEVENLABS_API_KEY')),
    result: resultLinks(project, project.result),
    phase: children.get(project.id)?.phase ?? null,
  };
}

async function upload(req, name) {
  name = (name || '').replaceAll('\\', '/').split('/').pop().trim();
  const extension = path.extname(name).toLowerCase();
  if (/\p{Cc}/u.test(name) || name.length > 255 || !Object.hasOwn(MEDIA, extension)) {
    req.resume();
    fail(400, 'Choose a supported video file, such as MP4, MOV, WebM, or MKV.');
  }
  if (+req.headers['content-length'] > UPLOAD_LIMIT) {
    req.resume();
    fail(413, 'The video exceeds the 2 GiB upload limit.');
  }
  const id = randomUUID();
  const draft = path.join(ROOT, `.upload-${process.pid}-${id}`);
  await fsp.mkdir(draft, { recursive: true, mode: 0o700 });
  try {
    const file = await fsp.open(path.join(draft, 'source' + extension), 'wx', 0o600);
    let size = 0;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > UPLOAD_LIMIT) fail(413, 'The video exceeds the 2 GiB upload limit.');
        await file.writeFile(chunk);
      }
    } finally {
      await file.close();
    }
    if (!req.complete || !size) fail(400, 'The video upload was empty or interrupted.');
    const now = new Date().toISOString();
    const project = { id, name, extension, createdAt: now, updatedAt: now, status: 'ready',
      language: 'auto', style: 'bottom', error: null, result: null };
    write(projectFile(draft), project);
    await fsp.rename(draft, path.join(ROOT, id));
    return project;
  } catch (error) {
    req.resume();
    await fsp.rm(draft, { recursive: true, force: true });
    throw error;
  }
}

async function readOptions(req, limit = WORDS_LIMIT, tooLarge = 'The timing data exceeds the 5 MiB limit.') {
  const chunks = [];
  let size = 0;
  if (+req.headers['content-length'] > limit) {
    req.resume();
    fail(413, tooLarge);
  }
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > limit) fail(413, tooLarge);
      chunks.push(chunk);
    }
  } catch (error) {
    req.resume();
    throw error;
  }
  let options;
  try { options = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { fail(400, 'Send valid JSON.'); }
  if (!options || typeof options !== 'object' || Array.isArray(options)) fail(400, 'Send a JSON object.');
  return options;
}

function updateFillers(language, action, input) {
  if (action !== 'add' && action !== 'remove') fail(400, 'Choose whether to add or remove a filler phrase.');
  const phrase = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
  if (!phrase || /[\p{Cc}\p{Cs}]/u.test(input) || [...phrase].length > FILLER_PHRASE_LIMIT) {
    fail(400, `Enter a filler phrase of up to ${FILLER_PHRASE_LIMIT} characters.`);
  }
  const normalized = normalizeFillerPhrase(phrase, language);
  if (!normalized) fail(400, 'The filler phrase must contain text.');

  // Keep the read, edit and atomic replacement together so overlapping requests use the latest list.
  const library = read(FILLER_LIBRARY) ?? {};
  const phrases = library[language] ?? [];
  const index = phrases.findIndex(existing => normalizeFillerPhrase(existing, language) === normalized);
  if (action === 'add') {
    if (index !== -1) return phrases;
    if (phrases.length >= FILLER_LIST_LIMIT) fail(400, `A language can have up to ${FILLER_LIST_LIMIT} filler phrases.`);
    phrases.push(phrase);
  } else {
    if (index === -1) return phrases;
    phrases.splice(index, 1);
  }
  if (phrases.length) library[language] = phrases;
  else delete library[language];
  fs.mkdirSync(ROOT, { recursive: true, mode: 0o700 });
  write(FILLER_LIBRARY, library);
  return phrases;
}

function start(dir, project, options) {
  const { language, style, words, expectedResult, captionMode = 'standard' } = options;
  if (stopping || children.has(project.id) || project.status === 'running') {
    fail(409, 'A subtitle render is already running for this video.');
  }
  if (children.size >= 2) fail(409, 'Two subtitle renders are already running. Try again when one finishes.');
  if (!STYLES.has(style)) fail(400, 'Choose a subtitle style.');
  if (!CAPTION_MODES.has(captionMode)) fail(400, 'Choose a valid caption mode.');
  if (!isSubtitleLanguage(language, captionMode)) fail(400, 'Choose a speech language supported by this caption mode.');
  if (expectedResult !== undefined && expectedResult !== (project.result?.id ?? null)) {
    fail(409, 'A newer render is available. Reload its timings before saving.');
  }
  if (words !== undefined && !validTimings(words, captionMode)) fail(400, 'Send valid subtitle timing data.');
  const scribeKey = captionMode === 'clean' && words === undefined ? key('ELEVENLABS_API_KEY') : '';
  if (captionMode === 'clean' && words === undefined && !scribeKey) {
    fail(400, 'Add your ElevenLabs API key in Settings to generate clean captions.');
  }

  const id = randomUUID();
  const dest = resultDirectory(dir, id);
  const staging = path.join(dir, '.render-' + id);
  fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
  fs.mkdirSync(staging, { mode: 0o700 });
  const fillerSnapshot = path.join(staging, 'fillers.json');
  const args = [
    path.join(REPO, 'tools', 'subtitles.py'), path.join(dir, 'source' + project.extension),
    '--output-dir', staging, '--language', language, '--style', style, '--caption-mode', captionMode, '--setup-if-needed',
    '--filler-library', fillerSnapshot,
  ];
  const timings = path.join(dir, '.words-' + id + '.json');
  const running = { ...project, language, style, captionMode, status: 'running', error: null, pending: id,
    ownerPid: process.pid, updatedAt: new Date().toISOString() };
  try {
    write(fillerSnapshot, read(FILLER_LIBRARY) ?? {});
    if (words !== undefined) {
      write(timings, words);
      args.push('--words', timings);
    }
    write(projectFile(dir), running);
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    fs.rmSync(timings, { force: true });
    throw error;
  }
  const python = path.join(REPO, '.venv', 'bin', 'python');
  const child = spawn(fs.existsSync(python) ? python : 'python3', args, {
    cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], detached: true,
    env: { ...process.env, ...(scribeKey && { ELEVENLABS_API_KEY: scribeKey }), PYTHONUNBUFFERED: '1', FORCE_COLOR: '0' },
  });
  const job = { child, phase: null };
  children.set(project.id, job);
  let diagnostics = '';
  const keepTail = chunk => { diagnostics = (diagnostics + chunk).slice(-4096); };
  child.stderr.setEncoding('utf8').on('data', keepTail);
  createInterface({ input: child.stdout }).on('line', line => {
    const match = /^GLADFRAME_SUBTITLE_PHASE (setup|detect|transcribe|render)$/.exec(line);
    if (match) job.phase = match[1];
  });
  let spawnError;
  child.on('error', () => { spawnError = 'The editor could not start the subtitle tools. Check that Python 3 is installed.'; });
  child.on('close', (code, signal) => {
    children.delete(project.id);
    const { pending, ownerPid, ...finished } = running;
    finished.updatedAt = new Date().toISOString();
    try {
      if (code !== 0 || stopping) {
        const summary = diagnostics.split(/\r?\n/).findLast(line => line.startsWith('Subtitles: '));
        const message = spawnError || summary?.slice('Subtitles: '.length) || `Subtitle processing exited (${signal || code}).`;
        throw new Error(stopping ? 'The editor closed before the render finished. Try rendering again.' : message);
      }
      for (const artifact of Object.keys(ARTIFACTS)) {
        const stat = fs.statSync(path.join(staging, artifact), { throwIfNoEntry: false });
        if (!stat?.isFile() || (!stat.size && artifact !== 'output.srt')) throw new Error(`Rendering did not produce ${artifact}.`);
      }
      if (!validTimings(read(path.join(staging, 'output.words.json')), captionMode)) throw new Error('Rendering produced invalid subtitle timing data.');
      fs.rmSync(fillerSnapshot);
      const result = { id, language, style, captionMode, createdAt: finished.updatedAt };
      write(path.join(staging, 'result.json'), result);
      fs.renameSync(staging, dest);
      finished.status = 'done';
      finished.result = result;
    } catch (error) {
      finished.status = 'error';
      finished.error = error.message.slice(0, 1000);
    }
    try {
      write(projectFile(dir), finished);
      fs.rmSync(timings, { force: true });
      fs.rmSync(staging, { recursive: true, force: true });
    } catch (error) {
      console.error('Subtitle render state could not be saved:', error.message);
    }
  });
  return running;
}

function validTimings(data, captionMode) {
  return data?.version === 1 && typeof data.language === 'string' && Array.isArray(data.words)
    && (data.words.length > 0 || captionMode !== 'standard') && data.words.every((word, index) =>
      typeof word?.text === 'string' && word.text.trim().length > 0
      && (!Object.hasOwn(word, 'fillerOverride') || word.fillerOverride === 'hide' || word.fillerOverride === 'keep')
      && Number.isFinite(word.startMs) && word.startMs >= 0
      && Number.isFinite(word.endMs) && word.endMs >= word.startMs
      && (index === 0 || word.startMs >= data.words[index - 1].startMs));
}

function sendFile(req, res, url, file, type, name) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) fail(404, 'Subtitle file not found.');
  const headers = { 'content-type': type, 'cache-control': 'no-store', 'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox',
    'cross-origin-resource-policy': 'same-origin' };
  if (url.searchParams.get('download') === '1') {
    headers['content-disposition'] = "attachment; filename*=UTF-8''" + encodeURIComponent(name).replaceAll("'", '%27');
  }
  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(Number(match[2]), end);
    } else if (match?.[2]) {
      start = Math.max(0, stat.size - Number(match[2]));
    } else {
      start = stat.size;
    }
    if (start >= stat.size || start > end) {
      res.writeHead(416, { ...headers, 'content-range': `bytes */${stat.size}` });
      return res.end();
    }
    status = 206;
    headers['content-range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  res.writeHead(status, { ...headers, 'content-length': end - start + 1 });
  if (req.method === 'HEAD' || !stat.size) return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

export async function handle(req, res, url, route) {
  const [id, action, version, artifact] = route;
  if (!route.length && req.method === 'GET') return respond(res, 200, listProjects().map(publicProject));
  if (route.length === 2 && id === 'fillers' && ['GET', 'PUT'].includes(req.method)) {
    const language = canonicalFillerLanguage(action);
    if (!language) fail(400, 'Choose a known speech language for the filler list.');
    if (req.method === 'GET') return respond(res, 200, { phrases: read(FILLER_LIBRARY)?.[language] ?? [] });
    const options = await readOptions(req, FILLER_BODY_LIMIT, 'The filler request exceeds the 4 KiB limit.');
    return respond(res, 200, { phrases: updateFillers(language, options.action, options.phrase) });
  }
  if (route.length === 1 && id === 'upload' && req.method === 'POST') {
    return respond(res, 201, publicProject(await upload(req, url.searchParams.get('name'))));
  }
  if (!ID.test(id || '')) fail(404, 'Subtitle project not found.');
  const dir = path.join(ROOT, id);
  if (route.length === 2 && action === 'render' && req.method === 'POST') {
    const options = await readOptions(req);
    const project = read(projectFile(dir));
    if (!project) fail(404, 'Subtitle project not found.');
    return respond(res, 202, publicProject(start(dir, project, options)));
  }
  const project = read(projectFile(dir));
  if (!project) fail(404, 'Subtitle project not found.');
  if (route.length === 1 && req.method === 'GET') return respond(res, 200, publicProject(project));
  if (route.length === 1 && req.method === 'DELETE') {
    if (project.status === 'running' || children.has(id)) fail(409, 'Wait for the subtitle render to finish before deleting this video.');
    const deleted = path.join(ROOT, `.delete-${process.pid}-${id}`);
    fs.renameSync(dir, deleted);
    await fsp.rm(deleted, { recursive: true, force: true });
    return respond(res, 200, { ok: true });
  }
  if (!['GET', 'HEAD'].includes(req.method)) fail(404, 'Subtitle endpoint not found.');
  if (route.length === 2 && action === 'source') {
    return sendFile(req, res, url, path.join(dir, 'source' + project.extension), MEDIA[project.extension], project.name);
  }
  if (route.length === 2 && action === 'results' && req.method === 'GET') {
    const results = path.join(dir, 'results');
    const history = fs.existsSync(results)
      ? fs.readdirSync(results).filter(id => ID.test(id)).map(id => read(path.join(results, id, 'result.json'))).filter(Boolean)
      : [];
    return respond(res, 200, history.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(result => resultLinks(project, result)));
  }
  if (route.length === 4 && action === 'results' && ID.test(version) && Object.hasOwn(ARTIFACTS, artifact)) {
    const resultDir = resultDirectory(dir, version);
    if (!read(path.join(resultDir, 'result.json'))) fail(404, 'Subtitle render not found.');
    const name = path.basename(project.name, path.extname(project.name)) + '-subtitles' + artifact.slice('output'.length);
    return sendFile(req, res, url, path.join(resultDir, artifact), ARTIFACTS[artifact], name);
  }
  fail(404, 'Subtitle endpoint not found.');
}

function hasLiveOwner(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}

export function recoverInterrupted() {
  if (!fs.existsSync(ROOT)) return;
  for (const name of fs.readdirSync(ROOT)) {
    const match = WORK_DIRECTORY.exec(name);
    if (match && ID.test(match[2]) && !hasLiveOwner(Number(match[1]))) {
      fs.rmSync(path.join(ROOT, name), { recursive: true, force: true });
    }
  }
  for (const project of listProjects()) {
    if (project.status !== 'running' || !ID.test(project.pending) || hasLiveOwner(project.ownerPid)) continue;
    const { pending, ownerPid, ...finished } = project;
    const dir = path.join(ROOT, project.id);
    const result = read(path.join(resultDirectory(dir, pending), 'result.json'));
    finished.updatedAt = new Date().toISOString();
    finished.status = result ? 'done' : 'error';
    finished.result = result || project.result;
    finished.error = result ? null : 'The editor closed before the render finished. Try rendering again.';
    write(projectFile(dir), finished);
    fs.rmSync(path.join(dir, '.render-' + pending), { recursive: true, force: true });
    fs.rmSync(path.join(dir, '.words-' + pending + '.json'), { force: true });
  }
}

export function stopAll() {
  stopping = true;
  for (const { child } of children.values()) {
    if (!child.pid) continue;
    try { process.kill(-child.pid, 'SIGKILL'); }
    catch (error) { if (error.code !== 'ESRCH') console.error(error.message); }
  }
}
