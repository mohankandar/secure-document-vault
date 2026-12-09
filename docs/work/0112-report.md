# Report 0112: UI v2, part 2 (Records and live matches)

Date: 2026-12-08 (New York)
Branch: `feat/ui-v2-records`, into `release/vero-v2`
Outcome: DONE. Some limits are listed under "Simplified, and why".

`release/vero-r7` had not moved, so nothing was merged first.

## What was done

### Server (item 2, and Q-9)

- **Live matches: `POST /api/v1/business/live-matches`** (`BusinessExperienceService.liveMatches`).
  - It is the existing search everywhere, first page of 5. It keeps the same 2 to 100 characters (`SDV-SCH-001`) and the same fields.
  - A sensitive field is never tried, so it is never matched partly (task 0078, VSEC-202).
  - People see the same records as in a search, with the same `restrictedLevel`. The clearance always comes from the person's role: the body takes only `sourceId` and `text`, and any other field is refused (400).
  - The audit event is the search's own, `BUSINESS_SEARCH`, with `live: true`. The audit log reads "… while typing" on the screen and in the export. The typed text is never stored.
  - The screen calls it once typing has paused for 250 ms, so each call is one search and one audit event.
  - It is a POST so the typed text never appears in an address or an access log.
  - Rate limit: search has no limit of its own (only the shared busy answer, `SDV-SYS-018`), so live matches has none either.
- **First-page picture: `GET …/documents/{id}/viewer/first-page`**. Q-9 was answered B by the design chat for the owner.
  - It needs `VIEW_PDF` and the same level, entity and "available" checks as opening.
  - It is never given for a Highly Confidential document, even to a person who may open it. That refusal is a new code, `SDV-DOC-015`, listed in `docs/api/error-codes.md` and in the screen words.
  - The picture is 240 px wide and always watermarked with the person and the time.
  - No viewing is needed or made, so it is not an opening and it is not in Recently viewed.
  - It is audited as `DOCUMENT_PREVIEWED` with `inPlace: true`, once per document, person and day (UTC), under a database lock. The log reads "saw the first page of … in Records".
  - Page views have no limit of their own, so neither does this. Task 0113 uses the same endpoint for the viewer's thumbnails, as the answer asks.

### Screens (items 1, 3 to 6)

Home and Records are now **one Records page** (`#/workspace/search`). `#/home` still opens it. The Home tab is gone and the tab is named "Records".

- **Start state:**
  - The greeting, and one box whose placeholder comes from the source's own fields, with "Filters · N" and Search.
  - **The filter row**: Source first, Anywhere, then each of the source's fields with how it matches (a lock and "whole name" for sensitive fields), the date fields, Received, Last updated, Missing documents, "All filters · N", and Clear. A used filter turns dark with its value and ×.
  - Recently viewed (each row has "Open documents →") and Needs attention, side by side.
  - The Ask Vero card is removed.
- **All filters** is the panel from the right, full height on iPad width.
- **Live matches while typing:**
  - Up to 5 records, each with the field that matched, the typed part marked, the document count and "Open documents →".
  - Then "Or only in one field", then "Search everywhere for … ↵".
  - The hint "*Field* is protected: it matches the whole name only…" shows when a sensitive field could hold the text and nothing else matched.
- **Typed dates** (`typedDates.ts`): "closing date 11/01 to 11/30", "last 30 days", "November", "since 11/01". The screen shows "Vero reads this as: …" before Enter. Days are read month first, as on the boards.
- **Results:**
  - The count line with the fields that matched, Sort, and Expand or Hide all documents.
  - A table, or rows below 1024 px wide.
  - ▸ shows the record's documents in place as cards. Each card has the first-page picture, name, pages and level, and "redacted" where it applies. Restricted, temporarily unavailable and Highly Confidential documents show a card without a picture. "Still expected: …" is a dashed card.
  - One click on a card opens the viewer. When a search finds one record, its documents open at once.
  - "Record details" opens today's record panel in the right-hand panel (a bottom sheet on iPad).
  - Under the table: "Up to 25 records per page · you only see records your role allows", and the pager.
- **States:** one record, no matches (Remove filters, Open all filters), nothing to search yet, error card, and loading.
- **Dark theme and iPad** work through the tokens alone. On iPad, documents scroll sideways.
- **Business admin** (item 6): the same Records page, read-only. It shows Standard ("Internal") and Confidential documents, with notes and tags. Download, Print and Quarantine show greyed with "Ask a Document steward", in the record panel and the viewer. The Business admin now has a Records tab beside Admin.

### Which records' documents load

**Expand all loads only rows on screen.** Showing a row's documents loads its record (`GET …/records/{ref}`), and each load is audited as a record opening.
- Records loads a row's record only once its document strip is on screen.
- So "Expand all" on 25 results does not open 25 records that nobody scrolled to.
- This follows the rule the owner set for pictures. Pictures load the same way.

## Moved or changed for people (nothing removed)

