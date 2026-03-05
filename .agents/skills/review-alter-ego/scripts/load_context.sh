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
OUTPUT_FILE=""
BUNDLED_CONTEXT_FILE=".agents/skills/review-alter-ego/references/reviewer-context.bundle.md"
TEMPLATE_FILE=".agents/skills/review-alter-ego/references/review-output-template.md"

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
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>   Storage root (default: .agents/review-alter-ego-data)
  --snapshot-tag <tag>    Snapshot tag (default: latest)
  --output-file <path>    Optional output file for merged context
  --bundled-context-file <path>  Portable fallback context file
USAGE
            exit 0
            ;;
        --bundled-context-file)
            BUNDLED_CONTEXT_FILE="$2"
            shift 2
            ;;
        *)
            echo "Unknown argument: $1" >&2
            exit 1
            ;;
    esac
done

require_cmd jq

SNAPSHOTS_DIR="$STORAGE_ROOT/snapshots"
if [[ -z "$SNAPSHOT_TAG" ]]; then
    if [[ -f "$SNAPSHOTS_DIR/latest" ]]; then
        SNAPSHOT_TAG="$(cat "$SNAPSHOTS_DIR/latest")"
    else
        SNAPSHOT_TAG=""
    fi
fi

if [[ -n "$SNAPSHOT_TAG" ]]; then
    SNAPSHOT_DIR="$SNAPSHOTS_DIR/$SNAPSHOT_TAG"
    PLAYBOOK_FILE="$SNAPSHOT_DIR/reviewer-playbook.md"
    EXAMPLES_FILE="$SNAPSHOT_DIR/review-examples.json"
    METADATA_FILE="$SNAPSHOT_DIR/metadata.json"
    snapshot_ready=1
    for file in "$PLAYBOOK_FILE" "$EXAMPLES_FILE" "$METADATA_FILE" "$TEMPLATE_FILE"; do
        if [[ ! -f "$file" ]]; then
            snapshot_ready=0
            break
        fi
    done
else
    SNAPSHOT_DIR=""
    snapshot_ready=0
fi

if [[ -z "$OUTPUT_FILE" ]]; then
    if [[ $snapshot_ready -eq 1 ]]; then
        OUTPUT_FILE="$SNAPSHOT_DIR/reviewer-context.md"
    else
        OUTPUT_FILE="$STORAGE_ROOT/reviewer-context.md"
    fi
fi

if [[ $snapshot_ready -eq 0 ]]; then
    if [[ ! -f "$BUNDLED_CONTEXT_FILE" ]]; then
        echo "Missing snapshot and bundled fallback context: $BUNDLED_CONTEXT_FILE" >&2
        exit 1
    fi

    cp "$BUNDLED_CONTEXT_FILE" "$OUTPUT_FILE"
    echo "$OUTPUT_FILE"
    exit 0
fi

examples_tmp="$(mktemp)"
jq -r '
    .[:12]
    | to_entries[]
    | "### Example \(.key + 1)\n- PR: #\(.value.pr_number)\n- File: \(.value.path // "<unknown>")\n- Review state: \(.value.review_state // "N/A")\n- Comment:\n\n> \(.value.comment_body | gsub("\\n"; " "))\n"
' "$EXAMPLES_FILE" >"$examples_tmp"

cat >"$OUTPUT_FILE" <<CONTEXT
# Reviewer Context Snapshot: $SNAPSHOT_TAG

## Snapshot Metadata

authoritative files:
- $METADATA_FILE
- $PLAYBOOK_FILE
- $EXAMPLES_FILE

$(cat "$PLAYBOOK_FILE")

## Style Examples

$(cat "$examples_tmp")

## Output Contract

$(cat "$TEMPLATE_FILE")
CONTEXT

rm -f "$examples_tmp"

echo "$OUTPUT_FILE"
