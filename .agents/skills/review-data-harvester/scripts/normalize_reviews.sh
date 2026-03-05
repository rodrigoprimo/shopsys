#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common_retry.sh"

STORAGE_ROOT=".agents/review-alter-ego-data"
REPO="shopsys/shopsys"
REVIEWER="vitek-rostislav"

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
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>  Storage root (default: .agents/review-alter-ego-data)
  --repo <owner/repo>    GitHub repo (default: shopsys/shopsys)
  --reviewer <login>     Reviewer login (default: vitek-rostislav)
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

RAW_DIR="$STORAGE_ROOT/raw"
RUNS_DIR="$STORAGE_ROOT/runs"
LOG_DIR="$RUNS_DIR/logs"
PR_INDEX_FILE="$RAW_DIR/pr_index.json"
PR_ROOT_DIR="$RAW_DIR/pr"
NORMALIZED_DIR="$RAW_DIR/normalized"
COMMENT_RECORDS_FILE="$NORMALIZED_DIR/comment-records.jsonl"
SUMMARY_FILE="$NORMALIZED_DIR/summary.json"
CHECKPOINT_FILE="$RUNS_DIR/checkpoint.json"
INCIDENTS_LOG="$LOG_DIR/incidents.log"
PROGRESS_LOG="$LOG_DIR/progress.log"

ensure_dir "$NORMALIZED_DIR"
ensure_dir "$LOG_DIR"

if [[ ! -f "$PR_INDEX_FILE" ]]; then
    echo "Missing PR index file: $PR_INDEX_FILE" >&2
    exit 1
fi

: >"$COMMENT_RECORDS_FILE"

mapfile -t PR_NUMBERS < <(jq -r '.[].number' "$PR_INDEX_FILE")

normalized_count=0
skipped_count=0
record_count=0

append_log "$PROGRESS_LOG" "INFO" "phase=normalize start repo=$REPO reviewer=$REVIEWER"

# Remove stale normalized PR artifacts from older runs to keep outputs isolated.
if ls "$NORMALIZED_DIR"/pr-*.json >/dev/null 2>&1; then
    while IFS= read -r existing_file; do
        existing_pr="$(basename "$existing_file" | sed -E 's/^pr-([0-9]+)\.json$/\1/')"
        if ! jq -e --argjson pr "$existing_pr" 'map(.number) | index($pr) != null' "$PR_INDEX_FILE" >/dev/null; then
            rm -f "$existing_file"
            append_log "$PROGRESS_LOG" "INFO" "phase=normalize removed_stale_file=$existing_file"
        fi
    done < <(find "$NORMALIZED_DIR" -maxdepth 1 -type f -name 'pr-*.json' | sort)
fi

