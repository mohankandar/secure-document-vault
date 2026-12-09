# Vero on the MacBook

Task 0104. Vero's local work runs on the MacBook (`~/dev/sdv`), the same way it ran on Windows (`C:\dev\sdv`). Every
command below is run in Terminal from the repository folder:

```sh
cd ~/dev/sdv/secure-document-vault
```

| Windows | Mac |
|---|---|
| `C:\dev\sdv\secure-document-vault` | `~/dev/sdv/secure-document-vault` |
| `C:\dev\sdv\queue` | `~/dev/sdv/queue` |
| `C:\dev\sdv\secrets` | `~/dev/sdv/secrets` (never opened, printed or copied by a session) |
| `C:\dev\sdv\dev-test-users.properties` | `~/dev/sdv/dev-test-users.properties` |
| `%USERPROFILE%\.vero\erase-log` | `~/.vero/erase-log` |

Needed once: Docker Desktop running, PowerShell 7 (`pwsh`), Java 21, Maven 3.9, Node 24, and the platform-core packages
token in `GITHUB_PACKAGES_TOKEN` (`~/.zshrc` reads it from the Keychain).

## First time (in this order)

Steps 1 and 7 were done by the session on 2026-12-06. Steps 2 to 6 are the owner's: they need the Vault unseal key, the
Vault root token or the Keycloak admin password.

**1. Build, database and Vault containers** (done 2026-12-06)

```sh
pwsh ./Build-SDV-All.ps1
pwsh -c '$env:SDV_LOCAL_DB_PASSWORD = & ./scripts/local/Get-SdvLocalDbPassword.ps1 -Root $PWD; docker compose -f compose.local.yml up -d sdv-postgres; docker compose -f compose.local.yml -f compose.vault-persistent.yml up -d sdv-vault'
docker run --rm -v sdv-vault-persistent-data:/vault/data --entrypoint chown hashicorp/vault:1.17.6 -R vault:vault /vault/data
```

The last line is needed once on a Mac: Vault runs as the user `vault` and the new, empty volume belongs to root.
The database password is made at random and kept in `.runtime/local-db-password.txt` (only you can read it).

**2. Initialise Vault (owner, once ever)**

```sh
docker exec -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator init -key-shares=1 -key-threshold=1
```

Keep the unseal key and the root token outside the repository, shell history and chat. Never initialise it again.

**3. Unseal Vault (owner; again after every restart of Docker or the Mac)**

```sh
docker exec -it -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator unseal
```

**4. Vero's keys mount and login (owner, once)**

```sh
mkdir -m 700 -p ~/dev/sdv/secrets
docker inspect sdv-vault --format '{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}'
pwsh ./Setup-SDV-VaultTransit.ps1 -OutFile ~/dev/sdv/secrets/vero-vault-approle.properties -VeroAddresses <gateway>/32
```

`<gateway>` is the address the second line printed (behind Docker, Vault sees Vero coming from there). The script asks
for the root token (not shown). It writes Vero's login file, readable by you only.

**5. A token for setup (owner, when Start-SDV-OwnerTest.ps1 asks for one)**

```sh
pwsh -c '$env:VAULT_TOKEN = Read-Host "Root token" -MaskInput; docker exec -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN sdv-vault vault token create -policy=platform-crypto-setup -ttl=8h -field=token'
```

The root token reaches Docker only through that one command's environment; the new setup token is printed for you to
paste at the prompt.

**6. Vero's own login system (owner, once)**

```sh
pwsh ./scripts/local/New-SdvLocalKeycloak.ps1
pwsh ./Set-SDV-DevKeycloak.ps1
```

The first asks you to choose the Keycloak admin password (at least 12 characters) and makes `vero-keycloak` (port 8181,
realm `document-platform-local`) and its database `vero-keycloak-db`. The second asks for that admin and makes the
client `sdv-web` and the test people; their passwords go to `~/dev/sdv/dev-test-users.properties` (only you can read it).

**7. Browser for the screen tour** (done 2026-12-06)

```sh
cd frontend/sdv-ui && npx playwright install chromium && cd ../..
```

