// Pipeline jobs: every button in the editor that runs a tool becomes a job - a list of steps (commands or
// functions) with a live log on the event stream. Browser-heavy jobs (render, checks) run one at a time on the
// "cpu" lane; API calls (music, effects, the article fetch) run in parallel on the "net" lane.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emit } from './bus.mjs';
import { REPO, videoDir, hasProject, readData, writeData, readProject, writeProject, caption } from './videos.mjs';
import { read as readSettings, capabilities } from './settings.mjs';

const PY = 'python3', VENV_PY = path.join(REPO, '.venv/bin/python');
const jobs = new Map();
const BOOT = Date.now().toString(36);   // job ids differ across restarts, so the page never mistakes an old job for a new one
let seq = 0;
const lanes = { cpu: [], net: null };
let cpuBusy = false;

const tool = (...a) => path.join(REPO, 'tools', ...a);
function lastJson(out) {   // the tool's JSON: all of stdout, or the last line / last block that parses
  const text = out.trim();
  try { return JSON.parse(text); } catch {}
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!/^[[{]/.test(lines[i])) continue;
    try { return JSON.parse(lines.slice(i).join('\n')); } catch {}
  }
  return null;
}
const cmd = (label, bin, args, opts = {}) => ({ label, bin, args, ...opts });
const fn = (label, run) => ({ label, run });

function mixStep(slug) {
  const dir = videoDir(slug);
  if (hasProject(slug)) return cmd('Mix the audio', PY, [tool('project.py'), 'mix', dir]);
  if (fs.existsSync(path.join(dir, 'mix.py'))) return cmd('Mix the audio (mix.py)', PY, ['mix.py'], { cwd: dir });
  return null;
}

// Cut the take in project.json and move the page's beat grid - on the server, so it finishes even if the browser is
// closed. The grid comes from the whole take (many onsets), shifted to where the cut starts: measuring the short cut
// on its own fits a slightly different period that drifts 0.1-0.16 s off by the end (resurrection-of-jesus build,
// 2026-09-28). The cut is still measured, to warn if its onsets don't sit on that grid (a splice off the beat).
// Scene starts and marks are in beats, so the picture follows the music.
const takeFile = (slug, tag) => ['mp3', 'flac', 'wav'].map(e => `audio/music_${tag}.${e}`).find(f => fs.existsSync(path.join(videoDir(slug), f)));
function measureTake(slug, tag) {
  const f = takeFile(slug, tag);
  if (!f) throw new Error(`music: no take “${tag}” in audio/`);
  return cmd('Measure the whole take', VENV_PY, [tool('analyze_music.py'), path.join(videoDir(slug), f), '--json'], { json: true, keep: 'take' });
}
function cutSteps(slug) {
  const dir = videoDir(slug);
  return [
    cmd('Cut the music', PY, [tool('project.py'), 'edit', dir]),
    cmd('Check the cut', VENV_PY, [tool('analyze_music.py'), path.join(dir, 'audio/music_edit.wav'), '--json'], { json: true, keep: 'cut' }),
    fn('Move the beat grid', async job => {
      const src = job.kept.take?.grid, cut = job.kept.cut, d = readData(slug), mm = readProject(slug)?.music || {};
      if (!src) { log(job, 'no steady beat in the take - the timeline keeps its grid'); job.result = { grid: null }; return; }
      const start = mm.segments?.length ? mm.segments[0][0] : (+mm.offset || 0);
      let phase = src.phase - start;
      if (phase < 0) phase += Math.ceil(-phase / src.period) * src.period;          // the first beat inside the cut
      const g = { phase: +phase.toFixed(4), period: src.period, bpm: src.bpm };
      const on = cut?.onsets || [];
      const dev = on.map(t => { const k = Math.round((t - g.phase) / g.period); return Math.abs(t - g.phase - k * g.period); }).filter(x => x < g.period / 2);
      const hit = dev.filter(x => x < 0.05).length;
      log(job, `grid from the take: beat 0 at ${g.phase} s, ${g.bpm} bpm; ${hit}/${dev.length} onsets of the cut within 50 ms`);
      if (dev.length > 8 && hit / dev.length < 0.6) log(job, 'WARNING: the cut\'s onsets mostly miss this grid - a splice may not be on a beat');
      if (!d) { job.result = { grid: g }; return; }
      const old = d.beat;
      d.beat = { phase: g.phase, period: g.period };
      writeData(slug, d, { echo: true });
      job.result = { grid: g, old, onGrid: dev.length ? +(hit / dev.length).toFixed(2) : null };
    }),
  ];
}

