# SDV / Vero design chat: handoff (2026-12-07 01:45 New York)

For the next SDV design chat. Read this, then `C:\dev\sdv\queue\QUEUE.md`, `QUESTIONS.md`, `BACKLOG.md`, and the project board `board/SDV.md`.

## The job of the design chat
- Design and write task files in `docs/work/NNNN-task.md`; keep `C:\dev\sdv\queue\QUEUE.md` (main session) and `SIDE-QUEUE.md` (side session) fed; review reports; answer the coding sessions' questions in `C:\dev\sdv\queue\QUESTIONS.md` (`open` → `answered` + **Answer:**).
- Boards: write **only** `board/SDV.md` (project docs); read `board/LexaVault.md` (master; its Decisions are final) and `board/Shared.md` (platform-core).
- Owner's style: brief answers, exact step-by-step commands, quality first, lean usage. Notify his phone (one line) only when he is needed.

## Check rule (owner, 2026-11-27; changed 2026-11-28)
**Only when the owner asks for it in that chat.** A new design chat never starts the 30-minute checks on its own. When asked: every 30 minutes (scheduled with send_later; none between 23:00 and 07:00 New York, the night check goes to 07:00):
1. Put each Vero session in one state: working, waiting for the owner, or stopped (main = `QUEUE.md`; side = `SIDE-QUEUE.md`, closed, counts as stopped unless given work).
2. Questions the chat can decide: answer in `QUESTIONS.md`; the session keeps working.
3. Owner-only decisions: tell him once.
4. Keep checking while at least one session is working.
5. When none is working: tell the owner once and schedule **no** further check.
6. Restart checking when the owner answers or restarts a session and says so.
Boards on the hour (search for entries To: SDV). Usage stop rule: when the owner says "90%", add `STOP AFTER CURRENT ITEM` under the queue's heading.

## State now
- **Vero's work is on the MacBook** (Intel, 16 GB, `~/dev/sdv/secure-document-vault`, queue `~/dev/sdv/queue`; every `C:\dev\sdv\...` path below means `~/dev/sdv/...` there). The Windows laptop runs no Vero session. Mac set-up and "after a restart": `docs/development/MAC-SETUP.md`. Containers on the Mac: `sdv-postgres`, `sdv-vault` (initialised and unsealed by the owner), `vero-keycloak` (:8181), `vero-keycloak-db`, `vero-vault-checks` (scratch key service for checks).
- **Vero is "on 1.x":** platform-core **1.3.0**, Spring Boot 4.2, Java 21. Version **1.0.0-rc.1** (About shows it). **No tag**: the owner decides the first release.
- **Wave merged 2026-12-06: PR #88, merge c9ce280** = 0104 (scripts on macOS), 0097 (install proof: Linux end to end as a systemd service, 12.5 min; product fix `CachedIdentityLookup`), 0103 (release candidate, `docs/releases/vero-1.0.0.md`, `docs/RELEASE-CHECKLIST.md`). CI no longer runs again on a push to `release/vero-r7` (only pull requests and `main`).
- **Owner's test** (2026-11-25 to 27): no findings. A re-run on the Mac is his (`pwsh ./Start-SDV-OwnerTest.ps1`; the seed-start bug he hit at 15:32 is fixed).
- **Security reviews** 0061 and 0096: all fixes merged except **VSEC-14** (open; release notes state the limit and its mitigation). platform-core items P-1, P-2 in `PLATFORM-ISSUES.md`.
- **0105 merged 2026-12-06: PR #90, merge 772ddd6.** Functionality maps in `docs/architecture/` (README, 15 area maps, screens, API with 144 endpoints, data with 38 tables); 440 of 440 source files mapped (`scripts/Test-SDV-MapCoverage.ps1`). **257 open points** in `docs/work/0105-report.md` (62 defect, 81 doc-code gap, 53 unused, 29 duplicate, others), listed only: next is the design chat's review of that table with the owner, then fix tasks and the look-and-feel pass. Rule now: read the map before a change, update it in the same change.
- **0106 merged 2026-12-06: PR #91; addendum PR #92 (maps: purpose and audience; CLAUDE.md "Work from the maps").** Map corrections from the owner's review (VERO-DOC-001 to 006); fix tasks to queue from it: role-capability save in one transaction (VERO-DOC-004), retention maximum on the server (VERO-DOC-005), plus `Stop-SDV-OwnerTest.ps1` (owner item 7).
- **P1 done (0107 and 0108), ready for the owner's test.** 0107: PR #93, merge a5a49f1 (11 defects; changeset 053 redaction history). 0108: PR #94, merge 61535ec: seats across instances (changeset 054 `usage_active_seats`), daily left-over file job (`STORAGE_LEFTOVERS_REMOVED`, `sdv.storage.leftovers.*`), quarantine lists 50 a page with the visibility filter before the cut, legal holds say "200 or more", `TechnicalWatch` behind `WorkGate`; item 5 (stuck count) not a defect. Full local proof on the final head: build 829 tests 0 failures; schema upgrade PASS 466 s; clean install PASS 89 s; tour 8 steps + bulk approval passed. Owner test steps per item: `docs/work/0108-report.md`. The seed check no longer needs the activity-delay workaround. Nothing else is queued ready (row 28 waits on the owner's Cloudflare steps). `BACKLOG.md` stays unqueued until the owner says so.

