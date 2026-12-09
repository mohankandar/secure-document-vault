# Report 0115: UI v2, part 5 (Quarantine)

Date: 2026-12-08 (New York)
Branch: `feat/ui-v2-quarantine`, into `release/vero-v2`
Outcome: PARTIALLY DONE. The page is built and checked. The exact tile counts and today's "n of 25" wait for Q-13, which asks for a small server change.

`release/vero-r7` had not moved. No server change, schema change or new dependency.

## What was done

All under `frontend/sdv-ui/src/r7/`.

1. **Tiles, groups and rows.**
   - Tiles: Documents held now, Open incidents, Release requested, Released (last 30 days). Each tile filters the list.
   - Groups: Open, and Released (folded).
   - Rows are plain: name, "documents · how · who", date, status chip, ›. The list still pages 50 at a time.
   - **Counts:** the server gives no summary, so the tiles count the incidents loaded so far (`quarantineRules.ts` › `quarantineTileCounts`, one function). While more pages exist they read "N+", and the tile's title says so.
   - "Released (last 30 days)" counts released incidents whose `closedAt` falls in the last 30 days.
2. **The incident opens from the right, over the list** (`QuarantinePanel.tsx`). Below 900 px it is a bottom sheet. It holds:
   - the summary and Exposure report;
   - Request release of whole incident, offered by today's rule (`mayAskRelease`), with its dialog;
   - every banner: preparing, releasing, release requested ("under For you"), the declined release with its reason (task 0114b, only for the person who asked), and documents not shown;
   - documents to review, with Open and Release… and paging;
   - "Released one by one" for the incident's creator;
   - the limit line "Releases one by one: up to 25 a day" (`oneByOneLine`). Today's count isn't available from the server (Q-13). `SDV-QUA-012` keeps its words.
3. **New incident by filter and Exposure report.** Restyled, with today's text and rules: the count first, Select all N, and the CSV export with its reference and fingerprint. The Exposure report now opens inside the incident panel, with "← Incident" to go back.
4. **Dark theme** from tokens. **iPad:** rows take two lines, the panel is a sheet, tables become rows, and targets are at least 44 px.

New files: `QuarantinePanel.tsx`, `QuarantineExposure.tsx`, `quarantineRules.ts`, plus tests. `Quarantine.tsx` was rewritten; the old list, incident page and Exposure drawer inside it are gone, along with their CSS. `QuarantineDialog`, which the record panel and the viewer use, is unchanged.

**What people will notice.**
- The incident opens over the list instead of replacing it.
- The header button reads "New incident by filter".
- "One by one" is now "Chosen documents", the board's words. That is the one test expectation changed on purpose (`quarantineWords.test.ts`).
- The release button reads "Release…".
- The release-request toast says "under For you".

**Maps.** SCREENS and QUARANTINE (screen files, functions, tests and the two open points' new places).

## Commands run

| Command | Result |
|---|---|
| `cd frontend/sdv-ui; npm test` | 30 files, 264 tests passed |
| `npm run typecheck` | clean |
| `npm run build` | built (the usual over-500 kB chunk warning) |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 474 of 474 mapped |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS; sdv-web 880 tests, 0 failures, 65 skipped |

The e2e tour was updated but not run: the app wasn't started. **Owner:** please run `npm run ui:capture` once.

## Points for the owner

1. **Q-13.** Exact tile counts and "n of 25" need two small read-only server additions, and this is a UI task. The screen is ready for both; only `quarantineTileCounts` and `oneByOneLine` change. If you answer A, it follows as 0115b.
2. "Released (last 30 days)" counts released incidents by the day they closed. Is that the meaning you want?
3. The tiles filter the list. The board shows them as buttons but doesn't say what they do.
4. An old point stays open: `QuarantineDialog` still offers incidents that are being released, and the server refuses them with `SDV-QUA-008` (QUARANTINE-MAP open points).

0115 partially done: exact tile counts and today's one-by-one count wait for Q-13 (a small server change); everything else is built and checked.
