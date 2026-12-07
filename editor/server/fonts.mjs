// Fonts for Settings → Fonts: every Google Fonts family (the public metadata list, cached in editor/state for a week
// and used from the cache when offline) and the custom font files in lib/fonts/ (tools/fonts.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STATE } from './settings.mjs';
import * as custom from '../../tools/fonts.mjs';

const CACHE = path.join(STATE, 'google-fonts.json'), WEEK = 7 * 24 * 3600e3;
const METADATA = process.env.GOOGLE_FONTS_METADATA || 'https://fonts.google.com/metadata/fonts';   // overridable for tests

function readCache() { try { return JSON.parse(fs.readFileSync(CACHE, 'utf8')); } catch { return null; } }
// [{ family, category, subsets, weights: [400, 700] | [100, 900] for a variable font, variable, popularity }]
export const googleCached = () => readCache()?.families || null;
let pending = null;
export async function google() {
  const c = readCache();
  if (c && Date.now() - c.at < WEEK) return c.families;
  pending ??= (async () => {
    try {
      const res = await fetch(METADATA, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`Google Fonts ${res.status}`);
      const d = JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ''));
      const families = d.familyMetadataList.map(f => {
        const wght = (f.axes || []).find(a => a.tag === 'wght');
        const weights = wght ? [wght.min, wght.max] : [...new Set(Object.keys(f.fonts || {}).map(k => parseInt(k, 10)).filter(Boolean))].sort((a, b) => a - b);
        return { family: f.family, category: f.category, subsets: (f.subsets || []).filter(s => s !== 'menu'), weights, variable: !!wght, popularity: f.popularity };
      }).sort((a, b) => (a.popularity ?? 1e9) - (b.popularity ?? 1e9));   // most used first
      fs.mkdirSync(STATE, { recursive: true });
      fs.writeFileSync(CACHE, JSON.stringify({ at: Date.now(), families }));
      return families;
    } catch (e) {
      if (c) return c.families;                       // offline: the last list we had
      throw Object.assign(new Error(`could not load the Google Fonts list (${e.message})`), { status: 502 });
    } finally { pending = null; }
  })();
  return pending;
}

export const customFonts = () => custom.list();
export function install(name, buf) { return custom.install(name, buf); }
// deleting a font moves its file to the macOS Trash, like everything else the editor deletes
export function remove(file) {
  const base = path.basename(String(file));
  const abs = path.join(custom.DIR, base);
  if (!custom.EXT.test(base) || !fs.existsSync(abs)) throw Object.assign(new Error('no such font file'), { status: 400 });
  const dir = path.join(os.homedir(), '.Trash', `Gladframe font ${base} ${new Date().toTimeString().slice(0, 8).replace(/:/g, '.')}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.renameSync(abs, path.join(dir, base));
  return custom.list();
}
