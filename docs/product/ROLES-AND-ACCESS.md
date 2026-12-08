# Vero roles and access: the requirement

Owner decisions of 2026-12-07 (task 0109); approved by the owner on 2026-12-07 11:39 with the changes of task 0110 (no Auditor role; the open points take their defaults). Compared with the code at `b3c618a` (`release/vero-r7` after task 0108; the security code is the same as at `772ddd6`, which `docs/architecture/SECURITY-MAP.md` describes).

**Status: approved (owner, 2026-12-07).** This document is the requirement for who may do what in Vero. The code and the maps follow it. Task 0110 builds it on `release/vero-v2`; [SECURITY-MAP.md](../architecture/SECURITY-MAP.md) says what the code does, and section 7 says which item is built and where.

Audience: AI coding sessions and technically strong team members. Capability and role names are the code's (`backend/sdv-security/src/main/java/com/sdv/platform/security/Capability.java`, `RoleCapabilities.java`, `SdvAccessRules.java`, `SdvRole.java`).

Levels: the owner's **Internal** is the code's `STANDARD`. The others are `CONFIDENTIAL` and `HIGHLY_CONFIDENTIAL`.

## 1. Principles

1. **Two-way.** Nobody both does a thing and approves it. Every approval is by a second person.
2. **Nobody approves their own request**, of any kind. The server refuses with an `SDV-…` code, and the refusal is audited.
3. **Someone can always monitor others.** Every role's actions reach the audit trail, and some other role can read it (Business admin through reports and sealed audit reports, IT admin through sealed audit reports and the audit list, and "Let IT look" for one document).
4. **No enormous access.** No role sees everything. Access to content follows the level: Highly Confidential is for the Restricted steward only. Technical roles never see content, except one document through "Let IT look".
5. **Every grant is time-limited, audited, ends by itself, and can be ended early by the person who granted it.** A grant here means access given beyond a person's role: an approved print or download, "Let IT look", a support session. Roles themselves come from the customer's directory groups and are not grants in this sense.

## 2. Customer structure

- **Customer service:** hundreds of agents. About 95% are Business users and about 5% Document stewards.
- **Business admins** sit in the corporate office and coordinate with legal.
- **The legal department** holds the Restricted stewards: the only people who see Highly Confidential documents (rare).
- **IT admins** work tickets: sending systems, sign-in, storage, technical problems.
- **NexZenAI Platform operations** (the vendor) reaches a customer's Vero only through a support session that the customer's IT admin grants.
- **External auditors and regulators** get no role in Vero (owner, 2026-12-07 11:30): a Business admin or IT admin generates a sealed audit report and hands it over.

## 3. Roles

- **Business user** (`BUSINESS_USER`). Searches records and reads Internal and Confidential documents. Confidential needs no request. Download, print, tags and notes, and permanent redaction are off unless the Business admin switches them on for the entity. Can grant IT a look at one document for their own ticket.
- **Document steward** (`DOCUMENT_STEWARD`). Everything a Business user does. Download, print, tags and notes, and redaction are on by default, and the Business admin can switch them off. Also changes sensitivity levels (a lowering goes to approval) and quarantines documents. Never approves anything.
- **Restricted steward** (`RESTRICTED_STEWARD`). The legal department. Everything a Document steward does, always on, plus Highly Confidential documents. Asks to print or download a Highly Confidential document, reads sealed originals and quarantines by filter. Never approves anything and never holds an admin role.
- **Business admin** (`BUSINESS_ADMIN`). Runs the entity's business rules: approvals (never their own), roles and permissions, search fields, keeping documents, business limits, legal holds, restrictions, reports and sealed audit reports. **New:** also searches and reads Internal and Confidential documents (Confidential read-only) and adds tags and notes, but never downloads, prints, redacts, changes a level or quarantines. Never sees Highly Confidential.
- **IT admin** (`IT_ADMIN`). Sending systems, sign-in, storage and key service, IT notifications, technical problems, health and checks, and sealed audit reports. Sees the technical facts of a document, never its content, unless someone who can see the document grants "Let IT look" for it. Grants NexZenAI a support session. Holds no document role.
- **Platform operations admin** (`PLATFORM_OPERATIONS_ADMIN`, a platform role). NexZenAI's support staff. With an open support session for an entity: the technical view of documents (no content), technical problems, health and checks, and the audit list. Without a session it has nothing in that entity.

