# Local development map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

These scripts build, start, stop, seed and check Vero on a developer's computer. They are not shipped to customers
(the package script refuses them; see the setup and install map). Since task 0104 the work runs on macOS; the scripts
are PowerShell 7 (`pwsh`) and most branch on `$IsMacOS`/`$IsWindows`. Several scripts at the repository root are from
earlier release units and no longer run; they are marked "old" below.

## Who uses it

| Who | What |
|---|---|
| Claude Code and the owner, daily | `Build-SDV-All.ps1`, `Start-SDV-Local.ps1`, `Stop-SDV-Local.ps1`, `Seed-SDV-Canvas-Demo.ps1` |
| The owner, for a real sign-in test | `Start-SDV-OwnerTest.ps1`, `Stop-SDV-OwnerTest.ps1`, `Set-SDV-DevKeycloak.ps1`, `scripts/local/New-SdvLocalKeycloak.ps1` |
| Outside testers (through a proxy and tunnel) | `Start-SDV-Testers.ps1`, `Stop-SDV-Testers.ps1`, `Test-SDV-TestersProxy.ps1` |
| Checks before a merge or release | the `Test-SDV-*.ps1` scripts |

No screens. The UI runs at http://localhost:5183 and the backend at http://localhost:8280 (`CLAUDE.md`).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Full build with tests: Java 21, Maven and Node checks, `mvn clean verify`, `npm ci`, `npm run build`; `-Release` picks the release licence build, `-Quick` builds changed modules only against `-Base` (default `origin/staging`, task 0135) | `Build-SDV-All.ps1`; `build-all.cmd` (Windows wrapper) | none | none | none |
| Start locally: reuse or start `sdv-postgres` (compose only when the container is missing), optionally check `sdv-vault` health and seal, start the local jar `backend/sdv-web/target/local/sdv-web-1.0.0-rc.2-local.jar` with profile `local`, start the screens with `npm run dev -- --host 127.0.0.1`, wait for health, write PID files to `.runtime` | `Start-SDV-Local.ps1`; `start-local.cmd` | waits on `/actuator/health` | none | none |
| Stop locally: stop only the processes it started; `-StopDatabase` also stops `sdv-postgres`; never touches the Vault, never runs `compose down` | `Stop-SDV-Local.ps1`; `stop-local.cmd` | none | none | none |
| Owner test in six steps: containers (`vero-keycloak`, else an older container), build when needed, database `sdv_vero` plus the schema step, setup with a short-lived key-service token (via `Seed-SDV-Canvas-Demo.ps1 -SetupOnly`), demo data through a seed Vero on port 8291 with local-header sign-in, then Vero on 8280 with `enterprise-jwt` and the screens on 5183 with `VITE_SECURITY_MODE=OIDC`; state in `.runtime/owner-test/running.json` | `Start-SDV-OwnerTest.ps1`, `Stop-SDV-OwnerTest.ps1` | health | all (through the schema step, setup and seed) | written by the actions used in seeding |
| Start Vero with real sign-in against the local Keycloak (issuer realm `document-platform-local`, audience `sdv-api`, provider `customer-oidc`) | `Start-SDV-OIDC.ps1` | none | none | none |
| Local demo data: setup, demo step and demo records; `-Reset` empties first; `-SetupOnly`; default database `sdv_vero` | `Seed-SDV-Canvas-Demo.ps1` (calls `Seed-SDV-Demo-Records.ps1`, `scripts/demo-files/New-SDV-DemoPdf.ps1`) | Vero's intake and admin endpoints | through the endpoints | written by the endpoints |
| Remove old demo records from an older seed | `Cleanup-SDV-Legacy-Demo-Records.ps1` (old) | none | `documents` and related (direct SQL) | none |
| Local Keycloak: client `sdv-web`, test people (written to `dev-test-users.properties` outside the repository), the realm's sign-in page theme `vero` (task 0111, only when the container has it) | `Set-SDV-DevKeycloak.ps1`; container `vero-keycloak` on 8181 from `scripts/local/New-SdvLocalKeycloak.ps1`; theme in `dev/keycloak/themes/vero/login` (mounted read-only by the script; older container: copy step in MAC-SETUP.md) | none | Keycloak only | none |
| Local key service: the `vero-transit` mount, policies, AppRole and login file | `Setup-SDV-VaultTransit.ps1` (also customer-facing); a throwaway key service `vero-vault-checks` on 8210 from `scripts/local/Use-SdvScratchVault.ps1` | none | none | none |
| Tester instance: Vero and a Caddy proxy on this computer, with `-Tunnel` a tunnel | `Start-SDV-Testers.ps1`, `Stop-SDV-Testers.ps1`, `Test-SDV-TestersProxy.ps1` | none | none | none |
| macOS helpers: replacements for Windows process calls (`ps`, `pgrep`, `lsof`, `kill`), detached starts (`setsid`), background starts with logs in `.runtime/*.out.log` | `scripts/local/SdvUnix.ps1`, `scripts/local/SdvDetached.ps1` | none | none | none |
| Local database password: generated once into `.runtime/local-db-password.txt` (mode 600 on macOS, `icacls` on Windows); never printed | `scripts/local/Get-SdvLocalDbPassword.ps1` | none | none | none |
| Source archive of one commit (`git archive`), refusing uncommitted changes and key-like files | `scripts/packaging/New-SdvSourceArchive.ps1` (used only by the old V1 package scripts) | none | none | none |
| Check that every source file is named in a functionality map | `scripts/Test-SDV-MapCoverage.ps1` (maps) | none | none | none |
| Script checks on scratch databases: clean install (`sdv_install_test`), demo seed (`sdv_seed_test`, port 8291), real browser sign-in (`sdv_keycloak_test`), schema upgrade (`-From 042`), release licence key | `Test-SDV-CleanInstall.ps1`, `Test-SDV-DemoSeed.ps1`, `Test-SDV-KeycloakLive.ps1`, `Test-SDV-SchemaUpgrade.ps1`, `Test-SDV-ReleaseLicenceKey.ps1` | many | scratch databases only | as the actions write |
| Old unit checks (database `sdv`, fixed local headers) | `Test-SDV-Foundation.ps1`, `Test-SDV-SecureIngestion-A.ps1`, `-B.ps1`, `Test-SDV-BusinessExperience-A.ps1`, `-B.ps1`, `Test-SDV-ControlledActions-A-Unit16.ps1`, `Test-SDV-ControlledActions-B-Units17-18.ps1`, `Test-SDV-V1-GA-CleanInstall.ps1`, `Test-SDV-V1-Release-Readiness-Unit25.ps1`, `Complete-SDV-V1-Release-Readiness-Unit25-FIX3.ps1`, `Test-SDV-UI-ADMIN-R2.ps1`, `Validate-SDV-UI-R1D.ps1` | many | `sdv` | as the actions write |
| Old process helpers for WSL | `scripts/sdv-rolling-runner.py` (used by `Start-SDV-WSL.sh`), `scripts/sdv-vault-preflight.py` | none | none | none |

