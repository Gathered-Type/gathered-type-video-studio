// The videos on disk: listing, pipeline status, the page's JSON block (lib/video.js) and project.json, and a
// watcher that tells the editor when something else (the assistant, a text editor, a tool) changed a video.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emit } from './bus.mjs';
import { read as readSettings } from './settings.mjs';
import { normalizeLang } from '../../lib/reading.js';

export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
export const VIDEOS = path.join(REPO, 'videos');
const BLOCK = /(<script type="application\/json" id="video">\n?)([\s\S]*?)(\n?<\/script>)/;
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

export const videoDir = slug => {
  if (!SLUG.test(slug)) throw new Error(`bad video name “${slug}”`);
  return path.join(VIDEOS, slug);
};
const file = (slug, ...p) => path.join(videoDir(slug), ...p);
const exists = p => fs.existsSync(p);
const mtime = p => (exists(p) ? fs.statSync(p).mtimeMs : 0);
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
export const hasProject = slug => exists(file(slug, 'project.json'));

export function readData(slug) {
  const p = file(slug, 'index.html');
  if (!exists(p)) return null;
  const m = fs.readFileSync(p, 'utf8').match(BLOCK);
  return m ? JSON.parse(m[2]) : null;
}

const selfWrites = new Map();   // path -> content we wrote, so the watcher doesn't echo our own saves
// echo: let the watcher tell the pages (a job changed the file, not the page that asked for it)
function write(p, content, echo = false) { if (echo) selfWrites.delete(p); else selfWrites.set(p, content); fs.writeFileSync(p, content); }

// The page's data must stay usable by lib/video.js - an undo into an empty state or a bad client must not break the page.
export function validData(d) {
  const ok = d && typeof d === 'object' && Array.isArray(d.scenes) && d.scenes.length && d.scenes.every(s => s && typeof s.id === 'string' && Number.isFinite(s.start))
    && d.beat && Number.isFinite(d.beat.phase) && d.beat.period > 0 && d.duration > 0 && d.duration <= 180 && d.text && typeof d.text === 'object';
  if (!ok) throw Object.assign(new Error('not valid video data (scenes, beat, duration and text are required)'), { status: 400 });
}
export function writeData(slug, data, { echo = false } = {}) {
  validData(data);
  const p = file(slug, 'index.html'), html = fs.readFileSync(p, 'utf8');
  if (!BLOCK.test(html)) throw new Error('this page has no JSON block (it is not an editable video yet)');
  write(p, html.replace(BLOCK, (m, a, _, z) => a + JSON.stringify(data, null, 2) + z), echo);
}

export const readProject = slug => readJson(file(slug, 'project.json'));
export function writeProject(slug, proj, { echo = false } = {}) { write(file(slug, 'project.json'), JSON.stringify(proj, null, 2) + '\n', echo); }

export function readArticle(slug) {
  const a = readJson(file(slug, 'article.json'));
  if (!a) return null;
  return { url: a.url, title: a.title, h1: a.h1, headings: a.headings, text: a.article, og: a.og };
}

function takes(slug) {
  const dir = file(slug, 'audio');
  if (!exists(dir)) return [];
  return fs.readdirSync(dir).filter(f => /^music_[a-z0-9]+\.(mp3|flac)$/.test(f) && !f.startsWith('music_edit')).map(f => {
    const tag = f.replace(/^music_|\.(mp3|flac)$/g, ''), meta = readJson(path.join(dir, `music_${tag}.lyria.json`)) || {};
    return { tag, file: `audio/${f}`, mtime: mtime(path.join(dir, f)), model: meta.model, seconds: meta.seconds, lead: meta.lead, ramp: meta.ramp, roll: meta.roll,
      prompt: meta.prompt };
  }).sort((a, b) => a.mtime - b.mtime);
}

export function sounds(slug) {
  const proj = readProject(slug) || {}, dir = file(slug, 'audio'), out = {};
  const cues = readJson(file(slug, 'audio', 'cues.json'))?.cues || [];
  const names = new Set([...Object.keys(proj.sfx || {}), ...cues.map(c => c.name)]);
  for (const name of names) {
    const info = readJson(path.join(dir, `sfx_${name}.json`));
    const lib = !info && !proj.sfx?.[name] ? libraryInfo(name) : null;
    out[name] = {
      name, spec: proj.sfx?.[name] || null, source: info ? 'generated' : lib ? 'library' : 'missing',
      file: info ? `/videos/${slug}/audio/sfx_${name}.flac` : lib?.url || null,
      loudest_at: info?.loudest_at ?? lib?.loudest_at ?? 0, chosen: info?.chosen ?? null, model: info?.model || proj.sfx?.[name]?.model || null,
      takes: (info?.takes || []).map(t => ({ ...t, file: `/videos/${slug}/audio/raw/${name}_${t.take}.flac` })),
      strip: exists(path.join(dir, 'raw', `${name}.png`)) ? `/videos/${slug}/audio/raw/${name}.png?${mtime(path.join(dir, 'raw', `${name}.png`))}` : null,
      cues: cues.filter(c => c.name === name),
    };
  }
  return out;
}

