#!/usr/bin/env node
// The brand's logos for the videos: lib/brand/<slot>.svg and lib/brand/brand.js (window.BRAND), which pages load
// before lib/video.js so an element with data-brand="mark" gets the logo inline - recolourable per video with the
// JSON block's "brand" (README "Brand touch"). The editor's Settings → Brand uploads through here.
//
//   node tools/brand.mjs                      list the logos and their colours
//   node tools/brand.mjs mark|logo <file>     install a logo (.svg best; .png/.jpg/.webp are wrapped and keep their colours)
//   node tools/brand.mjs build                rewrite lib/brand/brand.js from the .svg files
//
// An uploaded SVG is checked (no scripts, event handlers, external links or fonts) and made safe to inline next to
// other SVGs: ids and classes get a per-logo prefix, colours become lowercase #rrggbb so a video can swap them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.join(REPO, 'lib', 'brand');
export const SLOTS = {
  mark: { label: 'Logo mark', use: 'The small square symbol: next to the link, on the button, in the corner.' },
  logo: { label: 'Full logo', use: 'The mark with the name: the ending or a title card.' },
};
const MAX_SVG = 512 * 1024, MAX_RASTER = 3 * 1024 * 1024;

const bad = msg => Object.assign(new Error(msg), { status: 400 });
const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000', orange: '#ffa500', gray: '#808080', grey: '#808080' };
const hex2 = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

