# Report 0104: Vero runs on the MacBook (local scripts work on macOS too)

Date: 2026-12-06
Branch: `chore/install-proof` (rides in the 0097 + 0103 PR)
Outcome: PARTLY DONE (everything but the owner's steps: Vault initialise/unseal, Vero's keys login, Vero's Keycloak)

## Owner steps (exact commands: `docs/development/MAC-SETUP.md`, "First time", steps 2 to 6)

1. Initialise Vault once: `docker exec -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator init -key-shares=1 -key-threshold=1`
2. Unseal (and after every restart): `docker exec -it -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator unseal`
3. Vero's keys mount and login file: `mkdir -m 700 -p ~/dev/sdv/secrets`, then
   `pwsh ./Setup-SDV-VaultTransit.ps1 -OutFile ~/dev/sdv/secrets/vero-vault-approle.properties -VeroAddresses <gateway>/32`
   (`<gateway>`: `docker inspect sdv-vault --format '{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}'`).
4. Vero's Keycloak: `pwsh ./scripts/local/New-SdvLocalKeycloak.ps1` (you choose the admin password), then `pwsh ./Set-SDV-DevKeycloak.ps1`.
5. Then `pwsh ./Start-SDV-OwnerTest.ps1` (it asks for a setup token: MAC-SETUP.md step 5).

## What was done

- Every script in the task's table runs under `pwsh` on macOS. Each Windows-only call is split on the platform
  (`[Environment]::OSVersion.Platform -eq Win32NT`; see Decisions), and the Windows branch keeps the old lines.
  - `scripts/local/SdvUnix.ps1` (new, loaded only off Windows): process name and command line (`ps`), process tree stop
    (`pgrep -P`; TERM, then KILL after 15 s), listeners on a port (`lsof`), background start, `chmod 600`.
  - `scripts/local/SdvDetached.ps1` (new): runs a command in a session of its own (`setsid` through .NET), so Vero keeps
    running when the Terminal or the command that started it ends, as the Windows windows do.
  - `Start-SDV-Local.ps1` / `Stop-SDV-Local.ps1`: on macOS the backend and frontend commands are written to
    `.runtime/sdv-backend-local.ps1` and `.runtime/sdv-frontend-local.ps1` and run in the background, logs in
    `.runtime/backend.out.log`, `.runtime/frontend.out.log` (and `.err.log`). Ours only: a `pwsh` whose command line
    names that script (Windows: `powershell` with the window title). Stop: the saved PID and all its children.
  - `Start-SDV-OwnerTest.ps1` / `Stop-SDV-OwnerTest.ps1`: users file beside the repository; uses `vero-keycloak` when there
    is one, else `lexa-keycloak` (unchanged on Windows); background starts and tree stops on macOS.
  - `Build-SDV-All.ps1`: `java -version` through `/bin/sh` off Windows.
  - `Get-SdvLocalDbPassword.ps1`, `Set-SDV-DevKeycloak.ps1`, `Setup-SDV-VaultTransit.ps1`: `chmod 600` where Windows uses
    icacls/ACLs; `Set-SDV-DevKeycloak.ps1` default file beside the repository, and it refuses a file not owned by this user.
  - `Seed-SDV-Canvas-Demo.ps1`, `Use-SdvScratchVault.ps1`: the current `pwsh` in place of `powershell.exe`; the scratch key
    service's folder is `~/.vero/checks` (chmod 700) off Windows.
  - "Docker is not running. Start Docker Desktop first." from the local start, the owner test and the password helper.
- Vero's own local login system: `scripts/local/New-SdvLocalKeycloak.ps1` (new) makes `vero-keycloak` (Keycloak 26.8.2,
  port 8181) and `vero-keycloak-db` (PostgreSQL 16.4, volume `vero-keycloak-db-data`), importing the realm
  `document-platform-local` from `dev/keycloak/document-platform-local-realm.json` (realm only, 15-minute tokens). It
  asks for the admin password (owner), never stores or prints it, and refuses when a container or the volume is there.
- Containers on the Mac (approved by the task): `sdv-postgres` (:5433) and the persistent `sdv-vault` (:8200, raft
  volume `sdv-vault-persistent-data`), both through the existing compose files. Vault is **not initialised** (owner).
