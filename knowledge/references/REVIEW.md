# Review against technique references

Make observable craft gaps concrete while preserving the article's own story. This is a review procedure, not
an instruction to generate new media, render the full video, or change a project during a review-only request.

## Select and inspect

Read the article and `direction.md` first. Name the viewer's tension, the insight delivered and the remaining
reading benefit. Select at most two cards from [the index](README.md) relevant to a specific craft question;
record `none suitable` if forcing a reference would distort the article.

Read the chosen cards and inspect their local sheets. Record reference ids and sampled timestamps, the principle
you are comparing, and which details must not transfer. Use the limitations as actively as the positive examples.
Do not turn a square or landscape demo, short Latin label, arbitrary ban or flashy showreel into a production rule.

## Compare observable moments

Inspect the draft's hook, phone, beat and cut sheets plus preview frames at the important moments. Check actual
playback muted and with sound when available. Record separately what was inspected: stills, playback, audio,
native-language review or audience data. If only stills are available, leave rhythm, easing and sound judgments
unverified and identify the playback check still needed.

- **Hierarchy:** Where does the eye go first? Is the article's key text readable at phone size with its real font?
  Compare foreground/background priority, not a reference's tiny text or exact layout.
- **Continuity:** What subject or relationship survives the transition? Does the change connect ideas or merely
  decorate a cut? Check our transition's intermediate frames rather than inferring smoothness from sparse reference samples.
- **Development:** What becomes known, changes or resolves in each scene? An accumulating process or visual
  discovery is useful only if supported by the article. Motion without a new insight is not development.
- **Intentional rest:** Is there a stable reading hold, contrast with important motion, and a reason for the pause?
  Neither constant ambient movement nor a fixed scene is automatically good or bad.
- **Depth and finish:** Do layering, contrast, subject scale and crop serve the message? Check clipping, overlaps
  and timing in our render. Do not add effects simply because a reference contains them.

For each relevant gap, record our timestamp, the reference timestamp, the observable difference, the proposed
fix and its expected benefit. Similarity, popularity, and numeric self-scores are not acceptance criteria.

## Fix and hand off

For an authorized build or edit, fix the three largest problems and re-review for up to three focused rounds.
For a review-only request, propose the fixes without applying them. A weak concept needs a different action or
angle; additional effects do not fix it. Re-run readcheck and verify after changes and preserve the existing
caption, native-language review and audio checks. Report unresolved gaps rather than declaring quality proven.

Use this compact record in `videos/<slug>/direction.md`:

```text
References: <ids or none suitable; why>
Inspected: <reference sample coverage; our frames/playback/audio; missing checks>
Transferred: <principle and article-specific application>
Not copied: <assets, story, composition, pace, tiny text or incompatible format>
Gap: <our timestamp; reference timestamp; observation; fix or proposal>
Recheck: <actual result, remaining issue, technical checks>
Audience evidence: <not measured, or real measurement source>
```