// colour literals -> #rrggbb (lowercase) wherever they appear: attributes and <style>
function normaliseColours(s) {
  return s
    .replace(/#([0-9a-f]{3})(?![0-9a-f\w-])/gi, (m, c) => '#' + [...c.toLowerCase()].map(x => x + x).join(''))
    .replace(/#([0-9a-f]{6})(?![\w-])/gi, m => m.toLowerCase())
    .replace(/rgb\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/gi, (m, r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b))
    .replace(/((?:fill|stroke|stop-color|color|flood-color|lighting-color)\s*[=:]\s*["']?)(white|black|red|orange|gr[ae]y)\b/gi, (m, a, n) => a + NAMED[n.toLowerCase()]);
}
export const coloursOf = svg => [...new Set((svg.match(/#[0-9a-f]{6}(?![\w-])/g) || []))];

// Refuse anything that could run code or reach outside the file; everything else is kept as drawn.
function check(s) {
  const forbid = [
    [/<\s*(script|foreignObject|iframe|embed|object|audio|video|animate\w*|set|handler|listener|font|font-face)\b/i, 'scripts, embedded pages, animation or fonts'],
    [/\son[a-z]+\s*=/i, 'event handlers (on…=)'],
    [/(javascript|vbscript)\s*:|data:\s*(text|application)/i, 'script links'],
    [/&#/, 'encoded characters (&#…)'],
    [/@import|expression\s*\(/i, 'CSS imports'],
    [/<!ENTITY/i, 'XML entities'],
  ];
  for (const [re, what] of forbid) if (re.test(s)) throw bad(`This SVG has ${what}, so it can't be used safely. Export it again as a plain SVG (Illustrator: File → Export → SVG; Figma: Export → SVG).`);
  for (const m of s.matchAll(/(?:xlink:)?href\s*=\s*(["'])(.*?)\1/gi)) {
    if (!/^#|^data:image\/(png|jpe?g|webp|gif);base64,/i.test(m[2].trim())) throw bad('This SVG links to another file (' + m[2].slice(0, 60) + '). Embed or outline everything and export again.');
  }
  for (const m of s.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
    if (!m[2].startsWith('#')) throw bad('This SVG points to an outside file in its styles. Export it again with everything embedded.');
  }
  if (/<text\b/i.test(s)) throw bad('This SVG has live text, which needs its font installed to look right. Convert the text to outlines (Illustrator: Type → Create Outlines) and export again.');
}

// ids and classes get the slot's prefix so two logos (or a logo and the page) can't restyle each other
function namespace(s, slot) {
  const pre = `b-${slot}-`;
  s = s.replace(/\sid\s*=\s*(["'])(.*?)\1/g, (m, q, id) => ` id=${q}${pre}${id}${q}`);
  s = s.replace(/(href\s*=\s*["'])#([^"']+)/g, (m, a, id) => `${a}#${pre}${id}`);
  s = s.replace(/url\(\s*(['"]?)#([^'")]+)\1\s*\)/g, (m, q, id) => `url(#${pre}${id})`);
  s = s.replace(/\sclass\s*=\s*(["'])(.*?)\1/g, (m, q, c) => ` class=${q}${c.trim().split(/\s+/).map(x => pre + x).join(' ')}${q}`);
  s = s.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, a, css, z) => {
    css = css.replace(/<!\[CDATA\[|\]\]>/g, '');
    if (/@/.test(css) || /\{[^}]*\{/.test(css)) throw bad('This SVG’s styles use @-rules or nesting. Export with “presentation attributes” (Illustrator: Styling → Presentation Attributes) and try again.');
    css = css.replace(/([^{}]+)\{([^{}]*)\}/g, (r, sel, body) =>
      sel.replace(/\.(-?[_a-zA-Z][\w-]*)/g, (x, c) => `.${pre}${c}`).replace(/#(-?[_a-zA-Z][\w-]*)/g, (x, id) => `#${pre}${id}`) + `{${body}}`);
    return a + css + z;
  });
  return s;
}

// Simple ".class { … }" rules become style attributes and the <style> goes: an inlined logo then carries no text (a
// <style> would count as words in a reading block) and can't restyle the page. Anything fancier keeps its <style>.
function inlineStyles(s) {
  const sheets = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
  if (!sheets.length) return s;
  const rules = [];
  for (const m of sheets) {
    const css = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
    if (css.replace(/([^{}]+)\{([^{}]*)\}/g, '').trim()) return s;
    for (const r of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = r[1].split(',').map(x => x.trim());
      if (!sels.every(x => /^\.[\w-]+$/.test(x))) return s;
      rules.push({ classes: sels.map(x => x.slice(1)), body: r[2].trim().replace(/;\s*$/, '').replace(/"/g, "'") });
    }
  }
  s = s.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<defs>\s*<\/defs>|<defs\s*\/>/gi, '');
  return s.replace(/<([a-zA-Z][\w:-]*)(\s[^>]*?)?(\/?)>/g, (tag, name, attrs = '', close) => {
    const cm = /\sclass\s*=\s*(["'])(.*?)\1/.exec(attrs);
    if (!cm) return tag;
    const cls = cm[2].split(/\s+/), decl = rules.filter(r => r.classes.some(c => cls.includes(c))).map(r => r.body).filter(Boolean);
    if (!decl.length) return tag;
    const sm = /\sstyle\s*=\s*(["'])(.*?)\1/.exec(attrs), style = [...decl, sm?.[2]].filter(Boolean).join(';');
    return `<${name}${sm ? attrs.replace(sm[0], ` style="${style}"`) : `${attrs} style="${style}"`}${close}>`;
  });
}

// -> { svg, colours, ratio } ready to inline: one <svg> that fills its box, keeping its proportions
export function prepareSvg(text, slot) {
  if (!SLOTS[slot]) throw bad(`unknown logo slot ${slot}`);
  let s = String(text).replace(/^﻿/, '');
  if (s.length > MAX_SVG) throw bad('This SVG is over 512 KB - simplify it or export it again.');
  s = s.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, '').replace(/<sodipodi:namedview[\s\S]*?(\/>|<\/sodipodi:namedview>)/gi, '').trim();
  const open = /^<svg\b([^>]*)>/i.exec(s);
  if (!open || !/<\/svg>\s*$/i.test(s)) throw bad('That isn’t an SVG file (it should start with <svg and end with </svg>).');
  check(s);
  const attrs = {};
  for (const m of open[1].matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)) attrs[m[1]] = m[3];
  let vb = (attrs.viewBox || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(n => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
    const w = parseFloat(attrs.width), h = parseFloat(attrs.height);
    if (!(w > 0 && h > 0)) throw bad('This SVG has no size (no viewBox, width or height). Export it again from your design app.');
    vb = [0, 0, w, h];
  }
  // the root: keep namespaces and presentation attributes, drop fixed sizes and positions so it fills its box
  const keep = Object.entries(attrs).filter(([k]) => !/^(width|height|x|y|id|class|style|viewBox|version|data-name|xml:space|enable-background)$/i.test(k) && !/^(sodipodi|inkscape):/i.test(k));
  if (!keep.some(([k]) => k === 'xmlns')) keep.unshift(['xmlns', 'http://www.w3.org/2000/svg']);
  const root = `<svg ${keep.map(([k, v]) => `${k}="${v}"`).join(' ')} viewBox="${vb.join(' ')}" width="100%" height="100%">`;
  s = root + s.slice(open[0].length);
  s = s.replace(/\s(inkscape|sodipodi):[\w-]+\s*=\s*(["']).*?\2/gi, '').replace(/\sdata-name\s*=\s*(["']).*?\1/g, '');
  s = normaliseColours(inlineStyles(namespace(s, slot))).replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ');
  return { svg: s, colours: coloursOf(s), ratio: +(vb[2] / vb[3]).toFixed(4) };
}

// PNG/JPG/WebP: wrapped in an SVG so every logo is a .svg (it can't be recoloured)
export function wrapRaster(buf, type, w, h) {
  if (buf.length > MAX_RASTER) throw bad('That image is over 3 MB.');
  if (!/^image\/(png|jpeg|webp)$/.test(type)) throw bad('Upload an SVG (best), PNG, JPG or WebP.');
  if (!(Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= 10000 && h <= 10000)) throw bad('image size missing');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%"><image href="data:${type};base64,${buf.toString('base64')}" width="${w}" height="${h}"/></svg>`;
}

export function list() {
  return Object.entries(SLOTS).map(([slot, s]) => {
    const f = path.join(DIR, `${slot}.svg`);
    if (!fs.existsSync(f)) return { slot, ...s, present: false };
    const svg = fs.readFileSync(f, 'utf8'), vb = /viewBox="([^"]+)"/.exec(svg)?.[1].split(' ').map(Number) || [0, 0, 1, 1];
    return { slot, ...s, present: true, colours: coloursOf(svg), raster: /<image\b/.test(svg), ratio: +(vb[2] / vb[3]).toFixed(4), mtime: Math.round(fs.statSync(f).mtimeMs) };
  });
}

// lib/brand/brand.js: the logos as strings, so pages opened as file:// (the renderer) get them without a fetch
export function build() {
  const out = {};
  for (const l of list().filter(l => l.present)) out[l.slot] = { svg: fs.readFileSync(path.join(DIR, `${l.slot}.svg`), 'utf8'), colours: l.colours, ratio: l.ratio };
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, 'brand.js'), `// Generated by tools/brand.mjs from lib/brand/*.svg (the editor's Settings → Brand) - don't edit by hand.
// Pages load it before lib/video.js; [data-brand="mark"] elements get the logo inline (README "Brand touch").
window.BRAND = ${JSON.stringify(out, null, 1)};
`);
  return out;
}

export function install(slot, buf, { type = 'image/svg+xml', w, h } = {}) {
  if (!SLOTS[slot]) throw bad(`unknown logo slot ${slot}`);
  const svg = type === 'image/svg+xml' ? prepareSvg(buf.toString('utf8'), slot).svg : wrapRaster(buf, type, w, h);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${slot}.svg`), svg + '\n');
  build();
  return list().find(l => l.slot === slot);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, file] = process.argv.slice(2);
  try {
    if (cmd === 'build') { build(); console.log('wrote lib/brand/brand.js'); }
    else if (SLOTS[cmd]) {
      if (!file) throw new Error(`usage: node tools/brand.mjs ${cmd} <file.svg|png|jpg|webp>`);
      const ext = path.extname(file).toLowerCase(), buf = fs.readFileSync(file);
      let size = {};
      if (ext !== '.svg') {
        if (ext !== '.png') throw new Error('from the command line: .svg or .png (the editor takes .jpg/.webp too)');
        size = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
      }
      const r = install(cmd, buf, { type: ext === '.svg' ? 'image/svg+xml' : 'image/png', ...size });
      console.log(`installed lib/brand/${cmd}.svg (${r.ratio}:1, colours ${r.colours.join(' ') || 'none'})`);
    } else if (cmd) throw new Error('usage: node tools/brand.mjs [mark|logo <file> | build]');
    else for (const l of list()) console.log(`${l.slot.padEnd(5)} ${l.present ? `${l.ratio}:1  ${l.raster ? 'image' : (l.colours.join(' ') || 'no colours')}` : '(none)'}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
