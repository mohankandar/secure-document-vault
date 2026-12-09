# 0125 report: server-kept read state, and per-service health times (backlog 6 and 7)

Branch `feat/v2-read-state-health` from `release/vero-v2`. Run 2026-12-08, 23:15 to 00:10 New York. `sdv-vault` reported `sealed=false` (read-only check). Vault was not touched.

## 1. Read state on the server (backlog 7, Q-18): done
- **Changeset 058** (`058-request-read-state.yaml` / `.sql`) holds only IDs, times and a fixed state word, with no text:
  - `access_request_reads (tenant_id, subject, request_id, read_state, read_at)`:
    - primary key `(tenant_id, subject, request_id)`;
    - `request_id` references `access_requests`, on delete cascade;
    - `read_state` is one of `APPROVED`, `DECLINED`, `EXPIRED` or `EXPIRING`;
    - a check refuses a blank subject;
    - an index on `request_id`.
  - `access_request_notice_marks (tenant_id, subject, noticed_up_to, created_at)`: one row per person, the "noticed up to" time of the For you count.
- **Server:**
  - Port `RequestReadStateRepository`, service `RequestReadStateService` and `JdbcRequestReadStateRepository`.
  - On a person's first read, one statement starts their state: everything already decided counts as read. A second device that starts at the same moment changes nothing.
  - A change may name only the caller's own requests, at most 100 at once, with a known state; otherwise **SDV-APR-019** (new; it is in `error-codes.md`).
  - A "noticed up to" time later than now is cut back to now, and the time never moves back.
- **API:**
  - `GET` and `POST /api/v1/business/access-requests/read-state`. They need the same right as "my requests" (Steward or Business user), otherwise SDV-APR-015.
  - The person and the organisation come only from the session. A body that names a `subject` or `tenantId` is refused (400), because the API refuses unknown fields.
- **UI** (`Notices.tsx`, `ForYou.tsx`, `liveApi.ts`):
  - The browser copy (`vero.requests.seen.<person>` in localStorage) is gone. The page keeps a copy of the server's answer and removes the old key once.
  - Marking as read updates the page at once, then saves to the server; if saving fails, it reloads from the server.
  - While the state is loading, nothing shows as unread, so no unread badge flashes.
- **Tests:**
  - `RequestReadStateServiceTest` (4 tests): two sessions of one person agree; another person's requests are refused; limits; start and time rules.
  - `RequestReadStatePostgresTest` (1 test, real Postgres), with two services standing in for two devices:
    - both devices see the same state;
    - nobody can read or mark another person's state, nor another organisation's;
    - the table checks refuse bad rows;
    - deleting a request deletes its read rows (cascade).
  - `ApprovalsControllerTest`: the read state is refused to every role without the right. In the new test `theReadStateIsAlwaysTheCallersOwn`, a body naming `subject` or `tenantId` gets 400, a bad ID or time gets SDV-APR-019, and a clean body gets 200.
  - `forYouOwn.test.tsx`: the browser test now uses a fake server. Marking as read affects only the person who marked it, and shows on every device of theirs.
  - Tour: the requester-notice test waits on the server's read state instead of localStorage.

## 2. Per-service health (backlog 6, Q-16): done
- **`OperationsService`:** each service in the health answer carries `responseTimeMs` and `lastCheckedAt`.
  - Storage joins Vero, the database and the key service. Its states are Working, Not set up, Needs attention and Down, from the storage volume's own check.
  - Vero's time is the time of the whole answer.
  - No new right.
- **Operations › Health:** two new columns, "Response time" and "Last checked". A service that wasn't measured shows "Not measured" or "Not checked", never a guess.
- **Tests:**
  - `ServiceHealthTimesTest` (5 tests).
  - `serviceHealthRows.test.tsx` (new), and the test data in `itOpsPieces.test.tsx` and `opsProblemRules.test.ts`.
  - Tour: the "Platform Operations Administrator screens" Health check expected 3 services. It now expects 4, the two new columns, and a time or "Not measured"/"Not checked" in each row.

