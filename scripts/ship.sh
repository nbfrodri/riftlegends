#!/usr/bin/env bash
# ship.sh PR BRANCH WORKTREE : merge main in, refresh visual baselines, wait CI, squash-merge, clean up.
# ROOT is the main checkout of the repository (not a worktree); temporary files go to $RIFT_TMP.
set -u; PR=$1; BR=$2; WT=$3
ROOT=$(cd "$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
TMP=${RIFT_TMP:-$HOME/.cache/rift-tmp}; D=$TMP/vis-$PR
cd $WT && git fetch -q origin
if ! git merge -q --no-edit origin/main >/dev/null 2>&1; then
  U=$(git diff --name-only --diff-filter=U); O=$(echo "$U" | grep -v __screenshots__ | grep -v '^$' || true)
  [ -n "$O" ] && { git merge --abort; echo "$PR CONFLICTS: $O"; exit 1; }
  echo "$U" | xargs git checkout --theirs -- ; git add -A; GIT_EDITOR=true git commit -q --no-edit
fi
git push -q origin $BR; gh workflow run visual-baselines.yml --ref $BR; sleep 12
R=$(gh run list --workflow visual-baselines.yml --branch $BR --limit 1 --json databaseId --jq '.[0].databaseId')
until [ "$(gh run view $R --json status --jq .status)" = completed ]; do sleep 30; done
[ "$(gh run view $R --json conclusion --jq .conclusion)" = success ] || { echo "$PR baselines failed $R"; exit 1; }
mkdir -p "$TMP"; rm -rf $D; gh run download $R -n visual-baselines -D $D
CH=$(cd apps/desktop/e2e/visual/__screenshots__ && for f in $(cd $D && find . -name '*.png'); do cmp -s "$f" "$D/$f" || echo "$f"; done)
echo "$PR changed captures: $(echo $CH)"
cp -r $D/. apps/desktop/e2e/visual/__screenshots__/; git add apps/desktop/e2e/visual/__screenshots__
git diff --cached --quiet || git commit -qm "test(visual): refresh baselines after rebase"; git push -q origin $BR; sleep 12
cd $ROOT; gh pr checks $PR --watch --interval 30 >/dev/null 2>&1
if gh pr checks $PR | grep -qE '\bfail\b'; then echo "$PR CI FAIL"; gh pr checks $PR | grep fail; exit 1; fi
gh pr merge $PR --squash >/dev/null 2>&1; ST=$(gh pr view $PR --json state --jq .state); echo "$PR $ST"
[ "$ST" = MERGED ] || { echo "$PR NOT MERGED (main moved?); worktree kept"; exit 1; }
git worktree remove --force $WT; git branch -D $BR >/dev/null 2>&1; rm -rf $D; git pull -q --ff-only
# Check the CI that main runs on the merge commit; stop the queue if it fails.
SHA=$(gh pr view $PR --json mergeCommit --jq .mergeCommit.oid); sleep 20
MR=$(gh run list --workflow ci.yml --branch main --commit $SHA --limit 1 --json databaseId --jq '.[0].databaseId')
until [ "$(gh run view $MR --json status --jq .status)" = completed ]; do sleep 30; done
MC=$(gh run view $MR --json conclusion --jq .conclusion); echo "$PR main CI $MC ($MR)"
[ "$MC" = success ] || exit 1
