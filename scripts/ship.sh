#!/usr/bin/env bash
# ship.sh PR BRANCH WORKTREE : merge main in, refresh visual baselines, wait CI, squash-merge, clean up.
# ROOT is the main checkout of the repository (not a worktree); temporary files go to $RIFT_TMP.
# Main's CI on the merge commit is checked in the background; its result goes to
# $RIFT_TMP/mainci-PR.status, which queue.sh reads.
set -u; PR=$1; BR=$2; WT=$3
ROOT=$(cd "$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
TMP=${RIFT_TMP:-$HOME/.cache/rift-tmp}; D=$TMP/vis-$PR; STATUS=$TMP/mainci-$PR.status
mkdir -p "$TMP"; rm -f "$STATUS"
# A recorded resolution (rerere) could replay a wrong one; each conflict is decided below.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false
# wait_for TRIES CMD... : run CMD every 15 s until it prints something; fail after TRIES tries.
wait_for() { local n=$1 out; shift; for _ in $(seq "$n"); do out=$("$@"); [ -n "$out" ] && { echo "$out"; return; }; sleep 15; done; return 1; }

cd "$WT" || exit 1; git fetch -q origin
if ! git merge -q --no-edit origin/main >/dev/null 2>&1; then
  # Captures: main's (they are regenerated below). Other files: the branch's version when
  # main's is already in the branch's own commits (main got the PR this branch was stacked
  # on as a squash); otherwise stop.
  C=""
  while read -r f; do
    case $f in *__screenshots__*) git checkout -q --theirs -- "$f"; git add -- "$f"; continue ;; esac
    M=$(git rev-parse -q --verify "origin/main:$f") &&
      git rev-list origin/main..HEAD -- "$f" | while read -r c; do git rev-parse -q --verify "$c:$f"; done | grep -qxF "$M" &&
      git checkout -q --ours -- "$f" && git add -- "$f" && { echo "$PR kept branch: $f"; continue; }
    C="$C $f"
  done < <(git diff --name-only --diff-filter=U)
  if [ -n "$C" ] || ! GIT_EDITOR=true git commit -q --no-edit; then git merge --abort; echo "$PR CONFLICTS:$C"; exit 1; fi
fi

git push -q origin "$BR"
# The captures run: its id comes in the output of `gh workflow run`; if not, the newest run
# of the branch that is not the one listed before the dispatch.
OLD=""; runs() { gh run list --workflow visual-baselines.yml --branch "$BR" --limit 1 --json databaseId --jq '.[0].databaseId' | grep -vxF "$OLD"; }
OLD=$(runs)
WR=$(gh workflow run visual-baselines.yml --ref "$BR" 2>&1) || { echo "$PR baselines not started: $WR"; exit 1; }
R=$(echo "$WR" | grep -o 'runs/[0-9]*' | head -1 | cut -d/ -f2)
[ -n "$R" ] || R=$(wait_for 120 runs) || { echo "$PR no captures run after 30 min"; exit 1; }
until [ "$(gh run view "$R" --json status --jq .status)" = completed ]; do sleep 30; done
[ "$(gh run view "$R" --json conclusion --jq .conclusion)" = success ] || { echo "$PR baselines failed $R"; exit 1; }
rm -rf "$D"; gh run download "$R" -n visual-baselines -D "$D"
CH=$(cd apps/desktop/e2e/visual/__screenshots__ && for f in $(cd "$D" && find . -name '*.png'); do cmp -s "$f" "$D/$f" || echo "$f"; done)
echo "$PR changed captures: ${CH//$'\n'/ }"
cp -r "$D"/. apps/desktop/e2e/visual/__screenshots__/; git add apps/desktop/e2e/visual/__screenshots__
git diff --cached --quiet || git commit -qm "test(visual): refresh baselines after rebase"; git push -q origin "$BR"; sleep 12

# Sometimes GitHub starts no checks for a push; an empty commit starts them again.
checks() { gh pr view "$PR" --json statusCheckRollup --jq '[.statusCheckRollup[] | select(.workflowName == "CI")] | length' | grep -vx 0; }
if ! wait_for 20 checks >/dev/null; then
  git commit -q --allow-empty -m "ci: retrigger checks" && git push -q origin "$BR"
  echo "$PR no CI checks: pushed an empty commit"; sleep 12
  wait_for 20 checks >/dev/null || { echo "$PR no CI checks after the empty commit"; exit 1; }
fi
cd "$ROOT" || exit 1; gh pr checks "$PR" --watch --interval 30 >/dev/null 2>&1
if gh pr checks "$PR" | grep -qE '\bfail\b'; then echo "$PR CI FAIL"; gh pr checks "$PR" | grep fail; exit 1; fi
gh pr merge "$PR" --squash >/dev/null 2>&1; ST=$(gh pr view "$PR" --json state --jq .state); echo "$PR $ST"
[ "$ST" = MERGED ] || { echo "$PR NOT MERGED (main moved?); worktree kept"; exit 1; }
git worktree remove --force "$WT"; git branch -D "$BR" >/dev/null 2>&1; rm -rf "$D"; git pull -q --ff-only

# Main's CI on the merge commit, in the background: queue.sh stops before the next PR if it is red.
SHA=$(gh pr view "$PR" --json mergeCommit --jq .mergeCommit.oid)
main_run() { gh run list --workflow ci.yml --branch main --commit "$SHA" --limit 1 --json databaseId --jq '.[0].databaseId'; }
( sleep 20
  if MR=$(wait_for 120 main_run); then
    until [ "$(gh run view "$MR" --json status --jq .status)" = completed ]; do sleep 30; done
    L="$PR main CI $(gh run view "$MR" --json conclusion --jq .conclusion) ($MR)"
  else L="$PR main CI missing (no run after 30 min)"; fi
  echo "$L" >"$STATUS.part" && mv "$STATUS.part" "$STATUS" ) >/dev/null 2>&1 &
echo "$PR main CI checked in background"
