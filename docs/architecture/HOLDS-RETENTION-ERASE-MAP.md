# Legal holds, retention and erase map

Checked against `772ddd6`.

Read this map before changing this area; update it in the same change.

## What it is for

Vero keeps each document for as long as the entity's keeping rule (retention policy) says, counted from the day it arrived. A daily cleanup then deletes expired documents for good and records each deletion in the audit. A Business Admin can put a record's documents on legal hold so the cleanup never deletes them; releasing a hold needs a second Business Admin. Every erasure goes through the erase log first (IDs only, kept in a folder outside the database), so that after a database restore Vero erases again whatever had been erased, before anyone can work.

## Who uses it

| Role | What they do | Screen |
|---|---|---|
| Business Admin (`CONFIGURE_RETENTION`) | Reads the keeping rule and its history; starts a new rule | `frontend/sdv-ui/src/r7/KeepingDocuments.tsx` (Admin › Keeping documents, tab `retention`; task 0116: the new rule is a form on the page) |
| Business Admin (`MANAGE_LEGAL_HOLD`) | Finds a record's documents, places holds, lists holds in place, asks for a release | `frontend/sdv-ui/src/r7/LegalHolds.tsx` (Admin › Legal holds, tab `holds`) |
| Business Admin (`APPROVE_SENSITIVE_ACCESS`) | Decides a hold release (another admin's request) | Approvals screen (approvals area map) |
| IT Admin / Platform operations (`VIEW_TECHNICAL_FAILURES`) | Reads the last cleanup run and the next run time | `GET /api/v1/operations/retention-status` (operations area) |
| IT | Sets the erase log folder and the cleanup time in the install config; reads `eraseLogState` on Health | none (config and `/actuator/health`) |
| System (`retention-scheduler`) | Runs the daily cleanup and erases record values whose last document is gone | none |

Both screens are mounted in `frontend/sdv-ui/src/r7/Governance.tsx`.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Show the keeping rule in use and up to 50 earlier rules | `RetentionPolicyController.current` › `RetentionPolicyService.current`; `KeepingDocuments.tsx` (`getRetentionPolicy`) | `GET /api/v1/admin/retention-policy` | `retention_policy_versions`, `tenants` | none |
| Start a new keeping rule (days, or forever) for documents that arrive from now on | `RetentionPolicyController.update` › `RetentionPolicyService.update` › `JdbcRetentionRepository.nextPolicyVersion`, `closeCurrentPolicy`, `insertPolicyVersion`, `updateDefaultRetentionDays`; `KeepingDocuments.tsx` (`activateRetentionPolicy`) | `PUT /api/v1/admin/retention-policy` | `retention_policy_versions` (new version, old one closed), `tenants.default_retention_days` | `RETENTION_POLICY_UPDATED` (previous and new days, name, version) |
| Find the documents of a record by its primary identifier (no title, file name or content) | `LegalHoldController.documents` › `LegalHoldService.find` › `JdbcLegalHoldRepository.findByPrimaryIdentifier`; `LegalHolds.tsx` (`holdDocuments`, typed with a 350 ms pause) | `GET /api/v1/admin/legal-holds/documents?identifier=` | `documents`, record identifier tables via `PrimaryIdentifierSql`/`CaseFieldSql`, `legal_holds` | none |
| List holds in place, newest first, 50 a page (task 0118, 0116b: keyset on (`placed_at` desc, `hold_id`), cut in the query, `idx_legal_holds_tenant_active` serves it; no schema change), with the count of every hold in place | `LegalHoldController.active` › `LegalHoldService.active` (`HoldPage`, `holdCursor`, `holdAfter`) › `JdbcLegalHoldRepository.findActive` (`HoldAfter`), `countActive`; `LegalHolds.tsx` (`HoldList` with `Pager`: Next page, First page; "Showing 51–100 of 230", `adminRules.ts` `holdRangeWords`), `KeepingDocuments.tsx` (the `total` only) | `GET /api/v1/admin/legal-holds?after=` → `{items, next, total}` | `legal_holds`, `documents` | none |
| Put one document on hold with a reason (the screen loops over the documents ticked, task 0116: each found document has its own tick box, "Hold N documents"; the search label is the record's own identifier label) | `LegalHoldController.place` › `LegalHoldService.place` › `JdbcLegalHoldRepository.lockDocument`, `insert`; `LegalHolds.tsx` (`placeHold`) | `POST /api/v1/admin/legal-holds` (201) | `legal_holds`, `documents` (row lock) | `LEGAL_HOLD_PLACED` (holdId; never the reason); notice `vero.hold-placed` |
| Ask for a hold's release (another Business Admin decides in Approvals) | `LegalHoldController.release` › `AccessRequestService.requestHoldRelease`; `LegalHolds.tsx` (`requestHoldRelease`) | `POST /api/v1/admin/legal-holds/{holdId}/release` (202) | `access_requests` (`kind='RELEASE_HOLD'`, `hold_id`) | written by the approvals area; notice `vero.hold-release-asked` |
| List hold releases that wait | `LegalHoldController.releaseRequests` › `AccessRequestService.holdReleasesWaiting`; `LegalHolds.tsx` (`holdReleaseRequests`) | `GET /api/v1/admin/legal-holds/release-requests` | `access_requests` | none |
| Release a hold once its request is approved | `AccessRequestService` › `LegalHoldService.requireInPlace`, `releaseApproved` (interface `HoldReleases`) › `JdbcLegalHoldRepository.lockHold`, `release` | via the approvals decision endpoint | `legal_holds` (`released_by`, `released_by_display_name`, `released_at`) | `LEGAL_HOLD_RELEASED` (holdId, placedAt, accessRequestId, requestedBy); notice `vero.hold-released` |
| Direct release (no approval) | `LegalHoldService.release` | none (no caller in main code) | `legal_holds` | `LEGAL_HOLD_RELEASED`; on a lost race `LEGAL_HOLD_RELEASE_REFUSED` (`DENIED`) |
| Run the daily cleanup | `RetentionScheduler.sweep` (cron from `RetentionSchedule`) › `RetentionDeletionService.sweep(100)` | none | `documents` | see next rows |
| Pick due documents (expired, not held, not quarantined, not blocked by an open filter incident) and count held ones | `JdbcRetentionRepository.findDueDocuments`, `countHeldDueDocuments` (`ACTIVE_HOLD`, `DUE`) | none | `documents`, `legal_holds`, `quarantined_documents` | none |
| Claim a due document (status `RETENTION_DELETING`) after locking its row | `RetentionDeletionService.expire` › `JdbcRetentionRepository.claimDueDocument` | none | `documents` (`status`, `retention_delete_started_at`, `retention_previous_status`) | none |
| Put a claimed document back when the erase log refuses its erase (task 0107) | `RetentionDeletionService.expire` (on `EraseFailed.refused()`) › `JdbcRetentionRepository.releaseRefusedClaim` | none | `documents` (`status` from `retention_previous_status`; claims made before changeset 053 have none and stay `RETENTION_DELETING`) | none |
| Erase a document through the erase log: delete the stored file (and a pending redaction's new file), remove the key and storage reference, keep the row as a tombstone | `LoggedErasures.document` › platform-core `Eraser` › `EraseHandlersConfiguration.documentErase` › `DocumentContent.erase` › `JdbcEraseRepository.eraseContent` | none | `documents` (`status='EXPIRED_DELETED'`, `deleted_at`, `deletion_reason`), `document_storage_refs`, `document_crypto_metadata`, `document_redaction_operations` (deleted) | `DOCUMENT_RETENTION_DELETED` (`SYSTEM`, `retention-scheduler`); after a restore `DOCUMENT_ERASED_AFTER_RESTORE` |
| Audit a failed document erase | `RetentionDeletionService.safeFailureAudit` | none | `audit_events` | `DOCUMENT_RETENTION_DELETE_FAILED` (`FAILED`, errorCode) |
| Erase the search field values of a record whose last document is erased | `RetentionDeletionService.eraseCaseFields` › `JdbcEraseRepository.findRecordsToErase`, `lockRecordToErase` › `LoggedErasures.caseFields` › `EraseHandlersConfiguration.caseFieldsErase` (platform-core `CaseFieldsEraseHandler`) | none | `records`, `submissions`, `documents`, platform-core `fld_record` | `RECORD_VALUES_ERASED` (reason `LAST_DOCUMENT_ERASED`) |
| Destroy a sealed original after a hold release (called by the redaction area) | `SealedOriginalService` › `LoggedErasures.sealedOriginal` › `EraseHandlersConfiguration.sealedOriginalErase` | none | held-redaction tables via `HeldRedactionRepository` (redaction area) | `SealedOriginalService.DESTROYED_ACTION` (actor `sdv-legal-hold`) |
| Erase the version a corrective redaction replaced (called by the redaction area) | `CorrectiveRedactionService` › `LoggedErasures.replacedVersion` › `EraseHandlersConfiguration.replacedVersionErase` | none | `document_crypto_metadata`, `document_redaction_operations` | the caller's audit event |
| Tell Business Admins that a run could not delete everything | `RetentionDeletionService.sweep` › `NotificationPort.publish` | none | none | notice `vero.cleanup-failures` (count `failed`) |
| Keep the last run and the next run time for Operations | `RetentionSweepMonitor.started`, `success`, `failure`, `status` | `GET /api/v1/operations/retention-status` | none (memory) | none |
| Stop all work while the erase log says so (only health answers) | `EraseGateFilter`, `WorkGate.open`, `WorkGate.eraseLogAllows` (re-asks every 2 s in the background) | every request; readiness `/actuator/health/readiness` | none | none |
| Report the erase log state on health and readiness | `EraseLogHealth` (`eraseLogState`) | `/actuator/health/eraseLogState`, readiness | none | none |
| Refuse to start when the erase log folder is inside a document volume, or the other way round | `EraseLogFolder` (bean `eraseLogFolder`, made before platform-core's `eraseLogStore`) | none | `storage_volumes` (configured roots via `StorageVolumeRepository.findConfiguredRoots`) | none |
| Turn the cleanup time setting into a schedule | `RetentionSchedule`, `RetentionSchedulingConfiguration` (`@EnableScheduling`) | none | none | none |

## Rules and limits

| Rule | Enforced in |
|---|---|
| Only `MANAGE_LEGAL_HOLD` (Business Admin) may use the legal-hold endpoints; others get 403 `SDV-HLD-001` | `LegalHoldController.requireHoldManager` |
| Identifier is required and at most 300 characters, else 400 `SDV-HLD-003` | `LegalHoldService.find` (`IDENTIFIER_MAX`) |
| Lookup returns at most 100 documents; deleted or being-deleted documents are left out | `LegalHoldService.FIND_LIMIT`, `JdbcLegalHoldRepository.findByPrimaryIdentifier` |
| Holds in place: 50 a page (task 0118; the 200 limit and "200 or more" are gone); `total` is a real count (`select count(*) … where released_at is null`, served by `uq_legal_holds_active`); a page cursor Vero didn't give is 400 `SDV-HLD-013` | `LegalHoldService.LIST_PAGE`, `holdAfter`; `JdbcLegalHoldRepository.countActive`; `liveApi.ts` `activeHolds(after)`, `LegalHoldPage` |
| Reason 3 to 500 characters after trimming, else 400 `SDV-HLD-002`; the database checks the same (`ck_legal_holds_reason`) | `LegalHoldService.reason`; changeset `026-legal-holds.sql` |
| A reference must be a canonical UUID; anything else is 404 (`SDV-HLD-004` document, `SDV-HLD-007` hold) | `LegalHoldService.parse` |
| A document already on hold: 409 `SDV-HLD-005`; one hold in place per document (`uq_legal_holds_active`) | `LegalHoldService.place`; changeset 026 |
| A document deleted or being deleted (`EXPIRED_DELETED`, `RETENTION_DELETING`) can't be held: 409 `SDV-HLD-006` | `LegalHoldService.NOT_HOLDABLE` |
| A hold already released: 409 `SDV-HLD-008` | `LegalHoldService.releaseLocked`, `requireInPlace` |
| A hold and a cleanup claim lock the same `documents` row first, so they can't pass each other | `JdbcLegalHoldRepository.lockDocument`, `JdbcRetentionRepository.claimDueDocument` |
| Placing and releasing are audited in the same transaction; if the audit fails nothing changes | `LegalHoldService.append` |
| The release-approval rules (not the person who placed the hold, `SDV-HLD-012`) | `AccessRequestService` (approvals area) |
| The cleanup never takes a document with a legal hold, an active quarantine, or an open filter incident | `JdbcRetentionRepository.ACTIVE_HOLD` |
| A claim left in `RETENTION_DELETING` for 10 minutes may be claimed again | `JdbcRetentionRepository.claimDueDocument` |
| A run handles 1 to 500 documents (the scheduler asks for 100) | `RetentionDeletionService.sweep`, `RetentionScheduler.sweep` |
| A run is skipped when the database doesn't match this version or the erase log stops work | `RetentionScheduler.sweep` › `WorkGate.open` |
| A document is erased only when it is claimed and not kept; else the check refuses with `SDV-ERS-004` (that one is skipped, the run goes on) | `EraseHandlersConfiguration.documentErase.check`, `ErasePort.EraseFailed.refused` |
| A file that can't be deleted, or is still there after deletion: `SDV-ERS-003`; the run stops (the log goes in order) | `DocumentContent.deleteFile`, `RetentionDeletionService.sweep` |
| Erasing is one at a time (a fair lock), and always outside the caller's transaction | `LoggedErasures.inTurn`, `LoggedErasures.erase` (`PROPAGATION_NOT_SUPPORTED`) |
| While the erase log stops work, every request except health gets 503 `SDV-ERS-001`; a position the database can't give is 503 `SDV-SYS-014` | `EraseGateFilter` |
| The erase log folder must not be inside a document volume, nor a volume inside it: start refused with `SDV-ERS-002` | `EraseLogFolder` |
| Keeping rule: name at most 200, description at most 1000 characters, days 1 to 36,500 or empty (forever), and the version being changed; each refusal is `SDV-RET-001` (task 0107) | `RetentionPolicyService.update` |
| Days must be positive in the database too | changeset `001-foundation-core.sql` (`default_retention_days`), `013-admin-governance-history.sql` (`retention_days`) |
| Only `CONFIGURE_RETENTION` may read or change the keeping rule | `RetentionPolicyController.requireRetentionAdmin` |
| The "Set by" name is kept only when 1 to 300 characters | `RetentionPolicyService.displayName` |
| Screen: at most 36,500 days, a reason and the "approved" tick are required. A rule changed meanwhile is refused by the server too: the PUT carries `expectedVersion` (the version read); another one gets `SDV-RET-004` (409) and the screen shows "The rule changed while you were editing" (task 0107) | `KeepingDocuments.tsx` (`MAX_DAYS`, `ready`, `activate`); `RetentionPolicyService.update` |
| **Retention maximum, three layers as they are now:** the screen refuses more than 36,500 days (`KeepingDocuments.tsx`, `MAX_DAYS = 36500`); the guide says "at most 36,500 days" (`docs/guides/business-admin-guide.md:52`); the server refuses 0, negative and more than 36,500 days with `SDV-RET-001` (`RetentionPolicyService.MAX_RETENTION_DAYS`, task 0107). Name over 200 and description over 1,000 characters, and a missing `expectedVersion`, are `SDV-RET-001` too. | `KeepingDocuments.tsx`, `RetentionPolicyService.update` |
| Cleanup time must be `HH:mm`; a bad cron, or the old `sdv.retention.initial-delay-ms` / `sweep-delay-ms` still set, stops the start with `SDV-SYS-009` | `RetentionSchedule` |

## Settings

| Setting | Env var | Default | Effect | Read in |
|---|---|---|---|---|
| `sdv.retention.daily-at` | `SDV_RETENTION_DAILY_AT` | `02:00` | Daily cleanup time (server time zone) | `RetentionSchedule` |
| `sdv.retention.cron` | `SDV_RETENTION_CRON` | empty | Check scripts only: a Spring cron that replaces `daily-at` | `RetentionSchedule` |
| `sdv.retention.initial-delay-ms`, `sdv.retention.sweep-delay-ms` | `SDV_RETENTION_INITIAL_DELAY_MS`, `SDV_RETENTION_SWEEP_DELAY_MS` | empty | Old settings: set means the start is refused | `RetentionSchedule` |
| `platform.erase-log.location` | `SDV_ERASE_LOG_FOLDER` | empty (platform-core refuses the start) | Erase log folder | `EraseLogFolder`, platform-core |
| `platform.erase-log.backup-retention-days` | `SDV_BACKUP_RETENTION_DAYS` | `35` | platform-core erase log setting | `application.yml` (platform-core) |
| `platform.erase-log.keyed` | `SDV_CRYPTO_ENABLED` | `true` | Erase log keyed by the key service | `application.yml` (platform-core) |
| `management.endpoint.health.group.readiness.include` | none | includes `eraseLogState` | Erase log state in readiness | `application.yml` |

## Tests

- `LegalHoldServiceTest` (task 0118: `holdsInPlaceComeFiftyAPageWellPastTwoHundredEachExactlyOnce`, `aPageCursorVeroDidNotGiveIsRefused`), `LegalHoldControllerTest`, `LegalHoldPostgresTest` (runs only with `SDV_IT_JDBC_URL`; task 0118: `holdsInPlaceComeFiftyAPagePastTwoHundred`)
- Screens: `adminPieces.test.tsx` (`HoldList` counts and pages), `adminRules.test.ts` (`holdRangeWords`)
- `RetentionLegalHoldTest`, `RetentionPolicyCreatorNameTest`, `JdbcRetentionRepositoryCreatorNameSqlTest`
- `RetentionNextRunTest` (schedule and monitor)
- `EraseGateTest`, `EraseLogPostgresTest` (helpers `EraseKit`, `EraseLogVerdict`)
- Also touching this area: `QuarantinePostgresTest`, `QuarantineFilterBlockingPostgresTest`, `HeldRedactionPostgresTest`
- No test found for `RetentionPolicyController`, `RetentionScheduler` or `KeepingDocuments.tsx` / `LegalHolds.tsx` logic.

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/legalhold/LegalHoldService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/retention/RetentionDeletionService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/retention/RetentionPolicyService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/ErasePort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/EraseRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/LegalHoldRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RetentionRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/legalhold/JdbcLegalHoldRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/retention/JdbcEraseRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/retention/JdbcRetentionRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LegalHoldController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RetentionPolicyController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/DocumentContent.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseGateFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseHandlersConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseIds.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseLogFolder.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseLogHealth.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/LoggedErasures.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/WorkGate.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionSchedule.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionScheduler.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionSchedulingConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionSweepMonitor.java`
`frontend/sdv-ui/src/r7/LegalHolds.tsx`
`frontend/sdv-ui/src/r7/KeepingDocuments.tsx`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LegalHoldController.java:28` | fixed | The class comment says "No screen uses these yet", but `LegalHolds.tsx` and `KeepingDocuments.tsx` call these endpoints. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/legalhold/LegalHoldService.java:142` | unused | The public `release` method (and with it the `LEGAL_HOLD_RELEASE_REFUSED` audit at line 224) has no caller in main code since releases go through Approvals; only tests use it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/retention/RetentionPolicyService.java:67` | fixed | The server accepted any positive number of days, while the screen and the guide say at most 36,500. **Fixed in task 0107 item 10:** `SDV-RET-001` above 36,500. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/retention/RetentionPolicyService.java:61` | fixed | Keeping-rule refusals were `IllegalArgumentException` (`BAD_REQUEST`). **Fixed in task 0107 item 10:** `SDV-RET-001`. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RetentionPolicyController.java:41` | defect | The PUT carries no expected version, so two admins can overwrite each other; the "rule changed meanwhile" check is only a read-then-write in `KeepingDocuments.tsx:81`. |
| `frontend/sdv-ui/src/r7/KeepingDocuments.tsx:69` | later | The reason ("Why this changed") and the "This change has been approved" tick are required only by the screen; the API takes a rule without a description and records no approval. **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/LegalHolds.tsx:93` | defect | The field and messages say "Contract number" / "contract" for every install, though the server returns each record's own `primaryIdentifierLabel`. |
| `frontend/sdv-ui/src/r7/LegalHolds.tsx:111` | fixed | "On hold now · N" showed the list length, capped at 200. **Fixed in task 0108 item 3:** a full list says "200 or more" and "The newest 200 shown" (the list itself is not paged). | **Task 0118:** the list is paged (50 a page, a real total), so neither the cap nor "200 or more" is left.
| `backend/sdv-application/src/main/java/com/sdv/platform/application/retention/RetentionDeletionService.java:94` | fixed | A document whose erase was refused after its claim stayed `RETENTION_DELETING`. **Fixed in task 0107 item 6:** the claim keeps the earlier status (`documents.retention_previous_status`, changeset 053) and a refused erase puts it back. Claims made before 053 have no earlier status and keep the old behaviour. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionSweepMonitor.java:31` | fixed | The monitor's `schemaCurrent` is `WorkGate.open`, which also includes the erase log, while the class comment (line 19) mentions only the database version. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/retention/RetentionScheduler.java:41` | fixed | The run size (100 documents a day, at most 500) is fixed in code and not mentioned in the guides; a backlog above 100 takes several days. **Fixed in task 0132.** |
