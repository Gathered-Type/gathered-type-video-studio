# Sound effects and mix

Production instructions and listening comparisons migrated from README step 7 on 2026-09-29. Model preferences describe the tested sounds and versions, not a guarantee for future generations. Follow current tools for encoding and levels, and audition important effects. See [sound lessons](../README.md#sound) and the [production workflow](../../docs/production.md#workflow-in-detail).

Effects are generated on **fal.ai** by `tools/sfx.py`, listed per video in `project.json`'s `"sfx"` as
`name: {prompt, seconds, …options}`. The default model is **ElevenLabs Sound Effects v2** (`fal-ai/elevenlabs/sound-effects/v2`: 48 kHz
stereo WAV, $0.002/s, ~3 s warm). `python3 tools/project.py sfx videos/<slug> [name…]` runs 3–4 takes per effect in parallel, trims each
to its main event (4 ms fade-in, fade-out), normalises its peak to −1 dBFS, narrows stereo so wide that a phone
speaker would lose it, and keeps the best as `audio/sfx_<name>.flac` with `audio/sfx_<name>.json` (model, prompt,
`loudest_at`, every take's score). Re-running reuses unchanged takes from `audio/raw/` (git-ignored), so tweaking
trim options costs nothing.

**Which model** (tested 2026-09-28 on whoosh, riser, swell, tap, flip, impact against Sonilo v1.1, Stable Audio 2.5
and 3, Mirelo 1.6, Cassette and MMAudio — only ElevenLabs made a real riser and a swell that blooms and decays):

| model (`{'model': …}`) | use for | notes |
|---|---|---|
| `elevenlabs` (default) | designed and cinematic sounds, continuous textures, gestures (see below) | no seed: takes are just repeated calls; clips loud tonal sounds at the source (below) |
| `mmaudio` | single real-world events, footsteps, sparse outdoor ambiences (see below) | 64 kbps mono; pads clips with junk, so the trim and 4–6 takes matter; its short events are quiet: ~2× the gain of an ElevenLabs version |
| `sonilo` | a whoosh that must rise and fall centred in an exact length; soft UI taps | darker; its impacts start with a click |
| `mmaudio` | **page flips and paper Foley, birds and nature beds** — it beat ElevenLabs (and the rest) on both in two rounds of listening, even against ElevenLabs' best prompts | 64 kbps mono; its "whooshes" are flat wind; pads clips with junk, so the trim and 4–6 takes matter; a flip is a ~40 ms snap: give it ~2× the gain of an ElevenLabs flip |

**Which model for which sound** (labelled listening tests, rounds 1–4, 2026-09-28; round 4 was blind):

| MMAudio won | ElevenLabs won | No audible difference |
|---|---|---|
| page flip (3 rounds), clock tick (ElevenLabs was very bad), match strike, footsteps on gravel, birds (2 rounds), gentle wind, crickets, wok sizzle | whoosh, riser, swell, impact, soft UI tap, paper slide, light rain, rain on a tin roof, fire crackle, stream (close), knock on a door, book closing, rooster (slightly, even clipped), church bell, deep breath, notification chime, phone swipe | keys jingling, keyboard typing, motorbike traffic, calm heartbeat |

**The rule this suggests:**
- **MMAudio** is better at **crisp, small, high-frequency detail** (ticks, paper, a match scrape, gravel crunch) and at
  **hissy natural beds** (birds, crickets, wind, sizzle).
- **ElevenLabs** is better at **sounds with body, resonance or pitch** (knocks and thuds, bells, animals, voices and
  breath, water, rain, fire) and at **anything designed or UI**.
- In a tie, prefer ElevenLabs (48 kHz stereo, fewer junk takes).

The first guess ("MMAudio for any single real-world event") scored 6 right, 4 wrong and 4 ties in the blind round.
The ElevenLabs half held (5 of 6); the MMAudio half didn't (1 of 4: ElevenLabs won the knock, the book close and the
rooster, and MMAudio won the wok). `library/sfx/WANTED.md`'s "AI stand-in" column follows this rule and marks what was
tested. When a sound matters, audition both (`experiments/sfx-compare/round3.py` and `round4.py` are templates;
round 4's blind A/B with a reveal is the fairer design).

- **ElevenLabs clips loud and tonal sounds at the source.** It renders them too hot and hard-clips at full scale:
  3 of our 8 comparison clips, and the whoosh pray-daily v7 first shipped with, had flat tops, and a swell had 694
  samples at full scale. That's the "sometimes distorted" sound. No output format avoids it (MP3 just flat-tops at
  −0.2 dBFS), and turning the take down can't undo it. What helps:
  - soft wording ("gentle, quiet, soft"; never "huge, loud, epic")
  - `influence` 0.3–0.4 for swells, risers and chimes
  - 4 takes

  `tools/sfx.py` detects clipped takes (the peak near full scale, hit again and again) and scores them ×0.2, warning if it
  has to pick one. It also normalises to −1 dBTP true peak, and measures the peak after narrowing wide stereo (it
  used to add a fixed 1.25× gain there, which could clip).
- **Short Foley one-shots with ElevenLabs:** 1.0 s, `influence` 0.6–0.8, one physical action described plainly. "A
  single crisp page flip: one sheet of paper flicked over, a short papery swish and flap, close and dry, one-shot."
  gives a 95 ms flip. The word "tearing" gave 0.6 s of ripping, "book page" prompts came out muffled, and 1.5–2 s
  gave strings of rustles.
- **Birds: use MMAudio.** ElevenLabs gives one or two close birds chirping over silence, often stops early, and shows
  a gritty 300–1500 Hz band on every chirp. Its best prompt was "Nature ambience, early morning in the countryside:
  faint birds chirping in the distance…" at `influence` 0.3, and it worked in 1 of 4 takes. For other ElevenLabs
  beds, ask for 1.5–2× the length you need, and don't rely on `loop`.
- The round-2 comparison (`experiments/sfx-compare/round2.py`) plays the new ElevenLabs prompts next to round 1's
  winners, and the same swell clipped and clean. **Verdict (2026-09-28, by ear): MMAudio still won the page flip and
  the birds; the clipping protections made ElevenLabs sound clean.** Round 3 (`round3.py`, eight Foley and nature
  sounds through the real pipeline) and round 4 (`round4.py`, 14 more, blind) gave the table above.
- **Prompt ElevenLabs by describing the envelope** and using its words (whoosh, riser, impact, braam, one-shot):
  "Airy whoosh transition: starts quietly, swells quickly as it sweeps past, then fades away. Bright, light,
  high-frequency air." (1.5 s, `influence` 0.7). **Never negate** — "cinematic whoosh … no rumble" came back as
  mostly sub-bass. Always give a duration (auto once picked 8 s); `influence` (prompt_influence) 0.5–0.7.
- **Trim options:** `head_db` (lead-in kept; 60 for risers and swells so the quiet build survives), `tail_db`
  (60 for booms and blooms), `trim: 'none'` for ambiences. The trim works on a 50 ms envelope: a sub-bass boom
  swings ±10 dB between 10 ms windows and looked like new attacks (the impact was cut to 0.5 s).
- **Stereo:** ElevenLabs sometimes returns takes with left/right correlation below 0 (out of phase: −3 to −4 dB
  and a hollow sound in mono). The picker prefers takes above 0.3 and narrows the rest.
- **Look before you use:** `audio/raw/<name>.png` stacks every take (waveform on a square-root scale, so junk
  shows, over a log spectrogram); swap with `python3 ../../tools/sfx.py choose <name> <take>`.
- **Levels:** set each gain so the effect's loudest 100 ms sits a few dB under the music's level at that moment
  (measure the music's 400 ms RMS at the cue). The new effects are 5–18 dB denser than MMAudio's thin transients,
  so old gains don't carry over. A quiet **ambient bed** (birdsong under pray-daily's dawn and cards) makes a
  scene feel real.

The cues themselves are the `cue()` calls in `index.html` (step 5): `mixlib.page_cues()` reads them through
`tools/timeline.mjs` and subtracts each effect's `loudest_at` (from `audio/sfx_<name>.json`, or
`library/sfx/index.json` for library sounds) so the loudest point lands on the cue time. Names resolve to
`audio/sfx_<name>.flac|.wav|.mp3`, then `library/sfx/`. `python3 tools/project.py mix videos/<slug>` writes `audio/mix.wav` at −14 LUFS and
prints every cue's level against the music around it (accents 2-8 dB under the music, beds 10-15 dB under;
walk-by-the-spirit's heartbeat and opening whoosh sit 5-7 dB over it, by design), the loudness of each scene, and
`audio/mix.png` (waveform, scene starts in cyan, cues in yellow).

To choose between effect models by ear, `experiments/sfx-compare/` renders a labelled comparison: 8 sounds × 7 fal
models, one take each, level-matched (`python3 gen.py`, ~$2; video in `~/Movies/gladframe-sfx-compare/`).
