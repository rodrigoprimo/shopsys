#!/usr/bin/env bash

utc_now() {
    date -u +"%Y-%m-%dT%H:%M:%SZ"
}

ensure_dir() {
    mkdir -p "$1"
}

require_cmd() {
    local cmd="$1"

    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo "Missing required command: $cmd" >&2
        return 1
    fi
}

append_log() {
    local log_file="$1"
    local level="$2"
    local message="$3"

    if [[ -z "${log_file:-}" ]]; then
        return 0
    fi

    printf '%s [%s] %s\n' "$(utc_now)" "$level" "$message" >>"$log_file"
}

sleep_until_rate_reset() {
    local safety_seconds="$1"
    local reset_epoch
    local now_epoch
    local wait_seconds

    reset_epoch="$(gh api rate_limit --jq '.resources.core.reset // .rate.reset // 0' 2>/dev/null || echo 0)"

    if [[ -z "$reset_epoch" || "$reset_epoch" == "0" ]]; then
        wait_seconds=60
    else
        now_epoch="$(date +%s)"
        wait_seconds="$((reset_epoch - now_epoch + safety_seconds))"
        if (( wait_seconds < 1 )); then
            wait_seconds=60
        fi
    fi

    sleep "$wait_seconds"
}

is_rate_limit_error() {
    local err_file="$1"

    rg -qi "rate limit|secondary rate limit|abuse detection" "$err_file"
}

next_backoff_seconds() {
    local base="$1"
    local attempt="$2"
    local max_backoff="$3"
    local jitter=$((RANDOM % 3))
    local delay="$((base << (attempt - 1)))"

    if (( delay > max_backoff )); then
        delay="$max_backoff"
    fi

    echo "$((delay + jitter))"
}

# Usage: gh_api_with_retry <output-file> <incidents-log> <max-attempts> <base-backoff> <max-backoff> <rate-safety> <gh-api-endpoint>
gh_api_with_retry() {
    local output_file="$1"
    local incidents_log="$2"
    local max_attempts="$3"
    local base_backoff="$4"
    local max_backoff="$5"
    local rate_safety="$6"
    local endpoint="$7"

    local attempt=1
    local tmp_out
    local tmp_err
    local delay

    tmp_out="$(mktemp)"
    tmp_err="$(mktemp)"

    while (( attempt <= max_attempts )); do
        if gh api "$endpoint" >"$tmp_out" 2>"$tmp_err"; then
            mv "$tmp_out" "$output_file"
            rm -f "$tmp_err"
            return 0
        fi

        if is_rate_limit_error "$tmp_err"; then
            append_log "$incidents_log" "WARN" "rate-limit endpoint=$endpoint attempt=$attempt"
            sleep_until_rate_reset "$rate_safety"
        else
            delay="$(next_backoff_seconds "$base_backoff" "$attempt" "$max_backoff")"
            append_log "$incidents_log" "WARN" "retry endpoint=$endpoint attempt=$attempt delay=${delay}s error=$(tr '\n' ' ' <"$tmp_err" | cut -c1-400)"
            sleep "$delay"
        fi

        attempt=$((attempt + 1))
    done

    append_log "$incidents_log" "ERROR" "max-attempts endpoint=$endpoint error=$(tr '\n' ' ' <"$tmp_err" | cut -c1-500)"
    rm -f "$tmp_out" "$tmp_err"
    return 1
}

# Usage: fetch_paginated_array_with_retry <endpoint> <output-file> <incidents-log> <max-attempts> <base-backoff> <max-backoff> <rate-safety> <page-size>
fetch_paginated_array_with_retry() {
    local endpoint="$1"
    local output_file="$2"
    local incidents_log="$3"
    local max_attempts="$4"
    local base_backoff="$5"
    local max_backoff="$6"
    local rate_safety="$7"
    local page_size="$8"

    local page=1
    local page_file
    local page_endpoint
    local separator
    local page_count
    local tmp_list

    tmp_list="$(mktemp)"

    if [[ "$endpoint" == *\?* ]]; then
        separator="&"
    else
        separator="?"
    fi

    while true; do
        page_file="$(mktemp)"
        page_endpoint="${endpoint}${separator}per_page=${page_size}&page=${page}"

        if ! gh_api_with_retry "$page_file" "$incidents_log" "$max_attempts" "$base_backoff" "$max_backoff" "$rate_safety" "$page_endpoint"; then
            rm -f "$page_file" "$tmp_list"
            return 1
        fi

        page_count="$(jq 'length' "$page_file")"
        if [[ "$page_count" == "0" ]]; then
            rm -f "$page_file"
            break
        fi

        echo "$page_file" >>"$tmp_list"
        page=$((page + 1))
    done

    if [[ -s "$tmp_list" ]]; then
        # shellcheck disable=SC2046
        jq -s 'add // []' $(cat "$tmp_list") >"$output_file"
        # shellcheck disable=SC2046
        rm -f $(cat "$tmp_list")
    else
        echo '[]' >"$output_file"
    fi

    rm -f "$tmp_list"
}
