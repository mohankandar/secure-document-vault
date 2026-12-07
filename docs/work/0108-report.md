# 0108 report: P1 fixes, part 2 (seats, clean-up, paging, watch, counts)

Branch `fix/p1-operations` from `release/vero-r7` at `a5a49f1` (the 0107 merge). The task file was committed first (`c42cd15`). Each item was planned from its area map in `docs/architecture/`; the code was opened only for the lines changed. Four items were real defects; item 5 was not a defect (the map was wrong and is corrected).

## Per item

| # | Plan check (at the start commit) | What changed | Tests added and run | Commit |
|---|---|---|---|---|
| 1 (#42) | Real. `SeatMeter` kept active people in each process's memory; `UsageJob` wrote each process's own daily peak, so two Vero instances each counted only their own people. | New changeset **054**: table `usage_active_seats` (entity, keyed person hash, last seen; primary key entity and person; index on last seen). `ActiveSeats` records the meter's recent people (upsert keeps the later time), counts the people seen within the window across all instances (each person once) and deletes rows older than 1 hour. `UsageJob` shares this Vero's people, takes the count across instances, and the day's peak is the highest of this Vero's own peak, the count across instances and what was already written today (`UsageJob.combined`). The person is stored only as a keyed hash (`NamedSeats.keyed`, context `usage-active-seat:<entity>`), never a name. Named seats unchanged. | `ActiveSeatsPostgresTest` (two meters on one database: the same person on both counts once; two people on two instances count two; old rows removed); `UsageSeatPeakTest` (the peak rule). Licensing and usage tests rerun. | `88c6af6` |
| 2 (#15) | Real. `.staging/*.part` files left by a broken upload, and stored files no row names, stayed forever; `DocumentIntakeService.java:711` promised a "later operational reconciliation" that did not exist. | `LeftoverFilesJob` (daily at 03:30, `sdv.storage.leftovers.cron`) waits for `WorkGate`, then on every local storage volume removes `.staging/*.part` files and stored files older than the minimum age that no row names (`document_storage_refs`, both sides of `document_redaction_operations`, `sealed_originals`). Only exact Vero file shapes are touched and links are never followed (`LocalFilesystemLeftovers`). One `STORAGE_LEFTOVERS_REMOVED` audit event per volume and run, in the volume's entity (counts only, zeros too), and a log line. Settings `sdv.storage.leftovers.enabled` (default true) and `sdv.storage.leftovers.min-age-hours` (default 24; below 1 refuses to start). The comment at `DocumentIntakeService.java:711` now points to the job. | `LocalFilesystemLeftoversTest` (2), `LeftoverFilesJobTest` (3: old part and orphan removed, fresh part and referenced file kept, closed gate does nothing), `LeftoverFilesPostgresTest` (the reference query on real tables, with redaction and sealed-original rows). | `95a3020` |
| 3 (#7, #28) | Real. `QuarantineService.java:417` and `:683` cut incidents and waiting release requests at 200 with no paging, and the "may know" filter ran after the cut, so an older incident a Steward may see could be pushed out by ones they can't. `LegalHolds.tsx:111` showed the capped list length as the number on hold. | Incidents and waiting requests come **50 a page** (`LIST_PAGE`), keyset on (status, created, id) and (requested, id). The visibility rule (all levels, or the creator, or a document at a level the person reviews) is now in the query (`JdbcQuarantineRepository.findIncidents`), before the limit. `GET /api/v1/quarantine/incidents?after=` returns `{items, next}`; `GET /api/v1/admin/quarantine-releases?after=` returns `{items, next, total}`; a bad `after` is `SDV-QUA-004`. Screens: the Quarantine list, Approvals' release requests and their counts page with the same **Next 50 / First page** pager as Restrictions (moved to `ui.tsx`; Restrictions has no "Previous", so neither do these); the open-incident picker reads the open ones page by page (at most 1,000); the Approvals badge counts the server's `total`. **#28:** the legal holds list is not paged; when full it says "200 or more" and "The newest 200 shown" (`HOLD_LIST_MAX`, also used by Keeping documents). | `QuarantineServiceTest.incidentsComeAPageAtATimeAndHiddenOnesNeverCrowdOutVisibleOnes` (61 hidden incidents newer than the one visible one: the Steward still sees it; a Restricted steward pages 50 + 11, each once; bad cursors refused), the release test checks `total`; `QuarantinePostgresTest.theIncidentListFiltersBeforeItCutsAndPagesOnItsOrder` (the same on real tables; pages of 7 add up to the whole list in order); `approvalsWaiting.test.ts` (2). `QuarantineServiceTest` 24, `QuarantineControllerTest` 4; frontend `npm test` 108, typecheck clean; the screen tour reads the paged list. | `d074a4b` |
| 4 (#30, #31) | Real. `TechnicalWatch` read and sent while `WorkGate` was closed; its first window after a start was a fixed 5 minutes whatever `watch-delay-ms` said. | `TechnicalWatch.run` returns at once while the gate is closed; the first window is one interval (`sdv.notifications.watch-delay-ms`), then each starts where the last ended. | `TechnicalWatchTest` (3): nothing read or sent while closed; first window one interval; attempts made while closed are counted at the next open round. | `f390b59` |
| 5 (#43) | **Not a defect.** `document_redaction_operations` is unique on (`tenant_id`, `document_id`) since changeset 007 (`007-permanent-corrective-redaction.sql:49`) and no later changeset drops it, so the left join at `JdbcOperationalRepository.java:183` (and the list at `:210`) gives at most one row per document. A test "with two redaction operations" can't be written: the database refuses the second row. | `OPERATIONS-MAP.md`'s open point corrected to "not a defect", with the reason. No code change. | none (nothing to test; the unique key is the proof). | `ee5c411` |

## New things

- **Changeset 054** `054-usage-active-seats`: table `usage_active_seats`. Checksum in `changeset-checksums.txt`. `Test-SDV-SchemaUpgrade.ps1` checks it (step 4zf) and leaves the table out of its "other tables unchanged" compare.
- **Audit action:** `STORAGE_LEFTOVERS_REMOVED` (`AUDIT-MAP.md`, 97 actions; sentences in `AuditSentences.java` and `auditWords.ts`).
- **Error codes:** none new (`SDV-QUA-004` is reused for a bad list page).
- **Settings:** `sdv.storage.leftovers.enabled`, `sdv.storage.leftovers.min-age-hours`, `sdv.storage.leftovers.cron`.
- **API change:** the two quarantine list endpoints now answer a page object instead of a bare list. Their only callers are Vero's screens and the screen tour, both updated.

## Maps updated (same branch)

- `DATA-MAP.md`: changeset 054 and the `usage_active_seats` section (40 tables).
- `ENTITIES-LICENSING-MAP.md`, `README.md`, `SETUP-INSTALL-MAP.md`, `LOCAL-DEV-MAP.md`: seats across instances.
- `DOCUMENTS-STORAGE-MAP.md`: the leftover job (function row, settings, tests, sources; the open point marked fixed). `AUDIT-MAP.md`: the new action.
- `NOTIFICATIONS-MAP.md`: the watch and the gate. `OPERATIONS-MAP.md`: item 5.
- `QUARANTINE-MAP.md`, `API-MAP.md`, `SCREENS-MAP.md`: paging, endpoints, `Pager` in `ui.tsx`. `HOLDS-RETENTION-ERASE-MAP.md`: "200 or more".
- The open points these items close are marked "fixed" (or "not a defect") with the item, not deleted.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 443 of 443 files mapped.

## Decisions taken (owner not asked, per the queue rule)

- **Item 1:** without a key service (no keyed hash possible), concurrent seats stay counted per instance, as before (no log line for that case). Rows are kept 1 hour, longer than the active window, and deleted by the same job.
- **Item 2:** several Vero instances may each run the job; removing is idempotent, so the worst case is two audit events for one night. A file that fails to delete is counted (`failed`) and tried again the next night.
- **Item 3:** page size 50, chosen by the server. "Next 50 / First page" as on Restrictions (no "Previous", which Restrictions doesn't have either). Legal holds stay a single list of at most 200 with "200 or more": the list has no stable cursor today, and the task allowed this.
- **Item 5:** no code change; see the table.

## Checks run

Per item, from `backend/`: `mvn -pl sdv-web -am test -Dlicence.build=development -Dtest=<classes> -Dsurefire.failIfNoSpecifiedTests=false` with the classes listed above, all passing (the `*PostgresTest` classes are skipped there and run in the schema upgrade check). `ChangesetChecksumBaselineTest` passing. From `frontend/sdv-ui/`: `npm run typecheck` clean, `npm test` 18 files, 108 tests passed.

### Full local proof set on the final head

Run on `fc1640d` (build, clean install, tour) and `9b07dc0` (schema upgrade); the commits after `fc1640d` change only PostgreSQL-only tests (skipped by the build) and the schema script's expected test count.

| Check | Result | Time |
|---|---|---|
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS; sdv-web 829 tests, 0 failures, 60 skipped (PostgreSQL-only); sdv-setup 14, 4 skipped | 98 s |
| `pwsh ./Test-SDV-SchemaUpgrade.ps1` (scratch `sdv_schema_test`, `-From 052`, so 052 to 054 applied) | PASS; step 4f (the PostgreSQL-only tests, 60, none skipped, including `ActiveSeatsPostgresTest`, `LeftoverFilesPostgresTest` and both `QuarantinePostgresTest` tests) | 466 s (4f 445 s) |
| `pwsh ./Test-SDV-CleanInstall.ps1` | PASS (54 changesets, app user rights, starts and stops) | 89 s |
| `pwsh ./Test-SDV-DemoSeed.ps1 -WithTour -TourSteps …` with `SDV_KEEPING_RULE_REGRESSION=1` (Vero on 8291, screens on 5193; the owner's test on 8280/5183 untouched) | Seed check passed; Approvals and legal holds, Restrictions, Quarantine, Sign-in, Business Administrator, First start, Without a session, IT Administrator: 8 passed (bulk approval skipped, opt-in) | 361 s |
| The same with `SDV_BULK_APPROVAL_REGRESSION=1`, steps Approvals, Quarantine, Bulk approval | 3 passed; `ui:compare` passed | 336 s |
| `npm run typecheck`, `npm test` | clean; 18 files, 108 tests | under 1 min |

Checks slower than 5 minutes: the schema upgrade (466 s) and the two tour runs (361 s, 336 s).

**What the first proof runs found (fixed on this branch, my own test faults, no product code changed):**
- `ActiveSeatsPostgresTest` expected 3 old rows deleted; the right number is 2 (one person was seen again later). The test was corrected, not the code.
- `QuarantinePostgresTest`'s test insert needed a `timestamptz` cast and the scope `DOCUMENT` (the table's check); the schema script expected one test in that class, now two.
- CI's first run on PR #94 did not compile: `LocalFilesystemLeftovers` and its test were never committed, because `.gitignore`'s `sdv-storage/` (meant for local storage folders) also matches the module `backend/sdv-storage`. Both added with `git add -f`; no other source file is ignored. The `.gitignore` line is left as it is (the module's other files are tracked already); a later task may anchor it.
- The demo seed's "seed run 2 changed nothing" failed on `usage_active_seats`, which the running Vero's usage job writes, like `usage_named_seats` (already left out). It is now left out too, and so is `report_activity_days` (the 0107 flaw, same cause), so the tour no longer needs `SDV_REPORTS_ACTIVITY_COUNT_INITIAL_DELAY_MS`.

## Owner test steps (on the screens)

1. **Seats (item 1).** Licence page: the concurrent seats are as before with one Vero. With two Vero instances on one database (not the usual set-up), the same person signed in on both counts once. Nothing new to click.
2. **Left-over files (item 2).** Nothing to click: the job runs at 03:30. The next morning, Audit log: one event per storage volume, "… cleaned up a storage volume: N unfinished and M unused files removed" (counts only; usually 0 and 0). To turn it off: `sdv.storage.leftovers.enabled=false`.
3. **Quarantine paging (item 3).** Quarantine as a Steward: the list shows open incidents first; with more than 50, "Next 50" and "First page" appear under the list and the heading says "50+". A Document steward sees an incident that has a Standard or Confidential document even when many newer Highly Confidential incidents exist. Approvals as a Business admin: with more than 50 whole-incident release requests, the card pages the same way and the "N waiting" badge counts them all. Legal holds: with 200 or more holds, the heading says "On hold now · 200 or more" and "The newest 200 shown".
4. **Technical watch (item 4).** IT notifications: after a start, the first technical alert covers at most one watch interval (5 minutes by default); while Vero is waiting for a schema upgrade, no technical alert is sent.
5. **Stuck documents (item 5).** Platform operations: the stuck-documents count is unchanged (it was right).

No other product's name or behaviour in code.

## Merge

PR into `release/vero-r7` from `fix/p1-operations`, merged on green `ci-passed` as a merge commit; the PR and merge commit are in `QUEUE.md` (row 27i).

0108 done
