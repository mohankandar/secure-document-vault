# 0128 report: the owner's v2 test guide, and a clean hand-over

Branch `docs/v2-owner-test-guide` from `release/vero-v2` (after 0127, PR #116). Run 2026-12-09, 02:50 to 03:30 New York. Docs only; no code changed. Vault was not touched; a read-only check reported `sealed=false`.

## 1. `docs/OWNER-TEST-GUIDE.md` for v2: done
Rewritten for the Mac and the v2 screens:
- **Start and stop:** `release/vero-v2`, `pwsh ./Start-SDV-OwnerTest.ps1` and `pwsh ./Stop-SDV-OwnerTest.ps1`, plus what to do after a restart (Docker, unseal, start).
- **The test people:** each with their role and what they see, from the users file's keys only.
- **What to try, per screen:**
  - Records: the live list, filter chips, All filters, private names, the record panel;
  - the viewer: zoom, pages, side tabs, comments and tags, print and download, redact, Let IT look;
  - For you: decisions with a reason, the Restricted steward's requests, read on every device (0125);
  - Quarantine;
  - Admin: all ten tabs;
  - IT: Status with Checks in Vero's words (0126), sending systems, storage, sign-in, notifications, granting support a session;
  - Operations, inside a support session: Health with response time and last check (0125), Checks, Audit log.
- **Where to write findings:** `~/dev/sdv/queue/OWNER-TEST-NOTES.md`, one line each, with an example line. The file isn't made; the guide says to make it.
- **The iPad:** it **can't** reach this test Vero over the network as set up:
  - the screens answer only on 127.0.0.1 (`vite.config` `host: '127.0.0.1'`);
  - the sign-in issuer is `localhost:8181`.

  Opening them to the network would be a security change, so it isn't done; the guide says to ask for a task. Meanwhile the guide explains Safari's Responsive Design Mode at 820 × 1180 and 1180 × 820, and points to the tour's iPad shots. There is no Xcode on this Mac, so no iPad simulator.

## 2. `Start-SDV-OwnerTest.ps1` runs this branch's v2 screens: checked, no change needed
The script builds from what is checked out (`HEAD:backend` and `HEAD:frontend`) and serves `frontend/sdv-ui` with `npm run dev`. So on `release/vero-v2` it runs v2; only the old guide named `release/vero-r7`. I ran it on this branch (`pwsh ./Start-SDV-OwnerTest.ps1`):
- **Containers:** `sdv-postgres`, `vero-keycloak-db`, `vero-keycloak` and `sdv-vault` were running, and Vault unsealed.
- **Build:** it ran, because there was new code, and finished.
- **Database:** "Up to date: 73 changesets applied, none to run." Setup and demo data were there before, so no token was asked for.
- **Vero:** started on 8280, readiness 200. The screens started on 5183.
- **The screens are v2:** the served `Records.tsx` and `topbar/AccountMenu.tsx` carry 0127's changes (`live.close`, `data-initials`).
- **Sign-in:** opening http://localhost:5183/ goes to the Keycloak sign-in page (`localhost:8181`, "Sign in to your account"). I didn't sign in: the passwords are only the owner's.
- **Stop:** `pwsh ./Stop-SDV-OwnerTest.ps1` printed "screens: stopped", "Vero: stopped". The database, Vault and Keycloak keep running, and the data is kept.

## 3. Hand-over
- **Stopped:** everything this session started. The local app was stopped after 0127's tour (`Stop-SDV-Local.ps1`), and the owner test after its check.
- **Ports:** after the stop, nothing listens on 8280, 5183 or 8291 (`lsof`).
- **Repository:** after this PR merges, the folder is on `release/vero-v2`, pulled and up to date. The one file left in the working tree is `docs/development/DESIGN-CHAT-HANDOFF.md`, untracked: the design chat's own file, which the rules say not to commit, and which I don't delete. Nothing else is changed or untracked. The final `git status` is in the session note in QUEUE.md.
- **Containers:** `sdv-postgres`, `sdv-vault`, `vero-keycloak` and `vero-keycloak-db` keep running, as they were.

## Tests
- Docs only. Map coverage is unchanged (489 files mapped, 0 left out); the guide isn't a mapped source file.
- The owner-test start, check and stop as above.

0128 done
