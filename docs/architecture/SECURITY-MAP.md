# Roles, sign-in and security map

Checked against `772ddd6`; roles, forbidden grants and separation updated for task 0110a (`release/vero-v2`).

Read this map before changing this area; update it in the same change.

**The requirement this map follows: [`docs/product/ROLES-AND-ACCESS.md`](../product/ROLES-AND-ACCESS.md)** (approved by the owner on 2026-12-07). Task 0110a built its items 1, 2, 3, 6 and 12 (this matrix, the forbidden grants, the separation rules); items 7 to 11 ("Let IT look", support session, technical view, ending a grant early) are task 0110b. This map describes the code.

## What it is for

Vero decides who may do what. A person signs in through the customer's login system (OIDC). Vero reads the person's groups and turns them into Vero roles for one entity, using the grants that setup loaded. Each role gives a fixed set of actions (capabilities). A Business Admin can switch a few document actions on or off for Business Users and Document Stewards. Some roles may never be held together; Vero withholds them, records the conflict, and tells the Business Admins. Sending systems sign in with their own client token and are bound to one entity and one sending system.

## Who uses it

- Everyone who signs in (the sign-in flow, the account menu, the entity switch).
- **IT Admin**: IT › Sign-in (read only, plus "Test sign-in"), role conflicts (API only), the first-start screen.
- **Business Admin**: Business administration › Roles & permissions; grant history (API only).
- **Sending systems**: client-credentials tokens on `/api/v1/ingestion/**`.
- Developers on their own computer: the local test sign-in (headers), local profile only.

Screens (frontend):

- `frontend/sdv-ui/src/auth.ts`: the browser sign-in (authorization code with PKCE, public client), tokens in memory only, refresh, sign-out in all tabs.
- `frontend/sdv-ui/src/r7/SignInGate.tsx`: nothing of the app starts before sign-in; "signed out" page; "your sign-in has ended" dialog.
- `frontend/sdv-ui/src/r7/signInWords.ts`: the sign-in problems (`SDV-AUT-014` to `SDV-AUT-017`) in words.
- `frontend/sdv-ui/src/r7/SignIn.tsx` and `signInTestWords.ts`: IT › Sign-in tab (connection in use, Test sign-in).
- `frontend/sdv-ui/src/r7/EntityChoice.tsx` and `firstStartWords.ts`: entity chooser and first-start form (also in ENTITIES-LICENSING-MAP).
- `frontend/sdv-ui/src/r7/topbar/AccountMenu.tsx`: name, role, entity switch, theme, Sign out. Product-neutral component; `Shell.tsx` feeds it.
- Roles & permissions is drawn in `Governance.tsx` (another map) and calls `/api/v1/admin/role-capabilities`.

## Roles and their capabilities (exactly as in the code)

Source: `backend/sdv-security/src/main/java/com/sdv/platform/security/RoleCapabilities.java` (built-in set), `CapabilityPolicyService.java` (per-entity overrides), `SdvAccessRules.java` (forbidden grants, separation rules). Role list: `SdvRole.java`, kept equal to `backend/sdv-security/src/main/resources/setup/product-roles.json` (entity roles `BUSINESS_USER`, `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN`, `IT_ADMIN`; platform role `PLATFORM_OPERATIONS_ADMIN`).

Legend: **Y** built in. **Y\*** built in, a Business Admin can switch it off for this entity. **o** not built in, a Business Admin can switch it on for this entity. **–** never. **forbidden** never, even by override (`SdvAccessRules.FORBIDDEN_GRANTS`).

| Capability | BUSINESS_USER | DOCUMENT_STEWARD | RESTRICTED_STEWARD | BUSINESS_ADMIN | IT_ADMIN | PLATFORM_OPERATIONS_ADMIN |
|---|---|---|---|---|---|---|
| `SEARCH_RECORDS` | Y | Y | Y | Y | – | – |
| `VIEW_PDF` | Y | Y | Y | Y | – | – |
| `PERMANENT_REDACTION` | o | Y\* | Y | forbidden | forbidden | forbidden |
| `DOWNLOAD_CURRENT_PDF` | o | Y\* | Y | forbidden | forbidden | forbidden |
| `PRINT_DOCUMENT` | o | Y\* | Y | forbidden | forbidden | forbidden |
| `ADD_DOCUMENT_TAG` | o | Y\* | Y | Y | – | – |
| `ADD_DOCUMENT_COMMENT` | o | Y\* | Y | Y | – | – |
| `VIEW_CONFIDENTIAL` | Y | Y | Y | Y | forbidden | forbidden |
| `VIEW_HIGHLY_CONFIDENTIAL` | forbidden | – | Y | forbidden | forbidden | forbidden |
| `CHANGE_SENSITIVITY_LEVEL` | – | Y | Y | forbidden | – | – |
| `REQUEST_SENSITIVE_ACCESS` | forbidden | – | Y | forbidden | forbidden | forbidden |
| `QUARANTINE_DOCUMENTS` | – | Y | Y | forbidden | – | – |
| `QUARANTINE_BY_FILTER` | – | – | Y | forbidden | – | – |
| `APPROVE_SENSITIVE_ACCESS` | – | forbidden | forbidden | Y | – | – |
| `CONFIGURE_METADATA_SEARCH` | – | – | – | Y | – | – |
| `CONFIGURE_RETENTION` | – | – | – | Y | – | – |
| `CONFIGURE_BUSINESS_LIMITS` | – | – | – | Y | – | – |
| `CONFIGURE_ROLE_PERMISSIONS` | – | – | – | Y | – | – |
| `MANAGE_LEGAL_HOLD` | – | – | – | Y | – | – |
| `VIEW_INTAKE_REPORTS` | – | – | – | Y | – | – |
| `VIEW_RESTRICTIONS` | – | – | – | Y | – | – |
| `GENERATE_AUDIT_REPORT` | – | – | – | Y | Y | – |
| `CONFIGURE_INGESTION_SOURCES` | – | – | – | – | Y | – |
| `CONFIGURE_TENANT_AUTH` | – | – | – | – | Y | – |
| `CONFIGURE_STORAGE_KEY_PROVIDER` | – | – | – | – | Y | – |
| `VIEW_TECHNICAL_FAILURES` | – | – | – | – | Y | Y |

