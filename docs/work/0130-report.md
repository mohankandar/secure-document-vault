# 0130 report: P1 defects (data integrity, audit, compliance)

Branch `fix/p1-defects` from `main` at 91fb705 (after 0129). Run 2026-12-09, New York. The list is copied to
`docs/work/0130-defects.md`.

## Outcome

Every P1 item had already been fixed: tasks 0107 (PR #93) and 0108 (PR #94), on `release/vero-r7` before the v2 work,
and carried into `main` through `release/vero-v2`. Each fix was checked against today's code (file:line below), and every
fix commit is an ancestor of `main`. The tests those tasks added passed on `main`'s tree in CI run 48329032848 (PR #119's
merge, the commit `main` is at now), including the PostgreSQL ones. Where v2 rebuilt a screen (#1, #26, #7), the v2 screen
was checked too. No code changed, so there are no new tests, no changeset and no map change: the maps already say these
items are fixed.

| # | Confirmed? | Fixed in commit | Where today (`main`, 91fb705) | Test (CI run 48329032848) |
|---|---|---|---|---|
| #20 redaction reason lost | Yes (0107 item 1) | `a3e94fe` (changeset 053, `document_redaction_history`) | `CorrectiveRedactionService.java:464` writes the history row before the pending row goes | `HeldRedactionPostgresTest` 1/1 |
| #37 / DOC-004 role capabilities save | Yes (0107 item 2) | `96c3615` | `RoleCapabilityAdminController.java:43` (one `TransactionTemplate`), `:56` (`SDV-ROL-007`) | `RoleSeparationAdminTest` 6/6 |
| #39 first start half done | Yes (0107 item 3) | `5e59d92` | `FirstStart.java:147` (a retry completes it when the activation already committed) | `FirstStartTest` 6/6 |
| #1 "Save as paused" | Yes (0107 item 4) | `6131341` | v2 screen `Integrations.tsx:262` sends `status` and limits in the one create call | `SourceCreateStatusTest` 3/3 |
| #24 expired request blocks a new one | Yes (0107 item 5) | `24301f5` | `AccessRequestService.java:190`, `:204`, `:219` (`expireDue` first) | `AccessRequestApprovalsTest` 14/14, `SensitivityLevelChangeTest` 10/10, `RestrictionsPostgresTest` 1/1 |
| #29 refused erase stays `RETENTION_DELETING` | Yes (0107 item 6) | `39c81df` | `RetentionDeletionService.java:145`, `JdbcRetentionRepository.java:222` (`releaseRefusedClaim`) | `RetentionLegalHoldTest` 4/4, `LegalHoldPostgresTest` 2/2 |
| #11 tag already there still audited | Yes (0107 item 7) | `bbfb530` | `JdbcDocumentActionRepository.java:46` (`on conflict … do nothing`) | `DocumentTagAddedOnceTest` 1/1 |
| #14 search event without level | Yes (0107 item 8) | `6ad4fb2` | `DocumentViewerService.java:574-579` (`levelDetail` and roles) | `DocumentViewerServicePageViewTest` 10/10 |
| #42 seats across instances | Yes (0108 item 1); no design decision was needed | `88c6af6` (changeset 054, `usage_active_seats`) | `ActiveSeats.java:43-50` | `ActiveSeatsPostgresTest` 1/1, `UsageSeatPeakTest` 1/1 |
| #26 retention rule overwritten | Yes (0107 item 9) | `1102c52` | `RetentionPolicyService.java:111` (`SDV-RET-004`); v2 screen `KeepingDocuments.tsx:57` sends `policy.version`, `:62` shows the notice | `RetentionPolicyVersionAndLimitTest` 7/7 |
| DOC-005 retention days without a limit | Yes (0107 item 10) | `1102c52` | `RetentionPolicyService.java:71`, `:108` (`MAX_RETENTION_DAYS = 36_500`) | same class |
| #7 quarantine lists cut at 200 | Yes (0108 item 3) | `d074a4b` | `QuarantineService.java:117`, `:432` (50 a page, visibility in the query) | `QuarantineServiceTest` 28/28, `QuarantinePostgresTest` 3/3 |
| #15 left-over files | Yes (0108 item 2) | `95a3020` | `LeftoverFilesJob.java` (daily, behind `WorkGate`) | `LeftoverFilesJobTest` 3/3, `LocalFilesystemLeftoversTest` 2/2, `LeftoverFilesPostgresTest` 1/1 |
| #30 `TechnicalWatch` ignores `WorkGate` | Yes (0108 item 4) | `f390b59` | `TechnicalWatch.java:51`, `:59` (the gate) | `TechnicalWatchTest` 3/3 |
| #43 stuck documents counted twice | **Not a defect** (0108 item 5) | `ee5c411` (map corrected) | `007-permanent-corrective-redaction.sql:49`: unique (`tenant_id`, `document_id`), so one row per document | none possible: the database refuses a second row |

## Decisions taken

- **No new tests.** The task asks for a fix with a test, or "already fixed by <task/commit>". All 15 are the second kind,
  and each already has its test (the table's last column), passing on `main`.
- **Tests proved through CI, not again locally.** CI's run on PR #119 built the same tree `main` is at now and ran all of
  them, the PostgreSQL ones included (a local build skips those). The local full build on that tree, in 0129, also passed
  (1,056 tests, 0 failures).

## Checks run

- `git merge-base --is-ancestor <commit> origin/main` for the 14 fix commits: all in `main`.
- `git grep` at `main` for each fix (the "Where today" column).
- The CI log of run 48329032848 for each test class (the last column).
- The maps: no open point in `docs/architecture/` names any of these items.

## No other product's name or behaviour in code

No code changed.

0130 done
