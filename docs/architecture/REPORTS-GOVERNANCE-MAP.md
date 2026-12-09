# Reports and governance map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

The Business Admin's Reports tab gives four reports of counts for one entity: what arrived each day (Daily intake), how sensitive the stored documents are and what happened to requests and levels (Sensitivity), how much is stored and what the cleanup will delete (Storage and retention), and who opened, printed and downloaded what kind of document (Activity). Each report can be saved as a CSV file, and every save is written in the audit. The governance screen ("Business administration") is the frame that holds these and the Business Admin's other tabs. Stewards also get stored notices when a sending system sends an old, uncorrected copy of a document that was permanently corrected.

## Who uses it

| Who | What | Capability (from `RoleCapabilities`) |
|---|---|---|
| Business Admin | All four reports and their CSVs | `VIEW_INTAKE_REPORTS` |
| Business Admin | The Admin area (task 0116; address `#/governance`), in three groups: Access (Roles and permissions, Notifications), Records rules (Search fields, Keeping documents), Oversight (Legal holds, Restrictions, Decisions made, Reports, Audit reports, Licence); approvals are in For you | each tab checks its own capability on the server |
| Document Steward, Restricted Steward | Notices of uncorrected copies; mark them read | checked in `IntakeNoticeController` (Ingestion map) |
| Background jobs | Count closed days for the Activity report; count storage for the Storage report | none |

