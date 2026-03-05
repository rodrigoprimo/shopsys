#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HARVESTER_COMMON="$SCRIPT_DIR/../../review-data-harvester/scripts/common_retry.sh"

if [[ -f "$HARVESTER_COMMON" ]]; then
    # shellcheck disable=SC1091
    source "$HARVESTER_COMMON"
fi

utc_now_local() {
    date -u +"%Y-%m-%dT%H:%M:%SZ"
}

require_cmd_local() {
    local cmd="$1"
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Missing required command: $cmd" >&2
        exit 1
    fi
}

api_with_retry_or_fail() {
    local endpoint="$1"
    local output_file="$2"
    local incidents_log="$3"
    local max_attempts="$4"
    local base_backoff="$5"
    local max_backoff="$6"
    local rate_safety="$7"

    if declare -F gh_api_with_retry >/dev/null 2>&1; then
        gh_api_with_retry "$output_file" "$incidents_log" "$max_attempts" "$base_backoff" "$max_backoff" "$rate_safety" "$endpoint"
    else
        gh api "$endpoint" >"$output_file"
    fi
}

paginate_with_retry_or_fail() {
    local endpoint="$1"
    local output_file="$2"
    local incidents_log="$3"
    local max_attempts="$4"
    local base_backoff="$5"
    local max_backoff="$6"
    local rate_safety="$7"
    local page_size="$8"

    if declare -F fetch_paginated_array_with_retry >/dev/null 2>&1; then
        fetch_paginated_array_with_retry "$endpoint" "$output_file" "$incidents_log" "$max_attempts" "$base_backoff" "$max_backoff" "$rate_safety" "$page_size"
    else
        gh api "$endpoint?per_page=$page_size" >"$output_file"
    fi
}

PR_NUMBER=""
REPO="shopsys/shopsys"
STORAGE_ROOT=".agents/review-alter-ego-data"
SNAPSHOT_TAG=""
MAX_ATTEMPTS="7"
BASE_BACKOFF="2"
MAX_BACKOFF="120"
RATE_SAFETY="10"
PAGE_SIZE="100"

while [[ $# -gt 0 ]]; do
    case "$1" in
        --pr)
            PR_NUMBER="$2"
            shift 2
            ;;
        --repo)
            REPO="$2"
            shift 2
            ;;
        --storage-root)
            STORAGE_ROOT="$2"
            shift 2
            ;;
        --snapshot-tag)
            SNAPSHOT_TAG="$2"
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
        --page-size)
            PAGE_SIZE="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 --pr <number> [options]

Options:
  --pr <number>           Pull request number (required)
  --repo <owner/repo>     GitHub repo (default: shopsys/shopsys)
  --storage-root <path>   Storage root (default: .agents/review-alter-ego-data)
  --snapshot-tag <tag>    Snapshot tag (default: latest)
  --max-attempts <int>    API retry attempts
  --base-backoff <int>    Base backoff seconds
  --max-backoff <int>     Max backoff seconds
  --rate-safety <int>     Rate-limit safety buffer seconds
  --page-size <int>       Pagination page size (default: 100)
USAGE
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            exit 1
            ;;
    esac
done

if [[ -z "$PR_NUMBER" ]]; then
    echo "Missing required argument: --pr <number>" >&2
    exit 1
fi

require_cmd_local gh
require_cmd_local jq

RUNS_ROOT="$STORAGE_ROOT/review-runs"
RUN_TS="$(date -u +%Y%m%d-%H%M%S)"
RUN_DIR="$RUNS_ROOT/pr-${PR_NUMBER}-${RUN_TS}"
LOG_DIR="$STORAGE_ROOT/runs/logs"
INCIDENTS_LOG="$LOG_DIR/review-pr-incidents.log"

mkdir -p "$RUN_DIR" "$LOG_DIR"

PR_JSON="$RUN_DIR/pr.json"
FILES_JSON="$RUN_DIR/files.json"
COMMENTS_JSON="$RUN_DIR/comments.json"
REVIEWS_JSON="$RUN_DIR/reviews.json"
DIFF_FILE="$RUN_DIR/pr.diff"
CONTEXT_FILE="$RUN_DIR/reviewer-context.md"
REVIEW_INPUT_FILE="$RUN_DIR/review-input.md"

api_with_retry_or_fail "repos/${REPO}/pulls/${PR_NUMBER}" "$PR_JSON" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY"
paginate_with_retry_or_fail "repos/${REPO}/pulls/${PR_NUMBER}/files" "$FILES_JSON" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"
paginate_with_retry_or_fail "repos/${REPO}/pulls/${PR_NUMBER}/comments" "$COMMENTS_JSON" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"
paginate_with_retry_or_fail "repos/${REPO}/pulls/${PR_NUMBER}/reviews" "$REVIEWS_JSON" "$INCIDENTS_LOG" "$MAX_ATTEMPTS" "$BASE_BACKOFF" "$MAX_BACKOFF" "$RATE_SAFETY" "$PAGE_SIZE"