### macOS and Windows differences

| Point | Windows | macOS |
|---|---|---|
| Shell | `powershell.exe` and the `.cmd` wrappers | `pwsh ./<script>.ps1` (the `.cmd` wrappers do not run) |
| Paths | `C:\dev\sdv\...` | `~/dev/sdv/...` (`CLAUDE.md`) |
| Backend and screens | separate PowerShell windows | background processes, output in `.runtime/*.out.log` (`SdvUnix.ps1`, `SdvDetached.ps1`) |
| Key-service preflight | `-WithVault` (default on) | start with `'-WithVault:$false'`: the Mac's Vault has no older `transit/` mount (`docs/development/MAC-SETUP.md`) |
| Login container | an older shared container | `vero-keycloak` with `vero-keycloak-db` |
| Database containers | `sdv-postgres` plus other products' containers | `sdv-postgres`, `sdv-vault` only |
| `Start-SDV-OIDC.ps1` | works (Windows only) | Windows process lookup (`Win32_Process`); elsewhere it stops at once and names `Start-SDV-OwnerTest.ps1`, the Mac's OIDC start (task 0131) |
| File rights on the password file | `icacls` | `chmod 600` |
| WSL scripts (`*.sh` at the root, `sdv-rolling-runner.py`) | for WSL only | not used |

## Rules and limits

| Rule | Enforced in |
|---|---|
| Never remove or recreate the local containers or their volumes; no `compose down`; never initialize, reset or reseal the Vault | `CLAUDE.md`; `Stop-SDV-Local.ps1` (stops only its own PIDs) |
| Never open, print or copy the secrets folder; database passwords are read from `.runtime/local-db-password.txt` or the secrets folder by the scripts only, never printed | `CLAUDE.md`; `Get-SdvLocalDbPassword.ps1` |
| `Start-SDV-Local.ps1` and `Stop-SDV-Local.ps1` have uncommitted local changes; leave them unless a task says otherwise | `CLAUDE.md` |
| Do not delete `.runtime` | `CLAUDE.md` |
| The local profile runs only in the local jar | `SwitchedOffCheck` (operations map) |
| Local start binds to `127.0.0.1` | `application-local.yml` (`server.address`), `Start-SDV-Local.ps1` (`--host 127.0.0.1`) |
| Local demo data is never part of a product build | `New-SDV-DemoPdf.ps1` (comment); `New-SDV-Package.ps1` check |

## Settings

