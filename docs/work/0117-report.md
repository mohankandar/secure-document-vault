# 0117 report: UI v2, part 7 (iPad, dark, accessibility, screen tour, coverage)

Branch `feat/ui-v2-finish` from `release/vero-v2` (9b414be); `release/vero-r7` had not moved (3ff33c9). UI only: no backend file changed.

**The app could not be started for this task.** Port 8280 is held by the owner test run (`Start-SDV-OwnerTest.ps1`, started 2026-12-07 21:19; its screens process had already stopped). `Start-SDV-Local.ps1` refuses an unverified process, and I did not stop the owner's run. Asked in QUESTIONS Q-15. So everything below was done and checked from the code; the live walk, the screenshots and the coverage check against the running app follow as 0117b once Q-15 is answered.

## 1. iPad (from the code)
- Touch (`@media (pointer: coarse)`, block `/* ---------- Task 0117 */` at the end of `r7.css`): every control at least 44 px. This covers small buttons, inputs and selects, the viewer's zoom bar and page field, report chips and day buttons, segment and report sub-tabs, the Problems and live-match chips, the top bar's "Go to", the account menu, and labels around a tick or radio. `.v-switch` keeps its look with an invisible 44 px target.
- For you: its ticks now sit in a 44 px label. A hidden tick can't be ticked by touching its place.
- Tables: plain `.v-table` tables become rows below 900 px (was 768), as SPEC §10 and the other v2 pages.
- The Admin report sub-tabs scroll sideways instead of wrapping.
- 11 hover rules moved inside `(hover: hover) and (pointer: fine)` so nothing sticks on touch. The only hover-revealed control, For you's tick, also shows on keyboard focus; on touch it is reached with Select (SPEC §6).
- Side panels were already sheets below 900 px.

## 2. Dark
- 22 hard-coded colours in the CSS now come from tokens. New tokens with dark values: `--on-kind`, `--dim-soft`, `--knob`, `--info-bg`, `--info-line`, `--info-ink`, `--mark-bg`, `--shadow-paper`. The light theme looks the same.
- Three separate dark-only overrides were removed, now carried by the tokens: danger button text, the info banner and the search-match highlight.
- The undefined `--surface-3` was replaced.
- Visible differences: the "attention" amber is the SPEC kind orange. In dark, danger text uses `--on-ink`, and the switch knob is grey when off.
- TSX inline styles had no hard-coded colours.

## 3. Accessibility
- No positive `tabIndex`. Clickable rows already had `tabIndex` and Enter/Space. Every field has a label, every icon-only button an `aria-label`, and every dialog and panel `role="dialog"`/`alertdialog` with `aria-modal` and a label.
- Focus rings:
  - Tabs, group tabs, sub-tabs, segments and top-bar tabs draw their ring inside, because the scroll row clipped it.
  - Clickable table rows get an outline.
  - Several pieces whose own shadow hid the ring now show it, including the "Go to" box, which had `outline: none`.
- Reduced motion: presses no longer shrink, the top bar and account menu don't animate, and the viewer's page jump doesn't scroll smoothly (`ui.tsx` `scrollBehavior`).

## 4. Screen tour
`e2e/sdv-screen-tour.spec.ts` has two new tests:
- "Every v2 state on iPad…" (ipad project, real touch): every state at 820×1180 and 1180×820, light and dark.
- "Every v2 state in the dark theme" (desktop, 1440×1000).

States: Records start, results, All filters, record panel; Viewer as Business user, Restricted steward and Business admin; the Let IT look dialog (cancelled, nothing granted); Quarantine and an incident; For you and its decision panel; Admin rules and oversight; IT Status; Operations in a 30-minute support session the test grants and ends. Sign-in ended is shot at all five sizes. Shots go to `.runtime/ui-checks/0117/`.

**Not run** (app not running, Q-15), so no screenshots are attached yet.

## 5. Coverage check (against the code; not the running app)
Every board's "Covers:" line, `Coverage.dc.html` and SPEC §3–§10 were checked against the code. Everything is built, built differently on purpose (recorded in the 0112–0116 reports), or waits on the server (Q-13, Q-14, Q-16, and the reports' open points).

The UI-only gaps found were fixed here:
1. **Quarantine a document** offered incidents being released, which the server refuses (`SDV-QUA-008`). The picker now leaves them out (`liveApi.ts` `takesDocuments`). This closes a QUARANTINE-MAP open point.
2. **Empty lines under error cards**: Sending systems, Storage (kept a skeleton), Operations Problems and Audit log no longer show an empty or loading line after a failed load. Four SCREENS-MAP open points closed.
3. **Outside product name** in the Sending systems placeholder: now "For example: sdv/loan-origination-client" (Independence rule; Q-14 small point).
4. **Records sort by primary identifier** (board RecordsC "Contract number"): a page-only sort, named by the record's own identifier label, numbers in order (`sortPage`, `effectiveSort`). "Received, newest first" would need the server to send a received date per record.
5. **Records words now as on the board**:
   - "There’s nothing to search yet" now adds "If you expected records, tell your IT team."
   - "No records match" now says "Check the spelling, remove a filter, or try another source."

New gaps needing the server, asked as Q-16: per-service response time on Health, and For you for Business users. Left as they are: the Main board's six status colours (3 tones today; not in the SPEC) and a "Search by…" empty state (the board doesn't make its meaning clear).

## Still to walk with the running app (0117b)
- `npm run ui:capture` (the two new tests and sign-in), looking at every shot.
- iPad:
  - plain tables as rows at 820 px, especially any without `data-label`;
  - the 44 px rules don't break the zoom bar, the account menu, the report day buttons or the filter chips;
  - For you tick column in portrait;
  - Admin report sub-tabs scrolling.
- Keyboard: For you row tick on focus; inside rings; row outlines.
- Dark: status dots, info banner, match highlight, switch knob, danger text, viewer page shadow.
- Reduced motion (OS setting).
- Coverage items 1–5 seen in the app.

## Tests
- New: `a11yPass.test.tsx` (13), `quarantineChoice.test.ts` (3), and one new test in `recordSearchRules.test.ts`.
- Changed: the existing sort test's rows gain `identifiers: []` (the type now needs it); no expectation changed.
- e2e: the "nothing to search yet" heading name lost its full stop (board wording).

## Maps
- SCREENS: a Task 0117 note under the design system; Records sort and empty words; QuarantineDialog; five open points removed.
- QUARANTINE: the picker; open point removed.

## Commands run (from the repository root)
- `cd frontend/sdv-ui; npm test`: 40 files, 360 tests passed.
- `npm run typecheck`: passed. `npm run build`: built (the usual large-chunk warning).
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 484 of 484 mapped.
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS; sdv-web 880 tests, 0 failures, 65 skipped (PostgreSQL, CI only).
- Not run: e2e and `ui:capture` (Q-15).

0117 partially done: the live iPad/dark/keyboard walk, the screen-tour screenshots and the coverage check against the running app wait for Q-15 (the owner test holds port 8280); they follow as 0117b
