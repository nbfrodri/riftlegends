#!/usr/bin/env bash
# main-ci.sh PR SHA : wait for main's CI run on the merge commit SHA and write its result to
# $RIFT_TMP/mainci-PR.status, which queue.sh reads. ship.sh starts it detached (its own
# session), so it finishes even if the queue stops or is killed.
set -u; PR=$1; SHA=$2
# shellcheck source=scripts/queue-lib.sh
. "$(dirname "$0")/queue-lib.sh"
STATUS=$TMP/mainci-$PR.status
main_run() { gh run list --workflow ci.yml --branch main --commit "$SHA" --limit 1 --json databaseId --jq '.[0].databaseId'; }
finished() { [ "$(gh run view "$MR" --json status --jq .status)" = completed ] && echo y; }
sleep 20
if ! MR=$(wait_for 120 main_run); then L="$PR main CI missing (no run after 30 min)"
elif ! wait_for 1440 finished >/dev/null; then L="$PR main CI missing (run $MR not finished after 6 h)"
else L="$PR main CI $(gh run view "$MR" --json conclusion --jq .conclusion) ($MR)"; fi
echo "$L" >"$STATUS.part" && mv "$STATUS.part" "$STATUS"
