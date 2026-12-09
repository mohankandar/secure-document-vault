# 0132: code and scripts nothing uses

Task 0132, item 2. Nothing here has been deleted. The owner decides (OWNER-QUESTIONS, "Approve deleting the unused list").
Once approved, one task deletes the "Delete" items with their tests and map rows, and runs the full build.

**How each was checked:** `git grep` of the name over the whole repository (backend, frontend, scripts, docs) on
`chore/open-points`, taken from `staging` on 2026-12-09. A use only in its own test, a map or an old report does not
count. Endpoints were checked against `liveApi.ts` (every call the screens make) and the scripts. Each item is marked
`unused` in its map, with a pointer to this file.

## Delete (recommended)

### Backend: code only tests reach

| Path | Why it is unused |
|---|---|
| `backend/sdv-application/.../quarantine/QuarantineService.java` (the 7-argument constructor "tells nobody") | Only tests call it (QuarantinePostgresTest, the filter, scale and record-search scale tests). Spring uses the other constructor. The tests would move to that one. |
| `backend/sdv-application/.../submission/SubmissionService.java` (the 6- and 8-argument constructors and the fakes they build) | Only `SubmissionServiceTest` and the constructor chain reach them; Spring uses the `@Autowired` constructor. |
| `backend/sdv-application/.../business/RecordKey.java` | Only `RecordKeyTest` uses it. Changeset 048 dropped the record-key columns it made keys for. Two unused imports of it remain (`JdbcRecordSensitivityRepository`, `JdbcAccessRequestRepository`). |
| `backend/sdv-application/.../legalhold/LegalHoldService.java` (`release`, `releaseRefused`) | The screens release a hold through `requestHoldRelease`, then `releaseApproved`. `release` and `releaseRefused` (the only writer of `LEGAL_HOLD_RELEASE_REFUSED`) are reached only from `LegalHoldPostgresTest`. |
| `backend/sdv-application/.../document/PdfPageCount.java` (`of(byte[])`) | Only `PdfPageCountTest` uses it; the code uses the `(RandomAccessRead, EncryptedScratch)` overload. |
| `backend/sdv-web/.../schema/DatabaseSchemaCheck.java` (`localMode()`) | Only `DatabaseRecoveryTest` calls it. |

### Backend: code nothing calls

| Path | Why it is unused |
|---|---|
| `backend/sdv-persistence/.../quarantine/JdbcQuarantineRepository.java` (`facts(rs, prefix)`, the `prefix` parameter) | All three callers pass `""`. The parameter goes; the method stays. |
| `backend/sdv-application/.../operations/OperationsService.java` (`capacityBanner`) | Only `GET /api/v1/operations/capacity-banner` calls it, and nothing calls that endpoint (see the endpoints below). |
| `backend/sdv-application/.../port/DatabaseStartupWork.java` | No class implements it, so its work list is always empty. |
| `backend/sdv-application/.../port/DocumentIntakeRepository.java` (`countDocuments(tenant, submission)`) | No caller. The only `countDocuments(` calls are to `BusinessRecordRepository`'s 3-argument method. |
| `backend/sdv-application/.../audit/SealedAuditReportService.java` (`text(byte[])`) | No caller. |
| `backend/sdv-persistence/.../reports/JdbcSensitivityReportRepository.java` (`json()`) | Private, with no caller. |
| `backend/sdv-web/.../fields/FieldAdoption.java` | Only itself, its map row and old reports name it. |
| `backend/sdv-audit/.../audit/AuditModule.java`, `backend/sdv-security/.../security/SecurityModule.java`, `backend/sdv-storage/.../storage/StorageModule.java` | Empty module markers that nothing references. |

### Endpoints no screen calls

None of these is in `liveApi.ts`. Some are used only by old acceptance scripts that are on this list too.

