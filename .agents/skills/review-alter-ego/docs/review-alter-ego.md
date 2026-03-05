# Review Alter Ego

## Purpose

`review-alter-ego` generates PR review bundles in the learned reviewer style of `vitek-rostislav`.
It prioritizes findings, suggested fixes, rationale, and learned focus areas (naming, tests, extensibility, DRY, etc.).

## Quick Start (Any Developer)

### Option A: Ask Codex naturally

- `Do a code review using review-alter-ego skill for https://github.com/shopsys/shopsys/pull/<PR_NUMBER>.`

### Option B: Run script directly

```bash
.agents/skills/review-alter-ego/scripts/review_pr.sh --pr <PR_NUMBER> --repo shopsys/shopsys
```

The command prints a `summary.json` path under:

- `.agents/review-alter-ego-data/review-runs/pr-<PR_NUMBER>-<TIMESTAMP>/`

Open these files from that run directory:

- `review-input.md`
- `reviewer-context.md`
- `pr.diff`

Then generate final review comments from those inputs.

## Portable Team Usage

The skill can run without local harvested/trained data because it includes a tracked fallback context:

- `.agents/skills/review-alter-ego/references/reviewer-context.bundle.md`

If snapshot data is missing, `load_context.sh` automatically falls back to this bundled context.

## Maintainer Workflow

### 1. Refresh analysis outputs (from existing harvested data)

```bash
.agents/skills/review-style-analyzer/scripts/run_analysis.sh \
  --storage-root .agents/review-alter-ego-data \
  --repo shopsys/shopsys \
  --reviewer vitek-rostislav \
  --date-from 2024-01-01 \
  --date-to 2026-03-04
```

### 2. Create new snapshot

```bash
.agents/skills/review-style-analyzer/scripts/build_reviewer_snapshot.sh \
  --storage-root .agents/review-alter-ego-data
```

### 3. Export portable bundled context for teammates

```bash
.agents/skills/review-style-analyzer/scripts/export_portable_context.sh \
  --storage-root .agents/review-alter-ego-data
```

### 4. Optional full retraining (harvest + normalize + analyze)

```bash
.agents/skills/review-data-harvester/scripts/run_training.sh \
  --storage-root .agents/review-alter-ego-data
```

## Cleanup and Noise Control

Use the cleanup script to remove legacy/stale artifacts and keep only recent snapshots/review runs:

```bash
.agents/skills/review-data-harvester/scripts/cleanup_data.sh \
  --storage-root .agents/review-alter-ego-data \
  --keep-snapshots 3 \
  --keep-review-runs 5
```

Dry run:

```bash
.agents/skills/review-data-harvester/scripts/cleanup_data.sh \
  --storage-root .agents/review-alter-ego-data \
  --dry-run
```

## Key Paths

- Skill entrypoint: `.agents/skills/review-alter-ego/SKILL.md`
- Harvester skill: `.agents/skills/review-data-harvester/SKILL.md`
- Analyzer skill: `.agents/skills/review-style-analyzer/SKILL.md`
- Gitignored data root: `.agents/review-alter-ego-data/`
- Tracked portable context: `.agents/skills/review-alter-ego/references/reviewer-context.bundle.md`
