# 0121 report: v2 screenshots with the light tour, and the cleaned design pack

Branch `feat/ui-v2-shots` from `release/vero-v2`. Run 2026-12-08, 18:30–19:10 New York.

## 1. Design pack: done
`SPEC.md` and the 8 boards are copied from `~/dev/sdv/queue/design/vero-v2/` into `docs/design/vero-v2/`. A grep for product, vendor and `claude/` names finds none.

## 2. Machine safety in the tour: done
- `playwright.config.ts`: the desktop project starts Chromium with `--disable-gpu` and `--disable-gpu-compositing`. The iPad project is WebKit, so these flags don't apply to it.
- `e2e/sdv-screen-tour.spec.ts`:
  - `SDV_TOUR_THEME=light|dark` takes the v2 shots for one theme only.
  - `SDV_TOUR_SHOTS=<folder>` names the folder under `.runtime/ui-checks/`. Only letters, digits, `-` and `_` are accepted, and the default is `0117`.
- `docs/development/MAC-SETUP.md`: a new "Screen tour: machine safety" block gives the four commands (`nice -n 10`, `--workers=1`, one project and one theme per run, 60 s apart, never during a Docker or Maven build).
- `docs/architecture/SCREENS-MAP.md`: notes the two variables.

## 3. Four tour runs: partially done, `stopped: owner (Vault sealed)`
The four runs were separate and 60 s apart. Load stayed at 5.3 or below and the machine was fine. Results:

| Run | Passed | Failed | Skipped |
|---|---|---|---|
| desktop-light | 14 | 11 | 3 |
| desktop-dark | — | 1 | — |
| ipad-light | 7 | 4 | 18 |
| ipad-dark | — | 1 | — |

Cause: `sdv-vault` has been **sealed** since the Docker restart (`sealed=true, initialized=true`, from a read-only `GET /v1/sys/seal-status`). The backend log shows:
- `code=SDV-DOC-003 status=503 route=GET /api/v1/business/documents/{documentId}/viewer`: the viewer says "Vero couldn't read this document from storage".
- `code=SDV-KEY-002 status=503 route=POST /api/v1/business/search cause=KeyServiceDown`: a name search ("patel") needs the key service, so the tour stopped with "No demo records: no record with the last name patel". A number search still works.

The `SDV-SYS-013` errors on `GET /api/v1/admin/access-requests` were a broken pipe: the browser left the page mid-reply. They are not a fault.

Vault was not touched. **Owner step:** unseal `sdv-vault`, then run the four commands in MAC-SETUP.md "Screen tour: machine safety" again (or mark the row ready again).

## 4. Shots and how 0120's items look
22 shots are in `~/dev/sdv/queue/design/vero-v2/review/0121/`.

| 0120 item | Shots | How it looks |
|---|---|---|
| 1. Tiles | none | Not captured: the For you steps failed behind the sealed Vault. |
| 2. Breadcrumb | none | Not captured (same reason). |
| 3. Less black | `records-*-1180x820-light.png`, `records-*-820x1180-light.png` vs `records-*-dark.png` | Light: a white bar, grey page and white table. Only the Search button and the active chip are black. |
| 4. Records at 820 px | `records-start-820x1180-*.png`, `records-results-820x1180-*.png`, `records-filters-820x1180-*.png`, `records-record-panel-820x1180-*.png` | Rows stack (number, type, then "3 documents · date · matched"), document cards sit in one row, and nothing is cut. **New finding:** the chip row's "Clear" chip covers the "First Name" chip at 820 px (`records-results-820x1180-light.png`). |
| 5. Viewer details panel | none | Not captured: the viewer returns `SDV-DOC-003` while Vault is sealed. |
| 6. Touch targets | `records-*-820x1180-*.png`, `records-*-1180x820-*.png`, `sign-in-ended-*.png` | Chips, tabs and buttons show as 44 px boxes on the iPad shots, with the same look. |

## Tests
- `npm test`: 43 files and 393 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 files mapped, 0 left out.
- `Build-SDV-All.ps1` was not run. No backend code changed (the change is the e2e tour, the Playwright config and docs), and CI runs the full build.

## Commands run (from the repository root)
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`.
- For each run, in `frontend/sdv-ui`: `SDV_TOUR_SHOTS=0121 SDV_TOUR_THEME=<theme> nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=<project> --workers=1`.

0121 partially done: shots for For you, breadcrumb and the viewer panel wait for the owner to unseal `sdv-vault`; the Records chip overlap at 820 px goes to the next task
