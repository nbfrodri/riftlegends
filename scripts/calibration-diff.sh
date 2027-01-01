#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
	echo "Usage: $0 <base-ref> <ref>" >&2
	exit 2
fi

scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/calibration-cache.sh
source "$scripts/calibration-cache.sh"
report="$scripts/calibration-report.mjs"
blocks=$(node "$report" blocks "${CALIBRATION_BLOCKS-0,4000,8000}")
block_list=$(jq -r 'join(",")' <<<"$blocks")
workflow_ref=${CALIBRATION_WORKFLOW_REF:-main}
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)

base=$(calibration_sha "$1")
head=$(calibration_sha "$2")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

download_report() {
	local sha=$1 artifact run
	artifact=$(node "$report" artifact "$sha" "$block_list")
	run=$(calibration_cached_run "$artifact")
	if [[ -z $run ]]; then
		echo "Starting calibration for $sha ($block_list)" >&2
		run=$(gh api -X POST -H 'X-GitHub-Api-Version: 2026-03-10' \
			'repos/{owner}/{repo}/actions/workflows/calibrate.yml/dispatches' \
			-f ref="$workflow_ref" -f "inputs[ref]=$sha" -f "inputs[blocks]=$block_list" \
			--jq .workflow_run_id)
		[[ $run =~ ^[0-9]+$ ]] || { echo "GitHub did not return a run ID" >&2; return 1; }
		gh run watch "$run" -R "$repo" --exit-status >&2
	else
		echo "Using $artifact from run $run" >&2
	fi
	gh run download "$run" -R "$repo" -n "$artifact" -D "$tmp/$sha"
}

download_report "$base"
if [[ $base != "$head" ]]; then download_report "$head"; fi

printf '# Calibration %s → %s\n' "$base" "$head"
for block in $(jq -r '.[]' <<<"$blocks"); do
	printf '\n'
	node "$report" diff "$tmp/$base/block-$block.json" "$tmp/$head/block-$block.json"
done
# The pentakills (K18, #1378) and the coach duels (#2256) are judged on every
# block together.
printf '\n'
node "$report" together \
	"$(jq -r --arg d "$tmp/$base" 'map("\($d)/block-\(.).json") | join(",")' <<<"$blocks")" \
	"$(jq -r --arg d "$tmp/$head" 'map("\($d)/block-\(.).json") | join(",")' <<<"$blocks")"
