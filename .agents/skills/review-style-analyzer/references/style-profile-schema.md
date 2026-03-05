# Style Profile Schema

Output file: `.agents/review-alter-ego-data/derived/reviewer-style-profile.json`

## Top-level fields
- `version` (string)
- `generated_at` (ISO8601)
- `source` (object)
  - `repo`, `reviewer`, `date_from`, `date_to`, `sample_size_prs`
- `volume` (object)
  - `prs_analyzed`, `comments_analyzed`, `reviews_analyzed`
- `behavior` (object)
  - `suggestion_ratio`
  - `question_ratio`
  - `broader_context_ratio`
  - `average_comment_length`
- `top_files` (array of `{path, count}`)
- `top_tokens` (array of `{token, count}`)
- `top_review_states` (array of `{state, count}`)
- `focus_areas` (array)
  - `id`, `title`, `description`, `keywords`
  - `match_count`, `match_ratio`, `priority`
  - `examples` (array of `{pr_number, path, comment_id, excerpt}`)
- `constraints` (array of string)

Output file: `.agents/review-alter-ego-data/derived/style-feature-table.json`

## Feature table fields
- `version`
- `generated_at`
- `features` (array)
  - `name`
  - `value`
  - `description`

Output file: `.agents/review-alter-ego-data/derived/review-focus-areas.json`

## Focus areas fields
- `generated_at`
- `repo`
- `reviewer`
- `comments_analyzed`
- `focus_areas` (array as described above)
