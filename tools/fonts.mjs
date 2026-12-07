#!/usr/bin/env node
// Custom fonts for the videos: font files in lib/fonts/ (.ttf .otf .woff .woff2), described by lib/fonts/fonts.css,
// which a page loads with <link rel="stylesheet" href="../../lib/fonts/fonts.css"> (plain files load fine from the
// file:// pages the tools render). The family, weight, style and the languages a font covers come from the file
// itself. The editor's Settings → Fonts uploads here and turns fonts on or off per language (lib/fonts.js).
//
//   node tools/fonts.mjs            list the custom fonts and rewrite lib/fonts/fonts.css
//   node tools/fonts.mjs <file>     describe one font file
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.join(REPO, 'lib', 'fonts');
export const CSS = path.join(DIR, 'fonts.css');
export const EXT = /\.(ttf|otf|woff2?)$/i;
const FORMAT = { ttf: 'truetype', otf: 'opentype', woff: 'woff', woff2: 'woff2' };
const bad = msg => Object.assign(new Error(msg), { status: 400 });

// ---------- reading a font file: the tables we need from TrueType/OpenType, WOFF and WOFF2 ----------
const tag = (b, o) => b.toString('latin1', o, o + 4);
function sfntTables(b) {
  const n = b.readUInt16BE(4), t = {};
  for (let i = 0; i < n; i++) { const o = 12 + i * 16; t[tag(b, o)] = b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12)); }
  return t;
}
function woffTables(b) {
  const n = b.readUInt16BE(12), t = {};
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, off = b.readUInt32BE(o + 4), comp = b.readUInt32BE(o + 8), orig = b.readUInt32BE(o + 12);
    const data = b.subarray(off, off + comp);
    t[tag(b, o)] = comp < orig ? zlib.inflateSync(data) : data;
  }
  return t;
}
const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG',
  'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar',
  'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function woff2Tables(b) {
  if (tag(b, 4) === 'ttcf') throw bad('font collections (.ttc) aren’t supported: use one font per file');
  const n = b.readUInt16BE(12), compressed = b.readUInt32BE(20);
  let o = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const x = b[o++]; v = v * 128 + (x & 0x7f); if (!(x & 0x80)) return v; } throw bad('not a valid WOFF2 file'); };
  const dir = [];
  for (let i = 0; i < n; i++) {
    const flags = b[o++], idx = flags & 0x3f, version = flags >> 6;
    const t = idx === 63 ? (o += 4, tag(b, o - 4)) : WOFF2_TAGS[idx];
    const orig = base128();
    const transformed = (t === 'glyf' || t === 'loca') ? version !== 3 : t === 'hmtx' ? version === 1 : false;
    dir.push({ t, length: transformed ? base128() : orig });
  }
  const data = zlib.brotliDecompressSync(b.subarray(o, o + compressed));
  const t = {};
  let at = 0;
  for (const d of dir) { t[d.t] = data.subarray(at, at + d.length); at += d.length; }
  return t;
}
function tablesOf(b) {
  const sig = tag(b, 0);
  if (sig === 'wOF2') return { format: 'woff2', t: woff2Tables(b) };
  if (sig === 'wOFF') return { format: 'woff', t: woffTables(b) };
  if (sig === 'OTTO') return { format: 'otf', t: sfntTables(b) };
  if (b.readUInt32BE(0) === 0x00010000 || sig === 'true') return { format: 'ttf', t: sfntTables(b) };
  if (sig === 'ttcf') throw bad('font collections (.ttc) aren’t supported: use one font per file');
  throw bad('not a font file (.ttf, .otf, .woff or .woff2)');
}

function names(t) {
  const b = t.name, out = {};
  if (!b) return out;
  const count = b.readUInt16BE(2), strings = b.readUInt16BE(4);
  const pick = {};
  for (let i = 0; i < count; i++) {
    const o = 6 + i * 12, platform = b.readUInt16BE(o), enc = b.readUInt16BE(o + 2), lang = b.readUInt16BE(o + 4), id = b.readUInt16BE(o + 6);
    const len = b.readUInt16BE(o + 8), off = strings + b.readUInt16BE(o + 10);
    let s, rank;
    if (platform === 3 && (enc === 1 || enc === 10)) { const u = Buffer.from(b.subarray(off, off + len)); u.swap16(); s = u.toString('utf16le'); rank = lang === 0x409 ? 3 : 2; }
    else if (platform === 1 && enc === 0) { s = b.toString('latin1', off, off + len); rank = lang === 0 ? 1 : 0; }
    else continue;
    if (!pick[id] || rank > pick[id].rank) pick[id] = { s, rank };
  }
  for (const [id, v] of Object.entries(pick)) out[id] = v.s.trim();
  return out;
}
function cmapLookup(t) {
  const b = t.cmap;
  if (!b) return () => false;
  const n = b.readUInt16BE(2);
  let best = null;
  for (let i = 0; i < n; i++) {
    const o = 4 + i * 8, platform = b.readUInt16BE(o), enc = b.readUInt16BE(o + 2), sub = b.readUInt32BE(o + 4), format = b.readUInt16BE(sub);
    const score = format === 12 && (platform === 3 || platform === 0) ? 2 : format === 4 && (platform === 3 || platform === 0) ? 1 : 0;
    if (score && (!best || score > best.score)) best = { score, sub, format };
  }
  if (!best) return () => false;
  const s = best.sub;
  if (best.format === 12) {
    const groups = b.readUInt32BE(s + 12);
    return cp => { for (let g = 0; g < groups; g++) { const o = s + 16 + g * 12; if (cp >= b.readUInt32BE(o) && cp <= b.readUInt32BE(o + 4)) return true; } return false; };
  }
  const seg = b.readUInt16BE(s + 6) / 2, ends = s + 14, starts = ends + seg * 2 + 2, deltas = starts + seg * 2, ranges = deltas + seg * 2;
  return cp => {
    if (cp > 0xffff) return false;
    for (let i = 0; i < seg; i++) {
      if (b.readUInt16BE(ends + i * 2) < cp) continue;
      const start = b.readUInt16BE(starts + i * 2);
      if (start > cp) return false;
      const ro = b.readUInt16BE(ranges + i * 2);
      if (!ro) return ((cp + b.readInt16BE(deltas + i * 2)) & 0xffff) !== 0;
      const at = ranges + i * 2 + ro + (cp - start) * 2;
      return at + 1 < b.length && b.readUInt16BE(at) !== 0;
    }
    return false;
  };
}
// characters a font must have to count as covering a language (lib/reading.js profiles)
const COVERS = { km: [0x1780, 0x17d2], th: [0x0e01], zh: [0x4e2d, 0x6587], ja: [0x3042, 0x30a2, 0x4e2d], ko: [0xac00], hi: [0x0915], bn: [0x0995],
  vi: [0x61, 0x1ec7, 0x01a1], en: [0x61], es: [0x61, 0xf1], fr: [0x61, 0xe9], pt: [0x61, 0xe3], de: [0x61, 0xdf], id: [0x61], fil: [0x61], default: [0x61] };
