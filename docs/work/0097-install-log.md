# 0097 install log: Vero installed from the package, following the runbook word for word

Each row: the step, what happened, and the fix (in this PR unless it says otherwise). Times are New York.

Package: `vero-1.0.0-rc1-DEVELOPMENT.zip` from `New-SDV-Package.ps1 -Development` (a release package needs the owner's
release licence keys, which don't exist yet; the development package trusts the development licence and is marked so).

| # | Step | What happened | Fix |
|---|---|---|---|
| 1 | Package: the forbidden-content check | It found the setup script's default path on this computer, an error-code note naming a container here, the owner's sections in the install runbook (release licence keys, remote testers, local development), a developer document (platform packages), and the local test sign-in's user IDs in the built screens | All fixed: `-OutFile` required; the note reworded; the owner's sections in `SDV_OWNER_RUNBOOK.md`; the developer document not packaged; the production screens drop the local test identities |
| 2 | "Before you install", files | The runbook named "the screens (`dist`)" and other file names than the package had | The package keeps the guides' paths; the row lists the package and its checksum |
| 3 | "Two database users" | Word for word on a new PostgreSQL 16; both checks (`\l vero`, `\ddp`) as the runbook says. 0.7 s | none |
| 4 | "Keys for a customer" | `Setup-SDV-VaultTransit.ps1 -VeroAddresses <Docker gateway>/32 -OutFile …` on a new dev Vault: done, nothing secret printed. 1.2 s | none (0102's `-VeroAddresses` and this PR's required `-OutFile` are in the runbook) |
| 5 | Login system (Keycloak 26) | The guides say only "Keycloak: Web origins, and an audience mapper" (0092 gap 15). Needed besides: a groups mapper (`full.path=false`, access token only), the audience mapper on the browser client **and** on each sending system's client, PKCE S256 on the browser client, the post-logout redirect, a token life of 15 minutes | Worked example for Keycloak added to SETUP.md (below) |
| 6 | "The schema step" | `update` from the package: 67 changesets, 6.5 s | none |
| 7 | Setup `plan`, `apply` | Done (licence, customer, 2 slots, login connection, 3 grants, client binding, customer keys, `platform-tenant.properties`). 4.8 s | none |
| 8 | "The first start" (Windows, foreground) | Ready in 10 s; the log says the database matches. Vero needs `SDV_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=true` for a login system at an internal address (the runbook says so in "Sign-in in the browser", not in "The first start") | Said in "The first start" too |
| 9 | Web server (nginx) | From the runbook's headers and 4c lines: screens served, `/api/` to Vero, `/actuator/` not passed on, **the approval-link path absent from the access log** (0100's lines work). The runbook pointed at `dev/testers/Caddyfile`, which isn't in the package | An nginx server block in the runbook, in place of the Caddy pointer |
| 10 | Browser sign-in, login system on `http://localhost` | Refused in the browser: the screens' own page sets `connect-src 'self' https:`, so **the login system must be https** even on a test computer (Vero's server accepts http on loopback, the screens don't) | Runbook: "Before you install" says the login system is https, also for a test |
| 11 | Login system with TLS (a test certificate authority, the runbook's trust store for setup and Vero, `PLATFORM_OUTBOUND_PRIVATE_CA_FILE`) | Setup `plan` with the changed issuer: `update login connection (version 1) -> version 2`, exit 3 because the grants under the old issuer are kept for a rollback (`not removed … run again with --remove-unlisted-grants`). `apply`: done, exit 3 | SETUP.md "Changing the sign-in": exit 3 and the kept grants explained |
| 12 | Vero with the TLS login system, on this Windows computer | `SDV-AUT-004`, `SSLHandshakeException`: **this computer's antivirus (Norton Web/Mail Shield) intercepts local TLS and re-signs it with its own untrusted root**; curl sees the same. Not a Vero or guide fault; trusting the antivirus root would work around a security product | Owner: an exception for local test ports in the antivirus, or run the people part where it doesn't intercept (the Linux run in containers) |

### The Linux run (2026-12-06, on the MacBook, task 0104)

A plain Ubuntu 24.04 server with systemd (container `vero-install-server`, image from `0097-proof/linux-server.Dockerfile`),
PostgreSQL 16 on its own host, a dev Vault, Keycloak 26 with https from a test certificate authority, and nginx with TLS. Script:
`0097-proof/install-0097-linux.ps1`; browser parts: `install-0097-browser-linux.cjs`, `install-0097-open-linux.cjs`. Times:
`0097-proof/install-0097-times-linux.txt`.

| # | Step | What happened | Fix |
|---|---|---|---|
| 13 | "Two database users", "Keys for a customer" | Word for word, both checks pass. 0.7 s and 1.2 s (`Setup-SDV-VaultTransit.ps1` under `pwsh` on the Mac) | none |
| 14 | "Your own certificate authority", Linux lines | `$JAVA_HOME` is not set with Ubuntu's own Java package, so `cp "$JAVA_HOME/lib/security/cacerts"` fails | Runbook: a first line that finds Java's folder when `JAVA_HOME` isn't set |
| 15 | Our test set-up (not the guides) | The dev Vault's cluster listener takes its port + 1, which was the login system's port: moved Vault. Vero refused `SDV_PUBLIC_URL=http://…` (`SDV-SYS-005`): the runbook already says https; nginx moved to TLS | none |
| 16 | "The schema step" (`update-sdv-schema.sh`), setup `plan` and `apply` (`setup.sh`) | Done: schema 9.3 s; setup 5.5 s, 11 items | none |
| 17 | "The first start", Linux as a service | `vero.env` from `vero.env.example`, the login file `root:vero 640`, `systemctl enable --now vero`: readiness 200, the log says the database matches | none |
| 18 | Web server (nginx, the runbook's server block with TLS) | Screens served, `/api/` to Vero, `/actuator/` not passed on, the approval-link path absent from the access log | none |
| 19 | First-start screen: activate the first entity | Activated. The **same session** then got `SDV-AUT-007` where the first-start address should be gone (404): Vero's 30-second identity cache kept the "no grants" answer read before the activation. **Product defect** | `CachedIdentityLookup` keeps no empty answer (grants, entities); `CachedIdentityLookupTest` (3 tests; the first fails without the fix). Proven end to end: row 23 |
| 20 | People part | IT: storage volume and the sending system; Business Admin: the fields; the sending system filed one record with one document; a Business User found it by its contract number and opened it (14 pages, page 1 as an image) | none |
| 21 | Backup (backup runbook 4, 5, 7) and restore to a second database `vero_restore` | `pg_dump -Fc`, the documents folder, the settings. Restored, Vero pointed at `vero_restore`. The start was **not** paused (readiness 200, nothing erased since the backup); the runbook said it always is. Erase replay `--erase-replay` as the service account: exit 0; readiness 200; the document opens | Backup runbook "Restore: the erase log goes first", step 2: not always paused; do the replay all the same |
| 22 | Item 6: sign-in change and rollback (SETUP.md), on `vero_restore` and the scratch Vault | `plan` with a second sign-in file (browser client `vero-web-b`): `update login connection SDV (version 1) -> version 2: browserClientId`, everything else unchanged. `apply --replace-connection`: exit 0. A sign-in through `vero-web-b` worked (the first try right after the change failed once and its output wasn't kept; the next three passed). `rollback-login-connection`, then with `--apply`: version 3 in use, exit 0; the next sign-in went through `vero-web` at once, no restart. Seen: the rollback's preview names version 2 on both lines ("Active now", "Goes back to") and doesn't say what changes; that output is platform-core's | none in Vero's guides (platform-core's preview wording noted for the owner) |
| 23 | The fix (row 19) end to end | Vero's jar built with the fix put in place of the package's, a third database `vero_fresh` (schema, setup), first start: activation, then **the first-start address is gone (404) for the same session**, and the whole people part again. Health `UP`, the service active and enabled, nginx 200 | (row 19) |

**Time.** The scripted install, from an empty network to the record found (rows 13 to 20): 15:13:55 to 15:26:22, **12.5 minutes**,
of which about 2.5 minutes is making the test login system twice. A customer's IT also reads and types; that isn't
measured, but the machine time leaves the two-hour target plenty of room.
