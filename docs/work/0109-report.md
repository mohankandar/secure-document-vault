# 0109 report: roles and access requirements (docs only)

Branch `docs/roles-requirements` from `release/vero-r7` at `61535ec` (the 0108 merge). The task file was committed first (`b3c618a`). Documentation only: no code, no build, no tests.

## What was written

- **`docs/product/ROLES-AND-ACCESS.md`**, the requirement, with the eight sections the task asks for:
  1. Principles
  2. Customer structure
  3. Roles (Auditor new)
  4. The function table with today's capability per row
  5. Roles never held together
  6. Grants
  7. What changes from today
  8. Open
- **Links:**
  - `docs/architecture/README.md`: a new section, "The requirement for roles and access".
  - `docs/architecture/SECURITY-MAP.md`: "the requirement this map follows … where they differ, the code is not yet changed (task 0110)".
  - `docs/product/README.md`: a line saying the document replaces the baseline on roles once approved.

## How it was checked

- **Today's state:** read from the maps (`SECURITY-MAP`, `APPROVALS-MAP`, `AUDIT-MAP`, `OPERATIONS-MAP`, `NOTIFICATIONS-MAP`, `SENSITIVITY-REDACTION-MAP`, `HOLDS-RETENTION-ERASE-MAP`, `REPORTS-GOVERNANCE-MAP`, `API-MAP`) and `docs/install/SETUP.md`.
- **Is the map still current?** `git diff 772ddd6 b3c618a -- backend/sdv-security` is empty, so `SECURITY-MAP.md`'s role table still matches the code. The capability list was read from `Capability.java`.
- **platform-core 1.3.0:** read only from the published jars in the local Maven cache. Nothing was built or changed. The identity schema `V4__platform_grants.sql` was read: `idn_platform_grant` has no end time, reason or granter, and no class offers a session. What fits and what is new is in section 6 of the document.
- **Map coverage:** `pwsh ./scripts/Test-SDV-MapCoverage.ps1` reports 443 of 443 files mapped. No source file changed.

## Findings for the owner (also in the document, section 8, each with a default)

1. **Auditor and sealed audit reports:** may the Auditor generate them, or only read? Default: read only. This is the open point the task names.
2. **The audit list** (`VIEW_TECHNICAL_FAILURES`; today IT admin and Platform ops) is not in the table. Default: IT keeps it; Platform ops sees it only in a session; the Auditor doesn't get it.
3. **"Let IT look":**
   - Which IT admin receives it. Default: one named IT admin.
   - The ticket: Vero has no ticket system. Default: the granter types a ticket reference.
   - The length. Default: fixed at 30 minutes.
4. **Support session:**
   - Who may end it early. Default: any IT admin of the entity, which widens "the person who granted it".
   - The length. Default: at most 4 hours per grant.
5. **"Internal" is `STANDARD`** in the code and on the screens. Default: no rename.

Facts the owner may not expect:
- **`VIEW_CONFIDENTIAL` is a forbidden grant for the Business admin today**, so 0110 must take it off that list.
- **Platform operations today holds its technical view and the full audit list permanently in every active entity.**
- **Nobody can approve their own request today, of any kind**, so that part needs no change.

## Decisions taken (owner not asked, per the queue rule)

- **Section 8 gives a default for each new open point** so that 0110 is not blocked; the owner can overrule any of them when approving.
- **The vendor's name, NexZenAI, is used as the task wrote it.** `ProductNameGuardTest` does not scan Markdown under `docs/` (other than the install guides), and the name appears only in requirement prose, not in code.
- **The support session needs a new table**, which is a schema change for the owner to approve in 0110. It is stated in the document, not designed here.

No other product's name or behaviour in code.

## Merge

PR into `release/vero-r7` from `docs/roles-requirements`, merged on green `ci-passed` as a merge commit; the PR and merge commit are in `QUEUE.md` (row 27j).

0109 done
