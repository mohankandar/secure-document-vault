# 0119 report: UI v2 live walk, screen tour and coverage (0117b)

Branch `feat/ui-v2-live-walk` from `release/vero-v2` (a3f0e02); `release/vero-r7` had not moved (3ff33c9). UI only: no backend file changed.

## Getting the app running
- **The owner test.** The task said the Mac had restarted and the ports were free. It hadn't (`uptime` 18:25), and the owner test backend still held 8280. Asked as Q-19. The owner said yes in the session, and it was stopped with `pwsh ./Stop-SDV-OwnerTest.ps1` (data kept).
- **The schema.** `Start-SDV-Local.ps1` then refused with `SDV-SYS-001`: `sdv_vero` was three changesets behind (055, 056, 057; the owner test's build predates them). They were applied with the documented local schema step (`Update-SDV-Schema.ps1 update`, MAC-SETUP). All three are additive and covered by the upgrade checks. The password came from the project's local helper and was never printed.
- **The demo data** was already there (the owner test's seed marker). It was not seeded again.
- **Docker stopped around 14:09**, during the last tour run. The database, Vault and Keycloak went down with it, so the final confirming tour run could not finish. Docker was not restarted by the session (Vault would be the owner's).

## 1. Screen tour (`npm run ui:capture`, desktop-chromium and ipad)

| Run | Passed | Failed | Skipped |
|---|---|---|---|
| 2 | 22 | 15 | 21 |
| 3 | 28 | 9 | 21 |
| 4 | 30 | 7 | 21 |
| 5 (last full run) | 32 | 5 | 21 |

- **Run 5 per project:** desktop 23 passed, 3 failed, 3 skipped; iPad 9 passed, 2 failed, 18 skipped (desktop-only tests).
- **Its failures:**
  - **0029 Sensitivity:** needs a print approval in force; the demo one has expired. Reseeding deletes data. Q-20.1: the step will make its own approval (next task).
  - **0030 Approvals:** fails at line 2059, clicking a "wants to print/download" row in a group with "Select all". Not yet looked into; next task.
  - **0022 Quick search, iPad Business User and iPad Document Steward:** fixed in the test after run 5. Partly re-checked in run 6, which was cut short ("Channel closed"). The final confirming run (run 7) stopped at test 30 of 58 when Docker went down; its first 28 passed.
- **Screenshots** in `.runtime/ui-checks/0119/` (737 PNGs across runs). The review set (223 PNGs: `v2-states` at both iPad sizes in light and dark plus desktop dark, the live walk, quick search, keys) is copied to `~/dev/sdv/queue/design/vero-v2/review/0119/` for the design chat. They are too many to attach to the PR.

## 2. Live walk (820×1180 and 1180×820, light and dark, touch)
**Checked as fine:** focus rings (For you 40 Tab stops, Admin Reports 30, none missing); For you's tick shows on keyboard focus; Admin sub-tabs scroll sideways at 820; reduced motion turns transitions and animations off; dark reads correctly on the pages walked.

**Fixed** (`frontend/sdv-ui/src/r7/`):
- **`RecordsFilters.tsx`:** the Source picker is named exactly "Source" (hint as description); a protected field's lock stays beside its name.
- **`Shell.tsx`:** the dev role switch reloads at the app's start, like a real sign-in. In the "Go to" palette only real mouse movement moves the highlight.
- **`LiveMatches.tsx`:** the same mouse rule, so a list opening under a still pointer doesn't take Enter.
- **`liveMatchRules.ts` and `Records.tsx`:** `labelInSentence` ("contract number", not "contract Number").
  - **`Records.tsx`** also fixes an intermittent `SDV-SYS-015`: Enter right after a reload sent `sourceId: ""`. The default source is now used as soon as the sending systems are known.
- **`RecordsResults.tsx`:** narrow rows say "N documents", not a bare number.
- **`Viewer.tsx`:** below 1400 px with more than 3 extra actions, they go under More. The title was squeezed to "T…" at 1180.
- **`Notices.tsx`:** the pop-up's heading is a div. A `<header>` inside `role=status` counted as a second page banner.
- **`r7.css`:**
  - the search box's clear "×" is drawn in the muted colour (was browser blue in both themes);
  - the record panel's document names are dark text, and its label column doesn't wrap;
  - "Record N of M" stays on one line;
  - the zoom select is drawn by the page, so the 44 px touch rule reaches it;
  - on touch, these get 44 px: the brand link, the IT tab, the report's fold button, Technical details, and standalone text links.
- **SCREENS-MAP** updated for each.

**Kept as is** (Q-20.7): Admin › Reports' count table at 820 px stays a table in its own sideways scroll.

## 3. Coverage against the running app
Almost all board wording is present. "Partly loaded" on Problems reads "Some problems couldn't be read". Small gaps are fixed as above. No backend change is needed.

Known items, answered in Q-20 (design chat, 15:25):
1. The 0029 step will make and remove its own print approval: next task.
2. For you for Business users is not on the demo's bar, because the demo entity doesn't let them redact. Kept that way; unit tests cover it.
3. About 200 hard-coded "Vero" strings will take the name from `brand.ts`: next task.
4. The Main board's six status colours and "Search by…" are dropped.
5. Boards naming another company: the design chat cleans its pack; the next task copies the cleaned boards in.
6. The tour will remove the "Tour check …" incidents it makes: next task.

## Tests changed (`e2e/sdv-screen-tour.spec.ts`, each with a "Task 0119" comment)
Brought up to the v2 screens:
- declines send a reason (0114b), and the decline help line reads "The requester sees your reason.";
- legal holds read page by page (0118);
- "New incident by filter" matched exactly;
- the release words are a pattern (0118);
- "Verify" is "Check" (0116);
- area tabs read "Admin" and "Operations";
- the audit and check reads use IT headers, and the Platform ops audit step runs inside a granted session, ended afterwards;
- Home resets by reload (0112);
- results are found in narrow rows too;
- "More actions" opens when "Let IT look" is under More;
- "Select" is clicked before ticks (0117);
- the error toast is found as an alert;
- "Clear" is clicked before Recently viewed;
- sign-in ended is triggered by a search;
- the whole-contract tick is found by its own name;
- Matched accepts Co-borrower as its own column;
- the record panel drawer is closed before Filters and Clear;
- "End session" confirms in an alertdialog;
- the info drawer is waited out on close, and opened for Activity on iPad.

Unit tests: `liveMatchRules.test.ts` for `labelInSentence`. No other expectation changed.

## Commands run (from the repository root)
- `cd frontend/sdv-ui; npm test`: 41 files, 374 tests passed. `npm run typecheck`: passed. `npm run build`: built.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 of 485 mapped.
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS; sdv-web 899 tests, 0 failures, 67 skipped (PostgreSQL, CI only).
- `npm run ui:capture`: last full run 32 passed, 5 failed, 21 skipped (above).
- `pwsh ./Stop-SDV-Local.ps1`: local app stopped at the end. The owner test is not restarted; the owner restarts it with `Start-SDV-OwnerTest.ps1` once Docker is up.

0119 partially done: the tour isn't green yet (0029 needs its own print approval, 0030's Select-all step not yet fixed, three fixed steps not re-run because Docker stopped); these and Q-20 items 1, 3, 5 and 6 go to the next task
