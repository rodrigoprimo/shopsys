---
name: review-style-analyzer
description: Builds a reviewer style profile and prompt payload from normalized review artifacts with resumable non-interactive processing.
---

# Review Style Analyzer

Use this skill after data harvesting to derive a compact reviewer persona profile.

## Inputs
- `.agents/review-alter-ego-data/raw/normalized/*.json`
- `.agents/review-alter-ego-data/raw/normalized/comment-records.jsonl`

## Outputs
- `.agents/review-alter-ego-data/derived/style-feature-table.json`
- `.agents/review-alter-ego-data/derived/reviewer-style-profile.json`
- `.agents/review-alter-ego-data/derived/review-focus-areas.json`
- `.agents/review-alter-ego-data/derived/reviewer-prompt-payload.md`

## Runtime rules
- Non-interactive defaults.
- Resume-safe checkpoints.
- Deterministic output for same inputs.

## Scripts
- `scripts/run_analysis.sh`
- `scripts/build_reviewer_snapshot.sh`
- `scripts/export_portable_context.sh`

## References
- `references/style-profile-schema.md`
- `references/agents-constraints.md`
- `.agents/skills/review-alter-ego/docs/review-alter-ego.md` (operational usage and maintenance)

## Daily-Use Output
- Use `scripts/build_reviewer_snapshot.sh` after analysis to freeze a reusable snapshot in `.agents/review-alter-ego-data/snapshots/`.
- The reviewer skill should consume `snapshots/latest` by default for day-to-day PR reviews.
- Use `scripts/export_portable_context.sh` to publish a portable bundled context into `.agents/skills/review-alter-ego/references/` for teammates without local harvested data.