- Local database: `sdv_vero` made; schema step run (Done: 67 changesets applied, Vero's last `052-first-start-attempts`).
- `docs/development/MAC-SETUP.md` (new) and an "Environment (macOS)" section in `CLAUDE.md` (the Windows one kept).

## Decisions taken

1. **Platform test, not `$IsWindows`.** Windows PowerShell 5.1 (which `start-local.cmd` runs) has no `$IsWindows`, and
   under `Set-StrictMode -Version Latest` reading it throws. `[Environment]::OSVersion.Platform` works in both.
2. **Mac start uses `-WithVault:$false`.** `Start-SDV-Local.ps1 -WithVault` checks the older `transit/` mount with
   `secrets/sdv-app.token`; since 0076 Vero's keys use `vero-transit` and the AppRole login file instead, and a new Vault
   has only those. Changing that check would change Windows behaviour, so it is left; a follow-up could retire it.
3. **Seed and tour on a scratch database** (`sdv_mac_0104`, with the check scripts' scratch key service
   `vero-vault-checks`): `sdv_vero` must get its keys from the owner's Vault. Seeding it with in-memory scratch keys would
   leave documents nobody can read and make the owner test skip its setup.
4. **Background programs write their own logs** (`sh` opens the files, then `exec`). Found during the proof:
   `Start-Process -RedirectStandardOutput` on macOS copies output through a pipe of the starting `pwsh`; once that
   ended, npm and Vite died at their next line (SIGPIPE) and Java's log stopped. Not on Windows.
5. **Vault volume owner.** On the Mac the new raft volume belongs to root and Vault runs as `vault`; one
   `docker run --rm ... chown` on the new, empty volume (MAC-SETUP.md step 1). `compose.vault-persistent.yml` unchanged.
6. **Playwright's Chromium** downloaded once for the installed Playwright (`npx playwright install chromium`); no package
   added or upgraded.

## Windows lines changed

Windows was **not run** (no Windows machine here). Every removed line is back unchanged inside a Windows branch, except:

| Script | Windows difference |
|---|---|
| `Set-SDV-DevKeycloak.ps1`, `Start-SDV-OwnerTest.ps1` | default file computed as `<repository>\..\dev-test-users.properties` (same path, `C:\dev\sdv\...`) |
| `Start-SDV-Local.ps1` | the two "Run .\build-all.cmd first" messages now take the command from a variable (same text) |
| `Start-SDV-Local.ps1`, `Start-SDV-OwnerTest.ps1` | new: `docker info` check first, "Start Docker Desktop first." |
| `Get-SdvLocalDbPassword.ps1` | "Start Docker Desktop first." added to the Docker error |
| `Start-SDV-OwnerTest.ps1` | `vero-keycloak` used if such a container exists (none on Windows, so `lexa-keycloak` as before) |
| `Seed-SDV-Canvas-Demo.ps1` | `& $shell` with `$shell = 'powershell.exe'` on Windows |

## No other product's name or behaviour in code: yes

`ProductNameGuardTest` 3 of 3 pass with the new files. The only other-product name touched is the existing
`lexa-keycloak` container fallback in `Start-SDV-OwnerTest.ps1` (kept for Windows; comments name no product).

## Commands run and results (all on the Mac)

| Command | Result |
|---|---|
| `MAVEN_ARGS=-DskipTests pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS, 36 s (speed rules: scripts only; CI runs the tests) |
| compose `up -d sdv-postgres`, then `sdv-vault` (persistent) | both up; password file `-rw-------` |
| `Update-SDV-Schema.ps1 update` on `sdv_vero` and `sdv_mac_0104` | Done: 67 changesets applied, each |
| `New-SdvLocalKeycloak.ps1 -Name vero-keycloak-scratch-0104 -Port 8189` | made; realm answers, 15-min tokens; the admin password works; second run REFUSED; another name refused. Then removed (`docker rm -f`, network, volume) |
| `Set-SDV-DevKeycloak.ps1` (copy with only the address changed to 8189, prompts by a stand-in, as in 0088) | 15 changes; file `-rw-------`, only user names and passwords; second run "nothing changed"; a file inside the repository refused |
| `Seed-SDV-Canvas-Demo.ps1 -SetupOnly`, then `Start-SDV-Local.ps1 '-WithVault:$false'`, then the seed (scratch database and key service) | "Demo data ready."; start 11 to 12 s; health `UP`, UI 200 |
| Vero left running after the starting command ended | backend and frontend trees kept running (own session) |
| `npm run ui:smoke` | **6 passed, 1 failed** in 1.8 min: IT Administrator's "Test sign-in" needs the login system on port 8181 (`OUT_CANT_CONNECT`), which is owner step 4 |
| `Stop-SDV-Local.ps1` | both trees stopped; `ps`: no Vero process left; ports 8280/5183 free; containers running |
| PID file pointing at another program (`sleep`) | "will NOT be terminated"; it kept running |
| Port 8280 held by another program (`nc`) | start refused: "SDV will not terminate an unverified process" |
| Start without the key-service login | Vero refused to start (0102); the start script stopped its own processes and removed the PID file |
| Parse of all 13 changed or new scripts | 0 errors |

Not run: "Docker is not running" (stopping Docker Desktop would stop the containers); `Start-SDV-OwnerTest.ps1` (needs
owner steps 1 to 4).

## Tests

`ProductNameGuardTest`: 3 tests, 0 failures. `ui:smoke`: 6 passed, 1 failed (above, owner step). The full build with
tests runs in CI (`ci-passed`) and once at the end of 0103.

## Files changed

`Build-SDV-All.ps1`, `Seed-SDV-Canvas-Demo.ps1`, `Set-SDV-DevKeycloak.ps1`, `Setup-SDV-VaultTransit.ps1`,
`Start-SDV-Local.ps1`, `Start-SDV-OwnerTest.ps1`, `Stop-SDV-Local.ps1`, `Stop-SDV-OwnerTest.ps1`,
`scripts/local/Get-SdvLocalDbPassword.ps1`, `scripts/local/Use-SdvScratchVault.ps1`, `CLAUDE.md`. New:
`scripts/local/SdvUnix.ps1`, `scripts/local/SdvDetached.ps1`, `scripts/local/New-SdvLocalKeycloak.ps1`,
`dev/keycloak/document-platform-local-realm.json`, `docs/development/MAC-SETUP.md`, this report.

## Left on the Mac

Containers `sdv-postgres`, `sdv-vault` (not initialised), `vero-vault-checks` (the check scripts' scratch key service, as on
Windows); scratch database `sdv_mac_0104` (its documents use the scratch keys; drop it any time:
`docker exec sdv-postgres dropdb -U sdv sdv_mac_0104`). `start-local.cmd`/`stop-local.cmd` have no shell twins: on the Mac
the owner runs `pwsh ./...` directly (MAC-SETUP.md), so none is needed.

## Suggested next step

Owner steps 1 to 4, then `pwsh ./Start-SDV-OwnerTest.ps1`; `npm run ui:smoke` then passes the sign-in test as well.
0097 resumes now on the Mac.