gh pr diff "$PR_NUMBER" --repo "$REPO" >"$DIFF_FILE"

if [[ -n "$SNAPSHOT_TAG" ]]; then
    "$SCRIPT_DIR/load_context.sh" --storage-root "$STORAGE_ROOT" --snapshot-tag "$SNAPSHOT_TAG" --output-file "$CONTEXT_FILE" >/dev/null
else
    "$SCRIPT_DIR/load_context.sh" --storage-root "$STORAGE_ROOT" --output-file "$CONTEXT_FILE" >/dev/null
fi

resolved_snapshot_tag="$SNAPSHOT_TAG"
if [[ -z "$resolved_snapshot_tag" ]]; then
    if [[ -f "$STORAGE_ROOT/snapshots/latest" ]]; then
        resolved_snapshot_tag="$(cat "$STORAGE_ROOT/snapshots/latest")"
    fi
fi
focus_checks="- Naming and Readability [high]: actively check this PR for this topic.
- Test Coverage [high]: actively check this PR for this topic.
- Extensibility and Design [medium]: actively check this PR for this topic.
- DRY and Reuse [medium]: actively check this PR for this topic.
- Simplicity (KISS) [low]: actively check this PR for this topic.
- Consistency and Conventions [low]: actively check this PR for this topic."
if [[ -n "$resolved_snapshot_tag" && -f "$STORAGE_ROOT/snapshots/$resolved_snapshot_tag/review-focus-areas.json" ]]; then
    focus_areas_file="$STORAGE_ROOT/snapshots/$resolved_snapshot_tag/review-focus-areas.json"
    focus_checks="$(jq -r '
        if (.focus_areas | length) == 0 then
            "- No strong focus areas extracted yet."
        else
            .focus_areas[:6]
            | .[]
            | "- " + .title + " [" + .priority + "]: actively check this PR for this topic."
        end
    ' "$focus_areas_file")"
fi

title="$(jq -r '.title' "$PR_JSON")"
author="$(jq -r '.user.login' "$PR_JSON")"
base_ref="$(jq -r '.base.ref' "$PR_JSON")"
head_ref="$(jq -r '.head.ref' "$PR_JSON")"
changed_files="$(jq -r '.changed_files' "$PR_JSON")"
additions="$(jq -r '.additions' "$PR_JSON")"
deletions="$(jq -r '.deletions' "$PR_JSON")"
review_decision="$(jq -r '.mergeable_state // "unknown"' "$PR_JSON")"
existing_review_comments="$(jq 'length' "$COMMENTS_JSON")"
existing_reviews="$(jq 'length' "$REVIEWS_JSON")"

cat >"$REVIEW_INPUT_FILE" <<INPUT
# Review Task Input

Review pull request #$PR_NUMBER in $REPO using the reviewer context and output contract.

## PR Metadata
- Title: $title
- Author: $author
- Base: $base_ref
- Head: $head_ref
- Changed files: $changed_files
- Additions: $additions
- Deletions: $deletions
- Mergeable state: $review_decision
- Existing review comments: $existing_review_comments
- Existing reviews: $existing_reviews

## Files To Read
- Reviewer context: $CONTEXT_FILE
- PR metadata JSON: $PR_JSON
- PR files JSON: $FILES_JSON
- PR diff: $DIFF_FILE

## Required Output
- Findings first and severity ordered when possible
- Suggested fix when possible
- Rationale for most findings
- Mention broader follow-up ideas only when useful

## Mandatory Focus Checks (Learned)
$focus_checks
- If any focus area is not applicable, state it briefly in notes.
INPUT

summary_file="$RUN_DIR/summary.json"

jq -n \
    --arg generated_at "$(utc_now_local)" \
    --arg repo "$REPO" \
    --argjson pr_number "$PR_NUMBER" \
    --arg run_dir "$RUN_DIR" \
    --arg context_file "$CONTEXT_FILE" \
    --arg review_input_file "$REVIEW_INPUT_FILE" \
    --arg diff_file "$DIFF_FILE" \
    --arg files_file "$FILES_JSON" \
    --arg comments_file "$COMMENTS_JSON" \
    --arg reviews_file "$REVIEWS_JSON" '{
        generated_at: $generated_at,
        repo: $repo,
        pr_number: $pr_number,
        run_dir: $run_dir,
        files: {
            context: $context_file,
            review_input: $review_input_file,
            diff: $diff_file,
            files_json: $files_file,
            comments_json: $comments_file,
            reviews_json: $reviews_file
        }
    }' >"$summary_file"

echo "$summary_file"
