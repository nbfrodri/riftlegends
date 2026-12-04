#!/usr/bin/env bash
# Fake `gh` for the queue tests. It answers only the calls ship.sh makes and
# reads its answers from files in $FAKE:
#   dispatch.out          what `gh workflow run` prints
#   vis.seq / ci.seq      ids `gh run list` returns for the captures run and
#                         main's CI, one line per call (an empty line: none yet);
#                         the last line repeats
#   checks.seq            CI checks the PR reports, one line per call (default 1)
#   conclusion.ID         a run's conclusion (default success)
# Every call is appended to $FAKE/calls.log.
set -u
echo "$*" >>"$FAKE/calls.log"
pop() {
	local f=$FAKE/$1.seq
	[ -f "$f" ] || { echo "${2:-}"; return; }
	head -n1 "$f"
	[ "$(wc -l <"$f")" -gt 1 ] && sed -i 1d "$f"
	return 0
}
args=" $* "
case "$1 $2" in
"workflow run") cat "$FAKE/dispatch.out" 2>/dev/null || echo "Created workflow_dispatch event" ;;
"run list")
	case $args in
	*" visual-baselines.yml "*) pop vis ;;
	*" ci.yml "*) pop ci ;;
	esac
	;;
"run view")
	# Like the real gh, a missing id is an error.
	[[ ${3:-} =~ ^[0-9]+$ ]] || { echo "run id required" >&2; exit 1; }
	case $args in
	*" status "* | *".status "*) echo completed ;;
	*) cat "$FAKE/conclusion.$3" 2>/dev/null || echo success ;;
	esac
	;;
"run download")
	while [ $# -gt 0 ] && [ "$1" != -D ]; do shift; done
	mkdir -p "$2"
	;;
"pr view")
	case $args in
	*statusCheckRollup*) pop checks 1 ;;
	*mergeCommit*) echo 0123456789abcdef ;;
	*) echo MERGED ;;
	esac
	;;
"pr checks") printf 'verify\tpass\n' ;;
"pr merge") ;;
*) echo "fake gh: unexpected call: $*" >&2; exit 2 ;;
esac
