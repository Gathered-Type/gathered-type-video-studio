---
id: clipped-reveal-start
topic: motion
status: observed
recorded: 2026-09-29
last_verified: unknown
versions: The readcheck version used for treasuring-gods-word; exact version unknown
---

# Make a clipped reveal's start visible to the audit

## Recommendation

When the visibility audit counts clipped text before its reveal begins, use an explicit opacity/visibility start state and switch at the reveal's start, then verify timing and density.

## When it applies

A clip-path reveal whose hidden content is incorrectly treated as visible by the current audit.

## Evidence

[Pipeline gotchas](../../techniques/pipeline-gotchas.md) records treasuring-gods-word's clipped promises being counted from the first frame, producing density and contrast failures.

## Limits and revalidation

This is a scoped workaround for an observed audit behavior. Reproduce it against the current readcheck before applying it. Future clipping detection may make the workaround unnecessary.
