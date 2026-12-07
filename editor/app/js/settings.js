// Workspace settings, video defaults, and connected services.
import { api } from './api.js';
import { h, icon, modal, toast, fill, refreshLogoMarks, confirmDialog, spinner, ago } from './ui.js';
import { PROFILES, MIN_HOLD, CPS_RANGE, MIN_HOLD_RANGE, MIN_TEXT_PX, TEXT_PX_RANGE, setReadingPrefs } from './reading.js';
import { SUBSET, SAMPLE, LINES, roleWeights, pairKey } from '../../../lib/fonts.js';

let cache = null;
// every copy of the settings the page gets also sets the reading speed the meters and timeline measure against
const keep = s => { cache = s; setReadingPrefs(s); return s; };
export async function getSettings(force) {
  if (!cache || force) keep(await api.get('/api/settings'));
  return cache;
}
const subs = new Set();
export const onSettings = f => { subs.add(f); return () => subs.delete(f); };
async function save(patch) { keep(await api.put('/api/settings', patch)); subs.forEach(f => f(cache)); return cache; }
export function wizardPreference() {
  const input = h('input', { type: 'checkbox', checked: cache?.showStartupWizard !== false, onchange: async () => {
    const enabled = input.checked;
    input.disabled = true;
    try { await save({ showStartupWizard: enabled }); }
    catch { input.checked = !enabled; toast('Could not save the startup guide preference. Try again.', { type: 'bad' }); }
    finally { input.disabled = false; }
  } });
  return h('label.check', input, 'Show Getting started when I open the studio');
}
export const setProvider = provider => save({ provider });

const CLAUDE_MODELS = [['', 'Default (your Claude Code setting)'], ['opus', 'Opus - best for building a whole video'], ['sonnet', 'Sonnet - fast, good for edits'],
  ['haiku', 'Haiku - quickest, simple edits']];
const EFFORT = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high (default)'], ['max', 'Max']];
const MUSIC_FEELS = [
  ['modern', 'Modern', 'Current, polished production: rhythmic pulse, tasteful contemporary drums or percussion when the tone allows, modern low end, and a considered acoustic/electronic blend.'],
  ['timeless', 'Timeless', 'Organic and understated without sounding dated: natural instruments, subtle pulse, restrained production, and no strong period clichés.'],
  ['traditional', 'Traditional', 'Acoustic, chamber, hymn-like, or heritage-oriented: melody-forward, restrained percussion, and little electronic production.'],
];

