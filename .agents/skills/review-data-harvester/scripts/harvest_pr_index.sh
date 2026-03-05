#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common_retry.sh"

STORAGE_ROOT=".agents/review-alter-ego-data"
REPO="shopsys/shopsys"
REVIEWER="vitek-rostislav"
DATE_FROM="2025-01-01"
DATE_TO="2026-02-23"
LIMIT="30"
PAGE_SIZE="100"
MAX_ATTEMPTS="7"
BASE_BACKOFF="2"
MAX_BACKOFF="120"
RATE_SAFETY="10"
SAMPLE_STRATEGY="reviewer_activity"
FALLBACK_STRATEGY="most_recent"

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
        --date-from)
            DATE_FROM="$2"
            shift 2
            ;;
        --date-to)
            DATE_TO="$2"
            shift 2
            ;;
        --limit)
            LIMIT="$2"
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
        --sample-strategy)
            SAMPLE_STRATEGY="$2"
            shift 2
            ;;
        --fallback-strategy)
            FALLBACK_STRATEGY="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>      Storage root (default: .agents/review-alter-ego-data)
  --repo <owner/repo>        GitHub repo (default: shopsys/shopsys)
  --reviewer <login>         Reviewer login (default: vitek-rostislav)
  --date-from <YYYY-MM-DD>
  --date-to <YYYY-MM-DD>
  --limit <int>              Sample size cap (default: 30)
  --page-size <int>          API page size (default: 100)
  --max-attempts <int>
  --base-backoff <int>
  --max-backoff <int>
  --rate-safety <int>
  --sample-strategy <name>   reviewer_activity|most_recent (default: reviewer_activity)
  --fallback-strategy <name> none|most_recent (default: most_recent)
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

case "$SAMPLE_STRATEGY" in
    reviewer_activity|most_recent)
        ;;
    *)
        echo "Unsupported sample strategy: $SAMPLE_STRATEGY" >&2
        exit 1
        ;;
esac

case "$FALLBACK_STRATEGY" in
    none|most_recent)
        ;;
    *)
        echo "Unsupported fallback strategy: $FALLBACK_STRATEGY" >&2
        exit 1
        ;;
esac

RAW_DIR="$STORAGE_ROOT/raw"
RUNS_DIR="$STORAGE_ROOT/runs"
LOG_DIR="$RUNS_DIR/logs"

PR_INDEX_FILE="$RAW_DIR/pr_index.json"
MANIFEST_FILE="$RUNS_DIR/manifest.json"
CHECKPOINT_FILE="$RUNS_DIR/checkpoint.json"
INCIDENTS_LOG="$LOG_DIR/incidents.log"
PROGRESS_LOG="$LOG_DIR/progress.log"

ensure_dir "$RAW_DIR"
ensure_dir "$RUNS_DIR"
ensure_dir "$LOG_DIR"

if [[ ! -f "$MANIFEST_FILE" ]]; then
    echo '{"run_name":"training","selected_prs":[],"status":"initialized"}' >"$MANIFEST_FILE"
fi
if [[ ! -f "$CHECKPOINT_FILE" ]]; then
    echo '{"phase":"init","last_updated_at":null,"last_index_page":0,"pr_status":{}}' >"$CHECKPOINT_FILE"
fi

start_ts="${DATE_FROM}T00:00:00Z"
end_ts="${DATE_TO}T23:59:59Z"
INDEX_LAST_PAGE=0

append_log "$PROGRESS_LOG" "INFO" "phase=index start repo=$REPO reviewer=$REVIEWER range=$DATE_FROM..$DATE_TO limit=$LIMIT strategy=$SAMPLE_STRATEGY"

select_from_most_recent() {
    local output_file="$1"
    local selected_tmp
    local page=1
    local reached_start=0

    selected_tmp="$(mktemp)"
    echo '[]' >"$selected_tmp"

    while true; do
        local current_count
        local page_file
        local endpoint
        local page_len
        local filtered_file
        local merged_file
        local oldest_created

        current_count="$(jq 'length' "$selected_tmp")"
        if (( current_count >= LIMIT )); then
            break
        fi

        page_file="$(mktemp)"
        endpoint="repos/${REPO}/pulls?state=all&sort=created&direction=desc&per_page=${PAGE_SIZE}&page=${page}"

        if ! gh_api_with_retry "$page_file" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$endpoint"; then
            append_log "$INCIDENTS_LOG" "ERROR" "phase=index strategy=most_recent failed page=$page endpoint=$endpoint"
            rm -f "$page_file" "$selected_tmp"
            return 1
        fi

        INDEX_LAST_PAGE="$page"

        page_len="$(jq 'length' "$page_file")"
        if [[ "$page_len" == "0" ]]; then
            rm -f "$page_file"
            break
        fi

        filtered_file="$(mktemp)"
        jq \
            --arg reviewer "$REVIEWER" \
            --arg start "$start_ts" \
            --arg end "$end_ts" \
            '[.[]
                | select(.user.login != $reviewer)
                | select(.created_at >= $start and .created_at <= $end)
                | {
                    number,
                    title,
                    author: .user.login,
                    created_at,
                    html_url
                }
            ]' "$page_file" >"$filtered_file"

        merged_file="$(mktemp)"
        jq --argjson limit "$LIMIT" -s '.[0] + .[1] | unique_by(.number) | .[:$limit]' "$selected_tmp" "$filtered_file" >"$merged_file"
        mv "$merged_file" "$selected_tmp"

        oldest_created="$(jq -r '.[-1].created_at // empty' "$page_file")"
        if [[ -n "$oldest_created" && "$oldest_created" < "$start_ts" ]]; then
            reached_start=1
        fi

        current_count="$(jq 'length' "$selected_tmp")"
        append_log "$PROGRESS_LOG" "INFO" "phase=index strategy=most_recent page=$page page_len=$page_len selected=$current_count"

        rm -f "$filtered_file" "$page_file"

        if (( reached_start == 1 )); then
            break
        fi

        page=$((page + 1))
    done

    mv "$selected_tmp" "$output_file"
}