## 4. Functions by role

Marks: **✓** always · **✓\*** on by default, the Business admin can switch it off for the entity · **○** off by default, the Business admin can switch it on · **✗** never, blocked even by an override · **–** not part of the role.

| Function | Business user | Doc steward | Restricted steward | Business admin | IT admin | Platform ops | Capability |
|---|---|---|---|---|---|---|---|
| Search records | ✓ | ✓ | ✓ | ✓ new | – | – | `SEARCH_RECORDS` |
| View Internal documents | ✓ | ✓ | ✓ | ✓ new | – | – | `VIEW_PDF` (level `STANDARD`) |
| View Confidential | ✓ new | ✓ | ✓ | ✓ new (read-only) | ✗ (only "Let IT look") | ✗ | `VIEW_CONFIDENTIAL` |
| View Highly Confidential | ✗ | – | ✓ | ✗ | ✗ | ✗ | `VIEW_HIGHLY_CONFIDENTIAL` |
| Download, print | ○ | ✓\* | ✓ | ✗ | ✗ | ✗ | `DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT` |
| Add tags, notes | ○ | ✓\* | ✓ | ✓ new | – | – | `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT` |
| Permanent redaction | ○ | ✓\* | ✓ | ✗ | ✗ | ✗ | `PERMANENT_REDACTION` |
| Change sensitivity level | – | ✓ | ✓ | ✗ | – | – | `CHANGE_SENSITIVITY_LEVEL` |
| Request print/download of Highly Confidential; sealed original | ✗ | – | ✓ | ✗ | ✗ | ✗ | `REQUEST_SENSITIVE_ACCESS`; the sealed original is shown to the Restricted steward only (SENSITIVITY-REDACTION-MAP) |
| Quarantine documents | – | ✓ | ✓ | ✗ | – | – | `QUARANTINE_DOCUMENTS` |
| Quarantine by filter | – | – | ✓ | ✗ | – | – | `QUARANTINE_BY_FILTER` |
| Approve requests, quarantine releases, hold releases | – | ✗ | ✗ | ✓ (never own) | – | – | `APPROVE_SENSITIVE_ACCESS` |
| Roles & permissions, search fields, keeping documents, business limits, legal holds, restrictions | – | – | – | ✓ | – | – | `CONFIGURE_ROLE_PERMISSIONS`, `CONFIGURE_METADATA_SEARCH`, `CONFIGURE_RETENTION`, `CONFIGURE_BUSINESS_LIMITS`, `MANAGE_LEGAL_HOLD`, `VIEW_RESTRICTIONS` |
| Reports (intake, sensitivity, storage, activity) | – | – | – | ✓ | – | – | `VIEW_INTAKE_REPORTS` (all four reports are read-only) |
| Audit reports: generate, list, download, verify | – | – | – | ✓ | ✓ | – | `GENERATE_AUDIT_REPORT` |
| Audit list (Operations › Audit) | – | – | – | – | ✓ | ✓ in a session | `VIEW_TECHNICAL_FAILURES` |
| Sending systems, sign-in, storage and key service, IT notifications | – | – | – | – | ✓ | – | `CONFIGURE_INGESTION_SOURCES`, `CONFIGURE_TENANT_AUTH`, `CONFIGURE_STORAGE_KEY_PROVIDER`; IT notifications by the role name `IT_ADMIN` (`NotificationsController.scope`), no capability |
| Technical view of a document (status, source, size, pages, volume, where it failed; no content) | – | – | – | – | ✓ | ✓ in a session | `VIEW_TECHNICAL_FAILURES` |
| "Let IT look" (grant IT one document) | grants (own ticket) | grants | grants (not Highly Confidential) | grants | receives | – | the document's own access (`VIEW_PDF` and its level) |
| NexZenAI support session | – | – | – | – | grants | receives | `CONFIGURE_TENANT_AUTH` grants and ends |
| Technical problems, health, checks | – | – | – | – | ✓ | ✓ in a session | `VIEW_TECHNICAL_FAILURES`; health details by role name (`management.endpoint.health.roles`, `SystemInfoController`) |

