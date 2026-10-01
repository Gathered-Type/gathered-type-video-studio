# Research

Historical notes migrated on 2026-09-29. Preserve dates, versions, and evidence; consult the production guide and Settings for current requirements.


Tools and approaches we evaluated, and why they were or weren't adopted.

## Renderers we evaluated

- **fframes (Rust, SVG → Skia/tiny-skia), 2026-09-28: not adopted.** As shipped (1.0.2) it draws Khmer syllables on
  top of themselves (`usvgr` uses a cluster's widest glyph as its advance; reported as
  [fframes#152](https://github.com/dmtrKovalenko/fframes/issues/152), with the one-line fix from upstream resvg).
  With the fix patched in locally, pray-daily's dawn scene rendered identically to Chrome (Bayon), and Kantumruy
  Pro only needed a static Bold instance (it renders variable fonts at their default weight; make one with
  fontTools' `varLib.instancer`). CPU render was ~72 ms/frame including the encode, against Chrome's ~100 ms plus
  a separate encode. It still loses on what matters here:
  - every edit is a ~20 s Rust compile
  - Khmer lines have to be placed by hand; its text measuring and wrapping are unshaped and ignore zero-width spaces
  - `readcheck` and `zwsp.py` would have to be rebuilt without a DOM
  - its `frame` / `strip` / `onion` previews sometimes reused text laid out for an earlier frame (a chip's label
    drawn small and off-centre) while the final render was right
  - output is tagged BT.601
  Worth borrowing: onion-skin motion trails, labelled strips, `audio at <t>`, draft/range renders, snapshot tests,
  `--json` output. Revisit if the Khmer fix lands upstream and render speed ever matters (its GPU backend claims
  ~10x the CPU one).

## Motion-design research (2026-09): what we adopted and what we didn't

From the "Opus 5.5 motion design" wave (hyperframes, Remotion's agent skills, claude-animation-skill, PDoomVideo,
the awesome-ai-motion prompt library) and fframes' agent tooling, adapted to Khmer devotional shorts:
- **Adopted:**
  - `verify.mjs` (determinism) and springs (`lib/motion.js`).
  - Faster line staggers, and hand-offs where the old element leaves as the new text rises.
  - Selective motion blur, static grain, and warm light leaks instead of white flashes.
  - Review sheets with onion skins (`critique.mjs`) plus the rubric above.
  - Sound cues in the page with a timeline report and a per-cue level report.
  - Draft renders, snapshot tests, parallel rendering, and `--json` for `readcheck`.
  - The then-current 40 px minimum text size (historical; current limits come from Settings → Reading), and the scene planner (`readtime.mjs --beat`).
- **Adapted:**
  - "Something new on every beat": only in backgrounds, canvas and transitions. Text keeps its reading holds.
  - Hard hits and SFX placement follow the measured loudest point.
- **Not adopted:**
  - Audio-reactive scale or pulsing on text (our rule: text never moves while it should be read).
  - A camera push on the whole stage (it would move held text).
  - Fast cuts every beat.
  - Word- or character-level Khmer animation (lines are 1-3 words; see step 5).
  - A separate `STYLE.md` (the README held the guidance at the time; the production guide and knowledge library now separate current rules from history).
  - Parallel segment encoding (x264 already uses the cores).
  - Remotion, HyperFrames or fframes as renderers (see above: Khmer, readcheck and iteration speed decide).
