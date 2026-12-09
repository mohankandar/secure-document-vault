# Approvals and access requests map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

Some actions in Vero need a second person. A Restricted Steward asks to print or download one Highly Confidential
document once; a Steward asks to lower a document's or a whole record's sensitivity level; anyone who may redact asks to
redact a document on legal hold; a Business Admin asks to release a legal hold. A Business Admin (never the requester)
approves or declines each request in **Approvals**, or from a one-click link in the "Approval waiting" e-mail. Every
request, decision, refusal, use and expiry is audited; the free-text reason stays in the request, not in the audit.

## Who uses it

| Role | What they do here |
|---|---|
| Restricted Steward | Asks to print or download a Highly Confidential document (`REQUEST_SENSITIVE_ACCESS`); uses the grant once. |
| Document Steward, Restricted Steward | Ask to lower a level (through `SensitivityLevelService`, see `SENSITIVITY-REDACTION-MAP.md`); see their own requests (`CHANGE_SENSITIVITY_LEVEL`). |
| Whoever may redact the document | Asks to redact a document on legal hold (through `CorrectiveRedactionService`). Task 0118 (0117c): a Business user may redact only when a Business admin switches `PERMANENT_REDACTION` on for the role; then this is the only way they ask, and they list their own requests (`PERMANENT_REDACTION`) and see them in For you (`ForYouOwn.tsx`). They decide nothing. |
| Business Admin | Asks to release a legal hold (`MANAGE_LEGAL_HOLD`, legal holds map); sees, approves and declines every request (`APPROVE_SENSITIVE_ACCESS`); opens approval links. |
| Vero (system) | Expires requests and unused grants (`ACCESS_REQUEST_EXPIRED`), applies approved held redactions in the background, sends and closes approval links. |

Screens (frontend `frontend/sdv-ui/src/r7`):

- `ForYou.tsx` (task 0114): area **For you** (`#/foryou/inbox`; `#/governance/approvals` opens it): tiles by kind,
  the "Needs you" line, folding groups Needs you / Updates / Decided recently, bulk ticks with the bottom bar
  (`Decisions.decideTicked`), the decline dialog (reason 3–500, sent as `{reason}`; the server keeps none yet, Q-11)
  and the e-mail link's request (`LinkNotice`). It also lists quarantine incident release requests (quarantine map).
- `ForYouPanel.tsx`: the decision panel (`DecisionPanel`: "If you approve", the requester's last 30 days, also waiting
  on this contract, a release's documents). Rules and words in `forYouRules.ts` (`decidedAlone`, `tickable`,
  `linkTokenFromPath`, `adoptLinkPath`, `linkWords`, `BULK_MAX`). `entry.tsx` calls `adoptLinkPath` before sign-in so
  the token moves from the address into session storage.
- `ForYouOwn.tsx` (task 0118, 0117c): a Business user's For you: Updates on their own requests (decided, with the reason
  when declined; about to expire; expired; Mark as read, kept per person on the server since task 0125) and Your requests (waiting first,
  then those decided or expired in the last 30 days). No decide buttons; the page line says "Only a Business admin decides
  requests." (`forYouRules.ts` `FOR_YOU_REQUESTER_LEDE`, `hasOwnRequests`, `mayUseForYou`, `ownRequestList`, `ownStatus`,
  `ownWhen`; notices in `Notices.tsx`).
