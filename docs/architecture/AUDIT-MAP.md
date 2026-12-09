# Audit trail map

Checked against `772ddd6`.

Read this map before changing this area; update it in the same change.

## What it is for

Vero writes down who did what, when, and with what result, every time someone opens, prints, downloads, changes or is refused something. The application can add these records (the audit trail) but not change or remove them; the database owner can, outside the application (see Rules and limits). IT can read and filter the trail as plain sentences and export it as a spreadsheet file. A Business Admin or IT Admin can make a "sealed audit report" for a period: a file with a fingerprint, to hand to an auditor, which anyone can later check has not been changed.

## Who uses it

| Who | What | Capability (from `RoleCapabilities`) |
|---|---|---|
| IT Admin, Platform Operations Admin | Read, filter and export the audit list | `VIEW_TECHNICAL_FAILURES` |
| Business Admin, IT Admin | Generate, list, download and verify sealed audit reports | `GENERATE_AUDIT_REPORT` |
| Everyone, sending systems, background jobs | Their actions are recorded (no screen) | none |

A Business Admin cannot open the audit list (no `VIEW_TECHNICAL_FAILURES`), but can make a sealed report of it.

Screens:
- `frontend/sdv-ui/src/r7/AuditLog.tsx`: Operations › Audit tab (shown by `Operations.tsx`). `Operations.tsx` also shows "Latest activity" on the Overview with `AuditWords` and `isMeaningfulActivity`.
- `frontend/sdv-ui/src/r7/AuditReports.tsx`: the "Audit report" tab, in Business administration (`Governance.tsx`) and in IT (`TenantAdmin.tsx`).
- `frontend/sdv-ui/src/r7/auditWords.ts`: the sentence for each action code, the activity groups of the filter, the Overview's "meaningful" list.
- `frontend/sdv-ui/src/r7/auditReportWords.ts`: browser-side SHA-256, period and filter words for the audit report screen.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Record one event for any part of Vero, adding the signed-in person's (or sending system's) display name and the caller's own reference | `SessionNamedAuditEventPort.append` › `named`, `withName`, `withCallerReference` (the `@Primary` `AuditEventPort`); stores through `JdbcFoundationRepository.append` (Foundation map) | none (internal) | `audit_events` (write) | any (see the table below) |
| Record many events in one go (a batch of quarantined or released documents) | `AuditEventPort.appendAll`; `SessionNamedAuditEventPort.appendAll`; `JdbcFoundationRepository.appendAll` (batch insert) | none | `audit_events` | per caller |
| Record a page shown in the viewer, once per viewing and page, whatever the zoom | `SessionNamedPageViewAuditPort.appendPageEventOnce` › `JdbcPageViewAuditRepository.appendPageEventOnce` › `appendOnce` (transaction-scoped advisory lock, insert only if no event for that viewing and page); called by `DocumentViewerService` | the viewer's page endpoint (Documents map) | `audit_events` | `DOCUMENT_PAGE_VIEWED` |
| Record the page previews once per viewing | `appendPreviewEventOnce` › `appendOnce` (same lock, key `previews`) | the viewer's previews endpoint | `audit_events` | `DOCUMENT_PREVIEWED` |
| Task 0112 (Q-9). Record a first-page picture in place once per document, person and day (UTC) | `appendInPlacePreviewOnce` (lock `sdv-in-place:<tenant>:<person>:<document>`) | the viewer's first-page endpoint | `audit_events` | `DOCUMENT_PREVIEWED` (`inPlace: true`; sentence "saw the first page of … in Records") |
| Check that a viewing ID is this person's own recent opening of this document (so the browser can't skip the record) | `JdbcPageViewAuditRepository.isViewing` / `isSealedViewing` (an opening of the sealed original carries `sealedOriginalId`; a document opening never counts for a sealed original and the other way round) | none | `audit_events` (read) | reads `DOCUMENT_VIEW_OPENED` |
| Check that a print ID is this person's own recent print made with an approval | `JdbcPageViewAuditRepository.isApprovedPrint` (needs `safe_details->>'accessRequestId'`) | none | `audit_events` (read) | reads `DOCUMENT_PRINTED` |
| List audit events, newest first, 50 per page, with filters (action, result, actor, target, correlation ID, period, record number, level) and a "load older" cursor; each document event shows the record number, document ID, effective level, received date and page count, never a file name | `AuditQueryService.search`; `OperationsController.auditEvents` (Operations map); `JdbcOperationalRepository.findRows` (Operations map); levels via `DocumentAccessGuard.effectiveLevels`; screen `AuditLog.tsx` (`opsAudit`) | `GET /api/v1/operations/audit-events` | `audit_events`, `documents`, `submissions` and the primary identifier join (`PrimaryIdentifierSql`) | `AUDIT_VIEWED` (details: `resultCount`, `filtered`) |
| Export the filtered list (whole period, not only the loaded pages) as a CSV: When, What happened, Person, Record, Result, Action code, Document ID, Level, Received, Pages | `AuditQueryService.export`, `AuditCsv.write`; `OperationsController.exportAuditEvents`; screen `AuditLog.tsx` › `exportCsv` (`opsAuditExport`, sends the activity group as `actions` and hidden routine events as `excludeActions`) | `GET /api/v1/operations/audit-events/export` | `audit_events` (read) | `AUDIT_EXPORTED` (details: `rowCount`, `format`, `filters`), written before the file is handed back |
| Task 0133 (VSEC-14, `docs/design/AUDIT-INTEGRITY.md`). Seal and chain every new audit row in the transaction that writes it: rows are collected as they are written and sealed in the transaction's `beforeCommit`, per entity under `pg_advisory_xact_lock(hashtextextended('sdv-audit-chain:'+tenant,0))` (entities in ID order), each with HMAC-SHA256 over "VERO-AUDIT-1", entity, chain number, previous seal and the row as stored; a rollback leaves no seal | `AuditSealer` (port; `NONE` for tests and the demo); `JdbcAuditChain` (`inTransaction`, `written`, the synchronization's own pending list, so a REQUIRES_NEW transaction is sealed on its own); `AuditSeal` (domain: `StoredRow.bytes`, `seal`); called by `JdbcFoundationRepository.append`/`appendAll` and `JdbcPageViewAuditRepository.appendOnce` | none (internal) | `audit_seals`, `audit_chain_heads` (write), `audit_events` (read back as stored) | none (the row sealed is the event) |
| Task 0133. Each entity's seal key: one data key from the key service per entity (`newDataKey`, wrapped copy kept), read once after a start and kept in memory; without the key service the seal is a plain SHA-256 | `AuditSealKeys` (port); `ChainSealKeys` (WEB/audit; a new key in its own REQUIRES_NEW transaction); `JdbcAuditSealKeyStore` (`forTenant`, `byId`, `insertIfNone`) | none | `audit_seal_keys` | none |
| Task 0133. Start an entity's chain at the first start after changeset 060 (or the entity's first audit row): chain number 1 is an `AUDIT_CHAIN_STARTED` row that names how many rows came before and their digest | `JdbcAuditChain.start`; `AuditIntegrityConfiguration` (an `ApplicationRunner` for every active entity) | none | `audit_events`, `audit_seals`, `audit_chain_heads` | `AUDIT_CHAIN_STARTED` (details: `earlierRows`, `earlierDigest`, `earlierUntil`) |
| Task 0133. Check the chain: every row's seal, the numbers without gaps, no seal without its row, the head, the start marker and the earlier rows' digest; the chain against the newest anchor; incremental every 5 minutes, every row nightly. A new finding is written once as `AUDIT_INTEGRITY_FAILED` and logged with `SDV-AUD-018`; an entity with open findings is not anchored | `AuditIntegrityService.check`, `status`, `headWentBack`; `JdbcAuditChainReader` (`heads`, `links`, `unsealed`, `sealsWithoutRow`, `acknowledged`, `reported`); `AuditIntegrityConfiguration.AuditIntegrityRuns` (scheduled, held back by `WorkGate`) | none | `audit_events`, `audit_seals`, `audit_chain_heads`, `audit_seal_keys` (read) | `AUDIT_INTEGRITY_FAILED` (details: `finding`, `kind`, `where`) |
| Task 0133. Anchor each entity's chain end outside the database: one line per entity and check (`tenant`, `seq`, `seal`, time) with its own HMAC, appended to `vero-audit-anchors.log` in the anchor folder; a folder inside a document volume or the erase log folder stops the start (`SDV-AUD-021`) | `AuditAnchors` (port, `OFF` without a folder); `FileAuditAnchors` (`append`, `readAll`, `newest`; damaged lines are findings) | none | none (a file) | none |
| Task 0133. IT › Status, "Audit integrity": the last check's result for the person's entity, Check now (a full check), and Acknowledge a finding with a reason (1–500, else `SDV-AUD-020`), which makes the chain's current end the base; the finding and the reason stay in the audit | `AuditIntegrityController` (WEB/audit; `view` keeps the person's entity only); `AuditIntegrityService.checkNow`, `acknowledge`; screen `AuditIntegrity.tsx` (`AuditIntegrityCard`, `IntegrityBody`, `AcknowledgeDialog`), words `auditIntegrityRules.ts`; on `ItStatus.tsx` | `GET /api/v1/operations/audit-integrity` (`VIEW_TECHNICAL_FAILURES`), `POST …/check` (same), `POST …/acknowledge` (`CONFIGURE_TENANT_AUTH`) | `audit_events` and the chain tables (read) | `AUDIT_INTEGRITY_CHECKED` (details: `findings`, `full`), `AUDIT_INTEGRITY_ACKNOWLEDGED` (details: `finding`, `kind`, `where`, `reason`) |
| Task 0133 (Q-26 (a)). How long sealing waited for each entity's chain lock over the last hour on this Vero (in memory, per instance), with the busiest second; Operations › Health shows it and turns yellow past half the measured rate (`MEASURED_RATE` 1,117 a second) | `ChainLockWaits` (PERS/audit; `record`, `summary`); `JdbcAuditChain.seal` (times `lockedHead` and the start path); bean `auditChainLockWaits`; `AuditIntegrityController.chainLock`; screen `Operations.tsx` › `ChainLockView`, words `auditIntegrityRules.ts` › `chainLockWords` | `GET /api/v1/operations/audit-integrity/chain-lock` (`VIEW_TECHNICAL_FAILURES`) | none | none |
| Task 0133. The export and the sealed report carry the chain proof: the CSV's last two columns are Chain no. and Seal (hex; empty for rows from before the chain), and the sealed report's stamp has an "Audit chain" line (rows sealed, their numbers, and an incremental check's result for this entity) | `AuditCsv.HEADER` (`HEADER_BEFORE_CHAIN` for reports made before); `JdbcOperationalRepository.findRows` (left join `audit_seals`); `AuditQueryPort.Row`, `AuditQueryService.AuditEntry` (`chainSeq`, `seal`); `SealedAuditReportService.chainWords`, `SealedAuditCsv` (`CHAIN`); `SealedAuditPdf` reads either header | the export and report endpoints above | `audit_seals` (read) | as above |
| Say each event as a sentence ("Ari opened a document") | server: `AuditSentences.sentence`, `actorName`, `resultWords` (used by the CSVs); screen: `auditWords.ts` › `auditSentence`, `actorName`, `AuditWords` in `AuditLog.tsx`. Task 0124 (Q-23): a failed download's reason by its code is one table on each side (`AuditSentences.DOWNLOAD_FAILURE_WORDS`, `auditWords.ts` `DOWNLOAD_FAILURE_WORDS`); `auditWords.test.ts` reads both and fails when they differ, and `AuditExportTest` asserts each sentence. Task 0132: both sides word the same actions, and `auditWords.test.ts` (with `AuditSentencesWordsTest`) fails when one has an action the other lacks | none | none | none |
| Hide routine events (`AUDIT_VIEWED`, `BUSINESS_RECENT_RECORDS_LISTED`) unless "Include view events" is ticked; group actions into everyday activities ("Opening and reading", "Refused", ...) | `AuditLog.tsx` (`ROUTINE`, look-back of up to 4 pages), `auditWords.ts` › `ACTIVITY_GROUPS` | none | none | none |
| The period's days (Today, Last 7 and 30 days, Dates…) start at midnight in the browser's time zone, and the Dates… row says so; the sealed audit report uses UTC days (task 0132) | `AuditLog.tsx` › `periodRange` |
| Show the Overview's "Latest activity" (opens, downloads, prints, redactions, refusals, settings, deliveries only) | `auditWords.ts` › `isMeaningfulActivity`; `Operations.tsx` | `GET /api/v1/operations/audit-events` | `audit_events` | `AUDIT_VIEWED` |
| Generate a sealed audit report for whole UTC days and the list's filters (action, result, record number, level): a CSV with a stamp, its SHA-256 fingerprint, kept in a register; register row and audit event in one transaction | `SealedAuditReportService.generate`, `SealedAuditCsv.write`, `AuditQueryService.sealedEntries` (oldest first); `AuditReportController.generate`; `JdbcAuditReportRepository.insert`; screen `AuditReports.tsx` › `generate` | `POST /api/v1/audit-reports` (201) | `audit_reports` (write), `audit_events` (read and write) | `AUDIT_REPORT_GENERATED` (details: `reportId`, `from`, `to`, `filters`, `rowCount`, `fingerprint`) |
| List the register: every report, newest first, at most 200, without the CSV | `SealedAuditReportService.list`; `AuditReportController.list`; `JdbcAuditReportRepository.list` | `GET /api/v1/audit-reports` | `audit_reports` | none |
| Download the sealed CSV exactly as generated | `SealedAuditReportService.csv`; `AuditReportController.csv` (headers `X-SDV-Export-Rows`, `-Reference`, `-Fingerprint`) | `GET /api/v1/audit-reports/{reportId}/csv` | `audit_reports` | `AUDIT_REPORT_DOWNLOADED` (format `CSV`) |
| Download a PDF made from the sealed CSV (A4 landscape, stamp and fingerprint on page one, page footers) | `SealedAuditReportService.pdf`, `SealedAuditPdf.write`; `AuditReportController.pdf` | `GET /api/v1/audit-reports/{reportId}/pdf` | `audit_reports` | `AUDIT_REPORT_DOWNLOADED` (format `PDF`) |
| Verify a file: the browser works out the CSV's SHA-256 (the file is not sent), or a fingerprint is pasted; Vero says if a report of this entity has it | `auditReportWords.ts` › `sha256Hex`, `pastedFingerprint`; `AuditReports.tsx` › `Verify`; `SealedAuditReportService.verify`; `JdbcAuditReportRepository.findByFingerprint` | `POST /api/v1/audit-reports/verify` | `audit_reports` | `AUDIT_REPORT_VERIFIED` (details: `fingerprint`, `matches`, `reportId`), written whether it matches or not |
| Keep the audit and the register append-only for the application: triggers refuse UPDATE, DELETE and TRUNCATE; the tables' owner and a superuser can still drop or disable the triggers | changeset `037-sealed-audit-append-only.sql` (`sdv_refuse_append_only_change`, triggers `trg_audit_events_*`, `trg_audit_reports_*`) | none | `audit_events`, `audit_reports` | none (database error `SDV-AUD-017`) |
| Record a refused capability | `AuthorizationService.require` (Roles map) | every guarded endpoint | `audit_events` | `AUTHORIZATION_DENIED` |

## Every audit action written by the backend

Found by reading every `new AuditEvent(...)` in `backend/*/src/main/java`, every `*_ACTION` constant, and the helper methods that pass an action on (`DocumentContent.event`, `appendAudit`, `auditRecordLevel` and the like). 110 action codes (task 0133 added four). "Server sentence" means `AuditSentences` has a sentence for it (the CSV exports and sealed reports); "Screen sentence" means `auditWords.ts` has one (the Audit list). Without one, both fall back to "who · Humanized code".

| Action code | Class that writes it | Server sentence | Screen sentence |
|---|---|---|---|
| `ACCESS_REQUEST_APPROVED` | `AccessRequestService` (APP/approvals) | yes | yes |
| `ACCESS_REQUEST_CREATED` | `AccessRequestService` | yes | yes |
| `ACCESS_REQUEST_DECISION_REFUSED` | `AccessRequestService` | yes | yes |
| `ACCESS_REQUEST_DECLINED` | `AccessRequestService` | yes | yes |
| `ACCESS_REQUEST_EXPIRED` | `SensitiveAccessGrantStore` (APP/approvals) | yes | yes |
| `ACTIVITY_REPORT_EXPORTED` | `ActivityReportService` (APP/reports) | yes | yes |
| `APPROVAL_LINK_USED` | `LinkAudit` (WEB/notifications) | no | no |
| `AUDIT_CHAIN_STARTED` | `JdbcAuditChain` (PERS/audit, task 0133) | yes | yes |
| `AUDIT_EXPORTED` | `AuditQueryService` (APP/audit) | yes | yes |
| `AUDIT_INTEGRITY_ACKNOWLEDGED` | `AuditIntegrityService` (APP/audit, task 0133) | yes | yes |
| `AUDIT_INTEGRITY_CHECKED` | `AuditIntegrityService` | yes | yes |
| `AUDIT_INTEGRITY_FAILED` | `AuditIntegrityService` | yes | yes |
| `AUDIT_REPORT_DOWNLOADED` | `SealedAuditReportService` (APP/audit) | yes | yes |
| `AUDIT_REPORT_GENERATED` | `SealedAuditReportService` | yes | yes |
| `AUDIT_REPORT_VERIFIED` | `SealedAuditReportService` | yes | yes |
| `AUDIT_VIEWED` | `AuditQueryService` | yes | yes |
| `AUTHORIZATION_DENIED` | `AuthorizationService` (SEC/auth) | yes | yes |
| `BUSINESS_RECENT_RECORDS_LISTED` | `BusinessExperienceService` (APP/business) | yes | yes |
| `BUSINESS_RECORD_OPENED` | `BusinessExperienceService` | yes | yes |
| `BUSINESS_SEARCH` (details: `criteriaCount`, `resultCount`, `anywhere`; task 0112 `live` for a live match, sentence "… while typing") | `BusinessExperienceService` | yes | yes |
| `DIAGNOSTIC_BUNDLE_DOWNLOADED` | `ChecksController` (WEB/operations) | yes | yes |
| `DOCUMENT_ACCESS_REFUSED` | `DocumentAccessGuard` (APP/access) | yes | yes |
| `DOCUMENT_AVAILABLE` | `DocumentFinalizationService` (APP/document) | yes | yes |
| `DOCUMENT_COMMENT_ADDED` | `DocumentActionService` (APP/document) | yes | yes |
| `DOCUMENT_DOWNLOADED` | `ControlledDownloadService` (APP/download) | yes | yes |
| `DOCUMENT_DOWNLOAD_FAILED` | `ControlledDownloadService` | yes | yes |
| `DOCUMENT_DUPLICATE_RECEIVED` | `DocumentIntakeService` (APP/document) | yes | yes |
| `DOCUMENT_ERASED_AFTER_RESTORE` | `DocumentContent` (WEB/erase) | yes | yes |
| `DOCUMENT_PAGE_VIEWED` | `DocumentViewerService` (APP/viewer), through `PageViewAuditPort.appendPageEventOnce` | yes | yes |
| `DOCUMENT_PERMANENTLY_REDACTED` | `CorrectiveRedactionService` (APP/redaction) | yes | yes |
| `DOCUMENT_PREVIEWED` | `DocumentViewerService`, through `PageViewAuditPort.appendPreviewEventOnce` (and `appendInPlacePreviewOnce`, task 0112) | yes | yes |
| `DOCUMENT_PRINTED` | `DocumentActionService` | yes | yes |
| `DOCUMENT_PROCESSING_FAILED` | `DocumentFinalizationService` | yes | yes |
| `DOCUMENT_QUARANTINED` | `QuarantineService` (APP/quarantine) | yes | yes |
| `DOCUMENT_QUARANTINE_RELEASED` | `QuarantineService` | yes | yes |
| `DOCUMENT_RECEIVED` | `DocumentIntakeService` | yes | yes |
| `DOCUMENT_REDACTION_FAILED` | `CorrectiveRedactionService` | yes | yes |
| `DOCUMENT_RETENTION_DELETED` | `DocumentContent` (WEB/erase) | yes | yes |
| `DOCUMENT_RETENTION_DELETE_FAILED` | `RetentionDeletionService` (APP/retention) | yes | yes |
| `DOCUMENT_SENSITIVITY_LOWERED` | `AccessRequestService` | yes | yes |
| `DOCUMENT_SENSITIVITY_RAISED` | `SensitivityLevelService` (APP/sensitivity, a Steward); `DocumentIntakeService` (a duplicate raising the level, actor `SOURCE`) | yes | yes |
| `DOCUMENT_TAG_ADDED` | `DocumentActionService` | yes | yes |
| `DOCUMENT_TECHNICAL_VIEWED` | `TechnicalDocumentService` (APP/operations; task 0110b) | yes | yes |
| `DOCUMENT_TEXT_SEARCHED` | `DocumentViewerService` | yes | yes |
| `DOCUMENT_UNCORRECTED_COPY_RECEIVED` | `DocumentIntakeService` | yes | yes |
| `DOCUMENT_VIEW_OPENED` | `DocumentViewerService` | yes | yes |
| `ENTITY_ACTIVATED` | `EntityActivationController` (WEB/admin); `FirstStart` (WEB/admin); `DemoStep` (WEB/install) | yes | yes |
| `ENTITY_SWITCHED` | `SessionEntitiesController` (WEB/security) | yes | yes |
| `FIELD_LIST_EXPORTED` | `CaseFieldService` (APP/metadata) | yes | yes |
| `FIELD_LIST_IMPORTED` | `CaseFieldService` | yes | yes |
| `FIELD_SENSITIVITY_CHANGED` | `CaseFieldService` | yes | yes |
| `FIRST_START_REFUSED` | `FirstStart` (WEB/admin) | no | no |
| `INGESTION_SOURCE_CREATED` | `IngestionSourceAdminService` (APP/source) | yes | yes |
| `INGESTION_SOURCE_UPDATED` | `IngestionSourceAdminService` | yes | yes |
| `INTAKE_FAILED` | `IntakeRefusals` (WEB/ingestion) | no | no |
| `INTAKE_REFUSED` | `IntakeRefusals` | yes | yes |
| `INTAKE_REPORT_EXPORTED` | `IntakeReportService` (APP/reports) | yes | yes |
| `IT_LOOK_ENDED` | `ItLookService` (APP/itlook; task 0110b; SYSTEM when by time) | yes | yes |
| `IT_LOOK_GRANTED` | `ItLookService` | yes | yes |
| `IT_LOOK_OPENED` | `ItLookService` | yes | yes |
| `IT_LOOK_REFUSED` | `ItLookService` (DENIED) | yes | yes |
| `LEGAL_HOLD_PLACED` | `LegalHoldService` (APP/legalhold) | yes | yes |
| `LEGAL_HOLD_RELEASED` | `LegalHoldService` | yes | yes |
| `LEGAL_HOLD_RELEASE_REFUSED` | `LegalHoldService` | yes | yes |
| `METADATA_BEHAVIOR_REVISED` | `MetadataFieldAdminService` (APP/metadata) | yes | yes |
| `METADATA_DISPLAY_ORDER_UPDATED` | `MetadataFieldAdminService` | yes | yes |
| `METADATA_FIELD_CREATED` | `MetadataFieldAdminService` | yes | yes |
| `METADATA_FIELD_REVISED` | `MetadataFieldAdminService` | yes | yes |
| `NOTIFICATION_CHANNELS_CONNECTED` | `NotificationsController` (WEB/notifications) | no | no |
| `NOTIFICATION_RECIPIENT_ADDED` | `RecipientListService` (APP/notifications) | no | no |
| `NOTIFICATION_RECIPIENT_REMOVED` | `RecipientListService`; `RoleHolderService` (APP/notifications, reason `ROLE_GONE`) | no | no |
| `NOTIFICATION_SETTING_CHANGED` | `NotificationsController` | no | no |
| `QUARANTINE_EXPOSURE_EXPORTED` | `QuarantineService` | yes | yes |
| `QUARANTINE_EXPOSURE_EXPORT_STARTED` | `QuarantineService` | yes | yes |
| `QUARANTINE_INCIDENT_CLOSED` | `QuarantineService` | yes | yes |
| `QUARANTINE_INCIDENT_CREATED` | `QuarantineService` | yes | yes |
| `QUARANTINE_RELEASE_APPROVED` | `QuarantineService` | yes | yes |
| `QUARANTINE_RELEASE_DECLINED` | `QuarantineService` | yes | yes |
| `QUARANTINE_RELEASE_EXPIRED` | `QuarantineService` | yes | yes |
| `QUARANTINE_RELEASE_REQUESTED` | `QuarantineService` | yes | yes |
| `RECORD_SENSITIVITY_KEPT` | `SubmissionService` (APP/submission) | no | no |
| `RECORD_SENSITIVITY_LOWERED` | `AccessRequestService` | yes | yes |
| `RECORD_SENSITIVITY_RAISED` | `SensitivityLevelService` (a Steward); `SubmissionService` (a delivery, actor `SOURCE`) | yes | yes |
| `RECORD_SENSITIVITY_SET` | `SubmissionService` | no | no |
| `RECORD_TITLE_FIELDS_UPDATED` | `MetadataFieldAdminService` | yes | yes |
| `RECORD_VALUES_ERASED` | `EraseHandlersConfiguration` (WEB/erase), through `DocumentContent.event` | yes | yes |
| `RETENTION_POLICY_UPDATED` | `RetentionPolicyService` (APP/retention) | yes | yes |
| `ROLE_CAPABILITIES_UPDATED` | `RoleCapabilityAdminController` (WEB/admin) | yes | yes |
| `ROLE_CAPABILITIES_UPDATE_REFUSED` | `RoleCapabilityAdminController` | yes | yes |
| `ROLE_CONFLICT_DETECTED` | `RoleConflictService` (APP/roles) | yes | yes |
| `ROLE_CONFLICT_ENDED` | `RoleConflictService` | yes | yes |
| `SEALED_ORIGINAL_DESTROYED` | `EraseHandlersConfiguration` (WEB/erase), through `DocumentContent.event`; constant in `SealedOriginalService` | yes | yes |
| `SENSITIVE_ACCESS_GRANT_ENDED` | `SensitiveAccessGrantStore` (task 0110b) | yes | yes |
| `SENSITIVE_ACCESS_GRANT_RETURNED` | `SensitiveAccessGrantStore` | yes | yes |
| `SENSITIVE_ACCESS_GRANT_USED` | `SensitiveAccessGrantStore` | yes | yes |
| `SENSITIVITY_REPORT_EXPORTED` | `SensitivityReportService` (APP/reports) | yes | yes |
| `SOURCE_FIELD_DEFINED` | `MetadataFieldAdminService` | yes | yes |
| `SOURCE_FIELD_REVISED` | `MetadataFieldAdminService` | yes | yes |
| `STEWARD_NOTICE_READ` | `StewardNoticeService` (APP/reports) | yes | yes |
| `STORAGE_FOLDER_CHECKED` | `StorageVolumeAdminService` (APP/storage) | yes | yes |
| `STORAGE_LEFTOVERS_REMOVED` | `LeftoverFilesJob` (WEB/storage, task 0108; actor `SYSTEM` / `storage-cleanup`, one per volume and daily run; details `partFiles`, `orphanFiles`, `failed`, `minAgeHours`; outcome `FAILED` when something could not be checked or removed) | yes | yes |
| `STORAGE_REPORT_EXPORTED` | `StorageReportService` (APP/reports) | yes | yes |
| `STORAGE_VOLUME_CREATED` | `StorageVolumeAdminService` | yes | yes |
| `STORAGE_VOLUME_UPDATED` | `StorageVolumeAdminService` | yes | yes |
| `SUBMISSION_CREATED` | `SubmissionService` | yes | yes |
| `SUPPORT_SESSION_ENDED` | `SupportSessionService` (APP/support; task 0110b; SYSTEM when by time). Details: `sessionId`, `endReason` (`EXPIRED`, `ENDED_BY_IT`, or task 0118 `ENDED_BY_SUPPORT` when Platform Operations ended its own session), `grantedBy`; for an early end also `endedBy` and `endedByRole` (`IT_ADMIN` or `PLATFORM_OPERATIONS_ADMIN`; task 0118). The audit sentence (`AuditSentences`) reads "… ended the support session" for both early ends | yes | yes |
| `SUPPORT_SESSION_GRANTED` | `SupportSessionService` | yes | yes |
| `SUPPORT_SESSION_USED` | `SupportSessionService` (written from `CapabilityPolicyService.recordSupportSessionUse`, at most once a minute per session, person and capability) | yes | yes |
| `TIME_ZONE_CHANGED` | `NotificationsController` | no | no |
| `USAGE_EXPORTED` | `UsageExports` (WEB/licensing) | yes | yes |

Actor types written: `USER` (a person), `SOURCE` (a sending system), `SYSTEM` (background work; the screens say "Vero"). Results (`AuditOutcome`): `SUCCESS` ("Done"), `DENIED` ("Refused"), `FAILED` ("Failed").

## Rules and limits

| Rule | Enforced in |
|---|---|
| The rows of `audit_events` and `audit_reports` are append-only for the application: changeset `037-sealed-audit-append-only.sql` adds triggers that refuse UPDATE, DELETE and TRUNCATE (`SDV-AUD-017`) and revokes those rights from PUBLIC and from every other role that is not the tables' owner. The tables' owner (Vero's database user) and a database superuser can still drop or disable the triggers; that is outside the application. Since task 0133 such a change is found by the audit chain (rule below); the remaining limit is a person with both the database and the server (key service login and anchor folder). Which actions are audited is a separate question: see "Every audit action written by the backend" | `037-sealed-audit-append-only.sql` |
| Task 0133: `audit_seals` and `audit_seal_keys` are append-only like `audit_events` (changeset `060-audit-integrity-append-only.sql`, the 037 trigger function); `audit_chain_heads` is updated by the sealer only. What the triggers can't stop (the owner switching them off) the chain finds: a changed, deleted, added or re-ordered row, a forged seal without the key, or cut-off newest rows (against the anchors). Findings name chain numbers, IDs and times, never a row's contents; a finding's key never holds the moving head | `060-audit-integrity*.sql`; `AuditIntegrityService.check`; `AuditIntegrityPostgresTest` |
| Task 0133: a row that can't be sealed (no key, the chain can't be read) rolls the whole transaction back with `SDV-AUD-019` (503): no action without its sealed audit row | `JdbcAuditChain` (`beforeCommit`) |
| Task 0133: only anchors written after the entity's last acknowledgement count; an entity is anchored only when it has no open findings; an acknowledgement needs an open finding of the person's entity and a reason of 1–500 characters (`SDV-AUD-020`) | `AuditIntegrityService.check`, `acknowledge` |
| A display name is added only when the event's actor is the person or sending system signed in for this request (same tenant and subject); background work and events about someone else get none; a failed sending-system lookup still writes the event without a name | `SessionNamedAuditEventPort.withName` |
| The caller's reference is added as `callerReference` only when the details are a JSON object that does not already have one | `SessionNamedAuditEventPort.withCallerReference` |
| Task 0114b: a decline's reason is never in the audit; `ACCESS_REQUEST_DECLINED` and `QUARANTINE_RELEASE_DECLINED` carry only `declineReasonGiven: true` (the text is kept on the request for the requester) | `AccessRequestService.decideOne`, `QuarantineService.decide` |
| A display name is stored trimmed and cut to 300 characters; blank becomes null | `JdbcFoundationRepository.auditParameters` |
| One page event per viewing and page, one preview event per viewing, under a transaction lock (`pg_advisory_xact_lock`) | `JdbcPageViewAuditRepository.appendOnce` |
| A viewing or print ID counts only if it is this person's own successful event for this document in this tenant, at or after `notBefore` | `JdbcPageViewAuditRepository.isViewing`, `isSealedViewing`, `isApprovedPrint` |
| List page size 1 to 200, default 50 (plain 400 `BAD_REQUEST` otherwise) | `AuditQueryService.search` |
| Filter lengths: action 120, actorType 40, actorId 300, targetType 80, targetId 300, correlationId 200, recordNumber 300; `from` not after `to` | `AuditQueryService.validate` |
| Level filter must be exactly `STANDARD`, `CONFIDENTIAL` or `HIGHLY_CONFIDENTIAL`, else `SDV-SEN-019`; it matches the level the event recorded then (`sensitivityLevel` or `level` in the details), never today's | `AuditQueryService.levelFilter`; `JdbcOperationalRepository.findRows` |
| Task 0107: `DOCUMENT_TEXT_SEARCHED` records the document's level (`sensitivityLevel`) and the person's roles like `DOCUMENT_VIEW_OPENED`, so the level filter finds searches; events written before have none. `DOCUMENT_TAG_ADDED` is written only when the tag was new. `DOCUMENT_PERMANENTLY_REDACTED` still carries no reason or regions: they are kept in `document_redaction_history` (changeset 053, see DATA-MAP), not in the audit trail. `ROLE_CAPABILITIES_UPDATED` is written in the same transaction as the overrides it reports. No new action codes | `DocumentViewerService.search`, `DocumentActionService.addTag`, `CorrectiveRedactionService.finalizeTransaction`, `RoleCapabilityAdminController.update` |
| Cursor is at most 300 characters and must decode to "time|event ID" | `AuditQueryService.decodeCursor` |
| Export: at most 10,000 rows, else 422 `EXPORT_TOO_LARGE` and nothing is exported or recorded; no cursor; `actions`/`excludeActions` at most 80 codes each, each shaped like an action code; an empty `actions` list is refused | `AuditQueryService.export`, `actionCodes`; `FoundationExceptionHandler.exportTooLarge` |
| Export is recorded before the file is handed back; if the record can't be written, nothing is exported (`SDV-SYS-017`) | `AuditQueryService.export`, `toJson` |
| Admin views never show a file name; a document is named by record number, document ID, effective level, received date and pages; old redaction events have `reason` and `regions` removed when read | `AuditQueryService.entries`; `JdbcOperationalRepository.findRows` |
| CSV cells are quoted; a cell starting with `= + - @`, tab or carriage return gets a leading apostrophe; file is UTF-8 with a byte-order mark | `AuditCsv.cell`, `AuditCsv.write` |
| Audit list and export need `VIEW_TECHNICAL_FAILURES` (403 `SDV-ROL-006` otherwise, audited as `AUTHORIZATION_DENIED`) | `OperationsController.requireTechnicalView` |
| Sealed report needs `GENERATE_AUDIT_REPORT`, else 403 `SDV-AUD-010` | `AuditReportController.actor` |
| Report days are `YYYY-MM-DD` (UTC), both included, first not after last, else `SDV-AUD-011` | `SealedAuditReportService.day`, `generate` |
| Report filters: action 120 and action-code shaped, outcome one of `SUCCESS`/`DENIED`/`FAILED`, recordNumber 300, sensitivityLevel 40 and a valid level, else `SDV-AUD-012` | `SealedAuditReportService.filters`, `outcome`; `generate` (maps the list's own refusals to `SDV-AUD-012`) |
| A report holds at most 10,000 events, else `SDV-AUD-013` and nothing is recorded | `SealedAuditReportService.generate` |
| Register row and `AUDIT_REPORT_GENERATED` are written in one transaction; if either fails, nothing is handed out (answer `SDV-SYS-017`) | `SealedAuditReportService.generate` |
| A report reference that is not a UUID of this entity gives 404 `SDV-AUD-014` | `SealedAuditReportService.find` |
| A fingerprint must be 64 characters `0-9a-f` (spaces trimmed, any case), else `SDV-AUD-015` | `SealedAuditReportService.verify`; screen check `auditReportWords.ts` › `pastedFingerprint` |
| The register list shows at most 200 reports, newest first | `SealedAuditReportService.LIST_LIMIT` |
| The fingerprint is the SHA-256 of the whole CSV, stamp included; the PDF is made from the stored CSV; characters the PDF font can't show become "?" | `SealedAuditReportService.sha256`; `SealedAuditPdf.write`, `safe` |
| Database checks on `audit_reports`: non-empty `generated_by`, `range_from < range_to`, `row_count >= 0`, fingerprint `^[0-9a-f]{64}$`, non-empty CSV | `037-sealed-audit.sql` |
| Screen: custom dates where From is after To disable Export | `AuditLog.tsx` (`badDates`) |
| Screen: report form needs both days, as `YYYY-MM-DD`, first not after last | `auditReportWords.ts` › `periodProblem` |

## Settings

The limits (50/200 per page, 10,000 rows, 80 action codes, 200 reports in the register) are constants in `AuditQueryService` and `SealedAuditReportService`. Task 0133, `AuditIntegrityConfiguration`:

| Property (environment) | Default | What it does |
|---|---|---|
| `sdv.audit.anchor-folder` (`SDV_AUDIT_ANCHOR_FOLDER`) | blank: on a new install the start is refused (`SDV-AUD-021`, Q-25 (a): changeset 060 applied in the schema step's first run, `AuditIntegrityConfiguration.newInstall`); on an upgraded database anchors are off (warning `SDV-AUD-022`) | the folder of `vero-audit-anchors.log`; apart from the documents and the database backup, shared by every Vero of the installation |
| `sdv.audit.first-check-delay-ms` | `60000` | the first incremental check after a start |
| `sdv.audit.check-every-ms` | `300000` | the incremental check (new rows) |
| `sdv.audit.full-check-cron` | `0 30 3 * * *` | the full check (every row) |

## Tests

Backend (all in `backend/sdv-web/src/test`): `AuditExportTest`, `AuditLevelFilterTest`, `AuditReportControllerTest`, `AuditRolesTest`, `JdbcAuditActionFilterSqlTest`, `JdbcPageViewAuditRepositorySqlTest`, `ProblemsAndAuditRecordsTest`, `RecordOpenAuditTest`, `RestrictedNamesInAdminViewsTest`, `SealedAuditPostgresTest`, `SealedAuditReportServiceTest`, `SessionNamedAuditEventPortTest`, task 0133: `AuditIntegrityPostgresTest` (edit, delete, insert, forge, re-order, cut-off with acknowledge, earlier rows, rollback, page views, key service down), `AuditWritePerfPostgresTest` (the write's cost with and without sealing), `AuditSealTest`, `FileAuditAnchorsTest`, `AuditIntegrityControllerTest`, `ChainLockWaitsTest`, `VeroMonitoringTest`, `DocumentViewerServicePageViewTest`, `DocumentViewerServicePreviewsTest`, `DocumentViewerCodesTest`, `StoredJsonBaselineTest`.

Frontend: `frontend/sdv-ui/src/r7/auditReportWords.test.ts`, `auditIntegrity.test.tsx` (task 0133); the screen tour `frontend/sdv-ui/e2e/sdv-screen-tour.spec.ts` visits the Audit screens. No unit test covers `auditWords.ts`.

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditCsv.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditIntegrityService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditQueryService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditSentences.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditCsv.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditPdf.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditReportService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditAnchors.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditChainReader.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditEventPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditQueryPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditReportRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditSealKeys.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AuditSealer.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/PageViewAuditPort.java`
`backend/sdv-audit/src/main/java/com/sdv/platform/audit/AuditModule.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/audit/AuditEvent.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/audit/AuditOutcome.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/audit/AuditSeal.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/audit/ChainLockWaits.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/audit/JdbcAuditChain.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/audit/JdbcAuditChainReader.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/audit/JdbcAuditReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/audit/JdbcAuditSealKeyStore.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcPageViewAuditRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/AuditReportController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/audit/AuditIntegrityConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/audit/AuditIntegrityController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/audit/ChainSealKeys.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/audit/FileAuditAnchors.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionNamedAuditEventPort.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionNamedPageViewAuditPort.java`
`frontend/sdv-ui/src/r7/AuditIntegrity.tsx`
`frontend/sdv-ui/src/r7/AuditLog.tsx`
`frontend/sdv-ui/src/r7/AuditReports.tsx`
`frontend/sdv-ui/src/r7/auditIntegrityRules.ts`
`frontend/sdv-ui/src/r7/auditReportWords.ts`
`frontend/sdv-ui/src/r7/auditWords.ts`

Related code mapped in other areas: `OperationsController` and `JdbcOperationalRepository` (Operations: the audit list endpoint and its query), `JdbcFoundationRepository` (the insert into `audit_events`), `AuthorizationService` (Roles: `AUTHORIZATION_DENIED`), `Governance.tsx` (Reports and governance) and `TenantAdmin.tsx` (Tenants) which host the Audit report tab.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `frontend/sdv-ui/src/r7/auditWords.ts:40` | fixed | The screen's sentences have no entry for 38 action codes the backend writes (for example `DOCUMENT_ACCESS_REFUSED`, `ACCESS_REQUEST_*`, `DOCUMENT_SENSITIVITY_RAISED`, `ROLE_CONFLICT_DETECTED`, `USAGE_EXPORTED`), so the Audit list shows "who · Humanized code" where the CSV export (`AuditSentences`) shows a sentence, although `AuditSentences.java:11-13` says the two must say the same thing. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditSentences.java:66` | later | No server sentence for 11 written codes (`APPROVAL_LINK_USED`, `FIRST_START_REFUSED`, `INTAKE_FAILED`, `NOTIFICATION_CHANNELS_CONNECTED`, `NOTIFICATION_RECIPIENT_ADDED`, `NOTIFICATION_RECIPIENT_REMOVED`, `NOTIFICATION_SETTING_CHANGED`, `RECORD_SENSITIVITY_KEPT`, `RECORD_SENSITIVITY_SET`, `SENSITIVE_ACCESS_GRANT_RETURNED`, `TIME_ZONE_CHANGED`); exports and sealed reports fall back to the humanized code. **Partly fixed in task 0132:** `SENSITIVE_ACCESS_GRANT_RETURNED` is worded on both sides; the 10 actions with no words on either side are BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/auditWords.ts:45` | fixed | The screen says why a download failed and (line 84) "searched all fields", while `AuditSentences.java:77` and `:90` do not, so screen and export sentences differ for `DOCUMENT_DOWNLOAD_FAILED` and `BUSINESS_SEARCH`. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/auditWords.ts:23` | fixed | The screen's capability words lack `GENERATE_AUDIT_REPORT` and `VIEW_RESTRICTIONS`, which the server copy has (`AuditSentences.java:35-36`), so a refused sealed-report attempt reads "tried to do something" on screen. **Gone by task 0132:** already true in today's code. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditSentences.java:22` | fixed | The capability words use `DOWNLOAD_PDF`, but the capability is `DOWNLOAD_CURRENT_PDF` (`Capability.java`), so a refused download reads "tried to do something without permission" in the export; the screen copy has the same key (`auditWords.ts:24`). **Fixed in task 0131:** the key is `DOWNLOAD_CURRENT_PDF` in both lists; `CapabilityWordsTest` checks every key in both is a real capability (`AuditExportTest`'s data corrected to the real name). |
| `frontend/sdv-ui/src/r7/auditReportWords.ts:48` | fixed | The screen writes the level filter in words ("Level: Confidential") and says it matches the report's stamp, but the stamp in the CSV and PDF writes the code ("Level: CONFIDENTIAL", `SealedAuditCsv.java:58`). **Fixed in task 0131:** the stamp writes the level in words too (`SealedAuditCsv.levelName`, so the CSV and the PDF; `SealedAuditStampWordsTest`). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditReportService.java:146` | fixed | A failed register or audit write answers `SDV-SYS-017` (`InternalCheckFailed.auditNotWritten`), while `docs/api/error-codes.md:558` documents `SDV-AUD-016` for it; `SdvErrorCode.AUD_016` is never used in main code. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditReportService.java:300` | unused | `text(byte[])` has no caller in main or test code. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditQueryService.java:244` | fixed | The Javadoc for `levelFilter` (SDV-SEN-019) sits above `sealedEntries`, directly before that method's own Javadoc, so it documents nothing. **Fixed in task 0132.** |
| `backend/sdv-audit/src/main/java/com/sdv/platform/audit/AuditModule.java:7` | unused | The `sdv-audit` module holds only this empty placeholder class (no callers); the audit code lives in `sdv-application`, `sdv-persistence` and `sdv-web`. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/audit/SealedAuditReportService.java:61` | fixed | The register lists only the newest 200 reports and has no paging (`AuditReportController.java:51`), so older reports can't be found on screen; no guide says so. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/AuditReports.tsx:38` | fixed | The register is requested before the `can('GENERATE_AUDIT_REPORT')` check at line 44, so a person without the capability who reaches the tab sends a refused request that is audited as `AUTHORIZATION_DENIED`. **Fixed in task 0131:** the register is asked for only when the person may generate reports (`loadIfAllowed`, `auditReportsLoad.test.ts`). |
| `docs/guides/business-admin-guide.md:174` | fixed | The guide sends Business Admins to "the audit" (and `Reports.tsx:376` says "Who and when is in the audit trail"), but the audit list needs `VIEW_TECHNICAL_FAILURES`, which a Business Admin doesn't have (`OperationsController.java:120`, `RoleCapabilities.java:29`). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/AuditLog.tsx:16` | fixed | The list's periods (Today, Last 7/30 days, custom days) are worked out in the browser's own time zone, while the sealed report uses UTC days and the reports use the entity's zone; nothing on screen says which. **Fixed in task 0132.** |
