#!/usr/bin/env bash
set -euo pipefail

utc_now() {
    date -u +"%Y-%m-%dT%H:%M:%SZ"
}

require_cmd() {
    local cmd="$1"
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Missing required command: $cmd" >&2
        exit 1
    fi
}

STORAGE_ROOT=".agents/review-alter-ego-data"
SNAPSHOT_TAG=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --storage-root)
            STORAGE_ROOT="$2"
            shift 2
            ;;
        --snapshot-tag)
            SNAPSHOT_TAG="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>   Storage root (default: .agents/review-alter-ego-data)
  --snapshot-tag <tag>    Snapshot tag (default: UTC timestamp)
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

if [[ -z "$SNAPSHOT_TAG" ]]; then
    SNAPSHOT_TAG="$(date -u +%Y%m%d-%H%M%S)"
fi

DERIVED_DIR="$STORAGE_ROOT/derived"
RAW_NORMALIZED_DIR="$STORAGE_ROOT/raw/normalized"
SNAPSHOTS_DIR="$STORAGE_ROOT/snapshots"
SNAPSHOT_DIR="$SNAPSHOTS_DIR/$SNAPSHOT_TAG"

PROFILE_FILE="$DERIVED_DIR/reviewer-style-profile.json"
FEATURE_FILE="$DERIVED_DIR/style-feature-table.json"
FOCUS_AREAS_FILE="$DERIVED_DIR/review-focus-areas.json"
PROMPT_FILE="$DERIVED_DIR/reviewer-prompt-payload.md"
COMMENTS_FILE="$RAW_NORMALIZED_DIR/comment-records.jsonl"
SUMMARY_FILE="$RAW_NORMALIZED_DIR/summary.json"

if [[ ! -f "$PROFILE_FILE" ]]; then
    echo "Missing file: $PROFILE_FILE" >&2
    exit 1
fi
if [[ ! -f "$FEATURE_FILE" ]]; then
    echo "Missing file: $FEATURE_FILE" >&2
    exit 1
fi
if [[ ! -f "$FOCUS_AREAS_FILE" ]]; then
    echo "Missing file: $FOCUS_AREAS_FILE" >&2
    exit 1
fi
if [[ ! -f "$PROMPT_FILE" ]]; then
    echo "Missing file: $PROMPT_FILE" >&2
    exit 1
fi
if [[ ! -f "$COMMENTS_FILE" ]]; then
    echo "Missing file: $COMMENTS_FILE" >&2
    exit 1
fi
if [[ ! -f "$SUMMARY_FILE" ]]; then
    echo "Missing file: $SUMMARY_FILE" >&2
    exit 1
fi

mkdir -p "$SNAPSHOT_DIR"

cp "$PROFILE_FILE" "$SNAPSHOT_DIR/reviewer-style-profile.json"
cp "$FEATURE_FILE" "$SNAPSHOT_DIR/style-feature-table.json"
cp "$FOCUS_AREAS_FILE" "$SNAPSHOT_DIR/review-focus-areas.json"
cp "$PROMPT_FILE" "$SNAPSHOT_DIR/reviewer-prompt-payload.md"
cp "$SUMMARY_FILE" "$SNAPSHOT_DIR/dataset-summary.json"

# Build compact high-signal examples for the daily reviewer.
jq -s '
    map(
        select(.review_state == "CHANGES_REQUESTED")
        | select((.comment_body | length) >= 50 and (.comment_body | length) <= 380)
        | select(.comment_body | test("https?://") | not)
        | {
            pr_number,
            path,
            review_state,
            comment_body,
            comment_length: (.comment_body | length)
        }
    )
    | .[:120]
    | .[]
' "$COMMENTS_FILE" >"$SNAPSHOT_DIR/review-examples.raw.jsonl"

jq -s '
    unique_by(.comment_body)
    | sort_by(-.comment_length)
    | .[:40]
' "$SNAPSHOT_DIR/review-examples.raw.jsonl" >"$SNAPSHOT_DIR/review-examples.json"
rm -f "$SNAPSHOT_DIR/review-examples.raw.jsonl"

question_ratio="$(jq -r '.behavior.question_ratio' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
suggestion_ratio="$(jq -r '.behavior.suggestion_ratio' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
broader_context_ratio="$(jq -r '.behavior.broader_context_ratio' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
avg_len="$(jq -r '.behavior.average_comment_length' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
prs_analyzed="$(jq -r '.volume.prs_analyzed' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
comments_analyzed="$(jq -r '.volume.comments_analyzed' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
reviews_analyzed="$(jq -r '.volume.reviews_analyzed' "$SNAPSHOT_DIR/reviewer-style-profile.json")"
focus_areas_markdown="$(jq -r '
    if (.focus_areas | length) == 0 then
        "- No strong focus areas extracted yet."
    else
        .focus_areas[:8]
        | .[]
        | "- [" + .priority + "] " + .title + ": " + .description + " (matches: " + (.match_count | tostring) + ", ratio: " + (((.match_ratio * 100) | round) | tostring) + "%)"
    end
' "$SNAPSHOT_DIR/review-focus-areas.json")"

cat >"$SNAPSHOT_DIR/reviewer-playbook.md" <<PLAYBOOK
# Reviewer Playbook Snapshot: $SNAPSHOT_TAG

## Coverage
- PRs analyzed: $prs_analyzed
- Comments analyzed: $comments_analyzed
- Reviews analyzed: $reviews_analyzed

## Behavioral Profile
- Suggestion ratio: $suggestion_ratio
- Question ratio: $question_ratio
- Broader-context ratio: $broader_context_ratio
- Average comment length: $avg_len

## Operating Rules
- Findings first, then optional summary.
- Prefer specific file/line anchored findings.
- Provide suggested fix when practical.
- Explain rationale for most findings.
- Raise out-of-scope follow-up ideas when they reduce future risk.

## Priority Focus Areas
$focus_areas_markdown

## Mandatory Constraints
$(jq -r '.constraints[] | "- " + .' "$SNAPSHOT_DIR/reviewer-style-profile.json")

## Examples
Use review-examples.json as tone/style references, but never copy text verbatim.
PLAYBOOK

now_ts="$(utc_now)"

jq -n \
    --arg tag "$SNAPSHOT_TAG" \
    --arg generated_at "$now_ts" \
    --arg snapshot_dir "$SNAPSHOT_DIR" \
    --argjson source_profile "$(jq -c '.source' "$SNAPSHOT_DIR/reviewer-style-profile.json")" \
    --argjson volume "$(jq -c '.volume' "$SNAPSHOT_DIR/reviewer-style-profile.json")" \
    --argjson behavior "$(jq -c '.behavior' "$SNAPSHOT_DIR/reviewer-style-profile.json")" \
    --argjson focus_areas_count "$(jq '.focus_areas | length' "$SNAPSHOT_DIR/review-focus-areas.json")" \
    --argjson examples_count "$(jq 'length' "$SNAPSHOT_DIR/review-examples.json")" '{
        snapshot_tag: $tag,
        generated_at: $generated_at,
        snapshot_dir: $snapshot_dir,
        source: $source_profile,
        volume: $volume,
        behavior: $behavior,
        focus_areas_count: $focus_areas_count,
        review_examples_count: $examples_count
    }' >"$SNAPSHOT_DIR/metadata.json"

echo "$SNAPSHOT_TAG" >"$SNAPSHOTS_DIR/latest"

echo "Snapshot created: $SNAPSHOT_DIR"