Every **✗** above is a forbidden grant (`SdvAccessRules.FORBIDDEN_GRANTS`): no override can give it, and an override that tries is refused (`SDV-ROL-001`). The configurable cells (✓\*, ○) stay limited to `BUSINESS_USER` and `DOCUMENT_STEWARD` and the five document actions, as today.

## 5. Roles one person never holds together

Applied at every sign-in (`SdvAccessRules.SEPARATION`). When a rule is broken, every role it names is withheld, the conflict is recorded and the Business admins are told (as today, `RoleSeparationPolicy.resolve`).

| One side | Never with | |
|---|---|---|
| Restricted steward | Business admin, IT admin, Platform ops | today (`RESTRICTED_STEWARD_NOT_ADMIN`) |
| Business admin | Document steward | today (`BUSINESS_ADMIN_NOT_STEWARD`) |
| IT admin | Business user, Document steward, Restricted steward | today (`IT_ADMIN_NOT_DOCUMENT_ROLE`) |
| Business admin | Business user | **new** (`BUSINESS_ADMIN_NOT_BUSINESS_USER`) |

## 6. Grants

### Nobody approves their own request

Any kind: print or download access, level lowering (document or record), quarantine release, hold release, held redaction. The server refuses with an `SDV-…` code, and the refusal is audited. Today: `SDV-APR-006` for every access-request kind (`PRINT`, `DOWNLOAD`, `LOWER_LEVEL`, `LOWER_RECORD_LEVEL`, `REDACT_HELD`, `RELEASE_HOLD`; also a database check, changeset 027) and `SDV-QUA-010` for a quarantine release. The Business admin who placed a hold never approves its release (`SDV-HLD-012`). These stay.

### "Let IT look"

- **What:** one document, read-only, for **15, 30 (default) or 60 minutes**, chosen by the granter. IT sees the document's content in the viewer; it can't download, print, tag, note, redact or change anything.
- **Who grants:** only someone who can already see that document: the person who raised the ticket (a Business user, for their own ticket), a Document or Restricted steward, or a Business admin. The grant names the IT admin who receives it, and carries a **ticket reference or reason** (required); only that IT admin can open it.
- **Never Highly Confidential.** A Restricted steward can grant it only for an Internal or Confidential document.
- **IT can't grant it to itself.** An IT admin holds no document role, so it can't see the document to grant it; the server checks this as well.
- **Ends by itself** after the time. **The granter can end it early.**
- **Audited:** granted, opened, ended (by time or by the granter). Shown in the audit reports.

### NexZenAI support session

- **Granted by** the customer's IT admin, for one entity, **to NexZenAI Platform operations**.
- **Time-limited** (at most **4 hours** per grant; a new grant for longer work) and **with a reason**.
- **Technical only:** the technical view of documents, problems, health and checks, and the audit list. Never document content.
- **Ended at any time** by any IT admin of the entity (IT works as a team). It ends by itself.
- **Platform operations may end its own session early** (Q-14 B, task 0118): the open session of the entity it works in, never another entity's or one that isn't open. It never starts or extends one. The end is audited (`SUPPORT_SESSION_ENDED`, with who ended it and their role), and Platform operations sees the session's reason.
- **Audited on both sides:** the grant, every use by Platform operations and the end are in the entity's audit trail. NexZenAI keeps its own record of the session outside Vero.
- **Without an open session, `PLATFORM_OPERATIONS_ADMIN` gives nothing in that entity**, including health details and system details.

**What platform-core 1.3.0 offers.** A platform-level grant (`idn_platform_grant`, platform-core `PlatformGrantStore`, identity schema V4; loaded by setup from a `*` row of the role mapping, `docs/install/SETUP.md` "Platform-level grants") maps a directory group to `PLATFORM_OPERATIONS_ADMIN` in **every** active entity of the customer. It has no end time, no reason, no granter and no way to end it early; its changes go to `idn_grant_history` (scope `PLATFORM`). Nothing in platform-core 1.3.0 is a time-limited session. So:

- **What fits:** keep the platform grant as the list of people who **may receive** a session. Who belongs to NexZenAI's support group stays in the customer's directory and setup, with its history.
- **What is new in Vero (task 0110):** the session itself, per entity, with granter, reason, start, end and early end. Requests from `PLATFORM_OPERATIONS_ADMIN` are allowed only while one is open. This needs a new table, a schema change approved with this requirement (task 0110).

