// Settings → Fonts → Suggest pairs: render a specimen sheet of the fonts a language may use (tools/fontsheet.mjs), show
// it to the assistant's model (headless Claude Code or OpenRouter, as chosen in Settings) and get back pairs of a
// display font and a text font. The user saves the ones they like as settings "fontPairs"; the assistant then builds
// with one of them. Works for every language: sample lines come from the workspace's own articles in that language
// when there are any, otherwise from lib/fonts.js.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { read as readSettings, key, claudeCli, STATE, REPO } from './settings.mjs';
import { VIDEOS } from './videos.mjs';
import { google, customFonts } from './fonts.mjs';
import { renderSheet, PROBE } from '../../tools/fontsheet.mjs';
import { LINES, SUBSET, scriptsOf, scriptOf, roleWeights, cleanFontPrefs } from '../../lib/fonts.js';
import { PROFILES, normalizeLang } from '../../lib/reading.js';

const SAVED = path.join(STATE, 'font-pair-suggestions.json'), TMP = path.join(STATE, 'tmp');
const MAX_FONTS = 24;             // tiles on the sheet (4 × 6 keeps it under the model's full-resolution size)
const OPENROUTER = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';

// A headline and a supporting line in the language, from the newest article written in it
export function sampleLines(lang) {
  const own = scriptsOf(lang);
  const arts = [];
  for (const slug of fs.existsSync(VIDEOS) ? fs.readdirSync(VIDEOS) : []) {
    const f = path.join(VIDEOS, slug, 'article.json');
    try { arts.push({ at: fs.statSync(f).mtimeMs, a: JSON.parse(fs.readFileSync(f, 'utf8')) }); } catch {}
  }
  for (const { a } of arts.sort((x, y) => y.at - x.at)) {
    const head = String(a.h1?.[0] || a.title || '').split(/\s+[-|–]\s+/)[0].trim();
    if (!head || normalizeLang(a.language || '', head) !== lang || !own.includes(scriptOf(head))) continue;
    const visible = s => s.replace(/[​\s]/g, '').length;
    const fits = String(a.article || '').split('\n').map(s => s.trim())
      .filter(s => visible(s) >= 18 && visible(s) <= 48 && own.includes(scriptOf(s)) && s !== head && (own[0] === 'latin' || !/\p{Script=Latin}/u.test(s)));
    const line = fits.find(s => /[។?!.？。！॥।]$/u.test(s)) || fits[0];   // a whole sentence rather than a credit or a label
    if (visible(head) <= 48 && line) return [head, line];
  }
  return LINES[lang] || LINES.default;
}

// The fonts on the sheet: the ones the language allows (all that cover it when there's no list), yours first, then
// the saved pairs' fonts, then the most popular - at most MAX_FONTS.
async function candidates(lang, s) {
  const mine = new Map();
  for (const c of customFonts()) if (!c.error && c.languages.includes(lang)) {
    const m = mine.get(c.family) || { family: c.family, custom: true, weights: [], variable: false };
    if (Array.isArray(c.weight)) { m.weights = c.weight; m.variable = true; } else if (!m.variable) m.weights.push(c.weight);
    mine.set(c.family, m);
  }
  for (const m of mine.values()) if (!m.variable) m.weights = [...new Set(m.weights)].sort((a, b) => a - b);
  const list = s.fonts?.[lang], ok = f => !list || list.includes(f);
  const g = (await google()).filter(f => f.subsets.includes(SUBSET[lang]) && !mine.has(f.family) && ok(f.family));
  const inPairs = new Set((s.fontPairs?.[lang] || []).flatMap(p => [p.display, p.text]));
  const all = [...[...mine.values()].filter(f => ok(f.family)), ...g.filter(f => inPairs.has(f.family)), ...g.filter(f => !inPairs.has(f.family))];
  return { fonts: all.slice(0, MAX_FONTS), total: all.length };
}

function saved() { try { return JSON.parse(fs.readFileSync(SAVED, 'utf8')); } catch { return {}; } }
export function last(lang) { return saved()[lang] || null; }

// One question with one image to the model the assistant uses. Returns { text, cost, via }.
async function ask(prompt, image) {
  const s = readSettings();
  const cli = await claudeCli();
  const useClaude = s.provider !== 'openrouter' && cli.installed && cli.authenticated !== false;
  if (!useClaude && !key('OPENROUTER_API_KEY')) throw Object.assign(new Error('the assistant isn’t set up: sign in to Claude Code or add an OpenRouter key'), { status: 400 });
  if (useClaude) {
    return new Promise((resolve, reject) => {
      const args = ['-p', '--output-format', 'json', '--permission-mode', 'dontAsk', '--allowedTools', 'Read', '--effort', 'high'];
      if (s.claudeModel) args.push('--model', s.claudeModel);
      const p = spawn('claude', args, { cwd: REPO, env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'gladframe-editor' } });
      let out = '', err = '';
      const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('the assistant took too long (4 minutes)')); }, 240e3);
      p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => {
        clearTimeout(timer);
        let r; try { r = JSON.parse(out); } catch { return reject(new Error(err.trim().split('\n').pop() || `claude exited with ${code}`)); }
        if (r.is_error) return reject(new Error(r.result || 'the assistant failed'));
        resolve({ text: r.result || '', cost: null, via: 'Claude Code' });   // a Claude plan covers it; an API key bills it
      });
      p.stdin.end(`${prompt}\n\nThe specimen sheet is the image ${image} - open it with the Read tool before answering.`);
    });
  }
  const res = await fetch(`${OPENROUTER}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(240e3),
    headers: { authorization: `Bearer ${key('OPENROUTER_API_KEY')}`, 'content-type': 'application/json', 'HTTP-Referer': 'http://localhost/gladframe', 'X-Title': 'Gladframe' },
    body: JSON.stringify({ model: s.openrouterModel, usage: { include: true }, messages: [{ role: 'user', content: [
      { type: 'text', text: `${prompt}\n\nThe specimen sheet is attached.` },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${fs.readFileSync(image).toString('base64')}` } }] }] }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const d = await res.json();
  return { text: d.choices?.[0]?.message?.content || '', cost: d.usage?.cost ?? null, via: `OpenRouter · ${s.openrouterModel}` };
}

