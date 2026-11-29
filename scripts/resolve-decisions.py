"""Resolve conflicts in the decision log: keep main's rows and re-insert the rows
this branch added or changed, at the same position.

A fallback: `.gitattributes` merges docs/decisions/*.md with `merge=union`, so a
conflict only appears without it (for example, a merge outside git). Run it inside
the worktree, from the repository root, after a `git merge origin/main` that stopped
on those files; it takes the files as arguments, or every docs/decisions/*.md.
`norm` rewrites links to plans that moved since the branch was opened."""
import glob, re, sys
norm = lambda r: r.replace('../plans/31-', '../archive/plans/31-').replace('../archive/plans/08-', '../plans/08-')
key = lambda r: norm(r)[:90]
def fix(m):
    ours, theirs = m.group(1).splitlines(), m.group(2).splitlines()
    theirs_keys = {key(t): i for i, t in enumerate(theirs)}
    out = list(theirs)
    last = -1
    added = 0
    for o in ours:
        k = key(o)
        if k in theirs_keys:
            i = theirs_keys[k]
            if norm(o) != theirs[i]:
                print('CHANGED BY BRANCH, kept ours:', o[:70]); out[out.index(theirs[i])] = norm(o)
            last = out.index(norm(o)) if norm(o) in out else out.index(theirs[i])
        else:
            print('ADDED BY BRANCH:', o[:70]); out.insert(last + 1, norm(o)); last += 1; added += 1
    return '\n'.join(out) + '\n'
for p in sys.argv[1:] or sorted(glob.glob('docs/decisions/*.md')):
    s = open(p).read()
    s2, n = re.subn(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> origin/main\n', fix, s, flags=re.S)
    if n:
        print(p, 'blocks', n)
        open(p, 'w').write(s2)
