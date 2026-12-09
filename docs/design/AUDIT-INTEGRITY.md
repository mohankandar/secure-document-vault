# Audit integrity: a sealed, chained audit trail (VSEC-14)

Task 0133, part 1. Written 2026-12-09. This is the design; part 2 builds it, and `AUDIT-MAP.md` will describe the code.

## The problem

Every audit row is in `audit_events`. Changeset 037 makes the table append-only for the application: triggers refuse
UPDATE, DELETE and TRUNCATE. The database owner account can still drop or disable those triggers, then edit, delete or
add rows, and nothing shows it. The sealed audit report (`audit_reports`) only proves that a report equals what the
database held when the report was made.

## What we protect against, and what we don't

| Someone who has | Can they change the audit without it being detected? |
|---|---|
| The database owner account (or a superuser), but not Vero's server or the key service | **No.** That is the aim of this design. |
| A copy of a database backup | No. They can read rows but cannot make a valid seal. |
| Vero's server (root on it), with its key-service login file | Yes. That person can do anything Vero can do. This stays a stated limit, and the release notes keep saying it: keep server access to a few people. |
| The key service's administrator, and the database | Yes, by unwrapping the audit key. Same limit as for documents. |

## The design in one paragraph

Each entity gets its own **audit key**: a random 256-bit data key from the key service, stored in the database only
wrapped by Vero's existing key-service key. Every audit row gets a **seal** in a new table: an HMAC-SHA256 under the
entity's audit key. The seal covers the row's content, its **number in the entity's chain** (1, 2, 3, …), and the seal
of the row before it. A per-entity **head** says which number and seal come last. Every few minutes, and at every
check, Vero writes the head to an **anchor file** outside the database. A **check** walks the chain, and compares the
end of the chain with the newest anchor.

| What someone does to the audit | How it shows |
|---|---|
| Changes a row | Its seal no longer matches. |
| Deletes a row | A number is missing from the chain. |
| Adds a row | It has no seal, or a seal that doesn't match: making one needs the key. |
| Re-orders rows | The numbers and the "seal before" no longer match. |
| Deletes the newest rows and puts the head back | The chain ends before the newest anchor. |

## The parts

### 1. The audit key (one per entity)

- **Creating it.** The key is made the first time an entity needs it: `KeyService.newDataKey(customer)`. That is the
  same call document encryption uses, under Vero's existing customer key in Vault Transit. The wrapped form goes into
  `audit_seal_keys (key_id, tenant_id, wrapped_key, created_at)`. That table is append-only: the 037 trigger function
  refuses UPDATE, DELETE and TRUNCATE.
- **Using it.** Vero unwraps the key once (`KeyService.unwrap`) and keeps it in memory only. It is never logged, never
  in a diagnostic bundle, and never in the repository.
- **No new Vault key or policy.** Vero's Vault role can already make and unwrap data keys: document storage does it
  for every document. **Nothing is needed from the owner.** Part 2 confirms this against the local key service and
  says so in the report.
- **Who can forge a seal.** The database owner sees only the wrapped key. Unwrapping it needs Vero's Vault login,
  which is bound to Vero's address (task 0102) and kept on Vero's server.
- **One key per entity.** One entity's rows can't be passed off as another's. The seal also covers the entity's ID.
- **Rotation.** When the key service's customer key rotates, the wrapped key can be rewrapped (`KeyService.rewrap`),
  like a document key. A new audit key is never needed. If one ever is, rows name their key (`key_id`), so old seals
  stay checkable.
- **Without a key service.** On a local start with `platform.crypto.enabled=false`, the chain is kept the same way
  but sealed with plain SHA-256: no key. It still catches mistakes, but not someone who wants to forge a row. IT ›
  Status then shows "Audit chain not keyed: no key service" as a warning. This is the same as platform-core's erase
  log, which is keyed only when crypto is on. A release build has crypto on.

### 2. The seal and the chain (new table `audit_seals`)

- **The table.** `audit_seals (audit_event_id primary key → audit_events, tenant_id, chain_seq bigint, key_id, seal
  bytea)`, unique on `(tenant_id, chain_seq)`. It is append-only (the 037 trigger function). The `audit_events`
  table is not changed, so no history is rewritten and no existing query moves.