// Library sounds, looked up like tools/mixlib.py does: $GLADFRAME_SFX_LIBRARY (default library/sfx/local)/sounds,
// then the committed library/sfx/<name>.* files. Served under /library/...
const LIB = path.join(REPO, 'library', 'sfx');
const WORKING = path.resolve((process.env.GLADFRAME_SFX_LIBRARY)?.replace(/^~/, os.homedir()) || path.join(LIB, 'local'));
const libIndex = () => readJson(path.join(LIB, 'index.json')) || {};
function libFile(name) {
  for (const base of [path.join(WORKING, 'sounds'), LIB]) {
    for (const ext of ['flac', 'wav', 'mp3']) {
      const p = path.join(base, `${name}.${ext}`);
      if (exists(p)) return p;
    }
  }
  return null;
}
export const libraryUrl = p => (p.startsWith(WORKING) ? '/library-local/' + path.relative(WORKING, p) : '/' + path.relative(REPO, p));
export const libraryRoots = { local: WORKING };
function libraryInfo(name) {
  const p = libFile(name);
  return p ? { url: libraryUrl(p), loudest_at: libIndex()[name]?.loudest_at ?? 0 } : null;
}
export function library() {
  const idx = libIndex();
  const names = new Set(Object.keys(idx));
  if (exists(LIB)) for (const f of fs.readdirSync(LIB)) if (/\.(flac|wav|mp3)$/.test(f)) names.add(f.replace(/\.\w+$/, ''));
  return [...names].sort().map(name => {
    const e = idx[name] || {}, p = libFile(name);
    return { name, url: p ? libraryUrl(p) : null, length: e.length ?? null, loudest_at: e.loudest_at ?? 0, tags: e.tags || [],
      title: e.source?.title || e.description || '', available: !!p };
  });
}

