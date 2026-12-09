# Report 0135: the staging branch

Date: 2026-12-09
Branch: `chore/staging-branch` (from `origin/staging`, 71d32b7)
Outcome: DONE

## What was done
1. **Create `staging`:** skipped. The owner created and protected it at 11:21 (note N-3).
2. **CI** (`.github/workflows/ci.yml`): runs on pull requests to `staging` (as well as `main` and the two marker branches) and on pushes to `staging` and `main`. New job **`main-source`**: a pull request into `main` whose head branch isn't `staging` fails; every other run passes at once. The branch names reach the script as environment variables, never as text inside it. It is a check of its own (not part of `ci-passed`), so the owner can require it on `main`.
3. **Where work goes:** Dependabot `target-branch: staging` (all three ecosystems); `Build-SDV-All.ps1 -Base` default `origin/staging`; `CLAUDE.md` (Branches), `README.md`, `docs/OWNER-TEST-GUIDE.md` (`git checkout staging`), `docs/operations/SDV_OWNER_RUNBOOK.md` (key branch from `staging`), `docs/architecture/LOCAL-DEV-MAP.md`. New `docs/development/BRANCHES.md` with the whole model.
4. This PR goes into `staging`; then a PR `staging` → `main` carrying only this setup.
5. **Owner steps** in `~/dev/sdv/queue/OWNER-QUESTIONS-2026-12-07.md`, item 6: protecting `staging` is done; adding `main-source` to `main`'s required checks is a `gh api` command to paste. Checked at 11:40: `main` requires `ci-passed` only and is already the default branch.
6. **0130:** already merged into `main` (#120, docs only), so nothing to retarget (note N-3). 0131 (`fix/p2-p3-defects`, taken from `main` at 71d32b7, which is also `staging`'s start) goes into `staging`.

## No other product's name or behaviour in code: yes

## Commands run and results
- `main-source` logic by hand (bash, the same lines): a PR into `main` from `staging` passes; from `fix/x` fails; into `staging` passes; a push passes.
- `ci.yml` parsed as YAML: jobs `changes, backend, backend-scale, frontend, product-name-guard, sender-profile-contract, main-source, ci-passed`.
- `pwsh ./Build-SDV-All.ps1 -Quick` (the changed script, now against `origin/staging`): BUILD SUCCESS.
- `gh api …/branches/main/protection` (read only): `ci-passed` required.

## Tests
No code changed; CI runs the full set on the PR.

## Decisions taken
- `main-source` is its own job rather than a step of `ci-passed`, as the task asks ("add `main-source` to `main`'s required checks"); on `staging` pull requests it passes at once.
- The historical queue files in `docs/work/` (QUEUE-2, QUEUE-OVERNIGHT) still say `release/vero-r7`: they record past runs and were left as they are.

## Not done, and why
Nothing.

## Questions for the owner
None. The one owner step (require `main-source` on `main`) is in OWNER-QUESTIONS item 6.

0135 done
