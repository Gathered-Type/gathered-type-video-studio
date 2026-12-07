# Capture and curate lessons

Keep observations close to their evidence. Capture a proposal when feedback, a check, or an experiment reveals
something reusable. Do not append lessons to README, rewrite core instructions, or promote an observation just
because the assistant thinks its own output looks good.

## Capture an observation

Search the relevant topic in [the index](README.md) first. Record the recommendation, when it applies, tool/model
versions, and evidence: a source file, command and result, dated experiment, or explicit user feedback. Distinguish
what was measured from what was inferred. Do not include secrets, raw credentials, or unrelated chat history.

Both editor providers use the same validation, attribution, and duplicate detection:

- Claude Code writes a JSON proposal inside the current video's folder using [the proposal format](templates/proposal.json),
  then runs `node tools/knowledge.mjs capture videos/<slug>/lesson.json`.
- OpenRouter calls `record_lesson` with those same proposal fields. The server supplies the source video and provider.
- Both operations create an immutable, deduplicated JSON record in `knowledge/inbox/` with status `proposed`.
  They never change curated lessons or the production guide. Tell the user which proposal was captured.

Capture only something worth reusing. Routine successful edits do not require a lesson. A preference proposal
must quote or point to explicit user feedback; a model's taste is an observation, not a user preference.

## Curate the inbox

A maintainer reviews proposals as repository edits; there is no automatic promotion endpoint. Search by topic
and recommendation before adding a record. Merge duplicate evidence into the existing lesson instead of creating
competing rules. Keep one lesson per file in `knowledge/lessons/<topic>/<id>.md`, using [the template](templates/lesson.md).

- Use `observed` for a limited case or a finding not independently reproduced.
- Use `validated` only after recording the verification date, conditions, and actual result.
- Use `preference` for an explicit user or editorial decision, with its source and scope.
- Use `superseded` when guidance is replaced; set `superseded_by` to the replacement lesson's id.

Retain counterexamples and the original model/version. Recheck provider capabilities and generation advice when
versions change. Existing imported notes have unknown verification dates unless the original evidence establishes
one. Current Settings owns audience, music feel, reading limits, fonts, and other configurable defaults.

Add the lesson link and status to `knowledge/README.md`. Keep the index concise. When a proposal is resolved,
record its disposition and curated lesson path in the JSON record as a maintainer edit; retain its original
proposal and attribution. Do not delete contradictory history to make a recommendation seem stronger.

## Verify the library and its usefulness

Run `node tools/knowledge.mjs check` and `node --test tools/knowledge.test.mjs` after editing the structure or capture
operation. Check relative links when moving documents. Promote reproducible technical failures into an appropriate
check or regression test when that is practical; a paragraph alone does not enforce correctness.

For changes to agent guidance, compare representative tasks with and without the proposed guidance using the same
model, settings, and inputs, with repeated trials where outputs vary. Record lesson ids consulted, first-pass check
results, repeated mistakes, revisions, tokens/cost, and human review. Evaluate creative quality and article-reading
outcomes separately from technical checks. Internal review scores are not retention or click data. The [research
record](research/knowledge-architecture.md) describes the initial evaluation cases.
