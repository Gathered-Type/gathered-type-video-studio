# Case studies

These historical notes describe local production projects that are not bundled with the open-source checkout.
Brand names and site hosts have been generalized. Use `videos/welcome/` for the public demo.

Historical notes migrated on 2026-09-29. Preserve dates, versions, and evidence; consult the production guide and Settings for current requirements.


What earlier videos did and how they changed from version to version. This is history for the people making
decisions about the workspace, not a brief. A new video starts from its own article (docs/production.md "Creative direction"),
and reusable findings are indexed in `knowledge/README.md`; technical recipes are in `knowledge/techniques/`.

## Calls to action

The endings of the first videos teased part of the article's value, then sent viewers to the rest: pray-daily showed
3 of 7 prayers, then "៥ យ៉ាងទៀត នៅក្នុងអត្ថបទពេញ"; walk-by-the-spirit answered the question only halfway, then
"ចម្លើយពេញលេញ នៅក្នុងអត្ថបទ". Both ended on an article card (cover image, title, author, read time), a
**អានអត្ថបទពេញ** button with a finger tap, and example.org.

## Speaking into a Buddhist culture

resurrection-of-jesus, at the user's request: open with
words every Khmer viewer already says (`កើត ចាស់ ឈឺ ស្លាប់`, the four sufferings), then make the gospel's claim in
their terms without mocking the practice (`គ្មានបុណ្យកុសលណា អាចយកឈ្នះលើសេចក្ដីស្លាប់បានទេ`: grace, not merit),
and give the article's answer the same shape and position on screen (cold `អាចយកឈ្នះ` "can conquer" is
replaced by gold `បានយកឈ្នះ` "has conquered"). These are composed lines: they go to the Khmer reviewer.

## Music directions (Lyria)

The prompts earlier videos used and what came back. The technical lessons are in knowledge/techniques/music.md.

The favourite of the early listening rounds was a close-miked felt piano and cello duo.
`experiments/music-compare/round2.py` holds six styles, from that chamber sound to modern worship, indie folk,
neo-classical, lo-fi and acoustic pop.

- **Epic orchestral** (resurrection-of-jesus, 2026-09-28; the chamber take sounded too small for the resurrection):
  a full orchestra "in a large concert hall", named sections, "close mics on the brass and drums", a dark
  low-string ostinato with drums from the first beat at Intensity 5, a burst at 0:12 (9) and a lift at 0:24 (10).
  Both takes kept the intro present (only 4-6 dB under the rest, against 10 dB for the chamber prompt). Take c
  followed the plan to the bar: the burst on 0:12 and a 1 s breath before the 0:24 lift. Dropping one bar of the
  burst section moved that lift onto the scene that needed it (the promise).
- **Modern epic** (same video, next round: "epic, but more modern"): "between a contemporary film trailer and a
  stadium worship anthem": big modern drums, a pulsing piano ostinato, ambient electric guitars with delay, a
  deep synth bass, strings and brass on top, "played by real musicians with human feel". Asking for "everything
  stops for a short breath on the last beat before 0:24" gave one take exactly that (f, but loud from the first
  second: a weak burst) and one a trailer-style drop, highs filtered out for a whole bar (e, darker intro, the
  one we used). One synth element didn't make it sound MIDI.
- **Indie folk** (`folk`, traits-in-a-spouse, 2026-09-28, 2 takes): "fingerpicked steel-string guitar, upright
  piano with soft felt, a cello line, shaker and cajón, later handclaps… one wooden room, close-miked". Take a came
  at 82.0 bpm with the bloom exactly on the 0:12 bar line (a one-bar breath before it, then +8 dB), steady to ~35 s
  and a quiet breakdown after; it fit a 12 s / 24 s storyboard with a plain trim, no bar edits. Take b (80 bpm)
  was re-rolled once for a quiet intro and then bloomed at 9 s after a 2 s lead-in.
- **Neo-classical** (`neoclassical`, do-you-have-to-confess-to-be-saved, 2026-09-28, 1 take): "a solo felt upright
  piano, close-miked… joined later by a small string section (two violins, viola and cello)… one quiet wooden room",
  the piano's arpeggios "a steady note on every half beat like a pendulum". The first two generations were re-rolled
  for quiet intros (2.1-2.3 s ramps), the third opened at full level. 81.8 bpm; the strings came in exactly on the
  0:12 bar line, but the level only rose ~6 dB one beat later (13 s), and a one-bar breath before the 0:24 lift. It
  asked for a minor opening and got F major: the "searching" mood came from the arpeggios, not the key. A plain trim
  fit a 12 s / 24 s storyboard. The cut's own grid measured 125 bpm (wrong); the take's grid shifted by the offset
  hit the later onsets within ~10 ms.
