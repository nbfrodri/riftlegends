#!/usr/bin/env bash
# queue.sh WAIT_PID "PR BRANCH WORKTREE" ... : wait for a PID to exit (0 = none),
# then ship each PR in order; stop on the first failure.
# ship.sh checks main's CI after each merge in the background: the queue stops before the
# next PR if one came back red, and waits for all of them at the end.
# Temporary files go to $RIFT_TMP (default ~/.cache/rift-tmp).
HERE=$(cd "$(dirname "$0")" && pwd)
TMP=${RIFT_TMP:-$HOME/.cache/rift-tmp}
W=$1; shift
while [ "$W" != 0 ] && kill -0 "$W" 2>/dev/null; do sleep 30; done
# red PR... : print main's CI result of these PRs when it is known and not a success.
red() { for p in "$@"; do f=$TMP/mainci-$p.status; [ -f "$f" ] && ! grep -q ' main CI success ' "$f" && cat "$f"; done; }
DONE=()
for a in "$@"; do
  R=$(red "${DONE[@]}"); [ -n "$R" ] && { echo "$R"; echo "STOP before $a: main CI not green"; exit 1; }
  # shellcheck disable=SC2086 # "PR BRANCH WORKTREE" splits into the three arguments.
  "$HERE/ship.sh" $a || { echo "STOP at $a"; exit 1; }
  rm -rf "$TMP/vis-${a%% *}"; DONE+=("${a%% *}")
done
for p in "${DONE[@]}"; do
  until [ -f "$TMP/mainci-$p.status" ]; do sleep 30; done; cat "$TMP/mainci-$p.status"
done
[ -z "$(red "${DONE[@]}")" ] || { echo "STOP: main CI not green"; exit 1; }
echo ALL-DONE
