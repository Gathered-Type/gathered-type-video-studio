---
id: encoded-true-peak
topic: rendering
status: observed
recorded: 2026-09-29
last_verified: unknown
versions: The AAC pipeline measured in September 2026; exact encoder version unknown
---

# Check true peak after AAC encoding

## Recommendation

Verify the encoded output's true peak as well as the unencoded mix. Use current mix and encode tools for the limiter target instead of adding independent gain rules.

## When it applies

Deliveries containing bright transients encoded to AAC.

## Evidence

[Pipeline gotchas](../../techniques/pipeline-gotchas.md) records a mix limited at −1.5 dBTP measuring −0.9 after encoding, and the corresponding mixlib limiter adjustment.

## Limits and revalidation

The measured overshoot is specific to the source and encoding settings. Retest when codecs, limiters, or tool versions change. Historical measurements do not override current implementation targets.
