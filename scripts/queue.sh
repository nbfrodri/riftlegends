#!/usr/bin/env bash
# queue.sh WAIT_PID "PR BRANCH WORKTREE" ... : wait for a PID to exit (0 = none),
# then ship each PR in order; stop on the first failure.
# ship.sh checks main's CI after each merge in the background: the queue stops before the
# next PR if one came back red, and waits for all of them at the end. It also stops if the
# last finished CI run on main is red (a check from an earlier queue, or anyone's push).
# A PR already in main (ship.sh exit 3) is skipped.
# Temporary files go to $RIFT_TMP (default ~/.cache/rift-tmp).
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/queue-lib.sh
. "$HERE/queue-lib.sh"
W=$1; shift
while [ "$W" != 0 ] && kill -0 "$W" 2>/dev/null; do sleep 30; done
# red PR... : print main's CI result of these PRs when it is known and not a success.
red() { for p in "$@"; do f=$TMP/mainci-$p.status; [ -f "$f" ] && ! grep -q ' main CI success ' "$f" && cat "$f"; done; }
# main_red : main's last finished CI run (cancelled ones aside), if it is not a success.
main_red() {
  gh run list --workflow ci.yml --branch main --status completed --limit 5 --json conclusion,databaseId \
    --jq '[.[] | select(.conclusion != "cancelled")][0] | select(.conclusion != "success") | "main CI \(.conclusion) (\(.databaseId))"'
}
DONE=()
for a in "$@"; do
  R=$(red "${DONE[@]}"); [ -n "$R" ] && { echo "$R"; echo "STOP before $a: main CI not green"; exit 1; }
  R=$(main_red) || { echo "STOP before $a: cannot check main CI"; exit 1; }
  [ -n "$R" ] && { echo "STOP before $a: $R"; exit 1; }
  # shellcheck disable=SC2086 # "PR BRANCH WORKTREE" splits into the three arguments.
  "$HERE/ship.sh" $a; S=$?
  [ "$S" = 3 ] && continue
  [ "$S" = 0 ] || { echo "STOP at $a"; exit 1; }
  rm -rf "$TMP/vis-${a%% *}"; DONE+=("${a%% *}")
done
for p in "${DONE[@]}"; do
  until [ -f "$TMP/mainci-$p.status" ]; do sleep 30; done; cat "$TMP/mainci-$p.status"
done
[ -z "$(red "${DONE[@]}")" ] || { echo "STOP: main CI not green"; exit 1; }
echo ALL-DONE
