"""Music edit + sound-effect mix + loudness normalisation for Gladframe videos.

Used from each video's mix.py:

    import sys; sys.path.insert(0, '../../tools')
    from mixlib import Music, mix, page_cues
    music = Music('audio/music_a.mp3', offset=1.47)                     # simple trim, or:
    music = Music('audio/music_a.mp3', segments=[(1.47, 7.50), (4.48, 7.50), (7.50, 16.54), (19.54, 33.0)])
    mix(music, page_cues(), duration=29.9)

page_cues() reads the cue('name', t, gain) calls in index.html (via tools/timeline.mjs), so the sound is timed
from the same constants as the picture; t is when the effect's loudest point should hit (loudest_at comes
from audio/sfx_<name>.json or library/sfx/index.json), or its start for cues marked { start: true }.
mix() also accepts a plain list of (name, start_seconds, gain[, extra_ffmpeg_filters]).

Rules baked in (see README "Audio"): SFX gains stay below 1 (effects are peak-normalised near 0 dBFS and
would make the limiter duck the music), a single static gain brings the mix to -14 LUFS, and a limiter holds
true peak around -2 dBTP (AAC encoding adds up to ~1 dB of overshoot on bright transients).
After mixing it prints each cue's level against the music at that moment and the loudness of every scene,
and draws audio/mix.png (waveform, scene starts in cyan, cues in yellow).
"""
import array
import json
import math
import os
import subprocess
from itertools import accumulate

HERE = os.path.dirname(os.path.abspath(__file__))
LIBRARY = os.path.join(HERE, '..', 'library', 'sfx')
WORKING_LIBRARY = os.path.abspath(os.path.expanduser(
    os.environ.get('GLADFRAME_SFX_LIBRARY') or os.path.join(LIBRARY, 'local')))
SR = 48000


def run(args):
    return subprocess.run(['ffmpeg', '-hide_banner', *args], capture_output=True, text=True, check=True).stderr