// The recipes. Each returns { title, lane, steps } for a video and the request's args.
const RECIPES = {
  fetch: (slug, { url }) => ({ title: 'Fetch the article', lane: 'net', steps: [cmd('Fetch ' + url, tool('fetch_article.sh'), [url, videoDir(slug)])] }),
  music: (slug, { n = readSettings().musicTakes, tags = [] }) => {
    if (!capabilities().music) throw new Error('music: add a Gemini API key in Settings first');
    return { title: `Generate ${tags.length || n} music take${(tags.length || n) > 1 ? 's' : ''}`, lane: 'net',
      steps: [cmd('Lyria', PY, [tool('project.py'), 'music', videoDir(slug), ...tags, ...(tags.length ? [] : ['--n', String(n)])])] };
  },
  analyze: (slug, { file }) => ({ title: 'Measure ' + path.basename(file), lane: 'net', quiet: true,
    steps: [cmd('analyze_music', VENV_PY, [tool('analyze_music.py'), path.join(videoDir(slug), file), '--json'], { json: true })] }),
  edit: slug => ({ title: 'Cut the music', lane: 'net',
    steps: [cmd('Music edit', PY, [tool('project.py'), 'edit', videoDir(slug)]),
      cmd('Measure the edit', VENV_PY, [tool('analyze_music.py'), path.join(videoDir(slug), 'audio/music_edit.wav'), '--json'], { json: true })] }),
  use: (slug, { tag }) => ({ title: `Use music take ${tag}`, lane: 'net', steps: [
    measureTake(slug, tag),
    fn('Put it in project.json', async job => {
      const a = job.kept.take, proj = readProject(slug);
      let lead = 0;
      try { lead = JSON.parse(fs.readFileSync(path.join(videoDir(slug), `audio/music_${tag}.lyria.json`), 'utf8')).lead || 0; } catch {}
      const offset = a?.grid ? Math.max(0, a.grid.suggested_offset) : lead;      // beat 0 at 0.05 s in the cut
      proj.music = { ...proj.music, take: tag, offset, segments: null };
      writeProject(slug, proj, { echo: true });
      log(job, `take ${tag}, starting at ${offset.toFixed(3)} s`);
    }),
    ...cutSteps(slug),
  ] }),
  cut: slug => {
    const tag = readProject(slug)?.music?.take;
    if (!tag) throw new Error('cut: pick a take first');
    return { title: 'Cut the music', lane: 'net', steps: [measureTake(slug, tag), ...cutSteps(slug)] };
  },
  sfx: (slug, { names = [] }) => {
    if (!capabilities().sfx) throw new Error('sound effects: add a fal.ai or ElevenLabs API key in Settings first');
    return { title: names.length === 1 ? `Generate “${names[0]}”` : `Generate ${names.length || 'all'} sound effects`, lane: 'net',
      steps: [cmd('Generate sound effects', PY, [tool('project.py'), 'sfx', videoDir(slug), ...names])] };
  },
  choose: (slug, { name, take }) => ({ title: `Use take ${take} of “${name}”`, lane: 'net', quiet: true,
    steps: [cmd('choose', PY, [tool('project.py'), 'choose', videoDir(slug), name, String(take)])] }),
  mix: slug => ({ title: 'Mix the audio', lane: 'cpu', steps: [mixStep(slug)].filter(Boolean) }),
  timeline: slug => ({ title: 'Read the timeline', lane: 'cpu', quiet: true, steps: [cmd('timeline', 'node', [tool('timeline.mjs'), videoDir(slug), '--json'])] }),
  check: slug => ({ title: 'Readability check', lane: 'cpu', steps: [cmd('readcheck', 'node', [tool('readcheck.mjs'), videoDir(slug), '--json'], { json: true, okCodes: [0, 2] })] }),
  verify: slug => ({ title: 'Determinism check', lane: 'cpu', steps: [cmd('verify', 'node', [tool('verify.mjs'), videoDir(slug)], { okCodes: [0, 2], verdict: true })] }),
  zwsp: slug => ({ title: 'Wording check', lane: 'net', quiet: true, steps: [cmd('zwsp', PY, [tool('zwsp.py'), videoDir(slug), '--json'], { json: true })] }),
  critique: slug => ({ title: 'Review sheets', lane: 'cpu', steps: [cmd('critique', 'node', [tool('critique.mjs'), videoDir(slug)])] }),
  snapshot: slug => ({ title: 'Snapshot test', lane: 'cpu', steps: [cmd('snapshot', 'node', [tool('snapshot.mjs'), videoDir(slug)], { okCodes: [0, 2], verdict: true })] }),
  approve: slug => ({ title: 'Approve snapshots', lane: 'cpu', steps: [cmd('snapshot --update', 'node', [tool('snapshot.mjs'), videoDir(slug), '--update'], { verdict: true })] }),
  preview: (slug, { times = [0] }) => ({ title: 'Preview frames', lane: 'cpu', quiet: true,
    steps: [cmd('render preview', 'node', [tool('render.mjs'), videoDir(slug), 'preview', ...times.map(t => (+t).toFixed(2))])] }),
  draft: slug => ({ title: 'Draft render', lane: 'cpu',
    steps: [mixStep(slug), cmd('Render (half size)', 'node', [tool('render.mjs'), videoDir(slug), 'draft'], { progress: true })].filter(Boolean) }),
  final: slug => {
    const dir = videoDir(slug), prefix = readSettings().outputPrefix, out = path.join(dir, 'build', `${prefix}-${slug}.mp4`);
    return { title: 'Final render', lane: 'cpu', steps: [
      cmd('Readability gate', 'node', [tool('readcheck.mjs'), dir, '--json'], { json: true, okCodes: [0, 2], gate: r => r?.pass ? null : `readcheck: ${r?.failed ?? '?'} block(s) fail - fix them before a full render` }),
      cmd('Determinism gate', 'node', [tool('verify.mjs'), dir], { verdict: true }),
      mixStep(slug),
      cmd('Render every frame', 'node', [tool('render.mjs'), dir, 'video'], { progress: true }),
      cmd('Encode (H.264, BT.709)', tool('encode.sh'), [dir, out]),
      fn('Check the MP4', async job => {
        const d = readData(slug)?.duration || 29.9, T = [0.5, d * 0.25, d * 0.5, d * 0.75, d - 0.1].map(t => t.toFixed(2));
        await runCmd(job, cmd('check.sh', tool('check.sh'), [out, path.join(dir, 'check'), ...T]));
      }),
      fn('Deliver to ~/Movies', async job => {
        const dest = path.join(os.homedir(), 'Movies', `${prefix}-${slug}`), file = path.join(dest, `${prefix}-${slug}.mp4`);
        fs.mkdirSync(dest, { recursive: true });
        if (fs.existsSync(file)) {
          const st = fs.statSync(file).mtime, stamp = st.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
          fs.renameSync(file, path.join(dest, `${prefix}-${slug}-${stamp}.mp4`));
          log(job, `kept the previous render as ${prefix}-${slug}-${stamp}.mp4`);
        }
        fs.copyFileSync(out, file);
        fs.writeFileSync(path.join(dest, 'caption.txt'), caption(slug) + '\n');      // ready to paste into the post
        log(job, `delivered ${file} (+ caption.txt)`);
        job.result = { file, caption: path.join(dest, 'caption.txt'), sheet: `/videos/${slug}/check/sheet.png` };
      }),
    ].filter(Boolean) };
  },
};
export const KINDS = Object.keys(RECIPES);

