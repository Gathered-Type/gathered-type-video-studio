"""Labelled comparison video for music takes (e.g. Lyria prompt styles), to judge by ear.

    cd experiments/music-compare && python3 build.py takes.json
    cd ../.. && node tools/render.mjs experiments/music-compare video && tools/encode.sh experiments/music-compare out.mp4

takes.json: {"title": "...", "intro": "...", "excerpt": [0, 24],
             "groups": [{"name": "A. current prompt", "prompt": "...", "takes": [{"label": "A1", "model": "lyria-3.5",
                                                                                   "file": "/abs/path.flac"}]}]}
Each group opens with a card showing its prompt; each take plays its excerpt (default 0:00-0:24: the intro, the
0:12 bloom and the start of the 0:24 lift) with a 1.5 s fade, matched to -16 LUFS so loudness doesn't decide.
Excerpts start at the take's first sound (lyria.presence), as the edit would, unless "trim_lead": false.
Uses the SFX comparison player (../sfx-compare/index.html: title and text cards, waveform, playhead, list).
"""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from lyria import presence   # noqa: E402

SR = 48000


def lufs(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    return float(r[r.rindex('I:'):].split()[1])


def excerpt(src, out, a, b):
    """Cut [a, b] s with a 1.5 s fade-out, matched to -16 LUFS (peaks capped by the final limiter)."""
    tmp = out + '.tmp.flac'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-t', str(b - a), '-i', src, '-af',
                    f'aresample={SR},aformat=channel_layouts=stereo,afade=t=out:st={b - a - 1.5}:d=1.5', '-c:a', 'flac', tmp], check=True)
    gain = -16 - lufs(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', f'volume={gain:.2f}dB', '-c:a', 'flac', out], check=True)
    os.remove(tmp)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-filter_complex',
                    'aformat=channel_layouts=mono,showwavespic=s=880x200:scale=sqrt:colors=0xffd27a', '-frames:v', '1',
                    out.replace('.flac', '.png')], check=True)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out],
                               capture_output=True, text=True).stdout)
    return dur, gain


if __name__ == '__main__':
    spec = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'takes.json'))
    os.chdir(HERE)
    shutil.copy(os.path.join(HERE, '..', 'sfx-compare', 'index.html'), 'index.html')
    os.makedirs('clips', exist_ok=True)
    a, b = spec.get('excerpt', [0, 24])
    t, items, cues = 0.3, [], []
    items.append({'kind': 'card', 't': t, 'kicker': 'Music comparison', 'h1': spec.get('title', 'Prompt test'),
                  'p': spec.get('intro', ''), 'small': f'Each take plays {a:g}-{b:g} s, loudness-matched to -16 LUFS.'})
    t += 6.0
    for g, group in enumerate(spec['groups']):
        items.append({'kind': 'card', 't': round(t, 3), 'kicker': f'Prompt {g + 1} of {len(spec["groups"])}', 'h1': group['name'],
                      'small_h1': True, 'small_p': True, 'p': group['prompt'], 'small': group.get('note', '')})
        t += max(5.0, min(10.0, len(group['prompt']) / 60))
        items.append({'kind': 'title', 't': round(t, 3), 'sound': group['name'], 'prompt': group.get('short', group['prompt'][:140] + '…'),
                      'caption': '', 'silent': True})
        t += 0.01
        for i, take in enumerate(group['takes']):
            lead, ramp = presence(take['file'])
            lead = lead if spec.get('trim_lead', True) else 0
            dur, gain = excerpt(take['file'], f'clips/{g}_{i}.flac', a + lead, b + lead)
            print(f'{group["name"]:32s} {take["label"]:6s} {take["model"]:20s} {dur:5.1f}s level {gain:+5.1f} dB'
                  f'  from {lead:.2f}s, ramp {ramp:.1f}s')
            items.append({'kind': 'clip', 't': round(t, 3), 'play': round(t + 0.6, 3), 'len': round(dur, 3), 'sound': group['name'],
                          'key': 'x', 'label': take['label'], 'short': f'{take["label"]} · {take["model"]}',
                          'endpoint': take['model'], 'price': take.get('note', ''), 'n': i + 1, 'of': len(group['takes']),
                          'png': f'clips/{g}_{i}.png', 'note': ''})
            cues.append((f'clips/{g}_{i}.flac', t + 0.6))
            t += 0.6 + dur + 1.2
    duration = round(t + 0.5, 2)
    with open('schedule.js', 'w') as fh:
        fh.write('window.SCHEDULE = ' + json.dumps({'duration': duration, 'items': items, 'kicker': spec.get('kicker', 'Music comparison')},
                                                   ensure_ascii=False, indent=1) + ';\n')
    os.makedirs('audio', exist_ok=True)
    inputs, chains = ['-f', 'lavfi', '-t', str(duration), '-i', f'anullsrc=r={SR}:cl=stereo'], []
    for i, (path, at) in enumerate(cues, 1):
        inputs += ['-i', path]
        chains.append(f'[{i}:a]adelay={int(at * 1000)}|{int(at * 1000)}[c{i}]')
    labels = '[0:a]' + ''.join(f'[c{i}]' for i in range(1, len(cues) + 1))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex',
                    ';'.join(chains) + f';{labels}amix=inputs={len(cues) + 1}:normalize=0:dropout_transition=0,atrim=0:{duration},'
                    'alimiter=limit=0.79:level=false', '-ar', str(SR), '-c:a', 'pcm_s16le', 'audio/mix.wav'], check=True)
    print(f'{len(cues)} takes, {duration:.0f}s -> schedule.js, audio/mix.wav')
