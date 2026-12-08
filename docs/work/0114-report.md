# Report 0114: UI v2, part 4 (For you)

Date: 2026-12-08 (New York)
Branch: `feat/ui-v2-for-you`, into `release/vero-v2`
Outcome: PARTIALLY DONE. Everything is built and checked, except that the requester is not told a decline reason yet (Q-11, a schema change that waits for the owner). It was not seen running (see "Not checked").

`release/vero-r7` had not moved, so nothing was merged first. There is no schema change and no new dependency.

## Server reads added (item 6 allows read-only reads with the same role checks)

- **The requester's last 30 days** (`AccessRequestService.pending`).
  - Each waiting request now carries `requesterLast30Days` = `{asked, approved, declined, expired}`.
  - Counts only, never which documents or why. Approved includes used ones; asked includes the waiting one.
  - It is one grouped read for the whole list (`JdbcAccessRequestRepository.countByRequesterSince`), on the existing index `idx_access_requests_requester`.
  - The field guard in `AccessRequestApprovalsTest` gained this field on purpose.
- **Grant hours.** `GET /api/v1/admin/access-requests` now also carries `grantHours`: how long an approved print or download may be used (`ApprovalSettings.grantWindow`, 24 by default). "If you approve: …" uses it.
- **A release's documents:** `GET /api/v1/admin/quarantine-releases/incidents/{incidentId}/documents?after=` (`QuarantineService.releaseDocuments`).
  - Same check as the other release calls: `APPROVE_SENSITIVE_ACCESS`, otherwise `SDV-APR-005`.
  - Only while a release of that incident waits; otherwise `SDV-QUA-010`.
  - 50 at a time, each by record number, level, date received, pages, and whether it is still held. Never a title, file name, document ID or reason.
  - The Business admin reviews no quarantine, so the rule is the one for opening a document: only levels they may open are listed. Highly Confidential documents are counted ("and N more you can't open"). This was raised as Q-12, for information.
  - Not audited, like the exposure report on screen.

