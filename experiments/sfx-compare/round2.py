"""Round 2 of the SFX comparison: better ElevenLabs prompts for the sounds it lost in round 1 (page flip, birds)
and what its distortion is, next to round 1's winners. Clips come from the prompting research
(scratch elsfx/ takes, copied into round2/clips/raw/) and round 1 (clips/raw/).

    cd experiments/sfx-compare && python3 round2.py && cd ../.. && node tools/render.mjs experiments/sfx-compare/round2 video
"""
import json
import os
import shutil
import subprocess
import sys

from gen import prepare, SR

EL = ('fal-ai/elevenlabs/sound-effects/v2', '$0.002 / second')
SA25 = ('fal-ai/stable-audio-25/text-to-audio', '$0.20 / clip')
MMA = ('fal-ai/mmaudio-v2/text-to-audio', '$0.001 / second')
RES = os.environ.get('ELSFX', 'round2/elsfx')

SECTIONS = [
    ('Page flip', 'New ElevenLabs prompts against round 1 (whose "tearing" prompt gave 0.6 s of ripping) and round 1\'s winners.',
     'All 1 s unless noted. Level-matched; leading silence trimmed; nothing else changed.', [
        ('ElevenLabs · A', EL, f'{RES}/best/flip_1__f07_swish_flap_t0.wav',
         'A single crisp page flip: one sheet of paper flicked over, a short papery swish and flap, close and dry, one-shot. (influence 0.6)'),
        ('ElevenLabs · A, influence 0.8', EL, f'{RES}/best/flip_2__f14_swish_flap_i0.8_t0.wav', 'same prompt as A (influence 0.8)'),
        ('ElevenLabs · B "fwip"', EL, f'{RES}/best/flip_3__f10_fwip_t2.wav',
         'Quick "fwip" of one paper page flipping over, crisp and light, close-mic foley, one-shot. (0.8 s, influence 0.6)'),
        ('ElevenLabs · C official template', EL, f'{RES}/best/flip_alt4__f04_prorec_t0.wav',
         'High-quality, professionally recorded page turn: one sheet of paper flipped over quickly, sound effects foley, one-shot. (influence 0.6)'),
        ('ElevenLabs · round 1', EL, 'clips/raw/flip_el', 'A single paper calendar page tearing off and flipping over, crisp and quick. (influence 0.6)'),
        ('Stable Audio 2.5 · round 1', SA25, 'clips/raw/flip_sa25', 'same as round 1'),
        ('MMAudio v2 · round 1', MMA, 'clips/raw/flip_mma', 'a single page of paper flipping'),
    ]),
    ('Morning birds', 'ElevenLabs\' best bird prompts against round 1\'s winner (MMAudio) and Stable Audio 2.5.',
     'ElevenLabs tends to give one or two close birds over silence; these were the best of 40 takes. Level-matched.', [
        ('ElevenLabs · D nature ambience', EL, f'{RES}/best/birds_1__b10_nature_ambience_i0.3_t0.wav',
         'Nature ambience, early morning in the countryside: faint birds chirping in the distance, calm air, soft background of nature, professionally recorded ambience. (6 s, influence 0.3)'),
        ('ElevenLabs · E caption-style', EL, f'{RES}/best/birds_2__b04_caption_t2.wav',
         'birds chirping at sunrise, quiet morning (6 s, influence 0.6)'),
        ('ElevenLabs · round 1', EL, 'clips/raw/birds_el', 'Gentle birdsong at sunrise: a few small birds chirping softly in a quiet garden, calm morning ambience. (4 s)'),
        ('MMAudio v2 · round 1', MMA, 'clips/raw/birds_mma', 'birds chirping at sunrise, quiet morning'),
        ('Stable Audio 2.5 · round 1', SA25, 'clips/raw/birds_sa25', 'same as ElevenLabs round 1'),
    ]),
    ('The distortion', 'Why ElevenLabs sometimes sounds harsh: it renders loud, tonal sounds too hot and clips them. Same swell, four ways.',
     'Listen for the grit in the bloom of 1 and 4. Level-matched (clipping can\'t be undone by turning down).', [
        ('Swell · influence 0.6 (clipped)', EL, f'{RES}/takes/d_swell_pcm48_i06_t0.wav',
         'Warm cinematic sunrise swell with bright shimmer, rising slowly then blooming into a soft glowing chord. (influence 0.6: 694 samples at full scale)'),
        ('Swell · influence 0.3 (clean)', EL, f'{RES}/takes/d_swell_pcm48_i03_t1.wav', 'same prompt, influence 0.3'),
        ('Swell · soft wording (clean)', EL, f'{RES}/takes/d_swellsoft_pcm48_i06_t0.wav',
         'Gentle, quiet sunrise swell: a soft warm pad with light shimmer... (influence 0.6)'),
        ('Swell · "huge loud epic" (clipped)', EL, f'{RES}/takes/d_swellloud_pcm48_i06_t0.wav', 'Huge loud epic cinematic sunrise swell, powerful and intense... (influence 0.6)'),
    ]),
]


