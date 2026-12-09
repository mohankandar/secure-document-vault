# API map

Checked against `772ddd6`.

Read this map before changing this area; update it in the same change.

Every HTTP address Vero answers, grouped by controller. All controllers live in `backend/sdv-web/src/main/java/com/sdv/platform/web` (written `WEB` below). Paths are exact, with the class-level prefix. Path variables keep the names used in the code.

## How access is decided

1. **Filters before sign-in** (in this order): platform-core's reference filter, `CorrelationIdFilter` (sets `X-Correlation-Id`), `SchemaGateFilter` (503 `SDV-SYS-001`/`-002`/`-014` while the database does not match this version; open: `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`, `/api/v1/system/info`, `/error`), `EraseGateFilter` and `ReadinessBusyAnswer` (same order value), `RequestBodyLimitFilter` (413 `SDV-SYS-019`; 1 MiB per body, 8 MiB for `POST /api/v1/ingestion/submissions`, the PDF upload is not limited here).
2. **Spring Security** (`SecurityConfiguration`): stateless, CSRF off, no other origin allowed. `permitAll` only for `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`, `/api/v1/session/sign-in`, `/error`. Everything else needs a sign-in. The sign-in mode is `sdv.auth.mode`: `enterprise-jwt` (bearer token checked against the login system), `local-header` (local profile only: headers `X-SDV-Tenant-Id`, `X-SDV-Subject`, `X-SDV-Roles` or `X-SDV-Source-Id`, from this computer only), or `disabled` (every protected address is refused, `SDV-SYS-006`).
3. **After sign-in**: `ActiveTenantFilter` (403 `SDV-AUT-009` when the entity is suspended or unknown; the status is read via `ActiveTenantCache`, which keeps an entity's status for `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`, default 30, allowed 0 to 60, 0 turns the cache off), so a suspension takes effect within that time, not instantly) and `EntityChoiceFilter` (a person who has not chosen an entity gets 409 `SDV-AUT-010`, except `GET /api/v1/session/entities`, `POST /api/v1/admin/entities/{slotId}/activate`, `GET /api/v1/first-start`, `POST /api/v1/first-start/activate`). `RoleHolderFilter` records which list roles a person holds (for notification lists); it never refuses.
4. **Interceptors**: on `/api/v1/ingestion/**`, `IntakeRateLimit` (503 `SDV-SYS-018` over `sdv.limits.intake-requests-per-minute`, default 6000) and `LicenceGate` (only on methods marked `@LicensedIntake`: `SDV-LIC-001` when the licence ends intake, `SDV-LIC-002` when it can't be checked). On `/api/**`, `SeatMeter` counts active people for the licence seats; it never refuses.
5. **In the controller**: there is no `@PreAuthorize` anywhere. The usual pattern for protected business and admin controllers: the method calls `SecurityContextFacade.requirePrincipal()` (a person) or `requireIngestionSourcePrincipal()` (a sending system), then `AuthorizationService.require(principal, Capability.X)` (or `requireAny(principal, X, Y)` where either will do; task 0131). Capabilities come from roles (`RoleCapabilities`), changed per entity by the Business Admin's overrides (`CapabilityPolicyService`; only Business User and Document Steward, only the five capabilities listed under `GET /api/v1/admin/role-capabilities`). A refused `require` writes `AUTHORIZATION_DENIED` (outcome DENIED) and answers 403 `SDV-ROL-006`, unless the controller turns it into its own code (named in the tables).
   **Controllers and endpoints with their own checks** (all 37 controllers read at `772ddd6`; every other endpoint follows the usual pattern, often through a small helper such as `requireAdmin()` or `actor(...)`):
   - `BrowserSignInController` `GET /api/v1/session/sign-in`: public (`permitAll` in `SecurityConfiguration`); answers the browser sign-in settings, no principal.
   - `SdvErrorController` `/error`: public; writes the coded error body. `FoundationExceptionHandler` has no endpoints.
   - Actuator `/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`: public (`SecurityConfiguration`), not controllers.
   - `FirstStartController` `GET /api/v1/first-start`, `POST /api/v1/first-start/activate`: only an `EntityChoicePrincipal` with verified sign-in details (`FirstStart`); 404 once any entity is ACTIVE.
   - `EntityActivationController` `POST /api/v1/admin/entities/{slotId}/activate`: an `EntityChoicePrincipal` whose activatable slots hold the slot, or a signed-in person whose verified sign-in (`OidcJwtAuthenticationConverter.VerifiedSignIn`) may activate it (in local-header mode: the `BUSINESS_ADMIN` role). No capability.
   - `SessionEntitiesController` `GET /api/v1/session/entities`: also answers an `EntityChoicePrincipal`; otherwise `requirePrincipal()` only. `POST /api/v1/session/entity-switch`: `requirePrincipal()` only; it records the switch in the audit and refuses (`SDV-AUT-010`) a `from` entity that is not one of the sign-in's.
   - `SessionCapabilitiesController` `GET /api/v1/session`: `requirePrincipal()` only (it reports the caller's own capabilities).
   - `SystemInfoController` `GET /api/v1/system/info`: `requirePrincipal()` only; profiles and schema details only with `VIEW_TECHNICAL_FAILURES` (`AuthorizationService.has`, no audit; task 0110b: so Platform Operations only in a support session).
   - `SupportSessionController` `GET /api/v1/support-session`: the `PLATFORM_OPERATIONS_ADMIN` role (it has no capability outside a session), else `require(CONFIGURE_TENANT_AUTH)`. Task 0118: `POST /api/v1/support-session/{sessionId}/end`: the `PLATFORM_OPERATIONS_ADMIN` role (else `SDV-SUP-003`), then `require(VIEW_TECHNICAL_FAILURES)`, which Platform Operations passes only while the entity's session is open (the gate).
   - `ItLookController` `/api/v1/it/it-look/**`: the `IT_ADMIN` **role** (else `SDV-ITL-004`); the look itself is the permission (`ItLookService.open`).
   - `FoundationAdminController` `GET /api/v1/admin/foundation/context`: `requirePrincipal()` only.
   - `OperationsController` `GET /api/v1/operations/capacity-banner`: `requirePrincipal()` only.
   - `NotificationsController` (all 15 endpoints): `requirePrincipal()` then a **role** check, not a capability: `/it/**` needs `IT_ADMIN`, `/business/**` needs `BUSINESS_ADMIN` (`SDV-NTF-001`).
   - `LicenceController` `GET /api/v1/admin/licence`: `requireAny(CONFIGURE_TENANT_AUTH, VIEW_RESTRICTIONS)` (IT Admin or Business Admin; task 0131: one refusal naming both).
   - `CaseFieldController` (one read): either `CONFIGURE_INGESTION_SOURCES` or `CONFIGURE_METADATA_SEARCH`.
   - `ApprovalLinkController` `POST /api/v1/approval-links/open`: checks with `AuthorizationService.has(...)` and answers "not yours" instead of 403; deciding uses `require(APPROVE_SENSITIVE_ACCESS)`.
   - `SubmissionController`, `DocumentIntakeController`: sending systems only, `requireIngestionSourcePrincipal()`; no capability.
6. **Document level checks** happen in the services (`DocumentAccessGuard`): the person's clearance (`VIEW_CONFIDENTIAL`, `VIEW_HIGHLY_CONFIDENTIAL`) decides which documents they may open. A refusal writes `DOCUMENT_ACCESS_REFUSED`; printing or downloading a Highly Confidential document uses an approved grant and writes `SENSITIVE_ACCESS_GRANT_USED`.

Roles to capabilities (defaults, `RoleCapabilities`):

| Role | Capabilities |
|---|---|
| `BUSINESS_USER` | `SEARCH_RECORDS`, `VIEW_PDF`, `VIEW_CONFIDENTIAL` (task 0110) |
| `DOCUMENT_STEWARD` | the above, `PERMANENT_REDACTION`, `DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT`, `VIEW_CONFIDENTIAL`, `CHANGE_SENSITIVITY_LEVEL`, `QUARANTINE_DOCUMENTS` |
| `RESTRICTED_STEWARD` | Document Steward's, plus `VIEW_HIGHLY_CONFIDENTIAL`, `REQUEST_SENSITIVE_ACCESS`, `QUARANTINE_BY_FILTER` |
| `BUSINESS_ADMIN` | `SEARCH_RECORDS`, `VIEW_PDF`, `VIEW_CONFIDENTIAL`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT` (task 0110: reads read-only, never downloads, prints, redacts, changes a level or quarantines), `CONFIGURE_METADATA_SEARCH`, `CONFIGURE_RETENTION`, `CONFIGURE_BUSINESS_LIMITS`, `CONFIGURE_ROLE_PERMISSIONS`, `APPROVE_SENSITIVE_ACCESS`, `MANAGE_LEGAL_HOLD`, `VIEW_INTAKE_REPORTS`, `GENERATE_AUDIT_REPORT`, `VIEW_RESTRICTIONS` |
| `IT_ADMIN` | `CONFIGURE_INGESTION_SOURCES`, `CONFIGURE_TENANT_AUTH`, `CONFIGURE_STORAGE_KEY_PROVIDER`, `VIEW_TECHNICAL_FAILURES`, `GENERATE_AUDIT_REPORT` |
| `PLATFORM_OPERATIONS_ADMIN` | `VIEW_TECHNICAL_FAILURES`, only in an entity whose IT Admin has a support session open (task 0110b); nothing there otherwise |

In the tables, "Sending system" means a sign-in that is an `IngestionSourcePrincipal` (a person is refused); "Signed in" means any person with a chosen entity.

## SubmissionController (`WEB/ingestion`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/ingestion/submissions` | Sending system; `@LicensedIntake` | Opens a submission (a record with its expected documents and field values); a repeat of the same `sourceSubmissionId` answers 200 with the existing one. Refuses `sensitivityLevel` here (`SDV-SEN-006`) and non-scalar field values (`SDV-INT-008`). | `SubmissionService.create` | `SUBMISSION_CREATED`; `RECORD_SENSITIVITY_SET` / `RECORD_SENSITIVITY_RAISED` / `RECORD_SENSITIVITY_KEPT` when `recordSensitivityLevel` is sent; on refusal `INTAKE_REFUSED` / `INTAKE_FAILED` (`IntakeRefusals`) |
| GET | `/api/v1/ingestion/submissions/{submissionId}` | Sending system | Reads one of its own submissions with progress. | `SubmissionService.get` | none |
| GET | `/api/v1/ingestion/submissions?sourceSubmissionId=` | Sending system | Finds one of its own submissions by its own ID. | `SubmissionService.getBySourceSubmissionId` | none |

## DocumentIntakeController (`WEB/ingestion`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/ingestion/submissions/{submissionId}/documents` | Sending system; `@LicensedIntake`; body `application/pdf` | Receives one PDF (headers `X-SDV-Filename`, optional `X-SDV-Source-Document-Id`, `Idempotency-Key`, the sensitivity header; the record-level header is refused). 201 new, 200 for a retry or an exact duplicate. | `DocumentIntakeService.receive` | `DOCUMENT_RECEIVED`; `DOCUMENT_DUPLICATE_RECEIVED` or `DOCUMENT_UNCORRECTED_COPY_RECEIVED`; `DOCUMENT_SENSITIVITY_RAISED`; later `DOCUMENT_AVAILABLE` / `DOCUMENT_PROCESSING_FAILED` (`DocumentFinalizationService`); on refusal `INTAKE_REFUSED` |
| GET | `/api/v1/ingestion/submissions/{submissionId}/documents` | Sending system | Lists the submission's documents and their state. | `DocumentIntakeService.list` | none |
| POST | `/api/v1/ingestion/submissions/{submissionId}/documents/{documentId}/retry-finalization` | Sending system; `@LicensedIntake` | Tries again to finish a document whose processing failed. | `DocumentIntakeService.retryFinalization` | `DOCUMENT_AVAILABLE` / `DOCUMENT_PROCESSING_FAILED` |

## StorageAdminController (`WEB/ingestion`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/storage-volumes` | `CONFIGURE_STORAGE_KEY_PROVIDER` (IT Admin) | Lists the entity's storage volumes with space used. | `StorageVolumeAdminService.list` | none |
| POST | `/api/v1/admin/storage-volumes` | same | Adds a volume (folder, state, priority, warning and stop percentages). | `StorageVolumeAdminService.create` | `STORAGE_VOLUME_CREATED` |
| POST | `/api/v1/admin/storage-volumes/check` | same | Checks a folder before it is added: writable, free space. | `StorageVolumeAdminService.checkFolder` | `STORAGE_FOLDER_CHECKED` |
| GET | `/api/v1/admin/storage-volumes/{volumeId}` | same | Reads one volume. | `StorageVolumeAdminService.get` | none |
| PUT | `/api/v1/admin/storage-volumes/{volumeId}` | same | Changes a volume's name, state, priority, percentages. | `StorageVolumeAdminService.update` | `STORAGE_VOLUME_UPDATED` |
| GET | `/api/v1/admin/storage-volumes/placement-preview?requiredBytes=` | same | Says which volume a file of this size would go to. | `StorageVolumeAdminService.previewPlacement` | none |

## BrowserSignInController (`WEB/security`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/session/sign-in` | Open (no sign-in) | Tells the browser how to sign in: `local`, or the login system's addresses and public client ID (`oidc`). `SDV-AUT-014` when sign-in is not set up, `SDV-AUT-015` when the login system can't be reached. Never a secret; `no-store`. | `PlatformIdentityReads.browserConnection`, `BrowserSignIn.endpoints` | none |

## SessionCapabilitiesController (`WEB/security`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/session` | Signed in | The person's entity (ID and name), subject, roles, effective capabilities (with the entity's overrides), display name and email. | `CapabilityPolicyService.effectiveCapabilities`, `TenantRepository.findById` | none |

## SessionEntitiesController (`WEB/security`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/session/entities` | Signed in, also before an entity is chosen | The entities this sign-in may work in, the current one, and the slots the person may activate. Local sign-in: every active entity. | `TenantRepository`, `OidcJwtAuthenticationConverter.SignInLookups.activatableSlots` | none |
| POST | `/api/v1/session/entity-switch` | Signed in | Records that the browser switched entity (`from`). `SDV-AUT-010` when `from` is not one of the sign-in's entities. 204. | `AuditEventPort.append` | `ENTITY_SWITCHED` |

## EntityActivationController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/admin/entities/{slotId}/activate` | A person whose login groups give Business Admin on that slot (also before an entity is chosen); local sign-in: `BUSINESS_ADMIN`. Else 403 `SDV-ENT-002`. | Activates a licensed entity slot and makes Vero's entity row; a refusal is 409 `SDV-ENT-001`. A slot activated earlier without a Vero row is completed. | platform-core `SlotActivation.activate`, `TenantRepository.createEntity` | `ENTITY_ACTIVATED` |

## FirstStartController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/first-start` | Only a person signed in through the login system without an entity (`EntityChoicePrincipal`); anyone else, and everyone once any entity is active, gets 404 | The slots this person (IT Admin of them) may activate first. | `FirstStart.open` | none |
| POST | `/api/v1/first-start/activate` | same | Activates the first entity with `slotId`, `name` and the licence file text, under an install-wide database lock. | `FirstStart.activate` | `ENTITY_ACTIVATED`; earlier refused attempts as `FIRST_START_REFUSED` |

## LoginConnectionAdminController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/login-connection` | `CONFIGURE_TENANT_AUTH` (IT Admin) | Shows the login connection in use (read only; setup changes it). | `PlatformIdentityReads.slotOf`, `LoginConnectionStore.active` | none |
| POST | `/api/v1/admin/login-connection/test` | same | Runs a test sign-in against the connection in use (with the admin's own token under `enterprise-jwt`). Answers `PASSED`, `FAILED` or `NO_CONNECTION`; changes nothing. | platform-core `ActiveConnectionCheck.test` | none |

## RoleCapabilityAdminController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/role-capabilities` | `CONFIGURE_ROLE_PERMISSIONS` (Business Admin) | The on/off state of the five changeable capabilities (`DOWNLOAD_CURRENT_PDF`, `PRINT_DOCUMENT`, `ADD_DOCUMENT_TAG`, `ADD_DOCUMENT_COMMENT`, `PERMANENT_REDACTION`) for Business User and Document Steward. | `CapabilityPolicyService.configurableStates` | none |
| PUT | `/api/v1/admin/role-capabilities` | same | Replaces those states; the whole request is checked first (`SDV-ROL-002` and the forbidden grants in `SdvAccessRules`). The whole request is validated before anything is stored, and the save is one transaction (task 0107): `RoleCapabilityAdminController.update` → `CapabilityPolicyService.replace` per role → `JdbcDocumentActionRepository.replaceOverrides`, then the audit append, all or nothing. No `roles`, or an unknown role: `SDV-ROL-007` (400). Changeable capability keys left out of a role's map are stored as `false`. | `CapabilityPolicyService.validate`, `replace` | `ROLE_CAPABILITIES_UPDATED`; refused: `ROLE_CAPABILITIES_UPDATE_REFUSED` |

## RoleGovernanceAdminController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/role-conflicts` | `CONFIGURE_TENANT_AUTH` (IT Admin) | People whose groups gave conflicting roles. | `RoleConflictService.list` | none |
| GET | `/api/v1/admin/grant-history` | `CONFIGURE_ROLE_PERMISSIONS` (Business Admin) | Group-to-role grant changes of the last 366 days, newest first, at most 200. | `GrantHistory.forEntity` | none |

## FoundationAdminController (`WEB/foundation`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/foundation/context` | Signed in (no capability check) | Entity ID, subject, roles and default capabilities of the person. | `RoleCapabilities.capabilities` | none |
| GET | `/api/v1/admin/ingestion-sources` | `CONFIGURE_INGESTION_SOURCES` (IT Admin) | Lists the sending systems. | `IngestionSourceAdminService.list` | none |
| GET | `/api/v1/admin/metadata-sources` | `CONFIGURE_METADATA_SEARCH` (Business Admin) | Lists the sending systems (ID, key, name, status) for the field screens. | `IngestionSourceAdminService.list` | none |
| POST | `/api/v1/admin/ingestion-sources` | `CONFIGURE_INGESTION_SOURCES` | Adds a sending system (key, name, sign-in type, credential reference, limits). | `IngestionSourceAdminService.create` | `INGESTION_SOURCE_CREATED` |
| GET | `/api/v1/admin/ingestion-sources/standard-limits` | `CONFIGURE_INGESTION_SOURCES` | The limits used when a sending system sets none. | `IngestionSourceAdminService.standardLimits` | none |
| GET | `/api/v1/admin/ingestion-sources/{sourceId}` | `CONFIGURE_INGESTION_SOURCES` | Reads one sending system. | `IngestionSourceAdminService.get` | none |
| PUT | `/api/v1/admin/ingestion-sources/{sourceId}` | `CONFIGURE_INGESTION_SOURCES` | Changes a sending system (name, status, sign-in, limits). | `IngestionSourceAdminService.update` | `INGESTION_SOURCE_UPDATED` |
| GET | `/api/v1/admin/ingestion-sources/{sourceId}/operations` | `CONFIGURE_INGESTION_SOURCES` | Counts and last activity of one sending system. | `SourceOperationsService.summarize` | none |
| GET | `/api/v1/admin/metadata-sources/{sourceId}/display-order` | `CONFIGURE_METADATA_SEARCH` | The order fields are shown in. | `MetadataFieldAdminService.displayOrder` | none |
| PUT | `/api/v1/admin/metadata-sources/{sourceId}/display-order` | `CONFIGURE_METADATA_SEARCH` | Saves that order. | `MetadataFieldAdminService.updateDisplayOrder` | `METADATA_DISPLAY_ORDER_UPDATED` |
| GET | `/api/v1/admin/metadata-sources/{sourceId}/record-title` | `CONFIGURE_METADATA_SEARCH` | The fields that make a record's title. | `MetadataFieldAdminService.recordTitleFields` | none |
| PUT | `/api/v1/admin/metadata-sources/{sourceId}/record-title` | `CONFIGURE_METADATA_SEARCH` | Saves those fields. | `MetadataFieldAdminService.updateRecordTitleFields` | `RECORD_TITLE_FIELDS_UPDATED` |
| GET | `/api/v1/admin/ingestion-sources/{sourceId}/metadata-fields` | `CONFIGURE_METADATA_SEARCH` | The sending system's current fields (Business Admin's view). | `MetadataFieldAdminService.listCurrent` | none |
| GET | `/api/v1/admin/ingestion-sources/{sourceId}/source-fields` | `CONFIGURE_INGESTION_SOURCES` | The same list for IT. | `MetadataFieldAdminService.listCurrent` | none |
| PUT | `/api/v1/admin/ingestion-sources/{sourceId}/source-fields/{fieldKey}` | `CONFIGURE_INGESTION_SOURCES` | Defines or revises a field's contract (label, type, required, normalisation, rules). | `MetadataFieldAdminService.createOrReviseSourceField` | `SOURCE_FIELD_DEFINED` / `SOURCE_FIELD_REVISED` |
| PUT | `/api/v1/admin/metadata-sources/{sourceId}/fields/{fieldKey}` | `CONFIGURE_METADATA_SEARCH` | Revises a field's business behaviour (label, identifier, searchable, search mode). | `MetadataFieldAdminService.reviseBusinessBehavior` | `METADATA_BEHAVIOR_REVISED` |
| PUT | `/api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}` | `CONFIGURE_METADATA_SEARCH` | Creates or revises a field with contract and behaviour together. | `MetadataFieldAdminService.createOrRevise` | `METADATA_FIELD_CREATED` / `METADATA_FIELD_REVISED` |
| GET | `/api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}/history` | `CONFIGURE_METADATA_SEARCH` | A field's revisions. | `MetadataFieldAdminService.history` | none |

## CaseFieldController (`WEB/fields`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/case-fields` | `CONFIGURE_INGESTION_SOURCES` or `CONFIGURE_METADATA_SEARCH` | The entity's case fields and which are sensitive. | `CaseFieldService.list` | none |
| PUT | `/api/v1/admin/case-fields/{fieldKey}/sensitive` | `CONFIGURE_METADATA_SEARCH` (Business Admin) | Marks a field sensitive or not. | `CaseFieldService.setSensitive` | `FIELD_SENSITIVITY_CHANGED` |
| GET | `/api/v1/admin/case-fields/export` | `CONFIGURE_METADATA_SEARCH` | Downloads the field list (`vero-field-list.json`). | `CaseFieldService.export` | `FIELD_LIST_EXPORTED` |
| POST | `/api/v1/admin/case-fields/import/preview` | `CONFIGURE_METADATA_SEARCH` | Says what an import would do; changes nothing. | `CaseFieldService.preview` | none |
| POST | `/api/v1/admin/case-fields/import` | `CONFIGURE_METADATA_SEARCH` | Imports a field list file. | `CaseFieldService.importFile` | `FIELD_LIST_IMPORTED` |

## RetentionPolicyController (`WEB/foundation`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/retention-policy` | `CONFIGURE_RETENTION` (Business Admin) | The current retention policy. | `RetentionPolicyService.current` | none |
| PUT | `/api/v1/admin/retention-policy` | same | Sets the policy (name, description, default days at most 36,500 or null, `expectedVersion`). Refusals: `SDV-RET-001` (400), a newer rule meanwhile `SDV-RET-004` (409). | `RetentionPolicyService.update` | `RETENTION_POLICY_UPDATED` |

## BusinessExperienceController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/search-schema` | `SEARCH_RECORDS` | The sending systems and their searchable fields. | `BusinessExperienceService.searchSchema` | none |
| POST | `/api/v1/business/search` | `SEARCH_RECORDS` | Searches records of one sending system (`sourceId` required, `SDV-SCH-001`), by fields, "anywhere" text, dates, incomplete only, paged; only levels the person can open. | `BusinessExperienceService.search` | `BUSINESS_SEARCH` |
| POST | `/api/v1/business/live-matches` | `SEARCH_RECORDS` | Task 0112: up to 5 records for typed `text` in one `sourceId`, as a search everywhere: same 2–100 characters (`SDV-SCH-001`), same fields (a sensitive field is never tried, so never matched partly), same records and `restrictedLevel` for the person's clearance. POST so the text is never in an address. No limit of its own, like search (busy answer `SDV-SYS-018` only). Unknown fields in the body are refused (400). | `BusinessExperienceService.liveMatches` | `BUSINESS_SEARCH` (`live: true`) |
| GET | `/api/v1/business/me/recent-records?limit=` | `SEARCH_RECORDS` | The person's own recently opened records. | `BusinessExperienceService.recentRecords` | `BUSINESS_RECENT_RECORDS_LISTED` |
| GET | `/api/v1/business/records/{recordRef}` | `SEARCH_RECORDS` | One record with its fields and documents. | `BusinessExperienceService.record` | `BUSINESS_RECORD_OPENED` |

## SecurePdfViewerController (`WEB/business`)

All answers carry `no-store` and a strict content security policy.

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/documents/{documentId}/viewer` | `VIEW_PDF` + level clearance | Opens a viewing: page count, sizes and a `viewingId`. | `DocumentViewerService.metadata` | `DOCUMENT_VIEW_OPENED` |
| GET | `/api/v1/business/documents/{documentId}/viewer/pages/{pageNumber}?scale=&viewingId=&printId=` | same | One page as a PNG (with watermark); a `printId` gives print quality for a Highly Confidential document. Missing viewing: `SDV-DOC-011`. | `DocumentViewerService.renderPage` | `DOCUMENT_PAGE_VIEWED` |
| GET | `/api/v1/business/documents/{documentId}/viewer/previews?first=&count=&viewingId=` | same | Small page previews (JSON with PNG data URLs). | `DocumentViewerService.previews` | `DOCUMENT_PREVIEWED` (once per viewing) |
| GET | `/api/v1/business/documents/{documentId}/viewer/first-page` | same (`VIEW_PDF` + level clearance) | Task 0112 (Q-9): the first page as a small watermarked PNG (240 px) for Records' documents in place; no viewing needed or made; never for Highly Confidential (`SDV-DOC-015`). No limit of its own, like page views. | `DocumentViewerService.firstPagePicture` | `DOCUMENT_PREVIEWED` (`inPlace: true`, once per document, person and day UTC) |
| GET | `/api/v1/business/documents/{documentId}/viewer/search?q=&viewingId=` | same | Finds text in the document. | `DocumentViewerService.search` | `DOCUMENT_TEXT_SEARCHED` |

## SealedOriginalController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/documents/{documentId}/sealed-originals` | `VIEW_PDF`, then `DocumentAccessGuard.requireSealedOpenable` (Restricted Steward in practice) | Lists the sealed originals kept when a document on legal hold was redacted. Unknown: `SDV-HLD-010`. | `SealedOriginalService.list` | `DOCUMENT_ACCESS_REFUSED` on refusal |
| GET | `/api/v1/business/documents/{documentId}/sealed-originals/{sealedId}/viewer` | same | Opens a viewing of a sealed original. | `SealedOriginalService.open` → `DocumentViewerService.sealedMetadata` | `DOCUMENT_VIEW_OPENED` |
| GET | `/api/v1/business/documents/{documentId}/sealed-originals/{sealedId}/viewer/pages/{pageNumber}?scale=&viewingId=` | same | One page of it as a PNG. | `SealedOriginalService.page` → `DocumentViewerService.sealedPage` | `DOCUMENT_PAGE_VIEWED` |

## ControlledDownloadController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/documents/{documentId}/download` | `DOWNLOAD_CURRENT_PDF` + level clearance (Highly Confidential needs an approved grant) | Streams the current PDF as an attachment with a cleaned file name. | `ControlledDownloadService.prepare`, `stream` | `DOCUMENT_DOWNLOADED` / `DOCUMENT_DOWNLOAD_FAILED`; `SENSITIVE_ACCESS_GRANT_USED` |

## DocumentActionController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/documents/{documentId}/tags` | `VIEW_PDF` + level clearance | The document's tags. | `DocumentActionService.tags` | none |
| POST | `/api/v1/business/documents/{documentId}/tags` | `ADD_DOCUMENT_TAG` | Adds a tag. | `DocumentActionService.addTag` | `DOCUMENT_TAG_ADDED` |
| GET | `/api/v1/business/documents/{documentId}/comments` | `VIEW_PDF` + level clearance | The document's comments. | `DocumentActionService.comments` | none |
| POST | `/api/v1/business/documents/{documentId}/comments` | `ADD_DOCUMENT_COMMENT` | Adds a comment. | `DocumentActionService.addComment` | `DOCUMENT_COMMENT_ADDED` |
| POST | `/api/v1/business/documents/{documentId}/print-event` | `PRINT_DOCUMENT` | Records a print and gives a `printId` (print quality pages for 15 minutes). | `DocumentActionService.recordPrint` | `DOCUMENT_PRINTED`; `SENSITIVE_ACCESS_GRANT_USED` for Highly Confidential |
| GET | `/api/v1/business/documents/{documentId}/activity?from=&to=&action=&actorId=&includeViewEvents=&limit=` | `SEARCH_RECORDS` + level clearance | The document's audit events (view events hidden unless asked). | `DocumentActionService.activity` | none |

## CorrectiveRedactionController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/business/documents/{documentId}/redactions` | `PERMANENT_REDACTION` + level clearance | Permanently blacks out regions (reason, `confirmed`, regions). On legal hold: 202 and an approval request instead. | `CorrectiveRedactionService.redact` | `DOCUMENT_PERMANENTLY_REDACTED` / `DOCUMENT_REDACTION_FAILED`; on hold `ACCESS_REQUEST_CREATED` |

## SensitivityLevelController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/business/documents/{documentId}/sensitivity/raise` | `CHANGE_SENSITIVITY_LEVEL` (Stewards); else `SDV-SEN-010` | Raises a document's level at once (level, reason). | `SensitivityLevelService.raiseDocument` | `DOCUMENT_SENSITIVITY_RAISED` |
| POST | `/api/v1/business/documents/{documentId}/sensitivity/lower-request` | same | Asks a Business Admin to lower it. 201. | `SensitivityLevelService.requestLowerDocument` → `AccessRequestService` | `ACCESS_REQUEST_CREATED` |
| POST | `/api/v1/business/records/{recordRef}/sensitivity/raise` | same | Raises a whole record's level. | `SensitivityLevelService.raiseRecord` | `RECORD_SENSITIVITY_RAISED` |
| POST | `/api/v1/business/records/{recordRef}/sensitivity/lower-request` | same | Asks to lower a record's level. 201. | `SensitivityLevelService.requestLowerRecord` → `AccessRequestService` | `ACCESS_REQUEST_CREATED` |
| GET | `/api/v1/business/documents/{documentId}/sensitivity/history` | `CHANGE_SENSITIVITY_LEVEL` or `APPROVE_SENSITIVE_ACCESS`; else `SDV-SEN-018` | A document's level changes with reasons, newest first. | `SensitivityLevelService.documentHistory` | `AUTHORIZATION_DENIED` on refusal |
| GET | `/api/v1/business/records/{recordRef}/sensitivity/history` | same | A record's level changes. | `SensitivityLevelService.recordHistory` | same |

## AccessRequestController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/business/documents/{documentId}/access-requests` | `REQUEST_SENSITIVE_ACCESS` (Restricted Steward); else `SDV-APR-001` | Asks to print or download a Highly Confidential document (`kind`, `reason`). 201. | `AccessRequestService.requestPrintOrDownload` | `ACCESS_REQUEST_CREATED` |
| GET | `/api/v1/business/access-requests` | `CHANGE_SENSITIVITY_LEVEL` (Stewards) or, task 0118 (0117c), `PERMANENT_REDACTION` (whoever may redact: a Business user once a Business admin switches it on, since a held-document redaction is how they ask); else `SDV-APR-015` (audited `AUTHORIZATION_DENIED` on `CHANGE_SENSITIVITY_LEVEL`) | Only the caller's own requests (`requested_by` = the caller, this entity), newest first, at most 100, expiring overdue ones first; no right over anyone else's. Fields: `requestId`, `kind`, `scope`, `status`, `documentId`, `requestedLevel`, `reason`, `requestedAt`, `decidedAt`, `expiresAt`, `usedAt`, `sourceId`, `primaryIdentifier`, `primaryIdentifierLabel`, `declineReason` (task 0114b). `Cache-Control: no-store`. | `AccessRequestService.mine` | none (`ACCESS_REQUEST_EXPIRED` for any it expires) |
| GET | `/api/v1/business/access-requests/read-state` | Task 0125: the same people as the list above (`requireAsker`); else `SDV-APR-015` | The caller's own read state, made on the first call (every decision there counts as read): `{noticedUpTo, viewed: {requestId: state}}`. Nobody reads another person's. `Cache-Control: no-store`. | `RequestReadStateService.state` | none |
| POST | `/api/v1/business/access-requests/read-state` | Task 0125: as above | Body `{viewed: [{requestId, state}], noticedUpTo}` (either or both; at most 100; state `APPROVED`, `DECLINED`, `EXPIRED` or `EXPIRING`; unknown fields refused). Marks the caller's own requests read; `noticedUpTo` only moves forward and never past the server's now. Answers the new state. `SDV-APR-019` (400) for a bad change or a request that isn't the caller's own in this entity (the same answer either way); nothing recorded. | `RequestReadStateService.mark` | none |

## IntakeNoticeController (`WEB/business`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/business/intake-notices` | `CHANGE_SENSITIVITY_LEVEL` (Stewards); else `SDV-INT-001` | The steward's unread intake notices. | `StewardNoticeService.unread` | none |
| POST | `/api/v1/business/intake-notices/read` | same | Marks notices read (`noticeIds`, or all); a bad ID is `SDV-INT-003`. | `StewardNoticeService.markRead` | `STEWARD_NOTICE_READ` |

## ApprovalsController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/access-requests?kind=&requester=` | `APPROVE_SENSITIVE_ACCESS` (Business Admin); else `SDV-APR-005` | Requests waiting for a decision, grouped by record. Task 0114: each carries `requesterLast30Days` (`asked`, `approved`, `declined`, `expired`; counts only), and the list `grantHours` (how long an approved print or download may be used). | `AccessRequestService.pending` | none |
| GET | `/api/v1/admin/access-requests/decided` | same | Recent decisions by every Business Admin (no reasons). | `AccessRequestService.decidedRecently` | none |
| POST | `/api/v1/admin/access-requests/{requestId}/approve` | same | Approves one request (never one's own). | `AccessRequestService.decide` | `ACCESS_REQUEST_APPROVED`; per kind `DOCUMENT_SENSITIVITY_LOWERED`, `RECORD_SENSITIVITY_LOWERED`, `LEGAL_HOLD_RELEASED`; refused `ACCESS_REQUEST_DECISION_REFUSED` |
| POST | `/api/v1/admin/access-requests/{requestId}/decline` | same | Declines one request. Task 0114b: body `{reason}`, 3 to 500 characters (else `SDV-APR-002`), kept for the requester. | `AccessRequestService.decide` | `ACCESS_REQUEST_DECLINED`; refused `ACCESS_REQUEST_DECISION_REFUSED` |
| POST | `/api/v1/admin/access-requests/decisions` | same | Decides many at once (`decision`, `requestIds`; task 0114b: `reason` for `DECLINE`, one for all, else `SDV-APR-002`). | `AccessRequestService.decideMany` | as above, per request |
| POST | `/api/v1/admin/access-requests/{requestId}/end-grant` | same; only the Business Admin who approved it, while the print or download grant is approved, unused and valid (else `SDV-APR-018`) | Task 0110b: ends a grant early. | `SensitiveAccessGrantStore.endEarly` | `SENSITIVE_ACCESS_GRANT_ENDED` |

## ItLookController (`WEB/grants`)

Task 0110b, "Let IT look" (`docs/product/ROLES-AND-ACCESS.md` section 6). Screens: the Business side grants (task 0112/0113, `UI/ItLook.tsx`); IT opens its looks read-only from IT › Status, "Access granted to you and to support" (task 0116, `UI/ItAccess.tsx`).

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/business/documents/{documentId}/it-look` | `VIEW_PDF`, and the document must open for the caller; never Highly Confidential (`SDV-ITL-002`); not an IT Admin, not to oneself, the receiver an IT Admin of this entity (`SDV-ITL-003`) | Lets one IT Admin read the document for 15, 30 or 60 minutes (body `itAdminId`, `minutes`, `reason`; 201; `SDV-ITL-001`, `SDV-ITL-005`). | `ItLookService.grant` | `IT_LOOK_GRANTED`; refused `IT_LOOK_REFUSED` |
| GET | `/api/v1/business/it-look` | `VIEW_PDF` | The caller's looks of the last 30 days (max 100). | `ItLookService.grantedBy` | none |
| POST | `/api/v1/business/it-look/{grantId}/end` | `VIEW_PDF`; the granter only (else `SDV-ITL-004`) | Ends a look now. | `ItLookService.end` | `IT_LOOK_ENDED` |
| GET | `/api/v1/business/it-look/it-admins` | `VIEW_PDF` | The entity's IT Admins to choose from (user IDs with the `IT_ADMIN` list role seen in the last 30 days). | `RoleHolderRepository` | none |
| GET | `/api/v1/it/it-look` | role `IT_ADMIN` (else `SDV-ITL-004`) | Looks given to the caller, last 30 days. | `ItLookService.grantedTo` | none |
| GET | `/api/v1/it/it-look/{grantId}/viewer` | role `IT_ADMIN`; the named receiver while the look is open (`SDV-ITL-004`), level not Highly Confidential now (`SDV-ITL-002`) | Opens the document read-only (pages only). | `ItLookService.open`, `DocumentViewerService.metadata` (with `Opening.clearance`; a quarantined document stays closed) | `IT_LOOK_OPENED`, and the viewer's own opening event |
| GET | `/api/v1/it/it-look/{grantId}/viewer/pages/{pageNumber}?viewingId=` | same | One page as PNG. | `ItLookService.open` (not audited again), `DocumentViewerService.renderPage`; headers from `SecurePdfViewerController` | the page event as for any viewer |

## SupportSessionController (`WEB/grants`)

Task 0110b, support session (`docs/product/ROLES-AND-ACCESS.md` section 6). Screens (task 0116): IT › Status, "Access granted to you and to support" (`UI/ItAccess.tsx`: list, grant, End now), and the Operations session bar (`UI/OpsSession.tsx`, from the status call). Task 0118 (0116b, Q-14 B): the status call carries the reason, and Platform operations ends the session it works in at its own address (the bar's End session); it never grants or extends one (the IT Admin's addresses need `CONFIGURE_TENANT_AUTH`). A session names only the entity, so "its own" is the entity's open session.

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/support-sessions` | `CONFIGURE_TENANT_AUTH` (IT Admin) | The entity's sessions, newest first (max 50). | `SupportSessionService.recent` | none |
| POST | `/api/v1/admin/support-sessions` | same | Opens a session for Platform Operations (body `minutes` 1–240, `reason` 3–500; 201; `SDV-SUP-001`, one open per entity `SDV-SUP-002`). | `SupportSessionService.grant` | `SUPPORT_SESSION_GRANTED` |
| POST | `/api/v1/admin/support-sessions/{sessionId}/end` | same | Ends the open session now (`SDV-SUP-003`). | `SupportSessionService.end` (`BY_IT_ADMIN`) | `SUPPORT_SESSION_ENDED` (`endReason` `ENDED_BY_IT`, `endedBy`, `endedByRole` `IT_ADMIN`) |
| GET | `/api/v1/support-session` | role `PLATFORM_OPERATIONS_ADMIN`, or `CONFIGURE_TENANT_AUTH` | Whether a session is open in the entity: `{open, sessionId, expiresAt, grantedByName, reason}` (task 0118: `reason` added; all null when none is open). | `SupportSessionService.status` | none |
| POST | `/api/v1/support-session/{sessionId}/end` | Task 0118: role `PLATFORM_OPERATIONS_ADMIN` (else 404 `SDV-SUP-003`) and `VIEW_TECHNICAL_FAILURES` through the open session (else 403 `SDV-ROL-006`, audited `AUTHORIZATION_DENIED`) | Platform Operations ends the open session of the entity it works in, now. No body. Another entity's session, or one ended or past its time: 404 `SDV-SUP-003`. Answers the entity's status after the end (`open: false`). | `SupportSessionController.endOwn` › `SupportSessionService.end` (`BY_PLATFORM_OPERATIONS`), then `status` | `SUPPORT_SESSION_USED` (the check), `SUPPORT_SESSION_ENDED` (`endReason` `ENDED_BY_SUPPORT`, `endedBy`, `endedByRole` `PLATFORM_OPERATIONS_ADMIN`) |

## QuarantineReleaseController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/quarantine-releases?after=` | `APPROVE_SENSITIVE_ACCESS` (Business Admin); else `SDV-APR-005` | Whole-incident releases waiting for a decision, 50 a page: `{items, next, total}`; a bad `after` is `SDV-QUA-004`. | `QuarantineService.pendingReleasePage` | none |
| GET | `/api/v1/admin/quarantine-releases/incidents/{incidentId}/documents?after=` | same; only while a release of the incident waits (else `SDV-QUA-010`) | Task 0114: the incident's documents for the decision panel, 50 a page: `{documents, hiddenCount, next}`; each document by primary identifier, level, received date, pages, in force; only levels the approver can open are listed, the rest counted. | `QuarantineService.releaseDocuments` | none (as the exposure report on screen) |
| POST | `/api/v1/admin/quarantine-releases/{requestId}/approve` | same | Approves an incident release. | `QuarantineService.decide` | `QUARANTINE_RELEASE_APPROVED`, `DOCUMENT_QUARANTINE_RELEASED`, `QUARANTINE_INCIDENT_CLOSED` |
| POST | `/api/v1/admin/quarantine-releases/{requestId}/decline` | same | Declines it. Task 0114b: body `{reason}`, 3 to 500 characters (else `SDV-QUA-004`), shown to the person who asked in the incident (`declinedRelease`). | `QuarantineService.decide` | `QUARANTINE_RELEASE_DECLINED` |

## QuarantineController (`WEB/quarantine`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/quarantine/documents` | `QUARANTINE_DOCUMENTS` (Stewards); else `SDV-QUA-002` | Quarantines one document into a new incident (name, reason) or an open one. 201. | `QuarantineService.quarantineDocument` | `QUARANTINE_INCIDENT_CREATED`, `DOCUMENT_QUARANTINED` |
| POST | `/api/v1/quarantine/documents/{documentId}/release` | same | Releases one document (reason). | `QuarantineService.releaseDocument` | `DOCUMENT_QUARANTINE_RELEASED`; `QUARANTINE_INCIDENT_CLOSED` when the last one goes |
| POST | `/api/v1/quarantine/filter/count` | `QUARANTINE_BY_FILTER` (Restricted Steward); else `SDV-QUA-003` | Counts documents a filter matches (received days, sending system, field values). | `QuarantineService.countMatching` | none |
| POST | `/api/v1/quarantine/filter` | same | Quarantines exactly `expectedCount` documents by filter, or nothing. 201. | `QuarantineService.quarantineByFilter` | `QUARANTINE_INCIDENT_CREATED`, `DOCUMENT_QUARANTINED` (rows written in the background) |
| GET | `/api/v1/quarantine/incidents?after=` | `QUARANTINE_DOCUMENTS` | Lists incidents, 50 a page: `{items, next}`; a bad `after` is `SDV-QUA-004`. | `QuarantineService.incidentPage` | none |
| GET | `/api/v1/quarantine/summary` | `QUARANTINE_DOCUMENTS` | Task 0118 (0115b, Q-13): the Quarantine tiles, exact: `{documentsHeld, openIncidents, releaseRequested, releasedLast30Days}`. Only incidents the person may know of (the list's rule), and never a document of a level they can't open; released counted by `closedAt` within 30 days. `no-store`. | `QuarantineService.summary` | none |
| GET | `/api/v1/quarantine/incidents/{incidentId}?after=` | same | One incident with a page of its documents; task 0118: `singleReleasesToday`, the caller's single releases of this incident in the last 24 hours (the count `SDV-QUA-012` checks). | `QuarantineService.incident` | none |
| POST | `/api/v1/quarantine/incidents/{incidentId}/release-request` | same | Asks a Business Admin to release the whole incident. 201. | `QuarantineService.requestIncidentRelease` | `QUARANTINE_RELEASE_REQUESTED` |
| GET | `/api/v1/quarantine/incidents/{incidentId}/exposure?after=` | same | Who opened, printed or downloaded the incident's documents. | `QuarantineService.exposure` | none |
| GET | `/api/v1/quarantine/incidents/{incidentId}/exposure/export` | same | Streams that report as CSV (`X-SDV-Export-Reference`). | `QuarantineService.openExposureExport` | `QUARANTINE_EXPOSURE_EXPORT_STARTED`, `QUARANTINE_EXPOSURE_EXPORTED` |

## LegalHoldController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/legal-holds/documents?identifier=` | `MANAGE_LEGAL_HOLD` (Business Admin); else `SDV-HLD-001` | Finds documents by record identifier to put on hold. | `LegalHoldService.find` | none |
| GET | `/api/v1/admin/legal-holds?after=` | same | Holds in place, newest first, 50 a page (task 0118): `{items, next, total}`; `after` is the `next` of the page before (none: the first page; one Vero didn't give: 400 `SDV-HLD-013`); `next` null on the last page; `total` counts every hold in place. | `LegalHoldService.active` (`holdAfter`, `holdCursor`) | none |
| POST | `/api/v1/admin/legal-holds` | same | Puts a document on hold (`documentId`, `reason`). 201. | `LegalHoldService.place` | `LEGAL_HOLD_PLACED` |
| POST | `/api/v1/admin/legal-holds/{holdId}/release` | same | Asks another Business Admin to release the hold. 202. | `AccessRequestService.requestHoldRelease` | `ACCESS_REQUEST_CREATED` |
| GET | `/api/v1/admin/legal-holds/release-requests` | same | Holds whose release is waiting. | `AccessRequestService.holdReleasesWaiting` | none |

## RestrictionsController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/restrictions` | `VIEW_RESTRICTIONS` (Business Admin); else `SDV-RST-001` | Counts of restricted documents, records, holds and quarantine. | `RestrictionsService.overview` | none |
| GET | `/api/v1/admin/restrictions/records?after=` | same | A page of restricted records (identifiers only). | `RestrictionsService.records` | none |
| GET | `/api/v1/admin/restrictions/level-changes?after=` | same | A page of level changes. | `RestrictionsService.changes` | none |

## AuditReportController (`WEB/admin`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/audit-reports` | `GENERATE_AUDIT_REPORT` (Business Admin, IT Admin); else `SDV-AUD-010` | The register of sealed audit reports. | `SealedAuditReportService.list` | none |
| POST | `/api/v1/audit-reports` | same | Generates and registers a sealed report for days `from`–`to` with optional filters. 201. | `SealedAuditReportService.generate` | `AUDIT_REPORT_GENERATED` |
| GET | `/api/v1/audit-reports/{reportId}/csv` | same | Downloads the sealed CSV (rows, reference and fingerprint headers). | `SealedAuditReportService.csv` | `AUDIT_REPORT_DOWNLOADED` |
| GET | `/api/v1/audit-reports/{reportId}/pdf` | same | Downloads its PDF. | `SealedAuditReportService.pdf` | `AUDIT_REPORT_DOWNLOADED` |
| POST | `/api/v1/audit-reports/verify` | same | Checks a fingerprint against the register. | `SealedAuditReportService.verify` | `AUDIT_REPORT_VERIFIED` |

## ReportsController (`WEB/reports`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/reports/intake?from=&to=&sourceId=` | `VIEW_INTAKE_REPORTS` (Business Admin); else `SDV-RPT-001` | Daily intake report (counts only). | `IntakeReportService.intake` | none |
| GET | `/api/v1/admin/reports/intake/export?from=&to=&sourceId=` | same | Its CSV, one line per document. | `IntakeReportService.export` | `INTAKE_REPORT_EXPORTED` |
| GET | `/api/v1/admin/reports/sensitivity?from=&to=&sourceId=` | same | Sensitivity report (counts only). | `SensitivityReportService.report` | none |
| GET | `/api/v1/admin/reports/sensitivity/export?from=&to=&sourceId=` | same | Its CSV. | `SensitivityReportService.export` | `SENSITIVITY_REPORT_EXPORTED` |
| GET | `/api/v1/admin/reports/storage` | same | Storage and retention report. | `StorageReportService.report` | none |
| GET | `/api/v1/admin/reports/storage/export` | same | Its CSV with reference and fingerprint. | `StorageReportService.export` | `STORAGE_REPORT_EXPORTED` |
| GET | `/api/v1/admin/reports/activity?from=&to=` | same | Activity report (last 7 days by default, up to 92). | `ActivityReportService.report` | none |
| GET | `/api/v1/admin/reports/activity/export?from=&to=` | same | Its CSV with reference and fingerprint. | `ActivityReportService.export` | `ACTIVITY_REPORT_EXPORTED` |

## OperationsController (`WEB/operations`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/operations/capacity-banner` | Signed in (no capability check) | Whether storage space needs a banner. | `OperationsService.capacityBanner` | none |
| GET | `/api/v1/operations/summary` | `VIEW_TECHNICAL_FAILURES` (IT Admin; Platform operations only in a support session) | Health of application, database, key service and storage (task 0125: each `{component, status, message, observedAt, responseTimeMs, lastCheckedAt}`; `responseTimeMs` null when not measured); failure and stuck counts. | `OperationsService.summary` | none |
| GET | `/api/v1/operations/retention-status` | same | State of the retention sweep. | `RetentionSweepMonitor.status` | none |
| GET | `/api/v1/operations/documents/{documentId}` | same | Task 0110b: the technical view of one document of the entity, whatever its level: status, sending system, type, size, pages, dates, attempts and error code, storage volume, quarantined. Never content (no file name, title, identifiers, fields, tags, comments, pages). | `TechnicalDocumentService.view` | `DOCUMENT_TECHNICAL_VIEWED` |
| GET | `/api/v1/operations/audit-events?action=&outcome=&actorType=&actorId=&targetType=&targetId=&correlationId=&from=&to=&limit=&cursor=&recordNumber=&sensitivityLevel=` | same | Searches the audit trail, paged. | `AuditQueryService.search` | `AUDIT_VIEWED` |
| GET | `/api/v1/operations/audit-events/export` (same filters, plus `actions`, `excludeActions`) | same | The filtered audit as CSV. | `AuditQueryService.export` | `AUDIT_EXPORTED` |

## ChecksController (`WEB/operations`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/operations/audit-integrity` | `VIEW_TECHNICAL_FAILURES` | Task 0133: the audit check's last result for the person's entity (`state` NOT_CHECKED/OK/FAILED, `checkedAt`, `full`, `keyed`, `anchorsOn`, `findings` with `finding`, `kind`, `where`). | `AuditIntegrityController.status` › `AuditIntegrityService.status` | none |
| POST | `/api/v1/operations/audit-integrity/check` | same | Check now: a full check; answers like the GET. | `AuditIntegrityService.checkNow` | `AUDIT_INTEGRITY_CHECKED` (and `AUDIT_INTEGRITY_FAILED` once per new finding) |
| GET | `/api/v1/operations/audit-integrity/chain-lock` | `VIEW_TECHNICAL_FAILURES` | Q-26 (a): this Vero's waits for the entity's audit chain lock over the last hour (`sealings`, `medianMs`, `p95Ms`, `longestMs`, `busiestSecond`, `overMinutes`). | `ChainLockWaits.summary` | none |
| POST | `/api/v1/operations/audit-integrity/acknowledge` | `CONFIGURE_TENANT_AUTH` (IT Admin) | Body `finding`, `reason` (1–500): accepts an open finding of the person's entity, such as a database restore (`SDV-AUD-020`). | `AuditIntegrityService.acknowledge` | `AUDIT_INTEGRITY_ACKNOWLEDGED` |
| GET | `/api/v1/operations/checks` | `VIEW_TECHNICAL_FAILURES` | The dependency checks; while not working, each check's code and values, never a sentence (task 0126; words in `checkWords.ts`). | platform-core `DependencyStatus.results` (Vero's checks in `VeroMonitoringConfiguration`) | none |
| GET | `/api/v1/operations/diagnostic-bundle` | same | A zip for support, with key-service settings removed. | platform-core `DiagnosticBundles.write`, `KeyServiceSettingsFilter` | `DIAGNOSTIC_BUNDLE_DOWNLOADED` |

## SystemInfoController (`WEB/system`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/system/info` | Signed in (passes the schema gate); profiles and database state only with `VIEW_TECHNICAL_FAILURES` (task 0110b) | Product code and name, version, status, reference, time. | `DatabaseSchemaCheck.status` | none |

## LicenceController (`WEB/licensing`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/licence` | `CONFIGURE_TENANT_AUTH` (IT Admin, default mapping) or `VIEW_RESTRICTIONS` (Business Admin) | The licence's state, dates, and this entity's use (storage, concurrent and named seats). Never a price. | platform-core `LicenceService.status`, `usage().assess` | none |
| POST | `/api/v1/admin/licence/usage-export?startAgain=` | `CONFIGURE_TENANT_AUTH` | Downloads the usage file for the vendor. | `UsageExports.export` | `USAGE_EXPORTED` |

## NotificationsController (`WEB/notifications`)

Access is by role, not capability: `/it…` needs the `IT_ADMIN` role, `/business…` the `BUSINESS_ADMIN` role; else 403 `SDV-NTF-001`. Notifications switched off, or the entity not set up in identity: 409 `SDV-NTF-007`.

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| GET | `/api/v1/admin/notifications/it` | `IT_ADMIN` | Channels, their health (a failure as its code only, task 0126) and the customer's time zone. | `NotificationSettingsService.channels` | none |
| PUT | `/api/v1/admin/notifications/it` | `IT_ADMIN` | Connects the channels under the install's app address (no address read from the request). | `NotificationSettingsService.connect` | `NOTIFICATION_CHANNELS_CONNECTED` |
| GET | `/api/v1/admin/notifications/it/events` | `IT_ADMIN` | Technical events and their settings. | `NotificationSettingsService.events` | none |
| PUT | `/api/v1/admin/notifications/it/events/{eventId}` | `IT_ADMIN` | Changes one technical event (on/off, frequency, time, email, channels). | `NotificationSettingsService.change` | `NOTIFICATION_SETTING_CHANGED` |
| PUT | `/api/v1/admin/notifications/it/time-zone` | `IT_ADMIN` | Sets the customer's time zone; bad zone `SDV-NTF-006`. | `EntityTimeZones.setCustomerZone` | `TIME_ZONE_CHANGED` (FAILED when refused) |
| GET | `/api/v1/admin/notifications/it/recipients` | `IT_ADMIN` | The IT Admins' recipient list. | `RecipientListService.list` | none |
| POST | `/api/v1/admin/notifications/it/recipients` | `IT_ADMIN` | Adds an IT Admin recipient. 201. | `RecipientListService.add` | `NOTIFICATION_RECIPIENT_ADDED` |
| DELETE | `/api/v1/admin/notifications/it/recipients/{recipientId}` | `IT_ADMIN` | Removes one. 204. | `RecipientListService.remove` | `NOTIFICATION_RECIPIENT_REMOVED` |
| GET | `/api/v1/admin/notifications/business` | `BUSINESS_ADMIN` | The entity's business events, channel names, own and customer time zones. | `NotificationSettingsService.channels`, `events` | none |
| PUT | `/api/v1/admin/notifications/business/events/{eventId}` | `BUSINESS_ADMIN` | Changes one business event. | `NotificationSettingsService.change` | `NOTIFICATION_SETTING_CHANGED` |
| PUT | `/api/v1/admin/notifications/business/time-zone` | `BUSINESS_ADMIN` | Sets or clears the entity's own time zone. | `EntityTimeZones.setEntityZone` | `TIME_ZONE_CHANGED` |
| GET | `/api/v1/admin/notifications/business/recipients` | `BUSINESS_ADMIN` | The entity's recipient lists. | `RecipientListService.list` | none |
| POST | `/api/v1/admin/notifications/business/recipients` | `BUSINESS_ADMIN` | Adds a recipient for a role's list. 201. | `RecipientListService.add` | `NOTIFICATION_RECIPIENT_ADDED` |
| DELETE | `/api/v1/admin/notifications/business/recipients/{recipientId}` | `BUSINESS_ADMIN` | Removes one. 204. | `RecipientListService.remove` | `NOTIFICATION_RECIPIENT_REMOVED` |

## ApprovalLinkController (`WEB/notifications`)

The link token travels in the body, never in the address. Approval links switched off, or entity not in identity: 409 `SDV-NTF-007`; another entity's request: 409 `SDV-NTF-008`.

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| POST | `/api/v1/approval-links/open` | Signed in; without `APPROVE_SENSITIVE_ACCESS` the answer is `REFUSED` (`NOT_AN_APPROVER`) | Shows what an Approve or Decline link is for (`READY`, `ALREADY_DECIDED`, `REFUSED`); decides nothing. | platform-core `Approvals.open`, `AccessRequestService.pending` | refused: `APPROVAL_LINK_USED` (DENIED, via `LinkAudit`) |
| POST | `/api/v1/approval-links/decide` | same, and `APPROVE_SENSITIVE_ACCESS` again before deciding | The confirming click: Vero decides the request. Task 0114b: a Decline link is confirmed with `{token, reason}` (3 to 500 characters, else `SDV-APR-002`). | `AccessRequestService.decide` | as `POST /api/v1/admin/access-requests/{requestId}/approve` / `decline`; `APPROVAL_LINK_USED` |

## SdvErrorController (`WEB/foundation`)

| Method | Path | Roles/capability allowed | What it does | Service it calls | Audit event |
|---|---|---|---|---|---|
| any | `/error` | Open | Vero's one error body for answers that never reached a controller (sign-in refusals `SDV-AUT-001`, `SDV-ROL-006`, other 4xx `SDV-SYS-015`, failures). | `ErrorReplies`, `IntakeRefusals.answered` | `INTAKE_REFUSED` / `INTAKE_FAILED` on intake addresses |

## Actuator and filters that answer paths

Actuator exposure (`backend/sdv-web/src/main/resources/application.yml`): `management.endpoints.web.exposure.include: health,info`; `/actuator/info` without process details; health details `when-authorized` for roles `IT_ADMIN,PLATFORM_OPERATIONS_ADMIN`; probes on; Spring's own `db` check off.

| Method | Path | Who | What answers |
|---|---|---|---|
| GET | `/actuator/health` | Open | Overall health (no Vero readiness parts). |
| GET | `/actuator/health/liveness` | Open | Process alive. |
| GET | `/actuator/health/readiness` | Open | Group `readinessState,databaseSchema,databaseConnection,signInKeys,eraseLogState`; 503 for down, out-of-service, not-ready, busy. `ReadinessBusyAnswer` rewrites a busy answer to `{"status":"BUSY","code":"SDV-SYS-018"}` with `Retry-After`. `EraseGateFilter` answers `OUT_OF_SERVICE` with `SDV-ERS-001` while the erase log stops work. |
| GET | `/actuator/info` | Open | Build information. |
| GET | `/actuator/health/{component}` (for example `/actuator/health/dependencies`, named in `application.yml` and `VeroMonitoringConfiguration`) | Signed in (not in `permitAll`) | One health part; details for IT Admin and Platform operations. |

Filters that answer by themselves (no controller): `SchemaGateFilter` (503 on any non-open path while the schema does not match), `EraseGateFilter` (503 `SDV-ERS-001` on every path except health and `/error`), `RequestBodyLimitFilter` (413 `SDV-SYS-019`), `EntityChoiceFilter` (409 `SDV-AUT-010`), `ActiveTenantFilter` (403 `SDV-AUT-009`), `IntakeRateLimit` (503 `SDV-SYS-018`), `LicenceGate` (`SDV-LIC-001`, `SDV-LIC-002`), the local test sign-in `LocalHeaderAuthenticationFilter` (refuses local headers from another computer, another host name, or through a proxy).

## Count

- 144 controller endpoints in 37 controllers: 143 method mappings plus `/error`.
- Of these, 6 are for sending systems (`/api/v1/ingestion/**`), 2 are open (`GET /api/v1/session/sign-in`, `/error`), the rest need a person's sign-in.
- 4 open actuator addresses (`/actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`, `/actuator/info`), plus signed-in `/actuator/health/{component}`.

## Endpoints no screen calls

Checked by searching `frontend/sdv-ui/src` (non-test files) for each path. Ingestion endpoints are for sending systems and are not listed.

- `GET /api/v1/admin/role-conflicts`
- `GET /api/v1/admin/grant-history`
- `GET /api/v1/admin/foundation/context`
- `GET /api/v1/operations/capacity-banner`
- `GET /api/v1/admin/storage-volumes/{volumeId}`
- `GET /api/v1/admin/storage-volumes/placement-preview`
- `GET /api/v1/admin/ingestion-sources/{sourceId}`
- `PUT /api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}`
- `GET /api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}/history`
- `POST /api/v1/admin/entities/{slotId}/activate`
- the actuator addresses (used by probes, not screens)

## Source files

`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/ApprovalsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/AuditReportController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/EntityActivationController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStartController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStart.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LegalHoldController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/LoginConnectionAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/QuarantineReleaseController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RestrictionsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleCapabilityAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleGovernanceAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/AccessRequestController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/BusinessExperienceController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/ControlledDownloadController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/CorrectiveRedactionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/DocumentActionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/IntakeNoticeController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SealedOriginalController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SecurePdfViewerController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SensitivityLevelController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/config/CorrelationIdFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/erase/EraseGateFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/fields/CaseFieldController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RequestBodyLimitFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/RetentionPolicyController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/SdvErrorController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/DocumentIntakeController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/IntakeRateLimit.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/StorageAdminController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/SubmissionController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceGate.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicensedIntake.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicensingWebConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/SeatMeter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroMonitoringConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/ApprovalLinkController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/LinkAudit.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/RoleHolderFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/ChecksController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/operations/OperationsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/quarantine/QuarantineController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/reports/ReportsController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/ReadinessBusyAnswer.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaGateFilter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/BrowserSignInController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionCapabilitiesController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionEntitiesController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/system/SystemInfoController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/grants/ItLookController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/grants/SupportSessionController.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/config/SecurityConfiguration.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/ActiveTenantFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/AuthorizationService.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/CapabilityDenied.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/EntityChoiceFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/auth/LocalSignInFilter.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/Capability.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/RoleCapabilities.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/SdvAccessRules.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/SdvRole.java`
`backend/sdv-local/src/main/java/com/sdv/platform/security/auth/LocalHeaderAuthenticationFilter.java`
`backend/sdv-web/src/main/resources/application.yml`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:51` | unused | `GET /api/v1/admin/foundation/context` has no capability check, no screen calls it, and it reports default capabilities from `RoleCapabilities` instead of the entity's overrides that `GET /api/v1/session` gives. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/operations/OperationsController.java:45` | unused | `GET /api/v1/operations/capacity-banner` is open to any signed-in person without a capability check, and no screen calls it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleGovernanceAdminController.java:50` | unused | `GET /api/v1/admin/role-conflicts` (IT Admin) has no screen calling it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleGovernanceAdminController.java:61` | unused | `GET /api/v1/admin/grant-history` (Business Admin) has no screen calling it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/StorageAdminController.java:56` | unused | `GET /api/v1/admin/storage-volumes/{volumeId}` has no screen calling it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/ingestion/StorageAdminController.java:68` | unused | `GET /api/v1/admin/storage-volumes/placement-preview` has no screen calling it (only `docs/api/error-codes.md` names it). Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:89` | unused | `GET /api/v1/admin/ingestion-sources/{sourceId}` has no screen calling it; the screens use the list. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:169` | later | `PUT …/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}` does what the two split addresses (`source-fields/{fieldKey}` for IT, `metadata-sources/{sourceId}/fields/{fieldKey}` for the Business Admin) do, and no screen calls it. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/foundation/FoundationAdminController.java:178` | unused | `GET …/metadata-fields/{fieldKey}/history` has no screen calling it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/EntityActivationController.java:31` | unused | `POST /api/v1/admin/entities/{slotId}/activate` says "the screen is a later UI task" and no screen calls it; only `/api/v1/first-start/activate` is used. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/notifications/NotificationsController.java:269` | later | Access is checked by role name (`IT_ADMIN`, `BUSINESS_ADMIN`), not by capability through `AuthorizationService`, so a refusal writes no `AUTHORIZATION_DENIED` event, unlike the other admin addresses. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceController.java:59` | fixed | Mixes a static `RoleCapabilities.has(…, CONFIGURE_TENANT_AUTH)` (ignores entity overrides, no audit) with `authorization.require(…, VIEW_RESTRICTIONS)`, so a refused person is audited as lacking `VIEW_RESTRICTIONS`, not the licence view. `authorization.requireAny(person, CONFIGURE_TENANT_AUTH, VIEW_RESTRICTIONS)`: one refusal event naming both (`anyOf`), read as "tried to change the sign-in settings or see the Restrictions page"; SDV-ROL-006 names both. Who gets in is unchanged (neither capability can be overridden per entity) (RequireAnyCapabilityTest, CapabilityWordsTest, auditWords.test.ts). |
| `backend/sdv-security/src/main/java/com/sdv/platform/security/auth/ActiveTenantFilter.java:21` | fixed | The comment says system information has no sign-in, but `/api/v1/system/info` is not in `permitAll` and `SystemInfoController` requires a person (task 0071). **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/business/SealedOriginalController.java:22` | fixed | Says "Restricted Stewards only", but the controller checks only `VIEW_PDF`; the restriction is in `DocumentAccessGuard.requireSealedOpenable`, so the refusal is `DOCUMENT_ACCESS_REFUSED`, not a capability refusal. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/legalhold/LegalHoldService.java:142` | unused | `LegalHoldService.release` (direct release) is called only by `LegalHoldPostgresTest`; the HTTP address goes through `AccessRequestService.requestHoldRelease` and a second Business Admin. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/business/AccessRequestController.java:62` | later | "Steward" is tested through `CHANGE_SENSITIVITY_LEVEL` here and in `IntakeNoticeController.java:84`, so a future override of that capability would also change who sees requests and intake notices. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RoleCapabilityAdminController.java:49` | fixed | **Fixed in task 0107 item 2** for this controller (`SDV-ROL-007`); **task 0131:** `StorageAdminController` answers `SDV-STO-005` and `CaseFieldController` `SDV-FLD-001`. Was: A body without `roles`, or an unknown role name (line 99), throws `IllegalArgumentException`, which `FoundationExceptionHandler` answers as a generic 400 `BAD_REQUEST` with no `SDV-` code; the same happens at `StorageAdminController.java:50` and `CaseFieldController.java:48`. |
