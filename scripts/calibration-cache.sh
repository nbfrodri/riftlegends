#!/usr/bin/env bash

calibration_sha() {
	local encoded
	encoded=$(jq -nr --arg ref "$1" '$ref | @uri') || return
	gh api "repos/{owner}/{repo}/commits/$encoded" --jq .sha
}

calibration_cached_run() {
	local runs run path current_format
	runs=$(gh api --paginate --method GET 'repos/{owner}/{repo}/actions/artifacts' \
		-f name="$1" -F per_page=100 \
		--jq '.artifacts[] | select(.expired == false) | .workflow_run.id') || return
	for run in $runs; do
		path=$(gh api "repos/{owner}/{repo}/actions/runs/$run" --jq .path) || return
		if [[ ${path%@*} != .github/workflows/calibrate.yml ]]; then continue; fi
		# Early verification runs lack the paired K9 rows.
		current_format=$(gh api --paginate "repos/{owner}/{repo}/actions/runs/$run/artifacts?per_page=100" \
			--jq '.artifacts[] | select(.expired == false and (.name | startswith("calibration-block-v2-"))) | .id') || return
		if [[ -n $current_format ]]; then
			printf '%s\n' "$run"
			return
		fi
	done
}
