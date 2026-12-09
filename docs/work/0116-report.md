# 0116 report: UI v2, part 6 (Admin, IT, Operations)

Branch `feat/ui-v2-admin` from `release/vero-v2`; `release/vero-r7` had not moved (3ff33c9), so nothing was merged in. UI only: no backend file changed.

## What changed

**1. Admin area** (was Business administration; address `#/governance` kept)
- Group tabs: Access (Roles and permissions, Notifications) · Records rules (Search fields, Keeping documents) · Oversight (Legal holds, Restrictions, Decisions made, Reports, Audit reports, Licence). Groups, ledes and page rules in `adminRules.ts`.
- The Approvals tab is gone (For you has it). Old addresses still work: `#/governance/access` opens Roles and permissions, `#/governance/approvals` opens For you, an unknown tab opens Roles and permissions.

**2. Admin pages**
- Roles and permissions (`AdminRoles.tsx`): the roles table (was People & roles), "To give someone a role …", then the permissions matrix with Undo changes / Save changes. The outside sign-in product named as an example is gone.
- Notifications: every server event, with Immediately / Every hour / Every 4 hours / Once a day (a time of day for once a day), e-mail and Teams/Slack; **one Save changes and Discard** for the whole list (`adminNotificationRules.ts`). Save sends one `PUT` per changed event, in order; a refusal shows on its own row and the rest still go.
- Search fields: ↑ ↓ beside the drag handle, How it matches as a dropdown in the table, a Sensitive switch column; cards Record title, Limits, Field list below. Every edit rule kept.
- Keeping documents: the rule in use as facts; the new rule is a form on the page; earlier rules folded. The 36,500-day limit, the approval tick and `SDV-RET-004` stay.
- Legal holds: a tick box for each found document (received and level only), "Hold N documents"; the search label is the record's own identifier label.
- Restrictions: six read-only count tiles, a sending-system filter, links to For you and Legal holds (the old link to the removed Approvals tab was broken).
- Decisions made (`AdminDecisions.tsx`, new, `#/governance/decisions`): the last 30 days' decisions from `GET /api/v1/admin/access-requests/decided`.
- Reports: "Counts only …", four reports, Export CSV, grey loading rows.
- Audit reports: generate, list, verify (the verify button now reads "Check").
- Licence: valid banner, facts, this month's use including people at the same time. The server's `clockMessage` text is no longer shown; Vero's own sentence is.

**3. IT area.** Tabs Status, Sending systems (was Integrations), Storage, Sign-in, Notifications, Audit reports, About.
- Status (`ItStatus.tsx`, rules `itStatusRules.ts`): four tiles (Storage, Sending systems, Sign-in, Problems), each with a dot and a link to the tab that fixes it; **Problems by kind: All · Could not store · Stuck · Missing documents, with Check again**; unidentified intake attempts; checks with the diagnostic bundle; Access granted to you and to support.
- The old tabs Problems and Access granted are parts of Status; `#/tenant/problems` and `#/tenant/it-look` open Status.
- Kinds come from `opsProblemRules.ts`; a server state that fits no kind shows under All as "Other" and is named in a callout, never dropped.
- Sending systems, Storage, Sign-in, Notifications keep today's behaviour; loading is a grey skeleton; tables become rows on iPad. About adds "Database" (matches this version or not).

**4. Operations.** Tabs Overview, Problems, Storage (read only), Health, Checks (new; was inside Health, with its own Check again and the diagnostic bundle), Audit log (was Audit), About.
- The session bar (`OpsSession.tsx`) under the header: customer, granted by, "technical only, no document content", time left; amber with Reload once it has ended.
- Without a session, Platform operations sees "No support session is open for <entity>" and what to ask IT, instead of "This page isn't part of your role"; the problem count on the area tab is asked for only while a session is open.
- Problems shows a Code column for Platform operations only.

**5. Support session** (`ItAccess.tsx`, rules `opsSessionRules.ts`; IT side needs `CONFIGURE_TENANT_AUTH` like the endpoints)
- Let IT look: each open look with Open read-only (moved here from the old IT tab; the viewer is unchanged).
- Support session: who granted it, the reason, time left, End now (asks first); else "Grant support a session…": reason 3–500 characters with a counter, length 30 minutes, 1, 2, 3 or 4 hours (1 hour first). These are the server's limits (`SDV-SUP-001`); the three `SDV-SUP-*` refusals have words in `problemWords.ts`.
- "Ended, last 30 days" (folded): ended sessions and looks.

