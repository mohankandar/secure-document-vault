# Report 0111: UI v2, part 1 (design pack, tokens, themes, the app frame)

Date: 2026-12-07 (New York)
Branch: `feat/ui-v2-foundation`, into `release/vero-v2`
Outcome: DONE (one step for the owner: the sign-in theme on the existing `vero-keycloak` container, below)

`release/vero-r7` had not moved (3ff33c9 is already in `release/vero-v2`), so nothing was merged first.

## What was done

1. **Design pack.** `~/dev/sdv/queue/design/vero-v2/` copied to `docs/design/vero-v2/` (SPEC.md and 17 boards). Linked from `README.md`, the top of `SCREENS-MAP.md` and the maps index (`docs/architecture/README.md`).
2. **Tokens** (SPEC §2) in `r7.css`, light and dark: `--page`, `--surface`, `--surface-2`, `--ink`, `--on-ink`, `--muted`, `--line`, `--control`, `--field`, `--needs`, `--warn-*`, `--ok-*`, `--bad-*`, `--tab-on`, `--kind-*`. The older names (`--primary`, `--ink-2`, `--ink-3`, `--attention*`, `--danger*`) now point at the v2 values, so screens not yet rebuilt follow the new colours. Radius 6 px, `--gutter` 24 px, `--top` 60 px, focus ring in ink, card shadow `--shadow-1`. Hard-coded greens in the ok badge, status, callout and meter now use the ok tokens. The theme choice is unchanged: Light, Dark or System in the account menu (`themePref`).
3. **App frame.**
   - Top bar (`topbar/TopBar.tsx`, `topbar.css`): the mark and the name, 44 px tabs (chosen tab on `--tab-on`), a yellow or red count, the 300 px "Go to a record or page ⌘K" box, and an ink avatar for the account menu. Pages already had no centred max-width; the gutter is 24 px.
   - `AreaFrame` takes `groups`: group tabs above the page tabs. No area passes groups yet; 0116 adds them.
4. **Shared pieces** (`ui.tsx`, CSS in `r7.css`):
   - New pieces: `SkeletonRows`, `EmptyCard`, `ErrorCard` (Try again, Details for support with the reference and code, Copy), `Tiles` and `Tile`, `FoldGroup`, `FilterRow` and `FilterButton`, `GroupTabs`, `CenterCard`.
   - `Drawer` is now the right-hand overlay panel: 480 px, or 720 px when wide. It slides in over 220 ms and out over 160 ms, closes with × or Esc, and keeps focus inside. Below 900 px, or with `sheet`, it is a bottom sheet.
   - `Dialog` also keeps focus inside.
   - Toasts: one at a time, at the bottom left, for 6 s. A bad toast stays until it is closed and is read out as an alert.
5. **Shared screens.**
   - The signed-out screen and the sign-in errors are now a `CenterCard` with the mark.
   - The entity choice, the waiting message and the first-start form are a `CenterCard` too.
   - Every wait shows `Loading` (`Mark.tsx`): nothing for 0.3 s, then the mark draws in. Screen readers hear the sentence at once.
   - A failed session start is an `ErrorCard`.
   - The "Your sign-in has ended" dialog keeps its words and takes the new look through the tokens.
6. **Company sign-in page.**
   - The Keycloak login theme is in `dev/keycloak/themes/vero/login`. It is built on Keycloak's own login theme and changes only the look: the mark, IBM Plex, an ink button, light and dark through the system setting. The heading is the product name, set in `messages_en.properties`.
   - `scripts/local/New-SdvLocalKeycloak.ps1` mounts the theme read-only in a new container.
   - `Set-SDV-DevKeycloak.ps1` turns the theme on for realm `document-platform-local`, but only when that Keycloak has it. Otherwise it reports the theme as missing and changes nothing, so the sign-in page never breaks.
   - A customer's own sign-in page is not touched.
7. **Motion** (SPEC §2): pressing scales to .97. Hover effects work only on a fine pointer. Panels slide in over 220 ms and out over 160 ms (ease-out). Under reduced motion only opacity changes: no slide and no press scale. Animations become a fade.

## Moved or changed for people (nothing removed)

