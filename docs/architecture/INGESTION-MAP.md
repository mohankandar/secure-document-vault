# Ingestion map (sending systems, submissions, integrations)

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

Other systems in the company ("sending systems") deliver documents to Vero through its intake API. A delivery is a
**submission**: it says how many documents will come, can list them by ID, and carries the record's values (for example
a contract number). The documents are then uploaded one by one as PDFs. IT Admins set up each sending system (its key,
the fields it sends, how it signs in and its limits) on the **Integrations** screen, and can pause or restart it. Every
refused or failed intake request is recorded, so the Daily intake report and IT's Problems list can show it.

## Who uses it

| Who | Role / sign-in | What they do |
|---|---|---|
| A sending system | A machine sign-in (`IngestionSourcePrincipal`), never a person | Creates submissions, uploads PDFs, reads its own submissions, retries finishing a document |
| IT Admin | `IT_ADMIN` (capability `CONFIGURE_INGESTION_SOURCES`) | Adds, edits, pauses and restarts sending systems; sees each one's activity |
| IT Admin | `IT_ADMIN` (capability `CONFIGURE_STORAGE_KEY_PROVIDER`) | Storage volumes (controller lives in this package; see the documents and storage map) |
| Business user, Stewards | `SEARCH_RECORDS` | Get a default sending system in Records and Home (`sourceChoice.ts`) |

Screens:

- `frontend/sdv-ui/src/r7/Integrations.tsx`: IT › Integrations (shown inside `TenantAdmin.tsx`). List of sending
  systems, one card per system, three-step editor (`SourceEditor`), pause dialog.
- `frontend/sdv-ui/src/r7/sourceChoice.ts`: no screen of its own; used by `Records.tsx` to pick
  which sending system is searched first.
