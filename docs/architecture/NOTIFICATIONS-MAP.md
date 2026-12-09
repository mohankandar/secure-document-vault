# Notifications map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

Vero tells people about events by e-mail, Teams or Slack: approvals waiting, decisions on a request, quarantine incidents, legal holds, cleanup failures, and technical problems such as storage full or the key service away. The IT Admin connects the channels and picks the technical events for the whole customer; the Business Admin picks the entity's business events and keeps the lists of who gets e-mail. A message never names a title, file, reason or level, and names a record only by e-mail and never for a Highly Confidential one. Inside Vero, stewards also see stored notices ("a corrected document was sent again") and requesters see notices about decided requests.

## Who uses it

| Role | What they do | Screen |
|---|---|---|
| IT Admin (role `IT_ADMIN`) | Sees channels and their health, connects them, sets the customer time zone, picks technical events, keeps the IT Admins' e-mail list | `frontend/sdv-ui/src/r7/NotificationsIt.tsx` (IT › Notifications, in `TenantAdmin.tsx`) |
| Business Admin (role `BUSINESS_ADMIN`) | Picks the entity's business events, sets the entity time zone, keeps the per-role e-mail lists | `frontend/sdv-ui/src/r7/NotificationsBusiness.tsx` (Admin › Notifications, in `Governance.tsx`) |
| Business Admin (`APPROVE_SENSITIVE_ACCESS`) | Opens an Approve or Decline link from an e-mail and confirms it | `ForYou.tsx` (`LinkNotice`, area For you), calls `/api/v1/approval-links/*` |
| Document and Restricted Stewards (`CHANGE_SENSITIVITY_LEVEL`) | See and mark read the stored intake notices; see notices about their decided requests | `frontend/sdv-ui/src/r7/Notices.tsx` (`IntakeNotices`, `RequestNotices`, shown by `Shell.tsx`) |
| Business user who may redact (`PERMANENT_REDACTION`, task 0118) | Sees notices on their own requests (decided with the reason, about to expire, expired) and marks them read in For you; the `RequestNotices` pop-up for decisions | `frontend/sdv-ui/src/r7/ForYouOwn.tsx`, `Notices.tsx` (`ownUpdates`, `unreadOwnUpdates`, `markOwnUpdatesRead`, `updateLine`) |
| Any signed-in person | Each request records which list roles they hold (`role_holders`) | none (`RoleHolderFilter`) |
| System | Watches technical conditions every 5 minutes; publishes events after each business change commits | none |

