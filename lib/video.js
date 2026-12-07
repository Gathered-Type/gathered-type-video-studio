// Editable compositions: the data contract between a video's page, the tools and the editor (editor/).
//
// The page keeps its content and timing in a JSON block before this script, and its animation in a build()
// that only reads the globals below; the editor rewrites the JSON block and calls setVideo(), so text, scene
// starts, moments and sound levels change without touching the animation code.
//
//   <script type="application/json" id="video">{ "fps": 30, "duration": 29.9, "beat": {...}, ... }</script>
//   <script src="../../lib/video.js"></script>
//   <script> mountVideo({ build() { ...tl.fromTo(...)... ; cue('whoosh', T.s2, 0.3) }, draw: drawFx }); </script>
//
// JSON block (README "Editable videos"):
//   fps, duration            frame rate; length in seconds
//   beat {phase, period}     beat n of the edited music lands at phase + n * period s (tools/analyze_music.py)
//   scenes [{id, name, start, marks}]
//                            start: in beats (the first scene starts at 0 s); marks: {key: beats after the scene
//                            start} - moments inside a scene (a card swipe, the tap), so they move with it
//   text {key: "..." | ["line", ...]}
//                            [data-t="key"] or [data-t="key.2"] gets the text, [data-lines="key"] the lines
//                            joined with <br>; the element sits inside a [data-read] block for readcheck
//   images {key: "file"}     [data-img="key"]: an <img> gets src, anything else a background-image
//   sound {name: {db, mute}} level trims for the cue() calls of one sound (the editor's Sound panel)
//   hidden {key: true}       text keys and parts switched off (the editor's eye buttons): the elements stay in the
//                            layout and the animation, just invisible. Parts are elements marked data-part="key"
//                            (a card, the calendar, the finger tap) - every visible thing a user may want gone
//   labels {key: "Label"}    friendly names for text keys and marks in the editor (optional)
//   brand {key: {"#from": "#to"}}
//                            the logo's colours, per placement: [data-brand="mark"|"logo"] gets the logo from
//                            lib/brand/brand.js inline, filling the element's box; key = data-brand-key, else data-part,
//                            else the logo's name. "#545554": "#ffffff" turns the dark wordmark white; "none" makes a
//                            colour see-through (a knockout). Load ../../lib/brand/brand.js before this script.
//
// Globals for build() and the tools: V, FPS, DURATION, BEAT(n), T[sceneId] (s), M[mark] (s), AT(sceneId, beats),
// cue(name, t, gain, opts), CUES, KM(n) (Khmer digits) and tl, the paused GSAP timeline build() fills.
/* global gsap, unmaskSettled */
var V = JSON.parse(document.getElementById('video').textContent);
var FPS = V.fps || 30, DURATION = V.duration;
var T = {}, M = {}, CUES = [], tl = null;

function BEAT(n) { return V.beat.phase + n * V.beat.period; }
function AT(scene, beats) { return T[scene] + beats * V.beat.period; }
function KM(n) { return String(n).replace(/\d/g, d => '០១២៣៤៥៦៧៨៩'[d]); }

// Sound lives next to the picture: t is when the effect's loudest point hits (audio/sfx_<name>.json), or its start
// with { start: true } (ambiences); af adds ffmpeg filters. tools/timeline.mjs lists the cues, the mix plays them.
function cue(name, t, gain, opts = {}) {
  const trim = (V.sound || {})[name] || {};
  if (trim.mute) return;
  CUES.push({ name, t: Math.round(t * 1000) / 1000, gain: +(gain * Math.pow(10, (trim.db || 0) / 20)).toFixed(4), ...opts });
}

