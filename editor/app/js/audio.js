// Playback in the editor: the music edit (audio/music_edit.wav) plus every cue() of the page, so sound follows
// picture while you edit - level trims included (the page applies them in cue()), ambience fades approximated.
// Also plays single clips (music takes, effect takes, library sounds) for auditioning in the panels.

const MUSIC_GAIN = 0.55, SFX_GAIN = 1.6;    // rough balance of the real mix (tools/mixlib.py normalises to -14 LUFS)

export function createAudio() {
  let ctx = null;
  const buffers = new Map();                // url -> Promise<AudioBuffer>
  let playing = null, clip = null;
  const listeners = new Set();
  const emit = () => listeners.forEach(f => f());

  const ac = () => (ctx ??= new AudioContext());
  function load(url) {
    if (!url) return Promise.resolve(null);
    if (!buffers.has(url)) {
      buffers.set(url, fetch(url, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(b => ac().decodeAudioData(b)).catch(() => { buffers.delete(url); return null; }));
    }
    return buffers.get(url);
  }
  function invalidate(match) {
    for (const k of [...buffers.keys()]) if (!match || k.includes(match)) buffers.delete(k);
  }

  // fades from cue({ af: 'afade=t=in:d=1.2,afade=t=out:st=7.5:d=2.5' })
  function fades(af, gain, g, at, offset) {
    const t0 = at + offset;   // context time of the clip's start
    g.gain.setValueAtTime(gain, 0);
    for (const m of String(af || '').matchAll(/afade=t=(in|out)(?::st=([\d.]+))?:d=([\d.]+)/g)) {
      const st = +(m[2] || 0), d = +m[3];
      if (m[1] === 'in') { g.gain.setValueAtTime(0.0001, Math.max(0, t0 + st)); g.gain.linearRampToValueAtTime(gain, Math.max(0, t0 + st + d)); }
      else { g.gain.setValueAtTime(gain, Math.max(0, t0 + st)); g.gain.linearRampToValueAtTime(0.0001, Math.max(0, t0 + st + d)); }
    }
  }

  // play({ from, duration, music: url, cues: [{name, t, gain, start, af}], sounds: {name: {url, loudest_at}}, fadeOut, onTick, onEnd })
  // fadeOut: seconds of fade at the end, like the mix (project.json "mix": {"fade_out"})
  async function play({ from, duration, music, cues, sounds, fadeOut = 0, onTick, onEnd }) {
    stopAll();
    const c = ac();
    if (c.state === 'suspended') await c.resume();
    const token = {};
    playing = token;
    const [mbuf, ...sbufs] = await Promise.all([load(music), ...cues.map(q => load(sounds[q.name]?.url))]);
    if (playing !== token) return;
    const t0 = from, c0 = c.currentTime + 0.06, nodes = [];
    const musicFade = c.createGain();       // the end fade - on the music only, like tools/mixlib.py
    musicFade.connect(c.destination);
    if (fadeOut > 0) {
      const fs = duration - fadeOut, at = s => c0 + (s - t0);
      musicFade.gain.setValueAtTime(t0 >= fs ? Math.max(0.0001, (duration - t0) / fadeOut) : 1, c0);
      if (t0 < fs) musicFade.gain.setValueAtTime(1, at(fs));
      musicFade.gain.linearRampToValueAtTime(0.0001, at(duration));
    }
    const src = (buf, when, offset, gain, af, cueAt, out = c.destination) => {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; s.connect(g).connect(out);
      if (af) fades(af, gain, g, c0 + (cueAt - t0), 0); else g.gain.value = gain;
      s.start(when, offset);
      nodes.push(s);
    };
    if (mbuf) src(mbuf, c0, Math.min(t0, mbuf.duration), MUSIC_GAIN, null, null, musicFade);
    cues.forEach((q, i) => {
      const buf = sbufs[i];
      if (!buf) return;
      const at = q.start ? q.t : q.t - (sounds[q.name]?.loudest_at || 0);
      if (at + buf.duration < t0) return;
      src(buf, c0 + Math.max(0, at - t0), Math.max(0, t0 - at), q.gain * SFX_GAIN, q.af, at);
    });
    playing = { token, nodes, raf: 0 };
    const tick = () => {
      if (!playing || playing.token !== token) return;
      const s = t0 + c.currentTime - c0;
      if (s >= duration) { stopAll(); onEnd?.(); return; }
      onTick(Math.max(t0, s));
      playing.raf = requestAnimationFrame(tick);
    };
    tick();
    emit();
  }
  function stop() {
    if (!playing) return;
    if (playing.nodes) { playing.nodes.forEach(n => { try { n.stop(); } catch {} }); cancelAnimationFrame(playing.raf); }
    playing = null;
    emit();
  }
  // a single clip; resolves when it ends or is stopped. key identifies what is playing (for play buttons).
  async function playClip(url, key, { from = 0, gain = 1 } = {}) {
    stopAll();
    const c = ac();
    if (c.state === 'suspended') await c.resume();
    const me = { key, url, node: null, started: 0, from };
    clip = me;
    emit();
    const buf = await load(url);
    if (clip !== me) return;
    if (!buf) { clip = null; emit(); throw new Error('could not load ' + url); }
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; g.gain.value = gain; s.connect(g).connect(c.destination);
    s.onended = () => { if (clip === me) { clip = null; emit(); } };
    me.node = s; me.started = c.currentTime; me.duration = buf.duration;
    s.start(0, from);
    emit();
  }
  function stopClip() { if (!clip) return; try { clip.node?.stop(); } catch {} clip = null; emit(); }
  function stopAll() { stop(); stopClip(); }
  const clipTime = () => (clip?.node ? clip.from + ac().currentTime - clip.started : null);

  return {
    load, invalidate, play, stop, playClip, stopClip, stopAll, clipTime,
    get playing() { return !!playing; }, get clipKey() { return clip?.key ?? null; }, get clipDuration() { return clip?.duration ?? null; },
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    close() { stopAll(); ctx?.close(); },
  };
}

// Peak envelope of a buffer at `perSecond` points per second (for waveforms).
export function peaks(buf, perSecond = 100) {
  const ch = buf.getChannelData(0), per = buf.sampleRate / perSecond, out = new Float32Array(Math.ceil(ch.length / per));
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let j = Math.floor(i * per), e = Math.min(ch.length, Math.floor((i + 1) * per)); j < e; j += 8) m = Math.max(m, Math.abs(ch[j]));
    out[i] = m;
  }
  return out;
}
export function drawWave(canvas, env, { perSecond = 100, from = 0, to = null, color = '#5b5b68', marks = [], playhead = null, fade = null, stopAt = null } = {}) {
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, r.width * 2); canvas.height = Math.max(1, r.height * 2);
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, mid = H / 2;
  g.clearRect(0, 0, W, H);
  if (!env) return;
  const end = to ?? env.length / perSecond, k = W / (end - from);
  g.fillStyle = color;
  // fade: [start, end] seconds of the end fade - the waveform tapers the way the mix will; nothing plays after stopAt
  for (let px = 0; px < W; px++) {
    const s = from + px / k;
    let v = env[Math.floor(s * perSecond)] || 0;
    if (stopAt != null && s > stopAt) v = 0;
    else if (fade && s > fade[0]) v *= Math.max(0, (fade[1] - s) / (fade[1] - fade[0]));
    g.fillRect(px, mid - v * mid * 0.95, 1, Math.max(1, v * mid * 1.9));
  }
  for (const m of marks) { g.fillStyle = m.color || 'rgba(255,255,255,.25)'; g.fillRect((m.t - from) * k, 0, m.w || 2, H); }
  if (playhead != null) { g.fillStyle = '#f06a3c'; g.fillRect((playhead - from) * k - 1, 0, 3, H); }
}
