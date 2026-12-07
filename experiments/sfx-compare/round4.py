"""Round 4 of the SFX comparison: a blind test of the category predictions in README "Which model for which sound".
Fourteen sounds nobody has listened to yet, seven predicted for each model. Each plays as Take A / Take B in a
shuffled (seeded) order, then a "which was better?" pause, then a reveal with the prediction; a summary card at
the end lists them all. Both models go through tools/sfx.py (4-6 takes, clipping check, trim, best take).

    cd experiments/sfx-compare && python3 round4.py && cd ../.. && node tools/render.mjs experiments/sfx-compare/round4 video
"""
import json
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from gen import prepare, SR   # noqa: E402
from sfx import generate      # noqa: E402

AMB = {'trim': 'none'}
EL, MMA = 'ElevenLabs', 'MMAudio'
SOUNDS = [  # name, title, predicted winner, why, (ElevenLabs prompt, s, opts), (MMAudio caption, s, opts)
    ('door-knock', 'Knock on a wooden door', MMA, 'real hits in a sequence',
     ('Three firm knocks on a wooden door, close and dry, one-shot.', 2.0, {'influence': 0.6, **AMB}),
     ('knocking on a wooden door', 2.0, AMB)),
    ('book-close', 'Book closing', MMA, 'one real-world event',
     ('A hardcover book being closed, a soft papery thud, close and dry, one-shot.', 1.0, {'influence': 0.6}),
     ('closing a book', 1.0, {'variants': 6})),
    ('keys-jingle', 'Keys jingling', MMA, 'one real-world event',
     ('A small bunch of keys jingling briefly in a hand, close foley, one-shot.', 1.5, {'influence': 0.6, **AMB}),
     ('keys jingling', 2.0, AMB)),
    ('keyboard-typing', 'Keyboard typing', MMA, 'real hits in a sequence',
     ('Typing on a computer keyboard at a steady pace, close and dry.', 3.0, {'influence': 0.6, **AMB}),
     ('typing on a computer keyboard', 3.0, AMB)),
    ('crickets-night', 'Crickets at night', MMA, 'sparse outdoor life',
     ('Crickets chirping on a calm tropical night, gentle ambience, professionally recorded.', 6.0, {'influence': 0.4, **AMB}),
     ('crickets chirping at night', 6.0, AMB)),
    ('rooster', 'Rooster', MMA, 'sparse outdoor life',
     ('A rooster crowing once at dawn in a quiet village, natural and distant.', 3.0, {'influence': 0.6, **AMB}),
     ('rooster crowing', 3.0, AMB)),
    ('moto-traffic', 'Motorbike street traffic', MMA, 'outdoor, real-world',
     ('Busy city street with motorbikes passing by, engines and light traffic, Southeast Asian city ambience.', 6.0, {'influence': 0.4, **AMB}),
     ('motorbikes passing on a busy street', 6.0, AMB)),
    ('stream', 'Stream over stones', EL, 'a continuous dense texture',
     ('A gentle stream of water flowing over small stones, calm and steady ambience.', 6.0, {'influence': 0.4, **AMB}),
     ('water stream flowing over stones', 6.0, AMB)),
    ('wok-sizzle', 'Wok sizzle', EL, 'a continuous dense texture',
     ('Vegetables sizzling in a hot wok, steady sizzle, close kitchen foley.', 4.0, {'influence': 0.4, **AMB}),
     ('food sizzling in a wok', 4.0, AMB)),
    ('church-bell', 'Church bell, one toll', EL, 'tonal / musical',
     ('A single church bell tolling once in the distance, soft and warm, ringing out slowly.', 4.0, {'influence': 0.4, 'tail_db': 50, 'fade': 0.5}),
     ('church bell ringing once', 4.0, {'tail_db': 50, 'fade': 0.5})),
    ('heartbeat', 'Calm heartbeat', EL, 'designed / human non-verbal',
     ('A slow calm heartbeat, soft low thumps, close and intimate.', 4.0, {'influence': 0.6, **AMB}),
     ('heartbeat', 4.0, AMB)),
    ('breath', 'Deep breath', EL, 'human non-verbal (MMAudio may mumble)',
     ('A single slow, deep breath in and out, calm and relieved, close and soft.', 3.0, {'influence': 0.6, **AMB}),
     ('a person breathing deeply', 3.0, AMB)),
    ('notify-ding', 'Notification chime', EL, 'UI / musical',
     ('Soft gentle notification chime, a single warm ding, one-shot.', 1.0, {'influence': 0.8, 'tail_db': 45}),
     ('notification chime', 1.0, {'variants': 6, 'tail_db': 45})),
    ('swipe', 'Phone swipe', EL, 'a gesture',
     ('A quick soft swipe of a finger across a phone screen, light airy swish, one-shot.', 1.0, {'influence': 0.6}),
     ('swiping a phone screen', 1.0, {'variants': 6})),
]

