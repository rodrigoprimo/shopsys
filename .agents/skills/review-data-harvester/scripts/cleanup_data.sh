#!/usr/bin/env bash
set -euo pipefail

require_cmd() {
    local cmd="$1"
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Missing required command: $cmd" >&2
        exit 1
    fi
}

run_or_echo() {
    if [[ "$DRY_RUN" == "1" ]]; then
        echo "DRY-RUN: $*"
    else
        "$@"
    fi
}

remove_file_if_exists() {
    local file="$1"
    if [[ -f "$file" ]]; then
        run_or_echo rm -f "$file"
        removed_files=$((removed_files + 1))
    fi
}

remove_dir_if_exists() {
    local dir="$1"
    if [[ -d "$dir" ]]; then
        run_or_echo rm -rf "$dir"
        removed_dirs=$((removed_dirs + 1))
    fi
}

STORAGE_ROOT=".agents/review-alter-ego-data"
KEEP_SNAPSHOTS="3"
KEEP_REVIEW_RUNS="5"
DRY_RUN="0"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --storage-root)
            STORAGE_ROOT="$2"
            shift 2
            ;;
        --keep-snapshots)
            KEEP_SNAPSHOTS="$2"
            shift 2
            ;;
        --keep-review-runs)
            KEEP_REVIEW_RUNS="$2"
            shift 2
            ;;
        --dry-run)
            DRY_RUN="1"
            shift 1
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>     Storage root (default: .agents/review-alter-ego-data)
  --keep-snapshots <int>    Keep newest N snapshot directories (default: 3)
  --keep-review-runs <int>  Keep newest N review run directories (default: 5)
  --dry-run                 Print planned removals only
USAGE
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            exit 1
            ;;
    esac
done

require_cmd jq
require_cmd rg

removed_files=0
removed_dirs=0

RAW_DIR="$STORAGE_ROOT/raw"
RUNS_DIR="$STORAGE_ROOT/runs"
DERIVED_DIR="$STORAGE_ROOT/derived"
SNAPSHOTS_DIR="$STORAGE_ROOT/snapshots"
REVIEW_RUNS_DIR="$STORAGE_ROOT/review-runs"

# Remove legacy compatibility artifacts from previous naming.
remove_file_if_exists "$RAW_DIR/pr_index.pass1.json"
remove_file_if_exists "$RAW_DIR/normalized/comment-records.pass1.jsonl"
remove_file_if_exists "$RAW_DIR/normalized/summary.pass1.json"
remove_file_if_exists "$RUNS_DIR/pass1-manifest.json"
remove_file_if_exists "$RUNS_DIR/pass1-checkpoint.json"
remove_file_if_exists "$RUNS_DIR/pass1-summary.json"
remove_file_if_exists "$RUNS_DIR/analysis-pass1-checkpoint.json"
remove_file_if_exists "$RUNS_DIR/dead-letter/pass1-failed-prs.json"
remove_file_if_exists "$RUNS_DIR/logs/pass1-progress.log"
remove_file_if_exists "$RUNS_DIR/logs/pass1-incidents.log"
remove_file_if_exists "$DERIVED_DIR/reviewer-style-profile.pass1.json"
remove_file_if_exists "$DERIVED_DIR/style-feature-table.pass1.json"
remove_file_if_exists "$DERIVED_DIR/reviewer-prompt-payload.pass1.md"

# Build set of selected PR numbers for pruning stale per-PR artifacts.
selected_prs_file="$(mktemp)"
if [[ -f "$RAW_DIR/pr_index.json" ]]; then
    jq -r '.[].number | tostring' "$RAW_DIR/pr_index.json" | sort -u >"$selected_prs_file"
else
    : >"$selected_prs_file"
fi

# Remove stale raw PR payload directories not present in current index.
if [[ -d "$RAW_DIR/pr" ]]; then
    while IFS= read -r pr_dir; do
        pr_number="$(basename "$pr_dir")"
        if [[ -s "$selected_prs_file" ]] && ! rg -qx "$pr_number" "$selected_prs_file"; then
            remove_dir_if_exists "$pr_dir"
        fi
    done < <(find "$RAW_DIR/pr" -mindepth 1 -maxdepth 1 -type d | sort)
fi

# Remove stale normalized per-PR files not present in current index.
if [[ -d "$RAW_DIR/normalized" ]]; then
    while IFS= read -r normalized_file; do
        pr_number="$(basename "$normalized_file" | sed -E 's/^pr-([0-9]+)\.json$/\1/')"
        if [[ -s "$selected_prs_file" ]] && ! rg -qx "$pr_number" "$selected_prs_file"; then
            remove_file_if_exists "$normalized_file"
        fi
    done < <(find "$RAW_DIR/normalized" -mindepth 1 -maxdepth 1 -type f -name 'pr-*.json' | sort)
fi

keep_snapshots_file="$(mktemp)"
if [[ -d "$SNAPSHOTS_DIR" ]]; then
    latest_snapshot=""
    if [[ -f "$SNAPSHOTS_DIR/latest" ]]; then
        latest_snapshot="$(cat "$SNAPSHOTS_DIR/latest")"
    fi

    find "$SNAPSHOTS_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | tail -n "$KEEP_SNAPSHOTS" >"$keep_snapshots_file"
    if [[ -n "$latest_snapshot" ]]; then
        printf '%s\n' "$latest_snapshot" >>"$keep_snapshots_file"
        sort -u -o "$keep_snapshots_file" "$keep_snapshots_file"
    fi

    while IFS= read -r snapshot_dir; do
        snapshot_tag="$(basename "$snapshot_dir")"
        if [[ -s "$keep_snapshots_file" ]] && ! rg -qx "$snapshot_tag" "$keep_snapshots_file"; then
            remove_dir_if_exists "$snapshot_dir"
        fi
    done < <(find "$SNAPSHOTS_DIR" -mindepth 1 -maxdepth 1 -type d | sort)
fi

keep_review_runs_file="$(mktemp)"
if [[ -d "$REVIEW_RUNS_DIR" ]]; then
    find "$REVIEW_RUNS_DIR" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | tail -n "$KEEP_REVIEW_RUNS" >"$keep_review_runs_file"

    while IFS= read -r review_run_dir; do
        review_run_name="$(basename "$review_run_dir")"
        if [[ -s "$keep_review_runs_file" ]] && ! rg -qx "$review_run_name" "$keep_review_runs_file"; then
            remove_dir_if_exists "$review_run_dir"
        fi
    done < <(find "$REVIEW_RUNS_DIR" -mindepth 1 -maxdepth 1 -type d | sort)
fi

rm -f "$selected_prs_file" "$keep_snapshots_file" "$keep_review_runs_file"

echo "Cleanup complete. removed_files=$removed_files removed_dirs=$removed_dirs dry_run=$DRY_RUN"
