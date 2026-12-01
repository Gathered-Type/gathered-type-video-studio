// Gladframe editor: a local web app for making and editing the motion-graphics videos in videos/.
//
//   node editor/server.mjs [port]        -> http://localhost:3351  (PORT env works too)
//
// Serves the app (editor/app), the videos and shared libraries they load, and the API the app uses:
// video data and project.json, pipeline jobs (tools/*) with live logs, the assistant (headless Claude Code or
// OpenRouter) and settings/API keys. Listens on 127.0.0.1 only; .env and other dotfiles are never served.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import os from 'node:os';
import { sse, emit } from './server/bus.mjs';
import * as V from './server/videos.mjs';
import * as jobs from './server/jobs.mjs';
import * as ai from './server/assistant.mjs';
import * as settings from './server/settings.mjs';
import * as trash from './server/trash.mjs';
import * as brand from '../tools/brand.mjs';
import * as fonts from './server/fonts.mjs';
import * as fontPairs from './server/fontpairs.mjs';
import * as subtitles from './server/subtitles.mjs';

const PORT = +(process.argv[2] || process.env.PORT || 3351);
const REPO = V.REPO, APP = path.join(REPO, 'editor', 'app');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.flac': 'audio/flac', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.txt': 'text/plain; charset=utf-8' };

// URL prefix -> directory. Everything else is 404.
const ROOTS = [
  ['/app/', APP], ['/videos/', V.VIDEOS], ['/lib/', path.join(REPO, 'lib')], ['/node_modules/gsap/', path.join(REPO, 'node_modules', 'gsap')],
  ['/library/sfx/', path.join(REPO, 'library', 'sfx')], ['/library-local/', V.libraryRoots.local],
];

function serveFile(req, res, file) {
  const st = fs.statSync(file), type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  const head = { 'content-type': type, 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
  if (type === 'image/svg+xml') head['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";   // an SVG opened on its own can't run anything
  if (range) {
    const a = range[1] ? +range[1] : st.size - +range[2], b = range[1] && range[2] ? +range[2] : st.size - 1;
    if (a >= st.size || a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
    return fs.createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': st.size });
  fs.createReadStream(file).pipe(res);
}

function staticFile(req, res, pathname) {
  if (pathname === '/' || pathname === '/index.html') return serveFile(req, res, path.join(APP, 'index.html'));
  for (const [prefix, dir] of ROOTS) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = decodeURIComponent(pathname.slice(prefix.length));
    const p = path.resolve(dir, rel);
    if (!p.startsWith(dir + path.sep) || rel.split('/').some(s => s.startsWith('.'))) break;
    if (!fs.existsSync(p)) break;
    if (fs.statSync(p).isDirectory()) { const idx = path.join(p, 'index.html'); if (fs.existsSync(idx)) return serveFile(req, res, idx); break; }
    return serveFile(req, res, p);
  }
  // a page (the browser asked for HTML) gets the designed 404; files the page loads get a short text one
  if ((req.headers.accept || '').includes('text/html')) {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return fs.createReadStream(path.join(APP, '404.html')).pipe(res);
  }
  res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found');
}

const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
const body = (req, limit = 30e6) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', d => { n += d.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(d); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
});
const readJson = async req => JSON.parse((await body(req, 5e6)).toString('utf8') || '{}');

// The app's version: when its files change (an update), open pages offer to reload after they reconnect.
const BOOT = Date.now().toString(36);
function appVersion() {
  let h = 0;
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p); else { const st = fs.statSync(p); for (const c of `${p}:${st.size}:${st.mtimeMs}`) h = (h * 31 + c.charCodeAt(0)) | 0; } } };
  walk(APP);
  return (h >>> 0).toString(36);
}

let modelCache = null;
async function openrouterModels() {
  if (modelCache && Date.now() - modelCache.at < 3600e3) return modelCache.list;
  const r = await fetch('https://openrouter.ai/api/v1/models');
  const d = (await r.json()).data || [];
  const list = d.filter(m => (m.supported_parameters || []).includes('tools') && !m.id.endsWith(':batch')).map(m => ({
    id: m.id, name: m.name, context: m.context_length, image: (m.architecture?.input_modalities || []).includes('image'),
    in: +(m.pricing?.prompt || 0) * 1e6, out: +(m.pricing?.completion || 0) * 1e6 }));
  modelCache = { at: Date.now(), list };
  return list;
}

