# Knowledge library

Reusable findings live here, apart from application code and the [production manual](../docs/production.md).
Read this index, then load only the records relevant to the current task. A new video starts from its article;
case studies and technique notes are references after choosing a concept, not creative templates.

## How to use a lesson

- `observed`: evidence from a particular case; check whether the same conditions apply.
- `validated`: a dated verification supports the recommendation in its stated scope.
- `preference`: an explicit editorial or user choice, not an experimentally proven improvement.
- `superseded`: history only; follow the replacement record.

Settings is the source for configurable preferences and limits. The production guide and executable checks
define current requirements. Historical notes do not override them. Missing verification dates remain `unknown`;
migration does not count as verification. Use `node tools/knowledge.mjs list [topic]` for record metadata.

## Layout

- [Measure real text after fonts load](lessons/layout/measure-rendered-text.md) — observed; glyph fit and clipping.
- [Center compositions on the frame](lessons/layout/frame-centering.md) — preference; symmetric margins.
- [Treat the text floor as a floor](lessons/layout/text-size-floor.md) — observed; phone reading and supporting copy.
- [Reading guidance and sources](../docs/reading-guidance.md) and [current format rules](../docs/production.md#format).

## Motion

- [Make tween state explicit](lessons/motion/explicit-tween-state.md) — observed; forward/backward seeking.
- [Start clipped reveals explicitly](lessons/motion/clipped-reveal-start.md) — observed; visibility auditing.
- [Visual technique recipes](techniques/visual.md) — consult after choosing a technique.

## Music

- [Measure generated music](lessons/music/measure-generated-music.md) — observed; tempo, phrase, and edit alignment.
- [Use concrete music prompts](lessons/music/concrete-music-prompts.md) — observed; Lyria listening experiments.
- [Music direction and editing guide](techniques/music.md) — prompts, cuts, and historical take measurements.

## Sound

- [Audition important sound effects](lessons/sound/audition-effect-models.md) — observed; model comparisons by sound.
- [Sound and mix guide](techniques/sound-and-mix.md) — prompts, trims, stereo, and cue levels.

## Rendering

- [Check the encoded true peak](lessons/rendering/encoded-true-peak.md) — observed; AAC overshoot.
- [Pipeline gotchas](techniques/pipeline-gotchas.md) — dated failures, workarounds, and named examples.

## Writing

- [Keep creative feedback scoped](lessons/writing/scoped-creative-feedback.md) — observed; avoid turning examples into universal style bans.
- [Creative direction](../docs/production.md#creative-direction) and [native-language review](../docs/khmer-review.md).

## Workflow

- [Capture and curate](CONTRIBUTING.md): proposals, evidence, deduplication, promotion, and evaluation.
- [Lesson template](templates/lesson.md) and [proposal format](templates/proposal.json).
- [Inbox](inbox/README.md): uncurated proposals; do not load it as production guidance.

## Research

- [Knowledge architecture and evaluation](research/knowledge-architecture.md): sources, tradeoffs, and how to test usefulness.
- [Original feedback notes](research/legacy-feedback.md): preserved historical observations and preferences.
- [Shorts and article-reading research](research/shorts-and-reading.md): sources and limits of audience claims.
- [Renderer and motion research](research/renderers-and-motion.md): dated adoption decisions.

## Case studies

[Earlier videos](case-studies/videos.md) record prompts, scene tables, and revisions. Consult them for a specific
historical question or an explicitly requested reference, rather than choosing a new video's style from them.

## Technique references

[Six curated external examples](references/README.md) include local timestamped frame sheets, source attribution,
useful principles and counterexamples. After choosing an article-led premise, consult at most two that fit a
specific technique, or record that none fits. They are quality-comparison material, not templates or instructions.
Use `node tools/knowledge.mjs references [tag]` to find metadata, then follow [the review procedure](references/REVIEW.md).
Sampled stills do not establish pacing, sound quality or audience retention.
