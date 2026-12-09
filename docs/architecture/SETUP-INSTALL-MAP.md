# Setup and install map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

This area takes Vero from a built package to a running installation at a customer. The database team runs the schema
step, which applies Vero's changesets and platform-core's own runs; Vero itself never changes the database and refuses
to serve until the schema matches. IT then runs the setup command (platform-core's setup for product `SDV`) to load the
licence, customer, entities, sign-in connection and role grants. The package script builds the folder and zip a
customer receives; the licence-build folder decides which licence keys a build trusts; the runbooks cover clean
install, release readiness, backup and restore.

## Who uses it

| Who | What they run or read |
|---|---|
| Customer database team (database owner credentials) | `Update-SDV-Schema.ps1` / `update-sdv-schema.sh` (`status`, `sql`, `update`) |
| Customer IT | `setup.ps1` / `setup.cmd` / `setup.sh` (`plan`, `apply`); `docs/install/SETUP.md`; `docs/guides/it-admin-guide.md`; `docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md`; `docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md` |
| Key-service administrator | `Setup-SDV-VaultTransit.ps1` (the `vero-transit` mount, policies, AppRole and login file) |
| Owner (Kr) | `New-SDV-Package.ps1`, `New-SDV-Licence.ps1`, `New-SDV-ReleaseLicenceKey.ps1`, `docs/operations/SDV_OWNER_RUNBOOK.md` |
| Developers | `DemoStep` (through the local scripts), `Build-SDV-All.ps1 -Release` |
| Probes and screens | the schema state in `/actuator/health/readiness` and in `GET /api/v1/system/info` (technical roles) |

There are no Vero screens for setup. While the schema does not match, the screens get 503 from every endpoint except
health and system info (see the operations map).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Schema step: list pending changesets, write their SQL to a new file, or apply them; refuse a newer database | `WEB/schema/SchemaStep.main`, `run`; scripts `Update-SDV-Schema.ps1`, `update-sdv-schema.sh` (PropertiesLauncher, `-Dloader.main`) | none (command line) | all Vero tables; `databasechangelog`, `databasechangeloglock` | none |
| Apply platform-core's own schema runs (identity, licensing, fields, erase log, notifications), each with its own history table | `WEB/schema/PlatformSchemaRuns.migrate` (Flyway with baseline); list in `SchemaVersion.PLATFORM_RUNS` | none | platform-core tables and their history tables (for example `notif_schema_history`) | none |
| Take write rights away from the app user on platform-core's guard tables after an update | `SchemaStep.narrowGrants` | none | `lic_last_seen`, `lic_clock_reset`, `erl_position`, `erl_schema_version`, `notif_schema_version` | none |
| Compare the database with the changesets this build carries: `CURRENT`, `OLDER`, `NEWER`, `UNREACHABLE` | `WEB/schema/SchemaVersion` (master `db/changelog/db.changelog-master.yaml`, context `production`; retired changeset `002-local-foundation-seed`) | none | `databasechangelog` (read) | none |
| Check the schema at start, keep retrying while the database is away (2 s doubling to 1 min), tell listeners when it matches, check platform-core's rights | `WEB/schema/DatabaseSchemaCheck` | none | as above; platform-core `IdentitySchema`, `FieldSchema`, `EraseLogSchema` verify | none |
| Hold every request except health and system info while the schema does not match | `WEB/schema/SchemaGateFilter` | all (503 `SDV-SYS-001`, `-002`, `-014`) | none | none |
| Report the schema in readiness | `WEB/schema/DatabaseSchemaHealthIndicator` (`OUT_OF_SERVICE` older/newer, `NOT_READY` unreachable) | `/actuator/health/readiness` | none | none |
| Setup command: load licence, customer, entities, login connection, group-to-role grants, client bindings; `plan` changes nothing | `setup.ps1`, `setup.cmd`, `setup.sh` wrapping the `sdv-setup` jar (main class `com.documentplatform.setup.SetupCommand` from platform-core's `platform-setup`), with `--product SDV` and `--product-roles` (`backend/sdv-security/src/main/resources/setup/product-roles.json`) | none | platform-core identity and licensing tables; Vero's `tenants` (per the setup tests) | written by platform-core setup (not found in Vero code) |
| Trust only the licence keys of the chosen build (`release` default, `development` for local) | `backend/licence-build/<build>/META-INF/platform/licence-keys.json` and `licence-build.properties`, copied into `sdv-setup` and `sdv-web` by `backend/pom.xml` property `licence.build` | none | none | none |
| Demo step: activate the demo entity slots of a development licence and create their entity rows (development build only) | `WEB/install/DemoStep.main`, `apply` (platform-core `SlotActivation`; `JdbcFoundationRepository.createEntity`) | none | `tenants`, `retention_policy_versions`, platform-core licensing tables, `audit_events` | `ENTITY_ACTIVATED` (actor `vero-demo-step`, type `SYSTEM`) |
| Build the customer package (folder and zip, `VERSION.txt`, `SHA256SUMS.txt`), refusing a development build, test sign-in, demo seed, key, token, licence, login file or computer name | `New-SDV-Package.ps1` | none | none | none |
| Owner licence steps (Windows PowerShell 5.1; PowerShell 7.4 on macOS and Linux, task 0134) | `New-SDV-Licence.ps1`, `New-SDV-ReleaseLicenceKey.ps1` (both use `tools/licence/LicenceScripts.ps1` and `VeroLicenceTool.java`); checked by `Test-SDV-ReleaseLicenceKey.ps1`, also in CI on Linux | none | none | none |
| Set up the key service for Vero | `Setup-SDV-VaultTransit.ps1` | none | none | none |
| Backup, restore and recovery manifest | `docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md`; `tools/recovery/Export-SdvRecoveryManifest.ps1`, `Test-SdvRecoveryManifest.ps1` | none | whole database, storage folders, erase log | none |

### How changesets work

- Vero's changesets live in `backend/sdv-web/src/main/resources/db/changelog/`. Each is a `NNN-name.yaml` with one
  `changeSet` (id equal to the file name, author `sdv`), usually pointing at a `NNN-name.sql` file. Function bodies use
  `splitStatements: false`.
- `db.changelog-master.yaml` lists them in order (`000-unit0-baseline` to `054-usage-active-seats`; there is no `002`,
  which is retired).
- The schema step always runs with context `production`, so changesets for local test data never run.
- After Liquibase, platform-core's five runs (`IDENTITY`, `LICENSING`, `FIELDS`, `ERASE_LOG`, `NOTIFICATIONS`) apply
  their own scripts with Flyway, each with a baseline, then `narrowGrants` runs.
- At start, `SchemaVersion` compares the applied changesets with those in the jar. Liquibase and Flyway are switched
  off in the running app (`spring.liquibase.enabled=false`, `spring.flyway.enabled=false` in `application.yml`).
- Every schema change needs the owner's approval first (`CLAUDE.md`).

## Rules and limits

| Rule | Enforced in |
|---|---|
| The running app never changes the database; it waits for the schema step | `application.yml`; `DatabaseSchemaCheck`; `SchemaGateFilter` |
| The schema step refuses `--password` and `--context`; the password comes from `SDV_SCHEMA_DB_PASSWORD` or a console prompt only | `SchemaStep` |
| Only `jdbc:postgresql:` URLs are accepted | `SchemaStep` |
| `sql` never overwrites an existing file | `SchemaStep` |
| Exit codes: `0` done, `1` failure, `2` usage, `3` database newer than this build | `SchemaStep` |
| A database newer than the build: the step refuses, the app does not serve (`SDV-SYS-002`) | `SchemaStep`; `SchemaVersion`; `SchemaGateFilter` |
| Missing platform-core rights stop the start (`SDV-SYS-005`) | `DatabaseSchemaCheck` |
| Usage reporting of the schema library is off in every command | `UsageReporting.switchOff` called from `SchemaStep.run`, `DemoStep.main` |
| The demo step runs only in a development build with a stored development licence; refusals `DEMO_BAD_OPTION`, `DEMO_DB_SETTINGS_MISSING`, `DEMO_NOT_A_DEVELOPMENT_BUILD`, `DEMO_FAILED`, `DEMO_NO_LICENCE`, `DEMO_NOT_A_DEMO_LICENCE`, `DEMO_ACTIVATION_REFUSED`; exit `0`, `1`, `2` | `DemoStep` |
| Demo slots default to `ENT-VERO-DEMO-0001=Acme Lending` and `ENT-VERO-DEMO-0002=Local Isolation Entity`; `--slot ENT-...=Name` changes them | `DemoStep` |
| A release build trusts only the release licence keys; the demo licence works only in a development build | `backend/pom.xml` `licence.build`; `backend/licence-build/`; `ReleaseLicenceKeyTest` |
| The setup wrapper never reads or prints the database settings (`PLATFORM_SETUP_DB_URL`, `PLATFORM_SETUP_DB_USER`, `PLATFORM_SETUP_DB_PASSWORD`) | `setup.ps1` |
| The package must hold no development build, test sign-in, demo seed, key, token, licence, login file or computer name | `New-SDV-Package.ps1` |
| The release key folder: a full path, no link, outside every repository, network drive and cloud-copied folder (Windows: OneDrive; macOS: iCloud Drive, Desktop, Documents, `~/Library/CloudStorage`, Dropbox, OneDrive); on macOS and Linux also yours alone (mode 700), and the private key file is made with mode 600 before the key is written | `tools/licence/LicenceScripts.ps1` (`Assert-SafeFolder`, `New-OwnerOnlyUnixFile`); `Test-SDV-ReleaseLicenceKey.ps1` |
| On restore, the erase log is restored first | `docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md` |

## Settings

| Setting | Used by | Note |
|---|---|---|
| `SDV_SCHEMA_DB_URL`, `SDV_SCHEMA_DB_USERNAME`, `SDV_SCHEMA_DB_PASSWORD` | `SchemaStep`, `Update-SDV-Schema.ps1` (or `-Url`, `-Username`) | password never a parameter |
| `SDV_DEMO_DB_URL`, `SDV_DEMO_DB_USERNAME`, `SDV_DEMO_DB_PASSWORD` | `DemoStep` | development only |
| `PLATFORM_SETUP_DB_URL`, `PLATFORM_SETUP_DB_USER`, `PLATFORM_SETUP_DB_PASSWORD` | `setup.ps1` / the setup jar | |
| `licence.build` (Maven property; `release` default, `development` local) | `backend/pom.xml`, `Build-SDV-All.ps1 -Release` | chooses the trusted licence keys |
| `SDV_DB_URL`, `SDV_DB_USERNAME`, `SDV_DB_PASSWORD`, `SDV_DB_POOL_MAX`, `SDV_DB_POOL_MIN` | the running app (`application.yml`) | the app's own database user, with narrowed grants |
| `SDV_KEY_SERVICE_ADDRESS`, `SDV_KEY_SERVICE_MOUNT` (`vero-transit`), `SDV_VAULT_LOGIN_FILE` | the running app | written by `Setup-SDV-VaultTransit.ps1` |
| `SDV_ERASE_LOG_FOLDER`, `SDV_BACKUP_RETENTION_DAYS` (35), `SDV_CUSTOMER_ID`, `SDV_TENANT_FILE` | the running app | named in the install runbook |
| `SDV_AUDIT_ANCHOR_FOLDER` (`sdv.audit.anchor-folder`) | the running app (`application.yml`, `AuditIntegrityConfiguration`) | task 0133: the audit anchors' folder, apart from the volumes, the erase log and the database backup; required on a new install, a warning when blank (`SDV-AUD-022`), the start refused when misplaced (`SDV-AUD-021`); install guide "Audit anchor folder" |

## Tests

- Backend: `SchemaStepTest`, `SchemaVersionTest`, `DatabaseRecoveryTest`, `SchemaGateFilterTest`, `HealthGroupsTest`,
  `DatabaseSchemaHealthIndicatorTest`, with the helpers `DatabaseSchemaCheckAccess`, `SchemaStepAccess` and
  `DemoStepAccess`. The demo step is tested in `PlatformIdentityPostgresTest`.
- `sdv-setup`: `ReleaseLicenceKeyTest`, `VeroSetupFilesTest`, `VeroSetupPlanPostgresTest`, with the helpers
  `DemoLicenceGenerator` and `DevelopmentLicences`.
- Scripts: `Test-SDV-CleanInstall.ps1` (database `sdv_install_test`), `Test-SDV-SchemaUpgrade.ps1` (from `042` by
  default), `Test-SDV-ReleaseLicenceKey.ps1`, `Test-SDV-V1-GA-CleanInstall.ps1` (old).
- Not found in tests: a direct test of `PlatformSchemaRuns` or `New-SDV-Package.ps1`.

## Source files

`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaStep.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaVersion.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/PlatformSchemaRuns.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaCheck.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaHealthIndicator.java` (operations)
`backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaGateFilter.java` (operations)
`backend/sdv-web/src/main/java/com/sdv/platform/web/install/DemoStep.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/UsageReporting.java` (operations)
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/foundation/JdbcFoundationRepository.java` (shared)
`backend/sdv-web/src/main/resources/db/changelog/db.changelog-master.yaml` (data)
`backend/sdv-setup/pom.xml`
`backend/sdv-setup/src/test/java/com/sdv/platform/setup/DemoLicenceGenerator.java`
`backend/sdv-setup/src/test/java/com/sdv/platform/setup/DevelopmentLicences.java`
`backend/sdv-setup/src/test/java/com/sdv/platform/setup/ReleaseLicenceKeyTest.java`
`backend/sdv-setup/src/test/java/com/sdv/platform/setup/VeroSetupFilesTest.java`
`backend/sdv-setup/src/test/java/com/sdv/platform/setup/VeroSetupPlanPostgresTest.java`
`backend/licence-build/README.md`
`backend/licence-build/development/META-INF/platform/licence-keys.json`
`backend/licence-build/development/META-INF/platform/licence-build.properties`
`backend/sdv-security/src/main/resources/setup/product-roles.json` (security)
`setup.ps1`
`setup.cmd`
`setup.sh`
`Update-SDV-Schema.ps1`
`update-sdv-schema.sh`
`New-SDV-Package.ps1`
`New-SDV-V1-ReleasePackage.ps1` (old)
`New-SDV-V1-GAPackage.ps1` (old)
`New-SDV-Licence.ps1`
`New-SDV-ReleaseLicenceKey.ps1`
`Setup-SDV-VaultTransit.ps1`
`Test-SDV-CleanInstall.ps1`
`Test-SDV-SchemaUpgrade.ps1`
`Test-SDV-ReleaseLicenceKey.ps1`
`Test-SDV-V1-GA-CleanInstall.ps1` (old)
`tools/licence/LicenceScripts.ps1`
`tools/licence/VeroLicenceTool.java`
`tools/recovery/Export-SdvRecoveryManifest.ps1`
`tools/recovery/Test-SdvRecoveryManifest.ps1`
`docs/install/SETUP.md`
`docs/install/PLATFORM_PACKAGES.md`
`docs/guides/it-admin-guide.md`
`docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md`
`docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md`
`docs/operations/SDV_V1_RELEASE_READINESS_RUNBOOK.md`
`docs/operations/SDV_OWNER_RUNBOOK.md`
`docs/operations/SDV_VAULT_DEPLOYMENT_OPTIONS.md`
`docs/operations/SDV_LOCAL_PERSISTENT_VAULT.md` (local dev)

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaStep.java:30` | fixed | The comments (also `:143`) say the step runs platform-core's identity and licensing runs, but it runs five (`SchemaVersion.java:156`: also fields, erase log, notifications). **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/PlatformSchemaRuns.java:19` | fixed | The class comment names only identity and licensing, while it migrates all five runs. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/resources/application.yml:22` | fixed | The comment names only identity and licensing schema runs. **Fixed in task 0132.** |
| `Test-SDV-CleanInstall.ps1:18` | fixed | The help text names only identity and licensing runs. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaCheck.java:29` | fixed | The class comment says a local start migrates the database; no start migrates any more. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaCheck.java:240` | unused | `localMode()` is used only by a test. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/licence-build/README.md:8` | fixed | The README describes `release/META-INF/platform/` as an empty folder every build uses, but the folder is not in the repository at all (only `.gitignore` allows it), so a release build has no licence-key file until the owner adds one. **Fixed in task 0132.** |
| `docs/operations/SDV_V1_RELEASE_READINESS_RUNBOOK.md:8` | fixed | It says the latest migration is `010`; the changesets reach `059`. **Fixed in task 0132.** |
| `New-SDV-V1-ReleasePackage.ps1:26` | defect | It requires `docs/development/V1_ACCEPTANCE_RELEASE_BASELINE_UNIT25.md`, which does not exist, so it cannot run (replaced by `New-SDV-Package.ps1`). |
| `New-SDV-V1-GAPackage.ps1:34` | defect | It requires `docs/release/SDV_V1_GA_BASELINE.json` (also `:35`, `:45`), which does not exist, so it cannot run. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/install/DemoStep.java` | later | The audit event of the setup command itself is written by platform-core; which events it writes is not found in Vero code or docs. **Later (task 0132):** BACKLOG item 9. |