// the logo with some of its colours swapped: one pass, so {"#a": "#b", "#b": "#a"} swaps them
const SAFE_COLOUR = /^(#[0-9a-f]{3,8}|none|transparent|currentColor|[a-z]{3,20}|rgba?\([\d.,\s%]+\))$/i;
function brandSvg(name, map = {}, n = 0) {
  const b = (window.BRAND || {})[name];
  if (!b) return '';
  return b.svg.replace(/#[0-9a-f]{6}(?![\w-])/g, c => (SAFE_COLOUR.test(map[c] || '') ? map[c] : c))
    .split(`b-${name}-`).join(`b-${name}${n}-`);   // each copy its own ids, so two placements can't share a gradient
}

function textOf(key) { return key.split('.').reduce((o, p) => o?.[p], V.text) ?? ''; }

const hiddenStyle = document.createElement('style');
hiddenStyle.textContent = '[data-hidden] { visibility: hidden !important; }' +
  // Mark the outer text block, not a line or a flex lockup's individual words.
  '[data-center="frame"] { position: absolute; left: 140px; right: 140px; width: auto; text-align: center; }';
document.head.append(hiddenStyle);

function applyData() {
  FPS = V.fps || 30; DURATION = V.duration;
  for (const k of Object.keys(T)) delete T[k];
  for (const k of Object.keys(M)) delete M[k];
  V.scenes.forEach((sc, i) => {
    T[sc.id] = i ? BEAT(sc.start) : 0;
    for (const [k, b] of Object.entries(sc.marks || {})) M[k] = T[sc.id] + b * V.beat.period;
  });
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = textOf(el.dataset.t); });
  document.querySelectorAll('[data-lines]').forEach(el => {
    const v = textOf(el.dataset.lines), lines = Array.isArray(v) ? v : [v];
    el.replaceChildren(...lines.flatMap((l, i) => (i ? [document.createElement('br'), l] : [l])));
  });
  const hidden = V.hidden || {};
  document.querySelectorAll('[data-t],[data-lines],[data-part]').forEach(el => {
    el.toggleAttribute('data-hidden', !!hidden[(el.dataset.part || el.dataset.t || el.dataset.lines).split('.')[0]]);
  });
  document.querySelectorAll('[data-brand]').forEach((el, i) => {
    const html = brandSvg(el.dataset.brand, (V.brand || {})[el.dataset.brandKey || el.dataset.part || el.dataset.brand], i);
    if (html && el.__brand !== html) { el.innerHTML = html; el.__brand = html; }   // no brand.js: keep what the page drew
    el.setAttribute('data-read-ignore', '');     // a logo isn't reading text (an SVG can hold <style> text)
  });
  document.querySelectorAll('[data-img]').forEach(el => {
    const src = (V.images || {})[el.dataset.img];
    if (!src) return;
    if (el.tagName === 'IMG') el.src = src; else el.style.backgroundImage = `url("${src}")`;
  });
}

function mountVideo({ build, draw = () => {}, timeline = { defaults: { ease: 'power3.out' } }, fonts = [] }) {
  const rebuild = () => {
    if (tl) tl.revert();
    CUES.length = 0;
    tl = gsap.timeline({ paused: true, ...timeline });
    build();
    tl.set({}, {}, DURATION);   // the timeline always spans the whole video
  };
  applyData();
  rebuild();
  window.renderFrame = t => {
    tl.seek(t + 1e-4, false);  // zero-duration sets at exactly 0 would otherwise be skipped on frame 0
    if (typeof unmaskSettled === 'function') unmaskSettled();   // lib/khmer.js: open masks once text lands
    draw(t);
  };
  // The editor calls setVideo(data, t) after every change: new text, timing and sound trims without a reload.
  window.setVideo = (v, t = 0) => { V = v; applyData(); rebuild(); window.renderFrame(t); };
  window.ready = (async () => {
    await document.fonts.ready;
    const sample = [...document.querySelectorAll('[data-t],[data-lines]')].map(el => el.textContent).join(' ') || document.body.innerText || 'Ag';
    await Promise.all(fonts.map(f => document.fonts.load(f, sample)));
    await document.fonts.ready;
    await Promise.all(Object.values(V.images || {}).map(src => { const img = new Image(); img.src = src; return img.decode().catch(() => {}); }));
    // Build again now that the web fonts are in: GSAP turns CSS transforms such as translateX(-50%) into pixels when
    // a tween is created, and the first build measured the fallback font (the renderer and the editor must agree).
    rebuild();
    window.renderFrame(0);
    return { fonts: fonts.map(f => [f, document.fonts.check(f, sample)]), T };
  })();
}