const running = new Map();
export function suggest(lang) {
  if (!PROFILES[lang]) throw Object.assign(new Error('unknown language'), { status: 400 });
  if (!running.has(lang)) running.set(lang, run(lang).finally(() => running.delete(lang)));
  return running.get(lang);
}
async function run(lang) {
  const s = readSettings(), name = PROFILES[lang].name, lines = sampleLines(lang);
  const { fonts, total } = await candidates(lang, s);
  if (fonts.length < 1) throw Object.assign(new Error(`no fonts are turned on for ${name}`), { status: 400 });
  fs.mkdirSync(TMP, { recursive: true });
  const image = path.join(TMP, `font-pairs-${lang}.jpg`);
  const sheet = await renderSheet({ lang, fonts, lines, host: s.articleHost || 'example.org', out: image });
  const probe = PROBE[scriptsOf(lang)[0]] || 'x', latinScript = scriptsOf(lang)[0] === 'latin';
  const off = s.fonts?.[lang] ? (await google()).filter(f => f.subsets.includes(SUBSET[lang]) && !s.fonts[lang].includes(f.family)).map(f => f.family) : [];
  const have = s.fontPairs?.[lang] || [];
  const prompt = [
    `You are helping ${s.organizationName} choose font pairs for short phone-portrait motion-graphics videos in ${name}: a display font for big headlines and a text font for supporting lines. People read them on a phone in a feed, often in a second or two.`,
    `The specimen sheet shows ${sheet.length} fonts${total > sheet.length ? ` (the most used ${sheet.length} of the ${total} this workspace allows for ${name})` : ''}. Each numbered tile shows one font at video sizes: a ${name} headline in its display weight, a supporting line in its text weight, and the web address${latinScript ? '' : ' in Latin letters'}.`,
    `Measurements (letter height: the ink height of "${probe}" in em${latinScript ? '' : '; Latin: whether the font has its own Latin letters'}):`,
    ...sheet.map((f, i) => `${i + 1}. ${f.family}${f.custom ? ' (the workspace’s own font)' : ''} - weights ${f.weights.length === 2 && fonts[i].variable ? `${f.weights[0]}-${f.weights[1]} (variable)` : f.weights.join(', ')}; letter height ${f.letterHeight}${latinScript ? '' : `; Latin ${f.latin ? 'yes' : 'no'}`}${f.loaded ? '' : '; did not load, skip it'}`),
    off.length ? `The user has turned these ${name} fonts off, which says something about their taste: ${off.slice(0, 40).join(', ')}.` : '',
    have.length ? `Pairs already saved (suggest different ones): ${have.map(p => `${p.display} ${p.displayWeight} + ${p.text} ${p.textWeight}`).join('; ')}.` : '',
    `Suggest 4 pairs that look good together and read at a glance on a phone: clear contrast between headline and supporting text, letter heights and styles that sit well together, clean ${name} letterforms at these sizes${latinScript ? '' : ', and a decent web address in Latin from one of the two fonts'}. A pair may use one family in two weights. Make the four suit different moods. Use only fonts on the sheet and weights they have.`,
    'Answer with JSON only, no other text: {"pairs": [{"display": "Family", "displayWeight": 700, "text": "Family", "textWeight": 400, "note": "one plain sentence on why they work together"}]}',
  ].filter(Boolean).join('\n\n');
  const r = await ask(prompt, image);
  const json = r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1);
  let raw;
  try { raw = JSON.parse(json).pairs; } catch { throw new Error(`the assistant’s answer wasn’t readable: ${r.text.slice(0, 200)}`); }
  // keep pairs of fonts that are on the sheet, at weights they have
  const byName = new Map(fonts.map(f => [f.family, f]));
  const fit = (f, w) => { const { weights, variable } = f; if (variable) return Math.min(weights[1], Math.max(weights[0], +w || 400)); return weights.reduce((b, x) => (Math.abs(x - w) < Math.abs(b - w) ? x : b), weights[0]); };
  const pairs = cleanFontPrefs({ fontPairs: { [lang]: (Array.isArray(raw) ? raw : []).filter(p => byName.has(p?.display) && byName.has(p?.text))
    .map(p => ({ ...p, displayWeight: fit(byName.get(p.display), p.displayWeight ?? roleWeights(byName.get(p.display)).display),
      textWeight: fit(byName.get(p.text), p.textWeight ?? roleWeights(byName.get(p.text)).text) })) } }).fontPairs[lang] || [];
  if (!pairs.length) throw new Error('the assistant didn’t suggest any usable pairs - try again');
  const all = saved();
  all[lang] = { at: Date.now(), pairs, lines, via: r.via, cost: r.cost };
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(SAVED, JSON.stringify(all, null, 1));
  return all[lang];
}
