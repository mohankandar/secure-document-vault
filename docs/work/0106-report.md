# 0106 report: map corrections from the independent review

Branch `docs/map-corrections` from `release/vero-r7` at `772ddd6`. Documentation only: no code changed, nothing built, tested, started or stopped. Each correction was checked against the code at `772ddd6`, and every map changed here now says "Checked against `772ddd6`".

## What changed per finding

| Finding | Change |
|---|---|
| VERO-DOC-001 audit wording | `README.md`: the audited actions are those in `AUDIT-MAP.md`, and the application can add rows but not change or remove them. `AUDIT-MAP.md` ("What it is for", the Functions row, the Rules row): rows of `audit_events` and `audit_reports` are append-only for the application. Changeset `037-sealed-audit-append-only.sql` adds the triggers (`SDV-AUD-017`) and revokes UPDATE, DELETE and TRUNCATE from PUBLIC and from every non-owner role. The owner (Vero's database user) and a superuser can still drop or disable the triggers; that is an operating assumption (restricted DBA access, backups). Which actions are audited points to the event list. `grep` of the other maps found no other such wording: the "for everyone" in `ENTITIES-LICENSING-MAP.md` is about a 404 and the "can't be changed" in `OPERATIONS-MAP.md` is about a capability, so both were left. |
| VERO-DOC-002 suspension delay | `SECURITY-MAP.md` step 5 and `API-MAP.md` step 3: the status is cached by `ActiveTenantCache` under `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`, default 30, 0 to 60, 0 = off), so a suspension takes effect within that time. |
| VERO-DOC-003 controller pattern | `API-MAP.md` step 5 and `README.md` request path step 3 call `requirePrincipal()` + `AuthorizationService.require(...)` the usual pattern for protected business and admin controllers, and `API-MAP.md` lists the exceptions (below). `SECURITY-MAP.md` step 6 points to that list. |
| VERO-DOC-004 role capabilities save | `SECURITY-MAP.md` (Functions row) and `API-MAP.md` (PUT `/api/v1/admin/role-capabilities`) say the whole request is validated first, but the save is not one transaction. The path is `update` → `CapabilityPolicyService.replace` per role → `JdbcDocumentActionRepository.replaceOverrides` (delete, then inserts) → audit append. A failure part-way can leave a role partly saved with no audit event; this is marked "known defect, fix queued". Changeable keys left out of a role's map are stored as `false` (`CapabilityPolicyService.replace`). |
| VERO-DOC-005 retention maximum | `HOLDS-RETENTION-ERASE-MAP.md`, Rules: the three layers as they are now. The screen (`MAX_DAYS = 36500`) and the guide (`business-admin-guide.md:52`) give a maximum. The server (`RetentionPolicyService`) only checks the days are positive, and the controller and changesets add no maximum, so the API accepts any positive number. Marked "known gap, fix queued". |
| VERO-DOC-006 coverage script limit | `README.md`, under the rule: the script proves only that every source path is named in some map, not that a map is right. Maps are confirmed by review, and "Checked against" says which commit each describes. |

## Controllers outside the usual pattern (item 3)

All 37 controller classes in `backend/sdv-web/src/main/java` were read; each endpoint was classified with a script, then the unclear ones by hand. Every endpoint not listed here calls `requirePrincipal()` + `AuthorizationService.require(...)`, often through a small helper (`requireAdmin()`, `actor(...)`, `approver()`).

| Controller | Endpoint(s) | Its own check |
|---|---|---|
| `BrowserSignInController` | `GET /api/v1/session/sign-in` | public (`permitAll` in `SecurityConfiguration`) |
| `SdvErrorController` | `/error` | public |
| actuator (not a controller) | `/actuator/health`, `/liveness`, `/readiness`, `/actuator/info` | public (`SecurityConfiguration`) |
| `FirstStartController` | `GET /api/v1/first-start`, `POST /api/v1/first-start/activate` | `EntityChoicePrincipal` with verified sign-in details |
| `EntityActivationController` | `POST /api/v1/admin/entities/{slotId}/activate` | `EntityChoicePrincipal`'s slots, or a person's verified sign-in (`BUSINESS_ADMIN` role in local-header mode); no capability |
| `SessionEntitiesController` | `GET /api/v1/session/entities`, `POST /api/v1/session/entity-switch` | also answers `EntityChoicePrincipal`; otherwise `requirePrincipal()` only |
| `SessionCapabilitiesController` | `GET /api/v1/session` | `requirePrincipal()` only |
| `SystemInfoController` | `GET /api/v1/system/info` | `requirePrincipal()` only; details by role |
| `FoundationAdminController` | `GET /api/v1/admin/foundation/context` | `requirePrincipal()` only |
| `OperationsController` | `GET /api/v1/operations/capacity-banner` | `requirePrincipal()` only |
| `NotificationsController` | all 15 | role check (`IT_ADMIN` / `BUSINESS_ADMIN`, `SDV-NTF-001`), not a capability |
| `LicenceController` | `GET /api/v1/admin/licence` | static `RoleCapabilities.has(...)` first, then `require(VIEW_RESTRICTIONS)` |
| `CaseFieldController` | one read | either of two capabilities |
| `ApprovalLinkController` | `POST /api/v1/approval-links/open` | `AuthorizationService.has(...)`, answers "not yours" instead of 403 |
| `SubmissionController`, `DocumentIntakeController` | all 7 | `requireIngestionSourcePrincipal()`; no capability |

`FoundationExceptionHandler` has no endpoints.

## Other things seen (list only, not fixed)

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/resources/db/changelog/037-sealed-audit-append-only.sql:2` | doc-code gap | The changeset's comment says the triggers refuse "for everyone, the owner included" and that "the running app's user loses those rights". The revoke loop skips the table owner, which is the running app's user, so that user keeps the rights and can drop the triggers. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java:268` | doc-code gap | Notification settings are guarded by a fixed role, not a capability, so the role and capability table in `SECURITY-MAP.md` does not decide them and a Business Admin override cannot change them. |
| `docs/work/0105-report.md` (Decisions taken) | defect (doc) | It says to stop the owner test's Vero with `Stop-SDV-Local.ps1`, which doesn't stop it (it uses other process records). The correct step is in QUEUE.md and the handoff: `kill $(lsof -ti tcp:8280 -sTCP:LISTEN)`. |

## Addendum (queue row 27g2, owner 2026-12-06)

PR #91 was merged before the addendum arrived, so it went in a small PR of its own (`docs/maps-purpose`):
- `docs/architecture/README.md` now opens with **Purpose and audience**. The maps are working documents for development that save tokens; a coding session works from the map and opens code only for the lines it changes or doubts. Each map must be complete enough to work from: every rule, limit, state, transaction boundary, audit event and error code with file:line. The audience is AI coding sessions and technically advanced team members. Code changes update their map in the same change, and a wrong map is corrected in the same change.
- `CLAUDE.md`, "Work routine": the same rule, read before starting a task.

## Checks run

- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 440 of 440 files mapped.
- The names in `ProductNameGuardTest`'s `names.txt` searched in the added lines: none.
- No build or tests (task rule); CI's `ci-passed` checks the PR.

No other product's name or behaviour in code.
