# Entities, tenants and licensing map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

An entity is one part of the customer's organization with its own records, rules and reports; nothing is shared between entities. The installer's setup loads the entity places ("slots", `ENT-…`) and the licence; Vero activates them. The IT Admin activates the first entity once, on the first-start screen, with the licence file; a Business Admin of a slot activates each later one. The licence decides one thing only: whether Vero takes new documents. Vero also counts storage and seats for the licence, but never stops anything because of a count.

## Who uses it

- **IT Admin**: first-start screen (activate the first entity); licence view and **Export usage** under IT › About.
- **Business Admin**: activates later entities (API only, no screen); Business administration › Licence (read only).
- **Everyone signed in**: entity chooser and the entity switch in the account menu.
- **Sending systems**: refused with `SDV-LIC-001`/`SDV-LIC-002` while the licence does not allow intake.

Screens (frontend):

- `frontend/sdv-ui/src/r7/EntityChoice.tsx`: entity chooser, first-start form, "no entity activated yet" message, switch.
- `frontend/sdv-ui/src/r7/firstStartWords.ts`: form checks (name up to 120 characters, licence file up to 200 000 characters) and refusal words.
- `frontend/sdv-ui/src/r7/Licence.tsx` and `licenceWords.ts`: licence state, dates, this entity's use this month, usage file (IT only); the server's `clockMessage` is not shown, Vero's own sentence is (task 0116). Shown in `Governance.tsx` (tab `licence`, Business Admin) and `About.tsx` (IT).
- `frontend/sdv-ui/src/r7/TenantAdmin.tsx`: the IT area frame and its tabs (Storage, Sign-in, Integrations, Notifications, Problems, Audit report, About); it holds no entity logic itself.
- `frontend/sdv-ui/src/r7/topbar/AccountMenu.tsx`: entity switch (see SECURITY-MAP).

## Words

- **Customer** (`TEN-…`, platform-core `idn_entity.tenant_id`): the organization that bought the licence.
- **Slot** (`ENT-…`, `idn_entity.slot_id`): a place for one entity, loaded by setup as `NOT_ACTIVATED`.
- **Entity** (`tenants` row in Vero, same UUID as the slot's entity UUID, `EntityUuid.fromSlotId`): an activated slot. Vero's table is still called `tenants`; Java names say "tenant" (`Tenant`, `TenantRepository`).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Shows the first-start slots this person may activate (IT Admin of a slot, while no entity is ACTIVE) | WEB/admin/FirstStartController.open; FirstStart.open; `EntityChoice.tsx` FirstStartOrWait | GET `/api/v1/first-start` (404 once any entity is ACTIVE) | `idn_entity`, `idn_group_grant`, `idn_login_connection` (PER/identity/PlatformIdentityReads.anyEntityActive, notActivatedSlotsGranting) | – |
| Activates the first entity with its name and the install's licence file, under one install-wide lock | FirstStartController.activate; FirstStart.activate (Postgres advisory lock `FirstStartController.Wiring.postgresLock`); platform-core `SlotActivation`; `EntityChoice.tsx` FirstStartForm | POST `/api/v1/first-start/activate` `{slotId, name, licence}` | `idn_entity` (platform-core), `tenants` (insert), `first_start_attempts` (emptied), `audit_events` | `ENTITY_ACTIVATED` (`firstStart: true`); earlier refusals copied in as `FIRST_START_REFUSED` (DENIED) |
| Keeps refused first-start attempts until there is an entity to audit them in | FirstStart.refuse; WEB/admin/JdbcFirstStartAttempts.add/takeAll | – | `first_start_attempts` | WARN log line; later `FIRST_START_REFUSED` |
| Business Admin activates a later entity slot; repairs a missing Vero row of a slot activated earlier | WEB/admin/EntityActivationController.activate | POST `/api/v1/admin/entities/{slotId}/activate` `{name}` | `idn_entity`, `tenants` | `ENTITY_ACTIVATED` (`completedEarlierActivation`) |
| Makes Vero's row for a newly activated entity (never changes an existing row) | APP/port/TenantRepository.createEntity (implemented in `JdbcFoundationRepository`, other map) | – | `tenants` | – |
| Lists the person's entities and records a switch | WEB/security/SessionEntitiesController (SECURITY-MAP); `EntityChoice.tsx` useSessionEntities, switchEntity | GET `/api/v1/session/entities`, POST `/api/v1/session/entity-switch` | `tenants` | `ENTITY_SWITCHED` |
| Refuses every signed-in request of an entity that is not `ACTIVE` | SEC/auth/ActiveTenantFilter; APP/access/ActiveTenantCache | all protected addresses | `tenants.status` | – |
| Shows the licence and this entity's use this month (IT Admin or Business Admin; never a price) | WEB/licensing/LicenceController.licence; `Licence.tsx`, `licenceWords.ts` | GET `/api/v1/admin/licence` | platform-core licence store and ledger (table names not in Vero code); `idn_entity` | – |
| Exports the usage file for the vendor (finished months since the last file; numbers only) | LicenceController.export (`CONFIGURE_TENANT_AUTH`); WEB/licensing/UsageExports.export; `Licence.tsx` UsageFile | POST `/api/v1/admin/licence/usage-export?startAgain=` | `usage_export_anchor` (table locked exclusively), `audit_events` (last `USAGE_EXPORTED` read), ledger | `USAGE_EXPORTED` (`anchor`, `startedAgain`) |
| Stops new documents while the licence does not allow intake | WEB/licensing/LicenceGate (interceptor on `/api/v1/ingestion/**`, methods marked `@LicensedIntake` in `DocumentIntakeController` and `SubmissionController`); IntakeStopped; answer 503 in `ErrorReplies` | intake addresses | – | – |
| Counts people for the seat counts (in memory): active in last 15 minutes (daily peak); steward or admin roles this month | WEB/licensing/SeatMeter (interceptor on `/api/**`) | all `/api/**` | – | – |
| Shares who was active lately with every Vero of the database and counts concurrent seats across instances, each person once (task 0108); the day's peak is the highest of this Vero's own peak, the people active now across instances and what was written today | WEB/licensing/ActiveSeats (record, count, deleteBefore); UsageJob.shareActive, acrossInstances, combined | – | `usage_active_seats` | – |
| Stores this month's named seats as keyed hashes (HMAC with the customer's key in the key service), current and previous month only | WEB/licensing/NamedSeats | – | `usage_named_seats` | – |
| Writes usage into the licence ledger: storage once a day (whole GB, rounded up), seats when a count grew; on stop too | WEB/licensing/UsageJob.run (scheduled), writeNamed (`@PreDestroy`) | – | `documents` (sum of `content_size_bytes`, `status = 'AVAILABLE'`), `usage_named_seats`, ledger | – |
| Keeps the licence out of the overall health address (it is one of the checks instead) | WEB/licensing/LicensingWebConfiguration.licenceNotInTheOverallHealth | `/actuator/health` | – | – |
| Licence keys of this build; read-only licence for slot activation; development-licence check for http login systems | WEB/security/VeroLicenceBuild; PlatformIdentityConfiguration.licensedSlots, developmentLicence, readOnlyLicence (used by `DemoStep`) | – | platform-core licence store (read only) | – |
| Entity data shape | DOM/tenant/Tenant, TenantStatus (`ACTIVE`, `SUSPENDED`), TenantGuardrails (intake and storage limits, defaults) | – | `tenants` | – |