- The requester's side (Request popover, Requests tab) is in `Sensitivity.tsx` and `Viewer.tsx` (sensitivity map).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Restricted Steward asks to print or download one Highly Confidential document | `APP/approvals/AccessRequestService.java` › `requestPrintOrDownload`; `UI/Sensitivity.tsx` › `RequestPopover` | `POST /api/v1/business/documents/{documentId}/access-requests` (`AccessRequestController`, 201) | `access_requests` | `ACCESS_REQUEST_CREATED` |
| Steward's lowering request (document or whole record) is stored | `AccessRequestService` › `requestLowerDocument`, `requestLowerRecord` | `.../sensitivity/lower-request` (sensitivity map) | `access_requests` | `ACCESS_REQUEST_CREATED` |
| Redaction of a held document is stored for approval, with its regions and the document version | `AccessRequestService` › `requestHeldRedaction`; `JdbcAccessRequestRepository` › `insertHeldRedaction` | `POST /api/v1/business/documents/{documentId}/redactions` (202) | `access_requests`, `held_redactions` (`WAITING`) | `ACCESS_REQUEST_CREATED` |
| Business Admin asks to release a legal hold (one waiting request per hold) | `AccessRequestService` › `requestHoldRelease`, `holdReleasesWaiting`; `HoldReleases` (implemented by `LegalHoldService`) | legal holds endpoints (`LegalHoldController`, legal holds map) | `access_requests` (`hold_id`), `legal_holds` | `ACCESS_REQUEST_CREATED` |
| The requester's own requests, newest first (at most 100), named by sending system and primary identifier; only rows with `requested_by` = the caller in the caller's tenant (`findByRequester`); task 0118: also a Business user's (For you) | `AccessRequestService` › `mine`; `UI/ForYouOwn.tsx`, `ForYou.tsx` › `Updates`, `Notices.tsx` | `GET /api/v1/business/access-requests` (`AccessRequestController`) | `access_requests`, `documents`, `submissions` | `ACCESS_REQUEST_EXPIRED` for any it expires |
| Task 0125: the requester's read state for their own requests (Updates, the Requests count, the pop-up), on the server so every device agrees; first read counts every decision there as read; marks only their own requests (`findOwn`), refused with `SDV-APR-019` otherwise | `APP/approvals/RequestReadStateService` (`state`, `mark`, `STATES`, `MARK_LIMIT` 100); port `APP/port/RequestReadStateRepository`; `PER/approvals/JdbcRequestReadStateRepository`; `UI/Notices.tsx` | `GET`/`POST /api/v1/business/access-requests/read-state` (`AccessRequestController`) | `access_request_reads`, `access_request_notice_marks` | none |
| Waiting requests, oldest first, grouped by primary identifier (at most 500), with level notes, "Document 2 of 6", the tenant's expiry days and grant hours (task 0114), and each requester's requests of the last 30 days by status (task 0114; counts only, one grouped read on `idx_access_requests_requester`) | `AccessRequestService` › `pending`, `documentView`, `recordView`, `position`, `requesterHistories`; `JdbcAccessRequestRepository` › `countByRequesterSince`; `UI/ForYou.tsx`, `ForYouPanel.tsx` | `GET /api/v1/admin/access-requests?kind=&requester=` (`ApprovalsController`) | `access_requests`, `documents`, `submissions`, `record_sensitivity_levels` | `ACCESS_REQUEST_EXPIRED` for any it expires |
| Decisions of the last 30 days by every Business Admin (at most 50), never the reason or the requester | `AccessRequestService` › `decidedRecently`; `ForYou.tsx` (Decided recently group); Admin › Decisions made (`AdminDecisions.tsx`, task 0116) | `GET /api/v1/admin/access-requests/decided` | `access_requests` | none |
| Approve or decline one request; task 0114b: a decline needs a reason of 3 to 500 characters (`SDV-APR-002`), stored in `access_requests.decline_reason` (changeset 056) and shown to the requester (their request list and in-app notice); the audit says only `declineReasonGiven` | `AccessRequestService` › `decide`, `decideOne`, `declineReason`; `ForYou.tsx` › `Decisions.decide` | `POST /api/v1/admin/access-requests/{requestId}/approve`, `POST .../{requestId}/decline` | `access_requests` | `ACCESS_REQUEST_APPROVED` / `ACCESS_REQUEST_DECLINED`; `ACCESS_REQUEST_DECISION_REFUSED` (DENIED) on refusal |
| Approve or decline up to 100 at once; each is decided and audited on its own | `AccessRequestService` › `decideMany`; `ForYou.tsx` › `Decisions.decideTicked` (at most `BULK_MAX` ticked) | `POST /api/v1/admin/access-requests/decisions` with `{decision, requestIds}` | `access_requests` | as above, per request |
| Approved print/download becomes a grant for one use within the grant window | `decideOne` (`PRINT`, `DOWNLOAD`) | (approve endpoint) | `access_requests.expires_at` = approval + grant hours | `ACCESS_REQUEST_APPROVED` (with `grantExpiresAt`) |
| Approved lowering is applied at once and written to the level history | `AccessRequestService` › `lowerDocument`, `lowerRecord` | (approve endpoint) | `documents.sensitivity_level`, `record_sensitivity_levels`, `sensitivity_level_changes` | `DOCUMENT_SENSITIVITY_LOWERED` / `RECORD_SENSITIVITY_LOWERED` |
| Approved held redaction is marked for the background job | `decideOne` (`REDACT_HELD`); `JdbcAccessRequestRepository` › `approveHeldRedaction`; job in `CorrectiveRedactionService.applyApproved` | (approve endpoint) | `held_redactions` (`APPROVED`) | `ACCESS_REQUEST_APPROVED` |
| Approved hold release releases the hold in the same transaction | `decideOne` (`RELEASE_HOLD`) → `HoldReleases.releaseApproved` | (approve endpoint) | `legal_holds` | `ACCESS_REQUEST_APPROVED` (+ legal holds map's release event) |
| Use a grant (check only, or use once together with its audit event) | `APP/approvals/SensitiveAccessGrantStore.java` › `grant`; `JdbcAccessRequestRepository` › `findValidGrant`, `useGrant` | (print and download paths, documents map) | `access_requests` (`USED`, `used_at`) | `SENSITIVE_ACCESS_GRANT_USED` |
| Give a used grant back when nothing left Vero | `SensitiveAccessGrantStore` › `giveBack`; `giveBackGrant` | (download/print failure paths) | `access_requests` (`APPROVED` again) | `SENSITIVE_ACCESS_GRANT_RETURNED` |
| Task 0110b. The Business Admin who approved a print or download ends it early, while it is approved, unused and valid (it becomes `EXPIRED`); anyone else, or any other state: `SDV-APR-018`, nothing changed | `SensitiveAccessGrantStore` › `endEarly`; `JdbcAccessRequestRepository` › `endGrant` (guarded update; `expires_at` becomes now, kept after `requested_at` as the table requires); `WEB/admin/ApprovalsController` › `endGrant` | `POST /api/v1/admin/access-requests/{requestId}/end-grant` (`APPROVE_SENSITIVE_ACCESS`) | `access_requests` (`EXPIRED`) | `SENSITIVE_ACCESS_GRANT_ENDED` (accessRequestId, kind, requestedBy) |
| Expire pending requests past their time and approved print/download grants past their window | `SensitiveAccessGrantStore` › `expireDue`; `JdbcAccessRequestRepository` › `expireDue` | called by `mine`, `pending`, `decide`, `decideMany`, `requestHeldRedaction`, `requestHoldRelease`, `holdReleasesWaiting`, and (task 0107) `requestPrintOrDownload`, `requestLowerDocument`, `requestLowerRecord` | `access_requests` (`EXPIRED`) | `ACCESS_REQUEST_EXPIRED` (actor `SYSTEM` / `vero`) |
| Tell people: approvers that a request waits, the requester the outcome; identifier only when the level is known and not Highly Confidential | `AccessRequestService` › `tell` → `NotificationPort` | none | none | (notifications map) |
| Send one-click Approve/Decline links instead of the plain message, for `PRINT`, `DOWNLOAD`, `LOWER_LEVEL` only, and not when the requester is on the Business Admin list | `APP/port/ApprovalLinkPort.java` › `offer`; implemented by `WEB/notifications/VeroApprovalLinks.java` (notifications map) | none | `access_requests.link_request_id` | none |
| Close the link's request when Vero decides (after commit) | `ApprovalLinkPort` › `decided`; `VeroApprovalLinks.decided` | none | `access_requests.link_request_id` | (platform-core's link audit) |
| Open a link: show what it is for, decide nothing | `WEB/notifications/ApprovalLinkController.java` › `open`; `UI/ForYou.tsx` (`LinkNotice`), `forYouRules.ts` | `POST /api/v1/approval-links/open` with `{token}` | `access_requests` | `APPROVAL_LINK_USED` on refusal (`LinkAudit`) |
| Confirm a link: Vero decides through `AccessRequestService.decide` with all its checks | `ApprovalLinkController` › `decide` | `POST /api/v1/approval-links/decide` with `{token}` | `access_requests` | `ACCESS_REQUEST_APPROVED` / `DECLINED`; `APPROVAL_LINK_USED` |
| Keep a link's token out of addresses: path `/approvals/link/<token>` becomes `#/foryou/inbox`, token held in session storage until used | `forYouRules.ts` › `linkTokenFromPath`, `adoptLinkPath`, `linkWords` | none | none | none |