- Refused intake attempts appear in IT › Problems and in the Daily intake report (operations and reports maps).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Create a delivery (submission): check the sender, the count, the list of expected documents, the field values and the record's level; repeat-safe by `sourceSubmissionId` | `SubmissionController.create` › `SubmissionService.create`, `MetadataValueValidator.validate` | `POST /api/v1/ingestion/submissions` (201 new, 200 exact retry) | `submissions`, `submission_expected_documents`, record values through `RecordValuesPort` (records map), `record_sensitivity_levels` | `SUBMISSION_CREATED` (field keys, never values); `RECORD_SENSITIVITY_SET`, `RECORD_SENSITIVITY_RAISED`, `RECORD_SENSITIVITY_KEPT` |
| Read one submission with its progress ("2 of 4 received", missing IDs) | `SubmissionController.get` › `SubmissionService.get` / `details` | `GET /api/v1/ingestion/submissions/{submissionId}` | reads `submissions`, `submission_expected_documents`, `documents`, `document_duplicate_receipts`; may set `submissions.status='INCOMPLETE'` | none |
| Find a submission by the sender's own ID | `SubmissionController.getBySourceIdentity` › `SubmissionService.getBySourceSubmissionId` | `GET /api/v1/ingestion/submissions?sourceSubmissionId=…` | same as above | none |
| Mark a submission incomplete when its waiting time is over and documents are still missing | `SubmissionService.refreshIncompleteStatus` › `JdbcSecureIngestionRepository.markSubmissionIncompleteIfDue` | (inside the two reads above) | `submissions` | none |
| Upload one PDF into a submission (with optional document level header) | `DocumentIntakeController.upload` › `DocumentIntakeService.receive` (documents map) | `POST /api/v1/ingestion/submissions/{submissionId}/documents` (`application/pdf`; 201 new, 200 retry or exact duplicate) | `documents`, `document_storage_refs`, `document_crypto_metadata`, `submission_expected_documents`, `submissions`, `document_duplicate_receipts`, `steward_notices` | `DOCUMENT_RECEIVED`, `DOCUMENT_DUPLICATE_RECEIVED`, `DOCUMENT_UNCORRECTED_COPY_RECEIVED`, `DOCUMENT_SENSITIVITY_RAISED` (written by `DocumentIntakeService`) |
| Refuse a record level sent on an upload | `RecordSensitivityGuard.refuseIfPresent` | header `X-SDV-Record-Sensitivity-Level` on the upload | none | `INTAKE_REFUSED` (via `IntakeRefusals`) |
| List a submission's documents | `DocumentIntakeController.list` › `DocumentIntakeService.list` | `GET /api/v1/ingestion/submissions/{submissionId}/documents` | `documents` | none |
| Retry finishing a document that failed | `DocumentIntakeController.retryFinalization` › `DocumentIntakeService.retryFinalization` | `POST /api/v1/ingestion/submissions/{submissionId}/documents/{documentId}/retry-finalization` | `documents` | (documents map) |
| Store submission, expected-document and document rows; count received (documents plus exact duplicates); decide COMPLETE or RECEIVING | `JdbcSecureIngestionRepository` (`insertIfAbsent`, `insertExpectedDocuments`, `countReceived`, `updateSubmissionAfterReceipt`, `markExpectedDocumentReceived`, …) | (inside intake) | `submissions`, `submission_expected_documents`, `documents`, `document_duplicate_receipts`, `document_storage_refs`, `document_crypto_metadata`, `steward_notices`, reads `audit_events` for corrected originals | none |
| Limit how often one sending system may call intake | `IntakeRateLimit.preHandle` / `take` (token bucket per `sourceId`, per process) | every `/api/v1/ingestion/**` | none | none (503 answer, then `INTAKE_REFUSED`/`INTAKE_FAILED` by `IntakeRefusals` if a known system) |
| Stop new intake when the licence does not allow it | `@LicensedIntake` on create, upload, retry; enforced by `LicenceGate` (licensing map) | the three `POST` intake addresses | none | (licensing map) |
| Record every error answer on an intake address: for a known sending system one audit event; otherwise one counted row per minute for Problems | `IntakeRefusals.answered` (called by `FoundationExceptionHandler` and `SdvErrorController`) | any `/api/v1/ingestion/…` answered 4xx/5xx | `audit_events`; `unidentified_intake_attempts` (via `UnidentifiedIntakeAttemptRepository`, implemented by `JdbcUnidentifiedIntakeAttemptRepository`) | `INTAKE_REFUSED` (outcome `DENIED`, 4xx, `POST` only) or `INTAKE_FAILED` (outcome `FAILED`, 5xx) |
| List the tenant's sending systems | `FoundationAdminController.listSources` › `IngestionSourceAdminService.list`; `Integrations.tsx` (`itSources`) | `GET /api/v1/admin/ingestion-sources` | `ingestion_sources` | none |
| Show the tenant's standard limits (used when a system sets none) | `FoundationAdminController.standardLimits` › `IngestionSourceAdminService.standardLimits`; `Integrations.tsx` (`itStandardLimits`, `limitInUse`) | `GET /api/v1/admin/ingestion-sources/standard-limits` | `tenants` (guardrails) | none |
| Read one sending system | `FoundationAdminController.getSource` › `IngestionSourceAdminService.get` | `GET /api/v1/admin/ingestion-sources/{sourceId}` | `ingestion_sources` | none |
| Add a sending system (`ACTIVE` unless the request's optional `status` says `PAUSED`; task 0107) | `FoundationAdminController.createSource` › `IngestionSourceAdminService.create`; `Integrations.tsx` `SourceEditor.save` (`itCreateSource`) | `POST /api/v1/admin/ingestion-sources` (201) | `ingestion_sources` | `INGESTION_SOURCE_CREATED` |
| Edit, pause (`DISABLED`) or restart (`ACTIVE`) a sending system, and set its own limits | `FoundationAdminController.updateSource` › `IngestionSourceAdminService.update`; `Integrations.tsx` `setStatus`, `SourceEditor.save` (`itUpdateSource`) | `PUT /api/v1/admin/ingestion-sources/{sourceId}` | `ingestion_sources` | `INGESTION_SOURCE_UPDATED` |
| Show a system's activity (deliveries, documents, last delivery, last failure) | `FoundationAdminController.sourceOperations` › `SourceOperationsService.summarize` › `JdbcSourceOperationalQueryRepository.summarize`; `Integrations.tsx` `statusLine` (`itSourceSummary`) | `GET /api/v1/admin/ingestion-sources/{sourceId}/operations` | reads `submissions`, `documents` | none |
| Edit the fields a system sends (from the Integrations editor) | `Integrations.tsx` `SourceEditor.save` (`itFields`, `itUpsertField`, `caseFields`) › `MetadataFieldAdminService` (records and fields map) | `GET /api/v1/admin/ingestion-sources/{sourceId}/source-fields`, `PUT …/source-fields/{fieldKey}` | (records and fields map) | (records and fields map) |
| Storage volumes: list, add, check a folder, read, update, placement preview | `StorageAdminController` › `StorageVolumeAdminService` (documents and storage map); rows in `JdbcSecureIngestionRepository` (`StorageVolumeRepository`) | `GET`/`POST /api/v1/admin/storage-volumes`, `POST …/check`, `GET`/`PUT …/{volumeId}`, `GET …/placement-preview?requiredBytes=` | `storage_volumes` | (documents and storage map) |
| Pick the sending system Records and Home search first | `sourceChoice.ts` (`searchableSources`, `canBeDefault`, `pickDefault`, `defaultSource`, `rememberSourceChoice`) | none (uses the search schema already loaded) | browser `localStorage` key `vero.records.sourceId` | none |

## Rules and limits

Intake (sending systems):

- The caller must be a sending-system sign-in; a person's sign-in is not accepted (`SecurityContextFacade.requireIngestionSourcePrincipal`, used by `SubmissionController`, `DocumentIntakeController`).
- The tenant must be active (`ActiveTenant.require`, used by `SubmissionService`, `IngestionSourceAdminService`).
- The sending system must belong to the tenant and be `ACTIVE`; unknown and paused get the same answer: 403 `SDV-INT-005` (`ActiveSource.require`).
- No submission of this sending system with this ID: 404 `SDV-INT-004` (`ActiveSource.noSuchSubmission`; also `JdbcSecureIngestionRepository.lockSubmission`).
- No body, `expectedDocumentCount` below 1, `sourceSubmissionId` missing or over 200 characters: 400 `SDV-INT-006` (`SubmissionService.canonicalize`, `requireText`).
- Expected-document list: more than `expectedDocumentCount`, an ID listed twice, an ID blank or over 200 characters, or a count over the limit: 400 `SDV-INT-007`. The limit is the smaller of the tenant's `maxDocumentsPerSubmission` guardrail and the system's own (`SubmissionService.effectiveMaxDocuments`). The database also allows 1 to 100000 (`001-foundation-core.sql`).
- Field values: a key not configured for the system, a required field missing or blank, a null, a key blank or over 100 characters, or a value that is not a plain JSON value: 400 `SDV-INT-008` (`SubmissionService.validateMetadata`, `canonicalize`; `SubmissionController.CreateSubmissionRequest.toCommand`).
- A value that breaks its field's type (`INTEGER`, `DECIMAL`, `DATE`, `DATETIME`, `BOOLEAN`, `EMAIL`, `UUID`), `exactLength`, `minLength`, `maxLength`, `pattern`, `min` or `max`, or is over 512 characters: 400 `SDV-INT-009`; the message names the field and rule, never the value (`MetadataValueValidator`).
- A field's own stored rule that cannot be used (bad pattern, unreadable rules, a pattern that takes over 250 ms): 500 `SDV-INT-010`, Vero's setup problem (`MetadataValueValidator.matches`, `validate`).
- The same `sourceSubmissionId` sent again: same content gives the first answer (200, `idempotentReplay: true`); different content gives 409 `SDV-INT-011`; different only in `recordSensitivityLevel` gives 409 `SDV-SEN-004` (`SubmissionService.ensureSameCreateRequest`, `requestFingerprint`, SHA-256 kept in `submissions.create_request_sha256`).
- A document level (`sensitivityLevel`) on the submission is refused: 400 `SDV-SEN-006` (`SubmissionController.CreateSubmissionRequest.toCommand`). A record level on an upload (`X-SDV-Record-Sensitivity-Level`) is refused: 400 `SDV-SEN-005` (`RecordSensitivityGuard`).
- `recordSensitivityLevel` must be an exact level name; it may set or raise the record's level, never lower it (lower or equal is kept and audited, not refused) (`SubmissionService.applyRecordLevel`).
- Upload checks (identity, headers, size, PDF content, duplicates; codes `SDV-INT-012` to `SDV-INT-022`, `SDV-SEN-001`, `SDV-SEN-003`) are in `DocumentIntakeService` (documents map). The PDF size limit is the smaller of the tenant's and the system's `maxPdfBytes`.
- A submission is `COMPLETE` when received (documents plus exact duplicates) reaches the count and no listed ID is still `EXPECTED`; otherwise `RECEIVING` (`JdbcSecureIngestionRepository.updateSubmissionAfterReceipt`). It becomes `INCOMPLETE` when the last activity is older than the smaller of the tenant's and the system's `incompleteAttentionHours` and documents are missing (`SubmissionService.refreshIncompleteStatus`).
- Rate limit: each sending system may make `sdv.limits.intake-requests-per-minute` requests a minute in one Vero process (a refilling bucket of one minute's worth); over it: 503 `SDV-SYS-018` with `Retry-After`. A value outside 60 to 1000000 stops the start with `SDV-SYS-005` (`IntakeRateLimit`).
- Licence: create, upload and retry are refused when the licence does not allow intake (`SDV-LIC-001`, `SDV-LIC-002`; `LicenceGate`).
- Refusal recording never includes a message, a token, a file name, content or a header value other than the upload's own ID; IDs are cut to 200 characters; unknown HTTP methods become `OTHER`; addresses keep at most 6 parts with IDs blanked to `{id}`. A failure to record never changes the answer (`IntakeRefusals`).
- Unidentified attempts are counted one row per tenant, caller address, method, address, status and code per minute; past the per-minute row limit new callers share a `(many addresses)` row; rows are kept 30 days (`UnidentifiedIntakeAttemptRepository`, `KEEP_DAYS`, `MANY_CALLERS`).

Sending-system administration:

- Needs `CONFIGURE_INGESTION_SOURCES` (IT Admin) (`FoundationAdminController.require`).
- `sourceKey`: 1 to 100 characters, letters, digits, `.`, `_`, `-`, starting with a letter or digit; unique in the tenant; cannot change after creation (`IngestionSourceAdminService.validateSourceKey`, `create`, `update`). The screen checks the same pattern (`Integrations.tsx` `SOURCE_KEY`).
- `displayName` and `credentialReference` are required (not blank); `authType` required; `status` required on update (`IngestionSourceAdminService.validateText`). Database lengths: `display_name` 200, `credential_reference` 300 (`001-foundation-core.sql`).
- Each own limit, when set, must be above zero (`IngestionSourceAdminService.validateLimits`; database checks too). Intake always uses the smaller of the tenant's guardrail and the system's own (`SubmissionService`, `DocumentIntakeService`; shown the same way by `Integrations.tsx` `limitInUse`).
- These refusals carry no `SDV-…` code: `IllegalArgumentException` becomes 400 `BAD_REQUEST`, `NoSuchElementException` 404 `NOT_FOUND` (`FoundationExceptionHandler`).
- Vero stores only where a secret is kept (`credentialReference`), never the secret (`Integrations.tsx` text; no secret column in `ingestion_sources`).

Default sending system (`sourceChoice.ts`):

- Only a system with at least one searchable field is offered; only one that also holds a record can be the default.
- Order: the person's last choice in this browser; else the active system that delivered most recently; else a paused one that delivered most recently; else none, and the screens show `NOTHING_TO_SEARCH`.

## Settings

| Setting (environment variable) | Default | What it changes | Read by |
|---|---|---|---|
| `sdv.limits.intake-requests-per-minute` (`SDV_INTAKE_REQUESTS_PER_MINUTE`) | 6000 | Requests a minute per sending system per process (60 to 1000000) | `IntakeRateLimit` |
| `sdv.limits.submission-body-bytes` (`SDV_MAX_SUBMISSION_BODY_BYTES`) | 8388608 | Largest submission JSON body (413 `SDV-SYS-019`) | `RequestBodyLimitFilter` (foundation) |
| `sdv.problems.unidentified-attempts.max-rows-per-minute` (`SDV_UNIDENTIFIED_ATTEMPTS_MAX_ROWS_PER_MINUTE`) | 100 | Rows a minute before new caller addresses share one row (1 to 10000, else `SDV-SYS-005` at start) | `JdbcUnidentifiedIntakeAttemptRepository` |
| `sdv.pdf.*` (`SDV_PDF_*`) | see `application.yml` | PDF reading on upload | `DocumentIntakeService` side (documents map) |
| Tenant guardrails `maxPdfBytes`, `maxPagesPerPdf`, `maxDocumentsPerSubmission`, `maxAggregateSubmissionBytes`, `incompleteAttentionHours` | per tenant | Standard limits; a system's own limit can only lower them | `IngestionSourceAdminService.standardLimits`, `SubmissionService`, `DocumentIntakeService` |
| Per-system limits (columns `max_pdf_bytes`, `max_pages_per_pdf`, `max_documents_per_submission`, `max_aggregate_submission_bytes`, `incomplete_attention_hours` in `ingestion_sources`) | null (use the standard) | Lower limits for one system | same |
| Browser `localStorage` `vero.records.sourceId` | none | Last chosen sending system in Records | `sourceChoice.ts` |

Settings file: `backend/sdv-web/src/main/resources/application.yml`.

## Tests

- Submission: `SubmissionServiceTest`, `MetadataValueLimitsTest` (with `MetadataValueLimitsTestFields`), `RecordSensitivityIntakeTest`, `DocumentSensitivityIntakeTest`.
- Codes end to end: `IntakeCodesTest` (`SDV-INT-004` to `SDV-INT-018` through the real services and error handler).
- Upload and duplicates: `DocumentDuplicateIntakeTest`, `DuplicateIntakePostgresTest` (with `TestPdfs`).
- Refusal recording and unidentified attempts: `IntakeRefusalsTest`, `UnidentifiedIntakeAttemptPostgresTest`, `IntakeReportServiceTest`, `IntakeReportPostgresTest`, `IntakeOutcomeCheckTest`.
- Rate limit: `IntakeRateLimitTest`.
- Sign-in and contract of the intake API: `IngestionContractTest` (security tests).
- Sending systems: `StandardLimitsTest`, `SourceActivitySqlTest`, `SearchSchemaSourceStateTest`.
- Storage volumes (controller in this package): `StorageFolderCheckTest`.
- Frontend: no unit test for `Integrations.tsx` or `sourceChoice.ts`; the screen tour `e2e/sdv-screen-tour.spec.ts` opens Integrations.

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/submission/CreateSubmissionCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/submission/SubmissionProgress.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/submission/SubmissionDetails.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/submission/SubmissionService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/submission/MetadataValueValidator.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/source/CreateIngestionSourceCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/source/SourceOperationsService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/source/IngestionSourceAdminService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/source/ActiveSource.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/source/UpdateIngestionSourceCommand.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/submission/ExpectedDocumentState.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/submission/Submission.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/submission/SubmissionStatus.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/submission/SubmissionExpectedDocument.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/source/IngestionSourceStatus.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/source/IngestionSourceAuthType.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/source/IngestionSource.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/source/SourceLimits.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/ingestion/JdbcSecureIngestionRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/source/JdbcSourceOperationalQueryRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/RecordSensitivityGuard.java` (also sensitivity)
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/StorageAdminController.java` (storage)
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/IntakeRefusals.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/DocumentIntakeController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/SubmissionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/IntakeRateLimit.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/DocumentIntakeRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/IngestionSourceRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/SubmissionRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/UnidentifiedIntakeAttemptRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/SourceOperationalQueryPort.java`
`frontend/sdv-ui/src/r7/Integrations.tsx`
`frontend/sdv-ui/src/r7/sourceChoice.ts` (search)

Related, described in other maps: `DocumentIntakeService` (documents), `FoundationAdminController` and `FoundationExceptionHandler` (foundation), `JdbcFoundationRepository` (implements `IngestionSourceRepository`), `JdbcUnidentifiedIntakeAttemptRepository` (operations), `LicenceGate` and `LicensedIntake` (licensing). Changesets: `001-foundation-core.sql`, `004-secure-ingestion-checkpoint-a.sql`, `024-record-sensitivity-levels.sql`, `029-document-duplicate-receipts.sql`, `032-steward-notices.sql`, `033-unidentified-intake-attempts.sql`, `034-unidentified-intake-attempt-counts.sql`.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `frontend/sdv-ui/src/r7/Integrations.tsx:260` | fixed | **Fixed in task 0107 item 4:** the create call carries `status` and `limits`, one call. Was: A new system is created `ACTIVE` (the create call takes no status) and only then paused by a second call, so "Save as paused" leaves it able to receive in between, and still `ACTIVE` with no own limits if the second call fails. |
| `frontend/sdv-ui/src/r7/Integrations.tsx:244` | later | The screen treats source keys as taken case-insensitively, while the server and the unique key `(tenant_id, source_key)` compare them exactly (`JdbcFoundationRepository.java:106`), so the two rules differ. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/source/IngestionSourceAdminService.java:131` | fixed | `displayName` and `credentialReference` are only checked for blank, not for length, so values over 200 / 300 characters reach the database and fail there instead of getting a clear refusal. **Fixed in task 0131:** refused above 200 / 300 characters (`DISPLAY_NAME_MAX`, `CREDENTIAL_REFERENCE_MAX`); `SourceChecksTest`. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/source/IngestionSourceAdminService.java:85` | later | Sending-system admin refusals have no `SDV-…` code (plain `BAD_REQUEST` / `NOT_FOUND`), unlike the intake refusals and the "stable codes" rule in `SdvErrorCode`. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/source/IngestionSourceAdminService.java:122` | fixed | `requireActiveTenant` assigns a local `tenant` that is never used. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/source/SourceOperationsService.java:21` | fixed | The activity summary does not check that the tenant is active, while every other sending-system read does (`IngestionSourceAdminService.requireActiveTenant`). **Fixed in task 0131:** `summarize` runs `ActiveTenant.require` first (SDV-AUT-009); `SourceChecksTest`. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/source/JdbcSourceOperationalQueryRepository.java:27` | fixed | "Last failure" is the latest `ingested_at` of a failed document (when it arrived), not when it failed, yet `Integrations.tsx:149` shows it as "Last problem: <date>". **Fixed in task 0131 (screen words):** no failure time is kept, so the card says "The latest failed document arrived <date>." (`itStatusRules.failedDocumentWords`, tested); no schema change. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/submission/SubmissionService.java:259` | later | `INCOMPLETE` is written to `submissions.status` only when the sender reads the submission (a GET that writes), while operations work it out again in SQL (`JdbcOperationalRepository.java:238`), so the stored status can lag. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/submission/SubmissionService.java:116` | unused | Test-support constructors and two in-class fake repositories (`EmptyDocumentIntakeRepository` at line 480, `NoRecordLevelRepository` at line 525) live in production code for older unit tests. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/port/DocumentIntakeRepository.java:26` | unused | `countDocuments(tenantId, submissionId)` has no caller in main code (received counts use `countReceived`). Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/StorageAdminController.java:19` | later | Storage-volume administration sits in the `web.ingestion` package, so its package says nothing of what it does. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/ingestion/JdbcSecureIngestionRepository.java:32` | later | The ingestion repository also implements `StorageVolumeRepository` (`storage_volumes`), mixing two areas in one class. **Later (task 0132):** BACKLOG item 9. |
