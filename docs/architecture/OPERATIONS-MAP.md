# Operations and monitoring map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

This area tells the people who run Vero whether it is healthy and what to do when it is not. It answers health and
readiness probes, runs Vero's own checks every minute, lists problems (documents that could not be stored, stuck
documents, deliveries missing documents, intake requests from unknown callers), shows "About this installation", and
gives support a diagnostic bundle without secrets. It also holds the one error body every failure leaves Vero with
(`code`, `message`, `reference`, `timestamp`), the catalog of `SDV-…` error codes, the request reference
(correlation ID), the request size limits and the checks that stop a wrongly set up start.

## Who uses it

| Role | What they see |
|---|---|
| Platform Operations Admin (`PLATFORM_OPERATIONS_ADMIN`) | Platform operations area: Overview, Problems, Storage (read-only), Health (services, cleanup), Checks, Audit log, About (task 0116; a session bar on top, and a no-session page when none is open; task 0118: the bar shows the session's reason and End session, Platform Operations' early end of its own session). Task 0110b: only in an entity whose IT Admin has a support session open (`SupportSessionGate`); otherwise nothing there but `GET /api/v1/support-session` |
| IT Admin (`IT_ADMIN`) | IT › Problems (with the Checks list and the diagnostic bundle), IT › About (with the licence) |
| Every signed-in person | `GET /api/v1/system/info` (version and status; profiles and database state only with `VIEW_TECHNICAL_FAILURES`) |
| Load balancers, orchestrators (no sign-in) | `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info` |
| Sending systems and every caller | the error body, `X-Correlation-Id`, `Retry-After` on the busy answer |

Both technical roles hold the capability `VIEW_TECHNICAL_FAILURES` (`backend/sdv-security/.../RoleCapabilities.java`);
Platform Operations only inside a support session (task 0110b, SECURITY-MAP). The `/actuator/health/dependencies` details
are shown only to `IT_ADMIN` (`application.yml`, `management.endpoint.health.roles`; Platform Operations removed in 0110b).

Screens (all in `frontend/sdv-ui/src/r7/`): `Operations.tsx` (Overview, Storage, Health tabs and the area frame),
`Problems.tsx`, `Checks.tsx`, `About.tsx`; words in `opsWords.ts`, `problemWords.ts`, `checkWords.ts`. IT reaches
`Problems` and `About` through `TenantAdmin.tsx`; the shell reads `/api/v1/operations/summary` for its badge
(`Shell.tsx`).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Overall health, used by probes. Liveness is the process only; readiness is the database version, a database ping, the sign-in hub's keys and the erase log | `WEB/schema/DatabaseSchemaHealthIndicator`, `DatabaseConnectionHealthIndicator`, `ReadinessOnly`; `application.yml` health groups | `GET /actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness` | `databasechangelog`, platform version tables (read) | none |
| Readiness says "busy" with `SDV-SYS-018` and `Retry-After` when the only reason is a full connection pool | `WEB/schema/ReadinessBusyAnswer.doFilterInternal` | `GET /actuator/health/readiness` | none | none |
| Task 0110b. Technical view of one document for IT (and Platform Operations in a support session): status, sending system, type, size, pages, dates, attempts and error code, storage volume, quarantined; any level; never content | `WEB/operations/OperationsController.technicalDocument` (`VIEW_TECHNICAL_FAILURES`); `APP/operations/TechnicalDocumentService.view`; `PER/grants/JdbcTechnicalDocumentRepository` | `GET /api/v1/operations/documents/{documentId}` | `documents`, `ingestion_sources`, `document_storage_refs`, `storage_volumes`, `quarantined_documents` (read) | `DOCUMENT_TECHNICAL_VIEWED` |
| Vero's own checks, every 60 s, beside platform-core's: database version, busy answers, storage, unidentified intake attempts, key service, erase log, login system, audit integrity (task 0133: the last result of the audit check, which runs on its own schedule; `SDV-AUD-018` not working, `SDV-AUD-022` partly guarded) | `WEB/monitoring/VeroMonitoringConfiguration` (beans `veroSchemaCheck`, `veroBusyCheck`, `veroStorageCheck`, `veroIntakeAttemptsCheck`, `veroKeyServiceCheck`, `veroEraseLogCheck`, `veroLoginSystemCheck`, `signInKeysCheck`, `veroAuditIntegrityCheck`; `auditIntegrity`); `VeroCheck`; codes in `VeroCheckCode` | `GET /actuator/health/dependencies` (platform-core) and `GET /api/v1/operations/checks` | `tenants`, storage volumes, unidentified attempts (read through their services) | none |
| List the checks for IT and Platform operations, with cause and fix only when not working (task 0116: shown in IT › Status and Operations › Checks). Task 0126: the answer is each check's code and its values (`values`, null while working), never a sentence; the values are read back from platform-core's filled sentence by the code's own template (`SentenceValues`), and the screen picks the words (`checkWords.ts` `CHECK_WORDS`, `checkSentences`) | `WEB/operations/ChecksController.checks`, `SentenceValues.of`; `UI/Checks.tsx`, `checkWords.ts` | `GET /api/v1/operations/checks` | none | none |
| Download the diagnostic bundle for support; key-service settings are taken out first | `WEB/operations/ChecksController.bundle`, `KeyServiceSettingsFilter.filter`; `UI/Checks.tsx` | `GET /api/v1/operations/diagnostic-bundle` | `audit_events` (write) | `DIAGNOSTIC_BUNDLE_DOWNLOADED` (target `INSTALLATION`/`vero`, details: bytes) |
| Operations summary: application, database, key-service and storage health (task 0125: each with `responseTimeMs` and `lastCheckedAt`), storage volumes, problem lists with counts, the record behind each problem, unidentified intake attempts (7 days, 50 rows), busy answers | `APP/operations/OperationsService.summary`, `ProblemRecordResolver.resolve`; `PER/operations/JdbcOperationalRepository`; `WEB/operations/OperationsController.summary`; `UI/Operations.tsx`, `Problems.tsx` | `GET /api/v1/operations/summary` | `documents`, `document_redaction_operations`, `submissions`, `ingestion_sources`, `tenants`, `document_duplicate_receipts` (read) | none |
| Problems list: could not store (`PROCESSING_FAILED`), stuck (processing over 15 min; redaction or retention delete over 10 min), missing documents (attention hours passed) | `JdbcOperationalRepository.findProcessingFailures`, `findStuckDocuments`, `findAttentionSubmissions`; `UI/Problems.tsx`, `problemWords.ts`, `opsProblemRules.ts` (task 0116: kinds; an unknown state shows as "Other", never dropped) | as above | as above | none |
| Storage capacity banner (NORMAL, WARNING, CRITICAL, ATTENTION) | `OperationsService.capacityBanner`; `OperationsController.capacityBanner` | `GET /api/v1/operations/capacity-banner` | storage volumes (read) | none |
| Task 0133 (Q-26 (a)). The audit chain lock's waits for the entity over the last hour, and the busiest second (Health, "Audit chain"); see AUDIT-MAP | `AuditIntegrityController.chainLock`, `PERS/audit/ChainLockWaits`; `UI/Operations.tsx` `ChainLockView` | `GET /api/v1/operations/audit-integrity/chain-lock` | none | none |
| Last automatic cleanup run and next run | `OperationsController.retentionStatus` (reads `WEB/retention/RetentionSweepMonitor`); `UI/Operations.tsx` Health, `opsWords.cleanupWords` | `GET /api/v1/operations/retention-status` | none | none |
| Audit search and CSV export for technical roles | `OperationsController.auditEvents`, `exportAuditEvents` (calls `AuditQueryService`); `JdbcOperationalRepository.findRows` (implements `AuditQueryPort`) | `GET /api/v1/operations/audit-events`, `GET /api/v1/operations/audit-events/export` | `audit_events`, `documents` (read) | `AUDIT_VIEWED`, `AUDIT_EXPORTED` (written by `AuditQueryService`; audit map) |
| About this installation: version, status, organization, sign-in, profiles and database state for technical roles; copy text for support | `WEB/system/SystemInfoController.systemInfo`; version bean `VeroMonitoringConfiguration.veroVersion`; `UI/About.tsx` | `GET /api/v1/system/info`; `GET /actuator/info` | none | none |
| Busy answers: count per minute for the last hour and since start (memory only), `Retry-After` seconds | `APP/operations/BusyAnswers`; `WEB/foundation/BusyAnswersInstaller` | (shown in the summary and the `busy` check) | none | none |
| One error body for every error, with the reference; log level by code | `WEB/foundation/ErrorReplies` (`failure`, `write`, `answer`, `answerCoded`, `log`, `logCoded`, `logUncoded`) | every endpoint | none | none |
| Turn exceptions from controllers into coded answers; record answers on intake addresses | `WEB/foundation/FoundationExceptionHandler` (calls `IntakeRefusals.answered`) | every controller | (intake refusals: ingestion map) | none |
| Answer errors that never reach a controller (filters, sign-in refusals): bare 401 is `SDV-AUT-001`, bare 403 `SDV-ROL-006` | `WEB/foundation/SdvErrorController.error` | `/error` | none | none |
| Give every request Vero's own reference (`X-Correlation-Id` answer header, MDC `correlationId`); keep the caller's reference beside it as `callerReference` | `WEB/config/CorrelationIdFilter`; platform-core `RequestReferenceFilter` registered first in `VeroMonitoringConfiguration.requestReferenceFilter` | every request | none | the reference is written on each audit event by the actions |
| Limit request bodies (1 MB, submissions 8 MB; document uploads excluded) and the JSON reader | `WEB/foundation/RequestBodyLimitFilter`; `WEB/config/JsonLimitsConfiguration` | every request with a body | none | none |
| Work out the caller's network address, trusting `X-Forwarded-For` only from listed proxies | `WEB/foundation/CallerAddress.of` | used for unidentified intake attempts | none | none |
| Refuse a start with sign-in or encryption switched off (packaged start), or with the local profile in a release jar | `WEB/startup/SwitchedOffCheck` | none (start) | none | none |
| Print a start failure as one ERROR block with code, sentence, cause, fix | `WEB/startup/StartupFailureAnalyzer` (registered in `META-INF/spring.factories`); `DOM/error/StartupFailure` | none (start) | none | none |
| Run start-up work that needs the database once the database matches; stop Vero if it fails | `WEB/startup/DatabaseStartupWorkRunner`; port `APP/port/DatabaseStartupWork` | none (start) | none | none |
| Serve only health and system information while the database version does not match | `WEB/schema/SchemaGateFilter` (setup map has the schema check itself) | every other request gets 503 | none | none |
| Switch off third-party usage reporting (Liquibase analytics) before anything loads | `WEB/UsageReporting.switchOff`; called by `WEB/SdvApplication.main`, `SchemaStep.run`, `DemoStep.main` | none | none | none |
| Shared write side of tenants, sending systems and the audit (used by every area) | `PER/foundation/JdbcFoundationRepository` (implements `TenantRepository`, `IngestionSourceRepository`, `AuditEventPort`) | none of its own | `tenants`, `ingestion_sources`, `audit_events`, `retention_policy_versions` | writes whatever event the caller gives |
| Sending-system and field admin endpoints and the session context (foundation package, other areas) | `WEB/foundation/FoundationAdminController`; `WEB/foundation/RetentionPolicyController` | `/api/v1/admin/foundation/context`, `/api/v1/admin/ingestion-sources/**`, `/api/v1/admin/metadata-sources/**`, `/api/v1/admin/retention-policy` | through their services | written by their services (ingestion, fields and holds maps) |