function log(job, text) {
  for (const line of String(text).split(/\r?\n|\r/)) {
    if (!line.trim()) continue;
    job.log.push(line);
    job.pending.push(line);
    const m = /frame (\d+)\/(\d+)/.exec(line);
    if (m) job.progress = +m[1] / +m[2];
  }
  if (job.log.length > 3000) job.log.splice(0, job.log.length - 3000);
  if (!job.flush) job.flush = setTimeout(() => {
    job.flush = null;
    emit('job:log', { id: job.id, slug: job.slug, lines: job.pending.splice(0), progress: job.progress });
  }, 120);
}

function runCmd(job, step) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PYTHONUNBUFFERED: '1', FORCE_COLOR: '0' };
    const p = spawn(step.bin, step.args, { cwd: step.cwd || REPO, env });
    job.proc = p;
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; if (!step.json) log(job, d); });
    p.stderr.on('data', d => { err += d; log(job, d); });
    p.on('error', e => reject(new Error(`${step.bin}: ${e.message}`)));
    p.on('close', code => {
      job.proc = null;
      if (job.status === 'cancelled') return reject(new Error('cancelled'));
      const r = step.json ? lastJson(out) : null;
      if (step.json && r) { job.result = r; if (step.keep) job.kept[step.keep] = r; }
      if (step.verdict) job.result = { ...(job.result || {}), verdict: out.trim().split('\n').at(-1), ok: code === 0 };
      if (!(step.okCodes || [0]).includes(code)) return reject(new Error(`${step.label} failed (exit ${code})${err ? ': ' + err.trim().split('\n').at(-1) : ''}`));
      const why = step.gate?.(r);
      if (why) return reject(new Error(why));
      resolve(r);
    });
  });
}

async function run(job) {
  job.status = 'running'; job.started = Date.now();
  emit('job:start', summary(job));
  try {
    for (const [i, step] of job.steps.entries()) {
      job.step = i;
      emit('job:step', { id: job.id, slug: job.slug, step: i, label: step.label });
      log(job, `▸ ${step.label}`);
      if (step.run) await step.run(job); else await runCmd(job, step);
    }
    job.status = 'done';
  } catch (e) {
    if (job.status !== 'cancelled') { job.status = 'failed'; job.error = e.message; log(job, e.message); }
  }
  job.ended = Date.now();
  clearTimeout(job.flush); job.flush = null;
  if (job.pending.length) emit('job:log', { id: job.id, slug: job.slug, lines: job.pending.splice(0), progress: job.progress });
  emit('job:end', summary(job));
}

