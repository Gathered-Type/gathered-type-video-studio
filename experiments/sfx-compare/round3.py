"""Round 3 of the SFX comparison: does MMAudio's win on page flips and birds extend to other real-world sounds?
Eight Foley and nature sounds from ElevenLabs SFX v2 and MMAudio v2, each through the real pipeline (tools/sfx.py:
4 takes, clipping protection, trim, best take picked), then level-matched and labelled.

    cd experiments/sfx-compare && python3 round3.py && cd ../.. && node tools/render.mjs experiments/sfx-compare/round3 video
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from gen import prepare, SR   # noqa: E402  (experiments/sfx-compare/gen.py)
from sfx import generate      # noqa: E402

EL = ('ElevenLabs SFX v2', 'fal-ai/elevenlabs/sound-effects/v2', '$0.002 / second')
MMA = ('MMAudio v2', 'fal-ai/mmaudio-v2/text-to-audio', '$0.001 / second')
AMB = {'trim': 'none'}
SOUNDS = [  # name, title, (ElevenLabs prompt, seconds, options), (MMAudio caption, seconds, options)
    ('paper-slide', 'Paper slide',
     ('A sheet of paper sliding across a wooden table, a soft short swish, close and dry, one-shot.', 1.0, {'influence': 0.6}),
     ('paper sliding on a table', 1.0, {'variants': 6})),
    ('rain-light', 'Light rain',
     ('Light rain falling steadily outside a window, gentle and even, calm ambience, professionally recorded.', 6.0, {'influence': 0.4, **AMB}),
     ('light rain falling', 6.0, AMB)),
    ('rain-tin-roof', 'Rain on a tin roof',
     ('Rain pattering on a tin roof, steady and soft, a quiet house in the tropics, ambience.', 6.0, {'influence': 0.4, **AMB}),
     ('rain on a tin roof', 6.0, AMB)),
    ('wind-gentle', 'Gentle wind',
     ('Gentle wind blowing softly across an open field, calm and airy, ambience.', 6.0, {'influence': 0.4, **AMB}),
     ('gentle wind blowing', 6.0, AMB)),
    ('footsteps-path', 'Footsteps on a path',
     ('Slow calm footsteps walking on a gravel path, four steps, close foley.', 3.0, {'influence': 0.6, **AMB}),
     ('footsteps on gravel', 3.0, AMB)),
    ('clock-tick', 'Clock tick',
     ('A single soft wooden clock tick, dry and close, one-shot.', 0.5, {'influence': 0.6}),
     ('clock tick', 1.0, {'variants': 6})),
    ('match-strike', 'Match strike',
     ('A match being struck and flaring into flame, close and dry, one-shot.', 2.0, {'influence': 0.6, 'tail_db': 45}),
     ('striking a match', 2.0, {'tail_db': 45})),
    ('fire-crackle', 'Fire crackle',
     ('A small wood fire crackling softly, warm and calm, ambience.', 6.0, {'influence': 0.4, **AMB}),
     ('fire crackling', 6.0, AMB)),
]

if __name__ == '__main__':
    os.makedirs(os.path.join(HERE, 'round3'), exist_ok=True)
    os.chdir(os.path.join(HERE, 'round3'))           # tools/sfx.py writes audio/sfx_<name>.flac under the cwd
    specs = {}
    for name, _, el, mma in SOUNDS:
        specs[f'{name}_el'] = (el[0], el[1], {**el[2], 'model': 'elevenlabs'})
        specs[f'{name}_mma'] = (mma[0], mma[1], {**mma[2], 'model': 'mmaudio'})
    generate(specs, variants=4, only=[])

    t, items, cues = 0.3, [], []
    os.makedirs('clips', exist_ok=True)
    for k, (name, title, el, mma) in enumerate(SOUNDS):
        items.append({'kind': 'title', 't': round(t, 3), 'sound': title, 'caption': '',
                      'prompt': 'ElevenLabs and MMAudio, each the best of 4 takes picked by tools/sfx.py (clipping check, trim).',
                      'note': 'Level-matched. Ambiences are shown whole; one-shots trimmed to their event.'})
        t += 3.0
        for i, ((label, endpoint, price), (prompt, secs, opts), key) in enumerate([(EL, el, 'el'), (MMA, mma, 'mma')]):
            info = json.load(open(f'audio/sfx_{name}_{key}.json'))
            length, gain, note = prepare(f'audio/sfx_{name}_{key}.flac', f'clips/{k}_{i}.flac', max_gain=30)
            clipped = sum(1 for r in info['takes'] if r.get('clipped'))
            print(f'{title:20s} {label:18s} take {info["chosen"]} {length:4.2f}s level {gain:+5.1f} dB {note}'
                  + (f'  ({clipped} of {len(info["takes"])} takes clipped)' if clipped else ''))
            items.append({'kind': 'clip', 't': round(t, 3), 'play': round(t + 0.5, 3), 'len': round(length, 3), 'sound': title,
                          'key': key, 'label': label, 'short': label, 'endpoint': endpoint, 'price': price, 'n': i + 1, 'of': 2,
                          'clipPrompt': f'{prompt} ({secs:g} s{", influence " + str(opts["influence"]) if "influence" in opts else ""})',
                          'png': f'clips/{k}_{i}.png' if length else None, 'note': note})
            if length:
                cues.append((f'clips/{k}_{i}.flac', t + 0.5))
            t += 0.5 + max(length, 1.0) + 1.0
    duration = round(t + 0.5, 2)
    with open('schedule.js', 'w') as fh:
        fh.write('window.SCHEDULE = ' + json.dumps({'duration': duration, 'items': items}, ensure_ascii=False, indent=1) + ';\n')
    inputs, chains = ['-f', 'lavfi', '-t', str(duration), '-i', f'anullsrc=r={SR}:cl=stereo'], []
    for i, (path, at) in enumerate(cues, 1):
        inputs += ['-i', path]
        chains.append(f'[{i}:a]adelay={int(at * 1000)}|{int(at * 1000)}[c{i}]')
    labels = '[0:a]' + ''.join(f'[c{i}]' for i in range(1, len(cues) + 1))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex',
                    ';'.join(chains) + f';{labels}amix=inputs={len(cues) + 1}:normalize=0:dropout_transition=0,atrim=0:{duration},'
                    'alimiter=limit=0.79:level=false', '-ar', str(SR), '-c:a', 'pcm_s16le', 'audio/mix.wav'], check=True)
    print(f'{len(cues)} clips, {duration:.0f}s -> round3/schedule.js, round3/audio/mix.wav')
