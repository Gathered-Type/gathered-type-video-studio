# Historical feedback notes

Migrated intact from README on 2026-09-29. These are observations and preferences from earlier videos, not newly validated universal rules. Find scoped guidance in [the knowledge index](../README.md). Current reading limits come from Settings and the production guide.

- **Readable, not fast** — see the reading-time rule above; `readcheck` must pass.
- **Big enough to read at a glance.** A phone shows the 1080 px frame about 360 px wide, so sizes land at a third.
  Author lines, category chips and verse chips at 26–38 px were illegible, and supporting lines at 58–66 px in a
  regular weight still read small (7-reasons-you-should-pray). `readcheck` fails anything under the smallest text size
  (Settings → Reading, 64 px by default); treat it as a floor for labels, not a size for sentences, and give smaller
  lines weight and contrast. Texture you don't expect anyone to read (a fading teaser sentence) goes in
  `data-read-ignore`.
- **Motion should feel physical and deliberate.** `lib/motion.js` has deterministic springs that settle naturally
  (`tl.fromTo(el, {yPercent: 110}, {yPercent: 0, ...spring({response: 0.45})}, t)`; `damping` below 1 overshoots) and
  `track()` for canvas values that change target more than once. Use them, GSAP's eases or your own curves, whatever
  suits the piece. Line staggers around 0.1 s rather than 0.3 s let text read sooner and leave it more hold time.
- **What reviewers called "template"**: bouncy `back.out` overshoot, a white flash on a cut, every block entering the
  same way, things shrinking and fading into an empty frame between scenes, and an orange glow under a button. Find
  your own alternatives.
- **No view counts** or other popularity numbers.
- **No Khmer voiceover.** ElevenLabs has no Khmer TTS: `eleven_v3` rejects `language_code: "km"`, and without it the
  takes come out accented, stuttering or truncated; the shared voice library had no Khmer voices (2026-09-27).
- **Khmer copy comes from the article, verbatim where possible.** Any line we compose (labels, CTA headlines) gets
  listed for a native Khmer reader to check before posting.
- The article URL can't be clicked inside a Reel/TikTok — put it in the caption, first comment or bio.