// ---------- costs (videos/<slug>/costs.jsonl, written by tools/costs.py and the assistant) ----------
export function costs(slug) {
  let entries = [];
  try {
    entries = fs.readFileSync(file(slug, 'costs.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch {}
  const paid = entries.filter(e => e.basis !== 'subscription');
  const sum = list => +list.reduce((a, e) => a + (+e.usd || 0), 0).toFixed(4);
  const by = key => Object.fromEntries([...new Set(paid.map(e => e[key]))].map(k => [k, sum(paid.filter(e => e[key] === k))]));
  return { entries, total: sum(paid), billed: sum(paid.filter(e => e.basis === 'billed')), byWhat: by('what'), byProvider: by('provider'),
    estimated: paid.some(e => e.basis === 'estimate'), subscriptionApiUsd: +entries.filter(e => e.basis === 'subscription').reduce((a, e) => a + (+e.detail?.api_usd || 0), 0).toFixed(4) };
}
export function addCost(slug, what, provider, model, usd, basis, detail = {}) {
  const line = { at: new Date().toISOString().replace(/\.\d+Z$/, '+00:00'), what, provider, model, usd: +(+usd || 0).toFixed(6), basis, detail };
  fs.appendFileSync(file(slug, 'costs.jsonl'), JSON.stringify(line) + '\n');
}

// ---------- the post's caption (project.json "caption", else this default) ----------
// Links in a video can't be clicked, so the caption carries the article: its title and "read the whole article here:"
// in the article's language, with the link. The Khmer "អានអត្ថបទពេញនៅទីនេះ៖" is our wording - listed for the Khmer reviewer.
export const READ_HERE = {
  km: 'អានអត្ថបទពេញនៅទីនេះ៖', th: 'อ่านบทความฉบับเต็มได้ที่นี่:', en: 'Read the whole article here:', es: 'Lee el artículo completo aquí:',
  fr: 'Lisez l’article complet ici :', pt: 'Leia o artigo completo aqui:', de: 'Den ganzen Artikel hier lesen:',
  vi: 'Đọc toàn bộ bài viết tại đây:', id: 'Baca artikel lengkapnya di sini:', fil: 'Basahin ang buong artikulo dito:',
  zh: '在这里阅读全文：', ja: '記事の全文はこちら：', ko: '전체 글은 여기에서 읽어 보세요:', hi: 'पूरा लेख यहाँ पढ़ें:', bn: 'পুরো লেখাটি এখানে পড়ুন:',
  default: 'Read the whole article here:',
};
export function cleanArticleTitle(title, settings = readSettings()) {
  const sites = [settings.articleHost, settings.organizationName].filter(Boolean)
    .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const rawTitle = String(title || '').replace(/\u200b/g, '');
  return (sites ? rawTitle.replace(new RegExp(`\\s*[-|–]\\s*(${sites}).*$`, 'i'), '') : rawTitle).trim();
}
export function defaultCaption(slug) {
  const art = readJson(file(slug, 'article.json')) || {}, proj = readProject(slug) || {};
  const settings = readSettings(), title = cleanArticleTitle(art.title, settings);
  const url = art.url || proj.article?.url || (settings.articleHost ? `https://${settings.articleHost}/${slug}/` : '');
  const lang = normalizeLang(art.language || readData(slug)?.language || '', title);
  return [title, '', `${READ_HERE[lang] || READ_HERE.default} ${url}`].filter((l, i) => l || i === 1).join('\n').trim();
}
export const caption = slug => readProject(slug)?.caption ?? defaultCaption(slug);

export function status(slug) {
  const dir = videoDir(slug), data = readData(slug), proj = readProject(slug), art = readJson(file(slug, 'article.json'));
  const html = exists(file(slug, 'index.html')) ? fs.readFileSync(file(slug, 'index.html'), 'utf8') : '';
  const prefix = readSettings().outputPrefix;
  const final = path.join(os.homedir(), 'Movies', `${prefix}-${slug}`, `${prefix}-${slug}.mp4`);
  const snd = proj?.sfx ? Object.keys(proj.sfx) : [];
  const made = snd.filter(n => exists(file(slug, 'audio', `sfx_${n}.flac`)));
  const inputs = Math.max(mtime(file(slug, 'index.html')), mtime(file(slug, 'project.json')));
  return {
    slug,
    title: cleanArticleTitle(art?.title) || (html.match(/<title>(.*?)<\/title>/)?.[1]) || slug,
    url: art?.url || proj?.article?.url || null,
    duration: data?.duration ?? +(html.match(/DURATION\s*=\s*([\d.]+)/)?.[1] || 0),
    editable: !!data, project: !!proj, page: !!html,
    thumb: exists(file(slug, 'og.png')) ? `/videos/${slug}/og.png` : null,
    article: !!art,
    music: { takes: takes(slug).length, take: proj?.music?.take || null, edit: exists(file(slug, 'audio', 'music_edit.wav')) },
    sfx: { total: snd.length, made: made.length },
    mix: exists(file(slug, 'audio', 'mix.wav')) ? { fresh: mtime(file(slug, 'audio', 'mix.wav')) >= inputs, at: mtime(file(slug, 'audio', 'mix.wav')) } : null,
    draft: exists(file(slug, 'build', 'draft.mp4')) ? { at: mtime(file(slug, 'build', 'draft.mp4')), url: `/videos/${slug}/build/draft.mp4` } : null,
    final: exists(final) ? { at: mtime(final), file: final } : null,
    modified: Math.max(inputs, mtime(dir)),
    cost: (({ total, estimated }) => ({ total, estimated }))(costs(slug)),
  };
}

export function list() {
  if (!exists(VIDEOS)) return [];
  return fs.readdirSync(VIDEOS).filter(d => SLUG.test(d) && fs.statSync(path.join(VIDEOS, d)).isDirectory())
    .map(status).sort((a, b) => b.modified - a.modified);
}

export function details(slug) {
  return { status: status(slug), data: readData(slug), project: readProject(slug), takes: takes(slug), sounds: sounds(slug),
    caption: { text: caption(slug), default: defaultCaption(slug) },
    hasArticle: exists(file(slug, 'article.json')) };
}

export function create(slug) {
  const dir = videoDir(slug);
  // a folder left by a failed fetch (no article, no page) can be reused
  if (exists(path.join(dir, 'article.json')) || exists(path.join(dir, 'index.html'))) throw new Error(`videos/${slug} already exists`);
  fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
  return dir;
}

// Watch videos/ for changes made outside the editor's own saves.
const IGNORE = /(^|\/)(build|preview|critique|check|snapshots|raw)(\/|$)|\.DS_Store$|\.tmp|~$|\.lyria\.json\.tmp$/;
export function watch() {
  const pending = new Map();
  try {
    fs.watch(VIDEOS, { recursive: true }, (ev, rel) => {
      if (!rel || IGNORE.test(rel)) return;
      const [slug, ...rest] = rel.split(path.sep);
      if (!SLUG.test(slug)) return;
      const p = path.join(VIDEOS, rel), relFile = rest.join('/');
      if (selfWrites.has(p)) {
        try { if (fs.readFileSync(p, 'utf8') === selfWrites.get(p)) return; } catch {}
        selfWrites.delete(p);
      }
      if (!pending.has(slug)) pending.set(slug, { files: new Set(), t: null });
      const e = pending.get(slug);
      e.files.add(relFile || '.');
      clearTimeout(e.t);
      e.t = setTimeout(() => { pending.delete(slug); emit('files:changed', { slug, files: [...e.files] }); }, 350);
    });
  } catch (e) { console.error('file watching unavailable:', e.message); }
}
