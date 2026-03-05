# Review Alter Ego Skills Plan

## Objective

Provide a practical, reusable review skill that mirrors `vitek-rostislav` style for PR reviews in `shopsys/shopsys`, while remaining simple for day-to-day use and easy to share with teammates.

## Implemented Scope

### 1. Data pipeline (implemented)

- Harvester skill: `.agents/skills/review-data-harvester/`
- Main runner: `.agents/skills/review-data-harvester/scripts/run_training.sh`
- Components:
  - `harvest_pr_index.sh`
  - `harvest_reviews.sh`
  - `normalize_reviews.sh`
  - `common_retry.sh`

### 2. Style analyzer (implemented)

- Analyzer skill: `.agents/skills/review-style-analyzer/`
- Main scripts:
  - `run_analysis.sh`
  - `build_reviewer_snapshot.sh`
  - `export_portable_context.sh`
- Outputs:
  - `derived/reviewer-style-profile.json`
  - `derived/style-feature-table.json`
  - `derived/review-focus-areas.json`
  - snapshots under `snapshots/<tag>/`

### 3. Review skill (implemented)

- Review skill: `.agents/skills/review-alter-ego/`
- Main scripts:
  - `review_pr.sh`
  - `load_context.sh`
- Output contract template:
  - `references/review-output-template.md`

### 4. Team-share portability (implemented)

- Tracked portable context bundle:
  - `.agents/skills/review-alter-ego/references/reviewer-context.bundle.md`
- Automatic fallback:
  - If local snapshots are missing, `load_context.sh` uses bundled context.

### 5. Focus-area enforcement from learned data (implemented)

- Learned topics are extracted from historical comments.
- Current top focus areas:
  - Naming and Readability (high)
  - Test Coverage (high)
  - Extensibility and Design (medium)
  - DRY and Reuse (medium)
- These areas are injected into each generated `review-input.md` as mandatory checks.

### 6. Noise cleanup (implemented)

- Cleanup script:
  - `.agents/skills/review-data-harvester/scripts/cleanup_data.sh`
- Removes legacy artifacts, stale PR payloads, and old snapshots/review-runs based on retention settings.

## Current Data Snapshot

- Source range: `2024-01-01` to `2026-03-04`
- From learned profile:
  - PRs analyzed: `349`
  - Comments analyzed: `1984`
  - Reviews analyzed: `845`
- Latest snapshot pointer currently targets:
  - `.agents/review-alter-ego-data/snapshots/latest`

## Usage Model

### Daily use (simple)

- Ask Codex:
  - `Do a code review using review-alter-ego skill for https://github.com/shopsys/shopsys/pull/<PR_NUMBER>.`
- Or run script directly:
  - `.agents/skills/review-alter-ego/scripts/review_pr.sh --pr <PR_NUMBER> --repo shopsys/shopsys`

### Maintenance use (periodic)

1. Run analyzer
2. Build snapshot
3. Export portable bundle
4. Run cleanup script

Operational doc:

- `.agents/skills/review-alter-ego/docs/review-alter-ego.md`

## Out of Scope by Decision

- Dedicated evaluation scripts and benchmark artifacts are intentionally not part of this plan.
- Validation is performed through real usage on incoming PRs.

## Optional Future Improvements

- Add stricter topic extraction heuristics (regex + keyword dictionaries per language/domain).
- Add a one-command maintenance wrapper for refresh + bundle export + cleanup.
- Add optional severity calibration hints from historical review outcomes.