## Every day

| Task | Command |
|---|---|
| Owner test (sign-in, demo data, screens) | `pwsh ./Start-SDV-OwnerTest.ps1`, stop: `pwsh ./Stop-SDV-OwnerTest.ps1` |
| Start locally (local sign-in) | `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'` |
| Stop locally | `pwsh ./Stop-SDV-Local.ps1` |
| Full build with tests | `pwsh ./Build-SDV-All.ps1` |
| Schema step on the local database | `pwsh ./Update-SDV-Schema.ps1 update -Url jdbc:postgresql://localhost:5433/sdv_vero -Username sdv` |
| Frontend type check / build | `cd frontend/sdv-ui; npm run typecheck` / `npm run build` |
| Screen tour (app running) | `cd frontend/sdv-ui; npm run ui:capture` (smoke: `npm run ui:smoke`) |

**Screen tour: machine safety** (task 0121; on 2026-12-08 at 14:09 a full tour run, with load near 47, made macOS's window server exit and logged the owner out, closing Docker and the session). For every tour run:
- (a) the desktop project starts Chromium with `--disable-gpu --disable-gpu-compositing` (`playwright.config.ts`);
- (b) one browser per run: one worker, a new context per test, never a browser per state;
- (c) run it under `nice -n 10`;
- (d) one project and one theme per run, 60 seconds apart:
  ```
  cd frontend/sdv-ui
  SDV_TOUR_THEME=light SDV_TOUR_SHOTS=<folder> nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --grep-invert "dark theme"
  SDV_TOUR_THEME=dark  SDV_TOUR_SHOTS=<folder> nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium -g "dark theme"
  SDV_TOUR_THEME=light SDV_TOUR_SHOTS=<folder> nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=ipad
  SDV_TOUR_THEME=dark  SDV_TOUR_SHOTS=<folder> nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=ipad -g "Every v2 state on iPad"
  ```
  `SDV_TOUR_THEME` keeps only that theme's v2 shots; `SDV_TOUR_SHOTS` names the folder under `.runtime/ui-checks/` (default `0117`);
- (e) never while a Docker image build or the Maven build (`Build-SDV-All.ps1`) runs.

`'-WithVault:$false'` (in single quotes, so zsh leaves `$false` alone): the Mac's Vault has only Vero's keys mount
(step 4). Without it, `Start-SDV-Local.ps1` also looks for the older `transit/` mount and `secrets/sdv-app.token`, which
only the Windows laptop has. Vero itself uses the login file of step 4 either way.

On the Mac there are no console windows: the backend and the screens run in the background, their output in
`.runtime/backend.out.log` and `.runtime/frontend.out.log` (owner test: `.runtime/owner-test/`). Closing Terminal does
not stop them; the stop scripts do.

## After a restart of the Mac or of Docker Desktop

1. Start Docker Desktop and wait until it says it is running. The containers start by themselves (if one does not:
   `docker start sdv-postgres sdv-vault vero-keycloak-db vero-keycloak`).
2. Unseal Vault (step 3 above).
3. Start Vero (owner test or local start, above).

## The sign-in page look (task 0111, once)

A `vero-keycloak` made by `New-SdvLocalKeycloak.ps1` after task 0111 has Vero's sign-in page theme mounted from
`dev/keycloak/themes/vero`. The container made before it does not, and it is never made again, so the owner copies the
theme in once (nothing is removed; the copy stays with the container):

```
docker cp dev/keycloak/themes/vero/. vero-keycloak:/opt/keycloak/themes/vero
docker restart vero-keycloak
pwsh ./Set-SDV-DevKeycloak.ps1
```

The last step turns the theme on for the realm (it says "realm: sign-in page theme vero"). Until then it reports that
the theme is missing and the page keeps Keycloak's own look. After a later change to the theme, copy it in again.

## Never

Remove or recreate `sdv-postgres`, `sdv-vault`, `vero-keycloak` or `vero-keycloak-db`, or their volumes; run
`docker compose down`; initialise, reset or reseal Vault once it holds keys.
