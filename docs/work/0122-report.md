# 0122 report: Records chip row fix, then the full v2 shots

Branch `feat/ui-v2-chips` from `release/vero-v2`. Run 2026-12-08, 19:20–19:45 New York.

## 1. Records chip row: done
**Before:** below 900 px, Clear was `position: sticky` at the right end of the scrolling chip row. The chips scrolled under it, so at 820 px Clear covered the "First Name" chip (0121, `records-results-820x1180-light.png`).

**After:**
- **`RecordsFilters.tsx`:** the chips sit in their own scroll area (`rc-fb-scroll`), and Clear comes after it, outside it, at the end of the row.
- **`r7.css`, below 900 px:**
  - The row doesn't wrap. The scroll area takes the free width (`flex: 1 1 auto; min-width: 0`) and scrolls sideways with no scrollbar.
  - Clear is `flex: none` beside the scroll area, so no chip can be under it.
  - A 32 px fade (`.rc-fb-clearall::before`, `transparent → var(--bg)`, `pointer-events: none`) under Clear's left edge shows that more chips follow.
  - The scroll area's 24 px end padding lets the last chip scroll clear of the fade.
- **`r7.css`, from 900 px:** the scroll area is `display: contents`, so the chips wrap exactly as before.
- **Unit tests** (`polishPieces.test.tsx`): the markup (Clear is outside the scroll area), Clear is no longer sticky, the fade, the end padding, wrapping from 900 px, and the row without Clear.
- **Tour test** "Records filter row: Clear never covers a chip at 820, 900 and 1180 px (task 0122)":
  - It searches the demo contract, then at each width checks that no visible part of a chip (cut to the scroll area) reaches Clear's box, and takes a shot.
  - It passed in the desktop (Chromium) and iPad (WebKit, touch) projects.
  - Against the old code it failed. Strictly, it failed because the old markup has no scroll area, not through the overlap test itself.

Shots are in `~/dev/sdv/queue/design/vero-v2/review/0122/`:
- `records-chiprow-820.png`: one line, "First Name" fades out before a gap, then Clear.
- `records-chiprow-900.png` and `records-chiprow-1180.png`: chips wrap, Clear last.
- `ipad-records-chiprow-*.png`: the same in WebKit.

## 2. Full shots: `stopped: owner (Vault sealed)`
At 19:40, `sdv-vault` still reported `sealed=true` (a read-only `GET /v1/sys/seal-status`). While it is sealed, the viewer returns `SDV-DOC-003` and a name search returns `SDV-KEY-002` (see 0121), so the four tour runs would fail the same way. Vault was not touched. Q-22 in `QUESTIONS.md` asks the owner to unseal it.

## Tests
- `npm test`: 43 files and 395 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 files mapped, 0 left out.
- Tour test (task 0122): passed in `desktop-chromium` and `ipad`. Both runs used `nice -n 10`, one worker, and were 60 s apart.
- `Build-SDV-All.ps1` was not run. No backend code changed, and CI runs the full build.

## Maps
`docs/architecture/SCREENS-MAP.md`, Records filter row: the scroll area, Clear beside it, the fade, and the tour test.

## Commands run (from the repository root)
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`.
- In `frontend/sdv-ui`: `SDV_TOUR_SHOTS=0122 nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --workers=1 --grep "task 0122"`, then the same with `--project=ipad`.

0122 partially done: the full v2 shots wait for the owner to unseal `sdv-vault` (Q-22)