## Schema upgrade check
`pwsh ./Test-SDV-SchemaUpgrade.ps1`: **PASS in 399 s** (files in `.runtime/schema-upgrade/20261208-234028`).
- 058 is in the lists of steps 3a, 3b and 3c.
- New step **4zj. After 058: read state on the server**: both tables exist and are empty, with their three checks, and neither has a text column.
- `RequestReadStatePostgresTest` ran inside the check: 1 run, 0 failed, 0 skipped.
- The script now knows 058:
  - in its ValidateSet, its checked list and the reviewable-SQL assert;
  - the two new tables are excluded from the "no other table changed" step;
  - the new Postgres test is in its test lists.

The first run failed at that "other table changed" step, because the two new tables weren't excluded yet. After adding them, the run passed.

## Local database
The local `sdv_vero` database was one changeset behind. `Start-SDV-Local.ps1` refused to start (SDV-SYS-001) until 058 was applied with the documented step, `Update-SDV-Schema.ps1 update` (MAC-SETUP). The password came from the project's local helper and was never printed. 058 only adds tables.

## Shots
2 shots are in `~/dev/sdv/queue/design/vero-v2/review/0125/`:
- `desktop-health.png`: four services, each with its response time and last-checked time;
- `desktop-health-next-run.png`.

## Tests
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS, with 1050 backend tests run, 0 failures, 0 errors and 72 skipped. It ran before the last changes:
  - the upgrade script (the table exclusions);
  - the tour's Health check.

  Neither change is part of the build.
- Targeted Maven, all passed:
  - `RequestReadStateServiceTest`: 4;
  - `ApprovalsControllerTest`: 7;
  - `ServiceHealthTimesTest`: 5;
  - `ProblemsAndAuditRecordsTest`: 7;
  - `RestrictedNamesInAdminViewsTest`: 4.
- `npm test`: 44 files and 406 tests passed.
- `npm run typecheck`: passed, also after the tour change.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 488 files mapped, 0 left out.
- Tour: desktop only, one worker, under `nice -n 10`, at least 60 s between runs.
  - "Approvals, legal holds, requester notices and the audit level filter (task 0030)": passed.
  - "Platform Operations Administrator screens": failed twice on the old count of 3 services, which is expected, since Storage was added on purpose. It passed after the check was updated.

## CI
The first CI run of PR #114 failed in `backend`: `RequestReadStatePostgresTest` reused tenant ID `…0000e1`, which `LegalHoldPostgresTest` and `DuplicateIntakePostgresTest` also use. CI runs every Postgres test against one database, whereas the upgrade check gives each its own fresh one. The test now uses its own ID range (`…0125e1` and up). No product code changed.

## Maps
- `NOTIFICATIONS-MAP.md`: the read state is now kept on the server.
- `APPROVALS-MAP.md`: the read-state process and rule, and the three new source files.
- `DATA-MAP.md`: the 058 row and the two new tables.
- `API-MAP.md`: the two read-state endpoints, and the health answer's new fields.
- `OPERATIONS-MAP.md`: per-service times and storage health.
- `SCREENS-MAP.md`: `RequestNotices`, the Updates tab's `markViewed`, and the Health columns.
- `README.md`: "changesets 001 to 058".

## Commands run (from the repository root)
- `cd backend; mvn -q -pl sdv-web -am test -Dtest=<class> -Dsurefire.failIfNoSpecifiedTests=false` (the classes above)
- `pwsh ./Build-SDV-All.ps1`
- `pwsh ./Test-SDV-SchemaUpgrade.ps1`
- `pwsh ./Update-SDV-Schema.ps1 update -Url jdbc:postgresql://localhost:5433/sdv_vero -Username sdv`
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`
- In `frontend/sdv-ui`:
  - `npm test`, `npm run typecheck`, `npm run build`;
  - `nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --workers=1 -g "requester notices"`;
  - `… -g "Platform Operations Administrator screens"`.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`

0125 done
