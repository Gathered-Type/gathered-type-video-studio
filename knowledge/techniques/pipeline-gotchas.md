# Pipeline gotchas

Historical technical observations migrated from README on 2026-09-29. Examples name the videos where failures occurred. Reproduce relevant failures against current tools before treating a workaround as general guidance. See [scoped lessons](../README.md).

- **Cloudflare**: only a headed browser gets through (see step 1).
- **GSAP + CSS transforms**: never set `transform` in CSS on something GSAP also moves with `yPercent`/`xPercent`
  — GSAP parses it into pixels and adds it (our orange panel never left the screen). Set the start state in GSAP.
- **GSAP `fromTo` renders its *from* state immediately**, even before its start time. For effects that should be
  invisible until their cue (ripples, repeated pulses), pass `immediateRender: false`.
- **Seeking to exactly 0 skips zero-duration `set()`s** → black first frame. `renderFrame` seeks `t + 1e-4`.
- **A property only in a `fromTo`'s from-vars is not re-applied on backward seeks.** why-making-decisions-is-so-hard
  had `{opacity: 1, clipPath: …}` → `{clipPath: …}` on its title, and `transformPerspective`/`transformOrigin` only in a
  card's from-vars: `verify.mjs` failed at 5 frames (PSNR 22 dB). Put every animated property in both vars, and set
  one-off properties (origin, perspective, an opacity switch) with `tl.set()`.
- **Two tweens on one element's same property must not overlap in time.** Seeking forward the later one wins,
  seeking backward the earlier one does (why-making-decisions-is-so-hard's camera steps on every fork: fine at 82 bpm,
  PSNR 16 dB at 90 bpm when a half-beat fork started before the last spring settled). Cap a spring's `response` at
  the gap to the next tween ÷ 1.55 (critically damped springs settle in ~1.5 × response).
- **Never put `visibility` in a `fromTo`'s from-vars.** After a backward seek GSAP restores the recorded hidden
  state and the element never shows again (walk-by-the-spirit's orange `#wipe2` vanished at 5.13 s whenever
  readcheck had seeked back). Use `show()` / `tl.set()` for visibility. `node tools/verify.mjs videos/<slug>`
  renders a frame after every tween boundary forward, backward and forward again, and fails where they differ.
- **Text shadows leak out of reveal masks**: glyphs waiting below a mask still cast their big blurred shadow into
  view. Fade opacity in along with the slide.
- **readcheck treats `clip-path`-hidden text as visible.** treasuring-gods-word's promises, written left to right
  by a clip-path reveal, counted as on screen from the first frame: 6 lines at once and 1:1 contrast. Give a
  clipped reveal an opacity switch at its start (docs/techniques.md).
- **Khmer line breaks**: break lines by hand (`<br>` or separate `.m` lines); keep line-height ≥ 1.32 in Bayon.
- **Full-range colour**: frames are captured as JPEG (full range); `encode.sh` converts to BT.709 limited range,
  otherwise phones show washed-out or crushed blacks.
- **Render speed on the M1**: one Chrome page renders one frame at a time and leaves most of the 8 cores idle;
  the old `x264 -preset slow` intermediate cost another third. `render.mjs` runs 4 browsers (one page each - several
  pages of one browser stall, background tabs stop firing requestAnimationFrame) on contiguous chunks and writes
  JPEGs; 897 frames take ~27 s plus ~8 s to start the browsers (was ~90 s), same quality (both ~37 dB against
  Chrome's PNGs). Chrome can take 10 s to close on a busy Mac: `render.mjs` kills it after 2 s.
- **Audio levels**: ElevenLabs SFX peak near 0 dBFS — gains above 1 (we tried ×5 on the chime) make the limiter
  duck the whole mix. Use one static gain to −14 LUFS; `loudnorm` in single-pass/dynamic mode pumps around silences.
- **Meters lie about bright sounds**: measure SFX peaks at full sample rate — downsampling to 8 kHz hid the chime's
  energy.
- **ElevenLabs key permissions** are per key (voices_read, speech_to_text, speech_to_speech, history are off on
  ours). The Music API needs a paid plan; pay-as-you-go allows ~2 concurrent requests (429 otherwise).
- **Lyria uses Gemini, not Vertex**: Gladframe supports Lyria 3.5 through the Gemini API only.
- **fal queue URLs**: use the `status_url` / `response_url` the submit returns (they can drop the endpoint's
  subpath). The audio URL is public but expires — download it straight away.
- **AAC adds true-peak overshoot**: a mix limited to −1.5 dBTP measured −0.9 after encoding with bright
  ElevenLabs transients, so `mixlib` limits at −2 dBTP (→ about −1.6 in the MP4).
- **FLAC and tiny frames**: after an `atrim` that starts mid-frame, ffmpeg's FLAC encoder can fail with "invalid
  block size" on a 15-sample first frame; `asetnsamples=n=4096:p=0` before the encoder fixes it.
