# 0127 report: accessibility review, WCAG 2.2 AA (backlog 1)

Branch `feat/v2-accessibility` from `release/vero-v2`. Run 2026-12-09, 01:20 to 02:30 New York. UI only: no backend, no schema change. Vault was not touched.

**New dev dependency:** `@axe-core/playwright` 4.14.1, pinned exactly. It brings in `axe-core` 4.14.x and has the MPL-2.0 licence. It is used by the screen tour only and is not in the app bundle. The task names it ("axe-core through Playwright"), so I took that as the go-ahead, the way 0125's task gave it for its table.

## 1. Automated check in the tour: done
- **What it runs:** `v2Shots` runs axe after every shot, with the WCAG 2.0, 2.1 and 2.2 A and AA tags. That covers each v2 state in every size and theme it is shot in.
- **When it fails:** serious and critical findings are collected for the whole test and written next to the shots (`axe-<project>-<theme>.json`). The test fails at its end, so one run lists them all.
- **Where it runs:** "Every v2 state in the dark theme" (desktop, 1440) and "Every v2 state on iPad" (820 and 1180, light and dark). The tour has no 1440 light run of the v2 states; light is checked at the two iPad sizes.

## 2. What it found, and what was fixed
The first run, desktop dark, found 26 serious findings with 5 causes. The first iPad light run found 7 more, with 1 cause.

| Finding (axe rule) | Where | Fix |
|---|---|---|
| A name without its visible text (`label-content-name-mismatch`, WCAG 2.5.3) | Top bar: Go to button ("Go to page or record" vs visible "Go to a record or page") | The `aria-label` is gone; the button's name is its visible text. |
| Same | Account button: the name lacked the organisation, and the avatar's initials were text inside the button | The name is now "Account: <name>, <organisation · entity>. <roles>". The initials are drawn by CSS (`data-initials`), and there is a space between the name and the organisation. |
| Same | Viewer: title button | Named by its own text, plus a hidden ". Switch document". |
| A conditional attribute in the wrong place (`aria-conditional-attr`) | Records grid row with `aria-expanded` | Removed from the row; the row's toggle button already carries it. |
| An attribute not allowed (`aria-allowed-attr`) | Records list row (below 1024 px) with `aria-selected` | Now `aria-current="true"` for the open row; the style follows it. |
| A scrolling area keyboard users can't reach (`scrollable-region-focusable`) | Viewer page area | It is now a focusable region named "Document pages", so arrow keys scroll it. |

After the fixes there are no serious or critical findings in any of the three runs (the JSON files are empty), in either theme. axe's colour-contrast rule (4.5:1 for text) ran in every state, light and dark, and found nothing.

**A bug the tour found along the way:** pressing Enter before the live list had loaded sent the search but left the list open. When the matches arrived, the list opened over the results. This happened in a real browser, not only in the test. `Records.tsx` now closes the list when the search is sent.

## 3. Manual pass
- **Panels and sheets keep focus and give it back.** `Drawer` and `Dialog` already did. Five modal dialogs didn't, and now use the same hook (`useFocusInside`, now exported from `ui.tsx`):
  - the viewer;
  - Let IT look;
  - the Go to palette;
  - the sign-in-ended dialog;
  - the level dialog.

  A Tab that an inner panel has already kept in is left alone.
- **Names of icon buttons:** a scan of every `<button>` in `src/r7` found none with only an icon and no name. axe's `button-name` rule found none in the states either.
- **Status messages (WCAG 4.1.3):** toasts were already announced. A `Callout` with tone `ok` (such as "Saved" after the diagnostic bundle) is now `role="status"`; a problem stays `role="alert"`.
- **Nothing told by colour alone:** every coloured dot has its word next to it (Working, Having problems, Not working; levels, states), and the level chips carry text.
- **Keyboard order and focus:** reviewed in the code and through the tour. Every control has the focus ring (task 0117), and grid rows move with the arrow keys.

## 4. Left, with the reason
- **A screen-reader session by a person (VoiceOver on Mac and iPad).** It needs someone to listen. I recommend it for the owner's test.
- **A desktop light run of the v2 states at 1440.** The tour doesn't have one; light is checked at the iPad sizes, which take the same screens.
- **`e2e/sdv-comment-persistence.spec.ts`:** its account-name check was updated to the new name and not run here. It is outside the tour and needs its own set-up.

## Shots
In `~/dev/sdv/queue/design/vero-v2/review/0127/`:
- Records start (1440 dark), with the account button and its initials drawn by CSS;
- Records results (820 light), with the list rows;
- the viewer (1440 dark and 1180 light);
- the three axe result files (empty).

## Tests
- `npm test`: 44 files and 418 tests passed. `a11yPass.test.tsx` has the new block "accessibility review (task 0127)", with 6 tests: names, allowed ARIA, the scrolling region, every `aria-modal` dialog keeping focus, the live list closing on search, and the Callout roles.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 489 files mapped, 0 left out.
- Tour, final code: four runs, 60 s apart, under `nice -n 10`, one worker, with the GPU off. All passed:
  1. "Every v2 state in the dark theme" (desktop);
  2. "Every v2 state on iPad", light;
  3. "Every v2 state on iPad", dark;
  4. the desktop role screens (`ui:smoke` set, 7 tests).

  Before that, seven fix-and-check runs (also 60 s apart) found and cleared the findings above.
- No backend change, so no Maven build.

## Maps
`SCREENS-MAP.md`: a new block "Task 0127 (accessibility review)": the axe check, names, ARIA, keyboard, status messages, the live-list fix and the tests; also `Drawer`/`Dialog`'s focus line.

## Commands run (in `frontend/sdv-ui`)
- `npm install --save-dev --save-exact @axe-core/playwright@4.14.1`
- `npm test`, `npm run typecheck`, `npm run build`
- `SDV_TOUR_SHOTS=0127 SDV_TOUR_THEME=dark nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --workers=1 -g "Every v2 state in the dark theme"`
- `SDV_TOUR_SHOTS=0127 SDV_TOUR_THEME=light|dark nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=ipad --workers=1 -g "Every v2 state on iPad"`
- `nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --workers=1 -g "(Business User|Document Steward|Business Administrator|IT Administrator|Platform Operations Administrator) screens|no-access page|Without a session"`
- From the repository root: `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, `pwsh ./Stop-SDV-Local.ps1`, `pwsh ./scripts/Test-SDV-MapCoverage.ps1`

0127 done
