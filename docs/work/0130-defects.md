# Vero defects from 0105, checked and prioritised by the design chat (2026-12-06)

Source: `docs/work/0105-report.md` ("All open points", kind = defect), checked at `772ddd6` (`release/vero-r7`). Numbers (#) are the order in that table. Many screens were rebuilt in v2 since: check each against today's `main` before fixing; strike what v2 already fixed and say so.

## P1: data integrity, audit, compliance
- #20 Redaction: a permanent redaction's reason is stored only in `document_redaction_operations`, and `deletePending` deletes that row on success; the audit leaves the free text out, so why a document was redacted is lost.
- #37 / DOC-004 Security: saving role capabilities has no transaction; `replaceOverrides` deletes then inserts per role, then audits. A failure part-way leaves a role half-saved, unaudited.
- #39 Entities: first start: platform-core's activation commits first; `createEntity` and the audit run after, separately. A failure leaves the entity active with no Vero tenant row or `ENTITY_ACTIVATED`.
- #1 Ingestion: "Save as paused" creates the sending system `ACTIVE`, then pauses it in a second call; if that fails it stays `ACTIVE` with no limits.
- #24 Approvals: `requestPrintOrDownload`, `requestLowerDocument`, `requestLowerRecord` don't run `expireDue` first, so an expired-but-`PENDING` request blocks a new one.
- #29 Retention: a document whose erase is refused after the claim stays `RETENTION_DELETING` (can't be held or quarantined meanwhile).
- #11 Documents: adding a tag the document already has still writes `DOCUMENT_TAG_ADDED`.
- #14 Documents: `DOCUMENT_TEXT_SEARCHED` lacks `sensitivityLevel`, so level-filtered audit reports miss searches.
- #42 Licensing: concurrent seats counted per Vero process; several instances on one database under-count.
- #26 Retention: the retention rule PUT has no expected version; two admins can overwrite each other.
- DOC-005 Retention: the server accepts any number of days; screen and guide stop at 36,500.
- #7 Quarantine: incident and waiting-request lists stop at 200 with no paging; the "may know" filter runs after the cut. (0115b/0118 may have fixed: check.)
- #15 Documents: no clean-up of files left by a failed delete or a crash (`.staging/*.part`), though the code promises one.
- #30 Notifications: `TechnicalWatch` ignores `WorkGate`, so it runs while all work is stopped.
- #43 Operations: the stuck-documents count double-counts a document with several redaction operations.

## P2: wrong behaviour people notice
#2 lengths not checked before the database; #3 activity summary skips the active-tenant check; #4 "Last problem" shows the arrival date; #8 quarantine "oldest first" sorts only within a page; #9 dialog offers incidents already being released; #12 new comment shown in the wrong place; #17 exact identifier match case-sensitive against lower-cased values; #18 Filters drops "Missing documents"; #22 restrictions list dated by the first level, not the latest; #23 expired lowering requests still counted; #27/#55 legal holds say "Contract number" for every install; #28 hold count capped at 200 silently; #31 first watch window fixed at 5 minutes; #32 form allows longer user ID/e-mail than the server; #33 refused download reads "something without permission" in exports; #34 level filter words vs codes in the report stamp; #35 audit-reports tab sends a refused, audited request; #36 activity table columns don't add up; #41 usage file named after the wrong month; #44 key-service checksum replace can silently fail; #51 home page loads forever when the schema fails; #53 a failed record load hides the results; #54 three request kinds all read "Lower the level".

## P3: wording, consistency, small
#19 "SDV" shown instead of Vero; #52 "The 's level"; #56 "Next 50" fixed; #57–#60 empty-list text under an error card; #13/#25/#61 refusals without an `SDV-…` code; #21 duplicate `giveUp` call; #40 licence view's refusal audited under the wrong capability; #62 missing foreign key on `quarantined_documents.release_request_id`; #10 PDF working space ignores its settings; #16 download reads the file twice; #5 in-memory quarantine repository defaults fail open; #6 first batch failure not logged.

## Scripts
#47 `Stop-SDV-OwnerTest.ps1` old jar name (check: may be fixed); #48 `Start-SDV-OIDC.ps1` Windows-only; #45, #46, #49, #50 old scripts that can't run → unused list (owner approves before deleting).