export async function openSettings(section) {
  let s = await getSettings(true);
  const groups = [
    ['Workspace', [['brand', 'Brand', 'image'], ['guide', 'Getting started', 'play']]],
    ['Video defaults', [['writing', 'Writing', 'edit'], ['reading', 'Reading', 'clock'], ['fonts', 'Fonts', 'list'], ['music', 'Music', 'music']]],
    ['Services', [['assistant', 'Assistant', 'sparkles'], ['keys', 'API keys', 'key']]],
  ];
  const sections = groups.flatMap(([, items]) => items);
  let active = 'brand';
  try { active = localStorage.getItem('settings:section') || active; } catch {}
  if (sections.some(([id]) => id === section)) active = section;
  if (!sections.some(([id]) => id === active)) active = 'brand';
  try { localStorage.setItem('settings:section', active); } catch {}
  const opener = document.activeElement;
  const panel = h('section.settings-panel#settings-panel', { role: 'tabpanel', tabindex: 0 });
  const tabs = new Map();
  const nav = h('div.settings-nav', { role: 'tablist', 'aria-label': 'Settings categories', 'aria-orientation': 'vertical', onkeydown: e => {
    const ids = sections.map(([id]) => id), index = ids.indexOf(e.target.dataset.section);
    if (index < 0) return;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1
      : ['ArrowDown', 'ArrowRight'].includes(e.key) ? (index + 1) % ids.length
        : ['ArrowUp', 'ArrowLeft'].includes(e.key) ? (index - 1 + ids.length) % ids.length : -1;
    if (next < 0) return;
    e.preventDefault(); selectSection(ids[next]); tabs.get(ids[next]).focus();
  } }, groups.map(([label, items]) => h('div.settings-nav-group', { role: 'presentation' },
    h('div.settings-nav-label', { role: 'presentation' }, label),
    items.map(([id, title, glyph]) => {
      const tab = h('button.settings-tab', { type: 'button', role: 'tab', id: `settings-tab-${id}`, 'aria-controls': 'settings-panel',
        dataset: { section: id }, onclick: () => selectSection(id) }, icon(glyph), title);
      tabs.set(id, tab); return tab;
    }))));
  const body = h('div.settings-layout', nav, panel);
  function selectSection(id) {
    if (id === active) return;
    active = id;
    try { localStorage.setItem('settings:section', id); } catch {}
    draw(); panel.scrollTop = 0;
  }
  const details = (title, ...content) => h('details.settings-details', h('summary', title), h('div.stack', ...content));
  const keyRow = k => {
    const inp = h('input', { type: 'password', 'aria-label': `${k.label} API key`, placeholder: k.set ? 'Replace the key…' : 'Paste the key…', autocomplete: 'off', spellcheck: false });
    const required = k.required || (k.name === 'OPENROUTER_API_KEY' && s.claude.authenticated === false);
    const status = h('span.chip' + (k.set ? '.ok' : required ? '.warn' : ''), k.set ? 'Set' : required ? 'Required' : 'Optional');
    return h('div.keyrow',
      h('div', h('div.kn', icon('key'), k.label, status), h('div.ku', k.use, ' · ', h('a', { href: k.url, target: '_blank', rel: 'noopener' }, 'Get a key'))),
      h('div', k.set && h('button.sm.ghost.danger', { onclick: async () => { s = keep(await api.put('/api/keys', { name: k.name, value: '' })); toast(`${k.label} key removed`); draw(); } }, 'Remove')),
      h('div.kform', inp, h('button.sm', { onclick: async () => {
        if (!inp.value.trim()) return inp.focus();
        s = keep(await api.put('/api/keys', { name: k.name, value: inp.value.trim() }));
        toast(`${k.label} key saved to .env`, { type: 'ok' }); draw();
      } }, 'Save')));
  };
  // the brand's logos (tools/brand.mjs → lib/brand/): shown on a light and a dark tile, replaced by uploading a file
  let logos = null, brandLoading = false, brandError = null;
  async function loadBrand() {
    brandLoading = true; brandError = null;
    try { logos = await api.get('/api/brand'); } catch (e) { brandError = e.message; }
    brandLoading = false;
    const area = panel.querySelector('.settings-logo-content');
    if (area) fill(area, brandLogos());
  }
  const brandSlot = l => {
    const file = h('input', { type: 'file', accept: '.svg,image/svg+xml,image/png,image/jpeg,image/webp', hidden: true, onchange: async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const type = f.type || (/\.svg$/i.test(f.name) ? 'image/svg+xml' : '');
        let q = '';
        if (type !== 'image/svg+xml') { const bm = await createImageBitmap(f); q = `?w=${bm.width}&h=${bm.height}`; bm.close(); }
        logos = await api.upload(`/api/brand/${l.slot}/upload${q}`, new Blob([f], { type }));
        refreshLogoMarks();
        toast(`${l.label} saved - the videos use it now`, { type: 'ok' });
        draw();
      } catch (err) { toast(err.message, { type: 'bad', timeout: 12000 }); }
    } });
    const src = l.present ? `/lib/brand/${l.slot}.svg?${l.mtime}` : null;
    const tile = bg => h('div', { style: { flex: 1, height: '84px', borderRadius: '8px', background: bg, display: 'grid', placeItems: 'center', padding: '12px', border: '1px solid var(--line)', boxSizing: 'border-box' } },
      src ? h('img', { src, alt: l.label, style: { width: '100%', height: '100%', objectFit: 'contain', minHeight: 0 } }) : h('span.muted', 'none yet'));   // an SVG sized 100% has no size of its own
    return h('div.stack', { style: { gap: '8px', border: '1px solid var(--line)', borderRadius: '10px', padding: '12px', background: 'var(--bg-2)' } },
      h('div.row', h('b', l.label), h('div.spacer'), file,
        h('button.sm', { onclick: () => file.click() }, icon('upload'), l.present ? 'Replace…' : 'Upload…')),
      h('div.muted', { style: { fontSize: '12px' } }, l.use),
      h('div.row', { style: { gap: '8px' } }, tile('#ffffff'), tile('#15151a')),
      l.present && h('div.row.wrap', { style: { gap: '6px', fontSize: '12px' } }, l.raster
        ? h('span.muted', 'An image, not an SVG: it keeps its colours.')
        : [h('span.muted', 'Colours'), ...l.colours.map(c => h('span.chip', { title: 'The videos can change this colour' }, h('i', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '3px', background: c, border: '1px solid var(--line)', marginRight: '5px' } }), c))]));
  };

  // reading speed: characters per second per language (only rates that differ from Netflix's children's rate are
  // stored) and the minimum time any block stays readable
  // the language these sections open on: the last one picked, else the workspace's own (most of its articles), else the browser's
  const home = [s.mainLanguage, (navigator.language || '').split('-')[0], 'en'].find(l => l && PROFILES[l]);
  let readLang = home;
  try { readLang = localStorage.getItem('settings:readingLang') || home; } catch {}
  if (!PROFILES[readLang]) readLang = home;
  function readingSection() {
    const p = PROFILES[readLang], rates = s.readingCps || {}, cps = rates[readLang] ?? p.cps, hold = s.readingMinHold ?? MIN_HOLD;
    const setRate = async v => { s = await save({ readingCps: { ...rates, [readLang]: v } }); draw(); toast('Reading speed saved'); };
    const setHold = async v => { s = await save({ readingMinHold: v }); draw(); toast('Minimum saved'); };
    const px = s.readingMinTextPx ?? MIN_TEXT_PX;
    const setPx = async v => { s = await save({ readingMinTextPx: v }); draw(); toast('Smallest text saved'); };
    const num = (value, [min, max], step, set) => h('input', { type: 'number', value, min, max, step,
      onchange: e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) set(v); else e.target.value = value; } });
    const presets = p.adultCps && p.adultCps !== p.cps
      ? [[p.cps, `Children · ${p.cps}`], [p.adultCps, `Adults · ${p.adultCps}`]] : [[p.cps, `Netflix · ${p.cps}`]];
    const others = Object.entries(rates).filter(([k]) => k !== readLang && PROFILES[k]);
    return h('div.stack',
      h('p.muted', 'Set how long text stays readable and how small it can be. The assistant, checks, and timeline use these defaults.'),
      h('div.settings-fields',
        h('label.field', { style: { flex: 1.2 } }, 'Language', h('select', {
          onchange: e => { readLang = e.target.value; try { localStorage.setItem('settings:readingLang', readLang); } catch {} draw(); } },
          Object.entries(PROFILES).map(([k, v]) => h('option', { value: k, selected: k === readLang }, v.name + (rates[k] != null ? ` · ${rates[k]} (yours)` : ''))))),
        h('label.field', { style: { flex: 1 } }, 'Characters per second', num(cps, CPS_RANGE, 0.5, setRate)),
        h('label.field', { style: { flex: 1 } }, 'Minimum on screen (s)', num(hold, MIN_HOLD_RANGE, 0.1, setHold))),
      h('div.row.wrap', { style: { gap: '8px', alignItems: 'center' } },
        h('span.muted', { style: { fontSize: '12px' } }, 'Netflix’s rates'),
        h('div.seg', presets.map(([v, label]) => h('button' + (cps === v ? '.on' : ''), { type: 'button', 'aria-pressed': cps === v, onclick: () => setRate(v) }, label))),
        h('a', { href: p.sourceUrl, target: '_blank', rel: 'noopener', style: { fontSize: '12px' } }, `${p.source} ↗`),
        hold !== MIN_HOLD && h('button.xs.ghost', { onclick: () => setHold(MIN_HOLD) }, `Minimum back to ${MIN_HOLD} s`)),
      h('div.settings-fields.settings-text-size',
        h('label.field', 'Smallest text (px)', num(px, TEXT_PX_RANGE, 2, setPx)),
        h('div.hint', `On a phone, ${px} px on the 1080 px frame appears at about ${Math.round(px / 3)} px.`,
          px !== MIN_TEXT_PX ? [' ', h('button.xs.ghost', { onclick: () => setPx(MIN_TEXT_PX) }, `Back to ${MIN_TEXT_PX} px`)] : null)),
      details('How reading checks work',
      h('div.hint', 'Each block’s readable time is its characters divided by the reading speed, and never less than the minimum.'),
      h('div.hint', p.adultCps && p.adultCps !== p.cps ? `The default is the children’s rate: the text is animated, full-screen and read by people scrolling a feed. ` : '', p.note || ''),
      h('div.hint', `The minimum is ${MIN_HOLD} s by default, because each block is a new full-screen layout the eye has to find first (Netflix’s subtitle minimum is 5/6 s). At ${cps} characters per second, any block of ${Math.floor(hold * cps)} characters or fewer is timed by the minimum, not by the speed.`),
      others.length > 0 && h('div.hint', 'Your other rates: ', others.map(([k, v]) => `${PROFILES[k].name} ${v}`).join(' · ')),
      h('div.hint', `Nothing people should read may be smaller, measured on the 1080 px frame. ${MIN_TEXT_PX} px by default; Khmer needs more room than Latin text.`)));
  }

  // fonts: which Google and custom fonts each language may use (lib/fonts.js; no list = every font that covers it).
  // Previews load each family from Google Fonts (only the pieces the sample needs) and custom ones from lib/fonts/.
  let fontLang = home, fontQuery = '', google = null, customs = null, fontErr = null;
  try { fontLang = localStorage.getItem('settings:fontLang') || home; } catch {}
  if (!PROFILES[fontLang]) fontLang = home;
  const loadFonts = async () => {
    try { customs = await api.get('/api/fonts/custom'); } catch { customs = []; }
    try { google ??= await api.get('/api/fonts/google'); fontErr = null; } catch (e) { google = []; fontErr = e.message; }
  };
  const loadedPreviews = new Set();
  const pairState = {};   // language -> { info: { lines, last }, busy } - survives redraws of the dialog
  let customCss = null;
  // a family's regular weight, or its first one if it has no 400
  const previewWeight = f => (!f.weights?.length || (f.variable ? f.weights[0] <= 400 && f.weights[1] >= 400 : f.weights.includes(400)) ? 400 : f.weights[0]);
  function loadPreview(f) {
    if (f.custom) {
      if (!customCss) { customCss = h('link', { rel: 'stylesheet' }); document.head.append(customCss); }
      customCss.href = `/lib/fonts/fonts.css?${customs.map(c => c.file).join(',')}`;
      return;
    }
    if (loadedPreviews.has(f.family)) return;
    loadedPreviews.add(f.family);
    const w = previewWeight(f);
    document.head.append(h('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.family).replace(/%20/g, '+')}${w !== 400 ? `:wght@${w}` : ''}&display=block` }));   // block: never preview a fallback font as this one
  }
  function fontsSection() {
    const status = h('div.hint'), grid = h('div.fontgrid'), more = h('div.hint');
    const sample = SAMPLE[fontLang] || SAMPLE.default;
    const candidates = () => {
      const mine = new Map();
      for (const c of customs || []) if (!c.error && c.languages.includes(fontLang)) {
        const m = mine.get(c.family) || { family: c.family, custom: true, files: [], weights: [] };
        m.files.push(c.file); m.weights.push(...[].concat(c.weight)); mine.set(c.family, m);
      }
      const g = (google || []).filter(f => f.subsets.includes(SUBSET[fontLang]) && !mine.has(f.family)).sort((a, b) => (a.popularity ?? 1e9) - (b.popularity ?? 1e9));
      return [...mine.values(), ...g];
    };
    const list = () => s.fonts?.[fontLang] || null;
    const saveList = async next => {
      const fonts = { ...(s.fonts || {}) };
      if (next) fonts[fontLang] = next; else delete fonts[fontLang];
      s = await save({ fonts }); drawList();
    };
    const toggle = fam => { const all = candidates().map(f => f.family), cur = list() || all; saveList(cur.includes(fam) ? cur.filter(x => x !== fam) : [...cur, fam]); };
    const remove = async (f, e) => {
      e.preventDefault();
      if (!(await confirmDialog(`Remove ${f.family}?`, `Moves ${f.files.join(', ')} from lib/fonts/ to the Trash. Videos that use it will fail readcheck until they switch fonts.`, 'Move to the Trash', true))) return;
      for (const file of f.files) customs = await api.del(`/api/fonts/custom/${encodeURIComponent(file)}`);
      toast(`${f.family} moved to the Trash`); drawList();
    };
    // ---------- font pairs: a display font for headlines and a text font for supporting lines ----------
    const pairsBox = h('div.stack', { style: { gap: '10px', marginTop: '10px' } });
    const ps = pairState[fontLang] ||= { info: null, busy: false };
    const isCustom = fam => (customs || []).some(c => c.family === fam);
    function loadWeight(fam, w) {
      if (isCustom(fam)) return loadPreview({ custom: true });
      const k = `${fam}:${w}`;
      if (loadedPreviews.has(k)) return;
      loadedPreviews.add(k);
      document.head.append(h('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, '+')}:wght@${w}&display=block` }));
    }
    const pairCard = (p, ...actions) => {
      const lines = ps.info?.lines || LINES[fontLang] || LINES.default;
      loadWeight(p.display, p.displayWeight); loadWeight(p.text, p.textWeight);
      return h('div.paircard',
        h('div.pc-head', { lang: fontLang, style: { fontFamily: `'${p.display}'`, fontWeight: p.displayWeight } }, lines[0]),
        h('div.pc-text', { lang: fontLang, style: { fontFamily: `'${p.text}'`, fontWeight: p.textWeight } }, lines[1]),
        h('div.pc-url', { style: { fontFamily: `'${p.text}'`, fontWeight: p.textWeight } }, s.articleHost || 'example.org'),
        h('div.pc-meta', h('b', `${p.display} ${p.displayWeight} + ${p.text} ${p.textWeight}`), p.note && h('span.muted', p.note)),
        h('div.row', { style: { gap: '6px' } }, ...actions));
    };
    async function suggestPairs() {
      const lang = fontLang, st = pairState[lang];
      st.busy = true; drawPairs();
      try {
        const r = await api.post('/api/fonts/pairs/suggest', { lang });
        st.info = { lines: r.lines, last: r };
        toast(`${r.pairs.length} pairs suggested for ${PROFILES[lang].name}`, { type: 'ok' });
      } catch (e) { toast(e.message, { type: 'bad', timeout: 12000 }); }
      st.busy = false;
      if (lang === fontLang) drawPairs();
    }
    function drawPairs() {
      const name = PROFILES[fontLang].name, saved = s.fontPairs?.[fontLang] || [];
      const savePairs = async next => { s = await save({ fontPairs: { ...(s.fontPairs || {}), [fontLang]: next } }); drawPairs(); };
      const has = p => saved.some(q => pairKey(q) === pairKey(p));
      const l = list(), opts = candidates().filter(f => !l || l.includes(f.family));
      const pick = label => h('label.field', { style: { flex: 1 } }, label, h('select', opts.slice(0, 300).map(f => h('option', { value: f.family }, f.family))));
      const dField = pick('Headlines'), tField = pick('Supporting text');
      const add = () => {
        const d = opts.find(f => f.family === dField.querySelector('select').value), t = opts.find(f => f.family === tField.querySelector('select').value);
        if (d && t) savePairs([...saved, { display: d.family, displayWeight: roleWeights(d).display, text: t.family, textWeight: roleWeights(t).text, note: '' }]);
      };
      const sug = ps.info?.last?.pairs || [];
      fill(pairsBox,
        h('div.row', h('b', `Font pairs for ${name}`), h('div.spacer'),
          h('button.sm', { disabled: ps.busy || !opts.length, onclick: suggestPairs }, ps.busy ? spinner() : icon('sparkles'), ps.busy ? 'Looking at the fonts… (about a minute)' : 'Suggest pairs')),
        h('div.hint', saved.length ? `The assistant builds every ${name} video with one of these ${saved.length === 1 ? 'pair' : `${saved.length} pairs`}, choosing the one that suits the video.`
          : `A display font for headlines and a text font for supporting lines. Save pairs and the assistant builds every ${name} video with one of them; with none, it picks from the fonts that are on.`),
        saved.length > 0 && h('div.pairgrid', saved.map(p => pairCard(p, h('button.xs.ghost.danger', { onclick: () => savePairs(saved.filter(q => pairKey(q) !== pairKey(p))) }, icon('trash'), 'Remove')))),
        opts.length > 0 && h('div.row', { style: { alignItems: 'flex-end' } }, dField, tField, h('button.sm', { onclick: add, style: { marginBottom: '2px' } }, icon('plus'), 'Add pair')),
        sug.length > 0 && h('div.hint', `Suggested ${ago(ps.info.last.at)} by ${ps.info.last.via}. Save the ones you like:`),
        sug.length > 0 && h('div.pairgrid', sug.map(p => pairCard(p, has(p) ? h('span.chip.ok', icon('check'), 'Saved') : h('button.xs', { onclick: () => savePairs([...saved, p]) }, icon('plus'), 'Save')))));
    }
    if (!ps.info) api.get(`/api/fonts/pairs?lang=${fontLang}`).then(r => { ps.info = r; if (google && customs) drawPairs(); }).catch(() => {});

    function drawList() {
      if (!google || !customs) { fill(status, 'Loading the fonts…'); return; }
      drawPairs();
      const all = candidates(), l = list(), on = f => !l || l.includes(f.family);
      const q = fontQuery.trim().toLowerCase();
      const shown = all.filter(f => !q || f.family.toLowerCase().includes(q));   // yours first, then by popularity; a toggle never moves a card
      const limit = 60, name = PROFILES[fontLang].name;
      fill(status, fontErr ? h('span.bad', `${fontErr}. Custom fonts still work.`)
        : !l ? `Every font that covers ${name} is allowed (${all.length}), including ones added later. Turn off the ones you don’t want.`
          : `${all.filter(on).length} of ${all.length} fonts turned on for ${name}. Readcheck fails ${name} text in any other font.`);
      fill(grid, ...shown.slice(0, limit).map(f => {
        loadPreview(f);
        const w = f.custom ? 400 : previewWeight(f);
        const meta = f.custom ? `Your font · ${f.files.join(', ')}` : `${f.category}${f.variable ? ` · ${f.weights[0]}–${f.weights[1]}` : f.weights.length > 1 ? ` · ${f.weights.length} weights` : ''}`;
        return h('label.fontcard' + (on(f) ? '.on' : ''),
          h('input', { type: 'checkbox', checked: on(f), onchange: () => toggle(f.family) }),
          h('div.fc-body', h('div.fc-sample', { lang: fontLang, style: { fontFamily: `'${f.family}'`, fontWeight: w } }, sample),
            h('div.fc-meta', h('b', f.family), h('span.muted', meta))),
          f.custom && h('button.xs.ghost.danger', { title: 'Move this font to the Trash', onclick: e => remove(f, e) }, icon('trash')));
      }));
      fill(more, shown.length > limit ? `Showing ${limit} of ${shown.length} - search to find others.` : shown.length ? '' : q ? 'No font matches.' : `No font covers ${name} yet.`);
    }
    const upload = h('input', { type: 'file', multiple: true, accept: '.ttf,.otf,.woff,.woff2', hidden: true, onchange: async e => {
      const files = [...e.target.files];
      e.target.value = '';
      for (const f of files) {
        try {
          const ext = f.name.split('.').pop().toLowerCase();
          const r = await api.upload(`/api/fonts/upload?name=${encodeURIComponent(f.name)}`, new Blob([f], { type: `font/${ext === 'otf' ? 'otf' : ext}` }));
          customs = r.fonts;
          // a font you add is meant to be used: turn it on wherever a language already has a list
          const fonts = { ...(s.fonts || {}) };
          for (const lang of r.languages) if (fonts[lang] && !fonts[lang].includes(r.family)) fonts[lang] = [...fonts[lang], r.family];
          if (JSON.stringify(fonts) !== JSON.stringify(s.fonts || {})) s = await save({ fonts });
          const langs = r.languages.filter(k => k !== 'default').map(k => PROFILES[k]?.name).filter(Boolean);
          toast(`Added ${r.family}${langs.length ? ` for ${langs.slice(0, 4).join(', ')}${langs.length > 4 ? '…' : ''}` : ''}`, { type: 'ok' });
        } catch (err) { toast(`${f.name}: ${err.message}`, { type: 'bad', timeout: 12000 }); }
      }
      drawList();
    } });
    if (!google || !customs) loadFonts().then(drawList); else queueMicrotask(drawList);
    return h('div.stack',
      h('p.muted', { style: { lineHeight: 1.55 } }, 'Which fonts the assistant may use for each language. Turn off the ones that don’t look right to you, or add your own font files.'),
      h('div.settings-font-tools',
        h('label.field', { style: { flex: 1 } }, 'Language', h('select', {
          onchange: e => { fontLang = e.target.value; fontQuery = ''; try { localStorage.setItem('settings:fontLang', fontLang); } catch {} draw(); } },
          Object.entries(PROFILES).map(([k, v]) => h('option', { value: k, selected: k === fontLang }, v.name + (s.fonts?.[k] ? ` · ${s.fonts[k].length} on` : ''))))),
        h('label.field', { style: { flex: 1 } }, 'Search', h('input', { value: fontQuery, placeholder: 'Font name', spellcheck: false, oninput: e => { fontQuery = e.target.value; drawList(); } })),
        h('div.row', { style: { gap: '6px', paddingBottom: '2px' } },
          h('button.sm', { onclick: () => saveList(null), title: 'Allow every font that covers this language' }, 'All on'),
          h('button.sm', { onclick: () => saveList([]), title: 'Turn every font off, then turn on the ones you want' }, 'All off'),
          upload, h('button.sm', { onclick: () => upload.click() }, icon('upload'), 'Add font files…'))),
      status, grid, more, pairsBox,
      details('About custom font files', h('div.hint', 'Your fonts live in lib/fonts/ (drop .ttf, .otf, .woff or .woff2 files there, or add them here): the family, weights and languages come from the file. Commit them only if their licence allows.')));
  }

  let models = null;
  function modelPicker() {
    const input = h('input', { value: s.openrouterModel, list: 'or-models', spellcheck: false, placeholder: 'anthropic/claude-opus-5.5',
      onchange: async e => { s = await save({ openrouterModel: e.target.value.trim() }); toast('OpenRouter model saved'); } });
    const dl = h('datalist#or-models');
    const note = h('div.hint', 'Only models that can use tools are listed. Models that accept images can look at frames.');
    (async () => {
      try {
        models ??= await api.get('/api/openrouter/models');
        fill(dl, ...models.map(m => h('option', { value: m.id }, `${m.name} · $${m.in.toFixed(2)}/$${m.out.toFixed(2)} per M tokens${m.image ? ' · images' : ''}`)));
        const cur = models.find(m => m.id === s.openrouterModel);
        if (cur) note.textContent = `${cur.name}: $${cur.in.toFixed(2)} in / $${cur.out.toFixed(2)} out per million tokens${cur.image ? ', can look at frames' : ', text only (cannot look at frames)'}.`;
      } catch { note.textContent = 'Could not load the model list from OpenRouter.'; }
    })();
    return h('label.field', 'Model', input, dl, note);
  }
  function assistantSection() {
    const or = s.keys.find(k => k.name === 'OPENROUTER_API_KEY');
    const keysLink = () => h('button.sm', { onclick: () => selectSection('keys') }, icon('key'), 'Manage API keys');
    return h('div.stack',
      h('div.stack',
        h('label.field', 'Provider', h('div.seg', ['claude', 'openrouter'].map(p => h('button' + (s.provider === p ? '.on' : ''), {
          type: 'button', 'aria-pressed': s.provider === p, onclick: async () => { s = await save({ provider: p }); draw(); } },
          p === 'claude' ? 'Claude Code' : 'OpenRouter')))),
        h('p.muted', { style: { lineHeight: 1.55 } }, s.provider === 'claude'
          ? 'Runs your local Claude Code in the repository, with your Claude subscription or API key. It follows CLAUDE.md and the production guide, edits files and runs the tools; commands outside the editor’s allow-list are refused, never prompted.'
          : 'Sends the conversation to OpenRouter. The editor gives the model tools to read the repository, edit this video’s files, run checks and pipeline steps, and look at frames.')),
      s.provider === 'claude'
        ? h('div.stack',
          s.claude.authenticated ? h('div.callout.ok', icon('check'), ' ', h('b', 'Claude Code is signed in'), ` · ${s.claude.version}`)
            : h('div.callout.bad', h('b', s.claude.installed ? 'Claude Code is not signed in.' : 'Claude Code is not installed.'),
              ' Sign in to Claude Code with an Anthropic plan, or choose OpenRouter and add its key in API keys.', keysLink()),
          h('div.settings-fields',
          h('label.field', 'Model', h('select', { onchange: async e => { s = await save({ claudeModel: e.target.value }); } },
            CLAUDE_MODELS.map(([v, l]) => h('option', { value: v, selected: s.claudeModel === v }, l)))),
          h('label.field', 'Effort', h('select', { onchange: async e => { s = await save({ claudeEffort: e.target.value }); } },
            EFFORT.map(([v, l]) => h('option', { value: v, selected: s.claudeEffort === v }, l))))))
        : h('div.stack', !or?.set && h('div.callout.warn', 'Add your OpenRouter key to use it.', keysLink()), modelPicker()));
  }
  function writingSection() {
    return h('div.stack',
        h('p.muted', { style: { lineHeight: 1.55 } }, 'How the assistant writes the story and the on-screen text. A video can override this in its Edit panel (Video → Brief).'),
        h('label.field', 'Theological perspective', h('input', { value: s.perspective, onchange: async e => { s = await save({ perspective: e.target.value.trim() || s.writingDefaults.perspective }); toast('Saved'); } })),
        h('label.field', 'Audience', h('input', { value: s.audience, onchange: async e => { s = await save({ audience: e.target.value.trim() || s.writingDefaults.audience }); toast('Saved'); } })),
        h('label.check', { style: { alignItems: 'flex-start', lineHeight: 1.5 } }, h('input', { type: 'checkbox', checked: s.adaptAudience !== false, style: { marginTop: '3px' },
          onchange: async e => { s = await save({ adaptAudience: e.target.checked }); } }),
          h('span', 'Adapt to each article: when an article is evangelistic - written for people who don’t yet follow Jesus - write for the audience below instead, in plain words without church jargon.')),
        h('label.field', 'Audience for evangelistic articles', h('input', { value: s.seekerAudience, onchange: async e => { s = await save({ seekerAudience: e.target.value.trim() || s.writingDefaults.seekerAudience }); toast('Saved'); } })),
        h('div', h('button.sm.ghost', { onclick: async () => { s = await save({ ...s.writingDefaults }); draw(); toast('Back to the defaults'); } }, 'Reset writing defaults')));
  }
  function brandSection() {
    if (!logos && !brandLoading && !brandError) loadBrand();
    return h('div.stack',
        h('p.muted', { style: { lineHeight: 1.55 } }, 'Name this workspace and its exports, then add your logo. SVG is best: it stays sharp at any size and each video can change its colours.'),
        h('div.settings-fields',
          h('label.field', { style: { flex: 1 } }, 'Organization name', h('input', { value: s.organizationName, onchange: async e => { s = await save({ organizationName: e.target.value }); toast('Saved'); } })),
          h('label.field', { style: { flex: 1 } }, 'Article host', h('input', { value: s.articleHost, placeholder: 'example.org', onchange: async e => { s = await save({ articleHost: e.target.value }); toast('Saved'); } })),
          h('label.field', { style: { flex: 1 } }, 'Export prefix', h('input', { value: s.outputPrefix, placeholder: 'gladframe', class: 'mono', onchange: async e => { s = await save({ outputPrefix: e.target.value }); toast('Saved'); } }))),
        h('h4.settings-subtitle', 'Logos'),
        h('div.settings-logo-content', brandLogos()),
        details('Logo file requirements', h('div.hint', 'Saved in lib/brand/ in the repository (commit it to keep it). The editor checks each SVG and refuses scripts, links to other files and live text (convert text to outlines).')));
  }
  function brandLogos() {
    return brandError ? h('div.callout.bad', brandError, h('button.sm', { onclick: () => {
      loadBrand(); fill(panel.querySelector('.settings-logo-content'), brandLogos());
    } }, 'Try again')) : logos ? h('div.settings-logos', logos.map(brandSlot))
      : h('div.settings-loading', { role: 'status' }, 'Loading logos…');
  }
  function musicSection() {
    return h('div.stack',
        h('p.muted', 'Default music preferences for Generate and the assistant’s builds.'),
        h('label.field', 'Production feel',
          h('div.seg', MUSIC_FEELS.map(([v, label]) => h('button' + (s.musicFeel === v ? '.on' : ''), {
            type: 'button', 'aria-pressed': s.musicFeel === v, onclick: async () => { s = await save({ musicFeel: v }); draw(); toast('Music preference saved'); },
          }, label))),
          h('div.hint', MUSIC_FEELS.find(([v]) => v === s.musicFeel)?.[2] || MUSIC_FEELS[0][2])),
        h('label.field', 'Takes per Generate', h('select', { onchange: async e => { s = await save({ musicTakes: +e.target.value }); toast('Saved'); } },
          [1, 2, 3, 4].map(n => h('option', { value: n, selected: (s.musicTakes || 1) === n }, n === 1 ? '1 take' : `${n} takes - pick the best`)))),
        h('div.hint', 'How many Lyria takes the Music tab’s Generate and the assistant’s build make at a time (about $0.08 each). One is usually enough: a take with a quiet intro is re-rolled automatically, and you can always generate another.'));
  }
  function keysSection() {
    const keyGroup = (title, names) => h('div.stack.settings-key-group', h('h4.settings-subtitle', title),
      h('div.keys', s.keys.filter(k => names.includes(k.name)).map(keyRow)));
    return h('div.stack',
        h('p.muted', 'Gemini is required for music. For the assistant, use a signed-in Claude Code subscription or OpenRouter; Opus 5.5 is the OpenRouter default. Sound-effect providers are optional. Keys are saved in .env (git-ignored) and never returned to the page.'),
        keyGroup('Assistant', ['OPENROUTER_API_KEY']),
        keyGroup('Music', ['GEMINI_API_KEY']),
        keyGroup('Sound effects · optional', s.keys.filter(k => !['OPENROUTER_API_KEY', 'GEMINI_API_KEY'].includes(k.name)).map(k => k.name)));
  }
  const renderers = { brand: brandSection, guide: () => h('div.stack', wizardPreference(),
    h('p.muted', 'The guide opens once per browser tab when you visit Videos. You can reopen it anytime with Getting started on the Videos screen.')), writing: writingSection, reading: readingSection, fonts: fontsSection, music: musicSection, assistant: assistantSection, keys: keysSection };
  function draw() {
    const controls = 'input, select, textarea, button, summary, a[href]';
    const focused = panel.contains(document.activeElement) ? [...panel.querySelectorAll(controls)].indexOf(document.activeElement) : -1;
    for (const [id, tab] of tabs) {
      tab.setAttribute('aria-selected', String(id === active));
      tab.tabIndex = id === active ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `settings-tab-${active}`);
    fill(panel, h('h3.settings-title', sections.find(([id]) => id === active)[1]), renderers[active]());
    if (focused >= 0) panel.querySelectorAll(controls)[focused]?.focus({ preventScroll: true });
  }
  draw();
  await modal({ title: 'Settings', body, wide: true, actions: [{ label: 'Done', primary: true, value: true }], onOpen: box => {
    box.classList.add('settings-modal');
    box.setAttribute('aria-modal', 'true');
    box.querySelector('.modal-foot').prepend(h('span.settings-save-note', 'Preferences save automatically'));
    // Keep keyboard navigation inside settings, including the active tab and its controls.
    box.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const focusable = [...box.querySelectorAll('button, input, select, textarea, a[href], summary, [tabindex]')]
        .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
      const first = focusable[0], last = focusable.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
    const compact = matchMedia('(max-width: 680px)');
    const orient = () => nav.setAttribute('aria-orientation', compact.matches ? 'horizontal' : 'vertical');
    orient(); compact.addEventListener('change', orient);
    body.cleanup = () => compact.removeEventListener('change', orient);
  } });
  body.cleanup?.();
  opener?.focus();
  subs.forEach(f => f(cache));
}
