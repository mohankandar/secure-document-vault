# 0132 report: the other 195 open points, and the unused-code list

Branch `chore/open-points` from `staging` at d7d3bf6 (after 0131). The task file says `main`, but since task 0135
(note N-2) every task branches from `staging` and its PR goes into `staging`. That is how this task was run.
Run 2026-12-09, New York.

## Outcome

Each of the 195 points in `docs/work/0105-report.md` "All open points" that is not a defect was checked against
today's code:

| Sorted into | Points | Where it went |
|---|---|---|
| Fixed now | 86 | In this branch. The map row now says `fixed`, "Fixed in task 0132". |
| Partly fixed | 1 | Audit words. `SENSITIVE_ACCESS_GRANT_RETURNED` is fixed. 10 actions have no words on either side yet (below). |
| Gone | 17 | Already true in today's code. Map row `fixed`, "Gone by task 0132". |
| Later | 43 | `~/dev/sdv/queue/BACKLOG.md` item 9, one line why each. Map row `later`. |
| Unused | 48 | `docs/work/0132-unused.md`; nothing deleted. Map row `unused`. Several points name the same thing, so the file has fewer lines. |

179 map rows were changed. The other 16 points' rows were already gone from the maps (their v1 screens were replaced),
or 0131 had already marked them fixed (`LicenceController.java:59`).

**Item 3, `.gitignore`:** `sdv-storage/` was already ignored (`.gitignore` line 23). No change.

## What changed that you would notice

- **Audit: the screen and the CSV export now word the same actions.** The Audit screen had no words for 26 actions
  that the export words: access requests, refused openings, level raised or lowered, Let IT look, support sessions,
  role conflicts, the field list, the usage file, the diagnostic bundle and the technical view. It now words them the
  same way as the export. The export now words `SENSITIVE_ACCESS_GRANT_RETURNED`. A search across all fields now reads
  "searched all fields" in both places.
  - New check: `auditWords.test.ts` and `AuditSentencesWordsTest` fail when either side has an action the other
    lacks.
  - **Test expectation changed:** `AuditExportTest` expected "searched records and found 2" for a search across all
    fields. That was the old mismatch with the screen, so it now expects "searched all fields and found 2".
- **Field labels are limited on the server.** A field's display label over 200 characters is now refused (FLD-001).
  The screen already stopped at 200. Test: `FieldLabelLengthTest`.
- **Refused document openings record the roles like every other refusal.** They are sorted, without duplicates, from
  `AuditRoles.field`. `DocumentAccessGuard` had its own copy, which neither sorted nor removed duplicates, even though
  its comment said it did. The code was wrong, not the doc. Test: a new case in `RestrictedAttemptRolesTest`.
- **Screen words that said something the code doesn't do:**
  - A draining storage volume reads "Draining, takes no new documents; its documents stay here". It used to say
    "Being emptied", but nothing moves the documents.
  - Restrictions says each reason is kept with its change, not in the audit.
  - A print or download request says "within the time your entity allows (24 hours unless IT changed it)". This is
    the same point as 0105's Sensitivity "24 hours", which was sorted differently in two places; the wording fix was
    chosen.
  - The Sensitivity report card sends a Business admin to the audit report. The audit list needs IT's capability.
  - Problems also names the intake requests that Vero couldn't link to a sending system.
  - The For you toast mentions the e-mail.
  - "Not confirmed" says the 30 days can be changed.
  - The audit's Dates… row says that days are in this computer's time zone.
- **Guides and runbooks:**
  - Business admin guide: the expiry of a request; For you instead of Approvals; releasing a hold on a quarantined
    document; what the reports show; the slow first look at an older Activity period; the cleanup's 100 documents a
    day; the 200 listed audit reports.
  - IT guide: the token lifetime setting.
  - Clean-install runbook: what `platform.monitoring.every` sets.
  - Release-readiness runbook: its "latest migration 010" is history.