- **Tab names:** "Business administration" is now **Admin**, and "Platform operations" is now **Operations**. The screen-tour spec follows.
- **Operations tab:** its incident count is red.
- **Side panel:** it no longer pushes the page aside (`html.r7-side-open` is gone). It lies over the list as the SPEC says.
- **Error cards:** the old `.card-error` look is gone. `LoadErrorCard` draws the shared `ErrorCard`, with the same words, reference and code.
- **Toasts:** only the newest shows. Before, several could stack.

## Owner step (the sign-in look on today's container)

`vero-keycloak` was made before this task and is never recreated, so it has no theme mount. Copy the theme in once, as in `docs/development/MAC-SETUP.md` › "The sign-in page look":

```
docker cp dev/keycloak/themes/vero/. vero-keycloak:/opt/keycloak/themes/vero
docker restart vero-keycloak
pwsh ./Set-SDV-DevKeycloak.ps1
```

I did not run these: they change the owner's container. The theme has not been seen live yet; the owner sees it on the first sign-in after these steps.

## Tests added

- `src/r7/v2Pieces.test.tsx` (8), with static rendering and no new dependency, covers:
  - the mark has no letters, and readers get it only when it has a title;
  - `Loading` shows nothing at first, then the mark;
  - `ErrorCard` folds the reference and code under Details for support;
  - tiles are buttons only when they filter;
  - group tabs mark the chosen group, and `groupFor` falls back to the first group;
  - `CenterCard` and `EmptyCard`.
- One expectation in the new test was wrong: it said the loader is silent at first, but screen readers hear the sentence at once. I fixed the test, not the component.

## Commands run

| Command | Result |
|---|---|
| `cd frontend/sdv-ui; npm run typecheck` | clean |
| `cd frontend/sdv-ui; npm test` | 19 files, 116 tests passed |
| `cd frontend/sdv-ui; npm run build` | built |
| `pwsh ./scripts/Test-SDV-MapCoverage.ps1` | 444 mapped, 0 left out |
| `mvn -o test -pl sdv-web -am -Dtest=ProductNameGuardTest` | 3 passed (design pack, theme and new files pass) |
| PowerShell parser on `Set-SDV-DevKeycloak.ps1` and `New-SdvLocalKeycloak.ps1` | 0 errors |
| `pwsh ./Build-SDV-All.ps1` | BUILD SUCCESS: application 42, security 74 (and others), sdv-web 830 run, 0 failures, 60 skipped (PostgreSQL-only); sdv-setup 14; frontend built |

Not run:
- `npm run ui:capture`, because the app was not running.
- `Set-SDV-DevKeycloak.ps1`, because it asks for the Keycloak admin's password.

## Schema upgrade check for 055 (Q-8)

The owner allowed `Test-SDV-SchemaUpgrade.ps1` (Q-8), and Q-8 puts the result in this report.
- **First run:** on the 0110b branch in a worktree. The upgrade from 054 passed: data kept, only 055 applied, both new tables and their indexes there and empty.
- **One PostgreSQL test failed:** `HeldRedactionPostgresTest` (sweep: 0 destroyed, 1 failed).
- **Cause:** a test-order problem from 0108, not 0110.
  - `LeftoverFilesPostgresTest` leaves a sealed original with no hold.
  - The sealed-original sweep covers every entity and stops at the first file it can't delete. It took that row first, failed on its made-up key, and stopped.
  - In this run the leftover test ran first. In CI it runs after, so CI never showed it.
- **Fix (test only):** `LeftoverFilesPostgresTest` now leaves its sealed original destroyed after each run (`@AfterEach`).
- **Second run:** `pwsh ./Test-SDV-SchemaUpgrade.ps1 -From 055` on this branch, merged with `release/vero-v2`, passed in 410 s. The PostgreSQL tests (step 4f) all passed.
- The full build on this branch also passed: sdv-web 862 run, 0 failures, 65 skipped (PostgreSQL-only).

## Maps

- SCREENS-MAP: sign-in, errors, toasts, tab names, `TopBar`, `Mark.tsx`, entities, the shared pieces, `Drawer`, tokens and motion, and `AreaFrame` groups.
- LOCAL-DEV-MAP: the theme folder and the realm setting.
- MAC-SETUP: the owner step.

## No other product's name or behaviour in code: yes

## Questions

None new. Q-8 is answered; its check is above.

0111 done