select_from_reviewer_activity() {
    local output_file="$1"
    local selected_tmp
    local page=1
    local query
    local query_encoded

    selected_tmp="$(mktemp)"
    echo '[]' >"$selected_tmp"

    query="repo:${REPO} is:pr reviewed-by:${REVIEWER} created:${DATE_FROM}..${DATE_TO} -author:${REVIEWER}"
    query_encoded="$(jq -rn --arg q "$query" '$q|@uri')"

    while true; do
        local current_count
        local page_file
        local endpoint
        local page_len
        local filtered_file
        local merged_file

        current_count="$(jq 'length' "$selected_tmp")"
        if (( current_count >= LIMIT )); then
            break
        fi

        page_file="$(mktemp)"
        endpoint="search/issues?q=${query_encoded}&sort=updated&order=desc&per_page=${PAGE_SIZE}&page=${page}"

        if ! gh_api_with_retry "$page_file" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$endpoint"; then
            append_log "$INCIDENTS_LOG" "ERROR" "phase=index strategy=reviewer_activity failed page=$page endpoint=$endpoint"
            rm -f "$page_file" "$selected_tmp"
            return 1
        fi

        INDEX_LAST_PAGE="$page"

        page_len="$(jq '.items | length' "$page_file")"
        if [[ "$page_len" == "0" ]]; then
            rm -f "$page_file"
            break
        fi

        filtered_file="$(mktemp)"
        jq \
            --arg reviewer "$REVIEWER" \
            --arg start "$start_ts" \
            --arg end "$end_ts" \
            '[.items[]
                | select(.user.login != $reviewer)
                | select(.created_at >= $start and .created_at <= $end)
                | {
                    number,
                    title,
                    author: .user.login,
                    created_at,
                    html_url
                }
            ]' "$page_file" >"$filtered_file"

        merged_file="$(mktemp)"
        jq --argjson limit "$LIMIT" -s '.[0] + .[1] | unique_by(.number) | .[:$limit]' "$selected_tmp" "$filtered_file" >"$merged_file"
        mv "$merged_file" "$selected_tmp"

        current_count="$(jq 'length' "$selected_tmp")"
        append_log "$PROGRESS_LOG" "INFO" "phase=index strategy=reviewer_activity page=$page page_len=$page_len selected=$current_count"

        rm -f "$filtered_file" "$page_file"

        if (( page_len < PAGE_SIZE )); then
            break
        fi

        page=$((page + 1))
    done

    mv "$selected_tmp" "$output_file"
}

selected_tmp="$(mktemp)"

if [[ "$SAMPLE_STRATEGY" == "reviewer_activity" ]]; then
    if ! select_from_reviewer_activity "$selected_tmp"; then
        rm -f "$selected_tmp"
        exit 1
    fi
else
    if ! select_from_most_recent "$selected_tmp"; then
        rm -f "$selected_tmp"
        exit 1
    fi
fi

selected_count="$(jq 'length' "$selected_tmp")"
strategy_used="$SAMPLE_STRATEGY"

if (( selected_count == 0 )) && [[ "$SAMPLE_STRATEGY" != "most_recent" ]] && [[ "$FALLBACK_STRATEGY" == "most_recent" ]]; then
    append_log "$PROGRESS_LOG" "WARN" "phase=index strategy=$SAMPLE_STRATEGY yielded_zero fallback=most_recent"

    fallback_tmp="$(mktemp)"
    if ! select_from_most_recent "$fallback_tmp"; then
        rm -f "$selected_tmp" "$fallback_tmp"
        exit 1
    fi

    mv "$fallback_tmp" "$selected_tmp"
    selected_count="$(jq 'length' "$selected_tmp")"
    strategy_used="most_recent"
fi

mv "$selected_tmp" "$PR_INDEX_FILE"

now_ts="$(utc_now)"
manifest_tmp="$(mktemp)"
jq \
    --arg now "$now_ts" \
    --arg repo "$REPO" \
    --arg reviewer "$REVIEWER" \
    --arg date_from "$DATE_FROM" \
    --arg date_to "$DATE_TO" \
    --arg strategy "$strategy_used" \
    --argjson limit "$LIMIT" \
    --slurpfile prs "$PR_INDEX_FILE" \
    '.repo = $repo
    | .reviewer = $reviewer
    | .date_from = $date_from
    | .date_to = $date_to
    | .sample_strategy = $strategy
    | .sample_limit = $limit
    | .selected_prs = $prs[0]
    | .status = "index_ready"
    | .created_at = (.created_at // $now)
    | .updated_at = $now' "$MANIFEST_FILE" >"$manifest_tmp"
mv "$manifest_tmp" "$MANIFEST_FILE"

checkpoint_tmp="$(mktemp)"
jq \
    --arg now "$now_ts" \
    --argjson page "$INDEX_LAST_PAGE" \
    --slurpfile prs "$PR_INDEX_FILE" \
    '.phase = "index_complete"
    | .last_updated_at = $now
    | .last_index_page = $page
    | .selected_prs = $prs[0]' "$CHECKPOINT_FILE" >"$checkpoint_tmp"
mv "$checkpoint_tmp" "$CHECKPOINT_FILE"

append_log "$PROGRESS_LOG" "INFO" "phase=index complete strategy=$strategy_used selected=$selected_count file=$PR_INDEX_FILE"

echo "PR index written: $PR_INDEX_FILE"