- **Scripts:**
  - `Seed-SDV-Demo-Records.ps1` reads `sdv_vero` by default. Its old default, `sdv`, is not the local database.
  - `Start-SDV-OIDC.ps1` names the local Keycloak.
  - The build banner no longer names migration 035.
  - `scripts/README.md` covers macOS.
- **Comments and duplicates:** code comments that no longer matched the code (in about 40 files) now say what the code
  does. Small duplicates are now shared:
  - the attention-list SQL;
  - the search rank numbers;
  - the source-field query;
  - the reports' SHA-256 fingerprint (`ReportFingerprint`);
  - the JSON mapper;
  - `opSummary`, now `opsDetail('platform')`.

  Four unused `var tenant =` locals were dropped; the active-entity check they came from stays. `application.yml`
  now lists, as comments, the timing settings of the quarantine, redaction and report background jobs, with their
  defaults unchanged.
- **New tests:**
  - `LicenceControllerTest`: the licence view and the usage file refuse before reading anything.
  - `JdbcAttentionSqlTest`.

Who may do what is unchanged. No changeset, so the schema upgrade check was not needed.

## Commits

| Commit | What |
|---|---|
| `a11b9e9` | Task file |
| `43c5772` | Comments follow the code; small duplicates shared; DocumentAccessGuard roles |
| `06d3a46` | Audit words on both sides; field label limit; LicenceControllerTest; background-job settings in `application.yml` |
| `2ef0868` | Screen words, guides, runbooks, maps and scripts |
| `c32e809`, `65b92ed` | All map rows marked; the unused list; `ReportFingerprint` in the reports map |

## Kept for later (BACKLOG item 9)

Each of these needs something a clean-up task should not decide alone: an owner decision, a schema change, a new
error code, a security rule change or a refactor. Examples:

- whether identifier search is case-sensitive;
- the indexes and triggers that are missing;
- codes for refusals that only answer BAD_REQUEST;
- the notifications view's direct role check;
- splitting the repositories that serve several ports.

Two points that triage marked "fix now" were moved here:

- The version word when none is known: "development" or "unknown". The owner chooses the word.
- A test of `recoverStale`. It needs its own PostgreSQL test.

The 10 audit actions with no words on either side are in the same item:

- APPROVAL_LINK_USED
- FIRST_START_REFUSED
- INTAKE_FAILED
- the NOTIFICATION_* actions
- RECORD_SENSITIVITY_KEPT and RECORD_SENSITIVITY_SET
- TIME_ZONE_CHANGED

They need new wording, on both sides together.

## Unused list

`docs/work/0132-unused.md` has a "Delete" part and a "Keep" part:

- **Delete:**
  - backend code that only tests reach;
  - code that nothing calls;
  - ten endpoints that no screen calls. Two of them have no capability check: `foundation/context` and
    `capacity-banner`.
  - frontend leftovers;
  - old scripts, including the four from 0131 (#45, #46, #49, #50).
- **Keep:** `AUD-017` (the database's triggers send it), `SYS-010` (retired), and the protected `Start-SDV-Local.ps1`.

The owner item is `OWNER-QUESTIONS-2026-12-07.md` item 7, "Approve deleting the unused list". The recommendation is
to approve the Delete part. Four endpoints wait for the screen decisions in BACKLOG item 9.

## Checks run

| Command | Result |
|---|---|
| `pwsh ./Build-SDV-All.ps1` (full build with tests) | BUILD SUCCESS. sdv-web: 940 tests, 0 failures, 69 skipped (the PostgreSQL tests: they run in CI). The other modules' tests: 0 failures. |
| `cd frontend/sdv-ui; npm test` | 47 files, 431 tests passed |
| `cd frontend/sdv-ui; npm run typecheck` | passed |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 490 of 490 files mapped |
| Schema upgrade check | Not run: no changeset |
| Screen tour | Not run (it needs the app running; CI doesn't run it). Its two changed texts, the request window and the Sensitivity card, are updated in `e2e/sdv-screen-tour.spec.ts` with the screens. |

0132 done
