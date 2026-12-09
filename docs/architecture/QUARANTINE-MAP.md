# Quarantine map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

When documents may have been delivered to the wrong place or leaked, a Steward puts them in **quarantine**: they stay
stored, but everyone except a reviewer who can open their level sees them only as "temporarily unavailable", and the
retention cleanup leaves them alone. Documents are grouped in **incidents**: one document at a time, or (Restricted
Steward only) every document matching a filter, with no upper limit. Reviewers release documents one by one; a whole
incident is released only when a Steward asks and a Business Admin who did not ask approves. An **exposure report** says
who opened, read, printed or downloaded each document before it was quarantined.

## Who uses it

| Role | Capability | What they do |
|---|---|---|
| Document Steward | `QUARANTINE_DOCUMENTS` | Quarantines one document (Standard, Confidential), reviews and releases documents of levels they can open, asks for a whole release, reads and exports the exposure report |
| Restricted Steward | `QUARANTINE_DOCUMENTS`, `QUARANTINE_BY_FILTER` | All of the above for every level, plus quarantine by filter |
| Business Admin | `APPROVE_SENSITIVE_ACCESS` | Approves or declines a whole-incident release, one at a time, never their own |
| Everyone else | none | Sees a quarantined document as "temporarily unavailable" (`SDV-QUA-001`) |
| Vero itself (`SYSTEM`, actor `vero`) | none | Background job: writes the rows of filter incidents, carries out approved whole releases, fills old rows' levels, expires requests, closes empty incidents |

Screens:

- `frontend/sdv-ui/src/r7/Quarantine.tsx` (task 0115): the Quarantine tab (`Quarantine`, `IncidentList`, `IncidentRow`,
  `NewIncident`, `FilterCount`) and `QuarantineDialog`, which `RecordPanel.tsx` (record panel) and `Viewer.tsx` open.
- `QuarantinePanel.tsx`: one incident, from the right over the list (a bottom sheet below 900 px): `IncidentPanel`,
  `IncidentBody`, `ReleaseDialog`, `AskReleaseDialog`. `QuarantineExposure.tsx`: the Exposure report inside that panel
  (`ExposureView`, `ExposureBody`). `quarantineRules.ts`: the tile counts (`quarantineTileCounts`, task 0118: from the
  server's summary, "…" while it loads, "—" when it didn't, never a number guessed from the pages), `mayAskRelease`,
  `oneByOneLine` ("today: n of 25" from `singleReleasesToday`) and the row and banner words.
