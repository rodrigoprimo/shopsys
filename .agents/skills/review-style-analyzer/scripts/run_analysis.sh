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

append_log() {
    local log_file="$1"
    local level="$2"
    local message="$3"
    printf '%s [%s] %s\n' "$(utc_now)" "$level" "$message" >>"$log_file"
}

STORAGE_ROOT=".agents/review-alter-ego-data"
REPO="shopsys/shopsys"
REVIEWER="vitek-rostislav"
DATE_FROM="2025-01-01"
DATE_TO="2026-02-23"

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
        --help)
            cat <<USAGE
Usage: $0 [options]

Options:
  --storage-root <path>  Storage root (default: .agents/review-alter-ego-data)
  --repo <owner/repo>    GitHub repo (default: shopsys/shopsys)
  --reviewer <login>     Reviewer login (default: vitek-rostislav)
  --date-from <YYYY-MM-DD>
  --date-to <YYYY-MM-DD>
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

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONSTRAINTS_REF="$SCRIPT_DIR/../references/agents-constraints.md"

RAW_NORMALIZED_DIR="$STORAGE_ROOT/raw/normalized"
DERIVED_DIR="$STORAGE_ROOT/derived"
RUNS_DIR="$STORAGE_ROOT/runs"
LOG_DIR="$RUNS_DIR/logs"

COMMENT_RECORDS_FILE="$RAW_NORMALIZED_DIR/comment-records.jsonl"
PR_INDEX_FILE="$STORAGE_ROOT/raw/pr_index.json"
ANALYSIS_CHECKPOINT_FILE="$RUNS_DIR/analysis-checkpoint.json"
FEATURE_FILE="$DERIVED_DIR/style-feature-table.json"
PROFILE_FILE="$DERIVED_DIR/reviewer-style-profile.json"
FOCUS_AREAS_FILE="$DERIVED_DIR/review-focus-areas.json"
PROMPT_FILE="$DERIVED_DIR/reviewer-prompt-payload.md"
PROGRESS_LOG="$LOG_DIR/progress.log"

mkdir -p "$DERIVED_DIR" "$LOG_DIR"

append_log "$PROGRESS_LOG" "INFO" "phase=analyze start"

comments_json="$(mktemp)"
if [[ -s "$COMMENT_RECORDS_FILE" ]]; then
    jq -s '.' "$COMMENT_RECORDS_FILE" >"$comments_json"
else
    echo '[]' >"$comments_json"
fi

if [[ -f "$PR_INDEX_FILE" ]]; then
    prs_analyzed="$(jq 'length' "$PR_INDEX_FILE")"
else
    prs_analyzed=0
fi

if ls "$RAW_NORMALIZED_DIR"/pr-*.json >/dev/null 2>&1; then
    reviews_analyzed="$(jq -s '[.[] | .stats.review_events_count] | add // 0' "$RAW_NORMALIZED_DIR"/pr-*.json)"
else
    reviews_analyzed=0
fi

comments_analyzed="$(jq 'length' "$comments_json")"

question_ratio="$(jq 'if length == 0 then 0 else (map(select(.comment_body | test("\\?"))) | length) / length end' "$comments_json")"
suggestion_ratio="$(jq 'if length == 0 then 0 else (map(select(.comment_body | ascii_downcase | test("\\b(should|could|consider|prefer|please|maybe|would)\\b"))) | length) / length end' "$comments_json")"
broader_context_ratio="$(jq 'if length == 0 then 0 else (map(select(.comment_body | ascii_downcase | test("out of scope|follow-up|follow up|separate task|another pr|broader|future"))) | length) / length end' "$comments_json")"
avg_comment_length="$(jq 'if length == 0 then 0 else (map(.comment_body | length) | add / length) end' "$comments_json")"

if [[ "$comments_analyzed" == "0" ]]; then
    top_files='[]'
    top_tokens='[]'
    top_review_states='[]'
    focus_areas='[]'
