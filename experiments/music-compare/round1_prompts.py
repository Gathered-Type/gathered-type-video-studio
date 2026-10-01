"""Lyria 3.5 prompt test, round 1 (2026-09-28): the organic-prompt variants B-G (A = videos/pray-daily/music.py
unchanged). By ear: A and E opened with long quiet intros, B sounded weird, D's "live to analog tape" gave scratching,
C1 (felt piano and cello duo) was the favourite. Takes are in takes1/ (git-ignored). Round 2: round2.py. Same brief for all: ~34-36 s
instrumental, 80 BPM, grey quiet intro -> warm sunrise at 0:12 -> gentle groove -> lift at 0:24 -> soft end ~0:30."""
import os
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'tools'))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'videos', 'pray-daily'))
from lyria import build_prompt
import music as pd

# --- B: live-room acoustic ensemble, Google's detailed-structure format kept (timestamps + intensity) -----------
B_STYLE = ('Intimate acoustic devotional music played live by a small group of session musicians together in one '
           'wooden-floored room: an upright piano with a felt mute, a fingerpicked steel-string acoustic guitar, a string '
           'quartet (two violins, viola and cello) and an upright bass. Warm and hopeful, like an early-morning prayer. '
           'Recorded with a pair of room microphones and a few close mics: natural room reverb, soft room tone, a little '
           'bleed between the instruments, real dynamics that rise and fall with the players, and human timing that '
           'breathes slightly around the pulse, nothing quantized. All real acoustic instruments; no synthesizers, pads '
           'or drum machines. The music starts immediately at 0:00, no silence.')
B_SECTIONS = [
    ('0:00', '0:12', 'Grey morning', 'Quiet and grey. The pianist plays the same two soft, felt-muted notes on every beat '
     'like a slow pendulum, over a low, unresolved cello note held with the bow. Restrained and a little melancholic; '
     'nothing develops. In the last bar the quartet swells gently, bows leaning into the strings toward 0:12.', 2),
    ('0:12', '0:24', 'Sunrise', 'At exactly 0:12 the whole group opens up like a sunrise: the quartet plays a full, warm '
     'major chord and the upright bass a deep low note. Then a gentle, hopeful groove: the guitarist fingerpicks a steady '
     'pattern, the pianist plays a simple, singable melody, the bass walks softly and a percussionist keeps light time '
     'with brushes on a snare and a hand shaker.', 5),
    ('0:24', '0:30', 'Invitation', 'A soft mallet roll on a suspended cymbal leads into 0:24, the fullest and most '
     'uplifting part: the violins take the melody an octave higher and the players dig in, warm and joyful, no fade.', 7),
    ('0:30', '0:36', 'Last chord', 'The group plays one final warm major chord together on the downbeat at 0:30 and lets '
     'it ring in the room until it fades to silence.', 3),
]

# --- C: close-miked felt piano + cello duo (later violin + nylon guitar), human push-and-pull ------------------
C_STYLE = ('A tender instrumental duo for felt piano and solo cello, recorded live in one take in a small wooden room. '
           'The upright piano has a felt strip over the strings and is close-miked, so you hear the soft hammers, the '
           'sustain pedal and the wooden action; the cellist plays expressively, with audible bow noise. Human, '
           'unquantized timing that leans and breathes around a steady pulse, with natural dynamics. Later a violinist '
           'and a fingerpicked nylon-string guitar join. Hopeful and prayerful. Natural room reverb only; no '
           'synthesizers, pads, drums or electronic sounds. The music starts immediately at 0:00, no silence.')
C_SECTIONS = [
    ('0:00', '0:12', 'Grey morning', 'Grey and still. The pianist repeats the same two soft notes on every beat like a '
     'clock, over a low cello note sustained with slow bows. Nothing develops. In the last bar the cello leans into a '
     'gentle crescendo toward 0:12.', 2),
    ('0:12', '0:24', 'Sunrise', 'At exactly 0:12 it opens like a sunrise: the piano plays a warm, open major chord with a '
     'deep low bass note and the cello sings a simple, singable melody above it, while the nylon-string guitar '
     'fingerpicks a gentle, hopeful pattern underneath.', 4),
    ('0:24', '0:30', 'Invitation', 'At 0:24 the violin joins the cello in warm harmony and the piano moves up an octave: '
     'the fullest and most tender part, no fade.', 6),
    ('0:30', '0:36', 'Last chord', 'One final major chord on the piano at 0:30, held with the sustain pedal until it '
     'fades naturally into the room.', 2),
]

# --- D: "recorded live to tape", 1970s era wording --------------------------------------------------------------
D_STYLE = ('A warm 1970s acoustic gospel-folk instrumental, recorded live to analog tape by a small band in a wooden '
           'chapel: an old upright piano, a fingerpicked acoustic guitar, an upright bass, a small string section and a '
           'drummer playing brushes. Soft tape hiss and tape saturation, a touch of wow and flutter, the natural reverb '
           'of the chapel, and real players with loose, human timing and dynamics. Warm, reverent and hopeful, like an '
           'early-morning prayer. No synthesizers and no modern cinematic production. The music starts immediately at '
           '0:00, no silence.')