const clean = s => String(s || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80);

// { family, style, weight: 400 | [100, 900], italic, languages: ['km', …], format }
export function describe(buf) {
  const { format, t } = tablesOf(buf);
  const nm = names(t), os2 = t['OS/2'];
  const family = clean(nm[16] || nm[1]);
  if (!family) throw bad('the font has no family name');
  let weight = os2 && os2.length >= 6 ? os2.readUInt16BE(4) : 400;
  const italic = os2 && os2.length >= 64 ? !!(os2.readUInt16BE(62) & 1) : /italic|oblique/i.test(nm[17] || nm[2] || '');
  if (t.fvar) {
    const f = t.fvar, axes = f.readUInt16BE(4), count = f.readUInt16BE(8), size = f.readUInt16BE(10);
    for (let i = 0; i < count; i++) {
      const o = axes + i * size;
      if (tag(f, o) === 'wght') weight = [Math.round(f.readInt32BE(o + 4) / 65536), Math.round(f.readInt32BE(o + 12) / 65536)];
    }
  }
  const has = cmapLookup(t);
  const languages = Object.entries(COVERS).filter(([, cps]) => cps.every(has)).map(([code]) => code);
  return { family, style: clean(nm[17] || nm[2]) || 'Regular', weight, italic, languages, format };
}

// ---------- the folder ----------
let cache = { key: null, fonts: [] };
export function list() {
  let files = [];
  try { files = fs.readdirSync(DIR).filter(f => EXT.test(f) && !f.startsWith('.')).sort(); } catch {}
  const key = files.map(f => `${f}:${fs.statSync(path.join(DIR, f)).mtimeMs}`).join('|');
  if (key === cache.key) return cache.fonts;
  const fonts = files.map(file => {
    try { return { file, ...describe(fs.readFileSync(path.join(DIR, file))) }; }
    catch (e) { return { file, error: e.message }; }
  });
  cache = { key, fonts };
  writeCss(fonts);
  return fonts;
}
function writeCss(fonts) {
  const ok = fonts.filter(f => !f.error);
  if (!ok.length) { try { fs.unlinkSync(CSS); } catch {} return; }
  const rules = ok.map(f => `@font-face { font-family: '${f.family}'; src: url('${encodeURI(f.file)}') format('${FORMAT[f.format]}'); `
    + `font-weight: ${Array.isArray(f.weight) ? f.weight.join(' ') : f.weight}; font-style: ${f.italic ? 'italic' : 'normal'}; font-display: block; }`);
  const css = `/* Written by tools/fonts.mjs from the font files in this folder - don't edit. */\n${rules.join('\n')}\n`;
  let old = '';
  try { old = fs.readFileSync(CSS, 'utf8'); } catch {}
  if (old !== css) fs.writeFileSync(CSS, css);
}

// save an uploaded font (checked by reading it first) and refresh fonts.css
export function install(name, buf) {
  const base = path.basename(String(name || '')).replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '');
  if (!EXT.test(base)) throw bad('font files only: .ttf, .otf, .woff or .woff2');
  const info = describe(buf);
  const ext = path.extname(base).slice(1).toLowerCase();
  if (FORMAT[ext] !== FORMAT[info.format]) throw bad(`this is a ${info.format} file, not .${ext}`);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, base), buf);
  return { file: base, ...info, fonts: list() };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2]) console.log(JSON.stringify(describe(fs.readFileSync(process.argv[2])), null, 1));
  else {
    const fonts = list();
    if (!fonts.length) console.log(`no font files in ${path.relative(REPO, DIR)}/ (.ttf .otf .woff .woff2)`);
    for (const f of fonts) console.log(f.error ? `${f.file}: ${f.error}` : `${f.family} ${Array.isArray(f.weight) ? f.weight.join('-') : f.weight}${f.italic ? ' italic' : ''}  ${f.languages.join(' ')}  (${f.file})`);
    if (fonts.some(f => !f.error)) console.log(`wrote ${path.relative(REPO, CSS)}`);
  }
}