- `frontend/sdv-ui/src/r7/quarantineWords.ts`: the words and small rules of those screens.
- `frontend/sdv-ui/src/r7/ForYou.tsx` and `ForYouPanel.tsx`: Business Admin's whole-incident release requests in For you, with the incident's documents in the decision panel (approvals map).
- Tab shown when the session has `QUARANTINE_DOCUMENTS` (`Shell.tsx`, `store.tsx`).

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Quarantine one document into a new incident (name, reason) or an open one | `QuarantineController.quarantineDocument` › `QuarantineService.quarantineDocument`, `createIncident`, `place`; `Quarantine.tsx` `QuarantineDialog` | `POST /api/v1/quarantine/documents` (201) | `quarantine_incidents`, `quarantined_documents`, reads `documents` | `QUARANTINE_INCIDENT_CREATED` (new incident), `DOCUMENT_QUARANTINED` |
| Count the documents a filter would quarantine now | `QuarantineController.count` › `QuarantineService.countMatching`, `filter`; `JdbcQuarantineRepository.matchStats`; `Quarantine.tsx` `NewIncident`, `FilterCount` (live count after 400 ms) | `POST /api/v1/quarantine/filter/count` | reads `documents`, record values, `quarantined_documents`, `quarantine_incidents` | none |
| Quarantine everything matching a filter, if the count is still the one seen; the first batch of rows at once, the rest in the background | `QuarantineController.quarantineByFilter` › `QuarantineService.quarantineByFilter`; `JdbcQuarantineRepository.startFilterBlocking`; `Quarantine.tsx` `NewIncident.submit` | `POST /api/v1/quarantine/filter` (201) | `quarantine_incidents` (filter, cut-off, expected count), `quarantined_documents` | `QUARANTINE_INCIDENT_CREATED`, then `DOCUMENT_QUARANTINED` per row (`byFilter: true`) |
| Treat a document as quarantined by an open filter incident before its row exists | `JdbcQuarantineRepository.filterBlocked`, `blockedBy`, `isQuarantined`, `quarantined` (used by `DocumentAccessGuard`, retention, record views) | (every document path) | `quarantine_incidents`, `quarantined_documents`, `documents` | none |
| Write a filter incident's rows in batches, continue after a restart | `QuarantinePreparationScheduler.prepare` › `QuarantineService.prepare`, `prepareBatch`; `JdbcQuarantineRepository.findPreparing`, `lockPreparation`, `prepareBatch`, `advancePreparation` | none (scheduled) | `quarantine_incidents`, `quarantined_documents` | `DOCUMENT_QUARANTINED` per row; `QUARANTINE_INCIDENT_CLOSED` (actor `vero`) when nothing is left in force |
| List incidents (open first, newest first) with their counts, only those the person may know, 50 a page (task 0108: who may know is decided in the query, before the page is cut) | `QuarantineController.incidents` › `QuarantineService.incidentPage`, `mayKnow`; `JdbcQuarantineRepository.findIncidents` (`Visibility`, `IncidentAfter`); `Quarantine.tsx` `Quarantine`, `IncidentList`, `IncidentRow`, `Pager`; the open-incident picker reads pages with `openQuarantineIncidents` (at most 1,000 open; task 0117: none being released, `takesDocuments`) | `GET /api/v1/quarantine/incidents?after=` → `{items, next}` | `quarantine_incidents`, `quarantine_release_requests` | none |
| Task 0118 (0115b, Q-13): the four tile counts, exact: documents held by open incidents, open incidents, open ones with a waiting request, released (closed) in the last 30 days (`RELEASED_WINDOW_DAYS`, `closed_at >= now − 30 days`, as the screen counted). Who may know an incident is the list's rule (same `Visibility`, in the query); documents are the incidents' kept in-force counts at the levels the person reviews only (rows without a level count only for who reviews every level); for who reviews every level an open filter incident still being prepared counts the greater of its expected count and its rows in force (as the screen's `inQuarantineCount`). Waiting means `PENDING`, as the list's `releaseRequested` (no expiry run here). One read of `quarantine_incidents`, no new index | `QuarantineController.summary` › `QuarantineService.summary`, `reviewable`; `JdbcQuarantineRepository.summary` (`QuarantineRepository.Summary`); `Quarantine.tsx` `Quarantine` (`quarantineSummary`, read again with the list), `IncidentList`; `quarantineRules.ts` `quarantineTileCounts` | `GET /api/v1/quarantine/summary` → `{documentsHeld, openIncidents, releaseRequested, releasedLast30Days}` | `quarantine_incidents`, `quarantine_release_requests` | none |
| Open one incident, a page of 100 documents at a time, only levels the person can open; task 0118: `singleReleasesToday`, this person's single releases of this incident in the last 24 hours, from `QuarantineService.singleReleasesToday` (the one count the limit uses) | `QuarantineController.incident` › `QuarantineService.incident`, `page`, `cursor`, `pageKey`; `QuarantinePanel.tsx` `IncidentPanel` (reloads every 3 s while preparing or releasing) | `GET /api/v1/quarantine/incidents/{incidentId}?after=…` | `quarantine_incidents`, `quarantined_documents`, `documents`, `quarantine_release_requests` | none |
| Release one document (a reason of 3 to 500 characters) | `QuarantineController.release` › `QuarantineService.releaseDocument`; `QuarantinePanel.tsx` `IncidentPanel.release`, `ReleaseDialog`; the screen's limit line `quarantineRules.ts` `oneByOneLine` ("Releases one by one today: n of 25", from the incident view's `singleReleasesToday`; only "up to 25 a day" when no whole number came) | `POST /api/v1/quarantine/documents/{documentId}/release` | `quarantined_documents` (may first write the row of a filter-blocked document), `quarantine_incidents` | `DOCUMENT_QUARANTINE_RELEASED` (and `DOCUMENT_QUARANTINED` when the row is written here); `QUARANTINE_INCIDENT_CLOSED` and `QUARANTINE_RELEASE_EXPIRED` when the incident empties |
| Show the incident's creator every single release | `QuarantineService.singleReleases`; `QuarantinePanel.tsx` "Released one by one" | (inside the incident view) | `quarantined_documents` | none |
| Ask for the release of a whole incident | `QuarantineController.requestRelease` › `QuarantineService.requestIncidentRelease`; `QuarantinePanel.tsx` `IncidentPanel.askRelease`, `AskReleaseDialog` (offered by `quarantineRules.ts` `mayAskRelease`) | `POST /api/v1/quarantine/incidents/{incidentId}/release-request` (201) | `quarantine_release_requests` | `QUARANTINE_RELEASE_REQUESTED`; notice `APPROVAL_WAITING` |
| List waiting whole-release requests (name, counts, levels, dates; never a reason), 50 a page, oldest first, with the total waiting | `QuarantineReleaseController.pending` › `QuarantineService.pendingReleasePage`, `requestView`; `JdbcQuarantineRepository.findPendingRequests`, `countPendingRequests`; `ForYou.tsx` (`incidentReleaseRequests`, `Pager`; the For you count adds `total`) | `GET /api/v1/admin/quarantine-releases?after=` → `{items, next, total}` | `quarantine_release_requests`, `quarantine_incidents` | `QUARANTINE_RELEASE_EXPIRED` for requests that ran out |
| Task 0114: the documents of an incident whose release waits, for the For you decision panel: 50 a page in the review list's order, by primary identifier, level, received date, pages and whether still in force (never a title, file name, document ID or reason); only while a release waits (else `SDV-QUA-010`); the approver reviews no quarantine, so the rule is the one of opening: levels their clearance opens are listed, the others counted (`hiddenCount`). Not audited, like the exposure report on screen | `QuarantineReleaseController.documents` › `QuarantineService.releaseDocuments` (`page`, `hidden`); `JdbcQuarantineRepository.findPendingRequest`, `findPage` | `GET /api/v1/admin/quarantine-releases/incidents/{incidentId}/documents?after=` → `{documents, hiddenCount, next}` | `quarantine_release_requests`, `quarantined_documents`, `documents` | none |
| Approve or decline one request; task 0114b: a decline needs a reason of 3 to 500 characters (`SDV-QUA-004`), stored in `quarantine_release_requests.decline_reason` (changeset 056); the person who asked sees who declined, when and why in the incident (`IncidentView.declinedRelease`, from `findLastDeclined`, while nothing new waits); the audit says only `declineReasonGiven` | `QuarantineReleaseController.approve` / `decline` › `QuarantineService.decide`; `ForYou.tsx` › `Decisions.decide` (`decideIncidentRelease`) | `POST /api/v1/admin/quarantine-releases/{requestId}/approve`, `POST …/{requestId}/decline` | `quarantine_release_requests`, `quarantine_incidents.release_request_id` | `QUARANTINE_RELEASE_APPROVED` or `QUARANTINE_RELEASE_DECLINED`; notice `INCIDENT_RELEASED` on approval |
| Carry out an approved whole release in batches of 1000 | `QuarantinePreparationScheduler.prepare` › `QuarantineService.release`, `releaseBatch`; `JdbcQuarantineRepository.findReleasing`, `lockReleasing`, `releaseBatch` | none (scheduled; first batch at approval) | `quarantined_documents`, `quarantine_incidents` | `DOCUMENT_QUARANTINE_RELEASED` per document (by the approver), `QUARANTINE_INCIDENT_CLOSED` |
| Fill the level of rows written before changeset 039 | `QuarantinePreparationScheduler.prepare` › `QuarantineService.fillLevels`; `JdbcQuarantineRepository.findLevelGaps`, `fillLevels` | none (scheduled) | `quarantined_documents` | none |
| Exposure report: per document, who opened, read pages, saw previews, searched text, printed or downloaded it before its quarantine; counts by level | `QuarantineController.exposure` › `QuarantineService.exposure`, `exposureDocuments`, `actionWords`; `JdbcQuarantineRepository.findExposure`; `QuarantineExposure.tsx` `ExposureView` | `GET /api/v1/quarantine/incidents/{incidentId}/exposure?after=…` | reads `audit_events`, `quarantined_documents`, `quarantine_incidents` | none |
| Export the exposure report as CSV (streamed, with reference and SHA-256 fingerprint) | `QuarantineController.exportExposure` › `QuarantineService.openExposureExport`, `StreamedExposure.writeTo`; `QuarantineExposure.tsx` `ExposureView.exportCsv` | `GET /api/v1/quarantine/incidents/{incidentId}/exposure/export` (header `X-SDV-Export-Reference`, file `vero-quarantine-exposure-<date>-<ref>.csv`) | same as above | `QUARANTINE_EXPOSURE_EXPORT_STARTED` before the first byte, `QUARANTINE_EXPOSURE_EXPORTED` (rows, documents, fingerprint) at the end |
| Expire waiting requests whose time ran out | `QuarantineService.expire` (run before request, list and decide); `JdbcQuarantineRepository.expireRequests` | (inside the calls above) | `quarantine_release_requests` | `QUARANTINE_RELEASE_EXPIRED` (actor `vero`) |
| Refuse a quarantined document to anyone but a reviewer, and only for reading and correcting | `DocumentAccessGuard.requireOpenable` (access map), asking `QuarantineRepository.isQuarantined` | (viewer, download, print, records) | `quarantined_documents`, `quarantine_incidents` | refusal audited by `DocumentAccessGuard` |