- **What the seal covers.** `seal(n) = HMAC-SHA256(key, "VERO-AUDIT-1" | tenant_id | n | seal(n−1) | row)`.
  - `row` is the stored row in a fixed form: every column, in order, as the database returns it. `safe_details`
    comes as `jsonb::text`, whose form PostgreSQL fixes. `occurred_at` is in microseconds since 1970.
  - Seals are computed from what the database returned (`INSERT … RETURNING`), not from what Java sent. So the check
    never disagrees with the writer about how JSON is spelled.
- **Where the chain is kept.** In `audit_chain_heads (tenant_id primary key, last_seq, last_seal, key_id,
  updated_at)`. This is the one row the application updates. A change to it shows: it must equal the last sealed
  row, and the anchors.

### 3. Writing: in the same transaction, and short

- The writers stay the three that exist today:
  - `JdbcFoundationRepository.append`;
  - `JdbcFoundationRepository.appendAll`;
  - `JdbcPageViewAuditRepository`'s two inserts.

  Each inserts its row as now, with `RETURNING` the stored form, and hands the row to the sealer.
- **Sealing just before the commit.** The sealer registers a Spring `TransactionSynchronization.beforeCommit` for the
  transaction. It locks the entity's head (`SELECT … FOR UPDATE`), numbers the transaction's rows in the order they
  were written, inserts their seals, updates the head, and the transaction commits.
  - The head lock is held only from `beforeCommit` to the commit, not for the whole transaction. A long
    transaction that writes audit early does not hold up everyone else's audit.
  - Several entities in one transaction are locked in `tenant_id` order, so two transactions can't deadlock.
- **A write without a transaction.** This happens, for example, when a refusal is audited from a controller. That
  write runs in its own short transaction (insert, seal, commit).
- **Rolled-back transactions.** Their rows and seals both vanish, so the chain has no hole.
- **Several Veros on one database.** The head row lock orders them. Each Vero also remembers the last head it saw for
  each entity. A head that goes backwards while Vero runs is reported at once.
- **When the key service is down.** The keys are unwrapped at start, before readiness says ready, and retried like
  the sign-in keys (`SignInKeysCheck`). Once a key is unwrapped, writing needs no key service. If an entity's key
  can't be had, its audit writes fail, so the action fails too: fail closed, `SDV-AUD-019`.

### 4. Existing rows: a start marker, not rewritten history

- At the first start after the upgrade, each entity gets chain row 1. It is a sealed `AUDIT_CHAIN_STARTED` event,
  whose details are:
  - `earlierRows`: how many rows the entity had;
  - `earlierDigest`: SHA-256 over those rows in `(occurred_at, audit_event_id)` order, each in the same fixed form;
  - `earlierUntil`: the newest of them.
- Old rows get no seals and are never rewritten. Because the marker is sealed, the daily full check can still see any
  later change to an old row: the digest no longer matches.
- Readiness waits for the markers, as for a schema step. This takes a few seconds per million rows; part 2 measures
  it.

### 5. Anchors: the end of the chain, outside the database

- **What an anchor is.** A line `time, entity, last_seq, last_seal, HMAC(line)` appended to
  `vero-audit-anchors.log`, in a new folder setting, `sdv.audit.anchor-folder` (`SDV_AUDIT_ANCHOR_FOLDER`).
- **When one is written.** Every 5 minutes (`sdv.audit.anchor-every`), after every check, and when Vero stops.
- **The folder's rules.** They are the same as the erase log folder's (`EraseLogFolder`):
  - one folder for every Vero of an installation;
  - never inside a document volume;
  - not on the database server, and not in the database's backup.

  Vero does not write into the erase log folder itself, because that folder is platform-core's.
- **Without the folder.** The check still finds changed, deleted, added and re-ordered rows. It cannot find the
  newest rows being cut off. IT › Status says "Audit anchors are off" as a warning.
  - New installs: the install guide and the clean-install runbook make the folder a required step.
  - Upgrades: Vero starts without it, with that warning. **Question for the design chat: Q-25 below.**

### 6. The check

- **Incremental check.** It runs every 5 minutes. It checks the rows written since the last anchor it checked: seals,
  numbers, the head, and the anchor.