| Endpoint | Code | Note |
|---|---|---|
| `GET /api/v1/admin/foundation/context` | `FoundationAdminController.java` | Has no capability check, and reports default capabilities from the static `RoleCapabilities`. Only the old `Test-SDV-Foundation.ps1` calls it. |
| `GET /api/v1/operations/capacity-banner` | `OperationsController.java` | Any signed-in person can call it (no capability check); nothing does. |
| `GET /api/v1/admin/role-conflicts` | `RoleGovernanceAdminController.java` | IT Admin. No screen. Whether it gets one is BACKLOG item 9: delete only if the owner says it won't. |
| `GET /api/v1/admin/grant-history` | `RoleGovernanceAdminController.java` | Business Admin. No screen; same condition. |
| `GET /api/v1/admin/storage-volumes/{volumeId}` | `StorageAdminController.java` | The scripts use only the PUT. |
| `GET .../storage-volumes/placement-preview` | `StorageAdminController.java` | Only the old `Test-SDV-SecureIngestion-A.ps1`. BACKLOG item 9 suggests the Storage screen use it: keep it if that is done. |
| `GET /api/v1/admin/ingestion-sources/{sourceId}` | `FoundationAdminController.java` | Only `Test-SDV-Foundation.ps1`. |
| `PUT .../ingestion-sources/{sourceId}/metadata-fields/{fieldKey}` and `.../{fieldKey}/history` | `FoundationAdminController.java` | Only `Test-SDV-Foundation.ps1`. |
| `POST /api/v1/admin/entities/{slotId}/activate` | `EntityActivationController.java`; the screen's `EntityChoice.tsx` | Wired and tested, but no screen calls it. BACKLOG item 9 asks whether a screen should: keep it until then. |

### Frontend

| Path | Why it is unused |
|---|---|
| `frontend/sdv-ui/src/r7/liveApi.ts` (`recordLevelHistory`) | No caller; the viewer uses `documentLevelHistory`. |
| `frontend/sdv-ui/src/r7/notificationWords.ts` (`frequencyWords`) | Only its test. |
| `frontend/sdv-ui/src/r7/opsWords.ts` (`setOnPurpose`) | No caller. |
| `frontend/sdv-ui/src/api.ts` (`LOCAL_ISOLATION_ENTITY_ID`) | Only a test. |
| `frontend/sdv-ui/src/r7/topbar/TopBar.tsx` (one prop) and `frontend/sdv-ui/src/r7/topbar/AccountMenu.tsx` (`entity` field) | Passed or declared but never read. |

### Old scripts

| Path | Why it is unused |
|---|---|
| `Test-SDV-Foundation.ps1` | An old acceptance script for the foundation API; the only caller of several endpoints above. |
| `Cleanup-SDV-Legacy-Demo-Records.ps1` | A one-time clean-up of an old demo sending system's records; nothing calls it. `README.md` still names it as an optional helper: that line goes with it. |
| `scripts/sdv-vault-preflight.py` | Nothing runs it. `Start-SDV-Local.ps1` does the same check itself and names the file only in a comment, so deleting it would change that comment in a protected file: the owner decides. |
| `scripts/sdv-rolling-runner.py` | Only `Start-SDV-WSL.sh`, the Windows WSL start, uses it. |
| `scripts/packaging/New-SdvSourceArchive.ps1` | Only the old V1 package scripts below use it. |
| `Complete-SDV-V1-Release-Readiness-Unit25-FIX3.ps1`, `Test-SDV-V1-Release-Readiness-Unit25.ps1` | One-time V1 freeze scripts. |
| `New-SDV-V1-ReleasePackage.ps1`, `New-SDV-V1-GAPackage.ps1` | They need files that no longer exist, so they can't run; `New-SDV-Package.ps1` replaced them (0131, #49 and #50). |
| `Validate-SDV-UI-R1D.ps1`, `Test-SDV-UI-ADMIN-R2.ps1` | They check screens that the R7 design replaced (0131, #45 and #46). |

## Keep (unused, but on purpose)

| Path | Why it stays |
|---|---|
| `SdvErrorCode.AUD_017` | No Java sends it, but the database's triggers do, and the screen has words for it (`problemWords.ts`). |
| `StartupFailure` / `SdvErrorCode.SYS_010` | Retired in task 0081. A code once given out is never used for something else. |
| `Start-SDV-Local.ps1` (environment variables near line 250 that nothing reads) | The file has protected local changes (CLAUDE.md). Listed only; the owner decides. |