Incident counts (`document_count`, `released_count`, counts by level and in force, `first_received_at`,
`last_received_at`) are kept on `quarantine_incidents` by database triggers (`039-quarantine-counts-trigger.sql`), so no
screen reads a whole incident.

## Rules and limits

- `QUARANTINE_DOCUMENTS` is needed for everything under `/api/v1/quarantine` except the filter; else 403 `SDV-QUA-002` (`QuarantineController.actor`).
- Quarantine by filter (count and confirm) needs `QUARANTINE_BY_FILTER`; else 403 `SDV-QUA-003` (`QuarantineController.filterActor`).
- Whole-release decisions need `APPROVE_SENSITIVE_ACCESS`; else 403 `SDV-APR-005` (`QuarantineReleaseController.approver`).
- Quarantining, reviewing or releasing a document needs a Steward who can open its effective level; else 403 `SDV-QUA-002` (`QuarantineService.requireReviewable`, `Clearance.canReviewQuarantined`).
- Quarantine by filter needs clearance for every level (Highly Confidential); counting by a sensitive field needs it too; else 403 `SDV-QUA-002` (`QuarantineService.quarantineByFilter`, `countMatching`).
- Name 1 to 200 characters; reason 3 to 500 characters (incident, single release, release request); else 400 `SDV-QUA-004` (`QuarantineService.name`, `reason`; also database checks in `036-quarantine.sql`; the screens use the same numbers in `quarantineWords.ts`).
- Filter: both received days (`YYYY-MM-DD`, whole UTC days, `to` not before `from`); a field value needs a sending system; each field must be searchable for that system; a value at most 512 characters and not empty after normalising; else 400 `SDV-QUA-004` (`QuarantineService.filter`, `day`). The screen repeats the first checks (`quarantineWords.ts` `filterProblem`).
- A sensitive field's value is kept and compared only as its fingerprints; a sensitive field without fingerprints matches nothing (fail closed) (`QuarantineService.filter`).
- Confirming a filter needs the count seen (`expectedCount` of at least 1) to equal the count now; else 400 `SDV-QUA-004` (none given) or 409 `SDV-QUA-009` (changed) (`QuarantineService.quarantineByFilter`). There is no upper limit.
- A filter incident quarantines every matching document received up to its cut-off (the latest received time when confirmed), unless a release after the confirmation freed it (`JdbcQuarantineRepository.blockedBy`).
- Unknown or deleted document: 404 `SDV-QUA-005`. A document deleted by retention (`EXPIRED_DELETED`, `RETENTION_DELETING`) or already quarantined: 409 `SDV-QUA-006` (`QuarantineService.requireQuarantinable`). One quarantine in force per document (unique index on rows with `released_at is null`).
- Unknown incident, or one the person may not know of: 404 `SDV-QUA-007` (`QuarantineService.requireKnown`). A person knows an incident when they review every level, made it, or can open at least one of its documents (`mayKnow`).
- Adding to, or asking about, a released incident or one being released: 409 `SDV-QUA-008`.
- Release request: one waiting at a time, not while the incident is being prepared or released, and only when every document in force is of a level the asker can open; else 409 `SDV-QUA-010` or 403 `SDV-QUA-002` (`QuarantineService.requestIncidentRelease`).
- Deciding: the request must be `PENDING`, not the decider's own, and (on approval) the incident not still being prepared; else 409 `SDV-QUA-010`; an unknown request is 404 `SDV-QUA-010` (`QuarantineService.decide`). Requests expire after the approvals waiting time (`ApprovalSettings.pendingWindow`).
- Releasing a document that is not quarantined: 409 `SDV-QUA-011`.
- One person may release at most 25 documents of one incident one by one in 24 hours; more go through the whole release: 409 `SDV-QUA-012` (`QuarantineService.SINGLE_RELEASES_A_DAY`, checked under the incident lock with `singleReleasesToday`, the same count the incident view shows).
- The summary (task 0118) needs `QUARANTINE_DOCUMENTS` (else 403 `SDV-QUA-002`), counts only what the list would let the person know of and never a document of a level they can't open, and is not audited (`QuarantineService.summary`).
- An incident closes (`RELEASED`) only when nothing is in force and it is not still being prepared; a waiting request then expires (`QuarantineService.closeIfEmpty`).
- Lists: incidents and waiting requests 50 a page (`LIST_PAGE`, task 0108), keyset on (status, created, id) and (requested, id); review and exposure pages of 100 (`PAGE`); background batches of 1000 (`BATCH_SIZE`); export pages of 1000 (`EXPORT_PAGE`). A bad page cursor: 400 `SDV-QUA-004`.
- A row whose level is unknown counts as Highly Confidential (fail closed) (`JdbcQuarantineRepository.insertQuarantine`, `prepareBatch`, `fillLevels`; `QuarantineService.requestView`).
- Reasons stay in the quarantine tables, never in the audit; no view carries a file name, title or content; a Business Admin never sees a reason (`QuarantineService` class comment, `ReleaseRequestView`).
- Every JSON answer is `Cache-Control: no-store, private, must-revalidate` (`QuarantineController.noStore`, `QuarantineReleaseController.noStore`); the CSV export is `no-store` (`QuarantineController.exportExposure`).
- A quarantined document is refused to everyone but its reviewers with 403 `SDV-QUA-001`, the same answer whatever its level; reviewers may read and correct, never print or download (`DocumentAccessGuard.requireOpenable`).
- The background job does nothing while the work gate is closed (database version mismatch or erase-log stop) (`QuarantinePreparationScheduler.prepare`, `WorkGate`).

