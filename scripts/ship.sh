#!/usr/bin/env bash
# ship.sh PR BRANCH WORKTREE : merge main in, refresh visual baselines, wait CI, squash-merge, clean up.
# ROOT is the main checkout of the repository (not a worktree); temporary files go to $RIFT_TMP.
# Main's CI on the merge commit is checked by main-ci.sh, detached; its result goes to
# $RIFT_TMP/mainci-PR.status, which queue.sh reads. Exit 3: the PR is already in main.
set -u; PR=$1; BR=$2; WT=$3
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/queue-lib.sh
. "$HERE/queue-lib.sh"
ROOT=$(cd "$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
D=$TMP/vis-$PR; STATUS=$TMP/mainci-$PR.status; HEADS=$TMP/merged-heads
mkdir -p "$TMP"; rm -f "$STATUS"; touch "$HEADS"
# The command that checks the decision log after a merge (merge=union can repeat a row).
CHECK=${RIFT_DECISIONS_CHECK:-mise exec -- pnpm exec vitest run packages/ui-kit/test/decision-log.test.ts}
# A recorded resolution (rerere) could replay a wrong one; each conflict is decided below.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=rerere.enabled GIT_CONFIG_VALUE_0=false

# merge_in REF : merge REF into the branch, resolving the conflicts the queue can decide.
merge_in() {
  local ref=$1 f m C=""
  git merge -q --no-edit "$ref" >/dev/null 2>&1 && return
  while read -r f; do
    case $f in
      # Captures: REF's (they are regenerated below).
      *__screenshots__*) git checkout -q --theirs -- "$f"; git add -- "$f"; continue ;;
      # Catalogs: the keys of both sides; stop if one key got two different texts.
      packages/i18n/locales/*.json)
        m=$(mktemp -d)
        git show ":1:$f" >"$m/base" 2>/dev/null; git show ":2:$f" >"$m/ours"; git show ":3:$f" >"$m/theirs"
        node "$HERE/merge-locale.mjs" "$m/base" "$m/ours" "$m/theirs" "$f" 2>/dev/null &&
          git add -- "$f" && { rm -rf "$m"; echo "$PR joined keys: $f"; continue; }
        rm -rf "$m" ;;
    esac
    # Other files: the branch's version when REF's is already in the branch's own commits
    # (main got the PR this branch was stacked on as a squash); otherwise stop.
    M=$(git rev-parse -q --verify "$ref:$f") &&
      git rev-list "$ref..HEAD" -- "$f" | while read -r c; do git rev-parse -q --verify "$c:$f"; done | grep -qxF "$M" &&
      git checkout -q --ours -- "$f" && git add -- "$f" && { echo "$PR kept branch: $f"; continue; }
    C="$C $f"
  done < <(git diff --name-only --diff-filter=U)
  if [ -n "$C" ] || ! GIT_EDITOR=true git commit -q --no-edit; then git merge --abort; echo "$PR CONFLICTS:$C"; return 1; fi
}

cd "$WT" || exit 1; git fetch -q origin; START=$(git rev-parse HEAD)
# Stacked branch: first the final heads of the PRs below it that the queue already merged
# (one whose history the branch shares beyond main), so their squashes in main do not
# conflict with the older commits of the stack. Then main.
while read -r H <&4; do
  if git cat-file -e "$H^{commit}" 2>/dev/null && ! git merge-base --is-ancestor "$H" HEAD &&
    B=$(git merge-base HEAD "$H") && ! git merge-base --is-ancestor "$B" origin/main; then
    merge_in "$H" || exit 1
  fi
done 4<"$HEADS"
merge_in origin/main || exit 1
if ! git diff --quiet "$START" HEAD -- docs/decisions; then
  # merge=union keeps both copies of a row that both sides hold (#1460): drop the later one.
  # Two different texts for one row: nothing changes and a human picks one.
  node "$HERE/dedupe-decisions.mjs" docs/decisions/*.md >"$TMP/dedupe-$PR.log" 2>&1 ||
    { echo "$PR decision rows differ (merge kept in the worktree, not pushed): $TMP/dedupe-$PR.log"; exit 1; }
  if ! git diff --quiet -- docs/decisions; then
    git add docs/decisions && git commit -qm "docs(decisions): drop rows repeated by the union merge" &&
      echo "$PR dropped repeated decision rows: $TMP/dedupe-$PR.log"
  fi
  bash -c "$CHECK" >"$TMP/decisions-$PR.log" 2>&1 ||
    { echo "$PR decision log check failed (merge kept in the worktree, not pushed): $TMP/decisions-$PR.log"; exit 1; }
fi
# Nothing to add: main already has the branch's changes (merged under another PR).
git diff --quiet origin/main HEAD && { echo "$PR already in main: nothing to merge, close it"; exit 3; }

push_branch() {
  git push -q origin "$BR" || { echo "$PR push failed: $BR"; exit 1; }
}
push_branch
# The captures run: its id comes in the output of `gh workflow run`; if not, the newest run
# of the branch that is not the one listed before the dispatch.
OLD=""; runs() { gh run list --workflow visual-baselines.yml --branch "$BR" --limit 1 --json databaseId --jq '.[0].databaseId' | grep -vxF "$OLD"; }
OLD=$(runs)
WR=$(gh workflow run visual-baselines.yml --ref "$BR" 2>&1) || { echo "$PR baselines not started: $WR"; exit 1; }
R=$(echo "$WR" | grep -o 'runs/[0-9]*' | head -1 | cut -d/ -f2)
[ -n "$R" ] || R=$(wait_for 120 runs) || { echo "$PR no captures run after 30 min"; exit 1; }
until [ "$(gh run view "$R" --json status --jq .status)" = completed ]; do sleep 30; done
[ "$(gh run view "$R" --json conclusion --jq .conclusion)" = success ] || { echo "$PR baselines failed $R"; exit 1; }
rm -rf "$D" || exit 1
gh run download "$R" -n visual-baselines -D "$D" || { echo "$PR download failed $R"; exit 1; }
shots=apps/desktop/e2e/visual/__screenshots__
shopt -s globstar nullglob
changed=()
found=false
for f in "$D"/**/*.png; do
  [ -f "$f" ] && [ -s "$f" ] && [ ! -L "$f" ] || continue
  found=true
  path=${f#"$D"/}
  cmp -s "$shots/$path" "$f" || changed+=("$path")
done
shopt -u globstar nullglob
[ "$found" = true ] || { echo "$PR no captures downloaded $R"; exit 1; }
echo "$PR changed captures: ${changed[*]}"
cp -r "$D"/. "$shots"/ && git add "$shots" || exit 1
git diff --cached --quiet || git commit -qm "test(visual): refresh baselines after rebase" || exit 1
push_branch
sleep 12

# Sometimes GitHub starts no checks for a push; an empty commit starts them again.
checks() { gh pr view "$PR" --json statusCheckRollup --jq '[.statusCheckRollup[] | select(.workflowName == "CI")] | length' | grep -vx 0; }
if ! wait_for 20 checks >/dev/null; then
  git commit -q --allow-empty -m "ci: retrigger checks" || exit 1
  push_branch
  echo "$PR no CI checks: pushed an empty commit"; sleep 12
  wait_for 20 checks >/dev/null || { echo "$PR no CI checks after the empty commit"; exit 1; }
fi
cd "$ROOT" || exit 1; gh pr checks "$PR" --watch --interval 30 >/dev/null 2>&1
if gh pr checks "$PR" | grep -qE '\bfail\b'; then echo "$PR CI FAIL"; gh pr checks "$PR" | grep fail; exit 1; fi
gh pr merge "$PR" --squash >/dev/null 2>&1; ST=$(gh pr view "$PR" --json state --jq .state); echo "$PR $ST"
[ "$ST" = MERGED ] || { echo "$PR NOT MERGED (main moved?); worktree kept"; exit 1; }
git -C "$WT" rev-parse HEAD >>"$HEADS"; git worktree remove --force "$WT"; git branch -D "$BR" >/dev/null 2>&1; rm -rf "$D"; git pull -q --ff-only

# Main's CI on the merge commit, detached: queue.sh stops before the next PR if it is red.
SHA=$(gh pr view "$PR" --json mergeCommit --jq .mergeCommit.oid)
if command -v setsid >/dev/null; then DETACH="setsid"; else DETACH="nohup"; fi
$DETACH bash "$HERE/main-ci.sh" "$PR" "$SHA" >/dev/null 2>&1 </dev/null &
echo "$PR main CI checked in background"
