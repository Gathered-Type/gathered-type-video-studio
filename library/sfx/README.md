# Sound-effect library

The current starter library lives in the working tree at `library/sfx/local/`. Its instructions and empty folder
structure are committed, while downloaded/generated audio and build artifacts are git-ignored. The committed
`index.json` contains cue timing, tags, source and licence metadata. `mixlib` checks a video's local `audio/` first,
then `library/sfx/local/sounds/`, then the legacy files in this directory. Set `GLADFRAME_SFX_LIBRARY` only if you need
to override the working-library location.

Build the 35 ★ sounds from `WANTED.md` with:

```sh
python3 tools/build_sfx_library.py
```

The builder imports the selected AudioHero WAVs from `library/sfx/local/inbox/`, reuses proven designed
effects already in the repo, and generates clearly labelled AI stand-ins for anything still missing. Replacing a
sound under the same cue name does not require changes to a video's `cue()` calls. Raw generated takes remain in
`library/sfx/local/build/`.

Generated with ElevenLabs sound generation (`tools/eleven.py sound(...)`, prompt_influence 0.5) for the first two
videos. New videos generate their own effects on fal (`tools/sfx.py`, ElevenLabs SFX v2 by default - see the [production guide](../../docs/production.md#7-sound-effects-and-mix)); this library is what walk-by-the-spirit uses. `mixlib.mix()` finds these by name, after
any `audio/sfx_<name>.flac|.wav|.mp3` in the video folder.

- **Loudest at** is the offset from the file start to its loudest 20 ms. Start the effect that much *before* the
  on-screen hit (e.g. a whoosh peaking at 0.18s starts 0.18s before the wipe's midpoint).
- Every effect peaks close to 0 dBFS, so mix gains stay below 1 (typically 0.2-0.8; the quiet `tap` takes ~1.2).

| name | length | loudest at | sample peak dBFS | used for | prompt |
|---|---|---|---|---|---|
| `whoosh` | 1.2s | 0.18s | 1.6 | scene transitions, wipes, zooms | fast airy cinematic whoosh transition, clean, no rumble |
| `impact` | 2.5s | 0.02s | -3.1 | a key word slamming in, a freeze | deep soft cinematic sub boom impact with long reverb tail, subtle and warm |
| `horns` | 4.5s | 3.06s | 2.7 | traffic / city frustration | city traffic jam, several car and motorbike horns honking impatiently, engines idling, busy Asian city street |
| `heartbeat` | 3.0s | 1.82s | 2.4 | anger, anxiety, tension (thumps at 0.06/0.44/0.92/1.34/1.80/2.24s) | tense heavy heartbeat, getting faster, close and deep |
| `riser` | 2.5s | 2.22s | 2.5 | build into a reveal | soft shimmering reverse swell riser building up, cinematic |
| `chime` | 2.5s | 0.52s | -4.8 | release, light, peace | gentle bright shimmer chime with warm pad bloom, uplifting, magical but subtle |
| `steps` | 2.4s | 1.90s | -13.7 | walking motif (unused so far) | four calm footsteps walking on a paved path, clean, close |
| `tap` | 0.6s | 0.00s | -6.8 | finger tapping the CTA button | soft modern UI button tap click |
| `flip` | 0.6s | 0.24s | 0.3 | calendar / page turns | single paper calendar page tearing off and flipping, quick, crisp |
| `tick` | 5.0s | 1.48s | -10.6 | time passing (unused so far; not on any beat grid) | old clock ticking steadily, close and dry, no reverb |
| `swell` | 3.0s | 0.78s | 1.9 | dawn / big reveal (blooms 0.84s in) | warm cinematic sunrise swell with bright shimmer, rising then blooming |
| `pop` | 0.7s | 0.16s | -4.6 | cards sliding in | soft airy swoosh as a card slides into place, gentle, modern UI |
| `lock` | 0.5s | 0.16s | -3.2 | locked / teaser items | small metal padlock clicking shut, subtle |
| `count` | 1.5s | 0.00s | -5.6 | number counters (avoid view counts - see style rules) | fast soft digital counter ticking up, rapid tiny clicks, subtle |