class Music:
    """A music source plus either a start offset or a list of (start, end) segments to splice.

    Segments should start/end ~20 ms before beat onsets so attacks are not clipped; 8 ms fades at every
    splice avoid clicks. Pick splice bars with tools/analyze_music.py.
    """

    def __init__(self, path, offset=0.0, segments=None, gain=0.9):
        self.path, self.offset, self.segments, self.gain = path, offset, segments, gain

    def render(self, out='audio/music_edit.wav'):
        if not self.segments:
            run(['-y', '-ss', str(self.offset), '-i', self.path, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_f32le', out])
            return out
        parts, labels = [], []
        for i, (a, b) in enumerate(self.segments):
            d = b - a
            parts.append(f'[0:a]atrim={a:.4f}:{b:.4f},asetpts=PTS-STARTPTS,aresample=48000,'
                         f'afade=t=in:d=0.008,afade=t=out:st={d - 0.008:.4f}:d=0.008[p{i}]')
            labels.append(f'[p{i}]')
        parts.append(''.join(labels) + f'concat=n={len(self.segments)}:v=0:a=1[cat]')
        run(['-y', '-i', self.path, '-filter_complex', ';'.join(parts), '-map', '[cat]', '-c:a', 'pcm_f32le', out])
        return out


def sfx_path(name):
    for path in [os.path.join('audio', f'sfx_{name}.{ext}') for ext in ('flac', 'wav', 'mp3')] + \
                [os.path.join(WORKING_LIBRARY, 'sounds', f'{name}.{ext}') for ext in ('flac', 'wav', 'mp3')] + \
                [os.path.join(LIBRARY, f'{name}.{ext}') for ext in ('flac', 'wav', 'mp3')]:
        if os.path.exists(path):
            return path
    raise FileNotFoundError(
        f'no sound effect named {name!r} in audio/, {WORKING_LIBRARY}/sounds/, or library/sfx/')


def loudest_at(name):
    """Offset of the effect's loudest 10 ms from its start (audio/sfx_<name>.json, else library/sfx/index.json)."""
    local = os.path.join('audio', f'sfx_{name}.json')
    if os.path.exists(local):
        with open(local) as fh:
            return json.load(fh)['loudest_at']
    with open(os.path.join(LIBRARY, 'index.json')) as fh:
        return json.load(fh)[name]['loudest_at']


def page_cues(page_dir='.', refresh=True, skip_missing=False):
    """The cue() calls of index.html as mix() entries. Runs tools/timeline.mjs to refresh audio/cues.json."""
    if refresh:
        try:
            subprocess.run(['node', os.path.join(HERE, 'timeline.mjs'), page_dir, '--json'], check=True, capture_output=True, timeout=120)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, FileNotFoundError) as e:
            print(f'warning: could not refresh audio/cues.json from index.html ({e}); using the existing file')
    with open(os.path.join(page_dir, 'audio', 'cues.json')) as fh:
        cues = json.load(fh)['cues']
    out = []
    for c in cues:
        try:
            sfx_path(c['name'])
            start = c['t'] if c.get('start') else c['t'] - loudest_at(c['name'])
        except (FileNotFoundError, KeyError) as e:
            if not skip_missing:
                raise
            print(f'warning: skipping sound cue {c["name"]!r}: {e}')
            continue
        out.append((c['name'], round(start, 4), c['gain'], *([c['af']] if c.get('af') else [])))
    return out


def _mono(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = array.array('f')
    x.frombytes(raw)
    return x


def _rms_db(prefix, a, b):
    a, b = max(0, a), min(len(prefix) - 1, b)
    if b <= a:
        return -120.0
    return 10 * math.log10((prefix[b] - prefix[a]) / (b - a) + 1e-12)


def report(music, sfx, duration, out='audio/mix.wav'):
    """Each cue's level (its loudest 100 ms x gain) against the music around its hit (400 ms), loudness per
    scene, and audio/mix.png. Accents usually sit 2-8 dB under the music; a bed (birds, room) 10-15 dB under."""
    m = _mono('audio/music_edit.wav')
    mp = list(accumulate((v * v for v in m), initial=0.0))
    peaks = {}
    rows = []
    for name, start, gain, *_ in sfx:
        if name not in peaks:
            x = _mono(sfx_path(name))
            xp = list(accumulate((v * v for v in x), initial=0.0))
            w = int(0.1 * SR)
            peaks[name] = max((_rms_db(xp, i, i + w) for i in range(0, max(1, len(x) - w), SR // 100)), default=-120.0)
        try:
            hit = start + loudest_at(name)
        except (KeyError, FileNotFoundError):
            hit = start
        lvl = peaks[name] + 20 * math.log10(gain)
        mus = _rms_db(mp, int((hit - 0.2) * SR), int((hit + 0.2) * SR)) + 20 * math.log10(music.gain)
        rows.append((hit, name, lvl, mus))
    print('cue levels (effect loudest 100 ms vs music 400 ms around the hit):')
    for hit, name, lvl, mus in sorted(rows):
        print(f'  {hit:6.2f}s  {name:9s} {lvl:6.1f} dB vs music {mus:6.1f} dB  -> {lvl - mus:+5.1f} dB')

    scenes = []
    if os.path.exists('audio/cues.json'):
        with open('audio/cues.json') as fh:
            scenes = json.load(fh).get('scenes', [])
    if scenes:
        parts = []
        for i, s in enumerate(scenes):
            end = scenes[i + 1]['t'] if i + 1 < len(scenes) else duration
            r = run(['-ss', f'{s["t"]:.3f}', '-t', f'{end - s["t"]:.3f}', '-i', out, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'])
            parts.append(f'{s["name"]} {r[r.rindex("I:"):].split()[1]}')
        print('scene loudness (LUFS): ' + ', '.join(parts))

    width, height = 1800, 260
    boxes = [f'drawbox=x={int(s["t"] / duration * width)}:y=0:w=3:h={height}:color=cyan@0.9:t=fill' for s in scenes]
    boxes += [f'drawbox=x={int(h / duration * width)}:y=0:w=3:h=30:color=yellow@0.95:t=fill' for h, *_ in rows]
    run(['-y', '-i', out, '-filter_complex', f'[0:a]aformat=channel_layouts=mono,showwavespic=s={width}x{height}:scale=sqrt:colors=white'
         + ''.join(',' + b for b in boxes), '-frames:v', '1', 'audio/mix.png'])
    print('waveform with scene starts (cyan) and cues (yellow): audio/mix.png')


def mix(music, sfx, duration, out='audio/mix.wav', fade_out=0.5, target_lufs=-14.0, show_report=True):
    """sfx: page_cues(), or a list of (name, start_seconds_in_video, gain[, extra_ffmpeg_filters]).

    Names resolve to audio/sfx_<name>.flac|.wav|.mp3 (tools/sfx.py writes .flac), then library/sfx/<name>.flac|.mp3.
    The optional 4th item is appended to that effect's filter chain, e.g. 'afade=t=out:st=2.2:d=2.2' to fade a
    long effect early.
    """
    os.makedirs('audio', exist_ok=True)
    edited = music.render()
    inputs = ['-t', str(duration), '-i', edited]
    for name, *_ in sfx:
        inputs += ['-i', sfx_path(name)]
    f = [f'[0:a]afade=t=in:d=0.05,afade=t=out:st={duration - fade_out}:d={fade_out},volume={music.gain}[m]']
    labels = ['[m]']
    for i, (name, start, gain, *extra) in enumerate(sfx, 1):
        ms = max(0, int(start * 1000))
        chain = f'aresample=48000,aformat=channel_layouts=stereo,volume={gain}' + (',' + extra[0] if extra else '')
        f.append(f'[{i}:a]{chain},adelay={ms}|{ms}[s{i}]')
        labels.append(f'[s{i}]')
    f.append(''.join(labels) + f'amix=inputs={len(labels)}:normalize=0:dropout_transition=0,atrim=0:{duration}[mix]')
    run(['-y', *inputs, '-filter_complex', ';'.join(f), '-map', '[mix]', '-ar', '48000', '-c:a', 'pcm_f32le', 'audio/premix.wav'])

    r = run(['-i', 'audio/premix.wav', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'])
    loud = float(r[r.rindex('I:'):].split()[1])
    gain = target_lufs - loud
    run(['-y', '-i', 'audio/premix.wav', '-af', f'volume={gain:.2f}dB,alimiter=limit=0.79:attack=3:release=60:level=false',
         '-ar', '48000', '-c:a', 'pcm_s16le', out])
    r = run(['-i', out, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'])
    final = r[r.rindex('I:'):].split()[1]
    peak = r[r.rindex('Peak:'):].split()[1]
    print(f'mix: premix {loud:.1f} LUFS, gain {gain:+.2f} dB -> {final} LUFS, true peak {peak} dBFS -> {out}')
    if show_report:
        report(music, sfx, duration, out)
    return out