def source(path):
    if os.path.exists(path):
        return path
    hits = [f for f in os.listdir(os.path.dirname(path)) if f.startswith(os.path.basename(path) + '.')]
    return os.path.join(os.path.dirname(path), hits[0])


if __name__ == '__main__':
    os.makedirs('round2/clips/raw', exist_ok=True)
    t, items, cues = 0.3, [], []
    for k, (title, desc, note, clips) in enumerate(SECTIONS):
        items.append({'kind': 'title', 't': round(t, 3), 'sound': title, 'prompt': desc, 'caption': '', 'note': note})
        t += 3.2
        for i, (label, (endpoint, price), path, prompt) in enumerate(clips):
            src = source(path)
            raw = f'round2/clips/raw/{k}_{i}{os.path.splitext(src)[1]}'
            shutil.copy(src, raw)
            secs, gain, note_ = prepare(raw, f'round2/clips/{k}_{i}.flac', max_gain=30)   # D is a quiet but real take
            print(f'{title:14s} {label:34s} {secs:4.2f}s level {gain:+5.1f} dB {note_}')
            items.append({'kind': 'clip', 't': round(t, 3), 'play': round(t + 0.5, 3), 'len': round(secs, 3), 'sound': title,
                          'key': 'el' if 'ElevenLabs' in label or 'Swell' in label else 'x', 'label': label, 'short': label,
                          'endpoint': endpoint, 'price': price, 'n': i + 1, 'of': len(clips), 'clipPrompt': prompt,
                          'png': f'clips/{k}_{i}.png' if secs else None, 'note': note_})
            if secs:
                cues.append((f'round2/clips/{k}_{i}.flac', t + 0.5))
            t += 0.5 + max(secs, 1.0) + 1.0
    duration = round(t + 0.5, 2)
    with open('round2/schedule.js', 'w') as fh:
        fh.write('window.SCHEDULE = ' + json.dumps({'duration': duration, 'items': items}, ensure_ascii=False, indent=1) + ';\n')
    os.makedirs('round2/audio', exist_ok=True)
    inputs, chains = ['-f', 'lavfi', '-t', str(duration), '-i', f'anullsrc=r={SR}:cl=stereo'], []
    for i, (path, at) in enumerate(cues, 1):
        inputs += ['-i', path]
        chains.append(f'[{i}:a]adelay={int(at * 1000)}|{int(at * 1000)}[c{i}]')
    labels = '[0:a]' + ''.join(f'[c{i}]' for i in range(1, len(cues) + 1))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex',
                    ';'.join(chains) + f';{labels}amix=inputs={len(cues) + 1}:normalize=0:dropout_transition=0,atrim=0:{duration},'
                    'alimiter=limit=0.79:level=false', '-ar', str(SR), '-c:a', 'pcm_s16le', 'round2/audio/mix.wav'], check=True)
    print(f'{len(cues)} clips, {duration:.0f}s -> round2/schedule.js, round2/audio/mix.wav')