- Task 0110: Business User reads Confidential (built in, not configurable). Business Admin reads Standard and Confidential documents read-only, with tags and notes (built in, not configurable); it never downloads, prints, redacts, changes a level or quarantines (forbidden grants), and never sees Highly Confidential. Task 0114: deciding a whole-incident release, it sees the incident's documents by primary identifier, level, date and pages (`GET /api/v1/admin/quarantine-releases/incidents/{id}/documents`) only while a release waits, and only those of a level it may open (Standard, Confidential); Highly Confidential ones are counted, never listed. Each waiting request shows the requester's last-30-day counts, never which documents or why.
- Task 0118 (0117c): a person's own request list (`GET /api/v1/business/access-requests`) is open to `CHANGE_SENSITIVITY_LEVEL` or `PERMANENT_REDACTION` (a Business user asks only by redacting a held document, once a Business admin switches redaction on). It returns only rows the caller asked for in this entity; it gives no right over anyone else's request and no deciding endpoint (`APPROVE_SENSITIVE_ACCESS` stays the Business admin's). Else `SDV-APR-015`.
- Only `BUSINESS_USER` and `DOCUMENT_STEWARD` are configurable, and only the five document actions (`DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT`, `PERMANENT_REDACTION`). `RESTRICTED_STEWARD` is fixed.
- A refusal message names the action in plain words (`CapabilityDenied.inPlainWords`).
- Task 0110b: the `PLATFORM_OPERATIONS_ADMIN` column counts in an entity only while that entity's IT Admin has a support session open (`CapabilityPolicyService.effectiveCapabilities` with `SupportSessionGate`); outside one the role has nothing there. Health details go to `IT_ADMIN` only; system info's technical details go by `VIEW_TECHNICAL_FAILURES` (so Platform Operations sees them in a session).

**Roles never held together** (`SdvAccessRules.SEPARATION`, applied at every sign-in):

| Rule id | One side | Never with |
|---|---|---|
| `RESTRICTED_STEWARD_NOT_ADMIN` | `RESTRICTED_STEWARD` | `BUSINESS_ADMIN`, `IT_ADMIN`, `PLATFORM_OPERATIONS_ADMIN` |
| `BUSINESS_ADMIN_NOT_STEWARD` | `BUSINESS_ADMIN` | `DOCUMENT_STEWARD` |
| `IT_ADMIN_NOT_DOCUMENT_ROLE` | `IT_ADMIN` | `BUSINESS_USER`, `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD` |
| `BUSINESS_ADMIN_NOT_BUSINESS_USER` (task 0110) | `BUSINESS_ADMIN` | `BUSINESS_USER` |

When a rule is broken, every held role named by that rule (both sides) is withheld; other roles stay (`RoleSeparationPolicy.resolve`). The conflict is recorded (`ROLE_CONFLICT_DETECTED`), shown to the Business Admins as "Roles withheld at sign-in" (notification `ROLES_WITHHELD`), and when no role is left the sign-in is refused `SDV-ROL-004`.

**Forbidden grants** (`SdvAccessRules.FORBIDDEN_GRANTS`, task 0110; reasons in `CapabilityPolicyService.FORBIDDEN_REASONS`): `ONLY_RESTRICTED_STEWARDS_SEE_HIGHLY_CONFIDENTIAL` (Business User, Business Admin, IT Admin, Platform Ops × `VIEW_HIGHLY_CONFIDENTIAL`, `REQUEST_SENSITIVE_ACCESS`); `TECHNICAL_ROLES_NEVER_SEE_CONTENT` (IT Admin, Platform Ops × `VIEW_CONFIDENTIAL`, `DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `PERMANENT_REDACTION`); `BUSINESS_ADMIN_READS_ONLY` (Business Admin × `DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `PERMANENT_REDACTION`, `CHANGE_SENSITIVITY_LEVEL`, `QUARANTINE_DOCUMENTS`, `QUARANTINE_BY_FILTER`); `STEWARDS_NEVER_APPROVE_SENSITIVE_ACCESS` (both Stewards × `APPROVE_SENSITIVE_ACCESS`). An override that tries one is refused `SDV-ROL-001` before the fixed-role check (`SDV-ROL-002`).

## How a request is signed in

1. `SecurityConfiguration` builds one stateless filter chain from `sdv.auth.mode`: `enterprise-jwt` (OIDC bearer token), `local-header` (local profile only) or `disabled` (nothing can sign in; protected addresses answer 401 `SDV-SYS-006`). Any other value stops the start (`SDV-SYS-005`).
2. Open without sign-in: `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`, `/api/v1/session/sign-in`, `/error`. Everything else must be signed in.
3. **OIDC**: Spring checks the token (`OidcJwtConfiguration.enterpriseJwtDecoder`): signature from the key set, issuer, audience, type (`JWT`, `at+jwt`, `application/at+jwt` or none), end and issue time present, not issued in the future (60 s skew), no ID-token marks (`nonce`, `at_hash`, `c_hash`), lifetime at most `max-token-lifetime-seconds`. Then `OidcJwtAuthenticationConverter.convert` decides who it is:
   - **Sending system**: the client ID (from `azp`, `client_id`, `cid`; all present must agree) has an ACTIVE client binding (`idn_machine_binding`). The token must not carry groups and must be the client's own (no person claims, `idtyp` = `app` if present, optional installer claim). The binding gives the entity and the source; optional claims `sdv_entity_id`, `sdv_source_id`, `sdv_source_key` must match. Result: `IngestionSourcePrincipal`, authority `SDV_INGESTION_SOURCE`.
   - **Person**: groups claim → entity roles from `idn_group_grant` of the ACTIVE login connection (platform-core `EntityMembershipResolver`), plus platform roles from `idn_platform_grant` in every ACTIVE entity (`PlatformLevelGrants`). The entity is the one in header `X-SDV-Entity-Id` (checked, never trusted), or the only one. Separation rules run (`RoleSeparationGuard`). Result: `SdvPrincipal` with authorities `ROLE_<role>`.
   - **Entity choice**: more than one entity and none named, or none ACTIVE but the person may activate one (Business Admin slot, or IT Admin slot while no entity is ACTIVE) → `EntityChoicePrincipal`, authority `SDV_ENTITY_CHOICE`. `EntityChoiceFilter` lets it reach only `GET /api/v1/session/entities`, `POST /api/v1/admin/entities/{slot}/activate`, `GET /api/v1/first-start`, `POST /api/v1/first-start/activate`; anything else is 409 `SDV-AUT-010`.
4. **Local header** (`LocalHeaderAuthenticationFilter`, module `sdv-local`, profile `local` only): headers `X-SDV-Tenant-Id`, `X-SDV-Subject`, and exactly one of `X-SDV-Roles` or `X-SDV-Source-Id`. Only from a loopback address, Host `localhost`/`127.0.0.1`/`::1`, and never with forwarding headers. Same separation rules (source `LOCAL_SIGN_IN`). Fixed display names and emails for the local test subjects. `LocalTunnelCheck` refuses to start while a known tunnel program runs (list in the code), `SDV_TRUSTED_PROXIES` is set, or `server.address` is not this computer.
5. After sign-in, `ActiveTenantFilter` checks the entity row in `tenants` is `ACTIVE` (via `ActiveTenantCache`, which keeps an entity's status for `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`, default 30, allowed 0 to 60, 0 turns the cache off), so a suspension takes effect within that time, not instantly) for people and sending systems, else 403 `SDV-AUT-009`.
6. The usual pattern for protected business and admin controllers (exceptions with their own checks: [API-MAP.md](API-MAP.md), "How access is decided", step 5): they call `SecurityContextFacade.requirePrincipal()` (people) or `requireIngestionSourcePrincipal()` (sending systems), then `AuthorizationService.require(principal, capability)`. A refusal writes audit `AUTHORIZATION_DENIED` (even if the audit fails, the refusal stands) and answers 403 `SDV-ROL-006`. Where any one of several capabilities will do, `AuthorizationService.requireAny(principal, first, others…)` (task 0131): one refusal event whose details name them all (`anyOf`), and the export and the Audit screen read them joined by "or".
7. Every refused sign-in gets a coded answer: the filter puts a `SignInAnswer` on the request and Vero's `/error` page writes the body (`SignInAnswers`). The message is a fixed sentence; the log names claim names or hosts, never a claim value or the token.

**Session and CSRF.** Vero keeps no server session (`SessionCreationPolicy.STATELESS`); the "session" is `GET /api/v1/session`, which answers who the request's token is. CSRF protection is switched off (`SecurityConfiguration` line 56): the browser sends the token in the `Authorization` header, never in a cookie. CORS: no other origin is allowed (a preflight gets an empty configuration). HTTP Basic, form login and logout are disabled. In the browser (`auth.ts`) tokens live in memory only; `sessionStorage` holds only the one-time round trip (state, PKCE verifier, route) for at most 10 minutes. A reload signs in again through the login system. Sign-out revokes the refresh token when the login system offers revocation, tells other tabs (`BroadcastChannel` `sdv-sign-out`) and goes to the login system's end-session address. An ID token is never used or kept.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Tells the browser how to sign in (login system's addresses, public client ID, scope); no secret | WEB/security/BrowserSignInController.signIn; BrowserSignIn.endpoints (discovery, cached 5 min, last good 1 h, failure 10 s); `auth.ts` loadSignInSettings | GET `/api/v1/session/sign-in` (open) | `idn_login_connection` (via PER/identity/PlatformIdentityReads.browserConnection) | – |
| Browser sign-in, refresh, sign-out | `frontend/sdv-ui/src/auth.ts` startSignIn, completeSignIn, refresh, bearerHeaders, endOidcSession; `SignInGate.tsx` | login system's authorization, token, revocation, end-session addresses | – | – |
| Checks a person's or sending system's token and builds the principal | SEC/auth/oidc/OidcJwtAuthenticationConverter.convert; OidcJwtConfiguration; AccessTokenShapeValidator; MaximumTokenLifetimeValidator; SignInKeysAwareJwtDecoder | every protected address | `idn_login_connection`, `idn_entity`, `idn_group_grant`, `idn_platform_grant`, `idn_machine_binding` (platform-core, read through WEB/security/PlatformIdentityConfiguration.CachedIdentityLookup, 30 s cache), `ingestion_sources` (source key → ID) | – |
| Local test sign-in by headers (developer computer only) | backend/sdv-local LocalHeaderAuthenticationFilter; LocalTunnelCheck | every protected address | – | – |
| Withholds roles that can never be held together; records and ends conflicts; tells Business Admins | SEC/auth/RoleSeparationGuard.apply; SEC/separation/RoleSeparationPolicy; RecordingRoleConflictReporter; APP/roles/RoleConflictService.record/ended | at sign-in | `role_conflict_problems` (PER/business/JdbcRoleGovernanceRepository) | `ROLE_CONFLICT_DETECTED` (DENIED, first time only), `ROLE_CONFLICT_ENDED`; notification `ROLES_WITHHELD` |
| Lists role conflicts for the IT Admin | WEB/admin/RoleGovernanceAdminController.roleConflicts (`CONFIGURE_TENANT_AUTH`) | GET `/api/v1/admin/role-conflicts` | `role_conflict_problems` (max 200, newest first) | – |
| Lists grant changes of the entity (which group got or lost which role) for the Business Admin | RoleGovernanceAdminController.grantHistory (`CONFIGURE_ROLE_PERMISSIONS`) | GET `/api/v1/admin/grant-history` | `idn_grant_history` (platform-core `GrantHistory`, last 366 days, max 200) | – |
| Checks the entity is active on every signed-in request | SEC/auth/ActiveTenantFilter; APP/access/ActiveTenantCache (other map) | every protected address | `tenants` | – |
| Limits a person without a chosen entity to the entity list, activation and first start | SEC/auth/EntityChoiceFilter | all | – | – |
| Checks one capability, refuses with audit | SEC/auth/AuthorizationService.require; CapabilityPolicyService.has | used by every controller | `tenant_role_capability_overrides` | `AUTHORIZATION_DENIED` (DENIED) |
| Sensitivity clearance of a person (Confidential, Highly Confidential, quarantine) | AuthorizationService.clearance | used by document areas | `tenant_role_capability_overrides` | – |
| Who am I: entity, roles, effective capabilities, name, email | WEB/security/SessionCapabilitiesController.currentSession | GET `/api/v1/session` | `tenants`, `tenant_role_capability_overrides` | – |
| Lists the person's entities and activatable slots; records an entity switch | WEB/security/SessionEntitiesController.entities / switched; `EntityChoice.tsx`; `AccountMenu.tsx` | GET `/api/v1/session/entities`, POST `/api/v1/session/entity-switch` | `tenants`, `idn_entity`, `idn_group_grant` | `ENTITY_SWITCHED` |
| Shows and changes the document actions of Business User and Document Steward | WEB/admin/RoleCapabilityAdminController get/update (`CONFIGURE_ROLE_PERMISSIONS`); SEC/auth/CapabilityPolicyService.validate/replace; `Governance.tsx` | GET, PUT `/api/v1/admin/role-capabilities` | `tenant_role_capability_overrides` (PER/business/JdbcDocumentActionRepository) | `ROLE_CAPABILITIES_UPDATED`; refused: `ROLE_CAPABILITIES_UPDATE_REFUSED` (DENIED, with code). The whole request is validated before anything is stored, but the save is not one transaction: `RoleCapabilityAdminController.update` → `CapabilityPolicyService.replace` per role → `JdbcDocumentActionRepository.replaceOverrides` (delete, then one insert per capability), then the audit append. A failure part-way can leave a role partly saved and no audit event (**known defect, fix queued**). Changeable capability keys left out of a role's map are stored as `false`. |
| Shows the login connection in use (read only) | WEB/admin/LoginConnectionAdminController.overview (`CONFIGURE_TENANT_AUTH`); `SignIn.tsx` | GET `/api/v1/admin/login-connection` | `idn_login_connection`, `idn_entity` | – |
| Test sign-in of the connection in use (changes nothing; the admin's own token is checked and forgotten) | LoginConnectionAdminController.test; WEB/security/ActiveConnectionCheck.test (platform-core `OidcTestSignIn`); `SignIn.tsx`, `signInTestWords.ts` | POST `/api/v1/admin/login-connection/test` | `idn_login_connection` | – (one INFO log line) |
| Readiness counts the login system's signing keys (enterprise-jwt only) | WEB/security/SignInKeysCheck (every 10 s); SignInKeysHealthIndicator (`signInKeys`) | `/actuator/health/readiness` | – | – (WARN once, INFO on recovery) |
| Task 0133 (VSEC-14). Seals and chains every new audit row with the entity's key from the key service (HMAC-SHA256), anchors each chain's end outside the database, and checks the chain on a schedule: a change made with the database account alone (triggers off) shows on IT › Status and in the audit. Someone with both the database and the server (the key service login and the anchor folder) is outside what it can show | APP/audit/AuditIntegrityService; PER/audit/JdbcAuditChain; WEB/audit/ChainSealKeys, FileAuditAnchors, AuditIntegrityController (see AUDIT-MAP) | GET, POST `/api/v1/operations/audit-integrity…` | `audit_seals`, `audit_seal_keys`, `audit_chain_heads` | `AUDIT_CHAIN_STARTED`, `AUDIT_INTEGRITY_CHECKED`, `AUDIT_INTEGRITY_FAILED`, `AUDIT_INTEGRITY_ACKNOWLEDGED` |
| Adds the signed-in actor's display name (and caller reference) to every new audit event | WEB/security/SessionNamedAuditEventPort; SessionNamedPageViewAuditPort | – | `audit_events`, `ingestion_sources` (name of a sending system) | (decorates all events) |
| Records which list roles a person held at their last sign-in | APP/port/RoleHolderRepository (port only here; filter and service in the notifications map) | – | `role_holders` | (notifications map) |
| Wires platform-core identity: grants cache, client bindings, entity store, login connections, slot activation, licensed slots, development licence | WEB/security/PlatformIdentityConfiguration; VeroLicenceBuild | – | `idn_*` tables (platform-core) | – |
| First-start activation and Business Admin entity activation | see ENTITIES-LICENSING-MAP | `/api/v1/first-start`, `/api/v1/admin/entities/{slotId}/activate` | – | `ENTITY_ACTIVATED`, `FIRST_START_REFUSED` |
| Task 0110b. "Let IT look": someone who can open a document lets one named IT Admin read it, read-only, for 15, 30 or 60 minutes with a ticket or reason; lists their looks; ends one early; lists the entity's IT Admins to choose from | WEB/grants/ItLookController (granter: `VIEW_PDF`); APP/itlook/ItLookService.grant/end/grantedBy; APP/port/RoleHolderRepository (the IT Admins: list role `IT_ADMIN` seen in the last 30 days); screen (task 0113): `ItLookDialog` and `ItLooksHere` in UI/ItLook.tsx, offered by UI/Viewer.tsx (`itLookRules.ts` `lookOffer`: not to an IT admin, not in a quarantine review, greyed for Highly Confidential) | POST `/api/v1/business/documents/{documentId}/it-look` (body `itAdminId`, `minutes`, `reason`; 201), GET `/api/v1/business/it-look`, POST `/api/v1/business/it-look/{grantId}/end`, GET `/api/v1/business/it-look/it-admins` | `it_look_grants` (PER/grants/JdbcItLookRepository), `documents`, `role_holders` | `IT_LOOK_GRANTED`, `IT_LOOK_ENDED`; refused: `IT_LOOK_REFUSED` (DENIED, with code); the document's own refusals as before |
| Task 0110b. The IT Admin's side of "Let IT look": their looks, and the read-only viewer (pages only: no download, print, tags, comments, redaction or level) with the clearance of exactly the document's level | ItLookController (role `IT_ADMIN`, else SDV-ITL-004); ItLookService.grantedTo/open; WEB/business/SecurePdfViewerController.parseViewingId/viewerHeaders; screen: the list in UI/ItAccess.tsx (IT › Status, task 0116) and `ItLookViewer` in UI/ItLook.tsx (task 0113) | GET `/api/v1/it/it-look`, GET `/api/v1/it/it-look/{grantId}/viewer`, GET `/api/v1/it/it-look/{grantId}/viewer/pages/{pageNumber}` | `it_look_grants`, `documents` | `IT_LOOK_OPENED` (once per opening; the viewer's page events as for anyone), `IT_LOOK_REFUSED` when the level rose to Highly Confidential |
| Task 0110b. Support session: the entity's IT Admin lets Platform Operations in for at most 4 hours with a reason; any IT Admin ends it now; Platform Operations sees whether one is open and (task 0118, Q-14 B) why, and may end the open session of the entity it works in early, never start or extend one (screens, task 0116: UI/ItAccess.tsx in IT › Status; the Operations session bar with End session, and the no-session page, in UI/OpsSession.tsx) | WEB/grants/SupportSessionController (IT side: `CONFIGURE_TENANT_AUTH`; status: role `PLATFORM_OPERATIONS_ADMIN` or `CONFIGURE_TENANT_AUTH`; Platform Operations' end `endOwn`: role `PLATFORM_OPERATIONS_ADMIN` (else `SDV-SUP-003`) and `require(VIEW_TECHNICAL_FAILURES)`, which passes only through the open session's gate); APP/support/SupportSessionService (`end` with the role that ended it, `BY_IT_ADMIN` or `BY_PLATFORM_OPERATIONS`; `status` with `reason`) | GET, POST `/api/v1/admin/support-sessions`, POST `/api/v1/admin/support-sessions/{sessionId}/end`, GET `/api/v1/support-session`, POST `/api/v1/support-session/{sessionId}/end` (task 0118) | `support_sessions` (PER/grants/JdbcSupportSessionRepository) | `SUPPORT_SESSION_GRANTED`, `SUPPORT_SESSION_ENDED` (details: `endReason` `ENDED_BY_IT` or, task 0118, `ENDED_BY_SUPPORT`; `endedBy`, `endedByRole`), `SUPPORT_SESSION_USED` for the end itself; refused outside a session: `AUTHORIZATION_DENIED` |
| Task 0110b. Platform Operations has its capabilities in an entity only while a support session is open there; each use is recorded in that entity's trail | SEC/auth/CapabilityPolicyService.effectiveCapabilities (gate APP/port/SupportSessionGate, implemented by SupportSessionService.open; fails closed), recordSupportSessionUse/onlyThroughSupportSession; AuthorizationService.require | every address Platform Operations uses | `support_sessions` | `SUPPORT_SESSION_USED` (at most once a minute per session, person and capability) |
| Task 0110b. Ends looks and sessions past their end time | WEB/grants/GrantExpiryScheduler.endDue (behind the work gate); ItLookService.expireDue; SupportSessionService.expireDue | – | `it_look_grants`, `support_sessions` | `IT_LOOK_ENDED`, `SUPPORT_SESSION_ENDED` (SYSTEM, `endReason` EXPIRED) |
| Task 0118 (0115b, Q-13). The Quarantine tiles' counts and the caller's single releases today: read only, no new right, not audited (like the incident list) | WEB/quarantine/QuarantineController.summary, incident (`QUARANTINE_DOCUMENTS`, else `SDV-QUA-002`); APP/quarantine/QuarantineService.summary (visibility as `incidentPage`/`mayKnow`, levels from `Clearance.canReviewQuarantined`), `singleReleasesToday` (the limit's own `countSingleReleases`); PER/quarantine/JdbcQuarantineRepository.summary | GET `/api/v1/quarantine/summary`; `singleReleasesToday` on GET `/api/v1/quarantine/incidents/{incidentId}` | `quarantine_incidents` (kept counts), `quarantine_release_requests`; `quarantined_documents` (today's count) | – |

## Rules and limits

| Rule | Code / answer | Enforced in |
|---|---|---|
| No sign-in on a protected address | 401 `SDV-AUT-001` | SEC/config/SignInAnswers.classify; SEC/auth/SecurityContextFacade |
| Person on a sending-system address, or the other way round | 403 `SDV-AUT-002` | SecurityContextFacade |
| Token refused by Spring (expired, signature, issuer, audience, lifetime, malformed, ID token, type) | 401 `SDV-AUT-003`; `WWW-Authenticate` description is the code only | SignInAnswers.classify / reason |
| Login system's keys cannot be fetched | 503 `SDV-AUT-004`; readiness not ready | SignInKeysAwareJwtDecoder; SignInAnswers.bearerFailureHandler; WEB/security/SignInKeysCheck |
| Claims not usable (no `sub`, `sub` > 300 chars, no `iss`, claim not a string or too long, client-ID claims disagree, groups not a list, bound client with groups, bound client's token not its own) | 401 `SDV-AUT-005` | OidcJwtAuthenticationConverter |
| No ACTIVE login connection for provider, issuer and audience (and browser client must differ from API audience) | 401 `SDV-AUT-006` | OidcJwtAuthenticationConverter.person; PER/identity/PlatformIdentityReads.CONNECTION |
| No group grant gives a role in an ACTIVE entity | 401 `SDV-AUT-007` (log names the subject only) | OidcJwtAuthenticationConverter; RoleSeparationGuard |
| Local sign-in headers invalid (not loopback, wrong Host, forwarded, missing, both roles and source, unknown role, not a UUID) | 401 `SDV-AUT-008` | sdv-local LocalHeaderAuthenticationFilter.refuse |
| Entity unknown or not `ACTIVE` in `tenants` | 403 `SDV-AUT-009` | SEC/auth/ActiveTenantFilter |
| No entity chosen, or a named entity that is not the person's | 409 `SDV-AUT-010` (not 401, so the browser keeps the sign-in) | EntityChoiceFilter; SignInRefusedException; SessionEntitiesController.switched (400) |
| Client not set up as a sending system / binding not admissible | 401 `SDV-AUT-011` | OidcJwtAuthenticationConverter.sendingSystem |
| Entity, source ID or source key claim does not match the binding | 401 `SDV-AUT-012` | OidcJwtAuthenticationConverter.mismatch |
| Bound source key does not exist in the entity | 401 `SDV-AUT-013` | OidcJwtAuthenticationConverter.sendingSystem |
| Sign-in not set up (mode not enterprise-jwt, or no connection with a browser client, or two) | 503 `SDV-AUT-014` | WEB/security/BrowserSignInController |
| Login system's discovery cannot be read (needs `issuer` match, `authorization_endpoint`, `token_endpoint`, https, S256 PKCE when methods are listed) | 503 `SDV-AUT-015` | BrowserSignInController; BrowserSignIn.read |
| Browser round trip invalid (state, age > 10 min, issuer mismatch) / login system refused | `SDV-AUT-016` / `SDV-AUT-017` (browser only) | `frontend/sdv-ui/src/auth.ts` complete, ask |
| Roles can never be held together: conflicting roles withheld; if none left | 401 `SDV-ROL-004` | RoleSeparationGuard |
| Conflict could not be recorded (or no reporter) | 401 `SDV-ROL-005` (fail closed) | RoleSeparationGuard |
| Role lacks the capability | 403 `SDV-ROL-006` | AuthorizationService; CapabilityDenied; SignInAnswers.accessDeniedHandler |
| Override gives a forbidden grant | 400 `SDV-ROL-001` | CapabilityPolicyService.validate |
| Override on a fixed role (anything but `BUSINESS_USER`, `DOCUMENT_STEWARD`) | 400 `SDV-ROL-002` | CapabilityPolicyService.validate |
| Override of a capability that is not one of the five document actions | 400 `SDV-ROL-003` | CapabilityPolicyService.validate |
| Whatever is stored, a forbidden grant is never in effect | – | CapabilityPolicyService.effectiveCapabilities |
| The whole Roles & permissions request is checked before anything is stored, then saved with its audit event in one transaction (task 0107); no roles or an unknown role is `SDV-ROL-007` | – | WEB/admin/RoleCapabilityAdminController.update |
| Sign-in switched off (`disabled`) | 401 `SDV-SYS-006` | SignInAnswers.classify |
| Start refused: unknown mode; `local-header` without local profile; enterprise-jwt without issuer/JWKS/audience; non-https issuer or JWKS (http only for loopback); lifetime outside 1..86400; claim names not distinct or > 100 chars; machine claim and value not set together; tenant check missing; platform lookups missing; `SDV_TRUSTED_KEYS_FILE` set; local start behind tunnel/proxy | `SDV-SYS-005` | SEC/config/SecurityConfiguration; OidcJwtConfiguration; OidcJwtAuthenticationConverter.Settings/MachineTokens; WEB/security/PlatformIdentityConfiguration.licensedSlots; sdv-local LocalTunnelCheck |
| Display name and email are display only, dropped when blank or > 300 chars | – | SEC/auth/SdvPrincipal |
| The current entity must be one of the sign-in's entities | IllegalArgumentException | SdvPrincipal |
| `product-roles.json` must be format `platform-product-roles/1` for product `SDV` | start fails | SEC/auth/oidc/SdvRoleCatalog.parse |
| Role-conflict lists stored as comma text; a name with a comma is refused | InternalCheckFailed | PER/business/JdbcRoleGovernanceRepository.join |
| Grants, platform grants and active entities cached 30 s per connection; empty answers before the first activation are not cached | – | PlatformIdentityConfiguration.CachedIdentityLookup |
| Test sign-in: OIDC only; http login system only under a development-signed licence | platform-core `IDN_TEST_…` codes | WEB/security/ActiveConnectionCheck |
| Task 0110b, "Let IT look": 15, 30 or 60 minutes; a ticket or reason of 3 to 200 characters; a named IT Admin (a user ID) | SDV-ITL-001 | ItLookService.grant; `it_look_grants` checks |
| Only someone who can open the document grants a look (the document's own access check, quarantine and level) | as opening the document | ItLookService.grant → DocumentAccessGuard.requireOpenable |
| Never for a Highly Confidential document: checked at the grant and at every opening (a level can rise meanwhile) | SDV-ITL-002 (audited `IT_LOOK_REFUSED`) | ItLookService.grant/open |
| IT can't grant itself: the granter holds no IT Admin role and is not the receiver; the receiver held the IT Admin role at their last sign-in to this entity | SDV-ITL-003 (audited); `ck_it_look_not_self` | ItLookService.grant |
| One open look per document and IT Admin | SDV-ITL-005 | ItLookService.grant |
| Only the named IT Admin opens a look, only while it is open; only the granter ends it early | SDV-ITL-004 | ItLookService.open/end; ItLookController.requireItAdmin |
| The IT Admin's view of a look is read-only: pages only, with the clearance of exactly the document's level (never Highly Confidential) | – | ItLookService.Opening; ItLookController |
| Task 0112 (Q-9). The first-page picture in Records: `VIEW_PDF`, then the same level, tenant and AVAILABLE checks as opening; never for a Highly Confidential document, even for a person who may open it; low resolution (240 px) and always watermarked with the person and the time; no viewing, so not an opening and not in Recently viewed | SDV-DOC-015 (Highly Confidential); otherwise as opening | APP/viewer/DocumentViewerService.firstPagePicture; WEB/business/SecurePdfViewerController.firstPage |
| Support session: 1 to 240 minutes, a reason of 3 to 500 characters | SDV-SUP-001; `ck_support_session_length` | SupportSessionService.grant |
| One open support session per entity (an expired one not yet swept is ended first) | SDV-SUP-002; `ux_support_session_open` | SupportSessionService.grant |
| Task 0118: the Quarantine summary counts only incidents the person may know of (every level reviewed, made it, or a document kept at a level they review) and only documents in force at levels they review (a filter incident still being prepared counts its expected total only for who reviews every level); `singleReleasesToday` is the caller's own count only | 403 `SDV-QUA-002` without `QUARANTINE_DOCUMENTS` | QuarantineService.summary, incident; JdbcQuarantineRepository.summary |
| Ending a session: only an open one, of this entity | SDV-SUP-003 | SupportSessionService.end |
| Task 0118 (Q-14 B). Who ends a session early: any IT Admin of the entity (`CONFIGURE_TENANT_AUTH`, its own address), or Platform Operations, only the open session of the entity it works in. A session names only the entity (`support_sessions` has no grantee column), so "its own" session is that entity's open session. Platform Operations needs an open session to pass the check at all (the gate; else 403 `SDV-ROL-006`, audited `AUTHORIZATION_DENIED`); another entity's session, or one ended or past its time, is `SDV-SUP-003`; any other role at its address is `SDV-SUP-003`. It never grants or extends one: those need `CONFIGURE_TENANT_AUTH`, which it never holds (there is no extend; a longer session is a new grant) | SDV-SUP-003; SDV-ROL-006 | SupportSessionController.endOwn; SupportSessionService.end (an unknown role ends nothing, `IllegalArgumentException`) |
| Platform Operations gives nothing in an entity without an open session there; a failed session lookup counts as none (fail closed); without a gate (tests, other wiring) it is closed | – (the capability check refuses, `AUTHORIZATION_DENIED`) | CapabilityPolicyService.effectiveCapabilities; SupportSessionGate.CLOSED |
| Health details only for the IT Admin (Platform Operations sees the technical view through a support session instead) | – | `management.endpoint.health.roles` |

## Settings

| Setting (env var) | Default | Effect |
|---|---|---|
| `sdv.auth.mode` (`SDV_AUTH_MODE`) | `disabled` (local profile: `local-header`) | Sign-in mode: `enterprise-jwt`, `local-header`, `disabled` |
| `sdv.auth.browser-scope` (`SDV_AUTH_BROWSER_SCOPE`) | `openid profile email` | Scope the browser asks for |
| `sdv.auth.jwt.issuer` (`SDV_AUTH_JWT_ISSUER`) | empty (required for enterprise-jwt) | Expected issuer; part of the connection key |
| `sdv.auth.jwt.jwk-set-uri` (`SDV_AUTH_JWT_JWK_SET_URI`) | empty (required) | Signing keys; also checked by readiness |
| `sdv.auth.jwt.audience` (`SDV_AUTH_JWT_AUDIENCE`) | empty (required) | Vero's API audience |
| `sdv.auth.jwt.max-token-lifetime-seconds` (`SDV_AUTH_JWT_MAX_TOKEN_LIFETIME_SECONDS`) | `7200` | Longest token life accepted (1 to 86400) |
| `sdv.auth.jwt.provider-id` (`SDV_AUTH_JWT_PROVIDER_ID`) | `customer-oidc` | Provider ID of the connection key |
| `sdv.auth.jwt.username-claim`, `email-claim`, `display-name-claim`, `groups-claim` | `preferred_username`, `email`, `name`, `groups` | Claim names |
| `sdv.auth.jwt.client-id-claims` | `azp,client_id,cid` | Where the client ID is read |
| `sdv.auth.jwt.entity-claim`, `source-id-claim`, `source-key-claim` | `sdv_entity_id`, `sdv_source_id`, `sdv_source_key` | Optional sending-system claims |
| `sdv.auth.jwt.machine-claim`, `machine-claim-value` | empty | Installer's mark of a client-credentials token (set both or none) |
| `sdv.auth.jwt.person-claims` (`SDV_AUTH_JWT_PERSON_CLAIMS`) | `email,upn,given_name,family_name,name,uid` | Claims that make a sending-system token be refused |
| `sdv.identity.trusted-keys-file` (`SDV_TRUSTED_KEYS_FILE`) | empty | Removed; setting it stops the start |
| `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`) | `30` (0 to 60) | How long the entity-active check is kept |
| `sdv.trusted-proxies` / `SDV_TRUSTED_PROXIES`, `server.address` | empty; local profile `127.0.0.1` | Local start refused when a proxy is trusted or Vero listens beyond this computer |
| `management.endpoint.health.roles` | `IT_ADMIN` (task 0110b: Platform Operations removed) | Who sees health details |
| `sdv.grants.expiry-initial-delay-ms`, `sdv.grants.expiry-sweep-delay-ms` | `30000`, `30000` | Task 0110b: when ended looks and support sessions are recorded as ended (they stop working at their end time anyway) |
| `VITE_SECURITY_MODE` (frontend, development build only); `sessionStorage` key `sdv.dev.security-mode` | `LOCAL` in development; production build always `OIDC` | Local test sign-in in the browser |
| Fixed in code | grants cache 30 s; discovery 5 min / 1 h / 10 s; keys check every 10 s, 2 s wait; browser round trip 10 min; refresh at 80 % of token life | – |

## Tests

Backend: `RoleCapabilitiesTest`, `FinalRoleMatrixTest`, `CapabilityPolicyServiceTest`, `SdvAccessRulesTest`, `RoleSeparationPolicyTest`, `RoleSeparationGuardTest`, `RoleSeparationAtSignInTest`, `RoleSeparationAdminTest`, `RoleGovernanceServicesTest`, `RestrictedAttemptRolesTest`, `SdvRoleCatalogTest`, `OidcJwtAuthenticationConverterTest`, `AccessTokenShapeValidatorTest`, `MaximumTokenLifetimeValidatorTest`, `SignInChainTest`, `SignInCodesTest`, `SignInBaselineTest`, `SignInKeysDownTest`, `SignInKeysHealthIndicatorTest`, `SignInSettingsCodeTest`, `SignInTestKit`, `BrowserSignInTest`, `CachedIdentityLookupTest`, `PlatformIdentityPostgresTest`, `EntityChoiceFilterTest`, `EntityEndpointsTest`, `ActiveTenantCacheTest`, `SessionCapabilitiesControllerTest`, `SessionNamedAuditEventPortTest`, `ActiveConnectionCheckTest`, `TestSignInTokenNotKeptTest`, `LocalHeaderTestNamesTest`, `LocalSignInAddressTest`, `LocalSignInRoleSeparationTest`, `LocalTunnelCheckTest`, `RoleHolderFilterTest`, `ErrorPlumbingTest`, task 0110b: `SupportSessionCapabilityTest`, `SupportSessionServiceTest` (task 0118: Platform Operations' end, the reason on the status), `SupportSessionControllerTest` (task 0118, in the `application/grants` test package: the addresses with the real gate), `ItLookServiceTest`, `GrantsPostgresTest` (CI only), `SystemInfoControllerTest`.

Frontend: `frontend/sdv-ui/src/auth.test.ts`, `r7/signInTestWords.test.ts`, `r7/firstStartWords.test.ts`.

## Source files

`backend/sdv-security/src/main/java/com/sdv/platform/security/Capability.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/RoleCapabilities.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/SdvAccessRules.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/SdvRole.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/SecurityModule.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/config/SecurityConfiguration.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/config/SignInAnswers.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/ForbiddenGrant.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/RoleSeparationPolicy.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/RoleSeparationRule.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/ActiveTenantFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/AuthorizationService.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/CapabilityDenied.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/CapabilityPolicyService.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/EntityChoiceFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/EntityChoicePrincipal.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/IngestionSourcePrincipal.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/LocalSignInFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/RecordingRoleConflictReporter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/RoleConflictReporter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/RoleSeparationGuard.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/SdvPrincipal.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/SecurityContextFacade.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/SignInAnswer.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/AccessTokenShapeValidator.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/MaximumTokenLifetimeValidator.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/OidcJwtAuthenticationConverter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/OidcJwtConfiguration.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/PlatformLevelGrants.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/SdvRoleCatalog.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/SignInKeysAwareJwtDecoder.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/SignInKeysUnavailableException.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/oidc/SignInRefusedException.java`
`backend/sdv-local/src/main/java/com/sdv/platform/security/auth/LocalHeaderAuthenticationFilter.java`
`backend/sdv-local/src/main/java/com/sdv/platform/security/auth/LocalTunnelCheck.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/roles/RoleConflictService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/roles/RoleJson.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RoleCapabilityPolicyPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RoleGovernancePort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RoleHolderRepository.java` (also notifications)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/identity/VeroProduct.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/identity/PlatformIdentityReads.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcRoleGovernanceRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/ActiveConnectionCheck.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/BrowserSignIn.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/BrowserSignInController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/PlatformIdentityConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionCapabilitiesController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionEntitiesController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionNamedAuditEventPort.java` (also audit)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionNamedPageViewAuditPort.java` (also audit)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SignInKeysCheck.java` (also operations)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SignInKeysHealthIndicator.java` (also operations)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/VeroLicenceBuild.java` (also licensing)
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LoginConnectionAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleCapabilityAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleGovernanceAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStart.java` (also entities)
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStartController.java` (also entities)
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/JdbcFirstStartAttempts.java` (also entities)
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/EntityActivationController.java` (also entities)
`frontend/sdv-ui/src/auth.ts`
`frontend/sdv-ui/src/r7/SignIn.tsx`
`frontend/sdv-ui/src/r7/SignInGate.tsx`
`frontend/sdv-ui/src/r7/signInWords.ts`
`frontend/sdv-ui/src/r7/signInTestWords.ts`
`frontend/sdv-ui/src/r7/firstStartWords.ts` (also entities)
`frontend/sdv-ui/src/r7/EntityChoice.tsx` (also entities)
`frontend/sdv-ui/src/r7/topbar/AccountMenu.tsx`
`backend/sdv-application/src/main/java/com/sdv/platform/application/itlook/ItLookService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/ItLookRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/support/SupportSessionService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/SupportSessionRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/SupportSessionGate.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/grants/JdbcItLookRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/grants/JdbcSupportSessionRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/grants/ItLookController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/grants/SupportSessionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/grants/GrantExpiryScheduler.java`
`frontend/sdv-ui/src/r7/ItLook.tsx` (screens map)
`frontend/sdv-ui/src/r7/itLookRules.ts` (screens map)

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleCapabilityAdminController.java:63` | fixed | **Fixed in task 0107 item 2:** one `TransactionTemplate` around every role's `replace` and the audit. Was: The overrides of several roles and the audit event are written without a transaction, and `JdbcDocumentActionRepository.replaceOverrides` (`backend/sdv-persistence/.../business/JdbcDocumentActionRepository.java:72`) deletes then inserts row by row, so a failure part-way can leave a role's overrides deleted (defaults in force) or only some roles changed; no `@Transactional` was found on this path. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:58` | unused | `/foundation/context` answers capabilities from the static `RoleCapabilities` table, ignoring the entity's overrides and forbidden-grant filtering, so it can differ from `GET /api/v1/session` (`SessionCapabilitiesController`); file belongs to another map. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleGovernanceAdminController.java:29` | later | Role conflicts and grant history have endpoints but no screen (the code says "No screen shows them yet"); no frontend call to `/api/v1/admin/role-conflicts` or `/api/v1/admin/grant-history` exists. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LoginConnectionAdminController.java:53` | fixed | `tokenSignIn` compares `sdv.auth.mode` with `"enterprise-jwt"` exactly, while `SecurityConfiguration:33` trims and lower-cases it, so a value such as `Enterprise-JWT` signs people in but the test sign-in never checks their token. `tokenSignIn` reads the mode through `SecurityConfiguration.authMode` (trimmed, lower case), as the sign-in filters do; a blank mode is still refused at start (TestSignInTokenNotKeptTest.theModeIsReadAsTheSignInFiltersReadIt). |
| `backend/sdv-security/src/main/java/com/sdv/platform/security/SecurityModule.java:7` | unused | Empty marker class; no reference to it anywhere in the backend. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-security/src/main/java/com/sdv/platform/security/Capability.java:19` | fixed | Comment says "Nothing filters documents on these yet; task 0026 does", but `AuthorizationService.clearance` already uses them. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcRoleGovernanceRepository.java:20` | fixed | Comment mentions login groups "read from a comma-separated setting"; that server setting and its tables were dropped in changeset 035, and this class stores no groups. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/SignInGate.tsx:71` | fixed | **Fixed in task 0120 item 8:** the dialog text, and `signInWords.ts:4` and `:8`, take the name from `PRODUCT_NAME` (as every UI string in `src/r7` now does; `productName.test.ts` fails on a hard-coded one). Was: they hard-coded "Vero", so a product rename would miss them. |
| `docs/guides/it-admin-guide.md:41` | fixed | The guide says Vero accepts tokens of at most 2 hours; that is only the default of `SDV_AUTH_JWT_MAX_TOKEN_LIFETIME_SECONDS`, which allows up to 86400 seconds. **Fixed in task 0132.** |
| `backend/sdv-security/src/main/java/com/sdv/platform/security/config/SecurityConfiguration.java:46` | fixed | CSRF is switched off (safe because the token travels in the `Authorization` header, not a cookie); no guide or install doc states this reasoning. **Fixed in task 0132.** |