Shared screen parts: `frontend/sdv-ui/src/r7/NotificationParts.tsx`, `frontend/sdv-ui/src/r7/notificationWords.ts`.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Show the channels (mail, Teams, Slack from the install config, by secret path), their health, the app address and whether they are connected. Task 0126: a destination's last failure is its code only (the module's `reason` sentence stays on the server); the screen says why in its words, by code and channel (`notificationWords.ts` `DESTINATION_FAILURE_WORDS`, `destinationFailureWords`) | `NotificationsController.it` › `NotificationSettingsService.channels`; `NotificationsIt.tsx` (`itNotifications`) | `GET /api/v1/admin/notifications/it` | platform-core `notif_` settings tables | none |
| Connect the channels under the install's app address (`sdv.public-url`); no address is read from the request | `NotificationsController.connect` › `NotificationSettingsService.connect`; `NotificationsIt.tsx` (`connectChannels`) | `PUT /api/v1/admin/notifications/it` | platform-core settings | `NOTIFICATION_CHANNELS_CONNECTED` |
| At start, move a customer connected under another address to the install's address | `VeroNotificationsConfiguration.veroAlignAppAddress` › `NotificationSettingsService.align` | none | platform-core settings | none (WARN log) |
| List and change technical events (on, how often, e-mail, channels) | `NotificationsController.technical` › `NotificationSettingsService.events`, `change`; `NotificationsIt.tsx`, `NotificationParts.tsx` (`EventsTable`) | `GET /api/v1/admin/notifications/it/events`, `PUT /api/v1/admin/notifications/it/events/{eventId}` | platform-core settings | `NOTIFICATION_SETTING_CHANGED` (level `CUSTOMER`) |
| Set the customer time zone | `NotificationsController.customerZone` › platform-core `EntityTimeZones.setCustomerZone`; `NotificationParts.tsx` (`ZoneForm`) | `PUT /api/v1/admin/notifications/it/time-zone` | identity store (platform-core) | `TIME_ZONE_CHANGED` (`SUCCESS` or `FAILED`) |
| List, add, remove IT Admins who get e-mail (customer-wide list) | `NotificationsController.itRecipients`, `addItRecipient`, `removeItRecipient` › `RecipientListService.list`, `add`, `remove` › `JdbcNotificationRecipientRepository`; `NotificationsIt.tsx`, `NotificationParts.tsx` (`RecipientTable`, `AddRecipient`) | `GET`/`POST /api/v1/admin/notifications/it/recipients`, `DELETE /api/v1/admin/notifications/it/recipients/{recipientId}` | `notification_recipients`, `role_holders` (read) | `NOTIFICATION_RECIPIENT_ADDED`, `NOTIFICATION_RECIPIENT_REMOVED` (role, userId, list; never the address) |
| Show the entity's business events, chat channels (no secret paths), own and customer time zone | `NotificationsController.business` › `businessView`; `NotificationsBusiness.tsx` (`businessNotifications`) | `GET /api/v1/admin/notifications/business` | platform-core settings, identity store | none |
| Change a business event (task 0116: the screen has one Save changes for the whole list and sends one `PUT` per changed event, one after another; a refusal shows on its own row and the rest still go; `adminNotificationRules.ts`) | `NotificationsController.business(eventId, change)` › `NotificationSettingsService.change`; `NotificationsBusiness.tsx` | `PUT /api/v1/admin/notifications/business/events/{eventId}` | platform-core settings | `NOTIFICATION_SETTING_CHANGED` (level `ENTITY`) |
| Set or clear the entity's own time zone | `NotificationsController.entityZone` › `EntityTimeZones.setEntityZone`; `NotificationsBusiness.tsx` ("Follow the customer's" sends empty) | `PUT /api/v1/admin/notifications/business/time-zone` | identity store | `TIME_ZONE_CHANGED` |
| List, add, remove people on the entity's per-role lists | `NotificationsController.recipients`, `addRecipient`, `removeRecipient` › `RecipientListService`; `NotificationsBusiness.tsx`, `NotificationParts.tsx` (`RecipientsByRole`) | `GET`/`POST /api/v1/admin/notifications/business/recipients`, `DELETE /api/v1/admin/notifications/business/recipients/{recipientId}` | `notification_recipients`, `role_holders` | `NOTIFICATION_RECIPIENT_ADDED`, `NOTIFICATION_RECIPIENT_REMOVED` |
| Record which list roles a signed-in person holds; a role gone takes them off that role's lists | `RoleHolderFilter.note` › `RoleHolderService.seen` › `JdbcRoleHolderRepository.roles`, `replace`; `NotificationRecipientRepository.deleteRole` | every authenticated request (written on change, else at most every 10 minutes) | `role_holders`, `notification_recipients` | `NOTIFICATION_RECIPIENT_REMOVED` (`SYSTEM`, actor `vero`, reason `ROLE_GONE`) |
| Publish a one-off event after the change commits | `VeroNotifications.publish` › platform-core `Notifier.publish` / `publishToPerson`; callers: `LegalHoldService`, `AccessRequestService`, `QuarantineService`, `RetentionDeletionService`, `RoleConflictService`, `TechnicalWatch` | none | platform-core outbox | none (failures logged with event id and exception class) |
| Report a lasting condition failing or cleared | `VeroNotifications.failing`, `cleared` › `Notifier.conditionFailing`, `conditionCleared` | none | platform-core | none |
| Find who gets a message: confirmed holders on the role's list; the requester by any list entry | `ListRecipients.resolve`, `person` (platform-core `RecipientResolver`) | none | `notification_recipients`, `role_holders` | none |
| Build the event catalogue (each event, and a Teams/Slack twin `<id>.channel` for events that may name a record) plus platform-core's licensing events | `VeroCatalogue.build`, `VeroEvent` | none | none | none |
| Watch technical conditions every 5 minutes (`watch-delay-ms`): documents not stored, deliveries incomplete, storage near full or full, unidentified intake attempts, key service away. Nothing is read or sent while `WorkGate` is closed (task 0108); the first count of unidentified attempts after a start covers one interval | `TechnicalWatch.run` | none | reads `documents`, `submissions`, storage volumes, unidentified-attempt records through their repositories | none |
| Read notification secrets from the key service (`secret/platform/vero/<path>`, key `value`) at every send | `VaultSecrets.resolve` (platform-core `SecretResolver`) | none | none | none |
| Refuse the start when a configured notification secret is missing from Vero's place | `VeroSecretsCheck.run` | none | none | none |
| Send Approve/Decline links for print, download and lower-level requests (not when the requester is on the Business Admin list) | `VeroApprovalLinks.offer` (port `ApprovalLinkPort`) › platform-core `Approvals.create` | none | `access_requests.link_request_id` (`setLinkRequest`) | platform-core approval audit via `LinkAudit` |
| Close a request's links when Vero decided it | `VeroApprovalLinks.decided` › `Approvals.decidedElsewhere` | none | `access_requests` (`findLinkRequest`) | `APPROVAL_LINK_USED` via `LinkAudit` |
| Open a link (decides nothing) | `ApprovalLinkController.open`; `ForYou.tsx` (`approvalLinkOpen`) | `POST /api/v1/approval-links/open` (token in body) | `access_requests` | `APPROVAL_LINK_USED` on refusal |
| Decide through a link (Vero's own decision with all its checks) | `ApprovalLinkController.decide` › `AccessRequestService.decide`; `ForYou.tsx` (`approvalLinkDecide`) | `POST /api/v1/approval-links/decide` | `access_requests` | `ACCESS_REQUEST_APPROVED` / `_DECLINED` (approvals area); `APPROVAL_LINK_USED` |
| Only a signed-in person with `APPROVE_SENSITIVE_ACCESS` in that entity and customer counts as the link's approver | `SignedInApprover.holdsRole` (platform-core `ApproverCheck`) | none | none | none |
| Show a steward's unread intake notices and mark them read | `IntakeNoticeController` › `StewardNoticeService` › `JdbcStewardNoticeRepository` (reports area); `Notices.tsx` (`IntakeNotices`) | `GET /api/v1/business/intake-notices`, `POST /api/v1/business/intake-notices/read` | `steward_notices` (rows written by `JdbcSecureIngestionRepository`) | `STEWARD_NOTICE_READ` |
| Tell a requester their request was decided, once per new decision on any device (task 0125: kept on the server; before, each browser kept it) | `Notices.tsx` (`RequestNotices`, `loadReadState`, `unseenDecisions`, `markViewed`) over `myRequests`; `APP/approvals/RequestReadStateService` | approvals area endpoint; `GET`/`POST /api/v1/business/access-requests/read-state` | `access_request_reads`, `access_request_notice_marks` (changeset 058) | none (what a person looked at is not audited) |
| Task 0118 (0117c): a Business user's notices on their own requests, derived from their own list only (task 0125: the read marks are on the server, changeset 058): decided (approved; declined with `declineReason`), about to expire (`PENDING`, `expiresAt` within `EXPIRING_SOON_HOURS` 24), expired; decisions of the last 30 days. Mark as read per notice or all, kept per person (`viewed[requestId] = state`; "about to expire" counts once, the expiry is a new notice), so it changes nothing for anyone else. The For you count adds the unread ones | `Notices.tsx` (`expiringSoon`, `ownUpdates`, `unreadOf`, `unreadOwnUpdates`, `markOwnUpdatesRead`, `updateLine`, `requestNoun`); `ForYouOwn.tsx`; `ForYou.tsx` (`useForYouCount`) | `GET /api/v1/business/access-requests`; `GET`/`POST /api/v1/business/access-requests/read-state` | `access_request_reads` (same as a Steward's) | none |