## Owner items open
1. **Release licence key** (`docs/operations/SDV_OWNER_RUNBOOK.md`, "Release licence keys"): a customer package needs it.
2. **VSEC-14**: fix before 1.0.0, or ship with the stated limit.
3. Decide whether and when to tag 1.0.0 (checklist: `docs/RELEASE-CHECKLIST.md`).
4. Windows as a service (0097), if wanted beyond the Linux proof.
5. Cloudflare steps for 0089 Part B (runbook "Remote testers" 1 to 10).
6. 0102 settings: narrow the Vault login to Vero's address; GitHub vulnerability alerts on (`docs/work/0102-report.md`).
7. **(Fixed in 0107 item 11, PR #93.)** Owner test stop was broken since 0103: `Stop-SDV-OwnerTest.ps1:15` matches the old jar `sdv-web-0.1.0-SNAPSHOT-local.jar`, so it reports "Vero: not running", leaves Vero on port 8280 and forgets it. Until a fix task: after the script, `kill $(lsof -ti tcp:8280 -sTCP:LISTEN)`. First fix task to queue.

## Keep this file current (owner, 2026-11-28)
A new chat must be able to start from this file alone, without the owner explaining.
- **Update it at the end of every wave** (a set of queued tasks merged together, e.g. 0097 + 0103): the session that merges the wave's PR updates "State now" (done, with PRs; running; next) and "Owner items open", and the date in the title. The design chat checks it the next time it opens.
- **The design chat also updates it** whenever it changes the plan (new tasks, new order, an owner decision) and before the owner closes the chat.
- Keep it short: replace old state, don't append history (history lives in QUEUE.md and the reports).

## Standing rules (never break)
- Never open, print or copy anything under `C:\dev\sdv\secrets`; never print passwords or tokens; don't open `C:\dev\sdv\dev-test-users.properties` (check only that it exists).
- Never remove or recreate `sdv-postgres`, `sdv-vault`, `securedoc-postgres`, `lexa-keycloak`, `lexa-keycloak-db`; never `docker compose down`; never initialise, reset or reseal the Vault.
- No git fetch from the device shell; never `find` across the repo (times out). Never `git checkout` in the main folder while a queue item is `running`.
- Released platform-core versions only; never work around platform-core (log to `PLATFORM-ISSUES.md`, post on the board). Tags never moved; never force-push. Merge on green `ci-passed` (branch protection on `release/vero-r7`). Never raise time limits to pass tests.
- Repos stay public until testing starts. Don't change the owner's permission settings; give him the exact line.
- Don't look through the owner's Google account without his permission.

## Local environment
Postgres `sdv-postgres` :5433 (database `sdv_vero`), Vault `sdv-vault` :8200 (mount `vero-transit`, AppRole `vero`; Vero's KV secrets now only at `secret/platform/vero/`), Keycloak `lexa-keycloak` :8181 (realm `document-platform-local`, client `sdv-web`), UI :5183, backend :8280. Owner test: `Start-SDV-OwnerTest.ps1` / `Stop-SDV-OwnerTest.ps1` (only when no queue item is running). After a restart: `docker start sdv-postgres sdv-vault securedoc-postgres lexa-keycloak-db lexa-keycloak`, then `docker exec -it -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator unseal`.