Tests:
- `ApprovalsScreenSupportTest` (+1).
- `AccessRequestPostgresTest` (the count query; runs in CI).
- `QuarantineServiceTest` (+1: the levels listed, the count, before and after the request, another tenant, a bad reference).
- `QuarantineControllerTest` (roles and no-store).
- `ApprovalsControllerTest`.
- `ApprovalLinkControllerTest` (the records' new fields).

Maps: API, APPROVALS, QUARANTINE, SECURITY and NOTIFICATIONS.

## Screens (items 1–6)

**Where For you lives.**
- New area **For you** (`#/foryou/inbox`), the first tab for both stewards and the Business admin. Opening Vero still lands on Records.
- Admin › Approvals is gone. `#/governance/approvals` and the e-mail link's address open For you.
- Old files deleted: `Approvals.tsx`, `ApprovalLink.tsx`, `approvalLinkWords.ts` and their tests. Their test cases moved to `forYouRules.test.ts`.
- New files: `ForYou.tsx`, `ForYouPanel.tsx`, `forYouRules.ts`, plus tests.

1. **Tiles, the line and tools.**
   - Tiles by kind with counts; pressing one filters the list.
   - The yellow line reads "Needs you: N · oldest … · N expires today · requests nobody decides expire after N days". When nothing waits, a green "All clear".
   - Requested by, Group by contract, Oldest/Newest first, and Select.
   - The board says the requester "is told" when a request expires. Nothing tells them today (an APPROVALS-MAP open point), so the line doesn't say it.
2. **Groups.**
   - Needs you, with contract headers; each incident gets its own header.
   - Updates: corrected documents and decisions on the person's own requests, each with Mark as read.
   - Decided recently.
   - Rows are plain sentences. "today" shows in the warn colour when a request expires today. "From your e-mail" marks the request the e-mail link opened.
3. **Decision panel.**
   - The facts, the first-page picture (never for Highly Confidential) and Open in the viewer.
   - **If you approve: …**, from the request's real terms. A whole-contract lowering says the contract's level changes now and for documents that arrive later, while a document with a higher level of its own keeps it, as `lowerRecord` does.
   - The requester's last 30 days, and other requests waiting on the same contract.
   - Approve is the only filled button.
   - Keys A / D / J / K / Esc; none of them work while typing or while a dialog is open.
   - After a decision, the next request opens.
4. **Quarantine releases.** The panel lists the incident's documents, 50 at a time.
5. **Bulk.**
   - Ticks appear on hover or with Select; a light bar at the bottom; up to 100.
   - These can't be ticked: whole-record requests, held redactions, hold releases and quarantine releases.
   - The e-mail link opens its request in the panel. Deciding with the link's own action goes through the link call, so its use is audited.
6. **Decline and refusals.**
   - Decline asks a reason of 3–500 characters, with a counter, and sends it as `{reason}`.
   - **Today's server ignores the reason and keeps none (Q-11).** So the help line says only "Say why, in a sentence." (`DECLINE_HELP`) and promises nothing.
   - Every refusal and notice is kept.

**Fixed on the way.**
- Hold and whole-record requests no longer read "Lower the level of one document".
- The e-mail link no longer shows the server's own message.
- Pagers say "Next page" instead of a fixed "Next 50".
- Esc closes only the topmost panel or dialog.

**Behaviour people will notice.**
- Contract groups no longer fold. They used to fold when more than 10 requests were waiting.
- The groups' Approve all / Decline all buttons became Select all plus the bottom bar.
- Ticking stops at 100. Before, more than 100 were sent in batches.

## Commands run

| Command | Result |
|---|---|
| `cd frontend/sdv-ui; npm test` | 28 files, 232 tests passed |
| `npm run typecheck` | clean |
| `npm run build` | built (the usual over-500 kB chunk warning) |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 471 of 471 mapped |
| `mvn -o test -pl sdv-web -am -Dtest=<the approvals and quarantine tests>` | all passed; the PostgreSQL test is skipped here and runs in CI |
| `pwsh ./Build-SDV-All.ps1` | first run: `ProductNameGuardTest` found another product's name in a code comment in `ForYou.tsx`. The comment was fixed, then BUILD SUCCESS; sdv-web 877 tests, 0 failures, 65 skipped |

Test expectations changed on purpose:
- `routeFromPath.test.ts`: `/governance/approvals` now opens For you.
- The `ALREADY_DECIDED` link case checks the full title.
- The e2e tour and `ui-compare` setup follow the new place. They were not run.

## Not checked

- The screen was not seen running, and the screen tour was not run (sign-in goes through Keycloak). **Owner:** please run `npm run ui:capture` once.
- The server ignoring the decline body was read in the code, not tried against a running server.

## Points for the owner

1. **Q-11, decline reason.** Telling the requester why needs a stored reason: a schema change, waiting for you. Until then the reason is asked for but not kept. A decline through the e-mail link carries no reason either way.
2. **Q-12 (default taken).** The Business admin sees a release's documents up to Confidential; Highly Confidential documents are counted, not listed.
3. **Business users and For you.** The Coverage board gives Business users "For you: own requests and updates". The server refuses their request list today (`SDV-APR-015`) and has no notices for them, so For you is not shown to them.
4. **Group behaviour.** Are contract groups that no longer fold, and Select all in place of Approve all, acceptable?
5. **E-mail address.** The "Approval waiting" messages still link to `/governance/approvals` (`VeroEvent.java`). The screen sends that address to For you. Changing the address itself is a small server change, left for a later task.


## 0114b: stored decline reasons (Q-11 answered A after #102 merged)

Branch `feat/decline-reasons`, its own PR into `release/vero-v2`.

- **Changeset 056** (`056-decline-reasons.sql`). It adds a nullable `decline_reason varchar(500)` to `access_requests` and to `quarantine_release_requests`.
  - A check on each (`ck_…_decline_reason`): only on a `DECLINED` row, trimmed, 3 to 500 characters.
  - Additive: no data changed. Older declines have no reason.
- **Every decline carries a reason.**
  - Which calls: the single decline, the bulk decline (one reason for all), a Decline e-mail link (`{token, reason}`) and the decline of a whole-incident release.
  - Refusals: `SDV-APR-002` for access requests, `SDV-QUA-004` for quarantine releases. Both are documented in `docs/api/error-codes.md`.
  - An approval keeps no reason.
- **The requester sees it.**
  - On their own request: `RequestView.declineReason`, shown in the viewer's request list.
  - In the in-app notice and in For you › Updates: "… declined: “…”".
  - A whole-incident release: the person who asked sees who declined it, when and why, in the incident (`IncidentView.declinedRelease`). Nobody else sees it, and it is hidden while a new request waits.
  - E-mail, Teams and Slack don't carry it.
- **The audit** records only `declineReasonGiven: true`, never the text.
- **Screen.** The decline dialog's help line now reads "The requester sees your reason." The Quarantine banner says "under For you".
- **Tests.**
  - `ApprovalsScreenSupportTest` (+1), `QuarantineServiceTest` (+1), `ApprovalsControllerTest`, `QuarantineControllerTest`, `ApprovalLinkControllerTest` (+1).
  - PostgreSQL checks in `AccessRequestPostgresTest` and `QuarantinePostgresTest`: the column, its check, and `findLastDeclined`.
  - Frontend: 2 render tests.
  - About 40 existing test calls gained the new reason argument. Two field guards (the requester's request fields, the request shapes baseline) gained the new field. The changeset checksum baseline gained line 056, as its rule says. Two frontend tests that pinned the old neutral help line changed with it.
- **Upgrade script.** `Test-SDV-SchemaUpgrade.ps1` now knows 056: the `-From` choices, the reviewable-SQL check and step "4zh. After 056".
- **A bug the upgrade check found.**
  - The first run's PostgreSQL tests failed in `AccessRequestPostgresTest`: expiring overdue requests (`expireDue`) has its own `returning` list, which lacked the new column the row mapper now reads.
  - Fixed by adding `a.decline_reason`. Every other query that uses the mapper uses the shared column list.
  - The in-memory tests could not see it; this is why the upgrade check is required.
- **Maps.** DATA (changeset 056, both tables), API, APPROVALS, QUARANTINE and AUDIT.

| Command | Result |
|---|---|
| `cd frontend/sdv-ui; npm test` / `npm run typecheck` / `npm run build` | 234 passed / clean / built |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 0 left out |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS; sdv-web 880 tests, 0 failures, 65 skipped |
| `pwsh ./Test-SDV-SchemaUpgrade.ps1 -From 056` | first run: failed (the `expireDue` bug above). After the fix: **PASS in 672 s** (16 steps would run, only 056; step 4zh; holds, requests, grants and reports on PostgreSQL; nothing else changed; up to date at 56 changesets) |

0114 done