- **Chamber piece with a brass chorale** (custom, why-making-decisions-is-so-hard, 2026-09-28, 1 take): a felt piano
  "rocking between two chords like someone who cannot choose" over pizzicato, then "sustained strings and a warm brass
  chorale (two French horns, a trombone and a tuba)… hymn-like" at 0:12. 82.5 bpm, 0.74 s lead, a one-beat breath
  before the 0:12 phrase line and the bloom 0.6 s after it, a dip and lift at 0:23.5 - a plain trim fit a 12 s / 24 s
  storyboard. It returned 62 s: 36 s of music, 11 s of silence, then a second short piece (ignore it).
  The user found it not modern enough; the replacement (take b) asked for "modern, emotional cinematic pop…
  felt piano rocking between two chords over a deep warm synth bass pulsing in eighth notes, soft kick, finger
  snaps, ticking hi-hats, ambient guitar with delay… at 0:12 a modern worship-style lift: punchy drums, a big clap
  on two and four, wide guitars, sub bass" and "everything stops for one short breath on the last beat before
  0:12". It came at **90 bpm, not the 82 asked** (so the BPM isn't always honoured), with a one-bar filter-sweep
  breakdown (8.06-10.73 s) and the drop on the bar line at 10.73 - a breakdown/drop shape fits a "fog, then light"
  storyboard well. A faster grid shortens every scene measured in beats: re-time the scenes and re-run readcheck.

## Scene tables

### walk-by-the-spirit v2–v4 (29.9 s, music take c started 3.1 s in)

| Time | Scene | On screen | Needs / has |
|---|---|---|---|
| 0–5.0 | Cover photo (shoe sole), "ដើរ" slams in | តើយើង / ដើរ / ដោយព្រះវិញ្ញាណ / ដោយរបៀបណា? | 2.5 / 3.3 s |
| 5.0–11.6 | Orange circle wipe; Galatians 5 path | កាឡាទី ៥ · ដើរ / ដឹកនាំ / ផលផ្លែ / រស់នៅ … ព្រះវិញ្ញាណ | 5.0 / 5.3 s |
| 11.6–16.9 | Red traffic bokeh, horns, ECG + heartbeat (background shakes, text doesn't) | ចរាចរណ៍ កកស្ទះ · ហើយកំហឹង កើនឡើងក្នុងចិត្ត | 2.5 / 4.1 s |
| 16.9–20.1 | Freeze on the music hit | ដូច្នេះ តើគួរធ្វើអ្វី នៅចំណុចនេះ? | 2.5 / 2.9 s |
| 20.1–24.3 | Climax: lights turn gold and rise | ព្រះជាម្ចាស់ ជាអ្នកគ្រប់គ្រង រាល់ទាំងចរាចរណ៍ | 2.5 / 3.2 s |
| 24.3–29.9 | CTA card + tap at 28.2 | ចម្លើយពេញលេញ នៅក្នុងអត្ថបទ · card · អានអត្ថបទពេញ · example.org | card 4.6 / 5.1 s |

v2 dropped the "John Piper answers" pill, the verse chips, the "what does it mean?" scene and the card's category
chip to make room for reading time. v3 keeps v2's timing and applies the typography rules: 1.7 line
height, glows unclipped, scrims behind the hook, traffic and release text, everything inside the safe zone.
v4 (current, 2026-09-28) moves the article card 30 px down (photo 30 px shorter) so it no longer touches the
subscripts of "នៅក្នុងអត្ថបទ", and the tap finger onto the button's arrow (previous renders kept as `…-v1.mp4`,
`…-v2.mp4`, `…-v3.mp4`). v5 (2026-09-28) sets the card's author / read-time line at 40 px (was 28 px, illegible on a
phone; v4 kept as `…-v4.mp4`). v6 (current, 2026-09-28) is the motion pass: springs instead of five `back.out`
bounces, 0.1 s line staggers, warm light leaks on "ដើរ" and the release instead of white flashes (none at the freeze:
its stillness is the point), the heartbeat sound and pulses driven by one constant, cues in `index.html`, motion blur
on the orange wipe and the card, static grain (MP4 25.1 -> 15.0 MB), transform zoom and a dark button shadow
(v5 kept as `…-v5.mp4`).