### The events (`VeroEvent`)

| Id | Kind | Who gets it | May name the record by e-mail | Default schedule (`VeroCatalogue.schedule`) |
|---|---|---|---|---|
| `vero.approval-waiting` | business | Business Admins | yes | every 4 hours |
| `vero.request-approved`, `vero.request-declined` | business | the requester | yes | immediately |
| `vero.incident-opened`, `vero.incident-released` | business | Business Admins | no | immediately |
| `vero.hold-placed`, `vero.hold-release-asked`, `vero.hold-released` | business | Business Admins | yes | immediately |
| `vero.roles-withheld` | business | Business Admins | no | every hour |
| `vero.cleanup-failures` | business | Business Admins | no | once a day at 08:00 |
| `vero.documents-not-stored`, `vero.deliveries-incomplete`, `vero.storage-near-full` | technical, condition | IT Admins | no | immediately |
| `vero.storage-full`, `vero.key-service-away` | technical, condition, critical | IT Admins | no | always on (immediately or every hour) |
| `vero.unidentified-attempts` | technical | IT Admins | no | every hour |

## Rules and limits

| Rule | Enforced in |
|---|---|
| Task 0126: a destination carries the failure's code, never the module's sentence; every `FailureCode` has words on the screen, naming no value but `{channel}` | `NotificationSettingsService.Destination`; `notificationWords.ts`; `CodedWordsTest` (backend, `web/operations`) |
| IT endpoints need role `IT_ADMIN`, business endpoints role `BUSINESS_ADMIN` (by role name, not a capability): else 403 `SDV-NTF-001` | `NotificationsController.scope` |
| Notifications switched off, or the entity not set up in identity: 409 `SDV-NTF-007`; the screens show "switched off" | `NotificationsController.service`, `scope`; `ApprovalLinkController.look`; `NotificationParts.tsx` (`isSwitchedOff`) |
| List role: entity lists take `BUSINESS_USER`, `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN`; the customer list only `IT_ADMIN`; else 400 `SDV-NTF-002` (database: `ck_notification_recipients_scope`) | `RecipientListService.role`; changeset `049-notifications.sql` |
| User ID: letters, digits, `.`, `_`, `-`, at most 128; e-mail: one `@`, at most 254; else 400 `SDV-NTF-002` | `RecipientListService.USER_ID`, `EMAIL`; changeset 049 |
| A person goes on a list only if they signed in with that role within the window; else 400 `SDV-NTF-002` | `RecipientListService.add` |
| At most 500 entries per list query (all roles of an entity together); duplicate person and role: 409 `SDV-NTF-003` | `RecipientListService.MAX_ENTRIES`, `add`; `uq_notification_recipients` |
| Removing an unknown or malformed entry: 404 `SDV-NTF-004` | `RecipientListService.remove` |
| Addresses are stored lower-case, only in `notification_recipients`, never in the audit or a log | `RecipientListService.add`, `append`; `NotificationRecipientRepository.Entry.toString` |
| Only confirmed holders (seen with the role in the window) get messages; a requester with two different addresses gets nothing | `ListRecipients.resolve`, `person` |
| An IT Admin leaves the customer list only when no entity shows them as IT Admin any more | `RoleHolderService.seen` |
| Unknown event, unknown or unconnected channel, bad frequency or time, or no app address: 400 `SDV-NTF-005` | `NotificationSettingsService.change`, `channels`, `schedule`, `connect` |
| A critical event stays on, Immediately or Every hour (module refusal mapped to `SDV-NTF-005`) | `NotificationSettingsService.change`, `refusal`; screen: `notificationWords.ts` (`draftProblem`, `allowedFrequencies`) |
| The e-mail event type never gets a Teams/Slack destination; the twin carries no identifier | `NotificationSettingsService.change`; `VeroNotifications.send` (`onlyEmail`) |
| A record is named only when the event allows it, a level is known and not `HIGHLY_CONFIDENTIAL`, and it fits the module's identifier shape | `VeroNotice.mayNameRecord`; `VeroNotifications.identifier` |
| A business notice needs an entity; a requester notice needs the requester; only the counts and times listed for the event are accepted | `VeroNotice` constructor |
| A notification is sent after the commit and never stops or undoes the work | `VeroNotifications.afterCommit`, `VeroApprovalLinks.afterCommit` |
| Bad time zone: 400 `SDV-NTF-006` (audited as `FAILED` first) | `NotificationsController.zoneOutcome` |
| Approval link token is only in the request body; answers are `no-store` and `Referrer-Policy: no-referrer` | `ApprovalLinkController` |
| Link of another entity: 409 `SDV-NTF-008`; someone without `APPROVE_SENSITIVE_ACCESS` sees only "This request isn't yours to decide" | `ApprovalLinkController.look`, `notYours` |
| Link lifetime = `sdv.approvals.pending-days`, kept between 1 and 30 days | `VeroNotificationsConfiguration.approvalType` |
| `sdv.public-url` must be https with a host, no user, query or fragment, at most 300 characters (http only in the `local` profile): else start refused `SDV-SYS-005` | `PublicUrl.of` |
| `sdv.notifications.role-seen-days` must be 7 to 90: else start refused `SDV-SYS-005` | `RoleSeenWindow` |
| Every configured notification secret must exist at `secret/platform/vero/<path>`: else start refused `SDV-SYS-007`; key service away only warns | `VeroSecretsCheck.check` |
| Mark-read of steward notices: 1 to 100 at once (`SDV-INT-003`), the tenant's only (`SDV-INT-002`), stewards only (`SDV-INT-001`); unread list at most 50 | `IntakeNoticeController`, `StewardNoticeService` (reports area) |

