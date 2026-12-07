// Edit: the selected scene - its name, start and moments, its on-screen text (with live reading-time meters and
// "not in the article" flags), its images and the sounds it plays - and the video's length.
import { h, icon, humanize, toast, debounce, fill, popover } from '../ui.js';
import { videosApi } from '../api.js';
import { countChars, readingStats, isShort, profileFor } from '../reading.js';
import { sceneColor } from '../timeline.js';

const ZW = /​/g;

export function editPanel(E) {
  const el = h('div');
  const commitSoon = debounce(() => E.commit(), 500);
  const language = () => E.V?.language || E.V?.lang || E.PW?.document?.documentElement?.lang || '';   // '' = from the text's script

  // which text keys and images each scene shows, read from the page itself
  // what each scene shows, read from the page itself: text keys (and their reading block), images, parts
  // (data-part: cards, the calendar, the finger tap...) and any text still written into the page's code
  function sceneContent() {
    const out = E.V.scenes.map(() => ({ text: new Map(), images: new Set(), parts: new Set(), fixed: new Set(), logos: new Map() }));
    const doc = E.PW?.document;
    if (!doc) return out;
    const sceneOf = el => { for (let n = el; n; n = n.parentElement) { const i = E.V.scenes.findIndex(s => s.id === n.id); if (i >= 0) return i; } return -1; };
    doc.querySelectorAll('[data-t],[data-lines]').forEach(n => {
      const key = (n.dataset.t || n.dataset.lines).split('.')[0], i = sceneOf(n);
      const block = n.closest('[data-read-ignore]') ? null : n.closest('[data-read]')?.dataset.read ?? null;
      if (i >= 0 && (!out[i].text.has(key) || (block && !out[i].text.get(key)))) out[i].text.set(key, block);
    });
    doc.querySelectorAll('[data-img]').forEach(n => { const i = sceneOf(n); if (i >= 0) out[i].images.add(n.dataset.img); });
    doc.querySelectorAll('[data-part]').forEach(n => { const i = sceneOf(n); if (i >= 0) out[i].parts.add(n.dataset.part); });
    doc.querySelectorAll('[data-brand]').forEach(n => { const i = sceneOf(n); if (i >= 0) out[i].logos.set(n.dataset.brandKey || n.dataset.part || n.dataset.brand, n.dataset.brand); });
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const txt = n.textContent.trim(), p = n.parentElement;
      if (!txt || p.closest('script, style, [data-t], [data-lines]')) continue;
      const i = sceneOf(p);
      if (i >= 0) out[i].fixed.add(txt.length > 40 ? txt.slice(0, 40) + '…' : txt);
    }
    return out;
  }
  const isHidden = k => !!E.V.hidden?.[k];
  function setHidden(k, on) {
    const hidden = { ...(E.V.hidden || {}) };
    if (on) hidden[k] = true; else delete hidden[k];
    if (Object.keys(hidden).length) E.V.hidden = hidden; else delete E.V.hidden;
    E.change(); draw();
    toast(on ? `“${label(k)}” hidden - it stays in the page, the checks skip it` : `“${label(k)}” shown again`);
  }
  const eye = k => h('button.xs.ghost' + (isHidden(k) ? '.on' : ''), { title: isHidden(k) ? 'Show it again' : 'Hide it', 'aria-label': isHidden(k) ? 'Show' : 'Hide',
    onclick: () => setHidden(k, !isHidden(k)) }, icon(isHidden(k) ? 'eyeOff' : 'eye'));

  // ✨ on a text block: talk about just this text with the assistant
  function blockChat(anchor, key, block, sc) {
    const val = E.V.text[key], lines = [].concat(val ?? '');
    const r = E.reading?.find(b => b.label === block);
    const about = { key, label: label(key), scene: sc.name, lines, reading: r ? { has: +r.has.toFixed(1), need: +r.need.toFixed(1) } : null };
    const go = msg => { pop.close(); E.askAbout(about, msg); };
    const input = h('textarea', { placeholder: 'Say what you want: “rephrase the last line so it sounds warmer”, “what does this say in English?”…',
      onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (input.value.trim()) go(input.value.trim()); } } });
    const quick = [
      r && r.has + 0.05 < r.need && ['Make it fit the time', 'Make it readable in time: shorten it with the article’s own words (keep its zero-width spaces), or lengthen the scene by whole beats if every word matters. Run readcheck.'],
      ['Rephrase it', 'Suggest 2-3 other ways to say this, close to the article’s wording, and tell me in English what each says. Don’t change the page yet.'],
      ['Use the article’s words', 'Rewrite it using the article’s own words as closely as possible (keep its zero-width spaces). Change the page and run readcheck.'],
      ['What does it say?', `Tell me in English what this text says, word by word where it helps, and how it reads to a ${profileFor(language(), [].concat(E.V.text[key] ?? '').join(' ')).name} reader. Don’t change anything.`],
    ].filter(Boolean);
    const pop = popover(anchor, [h('h4', `Ask about “${label(key)}”`), h('div.km', { style: { color: 'var(--muted)', lineHeight: 1.6 } }, lines.join(' / ')),
      h('div.quick', quick.map(([l, m]) => h('button.sm', { onclick: () => go(m) }, l))), input,
      h('div.row', h('span.hint', { style: { margin: 0 } }, 'Follow-ups in the assistant stay about this text.'), h('div.spacer'),
        h('button.sm.primary', { onclick: () => input.value.trim() && go(input.value.trim()) }, icon('send'), 'Ask'))], { width: 380 });
  }
  // Logo colours: a placement of the brand's logo ([data-brand], lib/brand/) with some colours swapped - the JSON
  // block's "brand": {placement: {"#from": "#to" | "none"}} (lib/video.js)
  let logoSeq = 0;
  const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|none|transparent|currentColor|[a-z]{3,20}|rgba?\([\d.,\s%]+\))$/i;   // as lib/video.js
  const recolour = (b, name, map) => b.svg.replace(/#[0-9a-f]{6}(?![\w-])/g, c => (SAFE_COLOUR.test(map[c] || '') ? map[c] : c)).split(`b-${name}-`).join(`b-${name}e${++logoSeq}-`);
  function logoRow(key, name) {
    const b = E.PW?.BRAND?.[name];
    if (!b) return h('div.callout.warn', { style: { fontSize: '12px' } }, `The logo “${name}” isn’t loaded in this page: it needs `, h('code', '<script src="../../lib/brand/brand.js">'),
      ' before lib/video.js, and a logo in Settings → Brand.');
    const map = { ...(E.V.brand?.[key] || {}) };
    const store = m => {
      const all = { ...(E.V.brand || {}) };
      if (Object.keys(m).length) all[key] = m; else delete all[key];
      if (Object.keys(all).length) E.V.brand = all; else delete E.V.brand;
    };
    const set = m => { store(m); E.change(); draw(); };
    const light = c => lum(c) > 0.85;
    const lowOnDark = c => (lum(c) + 0.05) / (0.008 + 0.05) < 3;    // under 3:1 against a near-black background (grey text: yes; brand orange: no)
    const presets = [
      ['Original', {}],
      b.colours.some(lowOnDark) && ['For a dark background', Object.fromEntries(b.colours.filter(lowOnDark).map(c => [c, '#ffffff']))],
      ['All white', Object.fromEntries(b.colours.map(c => [c, light(c) ? 'none' : '#ffffff']))],
      ['All dark', Object.fromEntries(b.colours.map(c => [c, light(c) ? 'none' : '#1a1a1a']))],
    ].filter(Boolean);
    const same = m => JSON.stringify(Object.entries(m).sort()) === JSON.stringify(Object.entries(map).sort());
    const tile = bg => h('div', { style: { flex: 1, height: '44px', background: bg, borderRadius: '6px', padding: '6px', border: '1px solid var(--line)' }, html: recolour(b, name, map) });
    const swatch = c => h('i', { style: { display: 'inline-block', width: '14px', height: '14px', borderRadius: '4px', background: c, border: '1px solid var(--line)', flex: 'none' } });
    return h('div.stack', { style: { gap: '8px', marginBottom: '12px' } },
      h('div.row', h('b', label(key)), h('span.muted', { style: { fontSize: '12px' } }, name === 'mark' ? 'logo mark' : 'full logo')),
      h('div.row', { style: { gap: '6px' } }, tile('#15151a'), tile('#f4f1ea')),
      h('div.row.wrap', { style: { gap: '6px' } }, presets.map(([l, m]) => h('button.xs' + (same(m) ? '.on' : ''), { onclick: () => set(m) }, l))),
      h('div.stack', { style: { gap: '4px' } }, b.colours.map(c => {
        const to = map[c], clear = to === 'none';
        return h('div.row', { style: { gap: '8px', fontSize: '12px' } }, swatch(c), h('span.mono.muted', c), '→',
          h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(to || '') ? to : c, disabled: clear, 'aria-label': `New colour for ${c}`, style: { width: '34px', height: '22px', padding: 0, border: 0, background: 'none' },
            oninput: e => { const m = { ...map, [c]: e.target.value }; if (e.target.value === c) delete m[c]; store(m); E.apply(); },
            onchange: () => { E.change(); draw(); } }),
          h('button.xs.ghost' + (clear ? '.on' : ''), { title: 'See-through: this colour becomes a cut-out that shows the background', onclick: () => { const m = { ...map }; if (clear) delete m[c]; else m[c] = 'none'; set(m); } }, 'see-through'),
          to && !clear && h('button.xs.ghost', { title: 'Back to the original colour', onclick: () => { const m = { ...map }; delete m[c]; set(m); } }, 'reset'));
      })));
  }
  const label = k => E.V.labels?.[k] || humanize(k);
  const P = () => E.V.beat.period;
  const notInArticle = line => E.notInArticle?.includes(String(line).replace(ZW, '').trim());

  function draw() {
    if (!E.status.page) {
      fill(el, h('div.sec', h('div.callout', h('b', 'No composition yet. '), 'When the assistant has built the page, its scenes and text appear here.',
        h('div', { style: { marginTop: '10px' } }, E.status.article && h('button.primary', { onclick: () => E.askBuild() }, icon('sparkles'), 'Build it with the assistant')))));
      return;
    }
    if (!E.editable) {
      fill(el, h('div.sec', h('div.callout.warn', h('b', 'Preview only. '),
        'This page keeps its text and timing in code, so the editor can play, check and render it but not edit it directly. The assistant can convert it to the editable format (lib/video.js) without changing a pixel.',
        h('div', { style: { marginTop: '10px' } }, h('button.primary', { onclick: () => E.ask(
          'Convert this video to the editable lib/video.js contract without changing its rendering: move its text, scene starts (in beats), moments, images and labels into the JSON block and build() into mountVideo, and replace music.py/mix.py with project.json if it has them. Check with node tools/snapshot.mjs, verify.mjs, readcheck.mjs and timeline cues before and after.') },
        icon('sparkles'), 'Make it editable with the assistant')))));
      return;
    }
    if (!E.PW) { fill(el, h('div.empty', 'Loading…')); return; }
    const i = Math.min(E.sel, E.V.scenes.length - 1), sc = E.V.scenes[i], a = E.sceneT(i), z = E.sceneEnd(i), content = sceneContent()[i];
    const beats = (i + 1 < E.V.scenes.length ? E.V.scenes[i + 1].start : (E.V.duration - E.V.beat.phase) / P()) - (i ? sc.start : -E.V.beat.phase / P());
    const nameIn = h('input', { value: sc.name, spellcheck: false, 'aria-label': 'Scene name',
      oninput: e => { sc.name = e.target.value; E.renderAll(); commitSoon(); } });

    const timing = h('div.kv',
      h('span.k', 'Starts'), h('span.v', i ? `beat ${sc.start} · ${a.toFixed(2)} s` : '0.00 s (first scene)'),
      i ? h('span.step', h('button', { title: 'One beat earlier', onclick: () => moveStart(-1) }, '−'), h('button', { title: 'One beat later', onclick: () => moveStart(1) }, '+')) : h('span'),
      h('span.k', 'Length'), h('span.v', `${(z - a).toFixed(2)} s · ${beats.toFixed(beats % 1 ? 1 : 0)} beats`), h('span'),
      ...Object.entries(sc.marks || {}).flatMap(([k, b]) => [
        h('span.k', label(k)), h('span.v', `beat ${b} of the scene · ${(a + b * P()).toFixed(2)} s`),
        h('span.step', h('button', { onclick: () => moveMark(k, -1) }, '−'), h('button', { onclick: () => moveMark(k, 1) }, '+'))]));
    function moveStart(d) {
      const lo = E.V.scenes[i - 1].start + 1, hi = i + 1 < E.V.scenes.length ? E.V.scenes[i + 1].start - 1 : Math.floor((E.V.duration - E.V.beat.phase) / P()) - 1;
      sc.start = Math.min(hi, Math.max(lo, sc.start + d)); E.change(); E.seek(E.sceneT(i)); draw();
    }
    function moveMark(k, d) {
      const len = (E.sceneEnd(i) - E.sceneT(i)) / P();
      sc.marks[k] = Math.max(0, Math.min(Math.floor(len - 0.5), sc.marks[k] + d)); E.change(); E.seek(E.sceneT(i) + sc.marks[k] * P()); draw();
    }

    const blocks = [...content.text.entries()].map(([key, block]) => textBlock(key, block, sc));
    const images = [...content.images].map(k => imageRow(k));
    const parts = [...content.parts];
    const logos = [...content.logos.entries()];
    const fixed = [...content.fixed];
    const cues = E.cues.filter(c => c.t >= a - 0.3 && c.t < z - 0.05);

    fill(el,
      h('div.sec',
        h('h2', `Scene ${i + 1} of ${E.V.scenes.length}`, h('div.spacer'),
          h('button.xs.ghost', { disabled: i === 0, onclick: () => { E.select(i - 1); E.seek(E.sceneT(i - 1) + 0.02); } }, '‹ Prev'),
          h('button.xs.ghost', { disabled: i === E.V.scenes.length - 1, onclick: () => { E.select(i + 1); E.seek(E.sceneT(i + 1) + 0.02); } }, 'Next ›')),
        h('div.scene-name', h('i', { style: { background: sceneColor(i) } }), nameIn), timing),
      h('div.sec', h('h2', 'On-screen text'), blocks.length ? blocks : h('div.hint', 'No text in this scene.')),
      images.length ? h('div.sec', h('h2', 'Images'), images) : null,
      parts.length ? h('div.sec', h('h2', 'Parts'), h('div.parts', parts.map(k => h('div.part' + (isHidden(k) ? '.off' : ''), eye(k), h('span', label(k))))),
        h('div.hint', 'Hide a part you don’t want - it stays in the page, so the animation around it is unchanged. To remove it for good or change it, ask the assistant.')) : null,
      logos.length ? h('div.sec', h('h2', 'Logo colours'), logos.map(([k, name]) => logoRow(k, name)),
        h('div.hint', 'Match the logo to what’s behind it: “For a dark background” turns the dark parts white; “see-through” cuts a colour out. The logo itself is in Settings → Brand.')) : null,
      fixed.length ? h('div.sec', h('h2', 'Text in the page’s code'), h('div.callout.warn', { style: { fontSize: '12px' } }, 'This text is written into the animation code, so it can’t be edited here: ',
        h('span.km', fixed.join(' · ')), h('div', { style: { marginTop: '8px' } }, h('button.sm', { onclick: () => E.ask(`In the scene “${sc.name}”, this text is written into the page’s code instead of the JSON block: ${fixed.join(' | ')}. Move it into the JSON block's text (with labels) and bind it with data-t / data-lines, like the other text, so it can be edited in the editor. Keep the render identical (snapshot, readcheck, verify).`) }, icon('sparkles'), 'Make it editable')))) : null,
      h('div.sec', h('h2', 'Sound in this scene'), cues.length
        ? h('div.row.wrap', cues.map(c => h('button.xs', { onclick: () => E.openSound(c.name), title: `${c.t.toFixed(2)} s · gain ${c.gain}` },
          icon('volume'), c.name, h('span.muted.num', `${(c.t - a).toFixed(2)} s`))))
        : h('div.hint', 'No sound cues start in this scene.'),
        h('div.hint', 'Levels and takes are in the Sound tab; to add or move a cue, ask the assistant.')),
      h('div.sec', h('h2', 'Video'),
        h('div.kv',
          h('span.k', 'Length'), h('span.v', `${E.V.duration.toFixed(2)} s${E.V.duration > 30 ? ' - over 30 s' : ''}`),
          h('span.step', h('button', { title: 'One beat shorter', onclick: () => { E.V.duration = +(E.V.duration - P()).toFixed(3); E.change(); draw(); } }, '−'),
            h('button', { title: 'One beat longer', onclick: () => { E.V.duration = +Math.min(34, E.V.duration + P()).toFixed(3); E.change(); draw(); } }, '+')),
          h('span.k', 'Beat'), h('span.v', `${(60 / P()).toFixed(1)} bpm · beat 0 at ${E.V.beat.phase.toFixed(3)} s`),
          h('button.xs.ghost', { onclick: () => E.setTab('music') }, 'Music ›')),
        h('div.hint', 'Scene starts and moments are in beats, so they stay on the music when the take or its cut changes.'),
        E.project && briefEditor()));
    updateMeters();
  }

  function textBlock(key, block, sc) {
    const val = E.V.text[key], lines = Array.isArray(val) ? val : [val ?? ''];
    const head = h('div.block-head', h('b', label(key)), isHidden(key) && h('span.chip', 'Hidden'),
      lines.some(notInArticle) ? h('span.chip.warn', { title: 'Not found in article.json: have a native reader check it' }, 'Not in the article') : null,
      h('span.need', { dataset: { need: key } }), eye(key),
      h('button.xs.ghost', { title: 'Ask the assistant about this text', onclick: e => blockChat(e.currentTarget, key, block, sc) }, icon('sparkles')));
    const inputs = lines.map((l, n) => {
      const inp = h('input.line-in', { lang: language(), value: l, spellcheck: false, dataset: { key, line: n },
        oninput: e => {
          if (Array.isArray(E.V.text[key])) E.V.text[key][n] = e.target.value; else E.V.text[key] = e.target.value;
          E.apply(); updateNeeds(); commitSoon();
        },
        onfocus: () => { const i = E.sel; if (E.t < E.sceneT(i) || E.t >= E.sceneEnd(i)) E.seek((E.sceneT(i) + E.sceneEnd(i)) / 2); } });
      if (!Array.isArray(val)) return inp;
      return h('div.line-row', inp, lines.length > 1 && h('button.xs.ghost', { title: 'Remove this line', onclick: () => { E.V.text[key].splice(n, 1); E.change(); draw(); } }, icon('x')));
    });
    return h('div.block' + (isHidden(key) ? '.hidden' : ''), head, inputs,
      Array.isArray(val) && h('button.xs.ghost', { style: { marginBottom: '6px' }, onclick: () => { E.V.text[key].push(''); E.change(); draw(); setTimeout(() => el.querySelector(`[data-key="${key}"][data-line="${lines.length}"]`)?.focus()); } }, icon('plus'), 'Line'),
      isHidden(key) ? h('div.hint', 'Hidden: not shown and not checked for reading time.')
        : block ? [h('div.meter', { dataset: { meter: block } }, h('i'), h('b')), h('div.hint', { dataset: { hint: block } })] : h('div.hint', 'Shown as texture, not a reading block.'));
  }

  // Who this video speaks to (project.json "brief"): overrides the Settings defaults for the assistant
  const saveBrief = debounce(() => E.saveProject(), 600);
  function briefEditor() {
    const brief = () => (E.project.brief ||= {});
    const b = E.project.brief || {};
    const presets = [['', 'Default (Settings)'], ['believers', 'Believers (the Settings audience)'], ['seekers', 'Not yet following Jesus (evangelistic)']];
    const custom = b.audience && !presets.some(([v]) => v === b.audience);
    return h('div.stack', { style: { marginTop: '14px', gap: '8px' } }, h('b', { style: { fontSize: '12px' } }, 'Brief for the assistant'),
      h('label.field', 'Audience', h('select', { onchange: e => { if (e.target.value) brief().audience = e.target.value; else delete brief().audience; E.saveProject(); } },
        presets.map(([v, l]) => h('option', { value: v, selected: (b.audience || '') === v }, l)), custom && h('option', { value: b.audience, selected: true }, b.audience))),
      h('label.field', 'Notes (tone, what to emphasise or avoid)', h('textarea', { rows: 2, placeholder: 'e.g. speak to young adults; keep “heaven” language biblical…',
        oninput: e => { brief().notes = e.target.value; saveBrief(); } }, b.notes || '')),
      b.audience && !custom ? null : h('div.hint', 'The assistant picks believers or seekers from the article when this is on Default, and records it here.'));
  }
  function imageRow(k) {
    const file = E.V.images?.[k];
    const pick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const r = await videosApi.upload(E.slug, f);
        E.V.images = { ...E.V.images, [k]: r.file }; E.change(); draw();
        toast(`Using ${r.file}`, { type: 'ok' });
      } catch (err) { toast(err.message, { type: 'bad' }); }
    } });
    return h('div.img-row', h('img', { src: `/videos/${E.slug}/${file}?${Date.now()}`, alt: '' }),
      h('div.stack', { style: { gap: '4px' } }, h('b', label(k)), h('span.muted.mono', file),
        h('div.row', pick, h('button.sm', { onclick: () => pick.click() }, icon('image'), 'Replace…'))));
  }

  function updateNeeds() {
    el.querySelectorAll('[data-need]').forEach(n => {
      const v = E.V.text[n.dataset.need], s = Array.isArray(v) ? v.join(' ') : v ?? '';
      const stat = readingStats(s, language());
      n.textContent = stat.overlong
        ? `${stat.chars} chars · too dense—split (max ${stat.capacity})`
        : `${stat.chars} chars · needs ${stat.need.toFixed(1)} s`;
    });
  }
  function updateMeters() {
    updateNeeds();
    const rd = new Map((E.reading || []).map(b => [b.label, b]));
    el.querySelectorAll('[data-meter]').forEach(m => {
      const b = rd.get(m.dataset.meter), hint = el.querySelector(`[data-hint="${m.dataset.meter}"]`);
      if (!b) { m.querySelector('i').style.width = '0'; if (hint) hint.textContent = E.reading ? 'Never fully visible - check the scene.' : 'Measuring…'; return; }
      const scale = Math.max(b.need, b.has) * 1.15, short = isShort(b);
      m.classList.toggle('short', short);
      m.querySelector('i').style.width = (b.has / scale * 100) + '%';
      m.querySelector('b').style.left = (b.need / scale * 100) + '%';
      if (hint) {
        const beats = Math.ceil((b.need - b.has) / P());
        hint.className = 'hint' + (short ? ' bad' : '');
        hint.textContent = b.overlong ? `Too much text for one screen—shorten it or split it into sequential phrases (max ${b.capacity} characters)`
          : short ? `Readable for ${b.has.toFixed(1)} s, needs ${b.need.toFixed(1)} s: lengthen the scene by ${beats} beat${beats > 1 ? 's' : ''} or shorten the text`
          : `Readable for ${b.has.toFixed(1)} s (needs ${b.need.toFixed(1)} s)`;
      }
    });
  }

  const quiet = () => { if (!el.contains(document.activeElement)) draw(); else updateMeters(); };   // never redraw under the cursor
  const offs = [E.on('select', draw), E.on('data', quiet), E.on('reading', updateMeters), E.on('saved', () => { if (!el.contains(document.activeElement)) draw(); }),
    E.on('change', () => { if (!el.contains(document.activeElement)) draw(); }),
    E.on('focus-text', key => { const inp = el.querySelector(`[data-key="${key.split('.')[0]}"][data-line="${key.split('.')[1] ?? 0}"]`) || el.querySelector(`[data-key="${key.split('.')[0]}"]`); inp?.focus(); inp?.select(); })];
  return { el, show: draw, destroy: () => offs.forEach(f => f()) };
}
