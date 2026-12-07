// The timeline: ruler (scrub), scenes (drag edges to retime: roll, or ⌥ ripple), reading-time bars, moments
// (marks), sound cues and the music with its beat grid. Scene starts and marks snap to beats.
import { h, icon, humanize, fill } from './ui.js';
import { drawWave } from './audio.js';
import { isShort } from './reading.js';

const COLORS = ['--scene-1', '--scene-2', '--scene-3', '--scene-4', '--scene-5', '--scene-6'].map(v => `var(${v})`);
export const sceneColor = i => COLORS[i % COLORS.length];

export function createTimeline(E) {
  let snap = 1;
  const ruler = h('div.track.ruler'), scenes = h('div.track.lane-scenes'), reading = h('div.track.lane-reading'), marks = h('div.track.lane-marks'),
    sound = h('div.track.lane-sound'), wave = h('canvas'), music = h('div.track.lane-music', wave), grid = h('div.beatgrid'), endline = h('div.endline'),
    playhead = h('div.playhead');
  const lanes = h('div.lanes', grid,
    h('div.lane', h('label', 'Time'), ruler), h('div.lane', h('label', 'Scenes'), scenes), h('div.lane', h('label', 'Reading time'), reading),
    h('div.lane', h('label', 'Moments'), marks), h('div.lane', h('label', 'Sound'), sound), h('div.lane', h('label', 'Music'), music), endline, playhead);
  const clock = h('div.clock');
  const playBtn = h('button.icon', { onclick: () => E.togglePlay(), title: 'Play / pause (space)' }, icon('play'));
  const snapSeg = h('div.seg', [[1, 'Beat'], [0.5, '½ beat'], [0, 'Off']].map(([v, l]) => h('button' + (v === snap ? '.on' : ''), { onclick: e => {
    snap = v; [...snapSeg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, l)));
  const hint = h('span.muted', { style: { fontSize: '12px' } });
  const el = h('div.tl', h('div.transport', playBtn, clock, h('span.muted', { style: { fontSize: '12px' } }, 'Snap'), snapSeg, h('div.spacer'), hint), lanes);
  let tip = null;
  const showTip = (e, text) => { tip ??= document.body.appendChild(h('div.tl-tip')); tip.textContent = text; tip.style.left = e.clientX + 12 + 'px'; tip.style.top = e.clientY - 34 + 'px'; };
  const hideTip = () => { tip?.remove(); tip = null; };

  const V = () => E.view;
  const hasBeat = () => V().beat && !V().beat.none;   // a page without BEAT(): seconds only
  const P = () => V().beat.period, BEAT = n => V().beat.phase + n * P(), toBeat = s => (s - V().beat.phase) / P();
  const sceneT = i => (i ? BEAT(V().scenes[i].start) : 0);
  const sceneEnd = i => (i + 1 < V().scenes.length ? sceneT(i + 1) : V().duration);
  const box = () => scenes.getBoundingClientRect();
  const pxPerS = () => box().width / Math.max(30, V().duration + 0.4);
  const tx = s => s * pxPerS();
  const lab = () => parseFloat(getComputedStyle(el).getPropertyValue('--lab')) || 118;
  const x = s => lab() + tx(s);
  const fromX = clientX => (clientX - box().left) / pxPerS();
  const snapBeats = (b, alt) => { const q = alt ?? snap; return q ? Math.round(b / q) * q : Math.round(b * 100) / 100; };

  function drag(move, done) {
    document.body.style.cursor = 'ew-resize';
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.style.cursor = ''; hideTip(); done?.(); E.commit(); E.renderAll(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  function handle(parent, s, onMove, title) {
    const hd = h('div.handle' + (E.editable ? '' : '.locked'), { style: { left: tx(s) + 'px' }, title: E.editable ? title : '' });
    parent.append(hd);
    if (!E.editable) return;
    hd.onpointerdown = e => {
      e.stopPropagation(); hd.classList.add('drag');
      drag(ev => { const r = onMove(snapBeats(toBeat(fromX(ev.clientX)), ev.shiftKey ? 0.5 : undefined), ev); E.liveApply(); if (r) showTip(ev, r); }, () => hd.classList.remove('drag'));
    };
  }

  function renderRuler() {
    if (!V()) return;
    fill(ruler);
    const d = Math.max(30, V().duration);
    for (let s = 0; s <= d; s++) {
      ruler.append(h('i.tick', { style: { left: tx(s) + 'px', height: (s % 5 ? 5 : 9) + 'px' } }));
      if (s % 2 === 0 && s) ruler.append(h('span.n', { style: { left: tx(s) + 'px' } }, s + 's'));
    }
    fill(grid);
    if (hasBeat()) for (let n = 0; BEAT(n) <= V().duration; n++) grid.append(h('i' + (n % 4 ? '' : '.bar'), { style: { left: tx(BEAT(n)) + 'px' } }));
    endline.style.left = x(V().duration) + 'px';
  }
  function renderScenes() {
    if (!V()) return;
    fill(scenes);
    const v = V();
    v.scenes.forEach((sc, i) => {
      const a = sceneT(i), z = sceneEnd(i), beats = (i + 1 < v.scenes.length ? v.scenes[i + 1].start : toBeat(v.duration)) - (i ? sc.start : toBeat(0));
      scenes.append(h('div.scene' + (i === E.sel ? '.sel' : ''), {
        style: { left: tx(a) + 'px', width: Math.max(4, tx(z) - tx(a) - 2) + 'px', background: sceneColor(i) },
        onpointerdown: e => { E.select(i); E.seek(a + 0.02 + (e.clientX - e.currentTarget.getBoundingClientRect().left) / pxPerS()); } },
      h('div.n', sc.name || humanize(sc.id)), h('div.d', `${(z - a).toFixed(2)} s${hasBeat() ? ` · ${beats.toFixed(beats % 1 ? 1 : 0)} beats` : ''}`)));
      if (i > 0) handle(scenes, a, (b, e) => {       // scene start: roll edit (⌥: ripple the scenes after it)
        const cur = v.scenes[i].start, lo = v.scenes[i - 1].start + 1, endBeat = Math.floor(toBeat(v.duration)) - 1;
        // roll: stay a beat before the next scene (or the end); ripple: the video may grow to 34 s at most
        const hi = e.altKey ? cur + Math.floor((34 - v.duration) / P()) : i + 1 < v.scenes.length ? v.scenes[i + 1].start - 1 : endBeat;
        const nb = Math.min(hi, Math.max(lo, b)), delta = nb - cur;
        if (e.altKey) { for (let k = i; k < v.scenes.length; k++) v.scenes[k].start += delta; v.duration = +(v.duration + delta * P()).toFixed(3); }
        else v.scenes[i].start = nb;
        return `${sc.name}: beat ${v.scenes[i].start} · ${BEAT(v.scenes[i].start).toFixed(2)} s${e.altKey ? ' (ripple)' : ''}`;
      }, 'Drag to move this scene’s start · hold ⌥ to push the later scenes too · ⇧ for half beats');
    });
    handle(scenes, v.duration, b => {                   // the end of the video
      v.duration = +Math.max(BEAT(v.scenes.at(-1).start + 2), Math.min(34, BEAT(b))).toFixed(3);
      return `Video ends at ${v.duration.toFixed(2)} s${v.duration > 30 ? ' - longer than 30 s' : ''}`;
    }, 'Drag to change where the video ends');
  }
  function renderMarks() {
    if (!V()) return;
    fill(marks);
    const v = V();
    v.scenes.forEach((sc, i) => Object.entries(sc.marks || {}).forEach(([k, b]) => {
      const s = sceneT(i) + b * P(), label = v.labels?.[k] || humanize(k);
      marks.append(h('span.mark-l', { style: { left: tx(s) + 'px' } }, label));
      const m = h('div.mark', { style: { left: tx(s) + 'px' }, title: `${label}: beat ${b} of “${sc.name}”` });
      if (E.editable) m.onpointerdown = () => drag(ev => {
        const len = (i + 1 < v.scenes.length ? v.scenes[i + 1].start : toBeat(v.duration)) - sc.start;
        sc.marks[k] = Math.max(0, Math.min(len - 0.5, snapBeats(toBeat(fromX(ev.clientX)) - sc.start, ev.shiftKey ? 0.5 : undefined)));
        E.liveApply(); E.seek(sceneT(i) + sc.marks[k] * P());
        showTip(ev, `${label}: beat ${sc.marks[k]} of ${sc.name}`);
      });
      marks.append(m);
    }));
  }
  function renderReading() {
    if (!V()) return;
    fill(reading);
    const rows = [];
    for (const b of E.reading || []) {
      const a = b.from, z = b.from + Math.max(b.has, 0.3);
      let row = rows.findIndex(end => end <= a - 0.05);
      if (row < 0) { row = rows.length; rows.push(0); }
      rows[row] = z;
      const short = isShort(b);
      reading.append(h('div.rbar' + (short ? '.short' : ''), {
        title: `${b.label}: readable ${b.has.toFixed(1)} s, needs ${b.need.toFixed(1)} s`, onclick: () => E.seek(a + Math.min(0.5, b.has / 2)),
        style: { left: tx(a) + 'px', width: Math.max(8, tx(z) - tx(a)) + 'px', top: 4 + (row % 4) * 14 + 'px' } }, `${b.label} ${b.has.toFixed(1)}/${b.need.toFixed(1)}s`));
    }
  }
  function renderSound() {
    if (!V()) return;
    fill(sound);
    const trims = V().sound || {};
    for (const c of E.cues || []) {
      const muted = trims[c.name]?.mute, len = E.soundLength?.(c.name) ?? 6;
      const el = h('i.cue' + (c.start ? '.bed' : '') + (muted ? '.muted' : '') + (E.selSound === c.name ? '.sel' : ''), {
        style: c.start ? { left: tx(c.t) + 'px', width: Math.max(6, tx(len)) + 'px' } : { left: tx(c.t) + 'px' },
        onmouseenter: e => showTip(e, `${c.name} · ${c.t.toFixed(2)} s · gain ${c.gain}${c.start ? ' (ambience)' : ''}`), onmouseleave: hideTip,
        onclick: () => { hideTip(); E.openSound(c.name); E.seek(c.t); } });
      sound.append(el);
    }
  }
  function renderWave() {
    if (!V()) return;
    const f = E.fadeOut?.() || 0, d = V().duration;
    drawWave(wave, E.musicEnv, { to: Math.max(30, d + 0.4), fade: f ? [d - f, d] : null, stopAt: d });
  }
  function renderPlayhead() {
    if (!V()) return;
    playhead.style.left = x(E.t) + 'px';
    const b = hasBeat() ? toBeat(E.t) : null;
    fill(clock, `${E.t.toFixed(2)} s`, h('small', b == null ? '' : `beat ${b < 0 ? '–' : b.toFixed(1)}`));
  }
  function render() {
    if (!V()) return;
    hint.textContent = E.editable ? 'Drag a scene edge to retime it · ⌥ pushes the later scenes · ⇧ half beats' : 'Preview only: this video has no editable data yet';
    renderRuler(); renderScenes(); renderMarks(); renderReading(); renderSound(); renderWave(); renderPlayhead();
  }
  ruler.onpointerdown = e => {
    ruler.setPointerCapture(e.pointerId); E.stopPlayback(); E.seek(fromX(e.clientX));
    ruler.onpointermove = ev => E.seek(fromX(ev.clientX));
    ruler.onpointerup = () => (ruler.onpointermove = null);
  };
  E.subscribeAudio?.(() => fill(playBtn, icon(E.isPlaying() ? 'pause' : 'play')));
  return { el, render, renderPlayhead, renderSound, renderReading, renderWave, renderScenes: () => { renderScenes(); renderMarks(); } };
}
