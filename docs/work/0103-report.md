# Report 0103: Release candidate prepared (no tag)

Date: 2026-12-06
Branch: `chore/release-candidate`, made from `chore/install-proof` (0104 and 0097 stacked; one PR for all three)
Outcome: DONE (no tag, no GitHub release)

## What was done

1. **Version `1.0.0-rc.1`.**
   - Set in the backend's Maven version (all ten `pom.xml`), so the jars are `sdv-web-1.0.0-rc.1.jar`,
     `sdv-web-1.0.0-rc.1-local.jar` and `sdv-setup-1.0.0-rc.1.jar`.
   - Set in the screens' `package.json` (and its lock file's own entries), and in the package script's examples
     (`New-SDV-Package.ps1 -Version 1.0.0-rc.1`).
   - The ten scripts that name the jar follow the new name.
   - **About this installation** reads the jar's manifest, which had no `Implementation-Version`, so About said
     "development". sdv-web's jar now carries the standard manifest entries.
   - **The monitoring's version** (IT checks, diagnostic bundle) read Spring Boot's build-info, which isn't shipped, so it said
     "unknown". It now falls back to the same manifest version (`VeroMonitoringConfiguration.veroVersion`, new
     `VeroVersionTest`, 3 tests).
   - Build-info itself stays out: `/actuator/info` is open without a sign-in and must say nothing (`InfoBaselineTest`). A first
     try that added build-info failed that test, and was taken back.
2. **Release notes** `docs/releases/vero-1.0.0.md`. They cover:
   - what each role does;
   - requirements (Java 21, PostgreSQL 16, Vault 1.17, an OIDC login system over https, platform-core 1.3.0);
   - what is new since the owner's test;
   - known limits: seats counted, not limited; roles seen at sign-in and the 30-day rule; e-mail not through outbound until
     platform-core 1.4.0; VSEC-14 open, with its mitigation;
   - upgrade notes: none.
3. **Readiness table** `docs/RELEASE-CHECKLIST.md`: every item with its status and evidence. Owner items are marked:
   - the release licence key;
   - the tester instance (0089 Part B);
   - Windows as a service;
   - the 0102 Vault and GitHub settings;
   - the VSEC-14 decision.
4. **The full local proof set, once, on the final head** (results below; it counts for 0097 too). The checks hadn't run on
   macOS before, so three of them were made to (the same platform split as 0104):
   - `Test-SDV-SchemaUpgrade.ps1`: `pwsh` and `mvn` in place of `powershell.exe` and `mvn.cmd`.
   - `Test-SDV-CleanInstall.ps1`: also no `-WindowStyle`, and PowerShell 7's HTTP errors. Its "no connection outside this
     computer" watch uses `lsof` on macOS: 184 samples, none outside.
   - `Test-SDV-DemoSeed.ps1` (the seeded screen tour): also listeners through `lsof`, and vite started and stopped with 0104's
     helpers.
   - Playwright's WebKit browser (for the iPad run) was downloaded on this Mac, for the version the repository already uses.
5. **CI: no second run after a merge.** `release/vero-r7` is out of `ci.yml`'s `push` trigger. Unchanged: `main` stays there,
   `pull_request` keeps both branches, and `workflow_dispatch` and the check name `ci-passed` stay. The comment at the top and
   the README say so.

## No other product's name or behaviour in code: yes

`ProductNameGuardTest` runs in the full build (passed).

## Commands run and results

