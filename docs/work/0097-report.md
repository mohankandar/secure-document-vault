# Report 0097: install from the package, word for word (Windows and Linux)

Date: 2026-12-06
Branch: `chore/install-proof` (rides in the 0097 + 0103 PR from `chore/release-candidate`)
Outcome: PARTLY DONE (all but Windows **as a service** and the Windows people part, both owner steps; see "Not done")

## What was done

- **Package script** (`New-SDV-Package.ps1`, committed earlier in 0829330): one command makes the versioned folder and zip with
  checksums. It refuses test users, the demo seed, keys, licences, host names, the local test sign-in and a development
  build in a release package. This run: it also runs under `pwsh` on macOS (it called `powershell.exe`).
- **Windows run** (this repository's Windows computer, before the move to the Mac): package, database users, keys, schema,
  setup, the first start in the foreground, nginx. Install log rows 1 to 12; guide fixes in 498fea9.
- **Linux run** (on the Mac, scratch containers `vero-install-*`): a plain Ubuntu 24.04 server with systemd, Vero as a
  systemd service, PostgreSQL 16 on its own host, a dev Vault, Keycloak 26 with https, and nginx with TLS. Rows 13 to 23.
  End state reached: the first entity activated, a Business Admin signed in, one document filed by the sending system,
  found by a Business User and opened, health `UP`, a backup restored to a second scratch database (`vero_restore`) with
  the erase replay, and the document opened again from it.
- **Item 6** (sign-in change and rollback): `plan` and `apply --replace-connection` with a second sign-in file (browser
  client `vero-web-b`), a sign-in through it, `rollback-login-connection` (look, then `--apply`), and the next sign-in went
  through the first client again with no restart. Row 22.
- **Product fix** (approved: the install was blocked): right after the first activation, the same session got
  `SDV-AUT-007` where it should have got 404. Vero's 30-second identity cache (`CachedIdentityLookup` in
  `PlatformIdentityConfiguration`) kept the "no grants" answer read before the activation. The cache now keeps no empty answer
  (grants, entities); platform grants are kept as before. New `CachedIdentityLookupTest` (3 tests; the first fails without
  the fix). Proven end to end: Vero's jar rebuilt with the fix, a third database `vero_fresh`, first start, and the
  same-session check is 404 (row 23).