function slugFromUrl(u) {
  try { return decodeURIComponent(new URL(u).pathname).split('/').filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); }
  catch { return ''; }
}

async function api(req, res, url) {
  const p = url.pathname.split('/').filter(Boolean).slice(1);   // after "api"
  const m = req.method;
  // /api/events
  if (p[0] === 'events') return sse(req, res);
  if (p[0] === 'version') return json(res, 200, { boot: BOOT, app: appVersion() });
  if (p[0] === 'subtitles') return subtitles.handle(req, res, url, p.slice(1));
  // /api/videos...
  if (p[0] === 'videos') {
    if (p.length === 1 && m === 'GET') return json(res, 200, V.list());
    if (p.length === 1 && m === 'POST') {
      const { url: articleUrl, slug: wanted } = await readJson(req);
      if (!/^https?:\/\//.test(articleUrl || '')) return json(res, 400, { error: 'paste the article’s full address (https://…)' });
      const slug = (wanted || slugFromUrl(articleUrl)).trim();
      if (!V.SLUG.test(slug)) return json(res, 400, { error: 'use lowercase letters, digits and dashes for the name' });
      V.create(slug);
      return json(res, 200, { slug, job: jobs.start(slug, 'fetch', { url: articleUrl }) });
    }
    const slug = p[1];
    if (!fs.existsSync(V.videoDir(slug))) return json(res, 404, { error: 'no such video' });
    if (p.length === 2 && m === 'GET') return json(res, 200, V.details(slug));
    // deleting moves things to the Trash and can be undone (server/trash.mjs)
    if (p.length === 2 && m === 'DELETE') {
      if (ai.running(slug).length || jobs.list(slug).some(j => ['running', 'queued'].includes(j.status))) return json(res, 409, { error: 'something is still running for this video - stop it first' });
      return json(res, 200, trash.deleteVideo(slug));
    }
    if (p[2] === 'takes' && p[3] && m === 'DELETE') return json(res, 200, trash.deleteMusicTake(slug, p[3]));
    if (p[2] === 'sounds' && p[3] && p[4] === 'takes' && p[5] != null && m === 'DELETE') return json(res, 200, trash.deleteEffectTake(slug, decodeURIComponent(p[3]), +p[5]));
    if (p[2] === 'sounds' && p[3] && p.length === 4 && m === 'DELETE') return json(res, 200, trash.deleteEffect(slug, decodeURIComponent(p[3])));
    if (p[2] === 'data' && m === 'PUT') {
      // { data, base }: base is the JSON the page last saw on disk; if the file changed since (the assistant, another
      // window), refuse with 409 and the disk version instead of overwriting it. force: true overwrites.
      const { data, base, force } = await readJson(req);
      const cur = V.readData(slug);
      if (!force && base != null && JSON.stringify(cur) !== base) return json(res, 409, { error: 'changed on disk', data: cur });
      V.writeData(slug, data);
      const z = V.readData(slug) && fs.existsSync(path.join(V.videoDir(slug), 'article.json')) ? await jobs.waitFor(jobs.start(slug, 'zwsp').id) : null;
      return json(res, 200, { ok: true, data: V.readData(slug), notInArticle: z?.result?.missing ?? null });
    }
    if (p[2] === 'project' && m === 'PUT') {
      const { project, base, force } = await readJson(req);
      const cur = V.readProject(slug);
      if (!force && base != null && JSON.stringify(cur) !== base) return json(res, 409, { error: 'changed on disk', project: cur });
      if (!project || typeof project !== 'object') return json(res, 400, { error: 'project must be an object' });
      V.writeProject(slug, project);
      return json(res, 200, { ok: true, project: V.readProject(slug) });
    }
    if (p[2] === 'fetch' && m === 'POST') { const { url: articleUrl } = await readJson(req); return json(res, 200, jobs.start(slug, 'fetch', { url: articleUrl })); }
    if (p[2] === 'article' && m === 'GET') return json(res, 200, V.readArticle(slug));
    if (p[2] === 'sounds' && m === 'GET') return json(res, 200, V.sounds(slug));
    if (p[2] === 'costs' && m === 'GET') return json(res, 200, V.costs(slug));
    if (p[2] === 'files' && m === 'GET') {           // images a tool made: critique sheets, check sheet, preview frames, snapshots
      const dir = url.searchParams.get('dir');
      if (!['critique', 'check', 'preview', 'snapshots'].includes(dir)) return json(res, 400, { error: 'unknown folder' });
      const abs = path.join(V.videoDir(slug), dir);
      const diffs = url.searchParams.get('diff') === '1';     // snapshot diffs (<t>.diff.png) instead of the frames
      const files = fs.existsSync(abs) ? fs.readdirSync(abs).filter(f => /\.(jpe?g|png)$/i.test(f) && f.includes('.diff.') === diffs)
        .map(f => ({ name: f, mtime: Math.round(fs.statSync(path.join(abs, f)).mtimeMs) })) : [];
      const order = f => (f.name === 'beats.jpg' ? 0 : f.name === 'phone.jpg' ? 1 : 2);
      return json(res, 200, files.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, undefined, { numeric: true })));
    }
    if (p[2] === 'upload' && m === 'POST') {
      const name = path.basename(url.searchParams.get('name') || '').replace(/[^\w.-]+/g, '-');
      if (!/\.(png|jpe?g|webp)$/i.test(name)) return json(res, 400, { error: 'images only (png, jpg, webp)' });
      fs.writeFileSync(path.join(V.videoDir(slug), name), await body(req));
      return json(res, 200, { ok: true, file: name });
    }
    if (p[2] === 'jobs' && m === 'POST') { const { kind, args } = await readJson(req); return json(res, 200, jobs.start(slug, kind, args)); }
  }
  if (p[0] === 'library' && m === 'GET') return json(res, 200, V.library());
  // the brand's logos (tools/brand.mjs): lib/brand/<slot>.svg + brand.js, used by the videos' [data-brand] elements
  if (p[0] === 'brand') {
    if (p.length === 1 && m === 'GET') return json(res, 200, brand.list());
    if (p[2] === 'upload' && m === 'POST' && brand.SLOTS[p[1]]) {
      const type = (req.headers['content-type'] || '').split(';')[0].trim();
      const w = +url.searchParams.get('w'), h = +url.searchParams.get('h');
      brand.install(p[1], await body(req, 4e6), { type, w, h });
      emit('brand:changed', { slot: p[1] });
      return json(res, 200, brand.list());
    }
  }
  // fonts (Settings → Fonts): the Google Fonts list and the custom font files in lib/fonts/ (tools/fonts.mjs)
  if (p[0] === 'fonts') {
    if (p[1] === 'google' && m === 'GET') return json(res, 200, await fonts.google());
    if (p[1] === 'custom' && p.length === 2 && m === 'GET') return json(res, 200, fonts.customFonts());
    if (p[1] === 'upload' && m === 'POST') {
      const r = fonts.install(url.searchParams.get('name'), await body(req, 40e6));
      emit('fonts:changed', {});
      return json(res, 200, r);
    }
    if (p[1] === 'pairs' && p.length === 2 && m === 'GET') {
      const lang = url.searchParams.get('lang') || 'default';
      return json(res, 200, { lines: fontPairs.sampleLines(lang), last: fontPairs.last(lang) });
    }
    if (p[1] === 'pairs' && p[2] === 'suggest' && m === 'POST') return json(res, 200, await fontPairs.suggest(String((await readJson(req)).lang || '')));
    if (p[1] === 'custom' && p.length === 3 && m === 'DELETE') { const r = fonts.remove(decodeURIComponent(p[2])); emit('fonts:changed', {}); return json(res, 200, r); }
  }
  if (p[0] === 'undo-delete' && m === 'POST') { const { id } = await readJson(req); return json(res, 200, trash.undo(String(id))); }
  if (p[0] === 'music-styles' && m === 'GET') {
    const lib = JSON.parse(fs.readFileSync(path.join(REPO, 'tools', 'music_styles.json'), 'utf8'));
    return json(res, 200, { ...lib, used: V.list().map(v => ({ slug: v.slug, style: V.readProject(v.slug)?.music?.style_id || null, at: v.modified })) });
  }
  if (p[0] === 'jobs') {
    if (p.length === 1 && m === 'GET') return json(res, 200, jobs.list(url.searchParams.get('slug')));
    if (p.length === 2 && m === 'GET') return json(res, 200, jobs.get(p[1]) || null);
    if (p.length === 2 && m === 'DELETE') return json(res, 200, { ok: jobs.cancel(p[1]) });
  }
  if (p[0] === 'assistant') {
    const slug = p[1];
    V.videoDir(slug);
    if (p.length === 2 && m === 'GET') return json(res, 200, { ...ai.chat(slug), messages: undefined, running: ai.running(slug) });
    if (p.length === 2 && m === 'POST') return json(res, 200, await ai.send({ slug, ...(await readJson(req)) }));
    if (p.length === 2 && m === 'DELETE') { ai.reset(slug); return json(res, 200, { ok: true }); }
    if (p[2] === 'cancel' && m === 'POST') { const { run } = await readJson(req); return json(res, 200, { ok: ai.cancel(run) }); }
  }
  if (p[0] === 'settings') {
    if (m === 'GET') return json(res, 200, await settings.publicSettings());
    if (m === 'PUT') { settings.write(await readJson(req)); return json(res, 200, await settings.publicSettings()); }
  }
  if (p[0] === 'keys' && m === 'PUT') {
    const { name, value } = await readJson(req);
    settings.setKey(name, (value || '').trim());
    return json(res, 200, await settings.publicSettings());
  }
  if (p[0] === 'openrouter' && p[1] === 'models') return json(res, 200, await openrouterModels());
  if (p[0] === 'reveal' && m === 'POST') {
    const { file } = await readJson(req);
    const abs = path.resolve(file || ''), movies = path.join(os.homedir(), 'Movies');
    if (!(abs.startsWith(REPO + path.sep) || abs.startsWith(movies + path.sep)) || !fs.existsSync(abs)) return json(res, 400, { error: 'no such file' });
    execFile('open', ['-R', abs]);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'no such API' });
}

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, `http://[::1]:${PORT}`]);
const server = http.createServer(async (req, res) => {
  // Only this app on this machine: other Host names are refused (DNS rebinding); a write must come from this exact
  // origin (not another localhost port) and carry JSON or an image, which a cross-site page can only send after a
  // CORS preflight - and this server never answers one. (A font upload is font/*, which also needs a preflight.)
  if (!LOCAL.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin, type = req.headers['content-type'] || '';
    if (origin && !ORIGINS.has(origin)) { res.writeHead(403); return res.end('cross-origin request refused'); }
    const subtitleUpload = /^\/api\/+subtitles\/+upload\/*$/.test(url.pathname);
    const upload = subtitleUpload ? /^(application\/octet-stream|video\/[\w.+-]+)(?:\s*;|$)/i.test(type)
      : url.pathname === '/api/fonts/upload' ? /^font\//.test(type) : url.pathname.endsWith('/upload') ? /^image\//.test(type) : null;
    if (req.method !== 'DELETE' && !(upload ?? type.startsWith('application/json'))) {
      if (subtitleUpload) return json(res, 415, { error: 'Send the video file as the request body.' });
      res.writeHead(415); return res.end('send JSON');
    }
  }
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return staticFile(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) json(res, e.status || (/^(\w+: |bad video name|unknown job)/.test(e.message) ? 400 : 500), { error: e.message }); else res.end();
  }
});

V.watch();
ai.recoverInterrupted();
// On Ctrl-C / kill: stop the assistant and running tools with the editor instead of leaving them orphaned.
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { ai.stopAll(); jobs.stopAll(); subtitles.stopAll(); setTimeout(() => process.exit(0), 300); });
server.listen(PORT, '127.0.0.1', () => {
  subtitles.recoverInterrupted();
  console.log(`Gladframe editor: http://localhost:${PORT}`);
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `port ${PORT} is busy - try: node editor/server.mjs ${PORT + 1}` : e.message); process.exit(1); });
export { emit };
