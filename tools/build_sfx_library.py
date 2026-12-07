#!/usr/bin/env python3
"""Build the 35-sound first batch from library/sfx/WANTED.md.

The finished audio lives in the git-ignored working-tree directory
library/sfx/local (or $GLADFRAME_SFX_LIBRARY when set). Proven sounds already in
this repository are reused; the other sounds are generated as clearly labelled starter stand-ins.
Licensed AudioHero recordings can replace any stand-in later without changing
its cue name.

Run from the repository root:

    python3 tools/build_sfx_library.py

Raw generated takes remain under <library>/build/audio/raw for auditioning.
Re-running is resumable: unchanged takes are reused by tools/sfx.py.
"""
from __future__ import annotations

import argparse
import array
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / 'tools'))
from sfx import clean, generate  # noqa: E402

INDEX = REPO / 'library' / 'sfx' / 'index.json'

# name: (repo-relative audio, optional repo-relative generation metadata)
SEEDS = {
    'calendar-tear': ('videos/pray-daily/audio/sfx_flip.flac', 'videos/pray-daily/audio/sfx_flip.json'),
    'paper-slide': ('videos/pray-daily/audio/sfx_card.flac', 'videos/pray-daily/audio/sfx_card.json'),
    'tap-soft': ('videos/pray-daily/audio/sfx_tap.flac', 'videos/pray-daily/audio/sfx_tap.json'),
    'whoosh-short': ('videos/pray-daily/audio/sfx_whoosh.flac', 'videos/pray-daily/audio/sfx_whoosh.json'),
    'riser': ('library/sfx/riser.mp3', None),
    'impact-soft': ('videos/pray-daily/audio/sfx_impact.flac', 'videos/pray-daily/audio/sfx_impact.json'),
    'swell-sunrise': ('videos/pray-daily/audio/sfx_swell.flac', 'videos/pray-daily/audio/sfx_swell.json'),
    'clock-tick': ('videos/pray-daily/audio/sfx_tick.flac', 'videos/pray-daily/audio/sfx_tick.json'),
    'clock-ticking': ('library/sfx/tick.mp3', None),
    'moto-horns': ('library/sfx/horns.mp3', None),
    'heartbeat-fast': ('library/sfx/heartbeat.mp3', None),
    'footsteps-path': ('library/sfx/steps.mp3', None),
    'wind-chimes': ('videos/pray-daily/audio/sfx_chimes.flac', 'videos/pray-daily/audio/sfx_chimes.json'),
    'chime-shimmer': ('library/sfx/chime.mp3', None),
}