if __name__ == '__main__':
    os.makedirs(os.path.join(HERE, 'round4', 'clips'), exist_ok=True)
    os.chdir(os.path.join(HERE, 'round4'))           # tools/sfx.py writes audio/sfx_<name>.flac under the cwd
    specs = {}
    for name, _, _, _, el, mma in SOUNDS:
        specs[f'{name}_el'] = (el[0], el[1], {**el[2], 'model': 'elevenlabs'})
        specs[f'{name}_mma'] = (mma[0], mma[1], {**mma[2], 'model': 'mmaudio'})
    generate(specs, variants=4, only=[])

    rnd = random.Random(2026)
    t, items, cues, reveals = 0.3, [], [], []
    items.append({'kind': 'card', 't': t, 'kicker': 'SFX model comparison · round 4', 'h1': 'Blind test',
                  'p': 'Each sound plays as Take A and Take B: one from ElevenLabs SFX v2, one from MMAudio v2, in shuffled order.\n'
                       'Pick the better one during the pause, then the reveal shows which was which and what Claude predicted.',
                  'small': 'Both models: best of 4-6 takes picked by tools/sfx.py (clipping check, trim). Level-matched.'})
    t += 6.0
    for k, (name, title, predicted, why, el, mma) in enumerate(SOUNDS):
        pair = [(EL, el, 'el'), (MMA, mma, 'mma')]
        rnd.shuffle(pair)
        items.append({'kind': 'title', 't': round(t, 3), 'sound': title, 'caption': '',
                      'prompt': f'Sound {k + 1} of {len(SOUNDS)}: listen to Take A and Take B.', 'note': 'Blind: the models are revealed after both takes.'})
        t += 2.4
        for i, (model, (prompt, secs, opts), key) in enumerate(pair):
            info = json.load(open(f'audio/sfx_{name}_{key}.json'))
            length, gain, note = prepare(f'audio/sfx_{name}_{key}.flac', f'clips/{k}_{i}.flac', max_gain=30)
            clipped = sum(1 for r in info['takes'] if r.get('clipped'))
            print(f'{title:26s} {"AB"[i]}={model:10s} take {info["chosen"]} {length:4.2f}s level {gain:+5.1f} dB {note}'
                  + (f'  ({clipped} of {len(info["takes"])} takes clipped)' if clipped else ''))
            items.append({'kind': 'clip', 't': round(t, 3), 'play': round(t + 0.5, 3), 'len': round(length, 3), 'sound': title,
                          'key': 'x', 'label': f'Take {"AB"[i]}', 'short': f'Take {"AB"[i]}', 'endpoint': '', 'price': '', 'n': i + 1,
                          'of': 2, 'png': f'clips/{k}_{i}.png' if length else None, 'note': note})
            if length:
                cues.append((f'clips/{k}_{i}.flac', t + 0.5))
            t += 0.5 + max(length, 1.0) + 0.9
        items.append({'kind': 'card', 't': round(t, 3), 'kicker': title, 'h1': 'Which was better?', 'p': 'Take A  or  Take B', 'small': ''})
        t += 2.5
        a, b = pair[0][0], pair[1][0]
        reveals.append(f'{k + 1}. {title}: A = {a}, B = {b} · predicted {predicted}')
        items.append({'kind': 'card', 't': round(t, 3), 'kicker': title, 'h1': f'A = {a}\nB = {b}', 'small_h1': True,
                      'p': f'Predicted: {predicted} ({why})',
                      'small': f'ElevenLabs prompt: "{el[0]}"\nMMAudio caption: "{mma[0]}"'})
        t += 3.5
    items.append({'kind': 'card', 't': round(t, 3), 'kicker': 'Round 4 · reveals', 'h1': 'Tally', 'small_p': True,
                  'p': '\n'.join(reveals), 'small': 'Tell Claude which take won each sound.'})
    t += 12.0
    duration = round(t, 2)
    with open('schedule.js', 'w') as fh:
        fh.write('window.SCHEDULE = ' + json.dumps({'duration': duration, 'items': items}, ensure_ascii=False, indent=1) + ';\n')
    with open('key.json', 'w') as fh:
        json.dump(reveals, fh, indent=1, ensure_ascii=False)
    inputs, chains = ['-f', 'lavfi', '-t', str(duration), '-i', f'anullsrc=r={SR}:cl=stereo'], []
    for i, (path, at) in enumerate(cues, 1):
        inputs += ['-i', path]
        chains.append(f'[{i}:a]adelay={int(at * 1000)}|{int(at * 1000)}[c{i}]')
    labels = '[0:a]' + ''.join(f'[c{i}]' for i in range(1, len(cues) + 1))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex',
                    ';'.join(chains) + f';{labels}amix=inputs={len(cues) + 1}:normalize=0:dropout_transition=0,atrim=0:{duration},'
                    'alimiter=limit=0.79:level=false', '-ar', str(SR), '-c:a', 'pcm_s16le', 'audio/mix.wav'], check=True)
    print(f'{len(cues)} clips, {duration:.0f}s -> round4/schedule.js, round4/audio/mix.wav, round4/key.json')