Order of Vero's servlet filters (lowest runs first): platform-core `RequestReferenceFilter` (`HIGHEST_PRECEDENCE`),
`CorrelationIdFilter` (+1), `SchemaGateFilter` (+2), `ReadinessBusyAnswer` (+3), `RequestBodyLimitFilter` (+4), then
sign-in.

## Rules and limits

| Rule | Enforced in |
|---|---|
| Task 0126: a check reaches the screen as a code and values, never as a sentence. A sentence that doesn't follow its code's template gives no values, and the screen then says "(not known)" in their place; a code without words says so. A value platform-core hides in its sentence (the key service's address, `[removed]`) stays hidden. The diagnostic bundle's `checks.txt` still has platform-core's sentences, for support (Q-24) | `ChecksController.checks`, `SentenceValues`; `checkWords.ts` (`fillValues`, `MISSING_VALUE`); `CodedWordsTest` (every code of `VeroCheckCode` and `MonitoringCode` has words with its own values) |
| Every error body is `{code, message, reference, timestamp}`; the message is a fixed safe sentence, never an exception text, SQL, path, token or content | `ErrorReplies.body`, `write`; `FoundationExceptionHandler.refusedOrGeneric` |
| Uncoded refusals keep a generic code: `BAD_REQUEST` (400), `NOT_FOUND` (404), `CONFLICT` (409); their own text goes only to an INFO log line, cut at 300 characters | `FoundationExceptionHandler.badRequest`, `notFound`, `conflict`; `ErrorReplies.logUncoded` |
| Older generic codes still sent: `REDACTION_FAILED` (422), `EXPORT_TOO_LARGE` (422) | `FoundationExceptionHandler.redactionFailed`, `exportTooLarge` |
| Failures: `InternalCheckFailed` → 500 `SDV-SYS-016` (or `SDV-SYS-017`); `SetupProblem` → 500 with its code; `IntakeStopped` → 503 (`SDV-LIC-…`); no storage → 503 `SDV-STO-001`; missing provider → 503 `SDV-STO-004`; `KeyServiceDown` → 503 `SDV-KEY-002`; busy → 503 `SDV-SYS-018`; database → 503 `SDV-SYS-014`; Spring refusals → `SDV-SYS-015` with Spring's status; anything else → 500 `SDV-SYS-013` | `ErrorReplies.failure`, `springRequestError` |
| Document faults answer 422, 500 or 503 only, without `Retry-After` | `DOM/error/CodedFault` constructor; `FoundationExceptionHandler.documentFault` |
| Busy is a pool timeout with no cause, PostgreSQL SQL state `53300`, or `BusyFailure` anywhere in the cause chain | `ErrorReplies.isBusy` |
| `Retry-After` is sent only with `SDV-SYS-018`, and each busy answer is counted | `ErrorReplies.write` |
| Log level: 5xx ERROR (busy WARN); "needs a person" refusal WARN; INFO/DEBUG/WARN/ERROR as the code says; `SDV-SYS-015` INFO; other refusals not logged | `ErrorReplies.log`, `logCoded`; flags in `SdvErrorCode` |
| A database failure is logged with exception classes, SQL state and the first Vero method only (no message, it can hold SQL and values) | `ErrorReplies.databaseCause`; `DatabaseStartupWorkRunner.cause` |
| Nothing is written once a response has started (part-way download) | `ErrorReplies.write` |
| The reference is always Vero's own; a caller's `X-Correlation-Id` is kept only when it matches `[A-Za-z0-9._:-]{1,128}` | `CorrelationIdFilter` |
| Body limit: `Content-Length` over the limit, or more bytes read than the limit → 413 `SDV-SYS-019`; `POST /api/v1/ingestion/submissions/{id}/documents` is excluded (its PDF limit is `SDV-INT-014`) | `RequestBodyLimitFilter`; `ErrorReplies.springRequestError` |
| Body limits must be 1,024 to 104,857,600 bytes, or the start stops (`SDV-SYS-005`) | `RequestBodyLimitFilter.checked` |
| The JSON reader takes no document longer than the larger body limit | `JsonLimitsConfiguration.jsonDocumentLimit` |
| `sdv.busy.retry-after-seconds` must be a whole number 1 to 300, or the start stops (`SDV-SYS-005`) | `BusyAnswers.retryAfterSeconds` |
| `sdv.trusted-proxies` must list IP addresses or CIDR ranges; host names, ports, brackets, prefix 0, bits past the prefix, IPv4 in IPv6 form with a prefix stop the start (`SDV-SYS-005`); at most 20 `X-Forwarded-For` hops are read; a non-address ends the walk at the last trusted hop | `CallerAddress.parse`, `range`, `single`, `of` |
| Packaged start (no `local` profile) refuses `SDV_AUTH_MODE=disabled` (`SDV-SYS-006`) and `SDV_CRYPTO_ENABLED=false` (`SDV-KEY-001`); a local start only warns | `SwitchedOffCheck` |
| The `local` profile is refused in a jar without the local module (`SDV-SYS-005`) | `SwitchedOffCheck.local` |
| Start-up work never runs while the database does not match; a failure stops the start, or stops Vero after a late recovery (`SDV-SYS-012`) | `DatabaseStartupWorkRunner.run`, `runLate`, `runAll` |
| While the database is older or newer, every path except `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`, `/api/v1/system/info`, `/error` gets 503 `SDV-SYS-001`/`-002`; while unreachable 503 `SDV-SYS-014` | `SchemaGateFilter.OPEN`, `code` |
| Readiness order `down, out-of-service, not-ready, busy, up, unknown`; `NOT_READY` and `BUSY` are 503 in readiness only, ignored by overall health and liveness | `application.yml`; `ReadinessOnly` |
| Database ping waits at most 2 s; only one ping runs at a time | `DatabaseConnectionHealthIndicator.WAIT`, `ping` |
| Checks, the bundle, the summary, retention status and audit lists need `VIEW_TECHNICAL_FAILURES` | `ChecksController.requireTechnicalView`; `OperationsController.requireTechnicalView` |
| The capacity banner needs only a sign-in; summary and banner need an active tenant | `OperationsController.capacityBanner`; `OperationsService.requireActiveTenant` |
| Problems never show a file name or record title; each document problem carries its effective level (empty when it can't be worked out) | `OperationsService.summary`; `ProblemRecordResolver` |
| A section of the summary that can't be read is marked `DEGRADED`, never guessed; a failed lookup leaves problems in place | `OperationsService.incidentSection`, `storageStatuses`, `summary` |
| Overall status: `DOWN` when database or key service is down or a volume is critical; `ATTENTION` when data is degraded, key service not configured, a volume warns or problems exist; else `UP` (the `storage` service below does not change it) | `OperationsService.summaryWithoutLevels` |
| Task 0125 (Q-16). Each service (`application`, `database`, `keyService`, `storage`) carries `responseTimeMs` (the server's own check of it, `System.nanoTime`, whole ms; null when the check failed without an answer, never made up) and `lastCheckedAt` (the server's instant of that check; the key service's own `observedAt` when the probe gives one). Nothing is cached: every summary request runs every check. `application` has no probe of its own: its time is the whole `summaryWithoutLevels`, the other checks included | `OperationsService.databaseHealth`, `keyHealth`, `storageHealth`, `millisSince`; record `ComponentHealth` |
| Task 0125. `storage` as one service: `DOWN` when the volumes can't be read or no `ACTIVE` volume answers below its stop-write mark; `NOT_CONFIGURED` with no volume; `WARNING` when a volume that is not `OFFLINE` is not `UP`; else `UP` | `OperationsService.storageHealth` |
| Problem lists: at most 100 rows each; unidentified attempts 50 rows over 7 days | `OperationsService.INCIDENT_LIMIT`, `UNIDENTIFIED_LIMIT`, `UNIDENTIFIED_DAYS` |
| Stuck: `PROCESSING` over 15 minutes; `REDACTION_PROCESSING` or `RETENTION_DELETING` over 10 minutes | `OperationsService.PROCESSING_STUCK_AFTER`, `TRANSITION_STUCK_AFTER`; `JdbcOperationalRepository.countStuckDocuments` |
| Missing documents: `INCOMPLETE`, or `OPEN`/`RECEIVING` past the smaller of the tenant's and the sending system's attention hours with fewer documents (plus duplicate receipts) than expected | `JdbcOperationalRepository.countAttentionSubmissions` |
| Storage check: down only when every active volume is stopped; counts only, no names | `VeroMonitoringConfiguration.storage` |
| Intake attempts check: "having problems" at 10 or more in the last hour for one entity | `VeroMonitoringConfiguration.ATTEMPTS_AN_HOUR`, `attempts` |
| Vero's checks never stop the start | `VeroCheck.requiredAtStartup` |
| Diagnostic bundle: settings `platform.crypto.*`, `spring.cloud.vault.*` and any name like `role id`/`secret id` are removed from `configuration.properties`; the manifest checksum is rewritten; an unreadable bundle is refused | `KeyServiceSettingsFilter` |
| The bundle is audited before it is sent | `ChecksController.bundle` |
| `/actuator/info` says nothing about the process; no build-info file is shipped | `application.yml` `management.info.process.enabled`; `VeroMonitoringConfiguration.veroVersion` |
| System info: profiles and database state only with `VIEW_TECHNICAL_FAILURES` (`AuthorizationService.has`, so Platform Operations only in a support session); needs a sign-in | `SystemInfoController.systemInfo` |

### Error codes (`SdvErrorCode`)

Format `SDV-<AREA>-<NNN>`. The full texts (what the user should do, what support says) are in `docs/api/error-codes.md`;
`ErrorCodesDocumentedTest` checks that every code is listed there. "Meaning" is the code's own comment in
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java`. "Log" is the flag set on the code:
"needs a person" means WARN for a refusal (ERROR for a 5xx); otherwise the level named; "-" means a refusal that is not
logged (it is audited where the action is). Screen words for most codes are in `UI/problemWords.ts` (`CODE_WORDS`,
`DOCUMENT_PROBLEM_WORDS`).

Exception types that carry codes (`DOM/error`): `CodedRefusal` (`BadRequest` 400, `Unauthorized` 401, `Forbidden` 403,
`NotFound` 404, `Conflict` 409), `CodedFault` (422/500/503), `SetupProblem` (500), `InternalCheckFailed` (500,
`SDV-SYS-016`/`-017`), `KeyServiceDown` (503 `SDV-KEY-002`), `BusyFailure` (503 `SDV-SYS-018`), `StartupFailure` (start
only; codes `SDV-SYS-001` to `-012`, `SDV-ERS-002`, `SDV-KEY-001`, with sentence and action).

| Code | Meaning | Log | Note |
|---|---|---|---|
| `SDV-SEN-001` | The document upload's X-SDV-Sensitivity-Level is not one of the exact names. | - |  |
| `SDV-SEN-002` | The submission's recordSensitivityLevel is not one of the exact names. | - |  |
| `SDV-SEN-003` | A document retry was sent with a different sensitivity level than the first upload. | - |  |
| `SDV-SEN-004` | A submission retry was sent with a different recordSensitivityLevel than the first request. | - |  |
| `SDV-SEN-005` | A record level was sent on a document upload instead of on the submission. | - |  |
| `SDV-SEN-006` | A document level was sent on the submission instead of on the document upload. | - |  |
| `SDV-SEN-007` | An identifier field change was refused because records of the sending system have a level. | - |  |
| `SDV-SEN-008` | The person's role can't open documents at this document's effective level (403). | - |  |
| `SDV-SEN-009` | Printing or downloading a Highly Confidential document needs an approval (403). Sent when the person has no valid grant (approved, unused, unexpired, for them, this document and this kind). | - |  |
| `SDV-SEN-010` | Raising or asking to lower a level needs CHANGE_SENSITIVITY_LEVEL (a Steward) (403). | - |  |
| `SDV-SEN-011` | The level asked for is missing or not one of the exact names (400). | - |  |
| `SDV-SEN-012` | A level change's reason is missing, shorter than 3 or longer than 500 characters (400). | - |  |
| `SDV-SEN-013` | A raise must go to a level higher than the current one (409). | - |  |
| `SDV-SEN-014` | A lowering must go to a level lower than the current one (409). | - |  |
| `SDV-SEN-015` | A Steward may ask to lower only from Confidential (403). | - |  |
| `SDV-SEN-016` | No document or record of this tenant has this reference (404). | - |  |
| `SDV-SEN-017` | Only an available document's level can be changed (409). | - |  |
| `SDV-SEN-018` | Only a Steward or a Business Admin can read a level-change history (403). | - |  |
| `SDV-SEN-019` | The audit's sensitivity filter names no level (400). | - |  |
| `SDV-ROL-001` | A role-permission override would give a role a capability it may never have. | - |  |
| `SDV-ROL-002` | A role-permission override names a role whose permissions are fixed. | - |  |
| `SDV-ROL-003` | A role-permission override names a capability that can't be changed in Roles & permissions. | - |  |
| `SDV-ROL-004` | A sign-in was refused because its roles can never be held together and no other role was left. Sent as the code of the sign-in's 401 body; INFO line. | INFO line |  |
| `SDV-ROL-005` | A sign-in was refused because its role conflict couldn't be recorded. As ROL-004. | INFO line |  |
| `SDV-ROL-006` | The person's role doesn't include this action (403). INFO line with the capability. | INFO line |  |
| `SDV-ROL-007` | The Roles & permissions request names no roles, or a role that isn't there (400). Task 0107. | - |  |
| `SDV-AUT-001` | No sign-in at all, or the session ended (401). A DEBUG line, not INFO, since every request without a sign-in would write one. | DEBUG line |  |
| `SDV-AUT-002` | A person's sign-in on a sending system's address, or the other way round (403). INFO line. | INFO line |  |
| `SDV-AUT-003` | The token wasn't accepted: expired, forged, another issuer or audience, too long a life (401). INFO. | INFO line |  |
| `SDV-AUT-004` | The sign-in hub's signing keys can't be fetched, so no token can be checked (503). ERROR line. | needs a person |  |
| `SDV-AUT-005` | The token lacks a claim Vero needs, or a claim isn't usable (401). WARN with the claim's name. | needs a person |  |
| `SDV-AUT-006` | No ACTIVE sign-in connection matches the token's issuer and audience (401). WARN with the host. | needs a person |  |
| `SDV-AUT-007` | Signed in, but no login group gives a Vero role (401). INFO line. | INFO line |  |
| `SDV-AUT-008` | The local test sign-in headers are missing or not valid; local start only (401). INFO line. | INFO line |  |
| `SDV-AUT-009` | The sign-in's organisation is unknown or suspended; one answer for both (403). WARN with which. | needs a person |  |
| `SDV-AUT-010` | The person may work in more than one entity and the request chose none, or chose one that is not theirs or is not an entity ID (409). INFO line with which. | INFO line |  |
| `SDV-AUT-011` | The token's client ID has no ACTIVE client binding, or its entity or the login connection is not ACTIVE (401). WARN with the client ID (never a secret). | needs a person |  |
| `SDV-AUT-012` | An entity or source claim in a sending system's token does not match its client binding (401). WARN. | needs a person |  |
| `SDV-AUT-013` | The client binding names a source key the entity has no sending system for in Vero (401). WARN. | needs a person |  |
| `SDV-AUT-014` | Browser sign-in is not set up, or no login connection is in use (503). WARN line. | WARN line |  |
| `SDV-AUT-015` | The login system's addresses can't be read (503), or the browser can't reach it. WARN line. | WARN line |  |
| `SDV-AUT-016` | The login system's answer doesn't belong to this browser's sign-in (screen only). | - | Sent by the screens only (`auth.ts`), never by the server. |
| `SDV-AUT-017` | The login system refused the sign-in (screen only). | - | Sent by the screens only (`auth.ts`), never by the server. |
| `SDV-ENT-001` | The entity slot can't be activated (not in the licence, no licence in force, already activated, name not usable or taken); the answer names the reason (409). INFO line. | INFO line |  |
| `SDV-ENT-002` | The person has no Business Admin grant on that entity slot, so may not activate it (403). INFO line. | INFO line |  |
| `SDV-QUA-001` | The document is quarantined and this person is not one of its reviewers (403). INFO line. | INFO line |  |
| `SDV-QUA-002` | Quarantining, reviewing or releasing needs a Steward who can open the document's level (403). INFO. | INFO line |  |
| `SDV-QUA-003` | Quarantine by filter (a whole incident) is for a Restricted Steward only (403). INFO line. | INFO line |  |
| `SDV-QUA-004` | The incident name, a reason, or the filter is missing or not valid (400). | - |  |
| `SDV-QUA-005` | No document of this entity has this reference, or it was deleted (404). | - |  |
| `SDV-QUA-006` | The document is already quarantined (409). | - |  |
| `SDV-QUA-007` | No incident of this entity has this reference (404). | - |  |
| `SDV-QUA-008` | The incident is released, so nothing can be added to it or asked for it (409). | - |  |
| `SDV-QUA-009` | The number of matching documents changed since it was counted; count again (409). | - |  |
| `SDV-QUA-010` | The release request can't be made or decided: one is waiting, it is decided or expired, or it is the person's own (409). | - |  |
| `SDV-QUA-011` | The document is not quarantined (409). | - |  |
| `SDV-QUA-012` | This person released as many of the incident's documents one by one as a day allows (409). | - |  |
| `SDV-AUD-010` | The sealed audit report needs a Business Admin or IT Admin (403). | - |  |
| `SDV-AUD-011` | The report's dates are missing, not days, or the first comes after the last (400). | - |  |
| `SDV-AUD-012` | A filter of the report is not valid (400). | - |  |
| `SDV-AUD-013` | The report would hold more than 10,000 events; nothing was generated (400). | - |  |
| `SDV-AUD-014` | No report of this entity has this reference (404). | - |  |
| `SDV-AUD-015` | The fingerprint to verify is not 64 hexadecimal characters (400). | - |  |
| `SDV-AUD-016` | The report could not be recorded in the register or the audit, so it was not handed out (500). | - | Not used by server code: the failure is answered `SDV-SYS-017` (see Open points). |
| `SDV-AUD-017` | The database refused changing or removing an audit row or a report: they are append-only (500). | - | Not used by server code (see Open points). |
| `SDV-HLD-001` | Finding, placing, releasing or listing legal holds needs MANAGE_LEGAL_HOLD (Business Admin) (403). | - |  |
| `SDV-HLD-002` | A legal hold's reason is missing, shorter than 3 or longer than 500 characters (400). | - |  |
| `SDV-HLD-003` | The record identifier to look documents up by is missing or longer than 300 characters (400). | - |  |
| `SDV-HLD-004` | No document of this tenant has this reference (404). | - |  |
| `SDV-HLD-005` | The document is already on legal hold (409). | - |  |
| `SDV-HLD-006` | The retention cleanup deleted the document, or is deleting it, so it can't be held (409). | - |  |
| `SDV-HLD-007` | No legal hold of this tenant has this reference (404). | - |  |
| `SDV-HLD-008` | The legal hold was already released (409). | - |  |
| `SDV-HLD-009` | The document was put on legal hold while it was being redacted; send the redaction again to ask for approval (409). | - |  |
| `SDV-HLD-010` | No sealed original of this document has this reference, or it was destroyed (404). | - |  |
| `SDV-HLD-011` | The sealed original of a held document is for Restricted Stewards only (403). | - |  |
| `SDV-HLD-012` | The Business Admin who placed a hold doesn't decide its release; another one does (403). | - |  |
| `SDV-HLD-013` | Task 0118: a page of the list of holds (`after`) isn't one Vero gave (400). | INFO line |  |
| `SDV-APR-001` | Asking to print or download a Highly Confidential document needs REQUEST_SENSITIVE_ACCESS (403). | - |  |
| `SDV-APR-002` | A request's reason is missing, shorter than 3 or longer than 500 characters (400). | - |  |
| `SDV-APR-003` | The document isn't Highly Confidential, so printing or downloading it needs no approval (409). | - |  |
| `SDV-APR-004` | The same person already has the same request waiting (409). | - |  |
| `SDV-APR-005` | Listing or deciding requests needs APPROVE_SENSITIVE_ACCESS (Business Admin) (403). | - |  |
| `SDV-APR-006` | Nobody approves or declines their own request (403). | - |  |
| `SDV-APR-007` | No request of this tenant has this reference (404). | - |  |
| `SDV-APR-008` | The request is no longer waiting: it was approved, declined, used or has expired (409). | - |  |
| `SDV-APR-009` | A whole-record request is decided one at a time, never in a bulk decision (409). | - |  |
| `SDV-APR-010` | A bulk decision is malformed: no decision, no requests, or more than 100 (400). | - |  |
| `SDV-APR-011` | The lowering no longer applies: the level changed since the request, or the document is gone (409). | - |  |
| `SDV-APR-012` | The request kind is missing or unknown (400). | - |  |
| `SDV-APR-013` | No document of this tenant has this reference (404). | - |  |
| `SDV-APR-014` | The document isn't available, so it can't be printed or downloaded (409). | - |  |
| `SDV-APR-015` | A person's own requests are listed only for someone who can ask: Stewards (CHANGE_SENSITIVITY_LEVEL) or, task 0118, whoever may redact (PERMANENT_REDACTION) (403). | - |  |
| `SDV-APR-017` | The redaction no longer applies: the document changed since it was asked for, or is gone (409). | - |  |
| `SDV-APR-018` | Task 0110b: an approved print or download can be ended early only by the Business Admin who approved it, while it is unused and valid (409). | INFO line |  |
| `SDV-SUP-001` | Task 0110b: a support session needs a reason of 3 to 500 characters and a length of 1 to 240 minutes (400). | INFO line |  |
| `SDV-SUP-002` | Task 0110b: a support session is open for this entity already; end it first (409). | INFO line |  |
| `SDV-SUP-003` | Task 0110b: no open support session with this reference in this entity (404). Task 0118: also Platform Operations' end of its own session (`POST /api/v1/support-session/{sessionId}/end`), and anyone without that role at that address. | INFO line |  |
| `SDV-ITL-001` | Task 0110b: "Let IT look" needs 15, 30 or 60 minutes, a ticket reference or reason of 3 to 200 characters and an IT Admin's user ID (400). | INFO line |  |
| `SDV-ITL-002` | Task 0110b: "Let IT look" is never given for a Highly Confidential document (403). | INFO line | audited `IT_LOOK_REFUSED` |
| `SDV-ITL-003` | Task 0110b: the person named isn't an IT Admin of this entity, or an IT Admin tried to grant it (403). | INFO line | audited `IT_LOOK_REFUSED` |
| `SDV-ITL-004` | Task 0110b: no open "Let IT look" with this reference for this person (404). | INFO line |  |
| `SDV-ITL-005` | Task 0110b: this IT Admin can already look at this document (409). | INFO line |  |
| `SDV-INT-001` | Intake notices (an uncorrected copy sent again) are for Document stewards (403). | - |  |
| `SDV-INT-002` | No notice of this tenant has this reference (404). | - |  |
| `SDV-INT-003` | Marking notices read needs 1 to 100 notice references (400). | - |  |
| `SDV-INT-004` | No submission of this sending system has this ID (404). INFO line. | INFO line |  |
| `SDV-INT-005` | The token's sending system isn't one of the tenant's, or IT paused it (403). WARN line. | needs a person |  |
| `SDV-INT-006` | No submission body, a count below 1, or a required text missing or too long (400). INFO line. | INFO line |  |
| `SDV-INT-007` | The list of expected documents isn't valid: over the limit, over the count, an ID twice (400). | INFO line |  |
| `SDV-INT-008` | A metadata field the sending system doesn't have, a required one missing, null or no scalar (400). | INFO line |  |
| `SDV-INT-009` | A metadata value breaks its field's type, pattern, range or length (400). INFO: field and rule. | INFO line |  |
| `SDV-INT-010` | A field's own stored rule can't be used: Vero's setup, not the sender's request (500). ERROR line. | needs a person |  |
| `SDV-INT-011` | The same sourceSubmissionId was sent again with different content (409). INFO line. | INFO line |  |
| `SDV-INT-012` | The upload names no document ID, or one not in the submission's complete list (400). INFO line. | INFO line |  |
| `SDV-INT-013` | The upload's file name, a text header or its content type isn't valid (400). INFO: the header. | INFO line |  |
| `SDV-INT-014` | The PDF is bigger than the tenant's or the sending system's limit (413). INFO with the limit. | INFO line |  |
| `SDV-INT-015` | The body is empty, cut short or doesn't start with a PDF header (400). INFO line. | INFO line |  |
| `SDV-INT-016` | The submission already has its documents (409), or this one takes it over its total size (400). | INFO line |  |
| `SDV-INT-017` | The same document ID was sent again with different content or file name (409). INFO line. | INFO line |  |
| `SDV-INT-018` | Retry-finalization of an unknown document (404), or of one in a state it can't be (409). INFO. | INFO line |  |
| `SDV-INT-019` | An uploaded PDF that can't be read (400). | INFO line |  |
| `SDV-INT-020` | An uploaded PDF that is encrypted (400). | INFO line |  |
| `SDV-INT-021` | An uploaded PDF with active content (400). | INFO line |  |
| `SDV-INT-022` | An uploaded PDF with more pages than allowed (400). | INFO line |  |
| `SDV-DOC-001` | No document of this tenant has this ID (404). INFO line. | INFO line |  |
| `SDV-DOC-002` | The document isn't available: still being stored, failed, being corrected or deleted (409). INFO. | INFO line |  |
| `SDV-DOC-003` | The viewer can't read the stored copy: storage metadata, volume, storage or key service (422). ERROR. | ERROR line |  |
| `SDV-DOC-004` | The stored copy failed its size or fingerprint check, or is too big to view (422). ERROR line. | ERROR line |  |
| `SDV-DOC-005` | The PDF can't be loaded or a page can't be drawn (422). WARN line with the page. | WARN line |  |
| `SDV-DOC-006` | A viewer request isn't valid: page, zoom, preview count or search text (400). DEBUG line. | DEBUG line |  |
| `SDV-DOC-007` | The download can't be read or verified before anything is sent (422). ERROR line. | ERROR line |  |
| `SDV-DOC-008` | A correction replaced the document between preparing and sending the download (409). WARN line. | WARN line |  |
| `SDV-DOC-009` | The download stopped after part of the file was handed to the response (storage, key service, check or the browser). ERROR line saying whether a grant was used; a Highly Confidential grant stays used. | ERROR line |  |
| `SDV-DOC-010` | A tag or comment is empty or too long (400). DEBUG line. | DEBUG line |  |
| `SDV-DOC-011` | Pages, previews and search belong to an opening of the document by this person (409). | INFO line |  |
| `SDV-DOC-012` | Drawing or searching the document took too long (422). | WARN line |  |
| `SDV-DOC-013` | The document has more pages, or a larger picture, than Vero shows (422). | WARN line |  |
| `SDV-DOC-014` | Pages in print quality need this person's own print, made with an approval, in the last 15 minutes (409). | INFO line |  |
| `SDV-SCH-001` | The search criteria aren't valid (400). DEBUG line; messages name a field's key, never a value. | DEBUG line |  |
| `SDV-SCH-002` | The record reference is malformed or names no record of this tenant (400 or 404). INFO line. | INFO line |  |
| `SDV-SCH-003` | The recently viewed request isn't valid (400). DEBUG line. | DEBUG line |  |
| `SDV-RET-001` | The keeping rule isn't valid: days not 1 to 36,500 (or forever), name over 200 or description over 1,000 characters, or no `expectedVersion` (400). Task 0107. | DEBUG line |  |
| `SDV-RET-004` | Another keeping rule was started since this person read it (409); reload and change again. Task 0107. | DEBUG line |  |
| `SDV-RPT-001` | The Reports tab is for Business Admins only (VIEW_INTAKE_REPORTS) (403). | - |  |
| `SDV-RPT-002` | The day or date range isn't valid: not a date, the end before the start, or more than 31 days (400). The Sensitivity report's period, more than 366 days. | - |  |
| `SDV-RPT-003` | The sending system isn't one of this tenant's (400). | - |  |
| `SDV-RPT-004` | The tenant's time zone setting isn't a time zone Vero knows, so "today" can't be worked out (409). | - |  |
| `SDV-RPT-005` | The range holds more lines than one report reads; choose fewer days or one sending system (400). | - |  |
| `SDV-RST-001` | The Restrictions page is for Business Admins only (VIEW_RESTRICTIONS) (403). | - |  |
| `SDV-RST-002` | A page position of the Restrictions page that Vero didn't give (400). | - |  |
| `SDV-SYS-001` | The database is older than this Vero version; every request but health gets 503 until updated. | needs a person |  |
| `SDV-SYS-002` | The database is newer than this Vero version (503). | needs a person |  |
| `SDV-SYS-003` | The database couldn't be read at start to check its version. Logged at start; Vero keeps trying, and requests meanwhile get SDV-SYS-014 (503). | - |  |
| `SDV-SYS-004` | The changelog inside the Vero package can't be read; Vero doesn't start. | needs a person |  |
| `SDV-SYS-005` | A sign-in setting is not valid; Vero doesn't start. | needs a person |  |
| `SDV-SYS-006` | Sign-in is switched off: WARN at a local start, and a packaged start refuses. Also the code of the 401 every request gets while sign-in is off. | needs a person |  |
| `SDV-SYS-007` | A key service setting is not valid; Vero doesn't start. | needs a person |  |
| `SDV-SYS-008` | An approvals setting is not valid; Vero doesn't start. | needs a person |  |
| `SDV-SYS-009` | The retention schedule setting is not valid; Vero doesn't start. | needs a person |  |
| `SDV-SYS-010` | The install's default time zone is not valid; Vero doesn't start. | needs a person | Retired (task 0081): never thrown; only `StartupFailure` still has its sentence. |
| `SDV-SYS-012` | Start-up work that needs the database failed; Vero doesn't start (or, after a late recovery, stops). | - |  |
| `SDV-SYS-013` | A failure Vero didn't expect; the last-resort answer (500). | - |  |
| `SDV-SYS-014` | The database failed during a request (Spring's DataAccessException) (503). | - |  |
| `SDV-SYS-015` | The request couldn't be read before Vero's own code ran (Spring MVC refused it) (400). | - |  |
| `SDV-SYS-016` | An internal check failed (InternalCheckFailed) (500). | - |  |
| `SDV-SYS-017` | The action's audit couldn't be written, so the action was not done (500). | - |  |
| `SDV-SYS-018` | Vero is too busy to take the request: the database connection pool is full, or PostgreSQL has no connection left for Vero. 503 with a Retry-After header, the only answer that carries one. | - |  |
| `SDV-SYS-019` | The request body is larger than Vero takes (413). Not for uploads: a PDF over its limit is SDV-INT-014. | INFO line |  |
| `SDV-SYS-020` | Many requests to the intake addresses could not be linked to a sending system (a check, never an answer). | needs a person |  |
| `SDV-STO-001` | No ACTIVE storage volume can take the document (503). | needs a person |  |
| `SDV-STO-004` | The storage volume picked for an upload names a storage provider this install doesn't have (503, no Retry-After; the installer must fix it). It used to be 409 CONFLICT. | needs a person |  |
| `SDV-STO-005` | The storage placement preview's size is negative (400). Other volume settings follow in their task. | - |  |
| `SDV-STO-008` | The folder may not be used for documents (400), whatever the reason. | INFO line |  |
| `SDV-STO-009` | A storage volume is nearly full, full or can't be used (a check, never an answer). | needs a person |  |
| `SDV-AUD-018` | The audit check found the audit changed outside Vero (a check and a problem, never an answer). | needs a person |  |
| `SDV-AUD-019` | The audit row could not be sealed, so the action was rolled back (503). | needs a person |  |
| `SDV-AUD-021` | The audit anchor folder is in a document volume or the erase log folder: Vero does not start. | needs a person |  |
| `SDV-AUD-022` | The audit is only partly guarded: no anchor folder or no key service (a check, a warning). | needs a person |  |
| `SDV-ERS-001` | The erase log doesn't let Vero take work. | needs a person |  |
| `SDV-ERS-002` | The erase log's folder is in a document volume. | needs a person |  |
| `SDV-ERS-003` | A logged erasure can't be finished. | needs a person |  |
| `SDV-ERS-004` | The check refused an erasure before it was logged. | INFO line |  |
| `SDV-FLD-001` |  | INFO line | A field's settings are not valid, or not for its type (400); also a sensitivity change that doesn't say yes or no (task 0131). Screen words: "A setting of this field isn't valid for it." |
| `SDV-FLD-002` | The field has values, so its type, its identifier flag and its sensitivity are locked (409). | INFO line |  |
| `SDV-FLD-003` | The key is taken by another field, differs from one only in capitals, or somebody changed the field meanwhile (409). | INFO line |  |
| `SDV-FLD-004` | The field list file can't be read (400). Nothing was changed. | INFO line |  |
| `SDV-LIC-001` | The licence doesn't allow intake now (503, no Retry-After); everything else goes on. | needs a person |  |
| `SDV-LIC-002` | The stored licence can't be read or checked, so intake is refused (503, no Retry-After). | needs a person |  |
| `SDV-LIC-003` | The usage export's anchor is missing or is not the last export's (409). Never repaired by itself. | needs a person |  |
| `SDV-LIC-004` | No finished month is left to export (400). | INFO line |  |
| `SDV-NTF-001` | Notification settings need the IT Admin (channels, technical events) or the Business Admin (403). | INFO line |  |
| `SDV-NTF-002` | A recipient list entry is not valid: role, user ID or e-mail address (400). Nothing was changed. | INFO line |  |
| `SDV-NTF-003` | The person is on that list for that role already (409). | INFO line |  |
| `SDV-NTF-004` | No such entry on this list (404). | INFO line |  |
| `SDV-NTF-005` | An event's setting is refused: unknown event or channel, a frequency the rules forbid, or the app address (400). | INFO line |  |
| `SDV-NTF-006` | The time zone is not an IANA name Java knows (400). Nothing was changed. | INFO line |  |
| `SDV-NTF-007` | Notifications are switched off in this install (409). | needs a person |  |
| `SDV-NTF-008` | An approval link opened in another entity than its request's (409). | INFO line |  |
| `SDV-KEY-001` | No key service is set up: WARN at a local start, and a packaged start refuses. | needs a person |  |
| `SDV-KEY-002` | The key service can't be used now, so a sensitive value can't be stored, searched or opened (503). Nothing was stored. | needs a person |  |

## Settings

| Setting (environment variable) | Default | Effect | Read in |
|---|---|---|---|
| `sdv.busy.retry-after-seconds` (`SDV_BUSY_RETRY_AFTER_SECONDS`) | `5` | `Retry-After` seconds on the busy answer, 1 to 300 | `BusyAnswers` |
| `sdv.limits.request-body-bytes` (`SDV_MAX_REQUEST_BODY_BYTES`) | `1048576` | largest body of any request | `RequestBodyLimitFilter` |
| `sdv.limits.submission-body-bytes` (`SDV_MAX_SUBMISSION_BODY_BYTES`) | `8388608` | largest submission body | `RequestBodyLimitFilter` |
| `sdv.trusted-proxies` (`SDV_TRUSTED_PROXIES`) | empty (trust none) | proxies whose `X-Forwarded-For` is read | `CallerAddress` |
| `sdv.problems.unidentified-attempts.max-rows-per-minute` (`SDV_UNIDENTIFIED_ATTEMPTS_MAX_ROWS_PER_MINUTE`) | `100` | rows per minute before attempts share one row | `JdbcUnidentifiedIntakeAttemptRepository` (ingestion map) |
| `sdv.auth.mode` (`SDV_AUTH_MODE`) | `disabled` | `disabled` stops a packaged start | `SwitchedOffCheck`; `VeroMonitoringConfiguration.signInKeysCheck` |
| `sdv.auth.jwt.jwk-set-uri` (`SDV_AUTH_JWT_JWK_SET_URI`) | empty | sign-in keys readiness check | `VeroMonitoringConfiguration.signInKeysCheck` |
| `platform.crypto.enabled` (`SDV_CRYPTO_ENABLED`) | `true` | `false` stops a packaged start | `SwitchedOffCheck` |
| `spring.datasource.hikari.maximum-pool-size` (`SDV_DB_POOL_MAX`) | `10` | connections before busy answers | `application.yml`; named in `VeroCheckCode.POOL_BUSY` |
| `spring.datasource.hikari.minimum-idle` (`SDV_DB_POOL_MIN`) | `1` | idle connections | `application.yml` |
| `management.endpoint.health.*` | see `application.yml` | probes on; details for the two technical roles; readiness group and order | `application.yml` |
| `management.health.db.enabled` | `false` | Spring's own database check off (Vero's ping replaces it) | `application.yml` |
| `management.endpoints.web.exposure.include` | `health,info` | only these actuator endpoints | `application.yml` |
| `logging.pattern.console` | with `correlationId` and `callerReference` | every log line carries the reference | `application.yml` |
| `liquibase.analytics.enabled` (Java system property) | set to `false` by Vero | no usage data leaves Vero | `UsageReporting` |
| `platform.monitoring.*` (platform-core) | `every` 60s, `startup-checks` true | platform-core's checks (runbook, "The checks") | platform-core; Vero's own checks use a fixed 60 s (`VeroMonitoringConfiguration.EVERY`) |
| `SPRING_PROFILES_ACTIVE` | none | `local` allowed only in the local jar | `SwitchedOffCheck` |

## Tests

Backend (`backend/sdv-web/src/test/java/...`): `TechnicalDocumentServiceTest`, `GrantsPostgresTest` (technical view, CI only), `VeroMonitoringTest`, `VeroVersionTest`, `EraseLogVerdict` (helper),
`SystemInfoControllerTest`, `InfoBaselineTest`, `HttpJsonBaselineTest`, `UsageReportingTest`, `BusyAnswerTest`,
`BusyAnswersTest`, `FullPoolBaselineTest`, `CallerAddressTest`, `RequestBodyLimitTest`, `DocumentCodesAnswerTest`,
`ErrorCodesDocumentedTest`, `ErrorPlumbingTest`, `InternalChecksTest`, `SignInCodesTest`, `IntakeRefusalsTest`,
`ProblemsAndAuditRecordsTest`, `ServiceHealthTimesTest` (task 0125), `CodedWordsTest` (task 0126: codes and values, never sentences; words for every code), `RestrictedNamesInAdminViewsTest`, `PrimaryIdentifierPostgresTest`,
`RecordTitleSettingTest` (foundation admin), `HealthGroupsTest`, `SchemaGateFilterTest`,
`DatabaseConnectionHealthIndicatorTest`, `DatabaseSchemaHealthIndicatorTest`, `DatabaseRecoveryTest`,
`StartupCodesTest`, `SwitchedOffCheckTest`, `DatabaseStartupWorkRunnerTest`.

Frontend: `frontend/sdv-ui/src/r7/checkWords.test.ts`, `problemWords.test.ts`; `serviceHealthRows.test.tsx` (task 0125: Health rows, `responseTimeWords`, `lastCheckedWords`, storage state).

Not found in tests: a call to `GET /api/v1/operations/checks`, `GET /api/v1/operations/diagnostic-bundle` (the audit
event `DIAGNOSTIC_BUNDLE_DOWNLOADED`), `GET /api/v1/operations/capacity-banner` or `GET /api/v1/operations/retention-status`
(only `KeyServiceSettingsFilter` is tested directly, in `VeroMonitoringTest`).

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/ApplicationModule.java` (empty module marker)
`backend/sdv-application/src/main/java/com/sdv/platform/application/operations/BusyAnswers.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/operations/TechnicalDocumentService.java` (task 0110b)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/TechnicalDocumentRepository.java` (task 0110b)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/grants/JdbcTechnicalDocumentRepository.java` (task 0110b)
`backend/sdv-application/src/main/java/com/sdv/platform/application/operations/OperationsService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/operations/ProblemRecordResolver.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/OperationalRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/DatabaseStartupWork.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/PersistenceModule.java` (empty module marker)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/operations/JdbcOperationalRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/foundation/JdbcFoundationRepository.java` (shared)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/DomainModule.java` (empty module marker)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/BusyFailure.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/CodedFault.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/CodedRefusal.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/InternalCheckFailed.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/KeyServiceDown.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SetupProblem.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/StartupFailure.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/SdvApplication.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/UsageReporting.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroCheck.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroCheckCode.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroMonitoringConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/ChecksController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/SentenceValues.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/KeyServiceSettingsFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/OperationsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/system/SystemInfoController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/config/CorrelationIdFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/config/JsonLimitsConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/BusyAnswersInstaller.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/CallerAddress.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/ErrorReplies.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java` (ingestion and fields)
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationExceptionHandler.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RequestBodyLimitFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RetentionPolicyController.java` (holds and retention)
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/SdvErrorController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/startup/DatabaseStartupWorkRunner.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/startup/StartupFailureAnalyzer.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/startup/SwitchedOffCheck.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseConnectionHealthIndicator.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaHealthIndicator.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/ReadinessBusyAnswer.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/ReadinessOnly.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaGateFilter.java`
`frontend/sdv-ui/src/r7/About.tsx`
`frontend/sdv-ui/src/r7/Checks.tsx`
`frontend/sdv-ui/src/r7/checkWords.ts`
`frontend/sdv-ui/src/r7/Operations.tsx`
`frontend/sdv-ui/src/r7/opsWords.ts`
`frontend/sdv-ui/src/r7/Problems.tsx`
`frontend/sdv-ui/src/r7/problemWords.ts`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/operations/JdbcOperationalRepository.java:183` | not a defect | Checked in task 0108 (item 5): `document_redaction_operations` is unique on (`tenant_id`, `document_id`) since changeset 007 (`007-permanent-corrective-redaction.sql:49`), and no later changeset drops it, so the left join gives at most one row per document and the count and the list (line 210) count each document once. The earlier note said the table could hold several rows for one document; it can't. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/operations/JdbcOperationalRepository.java:231` | fixed | The "missing documents" condition is written twice, in `countAttentionSubmissions` and again in `findAttentionSubmissions` (`:258`). **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/operations/JdbcOperationalRepository.java:21` | fixed | The operations repository also implements `AuditQueryPort` (the audit search SQL), which its name and package do not say. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/operations/OperationsService.java:80` | unused | `capacityBanner` and its endpoint `GET /api/v1/operations/capacity-banner` (`OperationsController.java:45`) have no caller in the screens or tests. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/operations/OperationsService.java:220` | fixed | The local variable `tenant` in `requireActiveTenant` is never used. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/system/SystemInfoController.java:34` | later | The version falls back to `"development"` here but to `"unknown"` in `VeroMonitoringConfiguration.java:170`, two ways to read the same version. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/system/SystemInfoController.java:43` | later | The product name sent is "Secure Document Vault", which About shows under Build, while the product is Vero (`brand.ts`). **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroMonitoringConfiguration.java:50` | fixed | Vero's own checks run every fixed 60 s, while the runbook (`docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md:291`) says `platform.monitoring.every` sets how often a check runs. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/operations/KeyServiceSettingsFilter.java:52` | fixed | The new checksum is written by exact text replace of `sha256 <old>  configuration.properties`; if the manifest line is ever written differently, the old checksum stays and nothing fails. When the settings entry changed and the manifest's `sha256 <old>  configuration.properties` line isn't found (or the manifest comes first), the bundle is refused with an IOException, as an unreadable one is; nothing is sent (KeyServiceSettingsFilterTest). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/ErrorReplies.java:79` | fixed | The comment about a missing storage provider sits above `KEY_002_MESSAGE`; `STO_004_MESSAGE` below it has none. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/port/DatabaseStartupWork.java:12` | unused | No class implements `DatabaseStartupWork`, so `DatabaseStartupWorkRunner` always runs an empty list. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java:152` | fixed | `SDV-AUD-016` is documented as sent by `POST /api/v1/audit-reports` (`docs/api/error-codes.md:560`), but the code never uses it: `SealedAuditReportService.java:146` throws `InternalCheckFailed.auditNotWritten` (`SDV-SYS-017`). **Fixed in task 0132.** |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java:154` | unused | `SDV-AUD-017` is never sent by server code. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/StartupFailure.java:57` | unused | The sentence and action for `SDV-SYS-010` (and `:74`, naming `SDV_DEFAULT_TIME_ZONE`) remain although the code is retired and never thrown. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java:378` | fixed | `FLD_001` has no comment, unlike every other code. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:139` | later | `.../metadata-fields` and `.../source-fields` (`:146`) return the same data under two capabilities (other area: fields). **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/Operations.tsx:195` | fixed | The comment says Vero checks the database version only once at start-up; since task 0037 it keeps retrying while unreachable. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/liveApi.ts:159` | fixed | `opSummary` and `opsDetail` (`:197`) call the same `GET /api/v1/operations/summary`. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/opsWords.ts:147` | fixed | The comment says a volume "in use or standby" counts, but `volumeNeedsAttention` checks only state `ACTIVE`. **Gone by task 0132:** already true in today's code. |
