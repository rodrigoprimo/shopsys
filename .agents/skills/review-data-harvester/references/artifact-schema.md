# Artifact Schema

## Root
- Storage root: `.agents/review-alter-ego-data/`
- Raw: `raw/`
- Derived: `derived/`
- Runs: `runs/`

## PR index (`raw/pr_index.json`)
Array of objects:
- `number` (int)
- `title` (string)
- `author` (string)
- `created_at` (ISO8601)
- `html_url` (string)

## PR raw payload (`raw/pr/<PR_NUMBER>/`)
- `pr.json` PR detail payload
- `comments.json` PR review comments payload
- `reviews.json` PR review events payload
- `files.json` PR changed files payload

## Normalized per-PR (`raw/normalized/pr-<PR_NUMBER>.json`)
Object fields:
- `repo` (string)
- `reviewer` (string)
- `pr` (object)
  - `number`, `title`, `author`, `created_at`, `html_url`
  - `additions`, `deletions`, `changed_files`
- `changed_files` (array)
  - `filename`, `status`, `additions`, `deletions`
- `review_events` (array)
  - `id`, `state`, `body`, `submitted_at`, `html_url`, `commit_id`
- `review_comments` (array)
  - `id`, `pull_request_review_id`, `body`, `path`, `line`, `start_line`
  - `side`, `start_side`, `position`, `original_line`
  - `created_at`, `updated_at`, `html_url`, `commit_id`, `original_commit_id`
- `stats` (object)
  - `review_events_count`, `review_comments_count`

## Flattened comment records (`raw/normalized/comment-records.jsonl`)
JSONL where each line contains:
- `repo`, `reviewer`, `pr_number`, `pr_title`, `pr_author`
- `comment_id`, `pull_request_review_id`, `comment_body`
- `path`, `line`, `start_line`, `position`, `original_line`
- `review_state` (string|null)
- `comment_created_at`, `comment_updated_at`