## Settings

| Setting (environment variable) | Default | What it changes | Read by |
|---|---|---|---|
| `sdv.quarantine.prepare-batches-per-run` | 20 (at least 1) | Batches per job run, for each of prepare, release and fill levels | `QuarantinePreparationScheduler` |
| `sdv.quarantine.prepare-initial-delay-ms` | 10000 | Wait after start before the first job run | `QuarantinePreparationScheduler` |
| `sdv.quarantine.prepare-delay-ms` | 2000 | Pause between job runs | `QuarantinePreparationScheduler` |
| `sdv.approvals.pending-days` (`SDV_APPROVALS_PENDING_DAYS`) | 7 | How long a whole-release request waits before it expires | `ApprovalSettings.pendingWindow` |
| `sdv.approvals.tenant-pending-days` (`SDV_APPROVALS_TENANT_PENDING_DAYS`) | empty | Per-tenant override of the above | `ApprovalSettings.pendingWindow` |

The three `sdv.quarantine.*` settings exist only as defaults in code; they are not in `application.yml`.

## Tests

- Service rules: `QuarantineServiceTest` (with `InMemoryQuarantineRepository`; task 0108: `incidentsComeAPageAtATimeAndHiddenOnesNeverCrowdOutVisibleOnes`; task 0118: `theSummaryCountsOnlyIncidentsAndLevelsThePersonMayKnow`, `theSummaryCountsAFilterIncidentBeingPreparedWhole`, and `releasingOneByOneIsLimitedAndTheCreatorSeesIt` checks `singleReleasesToday` against `countSingleReleases`).
- The list query on real tables (filter before the cut, pages add up to the list): `QuarantinePostgresTest.theIncidentListFiltersBeforeItCutsAndPagesOnItsOrder`; the summary query (task 0118): `QuarantinePostgresTest.theSummaryCountsWhatTheListShowsAndNoLevelThePersonCantOpen`.
- Real tables: `QuarantinePostgresTest`, `QuarantineFilterBlockingPostgresTest` (20,000 documents), `QuarantineScalePostgresTest` (a quarter of a million documents).
- Web and roles: `QuarantineControllerTest` (task 0118: `onlyStewardsReadTheSummaryAndItCarriesTheFourCounts`).
- Access while quarantined: `QuarantineAccessTest`, `RecordQuarantineReadTest`.
- Frontend: `quarantineWords.test.ts`, `quarantineRules.test.ts`, `quarantinePieces.test.tsx`.

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/quarantine/QuarantineService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/QuarantineRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/quarantine/JdbcQuarantineRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/quarantine/QuarantineController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/quarantine/QuarantinePreparationScheduler.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/QuarantineReleaseController.java` (also approvals)
`frontend/sdv-ui/src/r7/Quarantine.tsx`
`frontend/sdv-ui/src/r7/QuarantinePanel.tsx`
`frontend/sdv-ui/src/r7/QuarantineExposure.tsx`
`frontend/sdv-ui/src/r7/quarantineRules.ts`
`frontend/sdv-ui/src/r7/quarantineWords.ts`

Related, described in other maps: `DocumentAccessGuard`, `Clearance`, `QuarantineLookup` (access), `ApprovalSettings` and `ForYou.tsx` (approvals), retention cleanup (`JdbcRetentionRepository`). Changesets: `036-quarantine.sql`, `038-quarantine-filter-blocking.sql`, `039-quarantine-scale.sql`, `039-quarantine-counts-trigger.sql`.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-application/src/main/java/com/sdv/platform/application/quarantine/QuarantineService.java:275` | fixed | The first preparation batch's failure is swallowed with no log line (the same at line 740 for the first release batch); the job retries, but nobody can see why it failed. **Fixed in task 0131:** both catches log a warning naming the incident, with the exception (`QuarantineServiceTest.aFailedFirstPreparationBatchIsLoggedAndTheIncidentStillStands`). |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/quarantine/QuarantineService.java:417` | fixed | Incidents and waiting requests were cut at 200 with no paging, and the "may know" filter came after the cut. **Fixed in task 0108 item 3:** 50 a page with Next and First page, the filter in the query (`findIncidents`), and the waiting total from the server. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/quarantine/QuarantineService.java:143` | unused | A public constructor that "tells nobody (tests)" lives in production code for tests only. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/quarantine/JdbcQuarantineRepository.java:636` | unused | The `prefix` parameter of `facts` is never used (every caller passes ""). Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/quarantine/QuarantinePreparationScheduler.java:26` | fixed | `sdv.quarantine.prepare-batches-per-run`, `prepare-initial-delay-ms` and `prepare-delay-ms` (lines 26, 33, 34) are not in `application.yml` or the guides. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/quarantineWords.ts:27` | fixed | `oldestFirst` re-sorts each server page by received date, mixing in-force and released rows, while the server pages in force first by quarantined time (`QuarantineService.page`), so "Oldest first" is true only inside one page. **Fixed in task 0131:** `oldestFirst` removed; the panel keeps the server's order (in force first, then released, each oldest quarantined first) across pages (`quarantinePieces.test.tsx`). |
| `frontend/sdv-ui/src/r7/quarantineRules.ts:112` (`mayAskRelease`) | later | The screen hides "Request release" when any document is hidden (`hiddenCount` counts released ones too) and says only a Restricted steward can ask (`quarantineRules.ts:140`), while the server refuses only when a hidden document is still in force (`QuarantineService.java:653`). **Later (task 0132):** BACKLOG item 9. |
