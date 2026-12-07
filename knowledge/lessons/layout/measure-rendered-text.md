---
id: measure-rendered-text
topic: layout
status: observed
recorded: 2026-09-29
last_verified: unknown
versions: Browser font shaping and current readcheck
---

# Measure real text after fonts load

## Recommendation

Measure glyph ink and wrapping in the actual loaded font. Use natural wrapping or authored word-boundary breaks. Shorten copy that does not fit rather than concealing it with overflow, scaling, or smaller type.

## When it applies

Any language in an editable video, especially complex scripts and centered blocks after a font or text edit.

## Evidence

[Production format rules](../../../docs/production.md#format) record the clipping and centering checks. The repository's `lib/text-layout.js` and `tools/readcheck.mjs` implement the current audit; earlier defects were missed when layouts relied on character counts or a centered container.

## Limits and revalidation

This migration records existing findings; it is not a fresh glyph-fit verification. Run readcheck on the actual video after fonts load. A fit in one font or language does not establish a fit in another.
