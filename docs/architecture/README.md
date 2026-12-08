# Vero functionality maps

Checked against `772ddd6`.

## Purpose and audience

(Owner, 2026-12-06.) These maps are working documents for development, and they save tokens. A coding session reads the map of the area to understand the logic and works from it. It opens the code (or other docs) only for the lines it changes, or when the map leaves a doubt.

So each map must be precise and complete enough to work from: every rule, limit, state, transaction boundary, audit event and error code, with its file:line.

Audience: AI coding sessions and technically advanced team members, not business readers.

Every change to the code updates its map in the same change. A map found wrong is corrected in the same change.

**Rule: read the map before changing that area; update the map in the same change.** A fix or a new feature that leaves its map out of date is not finished. Run `pwsh ./scripts/Test-SDV-MapCoverage.ps1` after adding or moving a source file: every backend `.java` file under `src/main/java` and every non-test file under `frontend/sdv-ui/src` must be named in at least one map.

The script proves only that every source file path is named in some map; it does not prove a map is right. Maps are confirmed by review, and each map's "Checked against" line says which commit it describes.

## What Vero is

Vero (Secure Document Vault, SDV) keeps redacted documents that other systems send it.
Authorised people search for records, open the documents and see who did what.
Stewards can correct a document permanently (redaction), and administrators control holds, keeping periods and erasing.
The actions listed in [AUDIT-MAP.md](AUDIT-MAP.md) are written to an audit trail whose rows the application can add but not change or remove (see that map for what the database guarantees and what it doesn't).
Vero runs for one or more entities (tenants), each under a licence.

## The requirement for roles and access

[`docs/product/ROLES-AND-ACCESS.md`](../product/ROLES-AND-ACCESS.md) (owner decisions of 2026-12-07, task 0109) is the requirement for who may do what. The code and [SECURITY-MAP.md](SECURITY-MAP.md) follow it; where they differ, the code is not yet changed (task 0110). The maps describe the code as it is.

## The maps

| Map | What it covers |
|---|---|
| [INGESTION-MAP.md](INGESTION-MAP.md) | How documents arrive: sending systems (sources), submissions, integrations, unknown senders, intake limits |
| [QUARANTINE-MAP.md](QUARANTINE-MAP.md) | Documents held back on arrival and their release |
| [DOCUMENTS-STORAGE-MAP.md](DOCUMENTS-STORAGE-MAP.md) | Storage volumes, encryption through the Vault key service, download, viewer, PDF, sealed original, comments and tags |
| [RECORDS-SEARCH-MAP.md](RECORDS-SEARCH-MAP.md) | Records, fields, quick search, search fields, record references, the workspace |
| [SENSITIVITY-REDACTION-MAP.md](SENSITIVITY-REDACTION-MAP.md) | Sensitivity, redaction (also under legal hold), restrictions, separation of duties |
| [APPROVALS-MAP.md](APPROVALS-MAP.md) | Approvals, access requests and approval links |
| [HOLDS-RETENTION-ERASE-MAP.md](HOLDS-RETENTION-ERASE-MAP.md) | Legal holds, keeping periods (retention), erase and the erase log |
| [NOTIFICATIONS-MAP.md](NOTIFICATIONS-MAP.md) | Notifications, recipient lists, steward notices |
| [AUDIT-MAP.md](AUDIT-MAP.md) | The audit trail, page-view audit, audit reports, every audit event name |
| [REPORTS-GOVERNANCE-MAP.md](REPORTS-GOVERNANCE-MAP.md) | Activity, intake, sensitivity and storage reports; governance |
| [SECURITY-MAP.md](SECURITY-MAP.md) | Roles and capabilities, sign-in (browser, local header, enterprise token), role holders, first start |
| [ENTITIES-LICENSING-MAP.md](ENTITIES-LICENSING-MAP.md) | Entities (tenants), entity activation, licence and seats |
| [OPERATIONS-MAP.md](OPERATIONS-MAP.md) | Health, checks, problems, operations screen, usage reporting, version, error codes |
| [SETUP-INSTALL-MAP.md](SETUP-INSTALL-MAP.md) | Setup, the schema gate and changesets, install and package scripts, backup and restore |
| [LOCAL-DEV-MAP.md](LOCAL-DEV-MAP.md) | Local scripts: start, stop, owner test, seed, build, checks; macOS and Windows |
| [SCREENS-MAP.md](SCREENS-MAP.md) | Every screen: who sees it, what it shows, what it calls, empty/error/loading states. The approved v2 design they move to: [`docs/design/vero-v2/SPEC.md`](../design/vero-v2/SPEC.md) and its `boards/` (tasks 0111–0117) |
| [API-MAP.md](API-MAP.md) | Every HTTP endpoint: method, path, roles, service, audit event |
| [DATA-MAP.md](DATA-MAP.md) | Every table from changesets 001 to 054 |

## How the modules fit together

| Module | Holds | Depends on |
|---|---|---|
| `backend/sdv-domain` | Plain domain types: documents, sources, submissions, metadata, tenants, identity, error codes (`SdvErrorCode`) | nothing |
| `backend/sdv-application` | The services (business rules) and the `port` interfaces they need | `sdv-domain` |
| `backend/sdv-persistence` | JDBC repositories that implement the ports on PostgreSQL | `sdv-application`, platform-core identity and fields |
| `backend/sdv-security` | Roles, capabilities, access rules, sign-in (OIDC browser sign-in, enterprise token), separation of duties | `sdv-application`, platform-core identity |
| `backend/sdv-storage` | Local file storage volumes | `sdv-application` |
| `backend/sdv-audit` | The audit event writer | `sdv-application` |
| `backend/sdv-local` | The local-header sign-in used only for local development (runtime only; left out of the release jar) | `sdv-security` |
| `backend/sdv-web` | The Spring Boot application: controllers, filters, schema gate, startup checks, monitoring, licensing, notifications, erase; the changesets in `src/main/resources/db/changelog` | all modules above; platform-core errors, monitoring, crypto, licensing, erase log, notifications, integration |
| `backend/sdv-setup` | Setup files and the setup plan test (test code only, uses platform-core setup) | platform-core setup |
| `backend/licence-build` | Public licence keys built into the jar (release and development folders) | none |
| `frontend/sdv-ui` | The React screens (R7 design in `src/r7`), talking to the backend over `/api` | backend API |

platform-core 1.3.0 (`platform.core.version` in `backend/pom.xml`) is a library dependency. Vero never changes platform-core; problems with it go to `~/dev/sdv/queue/PLATFORM-ISSUES.md`.

Module marker classes: `backend/sdv-domain/src/main/java/com/sdv/platform/domain/DomainModule.java`, `backend/sdv-application/src/main/java/com/sdv/platform/application/ApplicationModule.java`, `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/PersistenceModule.java`, `backend/sdv-security/src/main/java/com/sdv/platform/security/SecurityModule.java`; the application starts in `backend/sdv-web/src/main/java/com/sdv/platform/web/SdvApplication.java`.

## Request path

1. **Browser:** a screen in `frontend/sdv-ui/src/r7` (see [SCREENS-MAP.md](SCREENS-MAP.md)) calls the backend through `liveApi.ts` / `api.ts`.
2. **Filters:** correlation id, request size limit, schema gate (refuses while the database schema is not ready), sign-in (browser session, enterprise token, or the local header in development) and the access rules in `sdv-security`.
3. **Controller** in `sdv-web` (see [API-MAP.md](API-MAP.md)) checks who is asking and calls a service. The usual pattern for protected business and admin controllers is `SecurityContextFacade.requirePrincipal()` then `AuthorizationService.require(principal, Capability.X)`; sending systems use `requireIngestionSourcePrincipal()`. The controllers with their own checks are listed in [API-MAP.md](API-MAP.md), "How access is decided", step 5.
4. **Service** in `sdv-application` applies the business rules (holds, sensitivity, restrictions, separation of duties).
5. **Ports:** JDBC repositories in `sdv-persistence` (PostgreSQL, see [DATA-MAP.md](DATA-MAP.md)); storage volumes in `sdv-storage`; encryption keys in Vault's transit engine through platform-core crypto.
6. **Audit:** the service or controller writes an audit event (see [AUDIT-MAP.md](AUDIT-MAP.md)); errors come back as coded replies (`SDV-…`, see [OPERATIONS-MAP.md](OPERATIONS-MAP.md)).