else
    top_files="$(jq '[.[] | .path // "<unknown>"] | group_by(.) | map({path: .[0], count: length}) | sort_by(-.count) | .[:15]' "$comments_json")"

    top_tokens="$(jq '
        [ .[]
          | .comment_body
          | ascii_downcase
          | gsub("[^a-z0-9_]"; " ")
          | split(" ")[]
          | select(length > 2)
          | select(. != "the" and . != "and" and . != "for" and . != "that" and . != "this" and . != "with" and . != "from" and . != "have" and . != "should" and . != "could" and . != "would")
        ]
        | group_by(.)
        | map({token: .[0], count: length})
        | sort_by(-.count)
        | .[:20]
    ' "$comments_json")"

    top_review_states="$(jq '[.[] | .review_state // "NONE"] | group_by(.) | map({state: .[0], count: length}) | sort_by(-.count)' "$comments_json")"

    focus_areas="$(jq '
        def normalize: (. // "" | ascii_downcase);
        def compact: (gsub("\\s+"; " ") | .[0:220]);
        . as $comments
        | ($comments | length) as $total
        | def area($id; $title; $desc; $pattern; $keywords):
            ($comments
             | map(select((.comment_body | normalize | test($pattern))))
             | map({
                 pr_number,
                 path,
                 comment_id,
                 excerpt: ((.comment_body // "") | compact)
               })) as $matches
            | {
                id: $id,
                title: $title,
                description: $desc,
                keywords: $keywords,
                match_count: ($matches | length),
                match_ratio: (if $total == 0 then 0 else (($matches | length) / $total) end),
                examples: ($matches | unique_by(.comment_id) | .[:3])
              };
        [
          area("tests_coverage"; "Test Coverage"; "Requests for missing tests or stronger coverage."; "\\b(test|tests|coverage|assert|phpunit|vitest|functional test|unit test|smoke test|acceptance)\\b"; ["tests","coverage","assertions"]),
          area("dry_reuse"; "DRY and Reuse"; "Avoiding duplication and encouraging extraction/reuse of existing code."; "\\b(dry|duplicate|duplication|copy\\s*paste|reuse|re-use|extract|shared|common logic)\\b"; ["dry","duplication","reuse","extract"]),
          area("naming_readability"; "Naming and Readability"; "Improving naming clarity and code readability."; "\\b(name|naming|rename|readab|clear|clarity|self[- ]document)\\b"; ["naming","readability","clarity"]),
          area("extensibility_design"; "Extensibility and Design"; "Suggestions around architecture, extensibility, and long-term maintainability."; "\\b(extensib|extend|override|abstraction|interface|architecture|design|future-proof|maintainab|decoupl)\\b"; ["extensibility","architecture","maintainability"]),
          area("simplicity_kiss"; "Simplicity (KISS)"; "Preference for simpler implementations over unnecessary complexity."; "\\b(simple|simpler|complex|complexity|over[- ]engineer|overengineer|k\\.i\\.s\\.s|kiss)\\b"; ["simplicity","complexity","kiss"]),
          area("consistency_conventions"; "Consistency and Conventions"; "Alignment with existing codebase conventions and established patterns."; "\\b(convention|consistent|consistency|pattern|established|existing approach|follow .* style)\\b"; ["consistency","conventions","patterns"])
        ]
        | map(select(.match_count > 0))
        | sort_by(-.match_count)
        | to_entries
        | map(
            .value + {
              priority: (
                if .key < 2 then "high"
                elif .key < 4 then "medium"
                else "low"
                end
              )
            }
          )
    ' "$comments_json")"
fi

constraints_json='[]'
if [[ -f "$CONSTRAINTS_REF" ]]; then
    constraints_json="$(sed -n 's/^- //p' "$CONSTRAINTS_REF" | jq -R . | jq -s '.')"
fi

now_ts="$(utc_now)"

jq -n \
    --arg version "training" \
    --arg generated_at "$now_ts" \
    --arg repo "$REPO" \
    --arg reviewer "$REVIEWER" \
    --arg date_from "$DATE_FROM" \
    --arg date_to "$DATE_TO" \
    --argjson prs_analyzed "$prs_analyzed" \
    --argjson comments_analyzed "$comments_analyzed" \
    --argjson reviews_analyzed "$reviews_analyzed" \
    --argjson suggestion_ratio "$suggestion_ratio" \
    --argjson question_ratio "$question_ratio" \
    --argjson broader_context_ratio "$broader_context_ratio" \
    --argjson average_comment_length "$avg_comment_length" \
    --argjson top_files "$top_files" \
    --argjson top_tokens "$top_tokens" \
    --argjson top_review_states "$top_review_states" \
    --argjson focus_areas "$focus_areas" \
    --argjson constraints "$constraints_json" '{
        version: $version,
        generated_at: $generated_at,
        source: {
            repo: $repo,
            reviewer: $reviewer,
            date_from: $date_from,
            date_to: $date_to,
            sample_size_prs: $prs_analyzed
        },
        volume: {
            prs_analyzed: $prs_analyzed,
            comments_analyzed: $comments_analyzed,
            reviews_analyzed: $reviews_analyzed
        },
        behavior: {
            suggestion_ratio: $suggestion_ratio,
            question_ratio: $question_ratio,
            broader_context_ratio: $broader_context_ratio,
            average_comment_length: $average_comment_length
        },
        top_files: $top_files,
        top_tokens: $top_tokens,
        top_review_states: $top_review_states,
        focus_areas: $focus_areas,
        constraints: $constraints
    }' >"$PROFILE_FILE"

jq -n \
    --arg version "training" \
    --arg generated_at "$now_ts" \
    --argjson suggestion_ratio "$suggestion_ratio" \
    --argjson question_ratio "$question_ratio" \
    --argjson broader_context_ratio "$broader_context_ratio" \
    --argjson average_comment_length "$avg_comment_length" '{
        version: $version,
        generated_at: $generated_at,
        features: [
            {name: "suggestion_ratio", value: $suggestion_ratio, description: "Share of comments with suggestion language"},
            {name: "question_ratio", value: $question_ratio, description: "Share of comments containing question marks"},
            {name: "broader_context_ratio", value: $broader_context_ratio, description: "Share of comments discussing out-of-scope/follow-up context"},
            {name: "average_comment_length", value: $average_comment_length, description: "Average comment character length"}
        ]
    }' >"$FEATURE_FILE"

jq -n \
    --arg generated_at "$now_ts" \
    --arg repo "$REPO" \
    --arg reviewer "$REVIEWER" \
    --argjson comments_analyzed "$comments_analyzed" \
    --argjson focus_areas "$focus_areas" '{
        generated_at: $generated_at,
        repo: $repo,
        reviewer: $reviewer,
        comments_analyzed: $comments_analyzed,
        focus_areas: $focus_areas
    }' >"$FOCUS_AREAS_FILE"