## Rules and limits

| Rule | Code | Enforced in |
|---|---|---|
| Asking for print/download needs `REQUEST_SENSITIVE_ACCESS` | `SDV-APR-001` (403) | `AccessRequestController.require` |
| Listing one's own requests needs `CHANGE_SENSITIVITY_LEVEL` or (task 0118) `PERMANENT_REDACTION`; the list holds only the caller's own (no right over anyone else's) | `SDV-APR-015` (403, audited `AUTHORIZATION_DENIED` on `CHANGE_SENSITIVITY_LEVEL`) | `AccessRequestController.mine` (`authorization.has(PERMANENT_REDACTION)` first, not audited) |
| Task 0125: the read state is the caller's own (same rights as the list); a change names at most 100 of the caller's own requests in this entity, in a known state; `noticedUpTo` never moves back or past now | `SDV-APR-019` (400), `SDV-APR-015` (403) | `RequestReadStateService.mark`, `AccessRequestController.requireAsker` |
| Seeing or deciding requests needs `APPROVE_SENSITIVE_ACCESS` | `SDV-APR-005` (403, audited `AUTHORIZATION_DENIED`) | `ApprovalsController.requireApprover` |
| Reason 3 to 500 characters (trimmed); hold release uses `SDV-HLD-002` | `SDV-APR-002` (400) | `AccessRequestService.reasonOf` |
| Print/download only for a Highly Confidential document (effective level) | `SDV-APR-003` (409) | `requestPrintOrDownload` |
| Print/download only for an `AVAILABLE` document the person can open | `SDV-APR-014` (409), `SDV-SEN-008` (403) | `requestPrintOrDownload`, `DocumentAccessGuard.requireOpenable` |
| Kind is exactly one of `PRINT`, `DOWNLOAD`, `LOWER_LEVEL`, `LOWER_RECORD_LEVEL`, `REDACT_HELD`, `RELEASE_HOLD`; the request endpoint takes only `PRINT` or `DOWNLOAD` | `SDV-APR-012` (400) | `AccessRequestService.kind` |
| Unknown or non-canonical document reference | `SDV-APR-013` (404) | `referenceOf` |
| One waiting request per person and target (same kind and document, or same record); one waiting release per hold | `SDV-APR-004` (409) | partial unique indexes `uq_access_requests_pending_document`, `uq_access_requests_pending_record` (changesets 027, 048); `holdReleaseWaiting` |
| Nobody decides their own request | `SDV-APR-006` (403) | `decideOne`; also changeset 027 (`decided_by` never equals `requested_by`) |
| Unknown request | `SDV-APR-007` (404) | `decideOne` |
| Only a `PENDING`, unexpired request is decided; a request someone else decided at the same moment | `SDV-APR-008` (409) | `decideOne`, `stillWaiting` |
| Whole-record lowering, held redaction and hold release are never decided in bulk | `SDV-APR-009` (409) | `decideOne` (`bulk`) |
| Bulk: 1 to 100 requests; decision exactly `APPROVE` or `DECLINE` | `SDV-APR-010` (400) | `decideMany`, `decision` |
| A lowering no longer applies (level changed, document gone) | `SDV-APR-011` (409) | `lowerDocument`, `lowerRecord` |
| A held redaction no longer applies (document changed or not available) | `SDV-APR-017` (409) | `decideOne` (`REDACT_HELD`), `approveHeldRedaction` |
| The Business Admin who placed a hold never approves its release (declining is allowed) | `SDV-HLD-012` (403) | `decideOne` (`RELEASE_HOLD`) |
| A refused decision is rolled back and audited on its own | `ACCESS_REQUEST_DECISION_REFUSED` | `AccessRequestService.refused` |
| A grant is used in one statement with its audit event; two uses at once can't both succeed; a grant that can't be read is no grant | none | `SensitiveAccessGrantStore.grant`, `JdbcAccessRequestRepository.useGrant` (`for update skip locked`), `DocumentAccessGuard.requirePrintOrDownload` |
| A grant is given back only if it is `USED` by this person for this document and kind; the reason text must match `[a-z ]{1,60}` | none | `SensitiveAccessGrantStore.giveBack`, `giveBackGrant` |
| The approver never sees a title, file name, other case field or content: only primary identifier, received date, page count, levels, requester, reason, time | none | `PendingRequestView`, `JdbcAccessRequestRepository.findDocumentFacts` |
| An unknown level or identifier is never named in a message | none | `AccessRequestService.tell`, `higher` |
| Approval link: links switched off, or the entity not set up in identity | `SDV-NTF-007` (409) | `ApprovalLinkController.look` |
| Approval link of another entity | `SDV-NTF-008` (409) | `ApprovalLinkController.look` |
| Approval link: permission checked before anything about the request is shown; refusals named by platform-core's `ApprovalRefusal` (for example `LINK_INVALID`, `NOT_AN_APPROVER`) and audited without the token | none | `ApprovalLinkController.look`, `refused`, `notYours` |
| Link token shape: base64url, one dot, 8 to 400 and 8 to 200 characters | none | `forYouRules.ts` › `linkTokenFromPath` |
| Settings: whole numbers in range; per-tenant entries `tenant id=number`, no tenant twice; else Vero does not start | `SDV-SYS-008` | `ApprovalSettings` |
| UI: whole-record, held-redaction and hold-release rows can't be ticked; a reason 3 to 500 characters before sending | none | `forYouRules.ts` › `decidedAlone`, `tickable`; `Sensitivity.tsx` › `RequestPopover` |

## Settings

| Setting (environment variable) | Default | Effect | Where |
|---|---|---|---|
| `sdv.approvals.grant-hours` (`SDV_APPROVALS_GRANT_HOURS`) | `24` (1 to 168) | How long an approved print/download may be used | `ApprovalSettings.grantWindow`, `application.yml` |
| `sdv.approvals.pending-days` (`SDV_APPROVALS_PENDING_DAYS`) | `7` (1 to 90) | How long a request waits before it expires; also the link lifetime (capped at 30 days) | `ApprovalSettings.pendingWindow`; `VeroNotificationsConfiguration.approvalType` |
| `sdv.approvals.tenant-grant-hours` (`SDV_APPROVALS_TENANT_GRANT_HOURS`) | empty | Per-tenant grant hours, `tenant id=number,...` | `ApprovalSettings` |
| `sdv.approvals.tenant-pending-days` (`SDV_APPROVALS_TENANT_PENDING_DAYS`) | empty | Per-tenant pending days | `ApprovalSettings` |
| `platform.notifications.approvals.link-key-secret` (`PLATFORM_NOTIFICATIONS_APPROVALS_LINKKEYSECRET`) | not set | Switches approval links on (a key in the key service); without it `ApprovalLinkPort.NONE` is used (plain messages only) and the link page answers `SDV-NTF-007` | `VeroNotificationsConfiguration.approvalLinkPort`, `ApprovalLinkController` |
| Fixed in code | — | 100 per bulk call, 500 waiting listed, 100 own requests, 50 decisions over 30 days, reason 3 to 500 | `AccessRequestService` constants |

## Tests

Backend: `AccessRequestApprovalsTest`, `AccessRequestPostgresTest`, `ApprovalsControllerTest`,
`ApprovalsScreenSupportTest`, `SensitivityLevelChangeTest`, `HeldRedactionApprovalTest`, `HeldRedactionPostgresTest`,
`DownloadGrantFirstByteTest`, `LegalHoldServiceTest`, `LegalHoldPostgresTest`, `LegalHoldControllerTest`,
`ApprovalLinkControllerTest`, `ApprovalLinksTest`, `MailSinkTest`, `StartupCodesTest`; fixture `ApprovalsFixture`.

Frontend: `forYouRules.test.ts`, `forYouPieces.test.tsx`, `forYouOwn.test.tsx` (task 0118: a Business user's For you).

Task 0118 (0117c): `ApprovalsControllerTest.aBusinessUserWhoMayRedactListsOnlyTheirOwnAndDecidesNothing`,
`ApprovalsScreenSupportTest.aBusinessUsersOwnListHoldsOnlyTheirOwnRequestsWithWhatTheNoticesNeed`, and the own-list
checks in `AccessRequestPostgresTest` (tenants and people apart, real SQL).

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/AccessRequestService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/RequestReadStateService.java` (task 0125)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RequestReadStateRepository.java` (task 0125)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/approvals/JdbcRequestReadStateRepository.java` (task 0125)
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/AccessRequestKind.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/AccessRequestStatus.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/ApprovalSettings.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/SensitiveAccessGrantStore.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/HoldReleases.java` (also legal holds)
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/SensitiveAccessGrants.java` (also sensitivity)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/AccessRequestRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/ApprovalLinkPort.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/approvals/JdbcAccessRequestRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/ApprovalsController.java`
`frontend/sdv-ui/src/r7/ForYou.tsx`
`frontend/sdv-ui/src/r7/ForYouPanel.tsx`
`frontend/sdv-ui/src/r7/ForYouOwn.tsx`
`frontend/sdv-ui/src/r7/forYouRules.ts`

Read for endpoints and links only (owned by the notifications and API maps):
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/AccessRequestController.java`,
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/ApprovalLinkController.java`,
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroApprovalLinks.java`.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/AccessRequestService.java:165` | fixed | **Fixed in task 0107 item 5:** these three now run `expireDue` first. Was: `requestPrintOrDownload`, `requestLowerDocument` (198) and `requestLowerRecord` (212) didn't run `expireDue` first, so an expired request still marked `PENDING` blocks a new identical one with `SDV-APR-004` until someone opens a list (the viewer's `mine` call usually sweeps it first). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/SensitiveAccessGrantStore.java:105` | fixed | Expiry only happens when someone reads or decides (no background job), and it only writes an audit event; `docs/guides/business-admin-guide.md:87` says "the requester is told", but no notification event exists for an expiry. Task 0118: in-app only, a Business user's For you says "about to expire" (24 hours before) and "expired" from their own list; no e-mail. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/approvals/JdbcAccessRequestRepository.java:110` | later | A `held_redactions` row starts `WAITING` and is never changed when its request is declined or expires, so such rows stay `WAITING` for good. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/ApprovalsController.java:27` | fixed | The class comment says "No screen uses these yet (S9a)", but `ForYou.tsx` uses every endpoint. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroNotificationsConfiguration.java:99` | later | A link's lifetime uses the global `sdv.approvals.pending-days` (at most 30), not `tenant-pending-days`, so a tenant with a longer wait has links that end before the request does. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/approvals/AccessRequestKind.java:3` | fixed | The comment lists only `PRINT`, `DOWNLOAD`, `LOWER_LEVEL`, `LOWER_RECORD_LEVEL`; `REDACT_HELD` and `RELEASE_HOLD` are documented only on their constants. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/resources/db/changelog/027-access-requests.sql:12` | fixed | The changeset comments describe records by `record_key` / `record_key_sha256`, which changeset 048 replaced with `record_id`; the code follows 048. **Fixed in task 0132.** |
