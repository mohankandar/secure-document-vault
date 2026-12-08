# Report 0110: Roles and access, the code change (server side)

Date: 2026-12-07 (New York)
Branch: `feat/roles-and-access` (0110a), into `release/vero-v2`
Outcome: PARTLY DONE (0110a done; 0110b follows in its own PR)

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

## Not done, and why

0110b (next PR, branch `feat/roles-and-access-b` from `release/vero-v2`): "Let IT look", support session, technical view of one document, Platform ops only in a session, ending a print/download grant early.

## Suggested next step

Merge this PR on green `ci-passed`, then 0110b.

0110 partially done: 0110b (Let IT look, support session, technical view, ending a grant early) follows in its own PR

## Questions for the owner

None.
