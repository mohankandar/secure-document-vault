# Vero 1.0.0: release readiness

Release candidate `1.0.0-rc.2` (task 0129): the v2 screens and roles (tasks 0110 to 0128), on `main`, tagged
`vero-v1.0.0-rc.2`. `1.0.0-rc.1` (task 0103) was the r7 candidate; it was never tagged. No GitHub release: the owner
decides the first release.
Status: **Done**, **Open (owner)** (only the owner can do it), **Open** (work left for us), **Accepted** (a known limit, said in
the release notes).

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | First independent security review (0061): 0 Critical, 0 High, 10 Medium, 17 Low, 8 Info | Done | PR #38; findings and fixes: `docs/work/security-findings.md` |
| 1a | Its fixes | Done | PRs #34, #36, #37, #39, #43, #44, #59, #61 (`docs/work/security-findings.md`); VSEC-10 and VSEC-27 closed in `docs/work/security-findings-2.md` |
| 1b | VSEC-14: the sealed report and the audit trail have no signature and no chain | Done: fixed in task 0133 (sealed chain, anchor folder, check), PRs #125, #126 | `docs/work/security-findings.md`; `docs/architecture/AUDIT-INTEGRITY.md`; release notes, "Known limits" |
| 1c | VSEC-4 (separate render process), VSEC-20 (malware-scan hook); VSEC-30, 31, 34 (information only) | Accepted for 1.0.0 | `docs/work/security-findings.md` |
| 2 | Second independent security review (0096): 0 Critical, 0 High, 2 Medium, 5 Low, 3 Info | Done | PR #75, `docs/work/0096-report.md`, `docs/work/security-findings-2.md` |
| 2a | Its fixes | Done (VSEC-210 by design) | PRs #76 (0100), #77 (0101), #78 and #79 (0102) |
| 2b | Owner settings from 0102: the Vault login narrowed to Vero's address; GitHub's vulnerability alerts on | Open (owner) | `docs/work/0102-report.md`, sections A and B |
| 2c | platform-core issues P-1 and P-2 (support bundle) | Open (platform-core) | Kept outside the repository (the queue's platform issues list) |
| 3 | Install from the package, following the runbook (0097) | Done on Linux (systemd service, end to end, 12.5 min); Windows foreground done | `docs/work/0097-report.md`, `docs/work/0097-install-log.md` |
| 3a | Windows as a service, and the Windows people part | Open (owner) | `docs/work/0097-report.md`, "Not done" |
| 4 | Tester instance (0089 Part B) | Open (owner first: the remote-testers steps, the testers' licence) | `docs/work/0089-report.md` |
| 5 | Owner's test | Done 25 to 27 November 2026; the owner reported no findings to the design chat (not in a report here). A second run on the MacBook is the owner's | Prepared by 0095: `docs/work/0095-report.md` |
| 6 | Scale test (0079): 1,000,000 records | Done, all within limits (closest: 2,003 ms against 3,000) | PR #66, `docs/work/0079-report.md` |
| 7 | Release licence signing key | Open (owner): the scripts are ready, the key isn't made | `docs/work/0093-report.md`; `docs/operations/SDV_OWNER_RUNBOOK.md`, "Release licence keys" |
| 8 | Backups and restore | Done: restored to a second database, erase replay, document opened | `docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md`; `docs/work/0097-install-log.md`, row 21 |
| 8a | A full restore drill on a new server | Open | Backlog |
| 9 | CI green (`ci-passed`) on the release candidate | Done: rc.1 on the 0097 + 0103 PR; rc.2 on the 0129 PR | `docs/work/0103-report.md`, `docs/work/0129-report.md` |
| 10 | Advisories check (OSV for shipped Maven libraries, `npm audit` for the screens) | Done: 0 advisories, nothing suppressed; it runs in every CI run | `.github/ci/advisories.mjs`, `docs/work/0102-report.md` |
| 11 | Full local proof set on the final head | Done | `docs/work/0103-report.md` |
| 12 | Version shown (About, monitoring, jars, package) | Done: `1.0.0-rc.1` in 0103, `1.0.0-rc.2` in 0129 | `docs/work/0103-report.md`, `docs/work/0129-report.md` |
| 13 | Release notes | Done | `docs/releases/vero-1.0.0.md` |