### pray-daily v3–v5 (29.9 s, 80 bpm grid; table shows v4, v5 moves the call to action to beat 28)

| Time | Beats | Scene | On screen | Needs / has |
|---|---|---|---|---|
| 0–4.5 | 0–6 | Grey cover photo; "ដដែលៗ" echoes on each beat | រៀងរាល់ថ្ងៃ... ពាក្យអធិស្ឋាន ដដែលៗ | 2.5 / 3.3 s |
| 4.5–9.1 | 6–12 | Tear-off calendar Mon→Sun (day names only) | ហេតុអ្វីបានជាជីវិត មិនមានការផ្លាស់ប្រែ អ្វីបន្តិចសោះ? | 2.7 / 3.5 s |
| 9.1–13.6 | 12–18 | Sunrise + rays | របៀបអធិស្ឋាន ៧ យ៉ាង ដ៏សាមញ្ញប្រចាំថ្ងៃ · ទំនុកតម្កើង ៨៦ | 2.9 / 3.4 s |
| 13.6–17.3 | 18–23 | Prayer card 1 (1/7) | សូមផ្ទៀងព្រះកាណ៌មក ចំពោះសេចក្ដីអធិស្ឋាន របស់ទូលបង្គំ | 2.7 / 3.2 s |
| 17.3–21.8 | 23–29 | Prayer card 2 (2/7) | សូមការពារ និងរក្សាទូលបង្គំ | 2.5 / 3.9 s |
| 21.8–29.9 | 29–39.8 | CTA card, tap on the final chord (beat 36) | ៥ យ៉ាងទៀត នៅក្នុងអត្ថបទពេញ · card · អានអត្ថបទពេញ · example.org | card 5.5 / 7.4 s |

v3 dropped the third prayer card, the verse references on the cards, the "from King David's prayer" line and the
calendar's small caption to make room for reading time. v4 keeps v3's timing and applies the typography
rules; the dawn title now breaks at the article's word boundaries as "របៀបអធិស្ឋាន / ៧ / យ៉ាងដ៏សាមញ្ញ / ប្រចាំថ្ងៃ"

**v5 (current, 2026-09-28): new audio, same picture.** Music is Lyria 3 Pro take h (8 takes tried, `music.py`),
with its repeated second intro bar dropped: the clock-like two-note intro carries the hook and the calendar, a
riser under the page tears blooms into the sunrise on beat 12 (9.06 s), a cymbal lift on beat 28 (21.07 s) now
starts the call to action (one beat earlier than v4), and a new chord lands on the tap (beat 36, 27.07 s); the
beat grid is 0.063 + n × 0.7501 s. Effects are ElevenLabs SFX v2 on fal (`sfx.py`): a clock tick on each "ដដែលៗ"
echo, a whoosh into the calendar and the call to action, six page tears, a sunrise swell, a low boom and wind
chimes at dawn, birdsong under the dawn and the prayers, a paper swish per card and a click for the tap. The
article card sits 50 px lower (photo 50 px shorter) so it clears the subscripts of "នៅក្នុងអត្ថបទពេញ", and the
finger taps the arrow instead of covering the words. Previous renders kept as `…-v2.mp4`, `…-v3.mp4`, `…-v4.mp4`
(ElevenLabs music) and `…-v5-mmaudio.mp4` (first v5 cut, MMAudio effects, card over the text).

**v6 (current, 2026-09-28): motion pass, same timing and audio.** Springs from `lib/motion.js` replace every
`back.out` / `expo.out` (no overshoot on words); line staggers 0.1 s instead of 0.3 s, so the question holds 3.7 s
(was 3.5) and every block reads sooner; a warm light leak replaces the white flash at dawn and the question now leaves
before the dawn title rises; card 2 swipes out like card 1 while the call to action rises (it used to shrink and fade
into an empty frame); the article card lost its 26 px category chip and its author line is 40 px. v5 kept as
`…-v5.mp4`.

**v7 (current, 2026-09-28): research pass.** Sound cues moved into `index.html` (same mix, within 1 ms), motion blur
on the calendar entrance, page tears and card swipes (128 frames), static grain (MP4 35.5 -> 17.7 MB), the sun rises
on a `track()` spring, the card photo zooms with a transform, and the button has a dark shadow instead of an orange
glow. v6 kept as `…-v6.mp4`.