### Confidential for Business users

Business users see Confidential documents directly, without a request. Highly Confidential stays locked and redacted for everyone except the Restricted steward.

### Grants that exist today

An approved print or download of a Highly Confidential document is a grant for one use within the grant window (`sdv.approvals.grant-hours`, per entity `sdv.approvals.tenant-grant-hours`). It ends by itself and is audited. **New:** the Business admin who approved it can end it early. Today it ends only by use or by time; `SensitiveAccessGrantStore.giveBack` only makes it usable again when a print or download failed before anything left Vero.

## 7. What changes from today

Against `docs/architecture/SECURITY-MAP.md`, `APPROVALS-MAP.md`, `AUDIT-MAP.md`, `OPERATIONS-MAP.md` and `NOTIFICATIONS-MAP.md` at `b3c618a`. Task 0110 builds them on `release/vero-v2`, in two pull requests: **0110a** (items 1, 2, 3, 6, 12; merged, PR #97) and **0110b** (items 7 to 11; server side, see `docs/work/0110-report.md`). The screens come in tasks 0112, 0113 and 0116.

1. **Business user:** `VIEW_CONFIDENTIAL` – → ✓ (built in, not configurable).
2. **Business admin:** gains `SEARCH_RECORDS`, `VIEW_PDF`, `VIEW_CONFIDENTIAL` (read-only), `ADD_DOCUMENT_TAG` and `ADD_DOCUMENT_COMMENT` (built in, not configurable). `VIEW_CONFIDENTIAL` comes off the Business admin's forbidden grants. Download, print, redaction, level change and quarantine (also by filter) become forbidden grants for the Business admin.
3. **IT admin and Platform ops:** download, print and redaction become forbidden grants. `VIEW_CONFIDENTIAL`, `VIEW_HIGHLY_CONFIDENTIAL` and `REQUEST_SENSITIVE_ACCESS` stay forbidden; "Let IT look" is a per-document grant, not the capability.
4. (Removed: no Auditor role.)
5. **Audit reports:** no change; `GENERATE_AUDIT_REPORT` keeps generate, list, download and verify for the Business admin and the IT admin.
6. **Separation:** one new rule, Business admin + Business user (`BUSINESS_ADMIN_NOT_BUSINESS_USER`).
7. **"Let IT look":** new (grant, view, end, audit events; screens in 0113 and 0116). Today the IT admin can't open any document.
8. **Technical view of one document:** new. Today IT and Platform ops see documents only in the problem lists (Operations summary, `ProblemRecordResolver`).
9. **Platform operations:** today the role holds `VIEW_TECHNICAL_FAILURES` and health details **permanently in every active entity** (platform grant), including the full audit list. New: only inside a support session granted by the entity's IT admin, and technical only.
10. **Support session:** new (table, grant, end, audit; screens in 0116).
11. **Ending a print/download grant early** by the approving Business admin: new.
12. **Self-approval:** no change in the rule. Already refused for every kind (`SDV-APR-006`, `SDV-QUA-010`, `SDV-HLD-012`); 0110a adds a test per kind.
13. **Configurable document actions:** no change (Business user ○, Document steward ✓\*, Restricted steward fixed).

## 8. Decided (owner, 2026-12-07)

1. **Auditor:** no Auditor role. Oversight stays with the Business admin (reports, sealed audit reports), the IT admin (sealed audit reports, the audit list) and "Let IT look".
2. **The audit list** (Operations › Audit, `VIEW_TECHNICAL_FAILURES`): the IT admin keeps it; Platform ops sees it only inside a support session.
3. **"Let IT look": which IT admin.** The granter names one IT admin; the others can't open it.
4. **"Let IT look": the ticket.** Vero knows no ticket system. The grant carries a ticket reference or reason typed by the granter (required), kept with the grant and in the audit.
5. **"Let IT look" length:** about 30 minutes; the granter chooses 15, 30 or 60.
6. **Support session: who may end it early.** Any IT admin of the entity.
7. **Support session length:** at most 4 hours per grant, with a reason; a new grant for longer work.
8. **The level name:** the owner's "Internal" is `STANDARD` in the code. No rename.
