# 0123 report: full v2 screenshots (Vault unsealed)

Branch `feat/ui-v2-full-shots` from `release/vero-v2`. Run 2026-12-08, 22:25–22:55 New York. `sdv-vault` reported `sealed=false` (a read-only `GET /v1/sys/seal-status`). Vault was not touched.

## 1. Four tour runs: done
The runs followed the machine-safety rules: one project and theme per run, 60 s apart, `nice -n 10`, one worker, GPU off for Chromium, and no Docker or Maven build running. Load stayed at 3.3 or below.

| Run | Passed | Failed | Skipped |
|---|---|---|---|
| desktop-light | 25 | 1 | 3 |
| desktop-dark | 1 | 0 | 0 |
| ipad-light | 11 | 1 | 18 |
| ipad-dark | 1 | 0 | 0 |

The iPad skips are the desktop-only tests.

The one failure, in both projects, is "Platform Operations Administrator screens": *exported sentences match the screen*. For a failed download with `SDV-DOC-007`:
- the Audit screen says "…tried to download a document, but Vero couldn't verify it, so nothing was sent (SDV-DOC-007)" (`auditWords.ts`, task 0043);
- the CSV export says "…but it failed" (`AuditSentences.java` never got the reasons).

These rows were written while Vault was sealed. The fix is a backend change, so it isn't in this screenshot task: Q-23 asks (recommended: give the CSV the same reasons).

80 shots are in `~/dev/sdv/queue/design/vero-v2/review/0123/`, covering:
- 1440 dark, 1180×820 and 820×1180 in light and dark: Records start, results, filters and record panel; For you and its decision panel; Quarantine; Admin rules and oversight; the admin viewer; IT status; Operations; "Let IT look"; the viewer for a Business User and for a restricted Steward;
- the sign-in-ended shots (light only);
- the chip-row check (820, 900 and 1180).

## 2. 0120 items 1–6

| 0120 item | Shot | How it looks |
|---|---|---|
| 1. Neutral tiles | `for-you-1180x820-light.png`, `quarantine-1180x820-light.png` | White tiles with no fill. On For you a small yellow dot marks the tiles that need you (Downloads 25, Prints 25, Lower level 3). Quarantine's four tiles are plain. |
| 2. No repeated title | `for-you-1180x820-light.png`, `admin-rules-1180x820-light.png` | For you has the title only, with no "For you / For you" crumb. Admin shows the crumb "Admin" over the title "Search fields". |
| 3. Quieter level chips and group switch | `for-you-1180x820-light.png`, `for-you-1440x1000-dark.png`, `admin-rules-1180x820-light.png` | Level chips are outlined, and Highly Confidential is one step stronger (ink outline), never solid black. The Admin switch (Access, Records rules, Oversight) is one light track, with the chosen group on a light fill. |
| 4. Records at 820 | `records-results-820x1180-light.png`, `records-chiprow-820.png` | The search box takes the full width. The chips sit on one line that scrolls, and Clear sits beside the chips (0122), never over one. |
| 5. Viewer panels open at 1180 | `viewer-business-user-1180x820-light.png`, `viewer-restricted-steward-1180x820-light.png` | Both panels are open: record and documents on the left, Details on the right. **Seen, not fixed:** the right panel's tab row cuts "Activity" to "Act" at 1180. |
| 6. 44 px targets | `records-*-820x1180-*.png`, `for-you-820x1180-*.png`, `admin-rules-1180x820-*.png` (iPad project, coarse pointer) | Chips, tabs, the switch and buttons are 44 px boxes with the same look. |

## 3. Small fix: For you level chip ran into the age (one commit)
**Before:** at 1180 px the lowering chip "Highly Confidential → Confidential" was wider than its 190 px column and covered the "2" of "2 days" (`for-you-1180x820-light.png` in the main folder).

**After:**
- **`r7.css`:** the level column is 240 px. The cell (`fy-lv-cell`) has `min-width: 0`, and a row's chip has `max-width: 100%` with an ellipsis, so a longer chip (a release's level counts) ends in "…" inside its cell and never runs into the age.
- **`ForYou.tsx`:** the chip carries the whole text as its `title`.
- **Decision panel:** keeps the full chip.

Unit test in `polishPieces.test.tsx`. I re-shot only For you (the iPad v2 run in light, then the desktop dark run); the shots are in `review/0123/fixed/`. `fixed/for-you-1180x820-light.png` shows the chip whole, with clear space before "2 days". Both runs passed.

## Tests
- `npm test`: 43 files and 396 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 files mapped, 0 left out.
- `Build-SDV-All.ps1` was not run. No backend code changed, and CI runs the full build.

## Maps
`docs/architecture/SCREENS-MAP.md`, For you rows: the 240 px level cell, the ellipsis and the title.

## Commands run (from the repository root)
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`.
- In `frontend/sdv-ui`, with `SDV_TOUR_SHOTS=0123`, 60 s apart:
  - `SDV_TOUR_THEME=light nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --workers=1 --project=desktop-chromium --grep-invert "dark theme"`
  - `SDV_TOUR_THEME=dark … --project=desktop-chromium -g "dark theme"`
  - `SDV_TOUR_THEME=light … --project=ipad`
  - `SDV_TOUR_THEME=dark … --project=ipad -g "Every v2 state on iPad"`
- Re-run of the failing test alone: `… --project=desktop-chromium -g "Platform Operations Administrator screens"`.
- Re-shoot with `SDV_TOUR_SHOTS=0123-fix`: `SDV_TOUR_THEME=light … --project=ipad -g "Every v2 state on iPad"`, then `SDV_TOUR_THEME=dark … --project=desktop-chromium -g "dark theme"`.

0123 partially done: the audit CSV wording for failed downloads (backend) waits for Q-23; the viewer's cut "Activity" tab at 1180 is noted for a later task