Dark theme: all new CSS uses the tokens. iPad: below 900 px the tables become rows, panels open as sheets, touch targets at least 44 px. Old screen code removed in the same change: `PeopleTab` / `RolesTab` (now `AdminRoles.tsx`), `ItLooks`, the old IT Problems wiring, checks inside Health, 27 unused CSS rules and the old `.it-look` styles.

## Not possible from today's server (need a backend change; owner to decide)
- The Operations bar's **reason** and **End session**: the status call (`GET /api/v1/support-session`) leaves the reason out on purpose, and only the IT Admin can end a session.
- Decisions made's "Requested by": `/decided` does not send who asked (For you hides it on purpose too).
- Legal holds "50 a page": the server returns at most 200 holds with no cursor; the list still says "200 or more".
- The Sign-in tile's "Test passed today 08:10": the server keeps no record of the last sign-in test; the tile names the sign-in in use and links to "Test sign-in →".
- Licence sizes stay in GB (no "1 TB" style).

## What people will notice
- Tab names: Roles and permissions (People & roles merged in), Audit reports (Admin and IT), Sending systems, Audit log.
- Notifications save once for the list. Keeping documents has an inline form ("Cancel", "Start new rule"). Legal holds lets you choose documents one by one.
- Operations: checks moved from Health to Checks (Health's Check no longer reloads them); Problems shows codes.

## Tests changed
- `routeFromPath.test.ts`: `/governance` and `/governance/nothing` now expect `roles` (Roles and permissions is the first page); a new test that every old Admin address still resolves.
- `e2e/sdv-screen-tour.spec.ts`: Admin pages opened through their group tabs, new words; IT tab list, Sending systems, Status replacing Problems and Access granted; Operations: Audit log, checks on the Checks tab, the no-session page, a 241-minute grant refused with `SDV-SUP-001`, a 240-minute grant with the bar checked and ended at the end. `e2e/ui-compare.spec.ts`: the Legal holds wait. The e2e specs were not run (the app was not started for this task).
- New: `adminRules.test.ts`, `adminNotificationRules.test.ts`, `adminPieces.test.tsx`, `itStatusRules.test.ts`, `opsProblemRules.test.ts`, `opsSessionRules.test.ts`, `itOpsRoutes.test.ts`, `itOpsPieces.test.tsx`. `licenceWords.test.ts` follows the clock sentence.

## Maps
SCREENS (Admin, IT, Operations, Shell, Store; open points `Governance.tsx:99`, `Licence.tsx:25`, `LegalHolds.tsx:93` removed as fixed), API (support session and Let IT look screens), OPERATIONS (tabs, checks, kinds; the `Operations.tsx:23` open point removed), SECURITY, REPORTS-GOVERNANCE, NOTIFICATIONS, HOLDS-RETENTION-ERASE, ENTITIES-LICENSING, APPROVALS.

## Commands run (from the repository root)
- `cd frontend/sdv-ui; npm test`: 38 files, 343 tests passed.
- `npm run typecheck`: passed. `npm run build`: built (the usual large-chunk warning).
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 484 of 484 files mapped.
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS; sdv-web 880 tests, 0 failures, 65 skipped (PostgreSQL, CI only).

## Open points for the owner (also in QUESTIONS.md)
1. Should Platform operations see the session's reason and end its own session (backend change)?
2. Should `/decided` send the requester for Decisions made?
3. Legal holds paging on the server (50 a page)?
4. Should the server record the last sign-in test for the Sign-in tile?
5. Checks (cause and fix) and the notification destination's `reason` still show sentences written by the server, as before. Move them to words by code?
6. Support session default length 1 hour (choices 30 minutes to 4 hours): right?
7. The board's vendor name for support is not used; the screens say "support" / "Platform operations support".
8. `Integrations.tsx` still has the placeholder "For example: okta/loan-origination-client" from before; it names an outside product. Not changed here.

0116 partially done: the Operations bar's reason and End session, Decisions made's "Requested by", legal-hold paging and the last sign-in test time need backend changes (open points 1–4)
