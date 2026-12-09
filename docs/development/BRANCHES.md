# Branches

The owner set this model on 2026-12-09 (task 0135): work goes from a feature branch to `staging`, where the owner tests it and every check runs, and to `main` only after the owner approves it.

| Branch | Holds | Who changes it, and how |
|---|---|---|
| `staging` | Every finished task: the integration branch. The owner tests it (`docs/OWNER-TEST-GUIDE.md`: `git checkout staging`). | A pull request from a task branch, merged on green `ci-passed`. Protected: `ci-passed` required, no force-push, no delete. |
| `main` | Only what the owner tested and approved. Release tags are on `main`. | A pull request from `staging`, opened only when the design chat says the owner approved, merged with a merge commit (never squash, never force-push). CI's `main-source` check fails a pull request into `main` from any other branch. |
| task branches | One task each, for example `fix/p2-p3-defects`. | Taken from `staging`; one pull request into `staging`. |
| `release/vero-v2`, `release/vero-r7` | Markers of earlier lines (task 0129). | Nobody: no new work, and no branch is deleted. |

## Rules

- Every task branches from the newest `staging` and goes back into `staging` through one pull request, merged on green `ci-passed`.
- If `staging` moved while a task ran, merge `staging` into the task branch and wait for CI again. Never rebase a pushed branch and never force-push.
- Two sessions may work at once: each on its own branch, the second in its own worktree (`git worktree add ../vero-second <branch>`). Neither pushes to the other's branch.
- `staging` → `main`: one pull request, opened when the design chat says the owner approved what is on `staging`. Its merge commit is what `main` gains.
- CI runs on every pull request to `staging` and `main` and on every push to them (`.github/workflows/ci.yml`). Dependabot opens its pull requests into `staging` (`.github/dependabot.yml`).
- `Build-SDV-All.ps1 -Quick` builds the modules changed since `-Base`, by default `origin/staging`.

## Checks GitHub requires

| Branch | Required checks | Set by |
|---|---|---|
| `staging` | `ci-passed` | The owner (2026-12-09 11:21) |
| `main` | `ci-passed`, `main-source` | The owner adds `main-source` (command in the queue's owner questions, task 0135) |
