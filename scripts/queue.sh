#!/usr/bin/env bash
# queue.sh WAIT_PID "PR BRANCH WORKTREE" ... : wait for a PID to exit (0 = none),
# then ship each PR in order; stop on the first failure.
# Temporary files go to $RIFT_TMP (default ~/.cache/rift-tmp).
HERE=$(cd "$(dirname "$0")" && pwd)
TMP=${RIFT_TMP:-$HOME/.cache/rift-tmp}
W=$1; shift
while [ "$W" != 0 ] && kill -0 "$W" 2>/dev/null; do sleep 30; done
for a in "$@"; do
  "$HERE/ship.sh" $a || { echo "STOP at $a"; exit 1; }
  rm -rf "$TMP/vis-${a%% *}"
done
echo ALL-DONE
