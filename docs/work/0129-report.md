# 0129 report: v2 becomes main; main is the integration branch; release candidate tag

Run 2026-12-09, New York. Owner, 09:19: "put this v2 into the main branch … use main branch as an integration branch".

## What was done

1. **`main` is the v2 line, with no history rewritten.** `origin/main` (6c64e6b, the old r5 screens) was already an
   ancestor of `release/vero-v2`, so `git merge -s ours origin/main` on `chore/main-is-v2` said "Already up to date" and
   made no commit: the branch was `release/vero-v2`'s head (7f29625) exactly. PR #118 into `main`, merged on green
   `ci-passed` with a merge commit (8538fc7). After the merge `git diff origin/main origin/release/vero-v2` is empty
   (checked). No force-push.
2. **`main` is the integration branch.** CI already ran on pull requests to `main` and pushes to `main`; its header now
   says `main` is the integration branch. Dependabot's three `target-branch` entries say `main`. `CLAUDE.md` (branch
   table and the branch rule), `README.md`, `docs/OWNER-TEST-GUIDE.md` (`git checkout main`),
   `docs/operations/SDV_OWNER_RUNBOOK.md`, `docs/operations/SDV_WSL_DEV_SCRIPTS.md`, and `Build-SDV-All.ps1`'s `-Base`
   default (`origin/main`; map: `LOCAL-DEV-MAP.md`). `release/vero-v2` and `release/vero-r7` stay as they are; no branch
   was deleted.
3. **Release candidate `1.0.0-rc.2`**, one commit: the ten poms, the screens' `package.json` and lock, the jar names in the
   start, stop and test scripts, `VeroVersionTest`, the release notes and `docs/RELEASE-CHECKLIST.md`. PR #119, merged on
   green `ci-passed`; the annotated tag `vero-v1.0.0-rc.2` goes on its merge commit and is pushed (the merge commit and the
   tag are in the queue's session note, written after the merge).

## Decisions taken

- **rc.2, not rc.1.** `1.0.0-rc.1` was set in 0103 on the r7 line (c9ce280); the checklist and the release notes named it,
  and the owner's tests since then ran builds that said rc.1. It was never tagged. The v2 line is different code, so it
  gets its own number: a tag `vero-v1.0.0-rc.1` would name a different build from the one the checklist describes.
- **No `-s ours` merge commit.** The task asked for `merge -s ours origin/main`; Git made none because `main` was already
  in v2's history. The result the task wanted (main's files = v2's files, main's old history kept) is the same.
- **Two pull requests**, not three: step 1 alone (so `main` equals `release/vero-v2` exactly, which the check needs), then
  the integration-branch docs and the version in one pull request, with the version in its own commit.
- The task file is committed in the second pull request, so the first one is v2's head with nothing added.

## Checks run

- `pwsh ./Build-SDV-All.ps1` on the rc.2 branch: BUILD SUCCESS, 1,056 tests, 0 failures, 72 skipped (sdv-web 916);
  jars `sdv-web-1.0.0-rc.2.jar` and `local/sdv-web-1.0.0-rc.2-local.jar`, the names the changed scripts expect (the
  scripts changed only in that name, so they were not run one by one).
- CI `ci-passed`: PR #118 green (backend 8 min 52 s); PR #119 merged only on green.
- `git diff origin/main origin/release/vero-v2` after PR #118: empty.
- `git grep 1.0.0-rc.1` outside `docs/work` and `docs/design`: only history lines (checklist row 12, release notes, the
  map's line about the 0107 fix).

## The owner's steps (open release checklist items)

These are only the owner's; they are copied to `~/dev/sdv/queue/OWNER-QUESTIONS-2026-12-07.md` as item 5.

1. **GitHub: protect `main`** (new with this task; today `main` has no protection, while `release/vero-r7` and
   `release/vero-v2` require `ci-passed`). github.com › the repository › Settings › Branches › Add branch protection rule
   (or Rules › Rulesets): branch name `main`; tick "Require status checks to pass" and add `ci-passed`; leave force pushes
   and deletions blocked. Nothing here changed it.
2. **GitHub: default branch `main`** (today `release/vero-r7`, so new pull requests and the repository page start there).
   Settings › General › Default branch › the switch icon › `main` › Update. Or in Terminal:
   `gh api -X PATCH repos/mohankandar/secure-document-vault -f default_branch=main`.
3. **VSEC-14** (checklist 1b): decide. Either "accept for 1.0.0" (the release notes' mitigation: keep the database owner
   account to a few named people, take the backups off the server), or "fix before release" (a signed, chained audit
   trail: a new task). Tell the design chat which.
4. **Vero's Vault login narrowed to Vero's address** (checklist 2b, part A), if not done yet: `docs/work/0102-report.md`,
   "Questions for the owner", step A. That text is from the Windows computer: on the Mac, `C:\dev\sdv\secrets` is
   `~/dev/sdv/secrets`, and the address is the gateway of `sdv-vault`'s Docker network
   (`docker network inspect <network> -f '{{(index .IPAM.Config 0).Gateway}}'`) instead of `172.18.0.1`.
   Part B (GitHub vulnerability alerts and automated security fixes) is **already on** (checked 2026-12-09): nothing to do.
5. **Release licence signing key** (checklist 7): `docs/operations/SDV_OWNER_RUNBOOK.md`, "Release licence keys", steps 1 to
   4 (make the key in an encrypted folder outside every repository, two offline copies, commit the public half through a
   pull request into `main`). No session sees the key.
6. **Windows as a service** (checklist 3a): on a Windows computer where you have administrator rights, install from the
   package by `docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md` and register Vero as a Windows service with recovery
   set to restart (`docs/work/0097-report.md`, "Not done").
7. **Tester instance** (checklist 4, 0089 Part B): `docs/operations/SDV_OWNER_RUNBOOK.md`, "Remote testers", steps 1 to 10
   (Cloudflare tunnel and Access; step 10 is the testers' licence). Then the design chat sets row 28 ready.
8. **Your test of rc.2 on the Mac** (checklist 5): `docs/OWNER-TEST-GUIDE.md` (now `git checkout main`); findings in
   `~/dev/sdv/queue/OWNER-TEST-NOTES.md`.
9. **The release itself**: when 1 to 8 are settled, you decide `1.0.0` (a final tag and a GitHub release are yours).

## No other product's name or behaviour in code

Nothing here adds a name; the product-name guard ran in CI on both pull requests.

0129 done