## Settings

| Setting | Env var | Default | Effect | Read in |
|---|---|---|---|---|
| `platform.notifications.enabled` | `SDV_NOTIFICATIONS_ENABLED` | `true` | Off: `NotificationPort.NONE`, screens answer `SDV-NTF-007` | `application.yml`, `VeroNotificationsConfiguration` |
| `platform.notifications.webhook.via-outbound` | none | `true` | Teams and Slack posts follow `platform.outbound.*` | `application.yml` (platform-core) |
| `platform.notifications.mail.*`, `.mail-servers.*`, `.teams.<id>`, `.slack.<id>` | `PLATFORM_NOTIFICATIONS_MAIL_HOST`, `PLATFORM_NOTIFICATIONS_TEAMS_<ID>`, ... | none | Channels; secrets by path | `NotificationSettingsService.configured`, `VeroSecretsCheck.named` |
| `platform.notifications.approvals.link-key-secret` | none in `application.yml` | none | Switches approval links on | `VeroSecretsCheck.named`, platform-core |
| `platform.licensing.tenant-id` | `SDV_CUSTOMER_ID` | empty | The install's customer, for events without an entity and the start-up address alignment | `VeroNotificationsConfiguration.notificationPort`, `veroAlignAppAddress` |
| `sdv.public-url` | `SDV_PUBLIC_URL` | empty (local profile: `http://localhost:5183`) | App address of every message link | `VeroNotificationsConfiguration.veroPublicUrl`, `PublicUrl` |
| `sdv.notifications.role-seen-days` | `SDV_NOTIFICATIONS_ROLE_SEEN_DAYS` | `30` | How long a sign-in confirms a list role | `RoleSeenWindow` |
| `sdv.notifications.watch-initial-delay-ms` | none in `application.yml` | `90000` | First technical watch | `TechnicalWatch.run` |
| `sdv.notifications.watch-delay-ms` | none in `application.yml` | `300000` | Pause between technical watches | `TechnicalWatch.run` |
| `sdv.approvals.pending-days` | `SDV_APPROVALS_PENDING_DAYS` | `7` | Approval link lifetime (1 to 30) | `VeroNotificationsConfiguration` |