- **Full check.** It runs daily at `sdv.audit.full-check-at` (default 03:30 in the install's time zone). It covers
  every entity's whole chain, the start marker's digest of the old rows, and every anchor in the file. Rows are read
  in pages of 10,000, and one HMAC takes about a microsecond, so the database read sets the time. Part 2 measures it.
- **On demand.** IT runs it with "Check now" on IT › Status. That writes `AUDIT_INTEGRITY_CHECKED`.
- **What it reports.** Each finding is one kind, with the place it was found:

  | Finding | Where |
  |---|---|
  | changed row | chain number |
  | missing numbers | from–to |
  | row without seal | event ID, time |
  | seal under an unknown key | |
  | chain shorter than the anchor | the database's number and the anchor's |
  | anchor line damaged or missing | |
  | old rows changed | the start marker's digest |
  | head doesn't match the last row | |

  Row contents are never shown, only numbers, IDs and times.
- **Where it shows.**
  - **IT › Status and Operations (Health, Problems).** A Vero check `audit-integrity` (`VeroMonitoringConfiguration`),
    state DOWN, code `SDV-AUD-018`, with screen words chosen by the code, as for the other checks.
  - **The audit.** A sealed `AUDIT_INTEGRITY_FAILED` event, written once per new finding, not once per run.
  - Both sides get audit words for the new actions (the parity test from 0132).
- **What a failure does not do.** It does not stop Vero. Stopping work would hide what is happening, and the audit of
  what people do next is still being sealed. It is a loud problem until IT acknowledges it (section 9).

### 7. The audit export and the sealed report

- **Two new columns.** The CSV export and the sealed audit report get `Chain no.` and `Seal` (hex) on each row. The
  stamp gets one integrity line: "Audit chain checked <time>: rows 1 to N of this entity verified" or "… NOT
  verified: <finding>". The line comes from a check run on the report's rows when the report is made.
- **What the proof is worth.** An auditor holding a report can later have Vero check that the report's rows still
  have the same numbers and seals (Verify, on the same page). An outsider cannot recompute a seal without the key.
  The proof is that Vero, holding the key, says the rows are unchanged; it is not a public signature. This is said
  in the report's help text and the guide.

### 8. Cost per write

| What happens | Cost |
|---|---|
| A transaction with audit rows | One `SELECT … FOR UPDATE` on the head, one batched insert of its seals, one head update. Each HMAC is about a microsecond. |
| The insert | A `RETURNING` clause. |
| Expected extra time | Under 1 ms per transaction, with the head lock held for about that long. |

There is no written budget today. Part 2 measures today's append time first: one row, a batch of 100 rows, and 8
threads writing for one entity. The budget is then this:

- median and p95 per transaction at most 1 ms above today's;
- throughput for one entity at 8 threads at least 80% of today's.

The report gives both sets of numbers.

### 9. When a check fails: what support does

1. Change nothing in the database. Do not "repair" rows: the evidence is the rows as they are.
2. IT downloads the diagnostic bundle (Checks). It carries the findings: numbers and IDs, no contents.
3. Ask whether a database backup was restored. A restore makes the chain end before the newest anchor, and is the
   usual innocent cause.
   - **If it was a restore:** IT presses **Acknowledge** on the finding and writes the reason. Vero writes a sealed
     `AUDIT_INTEGRITY_ACKNOWLEDGED` event naming the finding. The check then counts the current end of the chain as
     the base, and the finding stays in the history.
   - **Anything else** (changed or added rows, a gap, a digest mismatch) is a security incident for the customer's
     security team. The audit export and the sealed reports made before the finding are the evidence.
4. `docs/api/error-codes.md` gets this text for `SDV-AUD-018`, `SDV-AUD-019` and `SDV-AUD-020` (acknowledge refused:
   nothing to acknowledge, or no reason).

### 10. Install and upgrade

- **Changeset 060.** It adds:
  - the tables `audit_seal_keys`, `audit_seals` and `audit_chain_heads`;
  - the append-only triggers on the first two;
  - the indexes.

  No existing row is touched. The schema upgrade check (`Test-SDV-SchemaUpgrade.ps1`) learns 060.
- **First start after the upgrade.** Vero makes each entity's key and start marker, then is ready. The key service
  must be reachable, as it already must be for documents.
- **New setting `SDV_AUDIT_ANCHOR_FOLDER`.** It goes in:
  - the install guide;
  - the clean-install runbook;
  - `SETUP-INSTALL-MAP.md`;
  - the settings list in `application.yml`.

  Start is refused if the folder is inside a document volume or the erase log folder (new code `SDV-AUD-021`).
- **Backups.** The anchor folder is backed up with the erase log, not with the database. Restoring a database alone
  gives the "chain shorter than the anchor" finding. Acknowledge it (section 9).
- **Release documents.** Part 3 closes VSEC-14 in `docs/RELEASE-CHECKLIST.md`, removes the mitigation text from
  `docs/releases/vero-1.0.0.md` (it keeps the "server access" limit above), and updates the security docs.

## What part 2 built differently

Part 2 (task 0133) follows this design except for these points; the code and `AUDIT-MAP.md` are the reference.

- **Anchors are written after each check** (every 5 minutes, `sdv.audit.check-every-ms`, and the nightly full check), and
  only for an entity with no open finding. There is no separate `sdv.audit.anchor-every` and no anchor when Vero stops: a
  stop between two checks loses at most the last 5 minutes' anchor, and the next start's check writes one.
- **The stamp line** of the sealed report comes from an incremental check of the entity when the report is made, not a
  check of the report's rows alone: "N of M rows sealed, chain numbers a to b; audit check at <time>: no problem found"
  or "… K problem(s) open (IT, Status)". Checking a held report's rows again (section 7, "Verify") is not built; the
  report's fingerprint check stays as it was.
- **Partly guarded has its own code,** `SDV-AUD-022` (a warning: no anchor folder or no key service), so the screen's
  words follow the code. `SDV-AUD-018` is only "the check found something".
- **The budget is restated (Q-26 (a), design chat 2026-12-09):** the throughput part of section 8 ("at least 80% of
  today's for one entity at 8 threads") can't hold while one entity's chain is sealed one transaction at a time, in the
  transaction. The budget is now what a user feels: an action's audit write at most 1 ms slower (median and p95, one
  event a transaction), and at least 1,000 sealed transactions a second for one entity. Measured in CI (three runs, the
  same runner for both columns of each):

  | Run | 1 event, median / p95 | 100 events, median / p95 | 8 threads, one entity |
  |---|---|---|---|
  | 57ddea8 | 0.36 / 0.55 → 0.60 / 0.89 ms | 2.67 / 5.87 → 5.40 / 11.18 ms | 8,198 → 2,332 a second |
  | 7180aad | 0.58 / 0.82 → 1.11 / 1.40 ms | 6.14 / 10.91 → 13.23 / 18.00 ms | 4,238 → 1,345 a second |
  | 6605c05 | 0.41 / 0.70 → 0.77 / 1.55 ms | 3.88 / 22.53 → 7.18 / 25.87 ms | 2,689 → 1,117 a second |

  The lock's wait shows on Operations › Health ("Audit chain", from `ChainLockWaits`); several chains per entity are in
  BACKLOG with the trigger "an entity's audit writes pass 50% of the measured rate". Sealing after the commit (Q-26 (b))
  is out: it leaves a window.
- **Q-25 answered (a)** (design chat, 2026-12-09): an upgraded database starts without the folder, and IT › Status warns
  until it is set (`SDV-AUD-022`, what it means and how to set it); a new install doesn't start without it
  (`SDV-AUD-021`). "New install" is read from the schema step's changelog: changeset 060 applied in the same run as the
  first changeset (`AuditIntegrityConfiguration.newInstall`). The upgrade guide has the note.

## Tests part 2 must have

- **Detection** (PostgreSQL, run as the table owner with the triggers disabled, as an attacker would):
  - changing a row;
  - deleting a row (with and without its seal);
  - inserting a row (unsealed, and with a made-up seal);
  - swapping two rows' numbers;
  - cutting the newest rows and putting the head back (found through the anchor);
  - changing a row older than the start marker.
- **No forgery:** a database account without the key can't make a seal that passes.
- **Writing:**
  - a rolled-back transaction leaves no hole;
  - two entities in one transaction get no deadlock;
  - a write outside a transaction is sealed;
  - `appendAll` and the page-view writes are sealed.
- **The key service down at start:** not ready. Down later: writes go on (the key is held).
- **Words:** each new action has screen and export words (parity test), and each new code is in `error-codes.md`.
- **Performance:** the before-and-after numbers above.

## Questions for the design chat

- **Q-25: the anchor folder on upgrade.**
  - (a) **Recommended.** An upgrade without `SDV_AUDIT_ANCHOR_FOLDER` starts with a warning on IT › Status, and a
    new install requires it.
  - (b) Refuse to start without it. This is safer, but an upgrade then needs the IT admin to make a new folder
    first.