## Rules and limits

| Rule | Code / answer | Enforced in |
|---|---|---|
| First start only while no entity of the install is ACTIVE; after that both addresses answer 404 for everyone, except (task 0107) to an IT Admin of a slot whose activation committed in platform-core but whose Vero part did not (platform ACTIVE, no `tenants` row): `open` lists that slot and `activate` completes it, `ALREADY_ACTIVATED` accepted. Vero's part (`createEntity`, copied refusals, `ENTITY_ACTIVATED` with `completed: true` on repair) is one transaction | 404 | WEB/admin/FirstStart.open/activate (`Gone`); FirstStartController.nothingHere |
| First start only for a person signed in without an entity (`EntityChoicePrincipal`) with an OIDC sign-in; anyone else gets 404 | 404 / 401 `SDV-AUT-001` | FirstStartController.person |
| The person's IT Admin slots are read fresh from the grants at the request, not from the sign-in | – | FirstStartController.person (`lookups.firstStartSlots`) |
| Slot must be a slot ID and one the person is IT Admin of | 403 `SDV-ENT-002` (attempt kept as `NOT_IT_ADMIN`) | FirstStart.activate |
| Licence file must be present, at most 200 000 characters, verify with this build's keys for the stored customer, have the stored licence's ID and a version not older, and list the slot | 409 `SDV-ENT-001` (attempt kept as `LICENCE_MALFORMED`, `LICENCE_MISSING`, `LICENCE_NOT_THIS_INSTALL`, `LICENCE_SLOT_NOT_LISTED` or platform-core's code) | FirstStart.licenceProblem |
| platform-core refuses the activation (not in licence, already activated, name not usable) | 409 `SDV-ENT-001` with platform-core's sentence | FirstStart.activate; EntityActivationController.activate |
| Of two first starts at once, one wins (Postgres advisory lock `0x5644525f46495253`) | – | FirstStartController.Wiring.postgresLock |
| `first_start_attempts`: UPDATE and TRUNCATE always refused; DELETE refused while no entity is ACTIVE | `SDV-AUD-017` (database trigger) | changeset `052-first-start-attempts.sql` |
| Later entity: only a person whose groups give Business Admin on that slot (local sign-in: any Business Admin) | 403 `SDV-ENT-002` | EntityActivationController.activate / notAllowed |
| A person with no chosen entity may only list entities, activate a slot, or use first start | 409 `SDV-AUT-010` | SEC/auth/EntityChoiceFilter |
| Entity unknown or `SUSPENDED` | 403 `SDV-AUT-009` | SEC/auth/ActiveTenantFilter |
| Licence view: IT Admin (`CONFIGURE_TENANT_AUTH`) or else `VIEW_RESTRICTIONS` (Business Admin) | 403 `SDV-ROL-006` | WEB/licensing/LicenceController.licence |
| Usage export: IT Admin only | 403 `SDV-ROL-006` | LicenceController.export |
| Usage export anchor missing or not the last audited export, without "start again" | 409 `SDV-LIC-003` | UsageExports.export |
| No finished month to export yet | 400 `SDV-LIC-004` | UsageExports.export |
| Licence does not allow intake | 503 `SDV-LIC-001`, nothing stored | WEB/licensing/LicenceGate; IntakeStopped |
| Licence cannot be checked | 503 `SDV-LIC-002`, nothing stored | LicenceGate |
| Going over an allowance stops nothing; only counts are recorded | – | SeatMeter; UsageJob |
| Named seats: steward and admin roles only (`DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN`, `IT_ADMIN`, `PLATFORM_OPERATIONS_ADMIN`); sending systems are not people; nothing counted without a key service and customer ID | – | SeatMeter.NAMED; NamedSeats.usable |
| A build without licence keys trusts no licence: activation refused (`NO_LICENCE`), Vero still starts; keys present but wrong stop the start | `SDV-SYS-005` | PlatformIdentityConfiguration.licensedSlots; VeroLicenceBuild.load |
| A development build logs a warning that it trusts the demo licence | – | PlatformIdentityConfiguration.licensedSlots |
| Entity name in the browser form: required, at most 120 characters; licence file required, at most 200 000 characters | form message | `frontend/sdv-ui/src/r7/firstStartWords.ts` |
| `tenants` limits: `max_pdf_bytes` default 262144000, `max_pages_per_pdf` 2000, `max_documents_per_submission` 100, `max_aggregate_submission_bytes` 2147483648, `incomplete_attention_hours` 24, `storage_warning_percent` 90, `storage_stop_write_percent` 95 (> warning) | database checks | changeset `001-foundation-core.sql`; mirrored in DOM/tenant/TenantGuardrails.defaults |

## Settings

| Setting (env var) | Default | Effect |
|---|---|---|
| `platform.licensing.product-code` | `SDV` | Vero's product in the licence |
| `platform.licensing.tenant-id` (`SDV_CUSTOMER_ID`) | empty; local profile `TEN-VERO-DEMO-0001` | The customer ID; setup writes it to the file below |
| `spring.config.import` `SDV_TENANT_FILE` | `./platform-tenant.properties` | File setup writes the customer ID into |
| `sdv.licensing.usage-initial-delay-ms` | `60000` | First usage run after start |
| `sdv.licensing.usage-delay-ms` | `300000` | Pause between usage runs |
| `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`) | `30` (0 to 60) | How quickly a suspended entity is refused |
| `sdv.identity.trusted-keys-file` (`SDV_TRUSTED_KEYS_FILE`) | empty | Removed; set, it stops the start |
| Licence keys | inside the build (`backend/licence-build`) | Which licences this build trusts |
| Fixed in code | seat activity window 15 minutes; first-start licence text 200 000 characters; named seats kept 2 months | – |

