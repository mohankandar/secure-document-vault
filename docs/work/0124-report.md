# 0124 report: last v2 fixes from the 0123 shots, and audit export reasons (Q-23)

Branch `feat/ui-v2-last-fixes` from `release/vero-v2`. Run 2026-12-08, 23:00–23:30 New York. `sdv-vault` reported `sealed=false` (read-only check). Vault was not touched.

## 1. For you level-change chip: done (fixed in 0123, checked again)
0123's fix (PR #112) already gave the level column 240 px, with an ellipsis and a title as a safety net. The design chat had seen the first 0123 shot, taken before the fix. Checked again in the new shots:
- `for-you-1180x820-light.png`: "Highly Confidential → Confidential" is whole, with space before "2 days".
- `for-you-820x1180-light.png`: the chip sits on its own line under the request (the iPad row layout), so nothing overlaps.
- `for-you-1440x1000-dark.png`: whole, with space before the age.

No new change was needed.

## 2. Viewer at 1180: done
- **Tabs** (`.vw-info-head .v-tabs` and `.v-tab` in `r7.css`):
  - No gap between tabs and 6 px sides, instead of a 2 px gap and 10 px sides. Details, Comments 1, Tags and Activity now fit whole at 1180 (`viewer-business-user-1180x820-light.png`).
  - When the tabs still don't fit (a steward's Requests tab, or the development-only Ask), the row scrolls sideways and fades out over its last 24 px (`mask-image`, which uses only alpha, so an opaque token). The 24 px end padding lets the last tab scroll clear of the fade (`viewer-restricted-steward-1180x820-light.png`: "Tags" fades at the end, which shows that the row goes on).
- **Header:** from 1024 px `.vw-bar` has `padding: 0 24px 0 16px`, so "Let IT look" (or "More") ends 24 px from the right edge (`viewer-business-user-1180x820-light.png`, `viewer-restricted-steward-1180x820-light.png`).
- **Unit tests** in `polishPieces.test.tsx`. The shots were taken while the mask still used `#000`. The token-colour test then refused that, so it became `var(--ink)`; the result looks the same, because a mask uses only alpha.

## 3. Q-23 (a): audit export says why a download failed: done
- **`AuditSentences.java`:** a new table `DOWNLOAD_FAILURE_WORDS` (SDV-DOC-007, -008, -009), word for word the screen's. `DOCUMENT_DOWNLOAD_FAILED` reads "… tried to download a document, but <why> (<code>)". An unknown, missing or non-text code still reads "… but it failed".
- **`auditWords.ts`:** exports its `DOWNLOAD_FAILURE_WORDS`.
- **`auditWords.test.ts`:** reads `AuditSentences.java` and fails when the two tables differ in any code or word. To prove it, I changed one Java word and the test failed, then put the word back. For each code it also builds the screen's sentence and checks that `AuditExportTest.java` asserts the same sentence.
- **`AuditExportTest`:** asserts the sentence for the three codes, an unknown code, no details, and a number in place of a code.
- **Tour:** "Platform Operations Administrator screens", which compares the Audit screen with its CSV and failed in 0123, now passes with the new backend jar.

## Shots
15 shots are in `~/dev/sdv/queue/design/vero-v2/review/0124/`: For you, the viewer (Business user, restricted steward, Business admin), 820 and 1180 light, and 1440 dark.

## Tests
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS, with 1039 backend tests run, 0 failures, 0 errors and 71 skipped. This build ran before the mask colour change (CSS only), and it did not catch the token-colour failure: it appears not to run the frontend unit tests (`npm test`).
- `AuditExportTest`: 8 run, 0 failed.
- `npm test`: 43 files and 400 tests passed, after the mask uses a token.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 485 files mapped, 0 left out.
- Tour, three runs 60 s apart under `nice -n 10`, and one re-shoot after the 6 px change. All passed:
  - "Platform Operations Administrator screens" (desktop);
  - "Every v2 state on iPad" (light, twice);
  - "Every v2 state in the dark theme" (desktop).

## Maps
- `docs/architecture/AUDIT-MAP.md`: the two failure-reason tables and the test that ties them together.
- `docs/architecture/SCREENS-MAP.md`: the viewer's toolbar gutter and the details tabs.

## Commands run (from the repository root)
- `cd backend; mvn -q -pl sdv-web -am test -Dtest=AuditExportTest -Dsurefire.failIfNoSpecifiedTests=false`
- `pwsh ./Build-SDV-All.ps1`
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`.
- In `frontend/sdv-ui`, with `SDV_TOUR_SHOTS=0124`:
  - `nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --workers=1 --project=desktop-chromium -g "Platform Operations Administrator screens"`
  - `SDV_TOUR_THEME=light … --project=ipad -g "Every v2 state on iPad"` (twice)
  - `SDV_TOUR_THEME=dark … --project=desktop-chromium -g "dark theme"`

0124 done
