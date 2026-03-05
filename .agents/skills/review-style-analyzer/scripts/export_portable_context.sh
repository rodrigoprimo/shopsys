#!/usr/bin/env bash
set -euo pipefail

require_cmd() {
    local cmd="$1"
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Missing required command: $cmd" >&2
        exit 1
    fi
}

STORAGE_ROOT=".agents/review-alter-ego-data"
SNAPSHOT_TAG=""
OUTPUT_FILE=".agents/skills/review-alter-ego/references/reviewer-context.bundle.md"
EXAMPLES_COUNT="12"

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
        --output-file)
            OUTPUT_FILE="$2"
            shift 2
            ;;
        --examples-count)
            EXAMPLES_COUNT="$2"
            shift 2
            ;;
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>    Storage root (default: .agents/review-alter-ego-data)
  --snapshot-tag <tag>     Snapshot tag (default: latest)
  --output-file <path>     Portable bundled context output file
  --examples-count <int>   Number of style examples to embed (default: 12)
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
    latest_file="$STORAGE_ROOT/snapshots/latest"
    if [[ ! -f "$latest_file" ]]; then
        echo "Missing snapshot pointer: $latest_file" >&2
        exit 1
    fi

    SNAPSHOT_TAG="$(cat "$latest_file")"
fi

SNAPSHOT_DIR="$STORAGE_ROOT/snapshots/$SNAPSHOT_TAG"
PLAYBOOK_FILE="$SNAPSHOT_DIR/reviewer-playbook.md"
EXAMPLES_FILE="$SNAPSHOT_DIR/review-examples.json"
METADATA_FILE="$SNAPSHOT_DIR/metadata.json"
FOCUS_AREAS_FILE="$SNAPSHOT_DIR/review-focus-areas.json"
TEMPLATE_FILE=".agents/skills/review-alter-ego/references/review-output-template.md"

for file in "$PLAYBOOK_FILE" "$EXAMPLES_FILE" "$METADATA_FILE" "$TEMPLATE_FILE"; do
    if [[ ! -f "$file" ]]; then
        echo "Missing required file: $file" >&2
        exit 1
    fi
done

mkdir -p "$(dirname "$OUTPUT_FILE")"

examples_tmp="$(mktemp)"
jq -r \
    --argjson count "$EXAMPLES_COUNT" '
    .[:$count]
    | to_entries[]
    | "### Example \(.key + 1)\n- PR: #\(.value.pr_number)\n- File: \(.value.path // "<unknown>")\n- Review state: \(.value.review_state // "N/A")\n- Comment:\n\n> \(.value.comment_body | gsub("\\n"; " "))\n"
' "$EXAMPLES_FILE" >"$examples_tmp"

focus_tmp="$(mktemp)"
if [[ -f "$FOCUS_AREAS_FILE" ]]; then
    jq -r '
        if (.focus_areas | length) == 0 then
            "- No strong focus areas extracted yet."
        else
            .focus_areas[:8]
            | .[]
            | "- [" + .priority + "] " + .title + ": " + .description + " (matches: " + (.match_count | tostring) + ")"
        end
    ' "$FOCUS_AREAS_FILE" >"$focus_tmp"
else
    echo "- Focus areas file missing in snapshot." >"$focus_tmp"
fi

repo="$(jq -r '.source.repo' "$METADATA_FILE")"
reviewer="$(jq -r '.source.reviewer' "$METADATA_FILE")"
prs_analyzed="$(jq -r '.volume.prs_analyzed' "$METADATA_FILE")"
comments_analyzed="$(jq -r '.volume.comments_analyzed' "$METADATA_FILE")"
reviews_analyzed="$(jq -r '.volume.reviews_analyzed' "$METADATA_FILE")"

cat >"$OUTPUT_FILE" <<CONTEXT
# Bundled Reviewer Context

This is a portable fallback context bundle generated from snapshot \`$SNAPSHOT_TAG\`.
Use it when local harvested artifacts are unavailable.

## Bundle Metadata
- Source snapshot: \`$SNAPSHOT_TAG\`
- Repo: \`$repo\`
- Reviewer: \`$reviewer\`
- PRs analyzed: \`$prs_analyzed\`
- Comments analyzed: \`$comments_analyzed\`
- Reviews analyzed: \`$reviews_analyzed\`

## Priority Focus Areas

$(cat "$focus_tmp")

## Playbook

$(cat "$PLAYBOOK_FILE")

## Style Examples

$(cat "$examples_tmp")

## Output Contract

$(cat "$TEMPLATE_FILE")
CONTEXT

rm -f "$examples_tmp" "$focus_tmp"

echo "$OUTPUT_FILE"