function pump() {
  if (cpuBusy || !lanes.cpu.length) return;
  const job = lanes.cpu.shift();
  cpuBusy = true;
  run(job).finally(() => { cpuBusy = false; pump(); });
}

// Job arguments come from the page and from the assistant's tools: check them before they reach a command line.
const NAME = /^[a-z0-9][a-z0-9_-]{0,40}$/i, TAG = /^[a-z0-9]{1,3}$/;
function checkArgs(kind, a) {
  const bad = why => { throw new Error(`${kind}: ${why}`); };
  if (kind === 'music') {
    if (a.n != null && !(Number.isInteger(+a.n) && +a.n >= 1 && +a.n <= 4)) bad('generate 1-4 takes at a time');
    if (a.tags != null && !(Array.isArray(a.tags) && a.tags.length <= 4 && a.tags.every(t => TAG.test(t)))) bad('take names are 1-3 letters or digits');
  }
  if (kind === 'use' && !TAG.test(a.tag || '')) bad('which take? (1-3 letters or digits)');
  if (kind === 'analyze' && !/^audio\/[\w.-]+\.(mp3|flac|wav)$/.test(a.file || '')) bad('file must be audio/<name>.mp3|flac|wav in the video');
  if (kind === 'sfx' && a.names != null && !(Array.isArray(a.names) && a.names.length <= 30 && a.names.every(n => NAME.test(n)))) bad('bad effect names');
  if (kind === 'choose' && !(NAME.test(a.name || '') && Number.isInteger(+a.take) && +a.take >= 0 && +a.take < 20)) bad('name and take number needed');
  if (kind === 'preview' && !(Array.isArray(a.times) && a.times.length >= 1 && a.times.length <= 12 && a.times.every(t => Number.isFinite(+t) && +t >= 0 && +t < 120))) bad('1-12 times in seconds');
  if (kind === 'fetch') {
    try {
      const u = new URL(a.url || '');
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) bad('use a public http(s) article address without credentials');
    } catch { bad('use a valid http(s) article address'); }
  }
}

export function start(slug, kind, args = {}) {
  const recipe = RECIPES[kind];
  if (!recipe) throw new Error(`unknown job ${kind}`);
  checkArgs(kind, args || {});
  const r = recipe(slug, args);
  if (!r.steps.length) throw new Error(`nothing to run for ${kind}`);
  const job = { id: `${BOOT}-${++seq}`, slug, kind, args, title: r.title, lane: r.lane, quiet: !!r.quiet, steps: r.steps, status: 'queued',
    created: Date.now(), log: [], pending: [], progress: null, result: null, error: null, kept: {} };
  jobs.set(job.id, job);
  if (jobs.size > 200) jobs.delete(jobs.keys().next().value);
  emit('job:queued', summary(job));
  if (r.lane === 'cpu') { lanes.cpu.push(job); pump(); } else run(job);
  return summary(job);
}

export function stopAll() { for (const j of jobs.values()) if (j.proc) { j.status = 'cancelled'; j.proc.kill('SIGTERM'); } }
export function cancel(id) {
  const job = jobs.get(id);
  if (!job) return false;
  if (job.status === 'queued') { lanes.cpu = lanes.cpu.filter(j => j !== job); job.status = 'cancelled'; emit('job:end', summary(job)); return true; }
  if (job.status !== 'running') return false;
  job.status = 'cancelled';
  job.proc?.kill('SIGTERM');
  setTimeout(() => job.proc?.kill('SIGKILL'), 3000);
  return true;
}

export const summary = j => ({ id: j.id, slug: j.slug, kind: j.kind, title: j.title, lane: j.lane, quiet: j.quiet, status: j.status,
  step: j.step ?? 0, steps: j.steps.map(s => s.label), created: j.created, started: j.started, ended: j.ended, progress: j.progress,
  result: j.result, error: j.error });
export const list = slug => [...jobs.values()].filter(j => !slug || j.slug === slug).map(summary).reverse();
export const get = id => { const j = jobs.get(id); return j && { ...summary(j), log: j.log }; };
export function waitFor(id) {
  const j = jobs.get(id);
  return new Promise(resolve => {
    const done = () => ['done', 'failed', 'cancelled'].includes(j.status);
    if (done()) return resolve(summary(j));
    const t = setInterval(() => { if (done()) { clearInterval(t); resolve(summary(j)); } }, 200);
  });
}