# name: (download filename stem, track id, title, description, processing)
# Processing is either ``event`` (choose and trim the cleanest/loudest event),
# ``(start, duration)`` (keep an ambience/texture excerpt), or
# ``(start, duration, 'event')`` (preselect one event before trimming it).
AUDIOHERO = {
    'page-turn': ('page-turn', 14654602, 'PageTurnStandard PE1016904', 'Page Turn Standard', 'event'),
    'page-flip': ('page-flip', 30014597, 'Miscellaneous: Book Handle Page Flip Thin', 'Book handle page flip, thin', 'event'),
    'calendar-tear': ('calendar-tear', 14515899, 'PAPER, TEAR', 'Pad of paper: tear off single sheet', 'event'),
    'paper-slide': ('paper-slide', 29970836, 'Paper, Foley: Paper Slides', 'Close paper slides, various', (5.1, 0.9, 'event')),
    'screen-tap': ('screen-tap', 14672905, 'TapCounterFinger HF041102', 'Tap a counter with a finger', 'event'),
    'clock-tick': ('clock-ticking', 14583533, 'CLOCK, TICK', 'Wall clock ticking', (0.45, 0.65, 'event')),
    'clock-ticking': ('clock-ticking', 14583533, 'CLOCK, TICK', 'Wall clock ticking', (0, 10)),
    'alarm-bell': ('alarm-bell', 14575103, 'CLOCK, ALARM', 'Alarm clock bell ringing', (0, 8)),
    'phone-alarm': ('phone-alarm', 14542004, 'RINGTONE, ALARM', 'Smart phone vibe chime alarm or alert', (0, 1.8)),
    'birds-dawn': ('birds-dawn', 24878464, 'Birds, Ext', 'Early dawn bird chorus', (0, 30)),
    'bird-single': ('bird-single', 14682572, 'Sparrow, House Chirps', 'Single short chirps, medium perspective', 'event'),
    'rooster': ('rooster', 14558065, 'BIRD, ROOSTER', 'Farm rooster exterior, single call', 'event'),
    'wind-gentle': ('wind-gentle', 29950121, 'Winds: Winds', 'Very mild, fairly steady wind without gusts', (0, 30)),
    'rain-light': ('rain-light', 29970192, 'Rain: Rain', 'Light steady rain on dirt', (0, 30)),
    'rain-tin-roof': ('rain-tin-roof', 29970233, 'Rain: Rain', 'Steady rain on a tin roof, interior barn', (0, 30)),
    'church-bell': ('church-bell', 14558515, 'BELL, CHURCH', 'Single soft church bell ring, low frequency', 'event'),
    'match-candle': ('match-candle', 29977108, 'Fire, Matches: Matches', 'Hard match strike, flame, sizzle and hiss', 'event'),
    'church-room': ('church-room', 30019328, 'Ambience: Chapel Church Main Room', 'Quiet church interior, practically silent', (10, 30)),
    'moto-traffic': ('moto-traffic', 14622176, 'Thailand: Heavy Traffic Ambience', 'Medium-speed traffic with cars and scooters', (0, 30)),
    'moto-horns': ('moto-horns', 29981264, 'Horn: Horns', 'Close Vespa horn honks, two times', (0, 2)),
    'heartbeat-calm': ('heartbeat-calm', 14572954, 'HEARTBEAT, FULL COUNT', 'Slow heartbeat', (0, 8)),
    'heartbeat-fast': ('heartbeat-fast', 14559543, 'HEARTBEAT, BEATING', 'Fast heartbeat with blood flow', (0, 8)),
    'footsteps-path': ('footsteps-path', 14555940, 'FOOTSTEP, GRAVEL', 'Walking on gravel, close up', (0, 6)),
    'breath-out': ('breath-out', 14617470, 'Female: Relieved Exhale', 'Relieved exhale', 'event'),
    'wind-chimes': ('wind-chimes', 24877715, 'Signal, Wind Chimes', 'Garden wind chimes tinkling', (0, 8)),
    'piano-note': ('piano-note', 14677896, 'Piano Plays Single Notes', 'Piano plays single notes', 'event'),
}

