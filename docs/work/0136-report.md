# 0136 report: delete the unused code (owner-approved list)

Branch `chore/delete-unused`, from `staging`, one PR into `staging`. Owner, 2026-12-09 13:13: "delete all but those
four". These four stay, as asked: `GET /api/v1/admin/role-conflicts`, `GET /api/v1/admin/grant-history`,
`POST /api/v1/admin/entities/{slotId}/activate` (and `EntityChoice.tsx`), and `GET .../storage-volumes/placement-preview`.
The "Keep" part of `docs/work/0132-unused.md` is untouched, and so is `Start-SDV-Local.ps1`.

## Deleted files

- `backend/sdv-application/src/main/java/com/sdv/platform/application/port/DatabaseStartupWork.java`
- `backend/sdv-web/src/main/java/com/sdv/platform/web/startup/DatabaseStartupWorkRunner.java` (it ran only
  `DatabaseStartupWork`, and the list was always empty) and its test `DatabaseStartupWorkRunnerTest.java`
- `backend/sdv-web/src/main/java/com/sdv/platform/web/fields/FieldAdoption.java`
- `backend/sdv-audit/src/main/java/com/sdv/platform/audit/AuditModule.java`,
  `backend/sdv-security/src/main/java/com/sdv/platform/security/SecurityModule.java`,
  `backend/sdv-storage/src/main/java/com/sdv/platform/storage/StorageModule.java`
- `Test-SDV-Foundation.ps1`, `Cleanup-SDV-Legacy-Demo-Records.ps1`, `scripts/sdv-vault-preflight.py`,
  `scripts/packaging/New-SdvSourceArchive.ps1`, `Complete-SDV-V1-Release-Readiness-Unit25-FIX3.ps1`,
  `Test-SDV-V1-Release-Readiness-Unit25.ps1`, `New-SDV-V1-ReleasePackage.ps1`, `New-SDV-V1-GAPackage.ps1`,
  `Validate-SDV-UI-R1D.ps1`, `Test-SDV-UI-ADMIN-R2.ps1`

## Moved

- `RecordKey.java` and `RecordKeyTest.java`, from `sdv-application` (product code and its tests) to the `sdv-web` test
  sources. The list said only `RecordKeyTest` used `RecordKey`. In fact the test helper `TestRecordRefs` builds the
  test's record IDs with it, and 17 test files use that helper. The product no longer has it; the tests keep it.

## Deleted code inside files that stay

| Item | What changed with it |
|---|---|
| `QuarantineService`: the 7-argument public constructor "tells nobody" | 4 PostgreSQL tests use the 8-argument constructor with `NotificationPort.NONE` |
| `SubmissionService`: the 6- and 8-argument test constructors and the fakes `EmptyDocumentIntakeRepository` and `NoRecordLevelRepository` | The fakes moved into `SubmissionServiceTest`, which uses the full constructor |
| `DocumentIntakeRepository.countDocuments(tenant, submission)` | Its one implementation, in `JdbcSecureIngestionRepository`, went too |
| `LegalHoldService.release`, `releaseRefused`, `RELEASE_REFUSED_ACTION` | See "Legal hold release" below |
| `PdfPageCount.of(byte[])` | `PdfPageCountTest` counts through the scratch-space overload intake uses |
| `DatabaseSchemaCheck.localMode()` | One assertion in `DatabaseRecoveryTest` |
| `JdbcQuarantineRepository.facts(rs, prefix)`: the `prefix` parameter | Its three callers |
| `OperationsService.capacityBanner`, its `CapacityBanner` record, and `GET /api/v1/operations/capacity-banner` | none |
| `SealedAuditReportService.text(byte[])`, `JdbcSensitivityReportRepository.json(Object)` | none |
| `FoundationAdminController`: `GET /api/v1/admin/foundation/context`, `GET .../ingestion-sources/{sourceId}`, `PUT .../ingestion-sources/{sourceId}/metadata-fields/{fieldKey}`, `GET .../metadata-fields/{fieldKey}/history`, and the `MetadataFieldRequest` record | `HttpJsonBaselineTest` keeps its own record of the same shape, so the request-body baseline is unchanged |
| `StorageAdminController`: `GET /api/v1/admin/storage-volumes/{volumeId}` | none |
| Frontend: `recordLevelHistory` (`liveApi.ts`), `frequencyWords` (`notificationWords.ts`), `setOnPurpose` (`opsWords.ts`), `LOCAL_ISOLATION_ENTITY_ID` (`api.ts`), the `extra` prop (`TopBar.tsx`) and `AccountPerson.entity` (`AccountMenu.tsx`) | `notificationWords.test.ts` checks `frequencyName` instead; `entityIds.test.ts` checks the one demo entity left |