- **Guide fixes this run**:
  - Install runbook: the Linux trust-store lines find Java's folder when `JAVA_HOME` isn't set (Ubuntu's Java package).
  - Install runbook and `Setup-SDV-VaultTransit.ps1`: "readable by this user only", not "this Windows user only".
  - Backup runbook, restore step 2: a start after a restore is not always paused (readiness was 200 with nothing erased
    since the backup); do the replay all the same.
- **The owner test's seed Vero on macOS** (queue note, 15:35): it stopped with "Failed to determine a suitable driver
  class". Not the shared build: it came back with nothing building. A 0104 bug in `scripts/local/SdvDetached.ps1`: `pwsh -File`
  splits an argument such as `--spring.datasource.url=jdbc:postgresql://…` at its first colon (the `-name:value` form), so
  java got no database address. The script now takes the command from the process's own command line, after its own path.
  Checked: the arguments arrive whole (including `a b` and `-x:y`), exit codes pass through, a script-only command (the
  local start) still runs, and the seed start the owner test makes reached readiness 200 on port 8291 (on the scratch
  database `sdv_mac_0104`, then stopped).
- **Time**: the scripted Linux install, from an empty network to the record found, took **12.5 minutes** of machine time
  (target under two hours). People's reading and typing time is not measured.
- Removed afterwards: the five `vero-install-*` containers, their unnamed volumes (with the three scratch databases) and
  `vero-install-net`. Kept: the image `vero-install-linux:0097` (the scratch server's image). No other container was
  touched; `vero-keycloak` and `vero-keycloak-db`, started by the owner during the run, were left as they were.

## No other product's name or behaviour in code: yes

`ProductNameGuardTest` 3/3.

## Commands run and results

| Command | Result |
|---|---|
| `pwsh docs/work/0097-proof/install-0097-linux.ps1` (phases net … web) | PASS, every step (times in `install-0097-times-linux.txt`) |
| `node docs/work/0097-proof/install-0097-browser-linux.cjs` | PASS: sign-ins, activation, storage, sending system, fields, one document filed and found |
| `node docs/work/0097-proof/install-0097-open-linux.cjs` | PASS: the record found, 14 pages, page 1 as a PNG (also after the restore, both sign-in changes, and on `vero_fresh`) |
| `install-0097-linux.ps1 -Phase backup,restore` | PASS: dump, documents, settings; restore to `vero_restore`; `--erase-replay` exit 0; readiness 200 |
| `install-0097-linux.ps1 -Phase signin-change`, then `signin-rollback` | PASS: version 1 → 2 (browserClientId), rollback → version 3; exit 0 each |
| `install-0097-linux.ps1 -Phase fix-proof`, then the browser script | PASS: the first-start address is 404 for the same session after the activation |
| `mvn -pl sdv-web -am package -DskipTests` | jar built |
| `mvn -pl sdv-web -am test -Dtest=CachedIdentityLookupTest,ProductNameGuardTest` | 3/3 and 3/3 |

The full build with all tests runs once in 0103 (queue rule: no full local runs until the end).

## Tests: counts, and any failures with their output

- `CachedIdentityLookupTest`: 3 run, 0 failed (new). `ProductNameGuardTest`: 3 run, 0 failed.
- One sign-in failed on the first try right after the sign-in change (row 22). Its output wasn't kept. The next three tries
  passed, and so did the sign-in right after the rollback. Not explained; noted.

## Files changed

- `backend/sdv-web/src/main/java/com/sdv/platform/web/security/PlatformIdentityConfiguration.java` (the cache fix)
- `backend/sdv-web/src/test/java/com/sdv/platform/web/security/CachedIdentityLookupTest.java` (new)
- `New-SDV-Package.ps1` (runs under `pwsh` off Windows)
- `Setup-SDV-VaultTransit.ps1` (one message's wording)
- `scripts/local/SdvDetached.ps1` (the macOS launcher: arguments with a colon)
- `docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md`, `docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md`
- `docs/work/0097-install-log.md` (rows 13 to 23, time), this report
- `docs/work/0097-proof/`: `install-0097-linux.ps1`, `install-0097-browser-linux.cjs`, `install-0097-open-linux.cjs`,
  `linux-server.Dockerfile`, `nginx-vero-linux.conf`, `install-0097-times-linux.txt` (the logs are not committed)

## Commits (hash and message), or "not committed"

0829330 (package script), 498fea9 (guide fixes and the Windows proof), 45d1be5 "fix(identity): no empty answer kept after the first activation; the Linux install proof (task 0097)",
and "fix(local): the macOS launcher passes arguments with a colon whole (owner test's seed Vero)", all on `chore/install-proof`.

## Not done, and why

- **Windows as a service**: it needs administrator rights on the owner's computer (an owner step). The Windows run used the
  foreground start; the Linux run proved the service path (systemd).
- **The Windows people part**: this computer's antivirus intercepts local TLS (row 12). The Linux run covers the same
  steps.
- The package used for the Linux run was made before the fix (`-SkipBuild`); the fix went on the server as a rebuilt jar.
  0103 makes the next package from a full build, so it carries the fix.

## Questions for the owner

- Windows as a service: run the runbook's Windows service steps on the Windows computer as administrator, or accept the
  Linux service proof for now?
- platform-core's `rollback-login-connection` preview names version 2 on both lines and does not say what changes (row 22).
  Worth raising with platform-core?

## Suggested next step

0103 on `chore/release-candidate` (made from this branch): the full proof set once, then the one PR.
