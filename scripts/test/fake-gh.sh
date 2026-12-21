#!/usr/bin/env bash
# Fake `gh` for the queue tests. It answers only the calls ship.sh makes and
# reads its answers from files in $FAKE:
#   dispatch.out          what `gh workflow run` prints
#   vis.seq / ci.seq      ids `gh run list` returns for the captures run and
#                         main's CI, one line per call (an empty line: none yet);
#                         the last line repeats
#   checks.seq            CI checks the PR reports, one line per call (default 1)
#   conclusion.ID         a run's conclusion (default success)
#   status.ID             a run's status (default completed)
#   main.red              what queue.sh's query for main's last CI run prints
#                         (default nothing: main is green)
#   netfail               how many calls fail first with a network error
# Every call is appended to $FAKE/calls.log.
set -u
echo "$*" >>"$FAKE/calls.log"
if [ "$(cat "$FAKE/netfail" 2>/dev/null || echo 0)" -gt 0 ]; then
	echo $(($(cat "$FAKE/netfail") - 1)) >"$FAKE/netfail"
	echo "error connecting to api.github.com" >&2
	exit 1
fi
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
	*" completed "*) if [ -f "$FAKE/main.red" ]; then cat "$FAKE/main.red"; fi ;;
	*" ci.yml "*) pop ci ;;
	esac
	;;
"run view")
	# Like the real gh, a missing id is an error.
	[[ ${3:-} =~ ^[0-9]+$ ]] || { echo "run id required" >&2; exit 1; }
	case $args in
	*" status "* | *".status "*) cat "$FAKE/status.$3" 2>/dev/null || echo completed ;;
	*) cat "$FAKE/conclusion.$3" 2>/dev/null || echo success ;;
	esac
	;;
"run download")
	while [ $# -gt 0 ] && [ "$1" != -D ]; do shift; done
	mkdir -p "$2" || exit 1
	[ -f "$FAKE/empty" ] && exit 0
	printf 'capture\n' >"$2/new.png" || exit 1
	if [ -f "$FAKE/failed" ]; then exit 1; fi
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
