"""Measure a music take so the visuals can be timed to it.

  .venv/bin/python tools/analyze_music.py videos/<slug>/audio/music_a.mp3 [--png sheet.png] [--json]

Prints: loudness envelope (0.5s), silences, onsets, the fitted beat grid (period + phase), a suggested
trim offset that puts beat 0 at 0.05s in the video, and a per-bar harmony (chroma) table used to pick
seamless bars to repeat or drop when the track has to be lengthened or shortened by whole bars.
--png also draws the first 40 s as a spectrogram with a line at every bar (4 beats, starting on beat 0):
risers show as bright diagonals, blooms and drops as a sudden change of texture at a bar line. Lyria
takes are easiest to compare this way (stack the PNGs).
--json prints the same measurements as one JSON object (the editor reads it).
"""
import json
import os
import subprocess
import sys

import numpy as np

SR = 22050
HOP = 441  # 20 ms


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def rms_db(x):
    n = len(x) // HOP
    frames = x[:n * HOP].reshape(n, HOP)
    return 20 * np.log10(np.sqrt((frames ** 2).mean(axis=1)) + 1e-9)


def onsets(db):
    out = []
    for i in range(3, len(db)):
        t = i * HOP / SR
        if db[i] - db[i - 3] > 6 and db[i] > -30 and (not out or t - out[-1] > 0.3):
            out.append(t)
    return np.array(out)


def fit_grid(on, tol=0.04):
    """Comb search for the beat: best phase per candidate period, refined by least squares.

    A half-beat grid also fits every beat (and off-beat notes push it ahead), so take the longest period
    that still catches at least 85% of the best period's onsets.
    """
    if len(on) < 6:
        return None
    scores = []
    for period in np.arange(0.35, 1.25, 0.0005):
        hits, ph = max((int(np.sum(np.abs(((on - p) / period) - np.round((on - p) / period)) * period < tol)), p) for p in on[:12])
        scores.append((period, hits, ph))
    top = max(h for _, h, _ in scores)
    period, _, ph = max((sc for sc in scores if sc[1] >= 0.85 * top), key=lambda sc: sc[0])
    k = np.round((on - ph) / period)
    inl = np.abs(on - (ph + k * period)) < tol
    b, a = np.polyfit(k[inl], on[inl], 1)
    k0 = np.round((on[inl].min() - a) / b)          # first beat that actually has an onset
    a = a + k0 * b
    resid = np.abs(on[inl] - (a + (k[inl] - k0) * b))
    return a, b, resid.max(), int(inl.sum()), len(on)


def chroma(x, a, b):
    seg = x[int(a * SR):int(b * SR)]
    n, hop = 4096, 2048
    freqs = np.fft.rfftfreq(n, 1 / SR)
    valid = (freqs > 55) & (freqs < 2000)
    pc = (np.round(12 * np.log2(freqs[valid] / 440.0)) % 12).astype(int)
    acc = np.zeros(12)
    win = np.hanning(n)
    for s in range(0, max(0, len(seg) - n), hop):
        np.add.at(acc, pc, np.abs(np.fft.rfft(seg[s:s + n] * win))[valid])
    return acc / (np.linalg.norm(acc) + 1e-9)


def analyze(path):
    """Everything main() prints, as a dict: duration, envelope (0.5 s), silences, onsets, grid, bars."""
    x = load(path)
    db = rms_db(x)
    dur = len(x) / SR
    per = int(0.5 * SR / HOP)
    out = {'path': path, 'duration': round(dur, 3),
           'envelope': [round(float(np.mean(db[i:i + per])), 1) for i in range(0, len(db), per)]}
    quiet, start = [], None
    for i, v in enumerate(db):
        if v < -45 and start is None:
            start = i
        if (v >= -45 or i == len(db) - 1) and start is not None:
            if (i - start) * HOP / SR > 0.25:
                quiet.append([round(start * HOP / SR, 2), round(i * HOP / SR, 2)])
            start = None
    on = onsets(db)
    out.update(silences=quiet, onsets=[round(float(t), 3) for t in on], grid=None, bars=[])
    g = fit_grid(on) if len(on) else None
    if not g:
        return out
    a, b, err, used, total = g
    d2 = (on - a) / (2 * b)
    out['grid'] = {'phase': round(float(a), 4), 'period': round(float(b), 5), 'bpm': round(60 / b, 2), 'used': used, 'total': total,
                   'max_dev_ms': round(err * 1000), 'half_time_hits': int(np.sum(np.abs(d2 - np.round(d2)) * 2 * b < 0.04)),
                   'suggested_offset': round(float(a) - 0.05, 3)}
    names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    prev, k = None, 0
    while a + (k + 4) * b <= dur:
        c = chroma(x, a + k * b - 0.02, a + (k + 4) * b - 0.02)
        out['bars'].append({'beat': k, 't': round(float(a + k * b), 3), 'top': [names[i] for i in np.argsort(c)[::-1][:3]],
                            'db': round(float(np.mean(db[int((a + k * b) * SR / HOP):int((a + (k + 4) * b) * SR / HOP)])), 1),
                            'sim': None if prev is None else round(float(prev @ c), 3)})
        prev, k = c, k + 4
    return out


