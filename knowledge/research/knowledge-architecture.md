# Knowledge architecture and evaluation

Researched and adopted on 2026-09-29. Audience: maintainers and assistants working on Gladframe videos.

## Decision

Use a versioned Markdown library separate from application code, with a small topic index and individual,
scoped lesson records. Keep operational contracts in `docs/production.md`, preferences in Settings, and project
evidence in the source video's folder. Capture new findings in a shared proposal inbox and curate them separately.

This is a project-specific starting point, not a claim that one memory architecture is universally best.
The corpus is small enough for explicit paths and topic lookup. Add semantic retrieval or external storage only
when measured retrieval failures, volume, or cross-project reuse justify their maintenance cost.

## Research findings

[Anthropic's context-engineering guidance](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
recommends compact, informative working context, references that let agents retrieve relevant information on
demand, and structured notes outside the context window. Our inference: keep the index small and load matching
lessons rather than injecting all research, cases, and techniques into every prompt.

[Claude Code's memory documentation](https://code.claude.com/docs/en/memory) separates persistent instructions
from accumulated learnings, recommends concise instructions, and explains that imported files still occupy
startup context. Our inference: the shared library should be provider-neutral and read selectively, rather than
depending on one provider's private automatic memory or importing every record into CLAUDE.md.

[Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988), revised 2026-09-29, reports that context files did not
generally improve success across the tested coding agents and increased inference cost by over 20% on average.
That result concerns software-engineering benchmarks, not this video workflow. It supports evaluating each
added instruction rather than assuming that more accumulated guidance improves output.

[Agentic Context Engineering](https://arxiv.org/abs/2510.04618) treats context as evolving playbooks and reports
benefits from generation, reflection, and curation with structured incremental updates on its agent and finance
benchmarks. We borrow the separation of capture from curation and the preservation of evidence. We have not
adopted its full framework or reproduced its benchmark gains in Gladframe.

[Anthropic's evaluation guidance](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) recommends
explicit tasks and success criteria, repeated trials for variable outputs, checking actual outcomes, and selecting
code, model, and human graders appropriate to each task. Our inference: technical checks can grade rendering
failures, while creative and language judgments need human review; internal scores cannot establish audience behavior.

## Problems in the earlier implementation

- A 938-line README mixed operating contracts, user feedback, provider observations, historical comparisons, and gotchas.
- CLAUDE.md and the video skill instructed assistants to append every new learning to README.
- Technique notes and case studies had overlapping findings and no consistent status or verification metadata.
- Historical research mentioned a 40 px text floor without explicitly distinguishing it from current Settings.
- Claude could edit shared notes while OpenRouter could write only inside one video; learning capture differed by provider.
- Music and check-panel prompts embedded particular lessons directly in application code.

## Adopted boundaries

Both providers submit the same proposal fields to the same validation and duplicate detection. Capture creates
a `proposed` record attributed to its video and provider; it does not rewrite instructions or promote a lesson.
Maintainers curate Markdown records with evidence, scope, versions, status, and a verification date when applicable.
Older findings retain unknown verification dates unless the source establishes one. A subjective preference
does not become an experimentally validated rule.

Original notes remain in the research and technique archives. Compatibility links preserve the former document
locations. Core production requirements and machine-enforced checks remain in the production guide and tools.

## Initial evaluation cases

Compare baseline guidance against relevant curated lessons, holding article, model, and Settings constant:

- A long complex-script line in a newly chosen font: glyph-fit and reading checks, and human review at phone scale.
- A timeline with a seeking failure: determinism after a fix, regressions, and repeated attempts at known-bad workarounds.
- A generated take whose tempo or downbeat differs from the request: grid alignment against the actual audio and rechecked scene reading holds.
- A sound whose prior provider heuristic fails: level-matched audition, clipping, and mono compatibility.
- A subjective request to change a transition: fidelity to the request without introducing a global style ban.

Record consulted lesson ids, first-pass check results, revisions, repeated mistakes, context usage, and cost.
Use repeated trials where output varies. This migration validates storage, capture, paths, and references;
it does not establish an improvement in video quality. Paid generation and publishing experiments are separate,
authorized work. Article visits, retention, and completion require actual platform measurements under comparable conditions.
