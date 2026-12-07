---
id: explicit-tween-state
topic: motion
status: observed
recorded: 2026-09-29
last_verified: unknown
versions: GSAP timelines and headless Chrome; exact patch version not recorded
---

# Make tween state explicit for deterministic seeking

## Recommendation

Put every animated property in both ends of a fromTo tween. Set one-off visibility, origin, or perspective changes explicitly with tl.set(). Keep successive tweens on the same property from overlapping.

## When it applies

Timelines that must render identically when seeking forward, backward, and forward again.

## Evidence

[Pipeline gotchas](../../techniques/pipeline-gotchas.md) names why-making-decisions-is-so-hard and walk-by-the-spirit failures, including properties only specified in from-vars, overlapping tweens, and visibility restored during backward seeking.

## Limits and revalidation

These are recorded failures, not a fresh verification against every current animation. Run `node tools/verify.mjs videos/<slug>` on the actual composition; do not generalize a workaround to unrelated properties or renderers.
