#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANALYZER_SCRIPT_DIR="$(cd "$SCRIPT_DIR/../../review-style-analyzer/scripts" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common_retry.sh"

STORAGE_ROOT=".agents/review-alter-ego-data"
POLICY_FILE="$STORAGE_ROOT/runs/runtime-policy.json"
POLICY_TEMPLATE_FILE="$SCRIPT_DIR/../references/runtime-policy.template.json"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --storage-root)
            STORAGE_ROOT="$2"
            POLICY_FILE="$STORAGE_ROOT/runs/runtime-policy.json"
            shift 2
            ;;
        --policy-file)
            POLICY_FILE="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>  Storage root (default: .agents/review-alter-ego-data)
  --policy-file <path>   Runtime policy JSON file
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
require_cmd gh
require_cmd rg

RUNS_DIR="$STORAGE_ROOT/runs"
LOG_DIR="$RUNS_DIR/logs"
SUMMARY_FILE="$RUNS_DIR/summary.json"
MANIFEST_FILE="$RUNS_DIR/manifest.json"
CHECKPOINT_FILE="$RUNS_DIR/checkpoint.json"
DEAD_LETTER_FILE="$RUNS_DIR/dead-letter/failed-prs.json"
PROGRESS_LOG="$LOG_DIR/progress.log"
INCIDENTS_LOG="$LOG_DIR/incidents.log"

ensure_dir "$RUNS_DIR"
ensure_dir "$LOG_DIR"
ensure_dir "$RUNS_DIR/dead-letter"

if [[ ! -f "$POLICY_FILE" ]]; then
    if [[ ! -f "$POLICY_TEMPLATE_FILE" ]]; then
        echo "Missing runtime policy and template: $POLICY_FILE / $POLICY_TEMPLATE_FILE" >&2
        exit 1
    fi

    cp "$POLICY_TEMPLATE_FILE" "$POLICY_FILE"
    append_log "$PROGRESS_LOG" "INFO" "orchestrator=bootstrapped_runtime_policy file=$POLICY_FILE template=$POLICY_TEMPLATE_FILE"
fi

repo="$(jq -r '.repo' "$POLICY_FILE")"
reviewer="$(jq -r '.reviewer' "$POLICY_FILE")"
date_from="$(jq -r '.date_from' "$POLICY_FILE")"
date_to="$(jq -r '.date_to' "$POLICY_FILE")"
limit="$(jq -r '.limit' "$POLICY_FILE")"
page_size="$(jq -r '.page_size' "$POLICY_FILE")"
sample_strategy="$(jq -r '.sample_strategy // "reviewer_activity"' "$POLICY_FILE")"
fallback_strategy="$(jq -r '.fallback_strategy // "most_recent"' "$POLICY_FILE")"
max_attempts="$(jq -r '.max_attempts' "$POLICY_FILE")"
base_backoff="$(jq -r '.base_backoff_seconds' "$POLICY_FILE")"
max_backoff="$(jq -r '.max_backoff_seconds' "$POLICY_FILE")"
rate_safety="$(jq -r '.rate_limit_safety_seconds' "$POLICY_FILE")"

append_log "$PROGRESS_LOG" "INFO" "orchestrator=start repo=$repo reviewer=$reviewer"

phase_index_rc=0
phase_harvest_rc=0
phase_normalize_rc=0
phase_analysis_rc=0
fatal_setup_error=0

set +e
"$SCRIPT_DIR/harvest_pr_index.sh" \
    --storage-root "$STORAGE_ROOT" \
    --repo "$repo" \
    --reviewer "$reviewer" \
    --date-from "$date_from" \
    --date-to "$date_to" \
    --limit "$limit" \
    --page-size "$page_size" \
    --sample-strategy "$sample_strategy" \
    --fallback-strategy "$fallback_strategy" \
    --max-attempts "$max_attempts" \
    --base-backoff "$base_backoff" \
    --max-backoff "$max_backoff" \
    --rate-safety "$rate_safety"
phase_index_rc=$?