def main(path, png=None):
    x = load(path)
    db = rms_db(x)
    dur = len(x) / SR
    print(f'{path}: {dur:.2f}s')

    print('\nloudness every 0.5s (dB RMS):')
    per = int(0.5 * SR / HOP)
    rows = []
    for i in range(0, len(db), per):
        v = float(np.mean(db[i:i + per]))
        rows.append(f'{i * HOP / SR:5.1f}s {v:6.1f} {"#" * max(0, int((v + 50) / 1.5))}')
    for i in range(0, len(rows), 3):
        print('   '.join(r.ljust(44) for r in rows[i:i + 3]))

    quiet, start = [], None
    for i, v in enumerate(db):
        if v < -45 and start is None:
            start = i
        if (v >= -45 or i == len(db) - 1) and start is not None:
            if (i - start) * HOP / SR > 0.25:
                quiet.append((start * HOP / SR, i * HOP / SR))
            start = None
    print('\nsilences (< -45 dB, > 0.25s):', ', '.join(f'{a:.2f}-{b:.2f}s' for a, b in quiet) or 'none')

    on = onsets(db)
    print('\nonsets:', ' '.join(f'{t:.2f}' for t in on))
    g = fit_grid(on) if len(on) else None
    if not g:
        print('no steady beat found')
        return
    a, b, err, used, total = g
    print(f'\nbeat grid: onset_k = {a:.3f} + k * {b:.4f}s  ({60 / b:.1f} bpm; {used}/{total} onsets on the grid, max deviation {err * 1000:.0f} ms)')
    d2 = (on - a) / (2 * b)
    half_time = int(np.sum(np.abs(d2 - np.round(d2)) * 2 * b < 0.04))
    print(f'  half-time alternative: every other beat ({2 * b:.4f}s, {30 / b:.1f} bpm) catches {half_time}/{total} onsets -'
          ' use it if the music feels like it pulses at that speed (busy eighth notes can make the fast grid win)')
    offset = a - 0.05
    print(f'suggested trim: start the music at {offset:.2f}s -> video beat n lands at 0.05 + n * {b:.4f}s')

    print('\nbars (4 beats) - top pitch classes; sim(prev) near 1 = same harmony as the bar before:')
    names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    prev = None
    k = 0
    while a + (k + 4) * b <= dur:
        c = chroma(x, a + k * b - 0.02, a + (k + 4) * b - 0.02)
        top = ' '.join(names[i] for i in np.argsort(c)[::-1][:3])
        level = float(np.mean(db[int((a + k * b) * SR / HOP):int((a + (k + 4) * b) * SR / HOP)]))
        sim = '' if prev is None else f'sim(prev) {float(prev @ c):.2f}'
        print(f'  beats {k:2d}-{k + 4:2d}  ({a + k * b:5.2f}s)  {top:10s} {level:6.1f} dB  {sim}')
        prev, k = c, k + 4
    if png:
        px = 40                                           # pixels per second
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.3f}', '-t', '40', '-i', path, '-filter_complex',
                        f'[0:a]aformat=channel_layouts=mono,showspectrumpic=s={40 * px}x220:legend=0:fscale=log:color=intensity,'
                        f'drawgrid=w={round(4 * b * px)}:h=10000:color=white@0.5', png], check=True)
        print(f'\nspectrogram with bar lines (bar 0 starts at {a:.2f}s): {os.path.abspath(png)}')
    print('\nTo repeat a bar seamlessly, pick one whose harmony matches the bar before it (or repeat a bar right after itself).')
    print('To drop a bar, pick the one with the highest sim(prev): its neighbours then join like the original transition.')


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--json' in args:
        args.remove('--json')
        if len(args) != 1:
            sys.exit(__doc__)
        print(json.dumps(analyze(args[0])))
        sys.exit()
    if len(args) not in (1, 3) or (len(args) == 3 and args[1] != '--png'):
        sys.exit(__doc__)
    main(args[0], args[2] if len(args) == 3 else None)
