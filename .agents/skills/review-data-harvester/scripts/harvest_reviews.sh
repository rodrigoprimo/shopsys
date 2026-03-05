#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common_retry.sh"

STORAGE_ROOT=".agents/review-alter-ego-data"
REPO="shopsys/shopsys"
REVIEWER="vitek-rostislav"
PAGE_SIZE="100"
MAX_ATTEMPTS="7"
BASE_BACKOFF="2"
MAX_BACKOFF="120"
RATE_SAFETY="10"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --storage-root)
            STORAGE_ROOT="$2"
            shift 2
            ;;
        --repo)
            REPO="$2"
            shift 2
            ;;
        --reviewer)
            REVIEWER="$2"
            shift 2
            ;;
        --page-size)
            PAGE_SIZE="$2"
            shift 2
            ;;
        --max-attempts)
            MAX_ATTEMPTS="$2"
            shift 2
            ;;
        --base-backoff)
            BASE_BACKOFF="$2"
            shift 2
            ;;
        --max-backoff)
            MAX_BACKOFF="$2"
            shift 2
            ;;
        --rate-safety)
            RATE_SAFETY="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>  Storage root (default: .agents/review-alter-ego-data)
  --repo <owner/repo>    GitHub repo (default: shopsys/shopsys)
  --reviewer <login>     Reviewer login (default: vitek-rostislav)
  --page-size <int>      API page size for pagination
  --max-attempts <int>
  --base-backoff <int>
  --max-backoff <int>
  --rate-safety <int>
USAGE
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            exit 1
            ;;
    esac
done

require_cmd gh
require_cmd jq
require_cmd rg

RAW_DIR="$STORAGE_ROOT/raw"
RUNS_DIR="$STORAGE_ROOT/runs"
LOG_DIR="$RUNS_DIR/logs"
DEAD_LETTER_DIR="$RUNS_DIR/dead-letter"
PR_ROOT_DIR="$RAW_DIR/pr"

PR_INDEX_FILE="$RAW_DIR/pr_index.json"
MANIFEST_FILE="$RUNS_DIR/manifest.json"
CHECKPOINT_FILE="$RUNS_DIR/checkpoint.json"
DEAD_LETTER_FILE="$DEAD_LETTER_DIR/failed-prs.json"
INCIDENTS_LOG="$LOG_DIR/incidents.log"
PROGRESS_LOG="$LOG_DIR/progress.log"

ensure_dir "$PR_ROOT_DIR"
ensure_dir "$RUNS_DIR"
ensure_dir "$LOG_DIR"
ensure_dir "$DEAD_LETTER_DIR"

if [[ ! -f "$PR_INDEX_FILE" ]]; then
    echo "Missing PR index file: $PR_INDEX_FILE" >&2
    exit 1
fi
if [[ ! -f "$MANIFEST_FILE" ]]; then
    echo '{"run_name":"training","selected_prs":[],"status":"initialized"}' >"$MANIFEST_FILE"
fi
if [[ ! -f "$CHECKPOINT_FILE" ]]; then
    echo '{"phase":"init","last_updated_at":null,"last_index_page":0,"pr_status":{}}' >"$CHECKPOINT_FILE"
fi
if [[ ! -f "$DEAD_LETTER_FILE" ]]; then
    echo '[]' >"$DEAD_LETTER_FILE"
fi

set_pr_status() {
    local pr_number="$1"
    local status="$2"
    local reason="$3"
    local now_ts="$4"

    local tmp_file
    tmp_file="$(mktemp)"

    jq \
        --arg pr "$pr_number" \
        --arg status "$status" \
        --arg reason "$reason" \
        --arg now "$now_ts" \
        '.phase = "harvest_reviews"
        | .last_updated_at = $now
        | .pr_status[$pr] = {
            status: $status,
            reason: $reason,
            updated_at: $now
        }' "$CHECKPOINT_FILE" >"$tmp_file"

    mv "$tmp_file" "$CHECKPOINT_FILE"
}