| Command | Result | Time |
|---|---|---|
| `pwsh ./Build-SDV-All.ps1` (first run) | FAIL: `InfoBaselineTest.noBuildOrGitFileIsShipped` (the build-info try, item 1) | 93 s |
| `pwsh ./Build-SDV-All.ps1` | PASS: backend BUILD SUCCESS (sdv-web 801 tests, 0 failures, 57 skipped), screens built | 141 s |
| `pwsh ./Test-SDV-SchemaUpgrade.ps1` | PASS | 998 s |
| `pwsh ./Test-SDV-CleanInstall.ps1` | PASS, 22 steps; no connection outside this computer | 126 s |
| `npm run typecheck`, `npm test` | PASS, 106 tests in 17 files | 16 s |
| `pwsh ./Test-SDV-DemoSeed.ps1 -WithTour` (seed on a scratch database and key service, `ui:capture`, `ui:compare`) | PASS: seed and reset checks; `ui:capture` 35 passed, 19 skipped (steps marked for one device); `ui:compare` 28 passed. About this installation shows "Vero 1.0.0-rc.1" | 15 min 51 s |

`ui:capture` against the developer database alone (`Start-SDV-Local.ps1`) can't pass: that database on the Mac has no demo
seed. The seeded check above is the tour's real run.

## Tests: counts, and any failures with their output

- Backend: every module passed; sdv-web 801 run, 0 failures, 57 skipped (the PostgreSQL tests, run by the schema check).
- New: `VeroVersionTest` 3/3. Screens: 106/106.
- The first seeded tour run: 27 failed. Every one was the iPad project (`browserType.launch: Executable doesn't exist at
  …/ms-playwright/webkit-2215/pw_run.sh`). WebKit had never been downloaded on this Mac. Desktop Chromium passed (25 passed,
  2 skipped), and `ui:compare` passed 28/28. After `npx playwright install webkit` (Playwright 1.56.1, unchanged), the whole check
  ran again and passed (above).

## Files changed

- Version: `backend/pom.xml` and the nine module `pom.xml`; `frontend/sdv-ui/package.json`, `package-lock.json`;
  `New-SDV-Package.ps1`; `Build-SDV-All.ps1`, `Start-SDV-Local.ps1`, `Stop-SDV-Local.ps1`, `Start-SDV-OIDC.ps1`,
  `Start-SDV-OwnerTest.ps1`, `Start-SDV-WSL.sh`, `Test-SDV-DemoSeed.ps1`, `Test-SDV-KeycloakLive.ps1`,
  `Test-SDV-V1-GA-CleanInstall.ps1`, `Test-SDV-V1-Release-Readiness-Unit25.ps1`.
- Version shown: `backend/sdv-web/pom.xml` (manifest entries),
  `backend/sdv-web/src/main/java/com/sdv/platform/web/monitoring/VeroMonitoringConfiguration.java`,
  `backend/sdv-web/src/test/java/com/sdv/platform/web/monitoring/VeroVersionTest.java` (new).
- Checks on macOS: `Test-SDV-SchemaUpgrade.ps1`, `Test-SDV-CleanInstall.ps1`, `Test-SDV-DemoSeed.ps1`.
- CI: `.github/workflows/ci.yml`, `README.md`.
- New: `docs/releases/vero-1.0.0.md`, `docs/RELEASE-CHECKLIST.md`, `docs/work/0103-task.md`, this report.

## Commits (hash and message), or "not committed"

On `chore/release-candidate`: "chore(release): Vero 1.0.0-rc.1 prepared, release notes and readiness table (task 0103)".

## Not done, and why

- Proving the CI change: the PR runs `ci-passed`, and after the merge no run starts on `release/vero-r7`. Both are checked
  when the PR merges and recorded in the queue (this report is in the PR, so it can't hold the merge's own result).
- No tag and no GitHub release (the owner decides).

## Decisions taken

- The Maven version itself is `1.0.0-rc.1`, not only the shown one. The jars carry the version people see, and the scripts
  that named the old jar follow.
- Playwright's WebKit browser downloaded into this user's cache: no dependency changed.

## Questions for the owner

- VSEC-14 (the sealed report and audit trail): fix before 1.0.0, or ship with the stated limit and mitigation?

## Suggested next step

Merge on green `ci-passed`. Then the owner items in `docs/RELEASE-CHECKLIST.md`, first of all the release licence key, which
a customer package needs.