if (( phase_index_rc == 0 )); then
    "$SCRIPT_DIR/harvest_reviews.sh" \
        --storage-root "$STORAGE_ROOT" \
        --repo "$repo" \
        --reviewer "$reviewer" \
        --page-size "$page_size" \
        --max-attempts "$max_attempts" \
        --base-backoff "$base_backoff" \
        --max-backoff "$max_backoff" \
        --rate-safety "$rate_safety"
    phase_harvest_rc=$?

    "$SCRIPT_DIR/normalize_reviews.sh" \
        --storage-root "$STORAGE_ROOT" \
        --repo "$repo" \
        --reviewer "$reviewer"
    phase_normalize_rc=$?

    "$ANALYZER_SCRIPT_DIR/run_analysis.sh" \
        --storage-root "$STORAGE_ROOT" \
        --repo "$repo" \
        --reviewer "$reviewer" \
        --date-from "$date_from" \
        --date-to "$date_to"
    phase_analysis_rc=$?
else
    phase_harvest_rc=99
    phase_normalize_rc=99
    phase_analysis_rc=99
fi
set -e

if (( phase_index_rc != 0 )); then
    fatal_setup_error=1
    append_log "$INCIDENTS_LOG" "ERROR" "orchestrator fatal index phase failed rc=$phase_index_rc"
fi

selected_prs=0
done_prs=0
failed_prs=0
normalized_prs=0
comment_records=0

if [[ -f "$MANIFEST_FILE" ]]; then
    selected_prs="$(jq '.selected_prs | length' "$MANIFEST_FILE")"
    done_prs="$(jq '.harvest.done_prs // 0' "$MANIFEST_FILE")"
    failed_prs="$(jq '.harvest.failed_prs // 0' "$MANIFEST_FILE")"
fi
if [[ -f "$STORAGE_ROOT/raw/normalized/summary.json" ]]; then
    normalized_prs="$(jq '.normalized_prs // 0' "$STORAGE_ROOT/raw/normalized/summary.json")"
    comment_records="$(jq '.comment_records // 0' "$STORAGE_ROOT/raw/normalized/summary.json")"
fi

now_ts="$(utc_now)"
resume_command="$SCRIPT_DIR/run_training.sh --storage-root $STORAGE_ROOT"

jq -n \
    --arg now "$now_ts" \
    --arg repo "$repo" \
    --arg reviewer "$reviewer" \
    --argjson phase_index_rc "$phase_index_rc" \
    --argjson phase_harvest_rc "$phase_harvest_rc" \
    --argjson phase_normalize_rc "$phase_normalize_rc" \
    --argjson phase_analysis_rc "$phase_analysis_rc" \
    --argjson fatal_setup_error "$fatal_setup_error" \
    --argjson selected_prs "$selected_prs" \
    --argjson done_prs "$done_prs" \
    --argjson failed_prs "$failed_prs" \
    --argjson normalized_prs "$normalized_prs" \
    --argjson comment_records "$comment_records" \
    --arg resume_command "$resume_command" \
    --arg checkpoint_file "$CHECKPOINT_FILE" \
    --arg dead_letter_file "$DEAD_LETTER_FILE" '{
        generated_at: $now,
        repo: $repo,
        reviewer: $reviewer,
        phase_exit_codes: {
            index: $phase_index_rc,
            harvest: $phase_harvest_rc,
            normalize: $phase_normalize_rc,
            analysis: $phase_analysis_rc
        },
        fatal_setup_error: ($fatal_setup_error == 1),
        counts: {
            selected_prs: $selected_prs,
            harvested_done_prs: $done_prs,
            harvested_failed_prs: $failed_prs,
            normalized_prs: $normalized_prs,
            comment_records: $comment_records
        },
        artifacts: {
            checkpoint_file: $checkpoint_file,
            dead_letter_file: $dead_letter_file
        },
        resume_command: $resume_command
    }' >"$SUMMARY_FILE"

append_log "$PROGRESS_LOG" "INFO" "orchestrator=complete selected=$selected_prs done=$done_prs failed=$failed_prs normalized=$normalized_prs records=$comment_records fatal=$fatal_setup_error"

if (( fatal_setup_error == 1 )); then
    exit 1
fi

exit 0