append_dead_letter() {
    local pr_number="$1"
    local reason="$2"
    local now_ts="$3"

    local tmp_file
    tmp_file="$(mktemp)"

    jq \
        --argjson pr "$pr_number" \
        --arg reason "$reason" \
        --arg now "$now_ts" \
        '. + [{pr_number: $pr, reason: $reason, failed_at: $now}] | unique_by(.pr_number)' "$DEAD_LETTER_FILE" >"$tmp_file"

    mv "$tmp_file" "$DEAD_LETTER_FILE"
}

fetch_pr_payloads() {
    local pr_number="$1"
    local pr_dir="$2"

    if ! gh_api_with_retry "$pr_dir/pr.json" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "repos/${REPO}/pulls/${pr_number}"; then
        return 1
    fi

    if ! fetch_paginated_array_with_retry "repos/${REPO}/pulls/${pr_number}/comments" "$pr_dir/comments.json" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"; then
        return 1
    fi

    if ! fetch_paginated_array_with_retry "repos/${REPO}/pulls/${pr_number}/reviews" "$pr_dir/reviews.json" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"; then
        return 1
    fi

    if ! fetch_paginated_array_with_retry "repos/${REPO}/pulls/${pr_number}/files" "$pr_dir/files.json" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"; then
        return 1
    fi

    return 0
}

append_log "$PROGRESS_LOG" "INFO" "phase=harvest start repo=$REPO reviewer=$REVIEWER"

mapfile -t PR_NUMBERS < <(jq -r '.[].number' "$PR_INDEX_FILE")
total_count="${#PR_NUMBERS[@]}"

if (( total_count == 0 )); then
    append_log "$PROGRESS_LOG" "WARN" "phase=harvest no-prs-in-index"
    echo "No PRs to harvest."
    exit 0
fi

done_count=0
failed_count=0

for pr_number in "${PR_NUMBERS[@]}"; do
    current_status="$(jq -r --arg pr "$pr_number" '.pr_status[$pr].status // "pending"' "$CHECKPOINT_FILE")"

    if [[ "$current_status" == "done" ]]; then
        done_count=$((done_count + 1))
        append_log "$PROGRESS_LOG" "INFO" "phase=harvest skip pr=$pr_number status=done"
        continue
    fi

    now_ts="$(utc_now)"
    set_pr_status "$pr_number" "pending" "fetching" "$now_ts"

    pr_dir="$PR_ROOT_DIR/$pr_number"
    ensure_dir "$pr_dir"

    if fetch_pr_payloads "$pr_number" "$pr_dir"; then
        now_ts="$(utc_now)"
        set_pr_status "$pr_number" "done" "" "$now_ts"
        done_count=$((done_count + 1))
        append_log "$PROGRESS_LOG" "INFO" "phase=harvest pr=$pr_number status=done done=$done_count failed=$failed_count total=$total_count"
    else
        now_ts="$(utc_now)"
        reason="failed-to-fetch-payloads"
        set_pr_status "$pr_number" "failed" "$reason" "$now_ts"
        append_dead_letter "$pr_number" "$reason" "$now_ts"
        failed_count=$((failed_count + 1))
        append_log "$INCIDENTS_LOG" "ERROR" "phase=harvest pr=$pr_number reason=$reason"
        append_log "$PROGRESS_LOG" "WARN" "phase=harvest pr=$pr_number status=failed done=$done_count failed=$failed_count total=$total_count"
    fi
done

now_ts="$(utc_now)"
manifest_tmp="$(mktemp)"
final_status="harvest_complete"
if (( failed_count > 0 )); then
    final_status="harvest_partial"
fi

jq \
    --arg status "$final_status" \
    --arg now "$now_ts" \
    --argjson total "$total_count" \
    --argjson done "$done_count" \
    --argjson failed "$failed_count" \
    '.status = $status
    | .updated_at = $now
    | .harvest = {
        total_prs: $total,
        done_prs: $done,
        failed_prs: $failed
    }' "$MANIFEST_FILE" >"$manifest_tmp"

mv "$manifest_tmp" "$MANIFEST_FILE"

append_log "$PROGRESS_LOG" "INFO" "phase=harvest complete done=$done_count failed=$failed_count total=$total_count"

echo "Harvest complete. done=$done_count failed=$failed_count total=$total_count"