focus_areas_markdown="$(jq -r '
    if length == 0 then
        "- No strong focus areas extracted yet."
    else
        .[:6]
        | .[]
        | "- [" + .priority + "] " + .title + ": " + .description + " (matches: " + (.match_count | tostring) + ")"
    end
' <<<"$focus_areas")"

cat >"$PROMPT_FILE" <<PROMPT
# Reviewer Prompt Payload

Use this profile to mimic reviewer style for \
$REVIEWER in $REPO.

## Volume
- PRs analyzed: $prs_analyzed
- Comments analyzed: $comments_analyzed
- Reviews analyzed: $reviews_analyzed

## Behavior
- Suggestion ratio: $suggestion_ratio
- Question ratio: $question_ratio
- Broader-context ratio: $broader_context_ratio
- Avg comment length: $avg_comment_length

## Priority Focus Areas
$focus_areas_markdown

## Constraints
Use constraints from AGENTS-derived profile section and keep findings actionable.
PROMPT

jq -n \
    --arg now "$now_ts" \
    --argjson prs "$prs_analyzed" \
    --argjson comments "$comments_analyzed" \
    --argjson reviews "$reviews_analyzed" \
    --argjson focus_areas_count "$(jq 'length' <<<"$focus_areas")" '{
        phase: "analysis_complete",
        last_updated_at: $now,
        prs_analyzed: $prs,
        comments_analyzed: $comments,
        reviews_analyzed: $reviews,
        focus_areas_count: $focus_areas_count
    }' >"$ANALYSIS_CHECKPOINT_FILE"

append_log "$PROGRESS_LOG" "INFO" "phase=analyze complete prs=$prs_analyzed comments=$comments_analyzed reviews=$reviews_analyzed"

echo "Analysis complete. profile=$PROFILE_FILE"