for pr_number in "${PR_NUMBERS[@]}"; do
    pr_dir="$PR_ROOT_DIR/$pr_number"
    pr_file="$pr_dir/pr.json"
    comments_file="$pr_dir/comments.json"
    reviews_file="$pr_dir/reviews.json"
    files_file="$pr_dir/files.json"

    if [[ ! -f "$pr_file" || ! -f "$comments_file" || ! -f "$reviews_file" || ! -f "$files_file" ]]; then
        skipped_count=$((skipped_count + 1))
        append_log "$INCIDENTS_LOG" "WARN" "phase=normalize pr=$pr_number reason=missing-raw-files"
        append_log "$PROGRESS_LOG" "WARN" "phase=normalize pr=$pr_number status=skipped"
        continue
    fi

    out_file="$NORMALIZED_DIR/pr-${pr_number}.json"

    jq -n \
        --arg repo "$REPO" \
        --arg reviewer "$REVIEWER" \
        --slurpfile pr "$pr_file" \
        --slurpfile comments "$comments_file" \
        --slurpfile reviews "$reviews_file" \
        --slurpfile files "$files_file" '
        ($pr[0]) as $prItem
        | ($comments[0] // []) as $allComments
        | ($reviews[0] // []) as $allReviews
        | ($files[0] // []) as $allFiles
        | ($allReviews | map(select(.user.login == $reviewer))) as $reviewEvents
        | ($allComments | map(select(.user.login == $reviewer))) as $reviewComments
        | ($reviewEvents | map({key: (.id | tostring), value: (.state // null)}) | from_entries) as $reviewStateById
        | {
            repo: $repo,
            reviewer: $reviewer,
            pr: {
                number: $prItem.number,
                title: $prItem.title,
                author: $prItem.user.login,
                created_at: $prItem.created_at,
                html_url: $prItem.html_url,
                additions: $prItem.additions,
                deletions: $prItem.deletions,
                changed_files: $prItem.changed_files
            },
            changed_files: (
                $allFiles
                | map({
                    filename,
                    status,
                    additions,
                    deletions
                })
            ),
            review_events: (
                $reviewEvents
                | map({
                    id,
                    state,
                    body,
                    submitted_at,
                    html_url,
                    commit_id
                })
            ),
            review_comments: (
                $reviewComments
                | map({
                    id,
                    pull_request_review_id,
                    body,
                    path,
                    line,
                    start_line,
                    side,
                    start_side,
                    position,
                    original_line,
                    created_at,
                    updated_at,
                    html_url,
                    commit_id,
                    original_commit_id
                })
            ),
            comment_records: (
                $reviewComments
                | map({
                    repo: $repo,
                    reviewer: $reviewer,
                    pr_number: $prItem.number,
                    pr_title: $prItem.title,
                    pr_author: $prItem.user.login,
                    comment_id: .id,
                    pull_request_review_id,
                    comment_body: .body,
                    path,
                    line,
                    start_line,
                    position,
                    original_line,
                    review_state: ($reviewStateById[((.pull_request_review_id // "") | tostring)] // null),
                    comment_created_at: .created_at,
                    comment_updated_at: .updated_at
                })
            ),
            stats: {
                review_events_count: ($reviewEvents | length),
                review_comments_count: ($reviewComments | length)
            }
        }
        ' >"$out_file"

    jq -c '.comment_records[]' "$out_file" >>"$COMMENT_RECORDS_FILE"

    per_pr_records="$(jq '.comment_records | length' "$out_file")"
    record_count=$((record_count + per_pr_records))
    normalized_count=$((normalized_count + 1))

    append_log "$PROGRESS_LOG" "INFO" "phase=normalize pr=$pr_number status=done records=$per_pr_records normalized=$normalized_count skipped=$skipped_count"
done

now_ts="$(utc_now)"

jq -n \
    --arg now "$now_ts" \
    --arg repo "$REPO" \
    --arg reviewer "$REVIEWER" \
    --argjson normalized "$normalized_count" \
    --argjson skipped "$skipped_count" \
    --argjson records "$record_count" '{
        generated_at: $now,
        repo: $repo,
        reviewer: $reviewer,
        normalized_prs: $normalized,
        skipped_prs: $skipped,
        comment_records: $records
    }' >"$SUMMARY_FILE"

if [[ -f "$CHECKPOINT_FILE" ]]; then
    tmp_checkpoint="$(mktemp)"
    jq \
        --arg now "$now_ts" \
        --argjson normalized "$normalized_count" \
        --argjson skipped "$skipped_count" \
        --argjson records "$record_count" \
        '.phase = "normalize_complete"
        | .last_updated_at = $now
        | .normalize = {
            normalized_prs: $normalized,
            skipped_prs: $skipped,
            comment_records: $records
        }' "$CHECKPOINT_FILE" >"$tmp_checkpoint"
    mv "$tmp_checkpoint" "$CHECKPOINT_FILE"
fi

append_log "$PROGRESS_LOG" "INFO" "phase=normalize complete normalized=$normalized_count skipped=$skipped_count records=$record_count"

echo "Normalization complete. normalized=$normalized_count skipped=$skipped_count records=$record_count"