### Legal hold release

The direct release (`LegalHoldService.release`) is gone. A hold is released only through an approved request
(`releaseApproved`, called by `AccessRequestService`). The tests that used `release` now use `releaseApproved`:
`LegalHoldServiceTest`, `LegalHoldPostgresTest`, `HeldRedactionPostgresTest` and `LegalHoldControllerTest`.

- Two tests were rewritten for the approved release. One shows a hold released once and audited (with the request's
  ID). The other shows a release lost to someone else at the same moment is refused with SDV-HLD-008, and nothing is
  audited for it.
- Removed: `aRefusedReleaseStandsWhenItsAuditCantBeWritten`, and the `LegalHoldPostgresTest` check for a
  `LEGAL_HOLD_RELEASE_REFUSED` row. Only `releaseRefused` wrote that action, and it is gone.
- Removed: the two `InternalChecksTest` lines for `release`'s null entity and actor. `releaseApproved` gets those from
  `AccessRequestService`, which checks them itself.
- `LEGAL_HOLD_RELEASE_REFUSED` keeps its words (`AuditSentences`, `auditWords.ts`), so rows written before still
  read. `docs/api/error-codes.md` (HLD-008) says so.

## Changed test expectations (said here, as the rules ask)

- `baseline/request-shapes.txt`: the three `MetadataFieldRequest` lines are removed, because that request type no
  longer belongs to any endpoint.
- The legal-hold tests above, and `notificationWords.test.ts` and `entityIds.test.ts`.

## Docs

- Maps: API, AUDIT, DATA, DOCUMENTS-STORAGE, HOLDS-RETENTION-ERASE, INGESTION, LOCAL-DEV, NOTIFICATIONS,
  OPERATIONS, QUARANTINE, README, RECORDS-SEARCH, REPORTS-GOVERNANCE, SCREENS, SECURITY, SENSITIVITY-REDACTION and
  SETUP-INSTALL. The "unused" rows of the deleted items are gone; the endpoint, behaviour and file lists are updated.
- `README.md` and `scripts/README.md` no longer name the deleted scripts.
- `docs/operations/SDV_V1_RELEASE_READINESS_RUNBOOK.md` points to `New-SDV-Package.ps1`.
- `docs/api/error-codes.md` drops the `RecordKey.java` line references and updates HLD-008.

## Not deleted

- **`scripts/sdv-rolling-runner.py`.** `Start-SDV-WSL.sh`, which isn't on the list, still runs it, so deleting it
  would break that script. Question Q-27 in the queue's QUESTIONS.md asks the owner. The recommendation is to delete
  it with the WSL scripts in a small follow-up.
- **The `sdv-audit` module** now has only its pom (an empty jar). Taking it out of `backend/pom.xml` and
  `sdv-web/pom.xml` is a build change the list didn't name.
- **`Start-SDV-Local.ps1`** still names `sdv-vault-preflight.py` in a comment. It is a protected file, so the comment
  stays.

## Newly unused after these deletions (not deleted: not on the approved list)

These were reached only from the endpoints deleted above:

- `MetadataFieldAdminService.history`
- `MetadataFieldAdminService.createOrRevise` (still used by `RecordIdentityGuardTest`)
- `IngestionSourceAdminService.get`
- `StorageVolumeAdminService.get`

## Checks run

| Command | Result |
|---|---|
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS. sdv-web: 967 tests, 0 failures, 82 skipped (PostgreSQL tests run in CI). The first run had 1 failure, the `request-shapes` baseline (fixed as said above) |
| `cd frontend/sdv-ui; npm test`, `npm run typecheck` | 48 files, 439 tests passed; typecheck passed |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 499 of 499 files mapped |
| CI on the PR (the PostgreSQL tests changed here run there) | see the PR |

No changeset, so the schema upgrade check wasn't needed.