D_SECTIONS = [
    ('0:00', '0:12', 'Grey morning', 'Quiet and grey. The piano plays the same two soft notes on every beat like an old '
     'clock, over a low sustained note from the bass and cellos. Restrained and a little melancholic; nothing develops. '
     'In the last bar the strings swell gently toward 0:12.', 2),
    ('0:12', '0:24', 'Sunrise', 'At exactly 0:12 the band opens up like a sunrise into a full, warm major chord with a '
     'deep low note. Then a gentle, hopeful groove: fingerpicked guitar, a simple, singable piano melody, a softly '
     'walking upright bass and brushes on the snare.', 5),
    ('0:24', '0:30', 'Invitation', 'A soft cymbal roll with mallets leads into 0:24, the fullest and most uplifting '
     'part: the strings join the melody an octave higher, warm and joyful, no fade.', 7),
    ('0:30', '0:36', 'Last chord', 'One final warm major chord played together on the downbeat at 0:30, left to ring out '
     'in the chapel.', 3),
]

# --- E: B's band and room, but naturalistic prose: no [m:ss] lines and no Intensity lines (bars instead) ----------
E_PROMPT = (
    'An instrumental piece of about 36 seconds at 80 BPM, played live by a small group of musicians together in a '
    'wooden-floored room: an upright piano with a felt mute, a fingerpicked acoustic guitar, a string quartet and an '
    'upright bass, with brushes on a snare and a hand shaker. It should sound like real people playing in a real room: '
    'natural room reverb, soft room tone, a little bleed between the microphones, dynamics that rise and fall with the '
    'players, and timing that breathes slightly around the pulse. No synthesizers, pads or drum machines.\n'
    'It begins immediately, quiet and grey: for the first four bars the piano repeats two soft notes on each beat like '
    'a slow pendulum over a low bowed cello, and the strings swell gently at the end of the fourth bar. On the fifth bar '
    'the group opens up like a sunrise into a warm major chord, then settles into a gentle, hopeful groove, a simple '
    'singable piano melody over fingerpicked guitar and a softly walking bass. On the ninth bar the violins lift the '
    'melody an octave higher for the fullest, most joyful moment, and two bars later everyone plays one last warm chord '
    'together and lets it ring out into the room. Instrumental only, no vocals.')

# --- F: minimal ----------------------------------------------------------------------------------------------------
F_PROMPT = ('Hopeful instrumental hymn at 80 BPM for upright piano, acoustic guitar and string quartet, played live by '
            'musicians in a small wooden room. Quiet and grey for four bars, then it opens like a sunrise; it lifts '
            'after eight bars and ends on one soft, ringing chord.')

# --- G: minimal edit of the pray-daily prompt: same sections/story, only the MIDI-prone words swapped ------------
# removed: "Modern cinematic ... underscore", "string pads", "Clean ... high-quality production", "clear, steady pulse",
# "quiet ticking pulse", "low, unresolved pad", "shimmering swell", "warm pads", "soft kick", "cymbal swell"
G_STYLE = ('Intimate devotional instrumental with an acoustic folk warmth, played live by a small ensemble in a wooden '
           'room: felt upright piano, warm fingerpicked acoustic guitar, a string quartet and an upright bass. Reverent, '
           'intimate and hopeful, like an early-morning prayer. Natural room sound and real dynamics, with human timing '
           'that breathes around a steady pulse; real acoustic instruments only, no synthesizers or pads. The music '
           'starts immediately at 0:00, no silence.')
G_SECTIONS = [
    ('0:00', '0:12', 'Same routine', 'Grey and monotonous. A soft, muted felt piano repeats the same two notes on every '
     'beat like a ticking clock, over a low, unresolved cello note held with the bow. Restrained and slightly '
     'melancholic; nothing develops. In the last bar the strings swell gently toward 0:12.', 2),
    ('0:12', '0:24', 'Dawn and daily prayers', 'At exactly 0:12 the music opens up like a sunrise: the string quartet '
     'blooms into a full, bright major chord with a deep, warm low note from the upright bass. Then a gentle, hopeful '
     'groove: a simple, singable felt piano melody over fingerpicked warm acoustic guitar, brushes on a snare and a light '
     'hand shaker. Peaceful and confident.', 5),
    ('0:24', '0:30', 'Invitation', 'A soft mallet roll on a cymbal leads into 0:24, the fullest and most uplifting part: '
     'the violins join and the piano melody soars an octave higher, warm and joyful, energy sustained with no fade.', 7),
    ('0:30', '0:36', 'Final chord', 'One final warm major chord played together on the downbeat at exactly 0:30, then '
     'ringing out in the room to silence.', 3),
]

PROMPTS = {
    'A': ('current pray-daily prompt (videos/pray-daily/music.py, unchanged)',
          build_prompt(36, 80, None, pd.STYLE, pd.SECTIONS)),
    'B': ('live-room acoustic ensemble, detailed structure kept', build_prompt(36, 80, None, B_STYLE, B_SECTIONS)),
    'C': ('close-miked felt piano + cello duo, unquantized, detailed structure kept', build_prompt(36, 80, None, C_STYLE, C_SECTIONS)),
    'D': ('1970s live-to-tape band in a chapel, detailed structure kept', build_prompt(36, 80, None, D_STYLE, D_SECTIONS)),
    'E': ('live-room ensemble as prose, no timestamps or intensity lines (bars instead)', E_PROMPT),
    'F': ('minimal two-sentence prompt', F_PROMPT),
    'G': ('pray-daily prompt with only the MIDI-prone words swapped (drop-in)', build_prompt(36, 80, None, G_STYLE, G_SECTIONS)),
}

if __name__ == '__main__':
    for k, (label, p) in PROMPTS.items():
        print(f'== {k}: {label} ({len(p.split())} words)\n{p}\n')
