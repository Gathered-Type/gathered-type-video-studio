"""SFX model comparison: every model on fal.ai makes the same sounds, for a labelled A/B video.

    cd experiments/sfx-compare && python3 gen.py        # clips/ + schedule.js + audio/mix.wav (~$2, a few minutes)
    cd ../.. && node tools/render.mjs experiments/sfx-compare video && tools/encode.sh experiments/sfx-compare out.mp4

One take per model and sound, with the same wording for every model except where a model documents its own
prompt style (Stable Audio 3: "TrackType: SFX." prefix; MMAudio: short VGGSound/AudioSet-style captions).
Clips are shown as generated except that leading silence is trimmed (so the sound starts with its label),
anything past 5 s is cut, and every clip is level-matched (loudest 400 ms at -20 dBFS, peak <= -1 dBFS) so
loudness doesn't decide which one sounds best.
"""
import array
import json
import math
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, '../../tools')
from sfx import fal_audio

SR = 48000
MODELS = [  # key, label, endpoint, price
    ('el', 'ElevenLabs SFX v2', 'fal-ai/elevenlabs/sound-effects/v2', '$0.002 / second'),
    ('son', 'Sonilo v1.1', 'sonilo/v1.1/text-to-sound-effects', '$0.0018 / second'),
    ('sa3', 'Stable Audio 3 Small SFX', 'fal-ai/stable-audio-3/small/sfx/text-to-audio', '$0.02 / clip'),
    ('sa25', 'Stable Audio 2.5', 'fal-ai/stable-audio-25/text-to-audio', '$0.20 / clip'),
    ('mir', 'Mirelo SFX 1.6', 'mirelo-ai/sfx1.6/text-to-audio', '$0.01 / second'),
    ('mma', 'MMAudio v2', 'fal-ai/mmaudio-v2/text-to-audio', '$0.001 / second'),
    ('cas', 'CassetteAI SFX', 'cassetteai/sound-effects-generator', '$0.01 / clip'),
]
SOUNDS = [  # key, title, seconds, prompt, MMAudio caption
    ('whoosh', 'Whoosh (scene change)', 1.5, 'Airy whoosh transition: starts quietly, swells quickly as it sweeps past, then fades away. '
     'Bright, light, high-frequency air.', 'a quick swoosh'),
    ('riser', 'Riser (build into a reveal)', 2.5, 'Soft shimmering reverse swell riser, building up steadily and ending at its peak.',
     'reverse cymbal swell rising'),
    ('swell', 'Sunrise swell (bloom)', 3.0, 'Warm cinematic sunrise swell with bright shimmer, rising slowly then blooming into a soft '
     'glowing chord.', 'warm orchestral swell with shimmering chimes'),
    ('impact', 'Deep impact (a word lands)', 3.0, 'Deep soft cinematic impact, a warm low boom with a smooth reverb tail.',
     'deep bass drum hit, low boom with long reverb'),
    ('tap', 'UI tap (button press)', 0.6, 'Soft modern UI button tap, a single short clean click.', 'single soft click of a button'),
    ('flip', 'Page flip (calendar)', 1.0, 'A single paper calendar page tearing off and flipping over, crisp and quick.',
     'a single page of paper flipping'),
    ('tick', 'Clock tick', 1.0, 'A single soft wooden clock tick, dry and close.', 'clock tick'),
    ('birds', 'Morning birds (ambience)', 4.0, 'Gentle birdsong at sunrise: a few small birds chirping softly in a quiet garden, '
     'calm morning ambience.', 'birds chirping at sunrise, quiet morning'),
]


def payload(model, sound):
    _, _, sec, prompt, caption = sound
    if model == 'el':
        return {'text': prompt, 'duration_seconds': sec, 'prompt_influence': 0.6, 'output_format': 'pcm_48000'}
    if model == 'son':
        return {'prompt': prompt, 'duration': sec, 'audio_format': 'wav'}
    if model == 'sa3':
        return {'prompt': 'TrackType: SFX. ' + prompt, 'duration': max(1.0, sec), 'seed': 1000, 'output_format': 'wav'}
    if model == 'sa25':
        return {'prompt': prompt, 'seconds_total': max(1, round(sec)), 'seed': 1000}
    if model == 'mir':
        return {'text_prompt': prompt, 'duration': sec, 'num_samples': 1, 'seed': 1000, 'upload_audio_format': 'wav'}
    if model == 'mma':
        return {'prompt': caption, 'negative_prompt': 'music, speech, voice, talking', 'duration': max(1.0, sec),
                'num_steps': 25, 'cfg_strength': 4.5, 'seed': 1000}
    if model == 'cas':
        return {'prompt': prompt, 'duration': max(1, round(sec))}
    raise KeyError(model)


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = array.array('f')
    x.frombytes(raw)
    return x


