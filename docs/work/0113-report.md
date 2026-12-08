# Report 0113: UI v2, part 3 (the document viewer)

Date: 2026-12-08 (New York)
Branch: `feat/ui-v2-viewer`, into `release/vero-v2`
Outcome: DONE in code and checks. It was not seen running, and the screen tour was not run (see "Not checked").

`release/vero-r7` had not moved, so nothing was merged first. There is no server change, no schema change and no new dependency.

## What was done

All under `frontend/sdv-ui/src/r7/`.

1. **Toolbar.**
   - The role rules are unchanged; the Business admin's actions stay greyed.
   - New **Reading view** (button and key F). F does nothing while typing, or while a dialog, sheet or More is open.
   - Below 1024 px, everything after Download moves under **More**.
2. **Panels.**
   - The document list, the pages and the details all open each time the viewer opens.
   - ⇤ and ⇥ fold the side panels until another record opens. Reading view hides both.
   - From 1200 px the three sit side by side. From 900 px the details open over the pages. Below 900 px both side panels become bottom sheets.
3. **Zoom and pages.**
   - Opens at Fit width (at most 880 px). Zoom runs 50–250 % in 25 % steps, plus Fit width and Fit page. The last zoom is remembered (`vero.viewer.zoom`).
   - The page and zoom bar floats at the bottom and stays visible, also while redacting.
   - Pages scroll continuously and load only near the screen, through today's endpoint and viewing.
   - The scale asked of the server is rounded up to the next 0.25, so folding a panel does not load every page again.
4. **Long records and long PDFs.**
   - With 60+ documents, the list shows "Document n of N" and an "All N documents" list with a filter (name, date, pages).
   - With 100+ pages, only the thumbnail rows near the screen are drawn.
5. **Thumbnails.**
   - Each shows its page number; the current page is outlined.
   - Marks: a count of Find matches, and a black bar on pages marked for redaction in this session.
   - Not possible with today's data: redactions already applied (the server does not say where they are), and comment dots (comments have no page).
6. **States and dialogs.**
   - All earlier ones are kept. A failed opening is now an error card with Try again.
   - The Ask tab is a shell shown only in development; nothing is sent.
7. **Dark theme and iPad.**
   - All colours come from tokens; pages stay on paper white.
   - On an iPad, a sideways swipe turns a page and moves to the next document past the end. Pinch zooms.
8. **Let IT look** (the server side is task 0110b).
   - **Who can grant.** Anyone who opened the document. It is hidden for IT admins, in a quarantine review and for a quarantined document. For Highly Confidential, or a level not known, it is greyed: "Never for Highly Confidential documents."
   - **The dialog.**
     - Who in IT, picked from the server's list.
     - Ticket or reason, 3 to 200 characters, with a count.
     - 15, 30 or 60 minutes (30 first).
     - Refusals use the new words for `SDV-ITL-001` to `-005`.
   - **Ending early.** The granter's open looks at the document sit at the top of the Activity tab, each with "End now".
   - **IT's side.**
     - The new IT tab "Access granted" (`#/tenant/it-look`) lists the looks and refreshes every 30 s.
     - Opening one shows a dark banner (who granted it, why, the countdown, Done), the pages and a Technical view panel.
     - Nothing else is there: no Find, download, print, redaction, level, comments or tags.
     - The view closes when the countdown ends or the server answers `SDV-ITL-004`.
     - It calls only `/api/v1/it/it-look/…` and `GET /api/v1/operations/documents/{id}` (IT's own permission; audited `DOCUMENT_TECHNICAL_VIEWED`). It never calls a business endpoint.

**Q-10, thumbnails.** The 0112 report said the thumbnails would use the new first-page endpoint. They do not. They keep the viewer's own previews endpoint (`/viewer/previews`, inside the viewing, 12 at a time, only for thumbnails on screen). That endpoint already serves small pictures for every page, and the first-page endpoint draws only page 1. So no server change was needed. This was raised as Q-10 (for information); it has no answer yet.

**Code moves.**
- `DocInfo` moved to `ViewerInfo.tsx`, `SecurePage` to `ViewerPages.tsx`, the rail to `ViewerRail.tsx`, and `docKind` to `viewerRules.ts`. `Viewer.tsx` now only puts them together.
- New: `ItLook.tsx`, `itLookRules.ts` and `viewerRules.ts`, with their tests and two render tests.

**Changes people will notice.**
- Opens at Fit width (it was Fit page).
- Folds are no longer remembered across reloads, as the task asks; the old key `sdv.r7.viewer.docsFolded` is gone.
- Quarantine and Level now reach phones through More.
- Esc leaves Reading view first.
- Esc in the Quarantine dialog no longer also closes the viewer (a fix).
- "The 's level" now reads "The contract's level".

**Maps.** SCREENS, DOCUMENTS-STORAGE and SECURITY maps updated.

## Commands run

| Command | Result |
|---|---|
| `cd frontend/sdv-ui; npm test` | 28 files, 195 tests passed |
| `npm run typecheck` | clean |
| `npm run build` | built (the usual over-500 kB chunk warning) |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 471 of 471 mapped |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS; sdv-web 875 tests, 0 failures, 65 skipped |

No existing test was changed. Only the `SDV-ITL` cases were added to `problemWords.test.ts`.

The screen tour (`e2e/sdv-screen-tour.spec.ts`) was updated:
- The steward finds Redact under More on an iPad.
- The "fold remembered across reload" check became: fold, Reading view, and "opens with all panels again".
- "Access granted" joins the IT tabs.

## Not checked

- The viewer was not seen running, and `npm run ui:capture` was not run. Sign-in goes through Keycloak, and the test users' passwords were not used.
- **Owner:** please run the screen tour once with the app started.

## Points for the owner

1. **IT's list does not name the document.** The server's look list has no document name or record number. IT sees "Let IT look · a document", and the banner shows the document type, not the contract number on the board. Naming it needs a server change.
2. **"Any IT admin" is not offered.** The server needs one named person. IT admins are listed by user ID, because the server sends no display names.
3. **Where IT's looks live.** For now they are under a new tab, "Access granted". The board puts them under Status, which arrives in task 0116.
4. **Technical view.** The board's "File matches its fingerprint" is not available from the server.
5. **Wording.** The dialog says "You can end it any time under Activity". The board says "Recent activity", but the viewer's tab is called Activity.
6. **Who may grant.** A Business admin can grant a look too, because the server allows anyone with `VIEW_PDF`. The board shows a steward.

0113 done
