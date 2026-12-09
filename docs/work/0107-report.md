# 0107 report: P1 fixes, part 1 (data integrity and audit)

Branch `fix/p1-integrity` from `release/vero-r7` at `5c990ca` (after 0106 and 27g2). The task file was committed first (`d91efa7`). Each item was planned from its area map in `docs/architecture/`; the code was opened only for the lines changed. All eleven defects were real.

## Per item

| # | Plan check (at the start commit) | What changed | Tests added and run | Commit |
|---|---|---|---|---|
| 1 (#20) | Real. `CorrectiveRedactionService.java:577` said the reason "stays in `document_redaction_operations`", but `deletePending` (line 464) deletes that row on success. | New changeset **053**: table `document_redaction_history` (operation id, entity, document, who, reason, regions, request hash, approval request, completed at). It is append-only: triggers refuse UPDATE and TRUNCATE, and DELETE is allowed only once the document is `EXPIRED_DELETED`. `finalizeTransaction` writes the row in the same transaction, before the pending row is deleted. `JdbcEraseRepository.eraseContent` deletes the history after marking the document erased. No screen shows a redaction's reason yet; the row is there for support and audits. **Found by the redaction tour step:** the record's document list marked a document "redacted" from the pending row, which is deleted on success, so the mark never showed (since the first commit). `JdbcBusinessRecordRepository.findAvailableDocuments` now reads `document_redaction_history`. | `HeldRedactionPostgresTest`: history row written with reason, regions, who and when; UPDATE, TRUNCATE and early DELETE refused; erase removes it (step 8); the document list marks the corrected document redacted and an uncorrected one not. Schema check: 053 applied, table, triggers and column present. Tour: "Document Steward redaction end to end" passes. | `a3e94fe`, `6b7845c` |
| 2 (#37, VERO-DOC-004) | Real. `RoleCapabilityAdminController.java:63`: each role's `replace` and the audit ran without a transaction. Line 49: no `roles` or an unknown role gave a generic `BAD_REQUEST`. | All roles' `replace` calls and `ROLE_CAPABILITIES_UPDATED` now run in one `TransactionTemplate`. New code **`SDV-ROL-007`** for no roles or an unknown role. | `RoleSeparationAdminTest` (6): a failure on the second role rolls back, gives 503 `SDV-SYS-014` and writes no success event; ROL-007 for both cases. | `96c3615` |
| 3 (#39) | Real. `FirstStart.java:134`: platform-core's activation commits, then `createEntity` and the audit ran in separate steps. | Vero's part (`createEntity`, the copied refusals, `ENTITY_ACTIVATED`) is one transaction. If it fails after platform-core committed, the IT Admin can open first start again for that slot only: platform ACTIVE and no `tenants` row. `activate` then completes it (`ALREADY_ACTIVATED` accepted; the audit says `"completed":true`). | `FirstStartTest` and the entity tests (22), including `verosPartIsAllOrNothingAndARetryCompletesItAfterTheActivationCommitted`. | `5e59d92` |
| 4 (#1) | Real. `Integrations.tsx:260` created the system `ACTIVE`, then paused it with a second call. | `POST /api/v1/admin/ingestion-sources` takes an optional `status` (null means `ACTIVE`, so the old shape still works). The screen sends status and limits in the one create call. | `SourceCreateStatusTest` (3) plus the source tests (5 in all); frontend typecheck. | `6131341` |
| 5 (#24, #23) | Real. `AccessRequestService.java:165/198/212` didn't run `expireDue` first. `JdbcRestrictionsRepository.java:114` counted `PENDING` without `expires_at`. | `expireDue` at the start of `requestPrintOrDownload`, `requestLowerDocument` and `requestLowerRecord`. The Restrictions count adds `expires_at > current_timestamp`. | `SensitivityLevelChangeTest`, `AccessRequestApprovalsTest` (an overdue request no longer blocks a new one); `RestrictionsPostgresTest` (an overdue row isn't counted). 30 tests. | `24301f5` |
| 6 (#29) | Real. `RetentionDeletionService.java:94`: a refused erase left the document `RETENTION_DELETING`. | The claim keeps the earlier status in `documents.retention_previous_status` (changeset 053; a re-claim keeps the first one). A refused erase (`EraseFailed.refused()`) puts it back in a transaction (`releaseRefusedClaim`). Erase clears the column. | `RetentionLegalHoldTest.aRefusedEraseReleasesTheClaimAndOtherFailuresKeepIt`; `LegalHoldPostgresTest` step 2b. 14 retention tests. | `39c81df` |
| 7 (#11) | Real. `DocumentActionService.java:71` wrote `DOCUMENT_TAG_ADDED` although `JdbcDocumentActionRepository.java:45` (`on conflict do update`) only returned the existing tag. | `on conflict do nothing`, and the repository tells whether the tag was new. No event when it wasn't. | `DocumentTagAddedOnceTest` (new); `DocumentLevelEnforcementTest`'s stub adjusted to the new return type. 7 tests. | `bbfb530` |
| 8 (#14) | Real. `DocumentViewerService.java:529`: the search event had no `sensitivityLevel` and no roles. | The search event carries `sensitivityLevel` and `roles` from the same `Viewable` as the opening. The unused `requireAvailableDocument` was removed. | `DocumentViewerServicePageViewTest.previewsAreRecordedOncePerViewingAndASearchNamesItsViewing`: the search event's `sensitivityLevel` and `roles` equal those of `DOCUMENT_VIEW_OPENED`. Those are the keys the audit's level filter reads (`JdbcOperationalRepository.java:83`, `coalesce(safe_details->>'sensitivityLevel', …)`); that SQL is already covered by `AuditLevelFilterTest` and `JdbcAuditActionFilterSqlTest`. No separate Postgres run of the filter with a search event. 19 viewer tests. | `6ad4fb2` |
| 9 (#26) | Real. `KeepingDocuments.tsx:82` compared versions on the screen only; the PUT replaced whatever rule was current. | The PUT carries `expectedVersion`. In the transaction, if the current version differs, the answer is **`SDV-RET-004`** (409). Two saves at once: the second insert hits the unique (`tenant_id`, `version`) and is also answered `SDV-RET-004`. The screen sends `policy.version` and shows its "The rule changed while you were editing" notice on RET-004. `Test-SDV-ControlledActions-B-Units17-18.ps1` sends the version it reads. | `RetentionPolicyVersionAndLimitTest` (7): stale version refused with nothing written; duplicate key answered RET-004; a missing version refused (RET-001). `RetentionPolicyCreatorNameTest` updated to pass the version (4). Frontend typecheck and `npm test` (106). | `1102c52` |
| 10 (VERO-DOC-005, #25) | Real. `RetentionPolicyService.java:61/67`: no maximum, and refusals were `IllegalArgumentException` (`BAD_REQUEST`). | Days must be 1 to 36,500 (`MAX_RETENTION_DAYS`) or forever. A name over 200 or a description over 1,000 characters is refused too. All give **`SDV-RET-001`** (400). | Same class: 36,500 accepted, 36,501, 0 and -1 refused; forever accepted; name and description limits. | `1102c52` |
| 11 (#47) | Real. `Stop-SDV-OwnerTest.ps1:15` looked for `sdv-web-0.1.0-SNAPSHOT-local.jar`. | Matches `sdv-web-.*-local\.jar`. `grep` for `0\.1\.0-SNAPSHOT` in the scripts finds nothing else. | Pattern checked with `pwsh` against today's local jar (match), a future version (match), the release jar (no match) and `npm run dev` (no match); the script parses. Not run against a live owner test (task rule: don't stop the owner's test). | `d86ce07` |

## New things

- **Changeset 053** `053-redaction-history`: table `document_redaction_history` and column `documents.retention_previous_status`. Checksum added to `changeset-checksums.txt`. `Test-SDV-SchemaUpgrade.ps1` checks it: `-From 053` is allowed; table, three triggers, TRUNCATE refused, column empty for older documents; reviewable SQL. The new table is also kept out of the "other tables unchanged" fingerprint, like `first_start_attempts`. The app user keeps DELETE on the table through the install's default privileges, which the erase needs; the triggers decide when it is allowed. `Test-SDV-CleanInstall.ps1` counts changesets itself, so it needed no change.
- **Error codes:** `SDV-ROL-007`, `SDV-RET-001` and `SDV-RET-004`, in `SdvErrorCode`, `docs/api/error-codes.md` (`ErrorCodesDocumentedTest` passes) and `OPERATIONS-MAP.md`.
- **Audit actions:** none new.

## Maps updated (same branch)

- `DATA-MAP.md`: changeset 053 and the new table section; the `documents` column; the erase and claim writes; the tag insert; the rule version check.
- `OPERATIONS-MAP.md`: the three codes.
- `AUDIT-MAP.md`: a rule row for the search level, the tag-once behaviour, where a redaction's reason lives, and the role save transaction.
- `API-MAP.md`, `SECURITY-MAP.md`: role save. `ENTITIES-LICENSING-MAP.md`: first start repair. `INGESTION-MAP.md`: create with status. `APPROVALS-MAP.md`, `SENSITIVITY-REDACTION-MAP.md`: expire and count, redaction history. `HOLDS-RETENTION-ERASE-MAP.md`: release of a refused claim, the version check and the maximum. `DOCUMENTS-STORAGE-MAP.md`: tag and search. `LOCAL-DEV-MAP.md`, `SETUP-INSTALL-MAP.md`, `README.md`: changesets up to 053, script fix.
- The open points these items close are marked "fixed" (or "partly fixed") with the item, not deleted.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 440 of 440 files mapped.

## Decisions taken (owner not asked, per the queue rule)

- **Item 6:** claims made before 053 have no earlier status, so a refused erase leaves them `RETENTION_DELETING` as before. The next due run claims them again after 10 minutes and records the status from then on.
- **Item 3:** only the first-start screen gets the repair. `EntityActivationController` (adding a later entity) still runs `createEntity` and its audit after platform-core commits. It can repair a missing `tenants` row, not a missing audit event. It is left open in `ENTITIES-LICENSING-MAP.md` ("partly fixed").
- **Item 2:** `SDV-ROL-007` covers this controller only. `StorageAdminController` and `CaseFieldController` still answer `BAD_REQUEST` for the same kind of input, as noted in `API-MAP.md`.
- **Item 9:** a missing `expectedVersion` is refused (`SDV-RET-001`), not treated as "any". The only callers are the screen and the controlled-actions script, both updated.

## Checks run

From `backend/`: `mvn -pl sdv-web -am test -Dlicence.build=development -Dtest=<classes> -Dsurefire.failIfNoSpecifiedTests=false`, per item as listed above, all passing. Then `ChangesetChecksumBaselineTest` and `ErrorCodesDocumentedTest`, both passing.

From `frontend/sdv-ui/`: `npm run typecheck` clean; `npm test` 17 files, 106 tests passed.

`pwsh ./Test-SDV-SchemaUpgrade.ps1` (scratch database `sdv_schema_test`, default `-From 052`, so 052 and 053 are applied): PASS in 941 s (step 4f, the PostgreSQL-only tests, 911 s; the touched `HeldRedactionPostgresTest`, `LegalHoldPostgresTest` and `RestrictionsPostgresTest` ran, not skipped). After the redacted-mark fix: PASS again in 416 s (4f 395 s). The first run stopped at "a table other than documents … changed": the new table was missing from the script's exclusion list. Fixed in the script (`6b7845c`).

`pwsh ./Test-SDV-CleanInstall.ps1`: PASS in 115 s (53 changesets, app user rights, starts and stops).

`pwsh ./Build-SDV-All.ps1` (full build with tests): BUILD SUCCESS; sdv-web 818 tests, 0 failures, 57 skipped (PostgreSQL-only); sdv-setup 14, 4 skipped.

Tour (`pwsh ./Test-SDV-DemoSeed.ps1 -WithTour -TourSteps …`, scratch database, Vero on 8291 and screens on 5193; the owner's test on 8280/5183 untouched), with `SDV_KEEPING_RULE_REGRESSION=1` so the keeping rule is really saved:
- Business Administrator screens, IT Administrator screens, Records with the paused system, First start, Approvals and the audit level filter, Business User screens, Home empty states, Without a session: 8 passed. The redaction step was skipped because it is opt-in.
- Then with `SDV_REDACTION_REGRESSION=1`: "Document Steward redaction end to end" first failed on the missing "redacted" mark (fixed above), then passed. `ui:compare` passed.

**Flaw in a check, not fixed (next task):** `Test-SDV-DemoSeed.ps1`'s "seed run 2 changed nothing" compares `report_activity_days`. `ActivityReportScheduler` fills that table in the background 45 s after start and then every 10 minutes, so a run that lands between the two snapshots fails the check. That happened twice tonight. For the runs above I set `SDV_REPORTS_ACTIVITY_COUNT_INITIAL_DELAY_MS=3600000`, an environment value only; no code changed. Fix: leave the table out of that compare, or start the scratch Vero with that setting.

The full build and the full local proof set run once at the end of 0108 (task rule).

No other product's name or behaviour in code.

## Merge

PR #93 (`fix/p1-integrity` → `release/vero-r7`), merged on green `ci-passed`; the merge commit is in `QUEUE.md` (row 27h note).

0107 done
