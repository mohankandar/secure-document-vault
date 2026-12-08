# 0118 report: UI v2 server follow-ups (0115b, 0116b, 0117c)

Branch `feat/ui-v2-server-followups` from `release/vero-v2` (af9df6a); `release/vero-r7` had not moved (3ff33c9). One commit per part, plus one for Q-17 (changeset 057, answered while the PR was open). The owner test run was left alone (Q-15).

## Part 1: 0115b, exact quarantine counts (Q-13 A), commit c2f6d36
- `GET /api/v1/quarantine/summary` → `{documentsHeld, openIncidents, releaseRequested, releasedLast30Days}`.
  - `QUARANTINE_DOCUMENTS` (else `SDV-QUA-002`); the list's visibility rule applied in the query; not audited; `no-store`.
  - `documentsHeld` counts only in-force documents of levels the person reviews.
  - Released counts by `closed_at` in the last 30 days, as the screen did.
- `singleReleasesToday` on the incident view: this person, this incident, last 24 hours. The limit check (`SDV-QUA-012`) now uses the same private method, so the screen's n is exactly what the limit counts.
- Screen: the tiles come from the summary ("…" while counting, "—" if the call fails; never a number from loaded rows), and the incident says "Releases one by one today: n of 25". The page-counting code is gone.
- Also fixed: `countSingleReleases`/`findSingleReleases` lost their fail-open defaults (0 / empty) in the port, which would have switched the limit off for any repository that forgot them. QUARANTINE-MAP open point closed.
- Left: a Steward looking at a filter incident still being prepared sees its count grow as rows are written (the expected total includes levels they can't open). The Open/Released group headers still count the page shown.

## Part 2: 0116b (Q-14 B), commit 96268f0
- **Support session**
  - `GET /api/v1/support-session` carries `reason`.
  - New `POST /api/v1/support-session/{sessionId}/end`, for Platform Operations only.
  - **The rule as built:** a session names only the entity, so "its own" means the open session of the entity it works in. The checks, in order:
    1. role `PLATFORM_OPERATIONS_ADMIN`, else `SDV-SUP-003`;
    2. `VIEW_TECHNICAL_FAILURES` through the session gate (fails closed: `SDV-ROL-006`, audited);
    3. it is this entity's open session, else `SDV-SUP-003`.

    Platform Operations can never grant, list, extend or use IT's end (all need `CONFIGURE_TENANT_AUTH`, which it never holds).
  - Audited `SUPPORT_SESSION_ENDED`, with `endReason` (`ENDED_BY_SUPPORT` / `ENDED_BY_IT`), `endedBy`, `endedByRole`, `grantedBy`.
  - The Operations bar shows the reason and End session (asks first; then the no-session page). `ROLES-AND-ACCESS.md` section 6 has one line for the rule.
  - **Q-17 (answered A, done here):** changeset 057 lets `end_reason` be `ENDED_BY_SUPPORT` (055's unnamed check replaced by `ck_support_session_end_reason`; additive, no data changed), and the service stores it. IT's ended list says "Ended by support (name)". Schema upgrade check: see Commands.
- **Legal holds**
  - `GET /api/v1/admin/legal-holds?after=` → `{items, next, total}`: 50 a page, newest first (`placed_at desc, hold_id`), with the page cut in the query.
  - A cursor Vero didn't give gets the new `SDV-HLD-013` (documented in error-codes.md, OPERATIONS-MAP, `problemWords.ts` and the business admin guide).
  - The total is a real count, served by existing indexes. The screens show "Showing 51–100 of 230" with Next page / First page; "200 or more" and `HOLD_LIST_MAX` are gone.
- **Placeholder:** already "For example: sdv/loan-origination-client" (fixed in 0117).
- **BACKLOG.md:** items 5 (code-chosen words for server sentences, with i18n) and 6 (per-service health timing) added.

## Part 3: 0117c, For you for Business users (Q-16 B), commit 53f3dab
- **What the code allows:** Business users can't ask for downloads or prints (`REQUEST_SENSITIVE_ACCESS` is a forbidden grant for them). Their only request is redaction of a held document, which needs `PERMANENT_REDACTION`. My Q-16 recommendation assumed otherwise; corrected in Q-18.
- **Rule as built:** `GET /api/v1/business/access-requests` (the Stewards' own-requests list, widened instead of duplicated) also answers someone with `PERMANENT_REDACTION`.
  - It returns only the caller's own requests in this entity.
  - Every deciding endpoint still refuses them (`SDV-APR-005`), and asking to print still refuses (`SDV-APR-001`).
  - An IT admin stays refused.
  - Without either capability: `SDV-APR-015` as before (message reworded).
- **Notices:** worked out from the person's own list: decided (with the decline reason), about to expire (within 24 hours), expired; 30 days. Read state lives in the browser per person, like Stewards' Updates. No changeset.
- **Screen `ForYouOwn.tsx`:**
  - Updates (Mark as read, Mark all as read) and Your requests (waiting first, then the last 30 days), with no deciding.
  - The page keeps "Only a Business admin decides requests".
  - For you shows on the bar for a Business user who may redact; the count adds their unread notices.
  - The opening pop-up tells them when their requests were decided.
  - Other roles are unchanged.
- **Q-18 answered A, as built.** Server-side read state is BACKLOG.md item 7.
- **Left:** waiting-first and the 30-day cut are applied to the server's 100 newest requests. Waiting requests expire within days, so losing one needs over 100 newer requests in that time.

## Tests
- **Backend:**
  - summary visibility: a level the person may not know is never counted; other entities are excluded; the 30-day edge;
  - `singleReleasesToday` equals `countSingleReleases`;
  - the controller shape;
  - Platform Operations ends only its own open session, never another entity's, an ended or expired one, and never grants, lists or extends;
  - the audit shows who ended it and in what role;
  - 230 holds page exactly once in order, and a bad cursor is refused;
  - a Business user's list never holds another person's or entity's requests and decides nothing.
  - The PostgreSQL checks for the new SQL skip locally and run in CI.
- **Frontend:** tiles and the one-by-one line, the bar's reason and End session, hold paging words and pieces, and the Business user's For you (9 tests).
- **e2e tour:** Operations End session; a Business user For you step. Type-checked, not run (Q-15).
- **No existing expectation changed** except where the old behaviour was replaced: "200 or more" and the "N+" tiles.

## Maps and docs
- Maps: QUARANTINE, SECURITY, API, OPERATIONS, HOLDS-RETENTION-ERASE, AUDIT, DATA, APPROVALS, NOTIFICATIONS, SCREENS.
- Also `docs/api/error-codes.md`, `docs/guides/business-admin-guide.md` and `docs/product/ROLES-AND-ACCESS.md` section 6.

## Commands run (from the repository root)
- `cd backend && mvn -o -q test -pl sdv-web -am` after each part. Totals from the surefire reports: 884, 897 and 899 tests, 0 failures each time.
- `cd frontend/sdv-ui; npm test`: 41 files, 374 tests passed. `npm run typecheck`: passed. `npm run build`: built (the usual large-chunk warning).
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 of 485 mapped.
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS; sdv-web 899 tests, 0 failures, 67 skipped (PostgreSQL, CI only).
- `pwsh ./Test-SDV-SchemaUpgrade.ps1 -From 057`: PASS in 393 s (status shows only 057; the reviewable SQL holds only 057; update applied; 4zi end_reason allows `ENDED_BY_SUPPORT`, no data changed; 4f PostgreSQL tests passed; nothing else changed). The first run failed only because the script expected one test in `LegalHoldPostgresTest` (now two) and two in `QuarantinePostgresTest` (now three); the expected counts were corrected and the second run passed.
- Not run: e2e (the app can't start while the owner test holds port 8280, Q-15).

0118 done