**Moved:**
- Home is now Records' start state (`#/home` still works).
- Old files deleted: `Home.tsx`, `Workspace.tsx` and `QuickSearch.tsx`, along with their `home-*` and `ws-*` page CSS.
- Their pieces moved:
  - the record panel: `RecordPanel.tsx`
  - match marking: `recordMarks.tsx` `MatchMark`
  - `useMediaQuery`: `ui.tsx`
- New files:
  - pages: `Records.tsx`, `RecordsStart.tsx`, `RecordsFilters.tsx`, `RecordsResults.tsx`, `LiveMatches.tsx`
  - pure rules: `typedDates.ts`, `recordSearchRules.ts`, `liveMatchRules.ts`, `readOnlyActions.ts`
- Every limit, message and code stays: 2–100 characters, 512 per field, 25 per page, the remembered source, Recently viewed loaded once per visit, and the restricted, unavailable and quarantine marks.

**Behaviour people will notice:**
- **Row click:** clicking a row (or pressing Space, → or ←) shows its documents. Enter or "Record details" opens the panel.
- **Search box:** it keeps its text after a search. Changing the source keeps the Anywhere text and dates, but drops field values.
- **Viewer:** its back button reads "Records".
- **Business admin:** now lands on Records first, because Records comes before Admin in the tab order.
- **Recently viewed:** also reloads when Clear brings back the start state, so a record just opened shows.

## Simplified, and why

- **Sort** reorders the page shown (best match or last updated). The server has no sort parameter.
- **A source's date field** matches one day, as the server does today. A typed range on such a field is read back but not applied; Received and Last updated ranges work fully.
- **"Show N results"** in All filters reads "Show results": the number isn't known before the search runs.
- **The screen tour** (`e2e/sdv-screen-tour.spec.ts`) was updated for the new page but not run, because the app was not running. Some selectors may need adjusting against the live app.

## Tests added

- **Server:**
  - `QuickSearchTest`: 5 live-match tests (five records, audited live; never a sensitive field; the 2–100 rule with nothing audited when refused; role scoping the same as search; another entity's source).
  - `LiveMatchesControllerTest` (3): roles that may search; every other role refused `SDV-ROL-006` and audited; a request can't bring its own clearance.
  - `DocumentViewerServicePreviewsTest`: 3 picture tests (small, watermarked, no viewing, audited in place, once a day; Highly Confidential refused, even for those who may open it; the opening checks kept).
  - `SecurePdfViewerControllerPreviewsTest` (+1): the picture needs `VIEW_PDF` and is never stored.
  - `JdbcPageViewAuditRepositorySqlTest` (+1): the once-a-day SQL and its lock.
  - `AuditExportTest`: the "while typing" and "first page … in Records" sentences.
- **Screens:**
  - `typedDates.test.ts`, `recordSearchRules.test.ts`, `liveMatchRules.test.ts`, `recordsPieces.test.tsx`
  - `auditWords.test.ts`
  - `searchRouting.test.ts`: changed because the old `modeHint` became `panelHint`, with the same hints.

## Commands run

| Command | Result |
|---|---|
| `mvn -o test -pl sdv-web -am -Dtest=QuickSearchTest,LiveMatchesControllerTest,AuditExportTest` | 25, 3 and 8 passed |
| `mvn -o test -pl sdv-web -am -Dtest=DocumentViewerService*Test,ErrorCodesDocumentedTest,SecurePdfViewerControllerPreviewsTest,JdbcPageViewAuditRepositorySqlTest` | all passed (Previews 8, PageView 10, error codes 3, controller 3, SQL 5) |
| `cd frontend/sdv-ui; npm run typecheck` | clean |
| `cd frontend/sdv-ui; npm test` | 24 files, 152 tests passed |
| `cd frontend/sdv-ui; npm run build` | built |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 465 mapped, 0 left out |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS: sdv-web 875 run, 0 failures, 65 skipped (PostgreSQL-only); sdv-setup 14; frontend built |

`npm run ui:capture` was not run, because the app was not running.

## Maps

- API-MAP: both endpoints.
- AUDIT-MAP: `BUSINESS_SEARCH` live, and `DOCUMENT_PREVIEWED` in place with its lock.
- SECURITY-MAP: the picture's rules.
- SCREENS-MAP: the Records page replaces the Home and Records sections; source files updated.
- RECORDS-SEARCH-MAP, INGESTION-MAP, QUARANTINE-MAP, SENSITIVITY-REDACTION-MAP: names of the moved files.
- `docs/api/error-codes.md`: `SDV-DOC-015`.

## No other product's name or behaviour in code: yes

## Questions

Q-9 is answered and built. New points for the owner, none blocking; each has a default already built:
- The Business admin lands on Records rather than Admin. Built: Records first.
- The greyed buttons stay focusable (`aria-disabled`), so a screen reader reads "Ask a Document steward". Built: focusable.
- Range searches on a source's date fields need a server change. They are one day today; a typed range is shown but not applied.

0112 done