| Setting | Default | Used by |
|---|---|---|
| `SDV_LOCAL_DB_URL` | `jdbc:postgresql://localhost:5433/sdv_vero` | `application-local.yml` |
| `SDV_LOCAL_DB_PASSWORD` | from `.runtime/local-db-password.txt` (set by the start scripts) | `application-local.yml` |
| `SDV_VAULT_LOGIN_FILE` | `../secrets/vero-vault-approle.properties` | `application-local.yml` |
| erase log folder | `${user.home}/.vero/erase-log` | `application-local.yml` |
| key service | `http://127.0.0.1:8200`, mount `vero-transit` | `application-local.yml` |
| `SDV_AUTH_MODE` | `local-header`; tenant `TEN-VERO-DEMO-0001` | `application-local.yml` |
| `-WithVault` | `$true` | `Start-SDV-Local.ps1` |
| `-Database` | `sdv_vero` (`Seed-SDV-Canvas-Demo.ps1`), `sdv` (`Seed-SDV-Demo-Records.ps1`) | seed scripts |
| `VITE_SECURITY_MODE` | `OIDC` in the owner test | `Start-SDV-OwnerTest.ps1` |
| Ports | 8280 backend, 5183 screens, 8291 seed Vero, 8181 Keycloak, 8200 Vault, 8210 scratch Vault, 5433 PostgreSQL | scripts above |

## Tests

The scripts are themselves checks; none has its own automated test. `Test-SDV-DemoSeed.ps1` checks the seed, and
`Test-SDV-KeycloakLive.ps1` checks the owner-test sign-in path. `scripts/Test-SDV-MapCoverage.ps1` checks the maps.
Not found: any test of `Start-SDV-Local.ps1`, `Stop-SDV-Local.ps1`, `Start-SDV-OwnerTest.ps1` or `Stop-SDV-OwnerTest.ps1`.

## Source files

