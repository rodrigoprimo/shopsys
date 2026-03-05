---
name: review-data-harvester
description: Harvests and normalizes GitHub pull request review data for vitek-rostislav from shopsys/shopsys with resumable, non-interactive execution.
---

# Review Data Harvester

Use this skill when you need to collect review-history training data for the review alter ego.

## Scope
- Repository: `shopsys/shopsys`
- Reviewer: `vitek-rostislav`
- Default window and limits are read from `.agents/review-alter-ego-data/runs/runtime-policy.json`
- Current strategy should prefer `reviewer_activity` selection
- Exclude PRs authored by reviewer

## Runtime rules
- Run non-interactively by default.
- Use checkpoints and retries.
- Continue on per-PR failures and write dead-letter artifacts.
- Always write progress and summary logs.

## Scripts
- `scripts/run_training.sh`: unattended orchestration.
- `scripts/harvest_pr_index.sh`: build PR index.
- `scripts/harvest_reviews.sh`: fetch PR detail/comments/reviews/files.
- `scripts/normalize_reviews.sh`: emit normalized training artifacts.
- `scripts/common_retry.sh`: shared retry and rate-limit handling.
- `scripts/cleanup_data.sh`: remove stale/legacy data artifacts and keep recent runs.

## References
- `references/artifact-schema.md`
- `references/runtime-policy.template.json`
- `.agents/skills/review-alter-ego/docs/review-alter-ego.md` (operational usage and maintenance)
