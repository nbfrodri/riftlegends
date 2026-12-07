# Shared by queue.sh, ship.sh and main-ci.sh (sourced, not run).
# shellcheck shell=bash disable=SC2034 # TMP is used by the scripts that source this file.
TMP=${RIFT_TMP:-$HOME/.cache/rift-tmp}

# gh with retries: a transient network error is retried up to 5 times, 15 s apart.
# Any other error comes back at once, with gh's message on stderr.
gh() {
	local i err rc
	for i in 1 2 3 4 5; do
		{ err=$(command gh "$@" 2>&1 >&3 3>&-); rc=$?; } 3>&1
		[ "$rc" = 0 ] && break
		case $err in
		*"error connecting to"* | *"connection reset"* | *"i/o timeout"* | *"TLS handshake timeout"*) ;;
		*) break ;;
		esac
		[ "$i" -lt 5 ] && sleep 15
	done
	[ -n "$err" ] && echo "$err" >&2
	return "$rc"
}

# wait_for TRIES CMD... : run CMD every 15 s until it prints something; fail after TRIES tries.
# RIFT_WAIT_MAX_TRIES lowers TRIES (the tests use it to skip the long waits).
wait_for() {
	local n=$1 out
	[ -n "${RIFT_WAIT_MAX_TRIES:-}" ] && [ "$RIFT_WAIT_MAX_TRIES" -lt "$n" ] && n=$RIFT_WAIT_MAX_TRIES
	shift
	for _ in $(seq "$n"); do
		out=$("$@")
		[ -n "$out" ] && {
			echo "$out"
			return
		}
		sleep 15
	done
	return 1
}