# AudioHero-preferred sounds are generated only as starter stand-ins. The index
# makes that explicit, so a licensed recording can be swapped in deliberately.
SOUNDS = {
    'page-turn': ('A single thin paper page turning gently, one clean papery rustle and soft landing, close dry foley, one-shot.', 1.2, {'influence': 0.75}),
    'page-flip': ('A single quick book page flip, one sheet flicked over with a short crisp papery swish and flap, close dry foley, one-shot.', 1.0, {'influence': 0.75}),
    'screen-tap': ('A fingertip tapping a glass phone screen once, a tiny muted contact sound, close dry foley, one-shot.', 1.0, {'influence': 0.7}),
    'notify-ding': ('One gentle modern notification ding, warm and clear, a soft bell tone with a short natural decay.', 2.5, {'influence': 0.35, 'tail_db': 55}),
    'swipe': ('A short soft touchscreen swipe sound, airy and tactile, one quick left-to-right gesture, modern and subtle, one-shot.', 1.0, {'influence': 0.65}),
    'whoosh-long': ('Long airy whoosh transition: starts quietly, rises smoothly as it sweeps past, then fades away. Bright light high-frequency air.', 2.2, {'influence': 0.65, 'head_db': 60, 'tail_db': 55}),
    'alarm-bell': ('Mechanical alarm clock bell ringing steadily, close dry recording.', 6.0, {'trim': 'none', 'influence': 0.65}),
    'phone-alarm': ('Gentle modern smartphone alarm repeating steadily, clean electronic pulses, restrained and realistic.', 6.0, {'trim': 'none', 'influence': 0.5}),
    'birds-dawn': ('dawn bird chorus in a quiet Southeast Asian countryside, distant small birds, peaceful natural ambience', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'bird-single': ('A single small songbird chirping once in the distance, quiet natural outdoor recording, one-shot.', 2.5, {'influence': 0.55}),
    'rooster': ('a rooster crowing once in a quiet rural countryside at dawn, distant natural ambience', 5.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'wind-gentle': ('soft gentle wind moving through an open grassy landscape, calm natural ambience', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'rain-light': ('light steady rain outdoors, soft droplets and peaceful natural ambience', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'rain-tin-roof': ('steady tropical rain falling on a corrugated metal roof, heard from inside a simple home', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'church-bell': ('One distant Christian church bell toll, deep warm bronze resonance with a long natural outdoor decay.', 6.0, {'influence': 0.4, 'tail_db': 60}),
    'match-candle': ('One wooden match striking and flaring, followed by a tiny candle wick catching, close dry foley.', 3.0, {'influence': 0.7, 'tail_db': 50}),
    'church-room': ('quiet empty Christian church interior room tone, spacious still air and subtle wooden building ambience', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'moto-traffic': ('busy Phnom Penh street ambience with many small motorbikes and scooters passing, engines and road noise', 15.0, {'model': 'mmaudio', 'trim': 'none', 'variants': 3}),
    'heartbeat-calm': ('Calm slow human heartbeat, close deep soft thumps at a relaxed steady pace.', 6.0, {'trim': 'none', 'influence': 0.6}),
    'breath-out': ('One person taking a slow deep breath and exhaling with quiet relief, natural and intimate.', 3.0, {'influence': 0.7, 'tail_db': 50}),
    'piano-note': ('One soft warm piano chord, gently played, intimate and reflective, with a smooth natural decay.', 5.0, {'influence': 0.3, 'tail_db': 60}),
}

CATEGORIES = {
    **dict.fromkeys(('page-turn', 'page-flip', 'calendar-tear', 'paper-slide'), 'paper-books'),
    **dict.fromkeys(('tap-soft', 'screen-tap', 'notify-ding', 'swipe'), 'ui-phone'),
    **dict.fromkeys(('whoosh-short', 'whoosh-long', 'riser', 'impact-soft', 'swell-sunrise'), 'transitions'),
    **dict.fromkeys(('clock-tick', 'clock-ticking', 'alarm-bell', 'phone-alarm'), 'time-routine'),
    **dict.fromkeys(('birds-dawn', 'bird-single', 'rooster', 'wind-gentle', 'rain-light', 'rain-tin-roof'), 'morning-nature'),
    **dict.fromkeys(('church-bell', 'match-candle', 'church-room'), 'church-devotional'),
    **dict.fromkeys(('moto-traffic', 'moto-horns'), 'cambodian-daily-life'),
    **dict.fromkeys(('heartbeat-calm', 'heartbeat-fast', 'footsteps-path', 'breath-out'), 'people-emotion'),
    **dict.fromkeys(('wind-chimes', 'chime-shimmer', 'piano-note'), 'musical-accents'),
}


def measurements(path: Path) -> dict:
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'],
        capture_output=True, check=True).stdout
    samples = array.array('f')
    samples.frombytes(raw)
    win = 480
    powers = [sum(v * v for v in samples[i:i + win]) / max(1, len(samples[i:i + win]))
              for i in range(0, len(samples), win)]
    peak_window = max(range(len(powers)), key=powers.__getitem__) if powers else 0
    peak = max((abs(v) for v in samples), default=0.0)
    return {
        'length': round(len(samples) / 48000, 3),
        'loudest_at': round(peak_window * 0.01 + 0.005, 3),
        'sample_peak_dbfs': round(20 * math.log10(peak), 1) if peak else -200.0,
    }


def load_index() -> dict:
    return json.loads(INDEX.read_text())


def save_index(index: dict) -> None:
    INDEX.write_text(json.dumps(dict(sorted(index.items())), indent=2, ensure_ascii=False) + '\n')


def install_seed(name: str, root: Path, index: dict) -> None:
    audio_rel, metadata_rel = SEEDS[name]
    src = REPO / audio_rel
    dst = root / 'sounds' / f'{name}{src.suffix}'
    shutil.copy2(src, dst)
    info = json.loads((REPO / metadata_rel).read_text()) if metadata_rel else {}
    entry = measurements(dst)
    if info.get('loudest_at') is not None:
        entry['loudest_at'] = info['loudest_at']
    entry.update({
        'file': f'sounds/{dst.name}',
        'tags': [CATEGORIES[name], 'starter'],
        'source': {
            'type': 'AI',
            'provider': 'fal.ai' if info else 'ElevenLabs',
            'model': info.get('model', 'elevenlabs-sfx'),
            'prompt': info.get('prompt'),
            'derived_from': audio_rel,
        },
        'license': {'type': 'ai-generated', 'note': 'Use subject to the provider terms for the originating generation.'},
    })
    index[name] = entry
    print(f'installed {name} <- {audio_rel}', flush=True)


def install_generated(name: str, build: Path, root: Path, index: dict) -> None:
    src = build / 'audio' / f'sfx_{name}.flac'
    meta = build / 'audio' / f'sfx_{name}.json'
    if not src.exists() or not meta.exists():
        raise RuntimeError(f'generation did not produce {src}')
    dst = root / 'sounds' / f'{name}.flac'
    shutil.copy2(src, dst)
    info = json.loads(meta.read_text())
    entry = measurements(dst)
    entry['length'] = info['length']
    entry['loudest_at'] = info['loudest_at']
    entry.update({
        'file': f'sounds/{dst.name}',
        'tags': [CATEGORIES[name], 'starter', 'stand-in'],
        'source': {
            'type': 'AI',
            'provider': 'fal.ai',
            'model': info['model'],
            'prompt': info['prompt'],
            'chosen_take': info['chosen'],
        },
        'license': {'type': 'ai-generated', 'note': 'Starter stand-in; replace with the AH-preferred licensed recording when available.'},
    })
    index[name] = entry
    print(f'installed {name} <- generated {info["model"]} take {info["chosen"]}', flush=True)


def install_audiohero(name: str, build: Path, root: Path, index: dict) -> None:
    stem, track_id, title, description, processing = AUDIOHERO[name]
    src = root / 'inbox' / f'{stem}__{track_id}.wav'
    if not src.exists():
        raise FileNotFoundError(src)
    work = src
    trim = 'event'
    if processing != 'event':
        start, duration, *mode = processing
        imported = build / 'audio' / 'import'
        imported.mkdir(parents=True, exist_ok=True)
        work = imported / f'{name}.wav'
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-t', str(duration), '-i', str(src),
            '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s24le', str(work),
        ], check=True)
        trim = mode[0] if mode else 'none'
    dst = root / 'sounds' / f'{name}.flac'
    kwargs = {'tail_db': 60} if name in ('church-bell', 'match-candle', 'piano-note') else {}
    info = clean(str(work), str(dst), trim=trim, **kwargs)
    entry = measurements(dst)
    entry['length'] = info['length']
    entry['loudest_at'] = info['loudest_at']
    entry.update({
        'file': f'sounds/{dst.name}',
        'tags': [CATEGORIES[name], 'starter'],
        'source': {
            'type': 'AH',
            'provider': 'AudioHero',
            'track_id': track_id,
            'url': f'https://download.audiohero.com/track/{track_id}',
            'title': title,
            'description': description,
        },
        'license': {
            'type': 'AudioHero subscription',
            'note': 'Single-user licence; keep audio untracked. Use in new videos only while the subscription is active.',
        },
    })
    index[name] = entry
    print(f'installed {name} <- AudioHero {track_id}: {info["length"]}s, loudest at {info["loudest_at"]}s', flush=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('names', nargs='*', help='build only these cue names')
    parser.add_argument('--root', type=Path, default=Path(os.path.expanduser(
        os.environ.get('GLADFRAME_SFX_LIBRARY') or str(REPO / 'library' / 'sfx' / 'local'))))
    parser.add_argument('--batch-size', type=int, default=3)
    args = parser.parse_args()
    wanted = args.names or list(CATEGORIES)
    unknown = set(wanted) - set(CATEGORIES)
    if unknown:
        parser.error('unknown sound(s): ' + ', '.join(sorted(unknown)))

    root = args.root.resolve()
    build = root / 'build'
    (root / 'inbox').mkdir(parents=True, exist_ok=True)
    (root / 'sounds').mkdir(parents=True, exist_ok=True)
    build.mkdir(parents=True, exist_ok=True)
    index = load_index()

    audiohero_available = {
        name for name, (stem, track_id, *_rest) in AUDIOHERO.items()
        if (root / 'inbox' / f'{stem}__{track_id}.wav').exists()
    }
    for name in wanted:
        if name in audiohero_available:
            install_audiohero(name, build, root, index)
            save_index(index)
        elif name in SEEDS:
            install_seed(name, root, index)
            save_index(index)

    generated = [name for name in wanted if name in SOUNDS and name not in audiohero_available and name not in SEEDS]
    old_cwd = Path.cwd()
    try:
        os.chdir(build)
        for i in range(0, len(generated), args.batch_size):
            batch = generated[i:i + args.batch_size]
            result = generate({name: SOUNDS[name] for name in batch}, variants=4, only=batch)
            if any(item is None for item in result):
                return 1
            for name in batch:
                install_generated(name, build, root, index)
                save_index(index)
    finally:
        os.chdir(old_cwd)

    print(f'\n{len(wanted)} sounds ready in {root / "sounds"}')
    print(f'index updated: {INDEX}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
