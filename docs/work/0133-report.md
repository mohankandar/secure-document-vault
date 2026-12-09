# 0133 report: tamper-evident audit trail (VSEC-14)

Part 1 (the design) is PR #125. Part 2 (the build) is PR #126. Part 3 (the
release documents) follows in its own PR.

## Part 2: what was built

- **Every audit row is sealed and chained in the same transaction.**
  - Each entity has a key from the key service: a data key, stored only wrapped.
  - Each row's seal is HMAC-SHA256 over the row as stored, its number in the entity's chain, and the seal before.
  - Changeset 060 adds `audit_seal_keys`, `audit_seals` and `audit_chain_heads`. Seals and keys are append-only, like
    `audit_events`.
  - A row that can't be sealed rolls its action back (`SDV-AUD-019`).
  - Rows from before the chain stay as they are. A sealed `AUDIT_CHAIN_STARTED` row records how many there were and
    their digest.
- **Anchors outside the database.** Each entity's chain end goes to `vero-audit-anchors.log` in
  `SDV_AUDIT_ANCHOR_FOLDER`, after each check. This lets the check find cut-off newest rows and an old database put back.
- **The check.** It runs on new rows every 5 minutes, on every row at 03:30, and on "Check now". What it finds shows in
  three places:
  - IT › Status ("Audit integrity") and the `audit-integrity` check (`SDV-AUD-018`);
  - a sealed `AUDIT_INTEGRITY_FAILED` event, written once per finding;
  - IT acknowledges a finding with a reason (`AUDIT_INTEGRITY_ACKNOWLEDGED`, `SDV-AUD-020`).
  A restore of the database alone is the one innocent cause. Acknowledging it clears both of its findings.
- **The export and the sealed report.** The CSV export gets `Chain no.` and `Seal` on each row. The sealed report's
  stamp gets an "Audit chain" line.
- **Q-25 (a).** A new install doesn't start without the anchor folder (`SDV-AUD-021`). An upgraded database starts, and
  IT › Status warns until the folder is set (`SDV-AUD-022`).
- **Q-26 (a).** Operations › Health, "Audit chain", shows the wait for the entity's chain lock and the busiest second.
  BACKLOG item 10 holds several chains per entity, with its trigger.

## Tests that prove it

`AuditIntegrityPostgresTest` (12 tests, PostgreSQL, run as the table owner with the triggers off) finds each of these:

- a changed row;
- a deleted row, with and without its seal;
- an added row, without a seal and with a made-up one;
- re-ordered rows;
- cut-off newest rows (through the anchor), with the acknowledgement;
- a changed row from before the chain.

It also shows:

- a rolled-back transaction leaves no hole, and two entities in one transaction are fine;
- page views are sealed;
- with the key service down, writes go on once the key is held;
- an entity whose key can't be read doesn't stop the check of the others;
- new-install detection.

Unit tests:

- `AuditSealTest`, `FileAuditAnchorsTest`, `AuditIntegrityControllerTest`, `ChainLockWaitsTest`, `VeroMonitoringTest`;
- the export tests;
- `SealedAuditReportServiceTest` (the stamp line).

Frontend: `auditIntegrity.test.tsx` (the words, the IT › Status block, the Health panel).

## Performance (Q-26 answered (a): the budget is restated)

`AuditWritePerfPostgresTest` measures without and with sealing in the same run, on the same CI runner:

| Run | 1 event a transaction, median / p95 | 100 events a transaction, median / p95 | 8 threads, one entity |
|---|---|---|---|
| 57ddea8 | 0.36 / 0.55 → 0.60 / 0.89 ms | 2.67 / 5.87 → 5.40 / 11.18 ms | 8,198 → 2,332 a second |
| 7180aad | 0.58 / 0.82 → 1.11 / 1.40 ms | 6.14 / 10.91 → 13.23 / 18.00 ms | 4,238 → 1,345 a second |
| 6605c05 | 0.41 / 0.70 → 0.77 / 1.55 ms | 3.88 / 22.53 → 7.18 / 25.87 ms | 2,689 → 1,117 a second |

The first budget asked for at least 80% of today's throughput at 8 threads. That missed: 20% at first, 28% to 42%
after the lock was shortened from five round trips to two.

The restated budget is met:

- an action's audit write is at most 1 ms slower;
- one entity takes at least 1,000 sealed transactions a second.

## Changed tests (said here, as the rules ask)

- `AuditExportTest` and `RestrictedNamesInAdminViewsTest` expect the two new CSV columns and the two new fields.
- `VeroMonitoringTest` fills the audit check's values.
- `SenderProfileServerContractTest` gives its server an anchor folder, because CI's database is a new install.

## Checks run

| Command | Result |
|---|---|
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS. sdv-web: 970 tests, 0 failures, 82 skipped (the PostgreSQL tests run in CI and in the schema check) |
| `pwsh ./Test-SDV-SchemaUpgrade.ps1` (7180aad) | PASS in 400 s. Step 4zl: 060's three tables are there, empty and append-only. Step 4f includes AuditIntegrityPostgresTest. The first two runs failed, and both failures were fixed: the script didn't list 060's new tables, and two tests were wrong (a deployment ID too long; a restore's second finding) |
| `pwsh ./Test-SDV-CleanInstall.ps1` | PASS in 88 s. Step 2g: a new install without the anchor folder is refused with SDV-AUD-021 |
| `cd frontend/sdv-ui; npm test`, `npm run typecheck` | 48 files, 439 tests passed; typecheck passed |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 506 of 506 files mapped |
| CI on PR #126 | Green on 6605c05; the last commit's run is in the PR |

## Part 3

Documents only; no code changed.

- `docs/RELEASE-CHECKLIST.md`: 1a "Its fixes" is Done; 1b (VSEC-14) is Done, with PRs #125 and #126.
- `docs/releases/vero-1.0.0.md`:
  - New since the owner's test: the sealed audit trail and the anchor folder setting (`SDV_AUDIT_ANCHOR_FOLDER`, needed on
    a new install).
  - Known limits: the old VSEC-14 text and its mitigation are removed. What stays is the server-access limit: someone with
    the database's owner account and also the key-service login and the anchor folder could rewrite the audit unseen.
  - The measured figures from CI and the restated budget (Q-26 (a)), and that Operations › Health shows the chain lock's
    waits.
- `docs/work/security-findings.md`: VSEC-14 is Fixed (task 0133, PRs #125, #126), with what is left.
- Earlier reports (0096, 0103, 0129, security-findings-2) still say VSEC-14 is open; they are records of their day and
  are not changed.

### Checks run (part 3)

| Command | Result |
|---|---|
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 506 of 506 files mapped |
| CI on PR #127 (part 3) | Green before merge (the run is in the PR) |

0133 done
