# Report 0110: Roles and access, the code change (server side)

Date: 2026-12-07 (New York)
Branches: `feat/roles-and-access` (0110a, PR #97, merged 75f0974) and `feat/roles-and-access-b` (0110b), into `release/vero-v2`
Outcome: DONE (server side; screens come in 0112, 0113, 0116)

**Split (task allows it):** **0110a** = requirement update + roles/capabilities, forbidden grants, the new separation rule, Confidential for Business users, Business admin read-only, self-approval proof per kind. **0110b** = "Let IT look", support session, technical view of one document, Platform ops only inside a session, ending a print/download grant early.

## What was done (0110a)

1. **Branch `release/vero-v2`** made from `release/vero-r7` at 3ff33c9 and pushed, with its first commit b198e9a: `ci.yml` runs `ci-passed` on pull requests into `release/vero-v2` too (and its header comment says so). **Protection** set through the GitHub API exactly like r7: `ci-passed` required (app 15368), pull requests only (0 approvals), admins included, no force-push, no deletion.
2. **Requirement** `docs/product/ROLES-AND-ACCESS.md`: status approved; no Auditor anywhere (column, separation rule, open point, section 7 item 4); the open points became section 8 "Decided" with the owner's defaults (audit list IT admin, Platform ops only in a session; "Let IT look" 15/30/60 minutes, default 30, ticket or reason required, one named IT admin; support session at most 4 hours with a reason, any IT admin of the entity ends it; Internal = `STANDARD`). Section 7 says which item is 0110a and which 0110b.
3. **Capabilities** (`RoleCapabilities`): Business user + `VIEW_CONFIDENTIAL` (built in). Business admin + `SEARCH_RECORDS`, `VIEW_PDF`, `VIEW_CONFIDENTIAL`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT` (built in, not configurable).
4. **Forbidden grants** (`SdvAccessRules.FORBIDDEN_GRANTS`), every ✗ of the requirement's section 4:
   - `ONLY_RESTRICTED_STEWARDS_SEE_HIGHLY_CONFIDENTIAL`: Business user, Business admin, IT admin, Platform ops × `VIEW_HIGHLY_CONFIDENTIAL`, `REQUEST_SENSITIVE_ACCESS`.
   - `TECHNICAL_ROLES_NEVER_SEE_CONTENT`: IT admin, Platform ops × `VIEW_CONFIDENTIAL`, download, print, redaction.
   - `BUSINESS_ADMIN_READS_ONLY`: Business admin × download, print, redaction, level change, quarantine, quarantine by filter.
   - `STEWARDS_NEVER_APPROVE_SENSITIVE_ACCESS`: unchanged.
   `VIEW_CONFIDENTIAL` is no longer forbidden for the Business admin. Plain-words reasons in `CapabilityPolicyService.FORBIDDEN_REASONS`. Whatever is stored, a forbidden grant is never in effect (unchanged rule).
5. **Separation**: new rule `BUSINESS_ADMIN_NOT_BUSINESS_USER`; it runs wherever the others run (OIDC sign-in, local sign-in), so a broken rule is withheld, recorded (`ROLE_CONFLICT_DETECTED`), shown as "Roles withheld at sign-in" (`ROLES_WITHHELD`), and refused `SDV-ROL-004` when nothing is left.
6. **Nobody approves their own request**: the rule was already there for every kind. New test `AccessRequestApprovalsTest.nobodyDecidesTheirOwnRequestOfAnyKind` covers print, download, document lowering and record lowering (both decisions, alone and in bulk, audited); held redaction, hold release (`SDV-APR-006`, `SDV-HLD-012`) and quarantine release (`SDV-QUA-010`) were already proven (named in the test's comment).
7. **Maps and guides**: SECURITY-MAP (matrix, separation table, forbidden grants), SENSITIVITY-REDACTION-MAP (who opens what, rules), Business admin guide (role table, intro, separation), `docs/design/sensitivity/ROLE-MATRIX.md` marked superseded for roles.

## No other product's name or behaviour in code: yes

## Decisions taken

- **Split into 0110a and 0110b** (allowed by the task): 0110a changes no table and no endpoint, so it can merge alone and the risky part (two changesets, new endpoints) gets its own review.
- **`release/vero-v2`'s first commit pushed straight to the new branch** (before protection), since the PR into it needs the CI trigger to run `ci-passed`.
- **Old tests that used Business admin + Business user as an allowed pair** now expect the new rule (withheld; refused `SDV-ROL-004` where nothing is left) or use Platform ops as the other admin; their intent is kept. `DocumentLevelEnforcementTest`'s matrix follows the requirement's section 4 instead of ROLE-MATRIX 3.1.
- **`Test-SDV-BusinessExperience-B.ps1`** (old, LOCAL-DEV-MAP marks it so; only the old release-readiness scripts call it) signs in as Business admin + Business user and expects an old capability list; left unchanged (it was already out of date before this task).

## Commands run and results

| Command | Result |
|---|---|
| `mvn -o -pl sdv-security -am test` | 74 tests, 0 failures (after updating the matrix tests) |
| `mvn -o test -pl sdv-local,sdv-web -am` (first run) | 6 expected failures from the new rules (role matrix, BA+BU pair), fixed as described; Postgres tests skipped locally |
| same, the four touched test classes | 28 tests, 0 failures |
| `pwsh ./Build-SDV-All.ps1` (full build with tests) | BUILD SUCCESS: sdv-security 74, sdv-web 830 (0 failures, 60 Postgres tests skipped without a local test database), sdv-setup 14; frontend `npm ci`, typecheck and production build |
| `npm run typecheck` | passed |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 443 of 443 files mapped |
| GitHub API: branch protection on `release/vero-v2` | set (copy of r7) |

Not run (Speed rules: no changeset, no screen changed): schema checks, `ui:capture`. CI runs the Postgres tests.

## Tests: counts, and any failures with their output

New or changed: `FinalRoleMatrixTest` (new matrix; new `theBusinessAdminReadsButNeverTakesOutOrChangesADocument`), `SdvAccessRulesTest` (new `aBusinessAdminIsNeverAlsoABusinessUser`; every ✗ listed), `RoleCapabilitiesTest`, `CapabilityPolicyServiceTest`, `RoleSeparationGuardTest`, `OidcJwtAuthenticationConverterTest`, `RoleSeparationAtSignInTest`, `LocalSignInRoleSeparationTest`, `RoleSeparationAdminTest`, `DocumentLevelEnforcementTest` (Business user opens Confidential; Business admin reads, tags and notes, never prints, downloads or redacts), `AccessRequestApprovalsTest` (new `nobodyDecidesTheirOwnRequestOfAnyKind`). No failures left.

## Files changed

`RoleCapabilities.java`, `SdvAccessRules.java`, `CapabilityPolicyService.java`; the tests above; `.github/workflows/ci.yml`; `docs/product/ROLES-AND-ACCESS.md`; `docs/architecture/SECURITY-MAP.md`, `SENSITIVITY-REDACTION-MAP.md`; `docs/guides/business-admin-guide.md`; `docs/design/sensitivity/ROLE-MATRIX.md`; `docs/work/0110-task.md`, this report.

## Commits

- b198e9a ci: run ci-passed on pull requests into release/vero-v2 (task 0110) (on `release/vero-v2`)
- docs(work): task 0110
- 75af890 feat(security): roles and access 0110a
- docs(work): report 0110 (0110a)

## What was done (0110b)

1. **Changeset 055** (`055-it-look-support-sessions.sql/.yaml`, approved by the task): `it_look_grants` and `support_sessions`, with their rules in the database too (15/30/60 minutes and the end time that follows from them; reason lengths; never to oneself; a session at most 4 hours; one open session per entity, `ux_support_session_open`). Checksum baseline updated.
2. **"Let IT look"** (`ItLookService`, `ItLookController`): someone who can open the document (the document's own check) names one IT Admin who signed in to this entity as IT Admin (`role_holders`), 15, 30 or 60 minutes, ticket or reason required. Never Highly Confidential, checked at the grant and at every opening (a raised level closes it). An IT Admin can't grant (not even to another IT Admin), nobody grants to themselves. The granter ends it early; it ends by itself (sweep every 30 s). The IT Admin's view is the normal viewer with a clearance of exactly the document's level and no other capability: pages only. Audited: `IT_LOOK_GRANTED` (with the ticket), `IT_LOOK_OPENED`, `IT_LOOK_ENDED`, `IT_LOOK_REFUSED`. Codes `SDV-ITL-001` to `-005`.
3. **Support session** (`SupportSessionService`, `SupportSessionController`): the IT Admin opens one for 1 to 240 minutes with a reason; any IT Admin of the entity ends it; it ends by itself. `SUPPORT_SESSION_GRANTED`, `SUPPORT_SESSION_ENDED`. Codes `SDV-SUP-001` to `-003`.
4. **Platform ops only inside a session**: `CapabilityPolicyService.effectiveCapabilities` gives `PLATFORM_OPERATIONS_ADMIN` nothing in an entity without an open session there (`SupportSessionGate`; a failed lookup counts as none; no gate means closed). Every use inside one is recorded in the entity's trail as `SUPPORT_SESSION_USED` (once a minute per session, person and capability). Health details now go to `IT_ADMIN` only (`application.yml`); system info's technical details go by `VIEW_TECHNICAL_FAILURES` instead of the role name (fixes an open point of the API map).
5. **Technical view of one document** for IT (`GET /api/v1/operations/documents/{documentId}`, `VIEW_TECHNICAL_FAILURES`): status, sending system, type, size, pages, dates, attempts and error code, storage volume, quarantined; any level; never content. Audited `DOCUMENT_TECHNICAL_VIEWED`.
6. **Ending a print/download grant early** (`POST /api/v1/admin/access-requests/{requestId}/end-grant`): only the approving Business Admin, only while approved, unused and valid; else `SDV-APR-018`. Audited `SENSITIVE_ACCESS_GRANT_ENDED`.
7. **Audit sentences** for the 9 new actions in `AuditSentences` (CSV export and sealed reports). Not in `auditWords.ts`: this task is server side; the screen words come with the screens.
8. **Error codes** documented in `docs/api/error-codes.md` (new sections SUP and ITL, plus APR-018).
9. **Schema check script** knows 055 (`-From 055`, step 4zg, the two tables excluded from the fingerprint), and CI's list of PostgreSQL-only tests includes the new `GrantsPostgresTest`.
10. **Maps**: SECURITY (functions, rules, settings, matrix note, sources), API (two new controllers, end-grant, technical view, system info; the stale role table fixed for 0110a), DATA (055, both tables), AUDIT (9 new actions, 106 in all), OPERATIONS (technical view, health roles, codes), APPROVALS (end early), SCREENS (what has no screen yet), SENSITIVITY-REDACTION (never Highly Confidential; technical view without content), README (changesets 001–055). IT admin guide: support sessions, "Let IT look", technical view.

### Decisions taken (0110b)

- **The vendor's name stays out of code** (`NexZenAI` appears only in the requirement): code says "support session" and "Platform Operations".
- **Platform ops gating is in the capability layer**, not in each controller, so every present and future Platform ops address follows it, and refusals are the usual `AUTHORIZATION_DENIED`. `GET /api/v1/support-session` is checked by role, since Platform ops has no capability outside a session.
- **The IT Admin's viewer** reuses the normal viewer service with a clearance built from the grant (only the document's level, no Highly Confidential, no quarantine review); download, print, tags, comments and redaction have no address under `/api/v1/it/it-look`.
- **Who can be named**: an IT Admin who signed in to this entity in the last 30 days (`role_holders`), since Vero has no user directory.
- **`SUPPORT_SESSION_USED` once a minute** per session, person and capability, so a screen that polls does not flood the trail; the first use is always there.
- **Ending a grant early sets it `EXPIRED`** (no new status, no schema change to `access_requests`); the audit event says it was ended.

### Commands run and results (0110b)

| Command | Result |
|---|---|
| `mvn -o -q test -pl sdv-security,sdv-web -am -Dtest=SupportSessionServiceTest,ItLookServiceTest,TechnicalDocumentServiceTest,SupportSessionCapabilityTest,AccessRequestApprovalsTest,CapabilityPolicyServiceTest,SystemInfoControllerTest,ProductNameGuardTest` | 55 tests, 0 failures |
| `mvn -o -q test -pl sdv-web -am -Dtest=AuditExportTest` | 8 tests, 0 failures |
| `mvn -o -q test -pl sdv-web -am -Dtest=GrantsPostgresTest` | compiles; 5 skipped (no local test database; runs in CI) |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS: sdv-security 79, sdv-web 862 (0 failures, 65 Postgres tests skipped locally), sdv-setup 14; frontend typecheck and build |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 456 of 456 files mapped |
| `pwsh ./Test-SDV-SchemaUpgrade.ps1 -From 055` | **not run: refused by this machine's permission check** (QUESTIONS.md Q-8). CI builds every changeset and runs every PostgreSQL-only test, `GrantsPostgresTest` and the new end-early part of `AccessRequestPostgresTest` included. |

### Tests (0110b)

New: `SupportSessionServiceTest` (9), `ItLookServiceTest` (13), `TechnicalDocumentServiceTest` (3), `SupportSessionCapabilityTest` (5), `GrantsPostgresTest` (5, CI). Changed: `AccessRequestApprovalsTest` (two end-early tests), `AccessRequestPostgresTest` (end early on PostgreSQL), `SystemInfoControllerTest` (details with and without a session), `AuditExportTest` (the new sentences), `ApprovalsControllerTest`, `ApprovalsFixture`.

## Not done, and why

- `Test-SDV-SchemaUpgrade.ps1 -From 055`: refused by the permission check (Q-8); CI covers a fresh schema.
- Screens: by design (0112, 0113, 0116).

## Suggested next step

Merge 0110b on green `ci-passed`; then 0111.

0110 done

## Questions for the owner

Q-8 (schema upgrade check permission), not blocking.
