"""Lyria 3.5 prompt styles, round 2: organic but not "live/tape", an intro that is present from the first beat,
and more modern options for variety. Same brief as round 1 (12 s phrases: sunrise at 0:12, lift at 0:24, last
chord at 0:30, 80 BPM) so every take fits a pray-daily-style edit.

Round 1 by ear (2026-09-28): A (our old prompt) and E had long quiet intros that kill the hook; B sounded
weird; D's tape wording gave scratching; C1 (close-miked felt piano + cello duo) was nice. So: no quiet intro,
no "live / recorded to tape / hiss / vinyl", specific instruments and close-miked detail, and variety.

    cd experiments/music-compare && python3 round2.py      # 6 styles x 2 takes (~$0.96), measures, builds the video

The first run gave 2 of 12 quiet intros (folk 2: sparse plucks for 5 s; pop 1: a 1.5 s fade-in) against 4 of 13 in
round 1; they were re-rolled with lyria.music's new quiet-intro check (the originals are kept as *.quiet.mp3).
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
from lyria import music, build_prompt, presence, takes   # noqa: E402

START = 'Starts right away on the first beat, clearly audible from the very first second: no silence, no fade-in, no quiet ambient intro.'
END = ('0:30', '0:36', 'Last chord', 'One final warm chord on the downbeat at exactly 0:30, ringing out naturally.', 4)
STYLES = {
    'chamber': ('Chamber: felt piano and cello (refined C)',
        'Tender, hopeful devotional instrumental for felt piano and solo cello, close-miked so you hear the soft felt hammers '
        'and the bow on the strings; a violin and a nylon-string guitar join later. Warm and intimate, natural acoustic sound, '
        'human feel with gentle dynamics. No synthesizers, pads or drum machines.',
        [('0:00', '0:12', 'Opening', f'{START} The felt piano plays a simple, slightly wistful two-note figure on every beat while the '
          'cello holds long low notes. Restrained but present.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the harmony opens into a warm major key: the violin and the nylon-string guitar join, the '
          'piano plays a simple singable melody over flowing chords, the cello moves underneath. Hopeful and warm.', 6),
         ('0:24', '0:30', 'Lift', 'The melody rises an octave and the strings play fuller, warm and joyful, with no fade.', 7), END]),
    'worship': ('Modern worship, ambient',
        'Contemporary worship instrumental: warm grand piano, ambient electric guitar with long shimmering reverb and gentle '
        'swells, a round warm bass, and soft modern drums (brushed snare, gentle kick) that enter at the sunrise. Spacious, '
        'hopeful and modern, polished but organic, played with a human feel.',
        [('0:00', '0:12', 'Opening', f'{START} Steady piano eighth notes on a simple chord with a soft ambient guitar texture; restrained '
          'but present.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the drums and bass enter, the chords open into a bright major key and the electric guitar '
          'plays a simple melodic line. Hopeful.', 6),
         ('0:24', '0:30', 'Lift', 'Fuller: the drums build, the guitar swells soar and the piano melody moves higher, energy sustained, '
          'no fade.', 7), END]),
    'folk': ('Indie folk',
        'Warm modern indie-folk instrumental: fingerpicked steel-string acoustic guitar, upright piano, a cello line, soft hand '
        'percussion and handclaps. Bright, close and natural, with a human feel. No synthesizers or drum machines.',
        [('0:00', '0:12', 'Opening', f'{START} A gentle, slightly wistful fingerpicked guitar pattern carries the melody.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the piano and cello join, the harmony brightens into a hopeful major key and soft hand '
          'percussion keeps time.', 6),
         ('0:24', '0:30', 'Lift', 'Handclaps and fuller strumming join and the melody lifts, joyful, with no fade.', 7), END]),
    'neoclassical': ('Neo-classical piano',
        'Modern neo-classical piece: a solo felt piano, close-miked, with a soft string section joining. Flowing, emotional and '
        'minimalist, with gentle, natural dynamics. No synthesizers or drums.',
        [('0:00', '0:12', 'Opening', f'{START} Flowing piano arpeggios in a minor key.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the arpeggios move to a warm major key, soft strings enter underneath and a simple melody '
          'appears in the right hand.', 6),
         ('0:24', '0:30', 'Lift', 'The strings swell warmly and the melody rises, fuller and hopeful, with no fade.', 7), END]),
    'lofi': ('Warm lo-fi',
        'Warm modern lo-fi instrumental: soft Rhodes electric piano and felt piano chords, a relaxed hip-hop beat with a loose, '
        'human swing, deep round bass and gentle clean electric guitar licks. Cosy, calm and hopeful; clean sound, no vinyl crackle.',
        [('0:00', '0:12', 'Opening', f'{START} Rhodes chords with a soft kick and snare, calm and a little wistful.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the chords brighten into a major key and the bass and a warm guitar melody join. Hopeful.', 6),
         ('0:24', '0:30', 'Lift', 'Fuller: extra percussion and a higher melody, with no fade.', 6),
         ('0:30', '0:36', 'Last chord', 'The beat stops on the downbeat at 0:30 and one warm Rhodes chord rings out.', 3)]),
    'pop': ('Uplifting acoustic pop',
        'Uplifting modern acoustic pop instrumental: bright strummed acoustic guitar, piano, warm bass, a light kick and snare with '
        'handclaps, and a simple, catchy piano hook. Positive and warm, natural and human.',
        [('0:00', '0:12', 'Opening', f'{START} Gentle muted guitar strums and piano chords.', 4),
         ('0:12', '0:24', 'Sunrise', 'At 0:12 the full band enters: the strummed guitar opens up, kick, snare and bass join; bright and '
          'hopeful.', 6),
         ('0:24', '0:30', 'Lift', 'Handclaps join and the piano hook plays an octave higher, joyful, with no fade.', 7), END]),
}
SHORT = {  # the line shown while a take plays
    'chamber': 'Felt piano and cello, close-miked; violin and nylon-string guitar join at the sunrise.',
    'worship': 'Piano, ambient electric guitar swells, warm bass; soft modern drums from the sunrise.',
    'folk': 'Fingerpicked acoustic guitar; upright piano, cello and hand percussion join.',
    'neoclassical': 'Flowing felt-piano arpeggios; a soft string section joins.',
    'lofi': 'Rhodes and felt piano, a loose hip-hop beat, round bass, clean guitar licks.',
    'pop': 'Strummed acoustic guitar, a piano hook, bass, light kick and snare, handclaps.',
}
TAKES = 2
OUT = os.path.join(HERE, 'takes2')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = [f'{k}_{i + 1}' for k in STYLES for i in range(TAKES)]
    todo = [j for j in jobs if not os.path.exists(os.path.join(OUT, j + '.mp3'))]

    def make(tag):
        key = tag.rsplit('_', 1)[0]
        _, style, sections = STYLES[key]
        return music(os.path.join(OUT, tag), seconds=36, bpm=80, key=None, style=style, sections=sections, model='lyria-3.5')

    if todo:
        takes(todo, make)
    for tag in jobs:
        lead, ramp = presence(os.path.join(OUT, tag + '.mp3'))
        print(f'{tag:16s} {lead:4.2f}s silence, {ramp:4.2f}s to full level')
    C1 = os.path.join(HERE, 'takes1', 'C_1.mp3')   # round 1's favourite (prompt C in round1_prompts.py)
    groups = [{'name': 'Round 1 favourite: C1', 'prompt': 'Close-miked felt piano and cello duo (round 1, prompt C). The reference to beat.',
               'takes': [{'label': 'C1', 'model': 'lyria-3.5', 'file': C1}]}] if os.path.exists(C1) else []
    for key, (name, style, sections) in STYLES.items():
        groups.append({'name': name, 'prompt': build_prompt(36, 80, None, style, sections), 'short': SHORT[key],
                       'takes': [{'label': f'{key} {i + 1}', 'model': 'lyria-3.5', 'file': os.path.join(OUT, f'{key}_{i + 1}.mp3')}
                                 for i in range(TAKES)]})
    spec = {'kicker': 'Lyria 3.5 · round 2', 'title': 'More styles, no quiet intros', 'excerpt': [0, 22], 'groups': groups,
            'intro': 'Six styles, from chamber to modern. Every prompt now opens clearly on the first beat, and drops the '
                     '"live / tape" words. First, the round 1 favourite (C1) for reference.'}
    with open(os.path.join(HERE, 'takes.json'), 'w') as fh:
        json.dump(spec, fh, indent=1, ensure_ascii=False)
    subprocess.run([sys.executable, os.path.join(HERE, 'build.py'), os.path.join(HERE, 'takes.json')], check=True)