`build-all.cmd`
`start-local.cmd`
`stop-local.cmd`
`setup.cmd` (setup)
`Build-SDV-All.ps1`
`Start-SDV-Local.ps1`
`Stop-SDV-Local.ps1`
`Start-SDV-OwnerTest.ps1`
`Stop-SDV-OwnerTest.ps1`
`Start-SDV-OIDC.ps1`
`Start-SDV-Testers.ps1`
`Stop-SDV-Testers.ps1`
`Seed-SDV-Canvas-Demo.ps1`
`Seed-SDV-Demo-Records.ps1`
`Cleanup-SDV-Legacy-Demo-Records.ps1` (old)
`Set-SDV-DevKeycloak.ps1`
`Setup-SDV-VaultTransit.ps1` (setup)
`setup.ps1` (setup)
`Update-SDV-Schema.ps1` (setup)
`New-SDV-Package.ps1` (setup)
`New-SDV-V1-ReleasePackage.ps1` (old)
`New-SDV-V1-GAPackage.ps1` (old)
`New-SDV-Licence.ps1` (setup)
`New-SDV-ReleaseLicenceKey.ps1` (setup)
`Test-SDV-CleanInstall.ps1`
`Test-SDV-DemoSeed.ps1`
`Test-SDV-KeycloakLive.ps1`
`Test-SDV-SchemaUpgrade.ps1`
`Test-SDV-ReleaseLicenceKey.ps1`
`Test-SDV-TestersProxy.ps1`
`Test-SDV-Foundation.ps1` (old)
`Test-SDV-SecureIngestion-A.ps1` (old)
`Test-SDV-SecureIngestion-B.ps1` (old)
`Test-SDV-BusinessExperience-A.ps1` (old)
`Test-SDV-BusinessExperience-B.ps1` (old)
`Test-SDV-ControlledActions-A-Unit16.ps1` (old)
`Test-SDV-ControlledActions-B-Units17-18.ps1` (old)
`Test-SDV-V1-GA-CleanInstall.ps1` (old)
`Test-SDV-V1-Release-Readiness-Unit25.ps1` (old)
`Complete-SDV-V1-Release-Readiness-Unit25-FIX3.ps1` (old)
`Test-SDV-UI-ADMIN-R2.ps1` (old)
`Validate-SDV-UI-R1D.ps1` (old)
`scripts/README.md`
`scripts/Test-SDV-MapCoverage.ps1` (maps)
`scripts/sdv-rolling-runner.py` (old)
`scripts/sdv-vault-preflight.py` (unused)
`scripts/local/SdvUnix.ps1`
`scripts/local/SdvDetached.ps1`
`scripts/local/Get-SdvLocalDbPassword.ps1`
`scripts/local/New-SdvLocalKeycloak.ps1`
`dev/keycloak/themes/vero/login/` (sign-in page theme)
`scripts/local/Use-SdvScratchVault.ps1`
`scripts/packaging/New-SdvSourceArchive.ps1` (old)
`scripts/demo-files/New-SDV-DemoPdf.ps1`
`scripts/demo-files/loan-file-14-pages.pdf`
`setup.sh` (setup)
`update-sdv-schema.sh` (setup)
`Build-SDV-WSL.sh` (old)
`Start-SDV-WSL.sh` (old)
`Stop-SDV-WSL.sh` (old)
`compose.local.yml`
`compose.vault-persistent.yml`
`backend/sdv-local/src/main/resources/application-local.yml`
`docs/development/MAC-SETUP.md`
`docs/operations/SDV_LOCAL_PERSISTENT_VAULT.md`
`docs/operations/SDV_WSL_DEV_SCRIPTS.md` (old)

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `Stop-SDV-OwnerTest.ps1:15` | fixed | It looked for the jar `sdv-web-0.1.0-SNAPSHOT-local.jar`, while the owner test starts `sdv-web-1.0.0-rc.1-local.jar`, so Vero was never stopped by it. **Fixed in task 0107 item 11:** it matches `sdv-web-.*-local\.jar`, whatever the version. No other script names `0.1.0-SNAPSHOT`. |
| `Start-SDV-Local.ps1:250` | unused | It sets `SDV_KEY_PROVIDER` and `SDV_VAULT_BASE_URL` (`:251`), which the backend no longer reads; `-WithVault:$false` skips only the preflight and does not switch encryption off. Listed in `docs/work/0132-unused.md` (task 0132). |
| `Start-SDV-Local.ps1:18` | later | The preflight (also `:203`) checks the older `transit` mount with a token file, while the app uses `vero-transit` with an AppRole login file. **Later (task 0132):** BACKLOG item 9. |
| `Start-SDV-OwnerTest.ps1:10` | later | It falls back (also `:101`) to an older login container named after another product, against the independence rule. **Later (task 0132):** BACKLOG item 9. |
| `Start-SDV-OIDC.ps1:17` | fixed | It names the same older login container from another product. **Fixed in task 0132.** |
| `Start-SDV-OIDC.ps1:48` | fixed | It finds processes with `Win32_Process`, which does not exist on macOS, so it cannot run there. Not ported: outside Windows the script stops before anything starts and names `Start-SDV-OwnerTest.ps1`, which already runs Vero with OIDC sign-in on the Mac (task 0104). Checked: `pwsh ./Start-SDV-OIDC.ps1` on macOS ends with that message. |
| `Build-SDV-All.ps1:74` | fixed | The banner says "migration 035"; the changesets reach `054`. **Fixed in task 0132.** |
| `Validate-SDV-UI-R1D.ps1:1` | defect | A stray `\` line before `param()` stops the script from running; nothing calls it. |
| `Test-SDV-UI-ADMIN-R2.ps1:13` | defect | It reads `src/App.tsx`, `BusinessWorkspace.tsx` and `PdfViewer.tsx` (to `:15`), which no longer exist. |
| `Test-SDV-Foundation.ps1:70` | unused | It (and the other old unit checks) uses database `sdv` and fixed local headers; local work now uses `sdv_vero` (`application-local.yml:9`). Listed in `docs/work/0132-unused.md` (task 0132). |
| `Cleanup-SDV-Legacy-Demo-Records.ps1:3` | unused | It targets an older default source name and database `sdv` (`:17`); it is for a seed that no longer exists. Listed in `docs/work/0132-unused.md` (task 0132). |
| `Seed-SDV-Demo-Records.ps1:13` | fixed | Its default database is `sdv`; it works only because `Seed-SDV-Canvas-Demo.ps1` passes `-Database`. **Fixed in task 0132.** |
| `scripts/README.md:3` | fixed | It says the scripts are Windows-first and documents `-WithVault` (`:16`); stale since the move to macOS in task 0104. **Fixed in task 0132.** |
| `scripts/sdv-vault-preflight.py` | unused | Only named in a comment; no script runs it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `scripts/sdv-rolling-runner.py` | unused | Used only by `Start-SDV-WSL.sh`, which is not used on macOS. Listed in `docs/work/0132-unused.md` (task 0132). |
| `scripts/packaging/New-SdvSourceArchive.ps1` | unused | Called only by the two old V1 package scripts, which cannot run. Listed in `docs/work/0132-unused.md` (task 0132). |
| `Complete-SDV-V1-Release-Readiness-Unit25-FIX3.ps1` | unused | A one-off resume script referenced only by an old work report. Listed in `docs/work/0132-unused.md` (task 0132). |
| `Test-SDV-V1-Release-Readiness-Unit25.ps1` | unused | It runs the old unit checks only. Listed in `docs/work/0132-unused.md` (task 0132). |