## Tests

Backend: `ActiveSeatsPostgresTest` and `UsageSeatPeakTest` (task 0108, seats across instances), `FirstStartTest`, `FirstStartControllerTest`, `FirstStartLockPostgresTest`, `EntityEndpointsTest`, `EntityChoiceFilterTest`, `ActiveTenantCacheTest`, `PlatformIdentityPostgresTest`, `LicensingTest` (licence states, intake gate, seats, ledger), `NamedSeatsPostgresTest`, `UsageExportPostgresTest`, `IngestionContractTest`, `IntakeCodesTest`.

Frontend: `frontend/sdv-ui/src/r7/firstStartWords.test.ts`, `frontend/sdv-ui/src/r7/licenceWords.test.ts`.

## Source files

`backend/sdv-domain/src/main/java/com/sdv/platform/domain/tenant/Tenant.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/tenant/TenantGuardrails.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/tenant/TenantStatus.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/TenantRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/IntakeStopped.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceGate.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicensedIntake.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicensingWebConfiguration.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/NamedSeats.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/ActiveSeats.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/SeatMeter.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/UsageExports.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/UsageJob.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/EntityActivationController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStart.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStartController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/JdbcFirstStartAttempts.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/VeroLicenceBuild.java` (also security)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/PlatformIdentityConfiguration.java` (also security)
`backend/sdv-web/src/main/java/com/sdv/platform/web/security/SessionEntitiesController.java` (also security)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/identity/PlatformIdentityReads.java` (also security)
`frontend/sdv-ui/src/r7/EntityChoice.tsx`
`frontend/sdv-ui/src/r7/firstStartWords.ts`
`frontend/sdv-ui/src/r7/TenantAdmin.tsx`
`frontend/sdv-ui/src/r7/Licence.tsx`
`frontend/sdv-ui/src/r7/licenceWords.ts`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/tenant/TenantStatus.java:5` | later | `SUSPENDED` is checked everywhere (`SDV-AUT-009`), but no code in Vero sets a `tenants` row to `SUSPENDED` (only `JdbcRetentionRepository` updates `tenants`, for retention), so suspension happens only by a manual database change; no guide says how. **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/EntityChoice.tsx:72` | later | The screen tells a Business Admin "you can activate ENT-…", but no screen calls `POST /api/v1/admin/entities/{slotId}/activate` (`EntityActivationController.java:32` says "the screen is a later UI task"); SETUP.md documents a raw API call instead. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/admin/FirstStart.java:134` | partly fixed | **Fixed in task 0107 item 3 for the first-start screen:** Vero's part (`createEntity`, the copied refusals, the audit) is one transaction, and after a failure the IT Admin can open first start again for that slot (`FirstStart.open` lists unfinished slots: platform ACTIVE, no `tenants` row) and `activate` completes it (`ALREADY_ACTIVATED` accepted; the audit gets `completed: true`). Still open: `EntityActivationController`. Was: `createEntity` and the audit transaction run after platform-core's activation has already committed, so if the audit write fails the entity is ACTIVE with no `ENTITY_ACTIVATED` event and the kept refusals are not copied (they can then be deleted, as an entity is ACTIVE); the same order is in `EntityActivationController.java:99`, whose repair path restores only a missing `tenants` row, not a missing audit event. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceController.java:59` | fixed | The licence view checks IT Admin with the static `RoleCapabilities.has` instead of `AuthorizationService`, and a refused person is audited as missing `VIEW_RESTRICTIONS`, which hides the real rule ("IT Admin or Business Admin"). `authorization.requireAny(person, CONFIGURE_TENANT_AUTH, VIEW_RESTRICTIONS)`: one refusal event naming both (`anyOf`), read as "tried to change the sign-in settings or see the Restrictions page"; SDV-ROL-006 names both. Who gets in is unchanged (neither capability can be overridden per entity) (RequireAnyCapabilityTest, CapabilityWordsTest, auditWords.test.ts). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/LicenceController.java:33` | fixed | No test class references `LicenceController` (`GET /api/v1/admin/licence`, `POST …/usage-export` role checks are untested at the controller). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/Licence.tsx:56` | fixed | The saved usage file is named after the current month (`vero-usage-YYYY-MM.json`), ignoring the server's `Content-Disposition` name `vero-usage-<from>-to-<to>.json`, although the file holds earlier finished months. `usageExport` reads the server's `Content-Disposition` name through `contentNamedBinary`/`filenameFrom` in api.ts; the month name is only the fallback. `filenameFrom` now refuses a name that starts with a dot (apiFilename.test.ts). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/SeatMeter.java:35` | fixed | **Fixed in task 0108 item 1:** `ActiveSeats` and `usage_active_seats` (changeset 054) count across instances; without a key service each Vero still counts its own. Was: Concurrent-seat counts live in each Vero process's memory and `UsageJob` writes each process's own daily peak, so with several Vero instances on one database the concurrent seats are under-counted (named seats are shared through `usage_named_seats`). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/UsageExports.java:29` | fixed | The comment says anchor rows "are only added", but line 76 deletes all of them on "start again". **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/security/PlatformIdentityConfiguration.java:209` | fixed | Comment "Licensing is not on: nothing is ever counted" is stale (licensing is on); `NO_USAGE` now serves only `readOnlyLicence`, used by `DemoStep`. **Fixed in task 0132.** |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/tenant/TenantGuardrails.java:13` | fixed | `defaults()` repeats the column defaults of `001-foundation-core.sql:9-15` and is used only by tests, so the two can drift. **Fixed in task 0132.** |