## Tests

- Backend: `RecipientListServiceTest`, `RoleHolderServiceTest`, `ListRecipientsTest`, `RoleHolderFilterTest`, `RoleHoldersPostgresTest`, `NotificationSettingsTest`, `NotificationContentTest`, `MailSinkTest`, `PublicUrlTest`, `VaultSecretsTest` (also covers `VeroSecretsCheck`), `SignedInApproverTest`, `ApprovalLinkControllerTest`, `ApprovalLinksTest` (also `LinkAudit`), `StewardNoticeServiceTest`; `CodedWordsTest` (task 0126: destination failure words for every code); helper `NotificationKit`.
- Frontend: `frontend/sdv-ui/src/r7/notificationWords.test.ts`; `forYouOwn.test.tsx` (task 0118: a Business user's notices, mark as read per person).
- `TechnicalWatchTest` (task 0108): the work gate and the first window. No test found for `NotificationsController` or `VeroEvent`/`VeroNotice` on their own (covered only through `NotificationContentTest`).

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/RecipientListService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/RoleHolderService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/RoleSeenWindow.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/VeroEvent.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/VeroNotice.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/NotificationPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/NotificationRecipientRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/StewardNoticeRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RoleHolderRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/notifications/JdbcNotificationRecipientRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/notifications/JdbcRoleHolderRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/ApprovalLinkController.java` (also approvals)
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/LinkAudit.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/ListRecipients.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationSettingsService.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/PublicUrl.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/RoleHolderFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/SignedInApprover.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/TechnicalWatch.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VaultSecrets.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroApprovalLinks.java` (also approvals)
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroCatalogue.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroNotifications.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroNotificationsConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/VeroSecretsCheck.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/reports/StewardNoticeService.java` (reports)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/reports/JdbcStewardNoticeRepository.java` (reports)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/IntakeNoticeController.java` (reports)
`frontend/sdv-ui/src/r7/Notices.tsx`
`frontend/sdv-ui/src/r7/NotificationParts.tsx`
`frontend/sdv-ui/src/r7/NotificationsBusiness.tsx`
`frontend/sdv-ui/src/r7/NotificationsIt.tsx`
`frontend/sdv-ui/src/r7/notificationWords.ts`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/ListRecipients.java:65` | fixed | `person()` finds a requester on any list without the role-confirmation window, while `RecipientListService.java:78` says only confirmed entries get messages. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/notifications/RecipientListService.java:114` | fixed | The 500-entry limit counts all roles of the entity together and is refused with `SDV-NTF-003`, whose description in `SdvErrorCode` covers only "on that list already". **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java:275` | fixed | "Entity not set up in identity" reuses `SDV-NTF-007`, which `SdvErrorCode` describes only as "notifications are switched off" (the same in `ApprovalLinkController.java:99`). **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java:79` | fixed | The comment names `ownZone` and `effectiveZone` on `ItView`, which has `channels` and `customerZone` only. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/TechnicalWatch.java:73` | fixed | **Fixed in task 0108 item 4:** `run` returns while `WorkGate.open()` is false. Was: the watch did not ask `WorkGate.open()` as the retention scheduler does, so it reads the database and may send while the erase log stops all work or the schema doesn't match. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/TechnicalWatch.java:122` | partly fixed | **Task 0108 item 4:** the first count after a start covers `watch-delay-ms`, not a fixed 5 minutes. Still so: the "since" times live in memory only, so a restart may count a few attempts twice or miss those between the last round and the stop. |
| `frontend/sdv-ui/src/r7/notificationWords.ts:64` | fixed | "Not confirmed" says "in the last 30 days", but the window is the setting `sdv.notifications.role-seen-days` (7 to 90). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/notificationWords.ts:20` | unused | `frequencyWords` is used only by `notificationWords.test.ts`, not by any screen. Listed in `docs/work/0132-unused.md` (task 0132). |
| `frontend/sdv-ui/src/r7/NotificationParts.tsx:154` | fixed | The add form allows a user ID of 200 and an e-mail of 320 characters, while the server allows 128 and 254. The form's limits come from `RECIPIENT_USER_ID_MAX` (128) and `RECIPIENT_EMAIL_MAX` (254) in notificationWords.ts, matching the server; `validEmail` refuses a longer address (notificationWords.test.ts). |
| `frontend/sdv-ui/src/r7/Notices.tsx:11` | fixed | The comment says "Email, Teams and Slack come later through the shared notification module", but `REQUEST_APPROVED`/`REQUEST_DECLINED` e-mails exist since task 0081. **Fixed in task 0132.** |