def prepare(raw, out, max_gain=24):
    """Trim leading silence, cap at 5 s, match level; returns (seconds, gain_db, note)."""
    x = load(raw)
    n = len(x) // 2
    mono = [(x[2 * i] + x[2 * i + 1]) / 2 for i in range(n)]
    thr = 10 ** (-45 / 20)
    first = next((i for i, v in enumerate(mono) if abs(v) > thr), None)
    if first is None:
        return 0.0, 0.0, 'silent output'
    start = max(0, first - int(0.01 * SR))
    end = min(n, start + 5 * SR)
    seg = mono[start:end]
    w = int(0.4 * SR)
    loudest = max((sum(v * v for v in seg[i:i + w]) / w for i in range(0, max(1, len(seg) - w), SR // 20)), default=1e-12)
    gain_db = -20 - 10 * math.log10(loudest + 1e-12)
    peak = max(abs(v) for v in x[2 * start:2 * end]) or 1e-9
    gain_db = min(gain_db, -1 - 20 * math.log10(peak))
    secs = (end - start) / SR
    if gain_db > max_gain or secs < 0.1:      # e.g. a 0.02 s blip that would need +40 dB: not a usable sound
        return 0.0, gain_db, f'nearly silent output ({secs:.2f}s of sound, would need {gain_db:+.0f} dB)'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af',
                    f'aresample={SR},aformat=channel_layouts=stereo,atrim=start_sample={start}:end_sample={end},asetpts=PTS-STARTPTS,'
                    f'volume={gain_db:.2f}dB,afade=t=out:st={max(0, secs - 0.05):.3f}:d=0.05,asetnsamples=n=4096:p=0',
                    '-c:a', 'flac', out], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-filter_complex',
                    'aformat=channel_layouts=mono,showwavespic=s=880x200:scale=sqrt:colors=0xffd27a', '-frames:v', '1',
                    out.replace('.flac', '.png')], check=True)
    return secs, gain_db, ''


def generate(job):
    model, sound = job
    key, endpoint = model[0], model[2]
    raw = f'clips/raw/{sound[0]}_{key}'
    done = [f for f in os.listdir('clips/raw') if f.startswith(f'{sound[0]}_{key}.')]
    if not done:
        tmp = raw + '.bin'
        try:
            fal_audio(endpoint, payload(key, sound), tmp)
        except Exception as e:
            print(f'{sound[0]:7s} {key:5s} FAILED: {str(e)[:160]}', flush=True)
            return None
        kind = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=format_name', '-of', 'csv=p=0', tmp],
                              capture_output=True, text=True).stdout.strip().split(',')[0] or 'bin'
        os.rename(tmp, f'{raw}.{kind}')
        done = [f'{sound[0]}_{key}.{kind}']
    secs, gain, note = prepare(f'clips/raw/{done[0]}', f'clips/{sound[0]}_{key}.flac')
    print(f'{sound[0]:7s} {key:5s} {secs:4.2f}s level {gain:+5.1f} dB {note}', flush=True)
    return (sound[0], key, secs, note)


if __name__ == '__main__':
    os.makedirs('clips/raw', exist_ok=True)
    jobs = [(m, s) for s in SOUNDS for m in MODELS]
    with ThreadPoolExecutor(max_workers=12) as pool:
        results = {(r[0], r[1]): r for r in pool.map(generate, jobs) if r}

    # schedule: per sound a title card, then each model: label 0.5 s before the clip, clip, 0.8 s of air
    t, items, cues = 0.3, [], []
    for s in SOUNDS:
        items.append({'kind': 'title', 't': round(t, 3), 'sound': s[1], 'prompt': s[3], 'caption': s[4]})
        t += 2.6
        for i, m in enumerate(MODELS):
            r = results.get((s[0], m[0]))
            secs = r[2] if r else 0.0
            note = (r[3] if r else 'failed to generate') or ''
            items.append({'kind': 'clip', 't': round(t, 3), 'play': round(t + 0.5, 3), 'len': round(secs, 3), 'sound': s[1],
                          'key': m[0], 'label': m[1], 'endpoint': m[2], 'price': m[3], 'n': i + 1, 'of': len(MODELS),
                          'png': f'clips/{s[0]}_{m[0]}.png' if secs else None, 'note': note})
            if secs:
                cues.append((f'clips/{s[0]}_{m[0]}.flac', t + 0.5))
            t += 0.5 + max(secs, 1.0) + 0.8
    duration = round(t + 0.5, 2)
    with open('schedule.js', 'w') as fh:
        fh.write('window.SCHEDULE = ' + json.dumps({'duration': duration, 'items': items, 'models': [m[1] for m in MODELS]},
                                                   ensure_ascii=False, indent=1) + ';\n')

    # audio: every clip at its time, a limiter for safety (clips are already level-matched)
    os.makedirs('audio', exist_ok=True)
    inputs, chains = ['-f', 'lavfi', '-t', str(duration), '-i', f'anullsrc=r={SR}:cl=stereo'], []
    for i, (path, at) in enumerate(cues, 1):
        inputs += ['-i', path]
        ms = int(at * 1000)
        chains.append(f'[{i}:a]adelay={ms}|{ms}[c{i}]')
    labels = '[0:a]' + ''.join(f'[c{i}]' for i in range(1, len(cues) + 1))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex',
                    ';'.join(chains) + f';{labels}amix=inputs={len(cues) + 1}:normalize=0:dropout_transition=0,atrim=0:{duration},'
                    'alimiter=limit=0.79:level=false', '-ar', str(SR), '-c:a', 'pcm_s16le', 'audio/mix.wav'], check=True)
    print(f'{len(cues)} clips, {duration:.0f}s -> schedule.js, audio/mix.wav')