Screens:
- `frontend/sdv-ui/src/r7/Governance.tsx`: the Business administration area (`AreaFrame`, `Governance`, `PeopleTab`, `RolesTab`). Its other tabs are separate screens mapped in their own areas (`KeepingDocuments`, `LegalHolds`, `Restrictions`, `SearchFields`, `Approvals`, `NotificationsBusiness`, `Licence`, `AuditReports`).
- `frontend/sdv-ui/src/r7/Reports.tsx`: the Reports tab with sub-tabs Daily intake, Sensitivity, Storage and retention, Activity.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Daily intake report: per sending system, each delivery with its request ID, time, record number (primary identifier) and counts of documents, pages, exact duplicates, refusals (with codes) and failures; totals; contracts new or updated. Today by default, up to 31 days | `IntakeReportService.intake` › `scope`, `read`, `build`; `JdbcIntakeReportRepository.findItems`, `findPrimaryIdentifiers`, `findValuesKnownBefore`, `findSendingSystems`; `ReportsController.intake`; screen `Reports.tsx` › `DailyIntake`, `DayChip` | `GET /api/v1/admin/reports/intake?from=&to=&sourceId=` | read: `submissions`, `documents`, `document_duplicate_receipts`, `audit_events` (`INTAKE_REFUSED`, `INTAKE_FAILED`), `ingestion_sources`, `fld_value`, `fld_record`, `idn_entity`, `idn_customer` | none |
| Daily intake CSV: one line per document, duplicate, refusal and failure (checksum, request ID, sending system, primary identifier, pages, received local and UTC, outcome, refusal code) | `IntakeReportService.export`, `outcome`; `ReportsController.export`; screen `DailyIntake` › `exportCsv` | `GET /api/v1/admin/reports/intake/export` | same reads | `INTAKE_REPORT_EXPORTED` (target `REPORT`/`DAILY_INTAKE`; details `from`, `to`, `sourceId`, `timeZone`, `rowCount`) |
| Sensitivity report: stored documents by effective level (the higher of the document's and its record's level), records with a record level, documents on legal hold; requests by kind and result; level changes (raised by a steward, set/raised by a sending system, lowered after approval); refused attempts to open restricted documents by role. This month by default, up to 366 days | `SensitivityReportService.report` › `scope`, `build`; `JdbcSensitivityReportRepository.countStoredDocuments`, `countRequests`, `countLevelChanges`, `countRestrictedAttempts`, `findPrimaryIdentifierLabel`, `effectiveLevels`; `ReportsController.sensitivity`; screen `SensitivityReportView`, `PeriodChip` | `GET /api/v1/admin/reports/sensitivity?from=&to=&sourceId=` | read: `documents`, `submissions`, `record_sensitivity_levels`, `legal_holds`, `access_requests`, `audit_events`, `fld_field_definition`, `fld_field_extension`, `ingestion_sources` | none |
| Sensitivity CSV: every count with its period, time zone and sending system | `SensitivityReportService.export`; `ReportsController.sensitivityExport` | `GET /api/v1/admin/reports/sensitivity/export` | same reads | `SENSITIVITY_REPORT_EXPORTED` (target `REPORT`/`SENSITIVITY`) |
| Storage and retention report: documents, pages and bytes stored now by sending system and level; growth per month for 12 months; per retention rule how many reach their end within 30, 60, 90 days; past retention but held back by legal hold, quarantine or both. Read from counts kept in the background | `StorageReportService.report` › `view` (first load for an entity counts once with `count`); `JdbcStorageReportRepository.findKept`, `findRuleNames`; `ReportsController.storage`; screen `StorageReportView` (Refresh re-reads the kept counts) | `GET /api/v1/admin/reports/storage` | read: `report_storage_counts`, `retention_policy_versions`, `ingestion_sources` | none |
| Work out the storage counts for every active entity, every 15 minutes, one count at a time per entity | `StorageReportScheduler.count` › `StorageReportService.countAll`, `count`; `JdbcStorageReportRepository.countStored`, `countReceived`, `countDue`, `countHeldBack`, `keep`, `findActiveTenants` | none (scheduled) | read: `documents`, `submissions`, `record_sensitivity_levels`, `legal_holds`, `quarantined_documents` (and the open filter incidents through `JdbcQuarantineRepository.filterBlocked`), `tenants`; write: `report_storage_counts` | none |
| Storage CSV with a reference and its SHA-256 fingerprint (headers `X-SDV-Export-Reference`, `X-SDV-Export-Fingerprint`) | `StorageReportService.export`, `ruleWords`, `levelWords`; `ReportsController.storageExport`, `registered` | `GET /api/v1/admin/reports/storage/export` | `report_storage_counts` | `STORAGE_REPORT_EXPORTED` (target `REPORT`/`STORAGE`; details `reference`, `fingerprint`, `rowCount`, `countedAt`) |
| Activity report: documents opened, printed, downloaded by role and level; opens refused for the level (`SDV-SEN-008`) or a quarantine (`SDV-QUA-001`) by role; the 20 people with most opens; Highly Confidential print/download requests and one-time grants. Last 7 days by default, up to 92 days | `ActivityReportService.report` (keeps any missing closed day first, then reads kept days plus today from the audit); `JdbcActivityReportRepository.findKeptDays`, `keepDay`, `count`, `live`, `busiest`; `ReportsController.activity`; screen `ActivityReportView`, `ActivityPeriodChip` | `GET /api/v1/admin/reports/activity?from=&to=` | read: `audit_events`, `report_activity_days`, `report_activity_counts`, `report_activity_people`, `idn_entity`, `idn_customer`; write: the three `report_activity_*` tables | none |
| Count each closed day of the audit once, in the background (at most 14 days a run, newest first, the last 92 days) | `ActivityReportScheduler.keep` › `ActivityReportService.keepClosedDays`; `JdbcActivityReportRepository.keepDay`, `findActiveTenants` | none (scheduled) | read `audit_events`, `tenants`; write `report_activity_days`, `report_activity_counts`, `report_activity_people` | none |
| Activity CSV with a reference and its SHA-256 fingerprint | `ActivityReportService.export`, `kindWords`, `ReportFingerprint.sha256`; `ReportsController.activityExport` | `GET /api/v1/admin/reports/activity/export` | same | `ACTIVITY_REPORT_EXPORTED` (target `REPORT`/`ACTIVITY`; details `reference`, `fingerprint`, `rowCount`, `from`, `to`, `timeZone`) |
| Work out a report's days in the entity's time zone: the entity's own, else its customer's, else UTC | `TenantZone.of`; `JdbcIntakeReportRepository.findTenantTimeZone`, `findCustomerTimeZone`; screen shows it with `zoneWords` and `zoneSourceWords` | (inside each report) | `idn_entity`, `idn_customer` | none |
| Show a Steward their unread notices of uncorrected copies (newest 50, and the full unread count) | `StewardNoticeService.unread`; `JdbcStewardNoticeRepository.findUnread`, `countUnread`; endpoint in `IntakeNoticeController` (Ingestion map) | `GET /api/v1/business/intake-notices` | `steward_notices`, `ingestion_sources` | none |
| Mark notices read for this Steward only (1 to 100 at once) | `StewardNoticeService.markRead`; `JdbcStewardNoticeRepository.findExisting`, `markRead` (adds the person's key to `read_by`) | `POST /api/v1/business/intake-notices/read` | `steward_notices` | `STEWARD_NOTICE_READ` (details `noticeIds`, `markedCount`), only when something changed |
| Record intake attempts Vero couldn't link to a sending system, one row per key per minute, for IT's Problems list (Operations › Problems) | `JdbcUnidentifiedIntakeAttemptRepository.record`, `count`, `findRecent`, `limit` | read by the Problems endpoints (Operations map) | `unidentified_intake_attempts`, `tenants` | none |
| Admin frame (task 0116): page head, group tabs, the lede for each page | `Governance.tsx` › `AreaFrame`, `Governance`; groups and ledes in `adminRules.ts` | none | none | none |
| Roles and permissions, top: the five customer roles, what each is for, its group name, and whether it can be changed in Vero (read only) | `AdminRoles.tsx` (task 0116; was People & roles) | none | none | none |
| Roles and permissions, below: switch download, print, tags, comments and permanent redaction on or off for Business user and Document steward, with Undo changes and Save changes | `AdminRoles.tsx` (`getRolePolicy`, `saveRolePolicy`); server `RoleCapabilityAdminController` (Roles map) | `GET`, `PUT /api/v1/admin/role-capabilities` | (Roles map) | `ROLE_CAPABILITIES_UPDATED`, `ROLE_CAPABILITIES_UPDATE_REFUSED` |
| Decisions made (task 0116): the last 30 days' decisions by every Business Admin, never the reason or the requester | `AdminDecisions.tsx` | `GET /api/v1/admin/access-requests/decided` | (Approvals map) | none |

## Rules and limits

| Rule | Enforced in |
|---|---|
| Every report endpoint needs `VIEW_INTAKE_REPORTS` (Business Admin), else 403 `SDV-RPT-001`; the refusal is audited as `AUTHORIZATION_DENIED` | `ReportsController.requireReports` |
| Report answers are `no-store`, private; CSVs are `text/csv; charset=UTF-8`, an attachment, with `X-SDV-Export-Rows` | `ReportsController.csv`, `registered` |
| from and to: both or neither, each `YYYY-MM-DD`, to not before from, else `SDV-RPT-002` | `IntakeReportService.scope`, `SensitivityReportService.scope`, `ActivityReportService.scope` |
| Longest period: Daily intake 31 days, Sensitivity 366, Activity 92 (`SDV-RPT-002`); Activity also refuses a `to` after today | `IntakeReportService.MAX_DAYS`, `SensitivityReportService.MAX_DAYS`, `ActivityReportService.MAX_DAYS`, `ActivityReportService.scope` |
| Defaults: Daily intake today; Sensitivity this month so far; Activity the last 7 days | the three `scope` methods |
| A `sourceId` that is not a UUID of one of this entity's sending systems gives `SDV-RPT-003` | `IntakeReportService.scope`, `SensitivityReportService.scope` |
| A stored time zone that Java doesn't know refuses the report with 409 `SDV-RPT-004`; nothing is guessed | `TenantZone.parse` |
| Daily intake reads at most 200,000 items, else `SDV-RPT-005` | `IntakeReportService.read` |
| Daily intake shows 50 deliveries per sending system on screen; the rest are only in the CSV | `IntakeReportService.LINES_PER_SYSTEM` |
| A contract counts once across sending systems (its normalized primary identifier); "new" means no submission created before the period carried it | `IntakeReportService.build`, `contractKey`; `JdbcIntakeReportRepository.findValuesKnownBefore` |
| Counts only: no file name, title, content or reason is read; Daily intake lines show the request ID and primary identifier; Activity shows the busiest people by sign-in name | the repositories' SELECT lists; `IntakeReportService`, `ActivityReportService` |
| Sensitivity counts only open attempts (`attempt` `OPEN`) refused with `SDV-SEN-008`; requests of kind `REDACT_HELD` and `RELEASE_HOLD` are left out | `JdbcSensitivityReportRepository.countRestrictedAttempts`, `countRequests` |
| "Stored now" means status `RECEIVED`, `PROCESSING`, `AVAILABLE` or `REDACTION_PROCESSING` | `JdbcSensitivityReportRepository.STORED` (also used by the Storage report) |
| A record level that isn't one of the three levels stops the report (`InternalCheckFailed`) | `JdbcSensitivityReportRepository.rank`, `effectiveLevels` |
| An unknown request kind or outcome, or an unknown activity kind, stops the report rather than being shown as something else | `SensitivityReportService.build`, `kindWords`; `ActivityReportService.report` |
| An Activity day is kept only 10 minutes after it ends (in the entity's zone), so late events still count; a day kept in another zone is counted again | `ActivityReportService.SETTLE`, `closed`, `keep` |
| The busiest list holds 20 people | `ActivityReportService.BUSIEST` |
| Opening the report first counts every closed day of the period not counted yet (up to 92), in the request, so the first look at an older period can be slow; later looks read the kept days (task 0132: also in the Business admin guide) | `ActivityReportService.report` › `keep` |
| A Storage report with no kept counts counts once while the screen waits; counts are kept per entity and only replaced by newer ones | `StorageReportService.report`; `JdbcStorageReportRepository.keep` (`where counted_at <= excluded.counted_at`) |
| Storage "held back" uses the cleanup's statuses `RECEIVED`, `PROCESSING`, `AVAILABLE`, `PROCESSING_FAILED`, `RETENTION_DELETING` | `JdbcStorageReportRepository.DUE_STATUSES` |
| Every export is audited before the file is handed back; if the audit can't be written, nothing is exported (`SDV-SYS-017`) | `*ReportService.export`, `json` |
| CSV cells use the audit CSV's formula guard and quoting | `AuditCsv.cell` (Audit map) |
| Background jobs run only when `WorkGate.open()` (database matches this version and the erase log allows work); a failed run is logged and retried next time | `ActivityReportScheduler.keep`, `StorageReportScheduler.count` |
| Steward notices: mark 1 to 100 at once, no blanks (`SDV-INT-003`); every ID must be this entity's (`SDV-INT-002`, nothing marked); marking again changes nothing and is not audited again | `StewardNoticeService.markRead`; `JdbcStewardNoticeRepository.markRead` |
| A notice of an unknown kind is not shown as something else (`InternalCheckFailed`) | `StewardNoticeService.message` |
| Unidentified attempts: a whole number of rows per minute from 1 to the limit constant, else the start stops with `SDV-SYS-005`; past the limit new callers share one `MANY_CALLERS` row; rows older than the keep days are removed when a new row is written | `JdbcUnidentifiedIntakeAttemptRepository.limit`, `record` |
| Screen: Day chip up to 31 days, Period chip up to 366, Activity chip up to 92; From/To not after today | `Reports.tsx` (`MAX_DAYS`, `MAX_PERIOD_DAYS`, `ACTIVITY_MAX_DAYS`) |
| Screen: a coded refusal (`SDV-RPT-…`) is shown under the bar and the last report is kept; any other failure shows the card with Try again | `Reports.tsx` (`describeFailure` in each view) |
| Screen: Roles & permissions saves only with `CONFIGURE_ROLE_PERMISSIONS`; a switch is off when the server doesn't list it in `configurableCapabilities` | `Governance.tsx` › `RolesTab` |

## Settings

| Setting | Default | What it changes | Read in |
|---|---|---|---|
| `sdv.reports.storage.count-delay-ms` | `900000` (15 min) | How often storage is counted; also the "every N minutes" the report shows | `StorageReportScheduler`, `StorageReportService` |
| `sdv.reports.storage.count-initial-delay-ms` | `30000` | First storage count after start | `StorageReportScheduler` |
| `sdv.reports.activity.days-per-run` | `14` (at least 1) | Closed days kept per background run | `ActivityReportScheduler` |
| `sdv.reports.activity.count-initial-delay-ms` | `45000` | First activity count after start | `ActivityReportScheduler` |
| `sdv.reports.activity.count-delay-ms` | `600000` (10 min) | Time between activity runs | `ActivityReportScheduler` |
| `sdv.problems.unidentified-attempts.max-rows-per-minute` (`SDV_UNIDENTIFIED_ATTEMPTS_MAX_ROWS_PER_MINUTE`) | `100` | Rows per minute before new callers share one row | `JdbcUnidentifiedIntakeAttemptRepository`; `application.yml` |
| The entity's time zone (`idn_entity.time_zone`, else `idn_customer.time_zone`) | UTC | Day boundaries of Daily intake, Sensitivity, Activity and the Storage months | `TenantZone` |

Only the unidentified-attempts row is written in `backend/sdv-web/src/main/resources/application.yml`; the `sdv.reports.*` keys are `@Value`/`@Scheduled` defaults only.

## Tests

Backend (all in `backend/sdv-web/src/test`): `ReportsControllerTest`, `IntakeReportServiceTest`, `IntakeReportPostgresTest`, `SensitivityReportServiceTest`, `SensitivityReportPostgresTest`, `StorageReportServiceTest`, `StorageReportPostgresTest`, `ActivityReportServiceTest`, `ActivityReportPostgresTest`, `StewardNoticeServiceTest`, `UnidentifiedAttemptLimitSettingTest`, `UnidentifiedIntakeAttemptPostgresTest`, `IntakeOutcomeCheckTest`, `DocumentDuplicateIntakeTest`, `PrimaryIdentifierPostgresTest`.

Frontend: `frontend/sdv-ui/src/r7/activityWords.test.ts` (imports `activityPeriodWords`, `attemptRoleWords`, `registeredNote` from `Reports.tsx`); `storageWords.test.ts` and `notificationWords.test.ts` cover the helpers the Reports tab uses. No unit test covers `Governance.tsx`.

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/ActivityReportService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/IntakeReportService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/ReportFingerprint.java` (the SHA-256 fingerprint of the Activity and Storage CSVs; task 0132)
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/SensitivityReportService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/StewardNoticeService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/StorageReportService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/TenantZone.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/ActivityReportRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/IntakeReportRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/SensitivityReportRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StorageReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcActivityReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcIntakeReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcSensitivityReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcStewardNoticeRepository.java` (also Ingestion)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcStorageReportRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcUnidentifiedIntakeAttemptRepository.java` (also Operations)
`backend/sdv-web/src/main/java/com/sdv/platform/web/reports/ActivityReportScheduler.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/reports/ReportsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/reports/StorageReportScheduler.java`
`frontend/sdv-ui/src/r7/Governance.tsx`
`frontend/sdv-ui/src/r7/Reports.tsx`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `docs/guides/business-admin-guide.md:165` | fixed | The guide says reports never show "names or record numbers", but Daily intake lines show each delivery's primary identifier (`IntakeReportService.java:299`) and Activity lists the busiest people by name (`ActivityReportService.java:214`). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/reports/IntakeReportService.java:368` | fixed | The Javadoc says `timeZoneSource` is `TENANT` or `INSTALL_DEFAULT`, but `TenantZone` gives `ENTITY`, `CUSTOMER` or `NONE` (`TenantZone.java:18-22`); the same stale words are at `SensitivityReportService.java:322`. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/reports/IntakeReportService.java:157` | later | The period checks (`scope`, `day`, `badRange`) are copied in `SensitivityReportService.java:188` and `ActivityReportService.java:316`, and they already differ: only Activity refuses a `to` after today (`ActivityReportService.java:336`). **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/reports/ActivityReportService.java:366` | fixed | The same `sha256` helper is copied in `StorageReportService.java:313` and `SealedAuditReportService.java:292`. **Fixed in task 0132** for the reports (`ReportFingerprint.sha256`); the copies in other modules are BACKLOG item 9. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcSensitivityReportRepository.java:208` | unused | The private `json(Object)` helper has no caller. Listed in `docs/work/0132-unused.md` (task 0132). |
| `frontend/sdv-ui/src/r7/Reports.tsx:618` | fixed | The Activity table has no "Level not recorded" column although `AccessRow.levelNotRecorded` is sent and included in "All", so for events recorded without a level the row's columns don't add up to its total. **Fixed in task 0131:** a "Level not recorded" column when there are such events (`AccessTable`, `activityAccessTable.test.tsx`). |
| `frontend/sdv-ui/src/r7/Reports.tsx:376` | fixed | The Sensitivity card tells the Business Admin "Who and when is in the audit trail (filter by level)", but a Business Admin can't open the audit list (it needs `VIEW_TECHNICAL_FAILURES`, `OperationsController.java:120`). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/reports/ActivityReportService.java:137` | fixed | Opening the Activity report for an older period counts and writes every missing closed day (up to 92) inside that GET request; no doc says the first load of such a period can be slow or writes data. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/reports/StorageReportScheduler.java:27` | fixed | The `sdv.reports.storage.*` and `sdv.reports.activity.*` settings (also `ActivityReportScheduler.java:24`) are not in `application.yml` or an operations runbook; only `docs/work/0053-report.md` names one. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcUnidentifiedIntakeAttemptRepository.java:98` | fixed | The per-minute row limit counts every entity's rows together, so many attempts against one entity make new callers of every entity share the "many callers" row; the Javadoc at line 26 doesn't say the limit is shared. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcActivityReportRepository.java:206` | fixed | This repository makes its own `new ObjectMapper()` where the rest of the area uses `VeroJson.mapper()`. **Fixed in task 0132.** |
