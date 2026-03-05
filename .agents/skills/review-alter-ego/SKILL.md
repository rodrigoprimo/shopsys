---
name: review-alter-ego
description: Reviews a pull request using the learned vitek-rostislav reviewer profile and AGENTS.md constraints.
---

# Review Alter Ego

Use this skill to review any PR in the learned reviewer style.

## Inputs
- Frozen snapshot from `.agents/review-alter-ego-data/snapshots/` (default: `latest`)
- Portable bundled context fallback from `.agents/skills/review-alter-ego/references/reviewer-context.bundle.md`
- PR diff and metadata fetched from GitHub

## Output expectations
- Findings first
- Suggested fix when possible
- Rationale for most findings
- Optional broader-context recommendations

## Scripts
- `scripts/review_pr.sh`: prepares a complete review bundle for a PR.
- `scripts/load_context.sh`: loads reviewer playbook + examples + output contract from snapshot.
  - If snapshot data is missing, it falls back to the bundled context file.

## Recommended Workflow
1. Ensure snapshot exists (`review-style-analyzer/scripts/build_reviewer_snapshot.sh`).
2. Optional for teammate distribution: refresh bundled context (`review-style-analyzer/scripts/export_portable_context.sh`).
3. Prepare review bundle:
   - `./.agents/skills/review-alter-ego/scripts/review_pr.sh --pr <PR_NUMBER>`
4. Use generated `review-input.md` + `reviewer-context.md` to produce final review comments.

## Operational Docs
- `.agents/skills/review-alter-ego/docs/review-alter-ego.md` (quick start, maintenance flow, cleanup)
