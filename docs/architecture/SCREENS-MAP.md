# Screens map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

**Design source (v2, tasks 0111–0117):** [`docs/design/vero-v2/SPEC.md`](../design/vero-v2/SPEC.md) and its `boards/`. Where a board and the SPEC differ, the SPEC wins; nothing of today's screens is lost.

This map lists every screen of the R7 interface in `frontend/sdv-ui/src/r7`. For each screen it says who sees it, what it shows, which API path each action calls, and what it shows while loading, when empty and when something fails. API paths are written without the host. All of them are called through `liveApi.ts` or `api.ts`. The endpoints themselves are in `API-MAP.md`.

## The shell

### Start-up and sign-in

- `main.tsx` loads `r7/entry` and mounts it.
- `entry.tsx` runs `adoptLinkPath` (`forYouRules.ts`: an approval link in the address; the token goes to sessionStorage `vero.approvalLink` and the address becomes `#/foryou/inbox`) and `adoptPathRoute`, then renders `SignInGate`, which renders `R7App` keyed by a sign-in epoch.
- `SignInGate.tsx` has three phases: working, in and out.
  - `auth.ts` loads the sign-in settings from `GET /api/v1/session/sign-in` and runs OIDC with PKCE.
  - Tokens are kept in memory only. Sign-out is shared between tabs through the BroadcastChannel `sdv-sign-out`.
  - When the sign-in ends, the "Your sign-in has ended" dialog shows.
  - Task 0111: working shows `Loading` (`Mark.tsx`); signed out and sign-in errors show a `CenterCard` with the mark. The company sign-in page itself is the Keycloak theme in `dev/keycloak/themes/vero/login` (LOCAL-DEV-MAP).
  - The words for each `SDV-AUT` code come from `signInWords.ts`.
- In LOCAL mode (development builds only), `api.ts` sends `X-SDV-Subject`, `X-SDV-Roles` and `X-SDV-Tenant-Id` instead of a token. The chosen entity goes in `X-SDV-Entity-Id`.

### Requests and errors

- `api.ts`
  - `roleApi` sends JSON requests. A 401 with `SDV-AUT-001` or `SDV-AUT-003` ends the OIDC session.
  - `contentDownload` raises `SDV-DOC-009` when a download is short.
  - `contentExport` reads the `X-SDV-Export-*` headers (reference and fingerprint).
- `liveApi.ts` holds every API path the screens use. `againWhenBusy` asks again, up to 4 times, when the answer is `SDV-SYS-018`.
- `CardError.tsx` is the one way screens show failures: `describeFailure`, `loadFailed`, `actionFailed`, `exportFailureText`, `FailureNotice`, `LoadErrorCard` and `ActionError`. Since task 0111 `LoadErrorCard` draws the shared `ErrorCard` (sentence, Try again, Details for support with the reference and code, Copy). The words come from `errorWords` in `problemWords.ts`, which holds one sentence per error code (`CODE_WORDS`, `DOCUMENT_PROBLEM_WORDS`).

### Store

`store.tsx`:

- **Route.** Hash routing `#/area/tab`, with `AREA_TABS` for each area. `routeFromPath` turns link paths into routes. Task 0114: `#/governance/approvals` (and the path `/governance/approvals` that the server's "Approval waiting" messages link to, `VeroEvent.APPROVAL_WAITING`) opens For you (`toRoute`). Task 0116: `#/governance/access` opens Roles and permissions (`roles`); `#/tenant/problems` and `#/tenant/it-look` open IT › Status.
- **For you count.** `forYouRevision` / `forYouChanged()` (task 0114): For you bumps it after a decision or a notice marked read, so the top bar's count reads again.
- **Session.** Read from `GET /api/v1/session`. A failure reads "Session did not load".
- **Roles.** `primaryRole`, `heldRoles` and `areas` come from `ROLES` in `model.ts`. `can(capability)` checks the session's capabilities.
- **Theme.** Light, Dark or System, kept in localStorage `sdv.r7.theme`.
- **Toasts.** One at a time, bottom left, for 6 s; a `bad` toast stays until closed and is read out as an alert (task 0111).

### Areas, roles and capabilities

Roles map to areas in `model.ts` `ROLES`. `Shell.tsx` also checks a capability for each area.

| Area | Roles | Capability checked by `Shell` |
|---|---|---|
| `foryou` (For you, task 0114) | `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN`; task 0118: `BUSINESS_USER` | `forYouRules.ts` `mayUseForYou`: any of `APPROVE_SENSITIVE_ACCESS`, `CHANGE_SENSITIVITY_LEVEL`, `PERMANENT_REDACTION`. `store.tsx` also drops the area from the bar when the session has none of them (a Business user who may not redact asks for nothing) |
| `workspace` (Records) | `BUSINESS_USER`, `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN` (reads only, tasks 0110 and 0112) | `SEARCH_RECORDS` |
| `quarantine` | `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD` | `QUARANTINE_DOCUMENTS` |
| `governance` | `BUSINESS_ADMIN` | any of `CONFIGURE_ROLE_PERMISSIONS`, `CONFIGURE_RETENTION`, `CONFIGURE_METADATA_SEARCH`, `CONFIGURE_BUSINESS_LIMITS`, `APPROVE_SENSITIVE_ACCESS`, `MANAGE_LEGAL_HOLD`, `VIEW_INTAKE_REPORTS`, `GENERATE_AUDIT_REPORT` |
| `tenant` (IT) | `IT_ADMIN` | `CONFIGURE_INGESTION_SOURCES` |
| `operations` | `PLATFORM_OPERATIONS_ADMIN` | `VIEW_TECHNICAL_FAILURES` |
| `system` | development builds only | none |

If the area is not allowed, `AccessBoundary` shows "This page isn't part of your role". Task 0116: Platform operations without an open support session sees the no-session page instead (`OpsSession.tsx`), and the Operations problem count is asked for only while a session is open (`VIEW_TECHNICAL_FAILURES`). Since task 0112 there is no `home` area: the old `#/home` address opens Records (`store.tsx` `toRoute`). Task 0114: `AREA_ORDER` puts For you first on the bar (SPEC §3), but opening Vero without an address still lands on Records for every role that has it (`Shell.tsx`), else on the role's own area.

### Shell, top bar and account menu

- **`Shell.tsx`**
  - The top bar tabs come from the person's areas; since task 0111 the Business admin area is named "Admin" and Platform operations "Operations". The Operations tab shows an incident count from `opSummary` (`GET /api/v1/operations/summary`) in red (`countTone: 'bad'`). Task 0114: the For you tab shows `useForYouCount` (`ForYou.tsx`): for an approver `GET /api/v1/admin/access-requests` plus the `total` of `GET /api/v1/admin/quarantine-releases` (yellow, `countTone: 'needs'`; it replaced the old Approvals tab's count), for a Steward the unseen decisions on their requests plus the unread corrected-document notices (`GET /api/v1/business/access-requests`, `GET /api/v1/business/intake-notices`); task 0118: for a Business user the unread notices on their own requests (`unreadOwnUpdates`, `GET /api/v1/business/access-requests` only); read again when the area changes or For you calls `forYouChanged`.
  - The command palette opens with Cmd or Ctrl+K. Phones get a bottom navigation bar. Task 0119: a row takes the highlight only when the pointer really moves (`onMouseMove` with movement), as in the live matches.
  - `Records` stays mounted while hidden (also while an entity is being chosen), so a search survives a visit to another area.
  - `RequestNotices` and `IntakeNotices` (`Notices.tsx`) are mounted on every area except For you, whose Updates group shows the same (task 0114).
  - Loading shows `Loading` from `Mark.tsx`: nothing for 0.3 s, then the mark draws in with "Connecting to Vero…". A session error shows `SessionError`, an `ErrorCard` "Your session didn't start." whose Try again reloads. While an entity is being chosen, `EntityChooser` shows.
- **`topbar/TopBar.tsx`** is a product-neutral bar: brand (the `mark` prop and the name), tabs (with `count` and `countTone`) and account button. `topbar/topbar.css` styles it to the v2 frame (task 0111): 60 px bar, 44 px tabs, the chosen tab on `--tab-on`, a 300 px ⌘K box, an ink avatar.
- **`Mark.tsx`** (task 0111): `Mark`, the page-and-seal mark (no letters, so it survives a rename), and `Loading`, the wait shown everywhere.
- **`topbar/AccountMenu.tsx`** has:
  - the person block
  - entity radios
  - theme (Light, Dark, System)
  - an extra section
  - sign-out (OIDC only)

  Development builds add a local role switch and a Design system link. Task 0119: the switch reloads without an address, so the new test identity lands where a real sign-in lands (Records for search roles, else the role's own area; `ShellInner`), not on a fixed tab.

### Entities and first start (`EntityChoice.tsx`, `firstStartWords.ts`)

- **Entity list.** Loads `GET /api/v1/session/entities`. A refusal with `SDV-AUT-010` drops the stored entity.
- **Switching** calls `POST /api/v1/session/entity-switch`.
- **First start** reads `GET /api/v1/first-start`. Activating calls `POST /api/v1/first-start/activate`.
  - Limits: name at most `NAME_MAX` 120 characters, licence at most `LICENCE_MAX` 200000 characters.
  - Codes: `SDV-ENT-001` and `SDV-ENT-002`.
- **Waiting.** A person with no active entity sees a waiting message.
- Task 0111: the choice, the waiting message and the first-start form sit in a `CenterCard`; looking for the first start shows `Loading`.

### Design system, CSS and words files

- `ui.tsx` holds the shared formatters and components:
  - formatters: `fmtDate`, `fmtDateTime`, `fmtRel`, `humanize`, `levelWords`
  - components: `Panel`, `Callout`, `Empty`, `Skeleton`, `ErrorState`, `Switch`, `Seg`, `Tabs`, `Drawer`, `Dialog`, `Toasts`, `Meter`, `PageHead`, `TechDetails`, `Banner`, `Badge`, `Status`, `SensitiveMark`, `Pager` (Next page and First page; task 0108 moved it here from `Restrictions.tsx`; task 0114: "Next page", not a fixed "Next 50")
  - task 0111 (SPEC §4): `SkeletonRows`, `EmptyCard`, `ErrorCard`, `Tiles` and `Tile`, `FoldGroup`, `FilterRow` and `FilterButton`, `GroupTabs`, `CenterCard`
  - task 0112: `useMediaQuery` (moved from the old `Workspace.tsx`); `FilterButton` `expanded` (a button that opens a small panel: `aria-expanded`, not `aria-pressed`); `Drawer` `full` (a full-height sheet below 900 px, used by All filters)
  - task 0115: `Tile` `title` (a hover note, e.g. a count of loaded items only); `FoldGroup` `count` may be words ("50+"); `Drawer` `className` (a screen's own width: the quarantine incident panel)
  - task 0120: `Tile` has no kind colour any more (`TileKind` and `k-*` are gone): tiles are neutral, and `needs` puts the yellow "needs you" mark on a tile with something waiting for this person (`.v-tile-needs`, a yellow dot, read out as " · needs you"; a zero is never marked). `PageHead` draws the breadcrumb only when it differs from the title (`crumbsShown`: a last crumb equal to the title, case and spaces ignored, is left out; nothing left, no breadcrumb). `GroupTabs` is a segmented control: `.v-group-tabs` scrolls, `.v-group-track` (the `tablist`) is one outlined track, the chosen group on a light fill (`--surface-2`, no solid ink). `FilterRow` `className` (Records' `rc-fb-row`).
  - task 0114: `FoldGroup` `meta` (a short line after the count); Esc closes only the panel or dialog on top (`useEscape` checks the last `aria-modal` on the page), so Esc in the decline dialog doesn't also close the decision panel
  - `Drawer` is the overlay panel from the right (480 px, `wide` 720 px) from 900 px up and a bottom sheet below it or with `sheet`; it slides out in 160 ms on × or the scrim (Esc closes at once) and no longer moves the page aside. `Drawer` and `Dialog` keep focus inside (`useFocusInside`; task 0127: also the viewer, Let IT look, Go to, the sign-in gate and the level dialog) and give it back on close.
- `r7.css` holds the colour, type and spacing tokens. Since task 0111 they are the v2 tokens of `docs/design/vero-v2/SPEC.md` §2 (`--page`, `--surface`, `--ink`, `--on-ink`, `--muted`, `--line`, `--field`, `--needs`, `--warn-*`, `--ok-*`, `--bad-*`, `--tab-on`, `--kind-*`; light and dark), with the older names pointing at them; 6 px radius, 24 px `--gutter`, the motion values (`--ease-out`, `--press`, `--panel-in` 220 ms, `--panel-out` 160 ms). Motion rules: press scales to .97; hover only on a fine pointer; under reduced motion only opacity moves. Every screen uses these tokens; a one-off value in a screen is a bug, as the file says.
- **Task 0117 (iPad, dark and accessibility pass; cross-cutting).**
  - *Colours:* `r7.css` and `topbar/topbar.css` hold no colour value outside the two token blocks. Tokens added (light and dark): `--on-kind` (text on a kind colour), `--dim-soft` (behind a side panel), `--knob` (switch knob when off; on, it is `--on-ink`), `--info-bg` / `--info-line` / `--info-ink` (`.v-banner.info`), `--mark-bg` (the typed part marked in a match, `mark.qs-mark`), `--shadow-paper` (the viewer's page). Status dots and bars (`.v-dot`, `.v-bar2`, `.rpt-track`) use the `--kind-*` colours (attention is `--kind-orange`). The per-screen dark overrides of `.v-btn.danger`, `.v-banner.info` and `mark.qs-mark` are gone (the tokens carry the dark values). TSX has no inline colour.
  - *Touch (`@media (pointer: coarse)`, the block `/* ---------- Task 0117 */` at the end of `r7.css`):* every control at least 44 px (`.v-btn.xs`, inputs and selects, `.vw-zoom`, `.vw-page input`, `.rpt-chip`, segment and report sub-tabs, `.pr-chip`, `.rc-live-chip`, `.qs-item`, `.tb-command`, `.vw-title`, the account menu's segment and select, labels around a tick or radio); `.v-switch` keeps its look and gets a 44 px invisible target. For you's ticks sit in `<label class="fy-hit">` (the label carries the hiding, so a hidden tick can't be ticked by touching its place; 44 px column on touch). Task 0119 (live walk): also the brand link (44 px high), the IT tab (44 px wide), the report's fold button (`.rpt-tg`, 44 px wide), Technical details (`.v-tech > summary`), and standalone text links (`.v-link`, a larger invisible target). Task 0120 item 6 (0119 walk-issues): a block `@media (pointer: coarse), (any-pointer: coarse)` (so also a touch screen whose main pointer is a trackpad, e.g. an iPad with a keyboard) makes these 44 px themselves, as a measure of the element finds them: the role switch (`.v-switch` box 44 × 44 around the same 40 × 24 track: transparent padding, `background-clip: content-box`, the knob moved by the padding, the invisible `::before` target dropped and the focus ring drawn round the track by `:focus-visible::before`), page tabs (`.v-tab`), group tabs, the home link (`.tb-brand`), the IT tile's link ("Test sign-in →", `.it-tile .v-link`) and chips (`.pr-chip`, `.rc-live-chip`, `.v-fb`).
  - *Hover:* every `:hover` rule is inside `(hover: hover) and (pointer: fine)`. The only thing a hover reveals is For you's tick; it also shows while the row has the keyboard focus (`:focus-within`), and on touch with **Select** (SPEC §6).
  - *Tables and tab rows:* `.v-table` becomes rows below 900 px (was 768 px), like Admin, Operations and Quarantine. Tab rows (`.v-tabs`, `.v-group-tabs`, `.tb-tabs`, `.rpt-subtabs`, also in Admin) scroll sideways and never wrap. Side panels (`Drawer`) are bottom sheets below 900 px (unchanged).
  - *Focus:* `.r7 :focus-visible` draws the ring on every control; tabs, group tabs, report sub-tabs, segments and top-bar tabs draw it inside (a sideways row would cut an outer ring off); clickable table rows (`tr.clickable`) get an outline; pieces whose own shadow hid the ring (pressed `.int-item`, `.v-req-open`, tiles, `.qa-row`, `.fy-row-main`, the find field, the Go to box) keep it.
  - *Reduced motion:* `ui.tsx` exports `reducedMotion()` and `scrollBehavior()`; the viewer's page jump scrolls without smoothing under reduced motion (`ViewerPages.tsx`). The presses of `.rc-doc`, tiles and the top bar's tabs and Go to box no longer shrink.
  - *Checked by* `a11yPass.test.tsx` (reads the two style sheets: no colour outside the tokens, no hover outside the fine-pointer media, the 44 px touch rules, tab rows that scroll, focus rings, reduced motion; and the labels and dialog roles of `Drawer`, `Dialog` and For you's ticks).
  - *Screen tour* (`e2e/sdv-screen-tour.spec.ts`, `npm run ui:capture`): `v2States` walks SPEC §10's states (Records start, results, All filters, record panel; viewer as Business user, Restricted steward and Business admin; task 0118: the Business user's For you (`for-you-business-user`, only when For you is on their bar, else noted as not captured); Let IT look granting dialog (cancelled); Quarantine and an incident; For you and its decision panel; Admin rules and oversight; IT Status; Operations in a 30-minute support session it grants and ends; task 0118: the Platform Operations tour checks the bar's reason, that it can't grant a session (403), the End session dialog (Keep it, `operations-end-session-confirm`), then End session and the no-session page) and `v2Shots` saves each at 820×1180 and 1180×820, light and dark, in the `ipad` project (touch), and in dark at 1440×1000 in the desktop project; the sign-in test adds "sign-in ended". Files under `.runtime/ui-checks/0117/` (task 0121: `SDV_TOUR_SHOTS` names another folder, `SDV_TOUR_THEME=light|dark` keeps one theme per run; machine-safety rules in `docs/development/MAC-SETUP.md`), also attached to the report. Task 0120 (tour data it makes and takes away again, through the API, no reseed): step 0029 (Sensitivity) runs `ensureSettlementRequests` first: when Dana (Restricted steward) has no approved, unused print of 300000000003's Highly Confidential settlement agreement valid for 10 more minutes, she asks and the Business admin approves one, and when she has no waiting lowering to Confidential she asks for one; a `finally` ends the print grant it approved (`end-grant`) and declines the lowering it asked for (the seed's own are left alone). Step 0030 clicks its self-approval row in the whole list: after Done selecting the ticks are hidden again, so the group found by its enabled "Select all" no longer matched (0119's failure). Step 0049 (Quarantine) closes every open "Tour check …" incident before and after (`closeTourIncidents`: their documents in force released one by one; an incident can't be deleted, so they stay as Released history; one still being prepared is left and logged). The tour spec names no outside product (task 0120 item 8).
- **Task 0127 (accessibility review, WCAG 2.2 AA; cross-cutting).**
  - *Automated:* the screen tour runs axe-core (`@axe-core/playwright`, dev only; tags WCAG 2.0, 2.1, 2.2 A and AA) on every v2 state in each size and theme it shoots (`v2Shots` › `axeCheck`); serious and critical findings go to `.runtime/ui-checks/<folder>/axe-<project>-<theme>.json` and fail the test at its end (`axeVerdict`).
  - *Names hold the visible text (2.5.3):* the top bar's Go to button has no `aria-label` (its name is "Go to a record or page"); the account button reads "Account: <name>, <organisation · entity>. <roles>" and its avatar's initials are drawn by CSS (`data-initials`, `topbar.css`); the viewer's title button is named by its own text plus a hidden ". Switch document".
  - *Allowed ARIA:* a Records list row (below 1024 px) is `aria-current` when open (a list item can't be `aria-selected`); a grid row has no `aria-expanded` (the row's toggle button has it).
  - *Keyboard:* the viewer's page area (`ViewerPages.tsx` `.vw-canvas`) is a focusable region "Document pages", so arrow keys scroll it. `useFocusInside` (`ui.tsx`, now exported) also keeps focus in the viewer, Let IT look, the Go to palette, the sign-in-ended dialog and the level dialog (`Sensitivity.tsx`), and gives it back on close; a Tab an inner panel already kept in is left alone.
  - *Status messages (4.1.3):* a `Callout` with tone `ok` is `role="status"` (`bad` stays `alert`).
  - *Bug found by the tour:* a search sent with Enter before the live list had loaded left the list open, and it then opened over the results; `Records.tsx` `submitBox` now closes it.
  - *Checked by* `a11yPass.test.tsx` ("accessibility review (task 0127)": every `aria-modal` dialog uses `useFocusInside`, `Drawer` or `Dialog`; the names; the ARIA; the Callout roles) and the tour's axe check.
- `brand.ts` sets `PRODUCT_NAME = 'Vero'`. Task 0120 item 8 (SPEC §1): every UI string in `src/r7` (words files, screens, toasts, titles) takes the name from it (`${PRODUCT_NAME}` in templates, `{PRODUCT_NAME}` in JSX text, `PRODUCT_NAME` alone where the string was only the name, e.g. `auditWords.ts` `actorName`, `opsWords.ts` `SERVICE_WORDS.application.name`, `ui.tsx` `actorWords`, `CardError.tsx`'s console prefix). `productName.test.ts` reads every non-test `.ts`/`.tsx` file under `src/r7` except `brand.ts` with the TypeScript parser and fails on a string, template or JSX text that spells the name (comments don't count).
- `model.ts` sets `RoleId`, `AreaId`, `Capability`, `KNOWN_CAPABILITIES`, `ROLES` and `BUSINESS_LIMITS` (`pageSize` 25, `maxCommentLength` 2000, `maxTagLength` 80).
- Each `*Words.ts` file holds the words and checks of one screen, kept apart so they can be tested.

## Business user and stewards

### Records (`Records.tsx`, task 0112)

One page for finding records (it replaced Home and the Records workspace). Route `#/workspace/search`; `#/home` opens it too.

- **Who:** anyone with `SEARCH_RECORDS`. The Business admin reads only (`readOnlyActions.ts` `readsOnly`): the lede says so, and the record panel and viewer show Download, Print and Quarantine greyed with "Ask a Document steward" (`recordMarks.tsx` `GreyedAction`, `aria-disabled`, still focusable).
- **Start state** (no search yet):
  - greeting with the first name and a lede (`RecordsStart.tsx`)
  - one box with a placeholder from the source's identifier fields (the lede "Find a contract number or a document." puts the labels in a sentence with `labelInSentence`, task 0119), "Filters · N" and Search; the filter row under it
  - Recently viewed (each row opens the record panel; "Open documents" when the record has documents the person can open)
  - Needs attention: incomplete records from the last 30 days, per source (`ATTENTION_LIMIT` 5); Show all searches Missing documents + Received last 30 days
- **Filter row** (`RecordsFilters.tsx` `RecordsFilterRow`, `FilterRow` with `rc-fb-row`): Source (popover list, "Your default"), Anywhere, each searchable field with its match word (a lock on sensitive fields) and a small editor, Received, Last updated, Missing documents, "All filters · N", Clear (`rc-fb-clearall`, last). Task 0120 item 4 (SPEC §10): below 900 px the chips stay on one line that scrolls sideways (no scrollbar drawn; they wrapped to three rows at 820 px). Task 0122: the chips sit in their own scroll area (`rc-fb-scroll`, `display: contents` from 900 px so they wrap as before) and Clear sits beside it at the end of the row, never over a chip; a soft fade (`.rc-fb-clearall::before`) under Clear's left edge shows that more chips follow, and the scroll area's end padding lets the last chip clear it. The tour test "Records filter row: Clear never covers a chip" checks 820, 900 and 1180 px; a chip's small editor (`.rc-pop`) can't hang from a row that scrolls, so there it opens as a bottom sheet (`position: fixed`, bottom, full width, at most 80 % of the height).
- **All filters** (`AllFilters`): a `Drawer` (`wide full`): Source (task 0119: the picker is named "Source" only, `aria-label`, with the hint as its description); each field with its placeholder hint (task 0119: a protected field's lock stays beside its name, `.rc-field-name`, instead of the name drifting to the middle); a date field is one day (the server matches a source date one day at a time); Received and Last updated ranges with quick ranges; Only records with missing documents; Clear and Show results.
- **Live matches** (`LiveMatches.tsx` `useLiveMatches`, rules in `liveMatchRules.ts`): from 2 characters, `POST /api/v1/business/live-matches` with exactly `{sourceId, text}`, 250 ms after the last key (`LIVE_PAUSE_MS`), earlier requests aborted, answers cached per source and text; up to 5 records (`LIVE_LIMIT`). Rows: a typed date reading, record rows (number, name, matched field, document count, "Open documents →"), the protected hint when nothing matched and only a sensitive field could hold the text, "Or only in one field", "Search everywhere" (with where it looks: the fields' labels in a sentence, `labelInSentence`; task 0119: "Contract Number" reads "contract number", abbreviations stay), "Records you opened recently" (from the list already loaded, no call). The box's own clear (×, a browser part of `type="search"`) is drawn in `--muted` (task 0119; it was the browser's blue in both themes); task 0120 item 4: it is centred on the box's middle line (`margin: auto 4px; align-self: center`; 0119's `margin: 0 4px` had undone the browser's own centring, so it sat at the top edge at 820 px). Esc also clears the box.
- **Typed dates** (`typedDates.ts` `readTypedDate`): today, yesterday, this month, last N days, since D, D to D, a month, one day (US month/day; Received unless a date field is named). A range on a source date field is shown but not applied; a month name alone is ambiguous, so Enter searches the words.
- **Results** (`RecordsResults.tsx`): count line ("N records in source · matched in A and B"), Sort (of the page shown; Best match only for an anywhere search; task 0117: also by the primary identifier, named by its label, numbers in order, `recordSearchRules.ts` `sortPage`, `effectiveSort`), Expand/Hide all documents (task 0120 item 4: Sort and this button sit together in `.rc-results-tools` at the end of the count line; the count line, `flex: 1 1 240px`, wraps its own words first, so at 820 px "Hide all documents" stays beside Sort instead of on a row of its own), the table (rows below 1024 px, `ul.rc-rows` "Records"; task 0119: a row says "N documents", as it has no column heading) with ▸, number, title, up to 3 source fields, Matched, Documents ("N of M received"), Last updated and Record details; the pager. ▸ or a row click shows the record's documents in place as cards; one result shows its documents at once. Keys: ↑ ↓ Home End, Enter = Record details, Space and → ← toggle documents.
- **Document cards:** first-page picture (Q-9, owner option B) from `GET /api/v1/business/documents/{id}/viewer/first-page` (`liveApi.ts` `firstPagePicture`, a blob shown through an object URL that is revoked when the card goes). Asked for only with `VIEW_PDF`, only for Standard and Confidential documents that are not quarantined (`recordSearchRules.ts` `mayShowPicture`; an unknown level gets none), and only once the card is on screen (`IntersectionObserver`, so Expand all loads no off-screen row). The server audits it as DOCUMENT_PREVIEWED (not an opening). A failed picture keeps the sheet icon. Restricted and temporarily unavailable documents are cards without a picture; "Still expected" is a dashed card.
- **Record details:** today's record panel (`RecordPanel.tsx` `RecordPanelBody`: identifiers, `RecordLevelBox`, documents with locked and unavailable apart (task 0119: a document's name in ink; it took the meta line's grey), Details (task 0119: the label column grows to the longest label, at least 120 px, so "First Name · Sensitive" stays on one line), activity per document) in a `Drawer` (a sheet below 1024 px) with Open documents in its footer.
- **Helpers:** `recordSearchRules.ts` (applied filters, counts, words, page sort, `mayShowPicture`), `quickSearchRules.ts` (`ANYWHERE_MIN` 2, `ANYWHERE_MAX` 100), `searchRouting.ts` (`FIELD_VALUE_MAX` 512, quick date ranges, `panelHint`), `sourceChoice.ts` (default source, localStorage `vero.records.sourceId`; task 0119: `Records.tsx` uses that default the moment the sending systems are known, so an Enter right after a reload never searches with an empty source, which the server refused as SDV-SYS-015), `recordColumns.ts`, `recordMarks.tsx` (`MatchMark`, `RestrictedLock`, `UnavailableMark`, `GreyedAction`, `LEVEL_WORDS`).
- **Calls:**
  - `GET /api/v1/business/search-schema`
  - `POST /api/v1/business/search` (results; Needs attention: incomplete, last 30 days, per source, `pageSize` 5)
  - `POST /api/v1/business/live-matches`
  - `GET /api/v1/business/me/recent-records?limit=` (once per visit, and again when Clear brings the start back after a search)
  - `GET /api/v1/business/records/{ref}` (audited as an opening; Expand all opens each row on the page)
  - `GET /api/v1/business/documents/{id}/viewer/first-page`
  - `GET /api/v1/business/documents/{id}/activity`
  - Quarantine: `QuarantineDialog` (see Quarantine); Level: `LevelDialog` with the record scope (see Sensitivity)
- **Loading:** `SkeletonRows` (page, search, documents strip), skeletons in Recently viewed and Needs attention.
- **Empty:** "There’s nothing to search yet" with "Records appear here once a sending system delivers documents. If you expected records, tell your IT team." (task 0117, board wording; also as a message under the box on Enter); "No records match" with Remove filters and Open all filters; "Records you open will show here."; "Nothing needs attention."
- **Error:** `LoadErrorCard` for the page; a `Callout` for Recently viewed or Needs attention; the documents strip says "The documents didn’t load." with Try again; a record that fails to open is a toast.

### Document viewer (`Viewer.tsx`, `ViewerRail.tsx`, `ViewerPages.tsx`, `ViewerInfo.tsx`, `viewerRules.ts`; task 0113)

SPEC §5, boards ViewerV2, ViewerDark, IpadV2.

- **Who:** `VIEW_PDF`. Opened from Records and from a quarantine incident (`QuarantinePanel.tsx`). It sits under the app's top bar (`.vw`, fixed below `--top` from 768 px). Its back button reads "Records" when opened from Records, "Incident" from a quarantine incident.
- **Toolbar** (`Viewer.tsx`; task 0124: from 1024 px a 24 px gutter on the right, so the last action never touches the edge): ← back, the document switch (kind · title, identifier · file name · "N of M documents"; it opens the rail's sheet when the rail is not beside the pages), the level badge, Find, **Reading view** (button and key F, `aria-keyshortcuts`; F is ignored while a field has the focus, `viewerRules.ts` `typingIn`, and while a dialog, sheet or More is open), then by role (today's rules): Download, Print (Standard and Confidential, not quarantined); greyed Download, Print and Quarantine with "Ask a Document steward" for the Business admin (`readOnlyActions.ts`); Request download and Request print, "… (approved, use by …)" or "… requested" for Highly Confidential (`REQUEST_SENSITIVE_ACCESS`); **Let IT look** (below); Quarantine (`QUARANTINE_DOCUMENTS`, not quarantined, not in a quarantine review); Level ▾ (`CHANGE_SENSITIVITY_LEVEL`, not quarantined); Redact (`PERMANENT_REDACTION`). Below 1024 px, and (task 0119) below 1400 px when more than three actions follow Download (`crowded`; a steward's eight actions left the document's name one letter wide on iPad landscape), everything after Download sits under **More** (`aria-label` "More actions", a small group under the button; Esc or a click elsewhere closes it); below 640 px Download is only in the details sheet, as before.
- **Panels:** three, all open each time the viewer opens: the rail (`nav` "Record documents"), the pages, the details (`aside.vw-panel`). The rail folds with ⇤ ("Hide document list"; a slim strip with "Show document list"), the details with ⇥ ("Hide details" / "Show details"). Folding lasts while the person moves through the record (documents, pages) and is undone when another record opens (`record.ref` changes); it is not kept in the browser any more (task 0113 removed `sdv.r7.viewer.docsFolded`). Reading view hides both without changing the folds. Task 0120 item 5 (owner review: all three open by default): from 1024 px (`viewerRules.ts` `DETAILS_INLINE_FROM`, `DETAILS_INLINE_QUERY`; was 1200 px, so at iPad landscape, 1180 px, the details started closed) all three are side by side (the details 320 px wide below 1200 px, 360 px from it); below 1024 px the details start closed, and from 900 px the rail is beside the pages and the labelled **Details** button (`.vw-panel-toggle`, icon and the word "Details" from 640 px; named "Details (document information)") opens the details over them (`Drawer` "Document information"); below 900 px (iPad portrait, phones) the rail and the details are bottom sheets (`Drawer` `sheet`). The person's own fold (⇥ / ⇤) wins while they stay in the record, as above. Checked by `viewerScreen.test.tsx` (1024 and 1180 px: the panel; 1023 and 820 px: the Details button).
- **Esc** closes what is on top first (a dialog, a sheet, More), then Reading view, then redaction mode, then the viewer (task 0029, 0113).
- **Rail** (`ViewerRail.tsx`): "Record N of M" (task 0119: on one line) with ‹ › (next record: `GET /api/v1/business/records/{ref}` when its documents aren't loaded; "This record has no viewable documents"; "The next record didn't open"), the identifiers, "Documents · N" (each with its kind, pages or received date, "redacted"). A record of 60 documents or more (`LONG_RECORD`) shows the current document, "Document n of N" and **All N documents ▾**, which opens a filter box ("Type a name, a date or a page count", `filterDocs`: every typed word must be in the kind, file name, "N pages" or the received day) and the list. Then "Pages · N" (with "Matches on N pages" while Find has matches) and the **page thumbnails**: real page pictures from the viewing's previews, page number under each, the current page outlined; marks: a yellow count of Find matches on that page, a black bar on pages with redaction marks drawn in redaction mode. The rail scrolls on its own; the thumbnails scroll on their own (`.vw-thumbscroll`) and keep the current page in sight (`scrollToThumb`); a PDF of 100 pages or more (`LONG_PDF`) draws only the rows near what shows (`thumbWindow`, 2 rows above and below). Not marked (no data on the screen): permanent redactions already applied (the server says only that the document was redacted, not where) and comments (a comment belongs to the document, not to a page).
- **Pages** (`ViewerPages.tsx` `PageStage`, also used by IT's look): one under the next; each page is asked for once it comes within 900 px of the reading area (`IntersectionObserver`) through `viewerPage` with the viewing's ID (so the server records each page once per viewing, as before); "Loading page N…" until then, the page's failure in words (`DOCUMENT_PROBLEM_WORDS`) if it fails. The current page is the sheet nearest a line 28 % down the reading area. Opening size **Fit width** (`sheetWidth`: the reading area less 48 px, capped at `READING_CAP` 880 px; the page grows when sides fold, never past the cap); **Fit page** (the whole page height); 50–250 % in 25 % steps (`ZOOM_LEVELS`, the server's scale range 0.5–2.5). The server draws at the next 0.25 step up from the width shown (`renderScale`), so folding a side doesn't ask for every page again. The person's last zoom is kept in localStorage `vero.viewer.zoom` (`readZoom` / `keepZoom`; anything unknown opens at Fit width). Ctrl/⌘ + and − step the zoom, Ctrl/⌘ 0 goes back to Fit width (not while a dialog is open).
- **Page and zoom bar** (`ZoomBar`, toolbar "Page and zoom"): floats at the bottom of the reading area, always visible (also in redaction mode, under the redaction bar): ‹ (Previous page), page number box, "/ N", › (Next page), − (Zoom out), the zoom select (Fit width · N %, Fit page · N %, 50 %–250 %), + (Zoom in), Fit page / Fit width. Task 0119: the zoom select (`.vw-zoom`) is drawn by the page (`appearance: none`, own arrow), so the 44 px touch rule reaches it; the native one stayed about 21 px.
- **Touch** (iPad): a sideways swipe moves one page, and past the first or last page the previous or next document of the record; a pinch zooms (shown at once, kept as the nearest 25 % step when the fingers lift). Pointer events only; the browser still scrolls, sideways too once the page is wider than the area. No swipe or pinch while drawing redaction marks.
- **Details** (`ViewerInfo.tsx` `DocInfo`; task 0124: the tabs sit closer, 6 px sides and no gap (four fit at 1180), and when they still don't fit, as at 1180 px, the row scrolls sideways and fades out at its right end, its 24 px end padding letting the last tab scroll clear): tabs Details, Requests (stewards; count of waiting and approved, new decisions marked until the tab is opened), Comments (count), Tags, Activity, Ask (development builds only, `import.meta.env.DEV`). Details: file name, pages, received, sensitivity, set by (a record's higher level reads "The contract's level", task 0113 fixed the missing word), keeping, protection, corrections, the Steward's last 3 requests, Technical details (document and submission IDs). Activity starts with the granter's open "Let IT look" for this document (`ItLooksHere`, End now). **Ask** is a shell for a later release: "Ask about this contract", "Answers only from contract … · N documents · only what you can see. Redacted text is never used.", a disabled box and Ask button, "Doesn't search other records; for that, use Records." Nothing is sent. There is no Ask card anywhere else.
- **States kept:** "Opening secure document…" (`Loading`, the mark after 0.3 s); a document that didn't open: `ErrorCard` "This document didn't open." with the reason in words (SDV-DOC-012 too slow, SDV-DOC-013 too large and the other DOC codes) and Try again; `SDV-SEN-008` "You can't open this document." and `SDV-QUA-001` "temporarily unavailable" as a plain note (no Try again, nothing about the document); quarantined banner; sealed-original bar and dialog (`SealedOriginal.tsx`); find bar ("Find text in this document", up to 100 characters, "N matches", the first match's page shown, highlights on the page); redaction mode (banner, marks, "N regions marked", Cancel, Review; `RedactionReview` "Apply permanent redaction", reason 10–500 characters, "cannot be undone" check; "Sent for approval" when the document is on legal hold); Level dialog (`LevelDialog`, inline over the pages); request popovers (`RequestPopover`); Quarantine dialog; print flow (Highly Confidential: print event first, its `printId`, an unfinished approved print reused, `SDV-DOC-014`); download; refusals "You can't do this. Your role doesn't allow it. Ask your Business admin if you need it."; toasts.
- **Let IT look** (task 0113 item 8, board RoleScreens view 3, `ItLook.tsx` `ItLookDialog`, rules in `itLookRules.ts`): offered to someone who opened the document (`VIEW_PDF`), never to an IT admin (`SDV-ITL-003`), never in a quarantine review or for a quarantined document; greyed with "Never for Highly Confidential documents." for Highly Confidential or an unknown level (`lookOffer`). The dialog "Let IT look at this document": the document and its identifier, "IT can open this one document for a short time to fix a problem. They can't download, print or change it. It's recorded in the audit."; **Who in IT** (from `GET /api/v1/business/it-look/it-admins`, user IDs; one is chosen at once; none: "No IT admin has signed in to this entity in the last 30 days. Ask one to sign in once, then try again."); **Ticket or reason** (3–200 characters, counted "n/200"); **For how long** 15 / 30 / 60 minutes (30 first); "Never for Highly Confidential documents. You can end it any time under Activity."; Cancel and **Let IT look** (enabled only when `lookFormProblem` finds nothing). Sends `POST /api/v1/business/documents/{id}/it-look`; a refusal shows inline in the catalog's words (`SDV-ITL-001` to `-005` in `problemWords.ts`). Done: toast "IT can look now". The open looks at this document (`GET /api/v1/business/it-look`, filtered to this document and still open) show at the top of Activity with "End now" (`POST /api/v1/business/it-look/{grantId}/end`).
- **Calls:**
  - opening the document:
    - `GET /api/v1/business/documents/{id}/viewer`
    - `.../viewer/pages/{n}?scale=&viewingId=`
    - `.../viewer/previews?first=&count=&viewingId=` (chunks of 12, only for thumbnails on screen)
    - `.../viewer/search?q=&viewingId=`
  - download and print:
    - Download: `GET .../download`
    - Print: `POST .../print-event`, then the pages with `printId`
  - Permanent redaction (`PERMANENT_REDACTION`): `POST .../redactions`
  - comments, tags and activity:
    - Tags: `GET`/`POST .../tags`
    - Comments: `GET`/`POST .../comments`
    - Activity: `GET .../activity`
  - levels and requests:
    - Level history: `GET /api/v1/business/documents/{id}/sensitivity/history`
    - My requests: `GET /api/v1/business/access-requests`
  - Let IT look: `GET /api/v1/business/it-look/it-admins`, `POST /api/v1/business/documents/{id}/it-look`, `GET /api/v1/business/it-look`, `POST /api/v1/business/it-look/{grantId}/end`
- **Highly Confidential documents** use the request popover and grants (`Sensitivity.tsx`). `SealedOriginalBar` shows for `REQUEST_SENSITIVE_ACCESS`.
- **Dark theme:** every colour from the tokens; the pages and thumbnails stay light (`--paper`, `--paper-ink`).

### Sensitivity (`Sensitivity.tsx`)

- **Who:** stewards (`CHANGE_SENSITIVITY_LEVEL`). A Restricted steward can ask for print or download.
- **`LevelDialog`**
  - Raise: `POST /api/v1/business/{documents|records}/{id}/sensitivity/raise`
  - Lower request: `.../sensitivity/lower-request`
  - The reason must be 3 to 500 characters.
- **`RequestPopover`:** `POST /api/v1/business/documents/{id}/access-requests` (kind `PRINT` or `DOWNLOAD`).
- **Also here:** `RecordLevelBox`, `whenWords`, `recordWord`, `validGrant`, `pendingOf` and `refusalText`.
- **Error:** the refusal text is shown inline.

### Sealed originals (`SealedOriginal.tsx`)

- **Who:** `REQUEST_SENSITIVE_ACCESS`, inside the viewer.
- **Calls:**
  - `GET /api/v1/business/documents/{id}/sealed-originals`
  - `.../sealed-originals/{sealedId}/viewer`
  - `.../viewer/pages/{n}?scale=1.25`
- **Empty:** the bar shows nothing when there is no sealed original.

### Notices (`Notices.tsx`)

- **`RequestNotices`**
  - **Who:** stewards; task 0118: also a Business user who may redact (`hasOwnRequests`), whose pop-up ends "See them under For you." instead of "Open the document to see it under Requests.".
  - **Shows:** decisions on their own requests, from `GET /api/v1/business/access-requests`. What has been seen is kept on the server (task 0125, `GET`/`POST /api/v1/business/access-requests/read-state`), so another device doesn't announce it again: `loadReadState` (the page's copy, per person; until it has loaded nothing counts as unread; screens are told only when it changed, `vero-requests-seen`), `record` (shows a mark at once, then the server's answer; on a refusal reads the state again; 100 a call). The pop-up reads it fresh and moves `noticedUpTo` to the latest decision it told. The old localStorage key `vero.requests.seen.<subject>` is removed on the first read. The For you count reads it fresh too (`useForYouCount`).
- **`IntakeNotices`**
  - **Shows:** notices of corrected documents that were sent again.
  - **Calls:** `GET /api/v1/business/intake-notices`, then `POST /api/v1/business/intake-notices/read`.
- Task 0119: both pop-ups head with a `div.v-notice-head`, not `<header>`: inside `role="status"` a header counted as a second page banner.
- `isDecision`, `decisionTime`, `unseenDecisions`, `markViewed`, `useSeenRevision` and `noticeLine` are also used by For you's Updates (task 0114).
- Task 0118: `requestNoun`, `expiringSoon`, `ownUpdates`, `unreadOf`, `unreadOwnUpdates`, `markOwnUpdatesRead`, `updateLine` are a Business user's notices in For you (`ForYouOwn.tsx`).
- Both pop-ups are not shown while For you is open (`Shell.tsx`).

### For you (`ForYou.tsx`, `ForYouPanel.tsx`, `ForYouOwn.tsx`, `forYouRules.ts`; task 0114)

SPEC §6, boards `ForYouV2` (+`ForYouDark`), `IpadV2` "For you · decision sheet". Route `#/foryou/inbox`; `#/governance/approvals` opens it. It replaced Admin › Approvals (`Approvals.tsx`, `ApprovalLink.tsx`, `approvalLinkWords.ts`, deleted).

- **Who:** the Business admin (`APPROVE_SENSITIVE_ACCESS`) sees Needs you and Decided recently; a Steward (`CHANGE_SENSITIVITY_LEVEL`) sees Updates (a Business admin who is also a Steward sees all three). A Steward who is no approver reads "Only a Business admin decides requests. Your own requests and the updates for you are here." (`FOR_YOU_REQUESTER_LEDE`); task 0118 (0117c): so does a Business user who may redact (`hasOwnRequests`), who sees `OwnForYou` below; anyone else in the area gets the warn callout "Only a Business admin decides requests".
- **Business user** (`ForYouOwn.tsx`, task 0118; board ForYouV2 "Updates", Coverage "Business user · For you"): no tiles, no Needs you, nothing to decide. **Updates** (open): unread notices on their own requests (`updateLine`: "… declined: “reason”", "… approved", "… expired: nobody decided in time", "… expires today 17:00: no Business admin has decided yet"), each marked New with Mark as read, and Mark all as read; empty: "Nothing new. When a Business admin decides one of your requests, or one is about to expire, it shows here." **Your requests** (open; `ownRequestList`): waiting first (soonest to expire first), then those decided or expired in the last 30 days (newest first); each a plain line (`OwnRequestRow`): kind, contract, “reason”, "Declined: “…”" when declined, status pill (`ownStatus`: Waiting, Approved, Approved · used, Declined, Expired), time (`ownWhen`; warn colour and "(about to expire)" within 24 hours); meta `ownSummary`. Call: `GET /api/v1/business/access-requests` only.
- **Tiles** (`Tiles`/`Tile`, `forYouRules.ts` `TILES`, `tileOf`, `tileCounts`): Downloads, Prints, Lower level (`LOWER_LEVEL`, `LOWER_RECORD_LEVEL`), Legal holds (`REDACT_HELD`, `RELEASE_HOLD`), Quarantine releases (with nobody chosen it counts the server's `total`). Task 0120 item 1: neutral, no coloured bottom edge (SPEC §6's "coloured bottom edge" is replaced: yellow only for needs you); every request on them waits for this approver, so a tile with one or more carries the yellow mark (`tileNeedsYou`: a whole number above zero). A tile filters the list; pressed again it shows every kind.
- **Needs-you line** (`needsLine`): yellow "Needs you: N" (access requests' `requestCount` plus the release requests' `total`) · oldest · "N expires today" · `EXPIRY_NOTE` "requests nobody decides expire after N days" (`pendingExpiryDays`; never "and the requester is told": nobody is told on expiry). Nothing waiting: green "All clear · nothing is waiting for your decision".
- **Tools:** Requested by (select), Group by contract (checkbox), Oldest first / Newest first (select), Select / Done selecting.
- **Needs you** (`FoldGroup`, open): light contract headers (`groupHead`: identifier, label, count, people, "decided one by one" / "whole contract: decided on its own"; each incident on its own header "Quarantine incident") with Select all; rows (`RequestRow`) are one button each, no decide buttons: kind (small capitals), "<who> wants to … · “reason”" (`requestWhat`, `releaseWhat`; every kind in its own words), level (`levelCell`: "Confidential → Standard" for a lowering, "Held · …" on hold; task 0120 item 3: a quiet chip, `levelChipClass(tone)`: `fy-lv` outlined in the level's own token tint, `s` Standard, `c` Confidential, `hc` Highly Confidential one step stronger (ink outline and ink text on `--surface-2`), never solid black; a lowering takes the tint of the level it starts from, an incident its highest level; the decision panel's Level uses the same chip; task 0123: in a row the level cell (`fy-lv-cell`) is 240 px, so "Highly Confidential → Confidential" fits, and a longer chip (a release's counts) ends in "…" inside its cell with the whole text as its `title`, never over the age; `.v-lvl` (`LevelBadge`, Reports) and the record's lock mark `.ws-lock.hc` are outlined the same way), age (`waitedFor`; "today" in the warn colour when it expires today, `itemExpiresToday`: `requestedAt` + `pendingExpiryDays`, a release's `expiresAt`), ›. "From your e-mail" tag on the link's request. Without grouping one list that names the contract in each row. At most 20 contracts (`GROUPS_SHOWN`) before "Show all contracts". Release requests come 50 at a time with `Pager` under the list. Empty: "Nothing needs you right now" card; filters matching none: "No waiting request matches these filters."
- **Updates** (`Updates`, folded for an approver, open for a Steward): corrected documents sent again (`sentAgainLine`, Vero's words, never the server's `message`) with Mark as read and Mark all/these N as read (`POST /api/v1/business/intake-notices/read`); decisions on their requests in the last 30 days (`noticeLine`), unseen ones marked New, with Mark as read (`markViewed`, kept on the server, task 0125); their requests still waiting (`waitingOwnLine`).
- **Decided recently** (`FoldGroup`, folded): `GET /api/v1/admin/access-requests/decided` (every Business admin's decisions, last 30 days, newest first, at most 50; `decidedWhat`, `decidedMeta`); never the reason or the requester.
- **Decision panel** (`ForYouPanel.tsx` `DecisionPanel`, a `Drawer`: from the right, a sheet below 900 px): eyebrow `panelKind`, title `panelTitle`, identifier label and number; e-mail note "Opened from the link in your e-mail, which asks to approve/decline it."; Asked by / When (+ a release's expiry) / Reason (none for releases: the server sends none) / Level; document card (`DocPicture` from `RecordsResults.tsx`, first page only when `mayPicture`: `VIEW_PDF`, one document, Standard or Confidential, never Highly Confidential; a failed picture keeps the sheet) with "Open in the viewer" (`Viewer` with a record made from the request, back label "For you"); a quarantine release's documents (`ReleaseDocumentList`); **If you approve:** (`approveEffect`: a print or download once within `grantHours` hours of the approval, with the time if approved now; a lowering from `ownLevel` / `levelAfter` / `accessUnchanged`; a whole contract: the contract's level, now and for documents that arrive later, a document with a higher own level keeps it (`AccessRequestService.lowerRecord` sets the record's level only); held redaction and hold release as before); the requester's last 30 days (`historyWords` from `requesterLast30Days`); "Also waiting on this contract" (`alsoWaiting`, from the list); "You can’t decide your own request: Vero refuses it."; footer: keys hint, Decline…, Approve (the only filled button). After a decision the next shown request opens (`nextAfter`); a refusal stays in the panel as "Not approved" / "Not declined" with the catalog's words (`refusalText`).
- **Keys** (`panelKey`, `isTyping`): A approve, D decline (opens the dialog), J / K next / previous (J opens the first when no panel is open), Esc closes (the `Drawer`'s); never while typing, with a modifier, or while another dialog is open.
- **Decline** (`DeclineDialog`): a reason of 3 to 500 characters (`DECLINE_REASON_MIN`/`MAX`, `declineReasonProblem`) with a counter (`declineCount`) and the help line `DECLINE_HELP` "Say why, in a sentence." (never a promise that the requester is told: the server takes no reason today, open question Q-11). The reason is sent as `{reason}`; today's server ignores it.
- **Select several:** checkboxes show on hover (fine pointer), with Select, or while any is ticked; never for a whole contract, a held redaction, a hold release or a quarantine release (`tickable`, `untickableWhy`); at most `BULK_MAX` 100 (`tick`). The light bar at the bottom (`BulkBar`): "N selected · <what is ticked>" (`tickedSummary`) · Clear · Decline N (asks the reason) · Approve N. Items not decided are listed in the catalog's words for their code (`bulkProblemLine`, `itemWords`).
- **E-mail link** (task 0082): the token in sessionStorage `vero.approvalLink` is opened once; a waiting request opens in the panel marked "From your e-mail" (also when the list doesn't hold it). Deciding it with the link's own action goes through the link (`approvalLinkDecide`, audited as the link's use); any other decision uses the normal call; either way the token is put aside. A link that can't open its request shows a callout: `linkWords` title and, for a refusal, `linkRefusalWords` by platform-core's refusal name (never the server's `message`); "This link can’t be used here." with the catalog words when the call fails (`SDV-NTF-007`, `SDV-NTF-008`); Close puts the token aside.
- **Calls:**
  - `GET /api/v1/admin/access-requests` (`PendingList.grantHours`, each request's `requesterLast30Days`, task 0114)
  - `GET /api/v1/admin/access-requests/decided`
  - `POST /api/v1/admin/access-requests/{id}/approve`; `POST .../{id}/decline` with `{reason}`
  - `POST /api/v1/admin/access-requests/decisions` with `{decision, requestIds}` (+ `reason` for a decline), at most 100
  - `GET /api/v1/admin/quarantine-releases?after=` (50 a page, `total`); `POST .../{id}/approve`; `POST .../{id}/decline` with `{reason}`
  - `GET /api/v1/admin/quarantine-releases/incidents/{incidentId}/documents?after=` (task 0114: 50 a page with `next`; `hiddenCount` "and N more you can’t open"; refuses `SDV-QUA-010` when no release waits, `SDV-APR-005` for non-approvers)
  - `POST /api/v1/approval-links/open`, `POST /api/v1/approval-links/decide` (`{token}`)
  - `GET /api/v1/business/documents/{id}/viewer/first-page` (the panel's picture)
  - Stewards: `GET /api/v1/business/access-requests`, `GET /api/v1/business/intake-notices`, `POST /api/v1/business/intake-notices/read`
- **Loading:** `SkeletonRows` for the list, Decided recently and Updates; "Reading the documents…" in a release's list; "Opening the link from your e-mail…".
- **Error:** `FailureNotice` cards ("Requests didn't load", "Incident release requests didn't load", "Recent decisions didn't load"); a `Callout` for a release's documents and a Steward's requests; decision refusals in the panel or above the list.
- **CSS:** `.fy-*` in `r7.css` (tokens only; rows become two lines and the panel a sheet below 900 px, targets at least 44 px).

### Quarantine (`Quarantine.tsx`, `QuarantinePanel.tsx`, `QuarantineExposure.tsx`, `quarantineRules.ts`, `quarantineWords.ts`; task 0115)

SPEC §7, boards `QuarantineV2` (tweak `view`), `IpadV2` "Quarantine". It replaced the task 0049 screens (list, incident page, `ExposureDrawer`) outright.

- **Who:** `QUARANTINE_DOCUMENTS` (stewards); anyone else in the area gets the warn callout "Only a Document steward or a Restricted steward reviews quarantined documents". New incident by filter is for the Restricted steward only (`QUARANTINE_BY_FILTER`).
- **Page head:** "Quarantine", lede "Documents pulled from use while you review them. Everyone else sees them as temporarily unavailable. Nothing is deleted while a document is quarantined."; **New incident by filter** (primary, Restricted steward).
- **Tiles** (`Tiles`/`Tile`, group "Quarantine at a glance"; `quarantineRules.ts` `QUARANTINE_TILES`, `quarantineTileCounts`): Documents held now (red: `documentsHeld`, documents in force in open incidents at levels the person opens; for who opens every level a filter incident being prepared counts every document caught), Open incidents (orange, `openIncidents`), Release requested (blue, `releaseRequested`: open with a waiting request), Released, last 30 days (released incidents whose `closedAt` is within 30 days). Task 0120 item 1: neutral tiles, no kind colours (the red, orange, blue and green bottom edges are gone); only Open incidents above zero carries the yellow "needs you" mark (`quarantineTileNeedsYou`: a steward reviews and releases those; documents held count the same incidents by document, a release request waits for a Business admin in For you, released ones are history; never while the summary loads or failed). Task 0118 (0115b, Q-13): the counts are the server's summary, exact over every page (`GET /api/v1/quarantine/summary`, `liveApi.ts` `quarantineSummary`; `quarantineTileCounts` turns it into the tiles' words, with thousands separators). While it loads each tile reads `TILE_LOADING` "…" with the title "Counting…"; when it didn't load, or a count is not a whole number, `TILE_FAILED` "—" with the title "The counts didn't load. They come back when the page reloads." (fail closed: never a number counted from the loaded rows). It is read again with the list (after a release, a request or closing the panel). A tile filters the list (`tileMatches`); pressed again it shows all; Released opens the Released group.
- **Groups** (`IncidentList`): **Open** (`FoldGroup`, open; count with "+" while this page holds only open incidents and more follow; meta `startHint`: "Start one with New incident by filter, or from a document" / "Start one from a document, in its record or the viewer"; region "Open incidents"; empty: "No open incident you can review.", with a tile: "No open incident matches this tile.") and **Released** (`FoldGroup`, folded, count with "+" when more follow, meta `RELEASED_HINT` "Kept as history, with who released each document"; region "Released incidents"; shown when this page holds one). The list is 50 a page with `Pager` (Next page, First page) under the groups.
- **Rows** (`IncidentRow`, one button each, no other buttons): name, `incidentLine` "14 documents · chosen documents · Sam Lee" (open: `inQuarantineCount`, with `progressWords` while prepared and `releaseWords` while released; released: `documentCount`; `howShort`; "A Steward" when no name), started date (`fmtShortDate`), status chips (`incidentChips`: Release requested, Being prepared, Being released, else Open; a released one "Released <date>"), ›. The open row is marked (`aria-current`). iPad and phone: two lines.
- **Incident panel** (`QuarantinePanel.tsx` `IncidentPanel`, a `Drawer` with `wide` and `className` `qa-panel`, 780 px from 1024 px, a sheet below 900 px; × and Esc close; eyebrow "Quarantine incident", title the incident's name): `IncidentBody` (drawn without loading):
  - summary (region "Incident <name>"): Open / Released badge, Being prepared, Being released; **Exposure report**; **Request release of whole incident** (the only filled button; `mayAskRelease`: open, not preparing or releasing, no request waiting, something in force, `hiddenCount` 0); facts In quarantine (`inQuarantineWords`), Started (who · `whenWords`), How (`scopeWords`: "Chosen documents" / "By filter"), Reason, Prepared, Released.
  - banners: Being prepared (progress; "The whole incident can be released once it is ready."), Being released, **Release declined:** (task 0114b `declinedRelease`, sent by the server to the person who asked only; `declinedWords` "… declined your request to release the whole incident <when>: “reason”"), **Release requested:** (`pendingWords`, "A Business admin decides it under For you; it expires … if nobody does."), "N documents not shown:" (`hiddenLead`, `hiddenWords`); a refusal as "Not done" with the catalog's words (`refusalText`).
  - **Documents to review · N** (region; table "Quarantined documents", in the server's order: in force first, then released, each oldest quarantined first; task 0131): Number, Level, Received · pages, Quarantined (who, date), Status (Quarantined / Released by …, date), **Open** (`VIEW_PDF`; the viewer with `reviewRecord`, back label "Incident"; the panel steps aside and comes back) and **Release…** (in force). Header line `oneByOneLine(incident.singleReleasesToday)` "Releases one by one today: n of 25" (`SINGLE_RELEASES_A_DAY`; task 0118: n is this person's single releases of this incident in the last 24 hours, the count `SDV-QUA-012` checks; without a whole number only "Releases one by one: up to 25 a day"); `SDV-QUA-012` keeps its catalog words. Page note (`pageNote`) "· Oldest first · you can read and correct them; print and download wait until release"; paging First page / Next {listLimit} (100). Empty: "No document here that you can open." Below 900 px the table becomes rows.
  - **Released one by one · N** (`singleReleases`, only for who started the incident): Number, Released by, When.
  - reads again every 3 s while preparing or releasing; after a release or request the list behind reloads.
  - dialogs: `ReleaseDialog` "Release this document?" (why, 3–500 characters, `reasonReady`; toast "Released"); `AskReleaseDialog` "Request release of the whole incident" (N documents "would be released at once, after a Business admin approves"; why, 3–500; "The Business admin sees the incident's name, counts, levels and dates, not your reason. Someone else must decide it."; toast "Release requested … under For you").
- **Exposure report** (`QuarantineExposure.tsx` `ExposureView` in the same panel, title "Exposure: <name>", **← Incident** back; `ExposureBody` drawn without loading): the sentence "Who opened, printed or downloaded each document before it was quarantined, from the audit. Never a file name, title, content or reason."; tiles by level (group "Documents by level"); hidden documents counted; page note "… Export CSV has every one."; per document who/what/when or "Nobody opened, printed or downloaded it before."; First page / Next {listLimit}; **Export CSV** (file name from the server or `vero-quarantine-exposure-<date>.csv`; the status note `exportNote` with the reference and SHA-256 fingerprint; "Not exported" with `exportFailureText`).
- **New incident by filter** (`NewIncident`, replaces the list until done; ← All incidents): Received from / to (whole UTC days), Sending system, the system's fields (`wholeHint`, at most `FIELD_VALUE_MAX`), "Received dates are whole days in UTC. Field values must match in full; capitals don’t matter."; the count first (`FilterCount`: `filterProblem`, "Counting the matching documents…", "Not counted", "No document matches this filter", or "N documents match" with **Select all N matching documents** and "You won't see their titles or contents here"; recounted 400 ms after a change, a new count unticks); Incident name (≤ 200), Reason; **Quarantine N documents** (needs the tick, `nameReady`, `reasonReady`), Cancel. A refusal: "Not quarantined" (and a recount, e.g. `SDV-QUA-009`). Done: toast, the list reloads and the new incident's panel opens.
- **`QuarantineDialog`** (in `Quarantine.tsx`, unchanged; opened by the record panel and Viewer): document, Into a new incident (name, reason) or an open one (`openQuarantineIncidents`; task 0117: not one being released, `liveApi.ts` `takesDocuments`, which the server refuses with `SDV-QUA-008`), the "temporarily unavailable" sentence; "Not quarantined" on refusal.
- **Calls:**
  - incidents: tiles `GET /api/v1/quarantine/summary` (task 0118); list `GET /api/v1/quarantine/incidents?after=` (the page shown only); one incident `GET /api/v1/quarantine/incidents/{id}?after=`
  - quarantining: `POST /api/v1/quarantine/documents` (`QuarantineDialog`); by filter `POST /api/v1/quarantine/filter/count`, then `POST /api/v1/quarantine/filter`
  - releasing: `POST /api/v1/quarantine/documents/{id}/release`; the whole incident `POST /api/v1/quarantine/incidents/{id}/release-request`
  - exposure: `GET .../incidents/{id}/exposure?after=`; CSV `GET .../exposure/export`
- **Limits:** name 1–200 characters, reason 3–500 (`quarantineWords.ts`); 25 single releases a day per person and incident (server, `SDV-QUA-012`).
- **Loading:** `SkeletonRows` (list, incident, exposure). **Error:** `FailureNotice` cards "Quarantine incidents didn't load", "The incident didn't load", "The exposure report didn't load". Screens show only the catalog's words by code (`problemWords.ts`), never the server's message.
- **CSS:** `.qa-*` in `r7.css` (tokens only, light and dark; rows of two lines, the panel a sheet and tables as rows below 900 px, targets at least 44 px). `.q-into` (the dialog) and `.q-note` (also audit reports) stay.

## Admin, the Business admin's area (`Governance.tsx`; task 0116)

SPEC §9 and §10, boards `AdminRules`, `AdminOversight` (tweak `page`) and `IpadV2` ("Business admin", "Business admin · Oversight"). Area id `governance`, top bar tab "Admin" (`Shell.tsx`), addresses `#/governance/<tab>`.

- **Who:** `BUSINESS_ADMIN` (the capabilities `Shell` checks are in the area table above). Each page also checks its own capability and shows a warn callout without it.
- **Frame:** `AreaFrame` (in `Governance.tsx`; IT and Operations use it too) gives the crumb "Admin", the title (the page tab's label), the lede (`adminRules.ts` `ADMIN_LEDE`), the group tabs (`GroupTabs`, tablist "Admin groups"; task 0120 item 3: a segmented control with a light selected fill, no solid black button) and the chosen group's page tabs (`Tabs`, tablist "Admin sections"). Groups: `adminRules.ts` `ADMIN_GROUPS`; `groupFor` (`ui.tsx`) picks the group of the open page, and a group tab opens its first page. The pages sit in `<div class="adm">` (CSS block `/* 0116 Admin (part A) */` in `r7.css`).
- **Addresses** (`store.tsx` `AREA_TABS.governance`, `toRoute`; `routeFromPath.test.ts`): every old address works. `#/governance/access` (People & roles, now part of Roles and permissions) opens `roles`; `#/governance/approvals` and the path `/governance/approvals` open For you (task 0114); an unknown tab opens `roles`.
- No tab of this area counts anything (Approvals and their count are in For you, task 0114).

| Group | Page tab (id) | Component | Calls | States |
|---|---|---|---|---|
| Access | Roles and permissions (`roles`) | `AdminRoles.tsx` (`RoleTable`, `PermissionTable`) | `GET` and `PUT /api/v1/admin/role-capabilities` | grey rows; `LoadErrorCard` "Roles & permissions didn't load"; `ActionError` "The changes weren't saved" |
| Access | Notifications (`notifications`) | `NotificationsBusiness.tsx`, `adminNotificationRules.ts` | see below | `SDV-NTF-007` means notifications are switched off |
| Records rules | Search fields (`metadata`) | `SearchFields.tsx`, `FieldList.tsx` | see below | the order is read back after saving |
| Records rules | Keeping documents (`retention`) | `KeepingDocuments.tsx` | `GET` and `PUT /api/v1/admin/retention-policy` (read again before saving); held count: the `total` of `GET /api/v1/admin/legal-holds` (task 0118, a real count) | `MAX_KEEP_DAYS` 36500; `SDV-RET-004` |
| Oversight | Legal holds (`holds`) | `LegalHolds.tsx` | `GET /api/v1/admin/legal-holds/documents?identifier=` (350 ms pause after typing); `GET /api/v1/admin/legal-holds?after=` (50 a page, task 0118); `POST /api/v1/admin/legal-holds` once per chosen document; `POST /api/v1/admin/legal-holds/{holdId}/release`; `GET /api/v1/admin/legal-holds/release-requests` | grey rows; empty list; `FailureNotice` |
| Oversight | Restrictions (`restrictions`) | `Restrictions.tsx`, `restrictionWords.ts` | `GET /api/v1/admin/restrictions`, `.../records?after=`, `.../level-changes?after=` | needs `VIEW_RESTRICTIONS` |
| Oversight | Decisions made (`decisions`) | `AdminDecisions.tsx` | `GET /api/v1/admin/access-requests/decided` | needs `APPROVE_SENSITIVE_ACCESS` |
| Oversight | Reports (`reports`) | `Reports.tsx`, `storageWords.ts` | see below | see below |
| Oversight | Audit reports (`audit-report`) | `AuditReports.tsx` | see "Audit reports" below | see below |
| Oversight | Licence (`licence`) | `Licence.tsx`, `licenceWords.ts` | `GET /api/v1/admin/licence` | load error card |

Every page: loading is `SkeletonRows` (no bare "Loading…"); failures in the catalog's words by code (`problemWords.ts` through `CardError.tsx`), never the server's text. Below 900 px every `.v-table` of the area becomes rows (`data-label`), the two- and three-card grids one column, the panels (`Drawer`) sheets; on a touch screen fields, selects, checks and the Reports pills are at least 44 px and a switch has a 44 px hit area.

### Roles and permissions (`AdminRoles.tsx`)

- **Roles** (`RoleTable`, table "Roles"; `adminRules.ts` `PEOPLE_ROLES`): Role, What it is for, Name in your sign-in system (the claim), Can change in Vero (Yes for Business user and Document steward, else No). Then the guidance "**To give someone a role,** add them to the group with that name in your sign-in system. Vero never stores passwords and keeps no list of people, so there is nothing to add here. Platform operations is your service provider’s role and is not listed." (No outside product is named.)
- **What each role may do** (`PermissionTable`; `ROLE_ACTIONS`, `ROLE_COLUMNS`): "Search records and open documents" always on; switches (named "<role>: <action>") for Download the PDF, Print, Add tags, Add comments, Permanently redact (badge "Cannot be undone"); a switch the server doesn't list in `configurableCapabilities`, or without `CONFIGURE_ROLE_PERMISSIONS`, is disabled. `policyChanged` compares the switches shown. Footer: Undo changes, **Save changes** (toast "Permissions saved"). The lede says "Changes apply the next time each person does something. Every change is recorded in the audit."

### Notifications (Business admin) (`NotificationsBusiness.tsx`, `adminNotificationRules.ts`)

- Status banner when Teams and Slack aren't connected: "Teams and Slack aren’t connected yet. IT connects them first; until then messages go by e-mail only."; the lede holds the privacy sentence ("Messages say the event, counts, times and a link. An e-mail may name the record’s identifier, never for a Highly Confidential record; Teams and Slack never name it.").
- **This entity’s events** (`EventsCard`, `EventLine`): every event `GET /api/v1/admin/notifications/business` lists, in its order, with On, How often (`allowedFrequencies`: Immediately, Every hour, Every 4 hours, Once a day with "at HH:mm"; a critical event only the first two and always on), By e-mail, Teams and Slack (the connected channels, or "None set up"). These are exactly the server's `Frequency` values (`NotificationSettingsService.schedule`: `IMMEDIATELY`, `EVERY_HOUR`, `EVERY_4_HOURS`, `ONCE_A_DAY` with `dailyAt`). Notes "E-mail names the record; Teams and Slack don’t." and "Always on: something is down."; a changed event is marked "· changed".
- **One Save for the list:** changes are kept as drafts (`draftsOf`, `patchRow`: Once a day starts at 08:00). The footer line (`pendingWords`) "Changes are kept until you save; one Save for the whole list." or "N events changed, not saved yet.", **Discard** and **Save changes** (off while nothing changed or a changed event is wrong: `listProblems` with `notificationWords.ts` `draftProblem`). Save sends `PUT /api/v1/admin/notifications/business/events/{id}` once per changed event (`pendingChanges`, only what changed: `changeOf`), one after another (`saveEach`); a refusal doesn't stop the others. Saved events take the server's answer, an event not saved keeps its draft (`afterSave`) and shows `ActionError` "The setting wasn’t saved" in its row; above the footer "N events not saved". Toast (`saveWords`): "Notifications saved · N events changed." or "N events saved, M not saved" (stays until closed).
- **This entity’s time zone** (`ZoneForm` from `NotificationParts.tsx`): Now, own time zone, Save, "Follow the customer’s" (`PUT .../business/time-zone`).
- **Who gets e-mail** (`RecipientsByRole`, `AddRecipient`): the lists by role (`RECIPIENT_ROLES`), "Not confirmed" badge (`confirmedWords`), Remove (`DELETE .../business/recipients/{id}`), Add (list, user ID, e-mail; `POST .../business/recipients`); "The user ID is the one Vero shows for the person, for example in For you." `GET .../business/recipients` loads them.
- The IT screen keeps `NotificationParts.tsx` `EventsTable` (a Save per row).

### Search fields (`SearchFields.tsx`, `FieldList.tsx`)

- Sending system select (more than one source); `GET /api/v1/admin/metadata-sources`, then for the chosen one `GET /api/v1/admin/ingestion-sources/{id}/metadata-fields`, the display order and record title (`GET`/`PUT /api/v1/admin/metadata-sources/{id}/display-order`, `.../record-title`) and `GET /api/v1/admin/case-fields`.
- **Fields** (table "Search fields"): Order (drag handle with the arrow keys, and ↑ ↓ buttons "Move X up/down"; `adminRules.ts` `moveKey`; saved at once and read back), Field ("Identifier · always searchable", "Sensitive"), Searchable (switch; an identifier "Always"), How it matches (a select Exact / Starts with / Contains when searchable and not sensitive, else `matchWords`: "Whole value only, any case" or "—"), Sensitive (switch from the case-field rule, disabled when locked; `PUT /api/v1/admin/case-fields/{key}/...`, for every sending system), Edit. A field change is `PUT /api/v1/admin/metadata-sources/{id}/fields/{key}` (toast "Field saved"; a field nobody searches is stored as Exact). Hints: drag or ↑ ↓; the first identifier is the record's identifier on admin pages.
- **Edit** (`Drawer`): label (≤ 200), People can search by it, Sensitive (with the lock sentence), How it matches (radios with examples, "Upper and lower case never matter."), Technical details (field key, type, normalization, version).
- Three cards: **Record title** (first and second field, Save; the default sentence), **Limits** (Records per page 25 (most 50), Comment length 2,000, Tag length 80: `BUSINESS_LIMITS`, `MAX_PAGE_SIZE`), **Field list** (`FieldList.tsx`: Export `GET /api/v1/admin/case-fields/export`; Import → `POST .../import/preview` → dialog "Import this field list?" → `POST .../import`).
- Empty: "No fields yet — IT adds the fields a sending system sends. They appear here once it has."

### Keeping documents (`KeepingDocuments.tsx`)

- **Rule in use** (facts): In use (`ruleWords`: "Keep for 7 years", "Keep forever"; "Counted from the day each document arrives."), Set by (name · date, "Set at installation", never a sign-in ID: `setByWords`), Why this changed, On legal hold (link to Legal holds, "N documents are never deleted while held"; N is the server's `total`, task 0118: no cap, no "200 or more").
- **Changing the rule** (a form on the page): Keep new documents for (whole number with years / months / days, or Forever; a year 365 days, a month 30; `keepPeriodValid`, at most `MAX_KEEP_DAYS` 36,500 days; `keepPeriodHint`), Why this changed (required, ≤ 1000), "Applies only to documents received from now on…", When time is up ("Vero deletes the document for good and records it in the audit. A daily cleanup does this."), "This change has been approved" (required: `keepReady`), Cancel (back to the rule in use), **Start new rule**. Before saving the rule is read again; a change by someone else (or `SDV-RET-004`) shows "The rule changed while you were editing". Toast "New rule in use".
- **Earlier rules** (`FoldGroup`, folded, with the count): rule, in use from – to, set by, why.

### Legal holds (`LegalHolds.tsx`)

- **Put a document on hold:** the record's number (labelled with the record's own identifier label, `holdLabel`, else "Contract number"), Reason (3–500); the documents found (`HoldChoice`, group "Documents of <number>": "N documents of <number> (M already on hold)", "You won’t see their titles or contents", one tick per document by received date, pages and level; one on hold already can't be chosen). **Hold N documents** (`documentsToHold`, `holdReady`, `holdButtonWords`) holds the ticked ones one by one; refusals "N documents were not held: …" in the catalog's words. Toast "Hold placed on N documents".
- **On hold now · N** (`HoldList`, table "Legal holds in place"; task 0118: N is the server's `total`; 50 a page with `Pager` Next page and First page, as Quarantine's incidents; with more than one page the heading says "Showing 51–100 of 230." (`adminRules.ts` `holdRangeWords`); placing a hold, or Retry after a failed load, goes back to the first page; a stale page position is `SDV-HLD-013`): record and document, level, received, reason, placed by, since; **Request release** or "Release requested". The note under it: another Business admin decides a release in For you, not the one who placed the hold; once released the daily cleanup can delete it and a sealed original is destroyed.
- **Ask to release this hold** (dialog): why it can be released (3–500), Send request.

### Restrictions (`Restrictions.tsx`, `RestrictionsView`)

Read only. Six tiles (`restrictionTiles`, group "Restrictions at a glance"): Restricted documents, Records with a record level, Level changes 30 days, Lowering requests waiting, Legal holds, Open quarantine incidents. Task 0120 item 1: neutral; only Lowering requests waiting above zero carries the yellow "needs you" mark (the Business admin decides those in For you). Then: Restricted documents by sending system (a select of one system, `levelsShown`; "Stewards change levels in Records"), cards Lowering requests waiting (link **For you**), Legal holds (link **Legal holds**), Open quarantine incidents (no link: the Stewards'), Records with a record level (paged, `Pager`), Level changes, last 30 days (When, Record, What, From, To, Who; paged). Records by their primary identifier only.

### Decisions made (`AdminDecisions.tsx`)

Every Business admin's decisions of the last 30 days, newest first, at most 50 (the list For you's Decided recently shows): Decided (`whenAt`), Record, Request (`decidedWhat`), Decision (Approved / Declined), By; a button to For you for the waiting requests. Empty: "Nothing was decided in the last 30 days". Error: "Recent decisions didn't load". The server sends neither who asked nor the reason (`DecidedRequest`), so the board's "Requested by" column is not shown.

### Reports

"Counts only. No document contents, titles or names." Four reports as pills (the chosen one filled); each has Export CSV. A coded refusal shows inline; any other failure shows the `FailureNotice` card; loading is grey rows.

| Report | Read | CSV export | Period |
|---|---|---|---|
| Daily intake | `GET /api/v1/admin/reports/intake` | `.../intake/export` | at most 31 days |
| Sensitivity | `.../sensitivity` | `.../sensitivity/export` | at most 366 days |
| Storage and retention | `.../storage` | `.../storage/export` (registered) | no period; a Refresh button |
| Activity | `.../activity` | `.../activity/export` | at most 92 days; the busiest 20 |

### Audit reports (`AuditReports.tsx`, `auditReportWords.ts`)

- **Who:** `GENERATE_AUDIT_REPORT`, under Admin › Oversight and on the IT tab. Without it, the screen shows "Only a Business admin or IT generates audit reports".
- **Shows:**
  - a "New audit report" form: first and last day (whole days in UTC), result, record number (at most 300 characters) and level; Generate report; "At most 10,000 events per report."
  - the register "Audit reports · N" (table "Audit report register"), newest first, with CSV and PDF
  - Verify an audit report: a CSV file or a pasted fingerprint, **Check**; "Matches." / "No match."
- **Calls:**
  - `GET /api/v1/audit-reports`
  - `POST /api/v1/audit-reports` (generate)
  - `GET /api/v1/audit-reports/{id}/csv` or `.../pdf` (each copy is audited)
  - `POST /api/v1/audit-reports/verify` with the fingerprint only
- **Verify:** the SHA-256 of a chosen CSV is worked out in the browser by `sha256Hex`; the file is never sent. A pasted fingerprint is checked by `pastedFingerprint`.
- **Loading:** grey rows in the register.
- **Empty:** "No audit report has been generated yet."
- **Error:**
  - the list: `FailureNotice` "Audit reports didn't load"
  - generate: "Not generated"
  - a download: "Not downloaded"
  - Verify: "Not checked"
  - a wrong period: the `periodProblem` text

### Licence (`Licence.tsx`, `licenceWords.ts`)

`LicenceBody`: the banner (`licenceSentence`: valid, ending, ended, not started, product not licensed); "The server’s clock is behind" in Vero's words (`CLOCK_BEHIND`; the server's `clockMessage` is not shown); the facts Customer, Licence (id, version, test environment), Starts, Ends, Updates until, Renewal starts, Entities; **This entity’s use this month** (table "Use this month": Storage, People at the same time, Stewards and administrators; used of allowed; the note `useNoteWords`: "Counted once a day" / "Month’s highest", then Near / At / Over the allowance) and "Counted, never stopped…". IT (About) also gets the usage file (`UsageFile`). The board's "1 TB" style units are not used: the server sends GB.

## IT (`TenantAdmin.tsx`; task 0116)

- **Who:** `IT_ADMIN` (`CONFIGURE_INGESTION_SOURCES`).
- **Design:** SPEC §9, boards `ItAdmin.dc.html` (tweak `page`) and `IpadV2.dc.html` "IT admin".
- **Tabs** (`store.tsx` `AREA_TABS.tenant`): Status (`status`), Sending systems (`integrations`), Storage (`storage`), Sign-in (`authentication`), Notifications (`notifications`), Audit reports (`audit-report`), About (`about`). Task 0116: the old tabs Problems (`#/tenant/problems`) and Access granted (`#/tenant/it-look`) are parts of Status; their addresses open Status (`toRoute`). `#/tenant/environment` opens About (task 0012).
- **Frame:** `AreaFrame` (from `Governance.tsx`), crumb "IT", tab list "IT sections". The Storage tab is marked when `GET /api/v1/admin/storage-volumes` shows a volume that `volumeNeedsAttention`.
- Ending an approved print or download early (`/api/v1/admin/access-requests/{requestId}/end-grant`, task 0110b) is the Business admin's, not IT's.

### Status (`ItStatus.tsx`, `itStatusRules.ts`)

- **Tiles** (`ItTiles`; words from `storageTile`, `sourcesTile`, `signInTile`, `problemsTile`): Storage, Sending systems, Sign-in, Problems, each with a dot (ok, warn, bad, neutral), one sentence and a link to the tab that fixes it ("Add a volume →", "Test sign-in →" …).
  - Storage: the volume in trouble first (can't reach, full, can't write, nearly full with its warn percentage), else the fullest active volume; "No volume yet" is bad; no volume in use says deliveries are refused.
  - Sending systems: "N receiving · M paused · last delivery <ago>" (the newest `lastActivityAt` of the first 20 systems' summaries).
  - Sign-in: the provider in use; the server keeps no result of the last test, so the tile links to Sign-in to run one. None in use is bad, except on the local test sign-in.
  - Problems: problems to look at and unidentified intake attempts in 7 days.
  - Calls: `GET /api/v1/admin/storage-volumes`, `GET /api/v1/admin/ingestion-sources`, `GET .../{id}/operations` (at most 20), `GET /api/v1/admin/login-connection`; the Problems tile reads the summary below. A part that didn't load says so on its tile; "Checking…" while it loads.
- **Problems by kind:** `ProblemsBlock` with `role="tenantIt"` (see Platform operations › Problems), without the code column. Check again reads the summary, the tiles and the checks again.
- **Checks:** `Checks` with `role="tenantIt"` (see Platform operations › Checks), with the diagnostic bundle.
- **Audit integrity** (`AuditIntegrity.tsx`, words `auditIntegrityRules.ts`; task 0133, after the checks): a dot and headline ("Every audit row is sealed and unchanged", "Sealed, but only partly guarded" with what is off, "Not checked yet", or "The audit was changed outside Vero" with the count); each finding in words ("An audit row was changed", "The newest audit rows are gone (…)") with its place ("chain no. 7", "chain no. 5 to 9", "chain no. 13, anchored <time>"), a cut-off end adding "usually a restore of the database alone"; "Last checked <time> (every row | new rows)" and Check now.
  - **Acknowledge…** (only with `CONFIGURE_TENANT_AUTH`): a dialog naming the finding, saying to acknowledge only what can be explained, a Reason (1–500, counter); toast "Finding acknowledged".
  - **Calls:** `GET /api/v1/operations/audit-integrity`, `POST …/check`, `POST …/acknowledge` (`SDV-AUD-020`). **Loading:** `SkeletonRows`. **Error:** `ErrorCard` "The audit check didn't load."; a refused acknowledgement in a callout.
- **Access granted to you and to support** (`ItAccess.tsx`; tasks 0113 and 0116; board ItAdmin "Status", IpadV2):
  - **Let IT look:** each open look given to this IT admin: "Let IT look · a document · Granted by … · “reason” · N min left", Open read-only. None: "Let IT look: nobody has let you look at a document right now." The server's list carries no document name, so the row can't name it; the opened look does.
  - **Support session** (only with `CONFIGURE_TENANT_AUTH` in the session): open: "Support session · open · Granted by … · “reason” · 3 h 12 min left" and End now (a dialog "End the support session now?", Keep it / End now; toast "Support session ended"). None: "Support session: none active" and "Grant support a session…".
  - **Grant support a session** (`GrantSessionDialog`): what support then sees (technical side only, never a document's content, audited, ends by itself); Reason or ticket (3–500 characters, counter), For how long (30 minutes, 1, 2, 3 or 4 hours; default 1 hour; `opsSessionRules.ts` `SESSION_LENGTHS`, server 1–240 minutes); Grant session is greyed until `sessionFormProblem` is null; toast "Support session granted".
  - **Ended, last 30 days** (folded): support sessions (granted by, reason, length, start, "Ended early by …" (IT), "Ended by support (name)" (task 0118, changeset 057) or "Time ran out"; `opsSessionRules.ts` `sessionEndWords`) and looks (granted by, reason, minutes, when, "Ended early" or "Time ran out").
  - The note: both are time-limited, logged and end by themselves; Let IT look is read-only and never Highly Confidential; support sees technical details only.
  - **Calls:** `GET /api/v1/it/it-look`; `GET /api/v1/admin/support-sessions`; `POST /api/v1/admin/support-sessions` (`{minutes, reason}`; `SDV-SUP-001`, `SDV-SUP-002`); `POST /api/v1/admin/support-sessions/{sessionId}/end` (`SDV-SUP-003`). Both lists are asked for again every 30 seconds while no look is open; time left moves every 15 seconds.
  - **Loading:** `SkeletonRows`. **Error:** `ErrorCard` "Your looks didn't load." / "Support sessions didn't load."; a refused grant or end shows the code's words from `problemWords.ts` in a callout ("The session wasn't granted", "The session didn't end").
- **Opening a look** (`ItLook.tsx` `ItLookViewer`, over the page under the app's top bar): a dark banner "Looking · <granter> let you look at <document kind> for <reason>. View only. · mm:ss left · Done"; the pages (`PageStage`, same zoom, page bar, swipe and pinch as the viewer; no Find, Download, Print, Redact, Level, Comments or Tags); a **Technical view** panel (a fold-out under the pages below 900 px): file name and pages (from the viewer's answer), stored in (volume), size, type, received from and when, status, attempts and error code (from the technical view of the document), document ID, viewing ID; "When time runs out the page closes and says so."
  - **Ends:** when the countdown reaches 0, or any call answers `SDV-ITL-004`, the look closes with the toast "This look has ended". Done or Esc closes it.
  - **Calls:** `GET /api/v1/it/it-look/{grantId}/viewer`; `GET /api/v1/it/it-look/{grantId}/viewer/pages/{n}?scale=&viewingId=`; `GET /api/v1/operations/documents/{documentId}` (the technical view; audited `DOCUMENT_TECHNICAL_VIEWED`, once per opening). Never a business document endpoint. A look that doesn't open shows the refusal in words (`SDV-ITL-002` when the document became Highly Confidential).

### Storage (`Storage.tsx`)

- **Shows:**
  - a banner for each volume in trouble
  - the volumes, with their role in words (`storageRoles`), how full each is, and when it warns and stops
  - Technical details
- **Calls:**
  - `GET /api/v1/admin/storage-volumes`
  - adding, in three steps (`AddVolume`):
    1. name and folder
    2. `POST /api/v1/admin/storage-volumes/check` (the write check)
    3. role, then `POST /api/v1/admin/storage-volumes`
  - Edit (`EditVolume`): `PUT /api/v1/admin/storage-volumes/{id}`
- **Loading:** `SkeletonRows`. Below 900 px the volumes table becomes rows (`ops-rows`).
- **Empty:** "No volumes yet. Add one so Vero can store documents."
- **Error:** `FailureNotice` "Storage didn't load"; "The folder wasn't checked"; "The volume wasn't added"; "The volume wasn't saved".

### Sign-in (`SignIn.tsx`, `signInTestWords.ts`)

- **Shows:** the sign-in connection, read only.
- **Calls:**
  - `GET /api/v1/admin/login-connection`
  - Test sign-in: `POST /api/v1/admin/login-connection/test`
- **Loading:** `SkeletonRows`.
- **The test answer** reads `PASSED`, `FAILED` or `NO_CONNECTION`. Anything but `PASSED` counts as not passed. The platform-core code is shown as it is. `codeHint` explains `IDN_TEST_SIGN_IN_REQUIRED`.

### Sending systems (`Integrations.tsx`; tab `integrations`)

- **Shows:**
  - the sending systems, with their status (`statusLine`)
  - for the chosen system:
    - what it sends
    - its limits per delivery (`limitInUse`: the smaller of its own and the standard)
    - how it proves who it is
    - Technical details
- **Calls:**
  - reading:
    - `GET /api/v1/admin/ingestion-sources`
    - `GET .../standard-limits`
    - `GET .../{id}/operations` (deliveries, documents and the last problem)
    - `GET .../{id}/source-fields`
    - `GET /api/v1/admin/login-connection` (the sign-in name)
  - pausing and starting: `PUT /api/v1/admin/ingestion-sources/{id}`
- **The three-step editor (`SourceEditor`)**
  - **Reads:**
    - `GET /api/v1/admin/case-fields` (types that are locked)
  - **Saves:**
    - a new system: `POST /api/v1/admin/ingestion-sources`
    - its settings: `PUT .../{id}`
    - each changed field: `PUT .../{id}/source-fields/{fieldKey}`
  - A new system can be saved as paused.
- **Loading:** `SkeletonRows`.
- **Empty:**
  - "No sending systems yet. Add the first one."
  - "No fields yet."
- **Error:** `FailureNotice` "Integrations didn't load"; "The sending system wasn't saved".

### Notifications (IT) (`NotificationsIt.tsx`)

- **Shows:** Channels (mail, Teams and Slack from the install configuration; where each secret is kept, never a secret), "Nothing is sent yet" while the channels aren't connected, the app address and Connect, the destinations table (rows below 900 px; task 0126: a failed delivery reads in this screen's words for its code and channel, `destinationFailureWords`, with the code), Customer time zone, Technical notifications, IT Admins who get e-mail.
- **Loading:** `SkeletonRows`.
- **Calls:**
  - `GET /api/v1/admin/notifications/it`
  - Connect channels: `PUT .../it`
  - events:
    - `GET .../it/events`
    - `PUT .../it/events/{id}`
  - time zone: `PUT .../it/time-zone`
  - recipients:
    - `GET .../it/recipients`
    - `POST .../it/recipients`
    - `DELETE .../it/recipients/{id}`
- **Error:** `SDV-NTF-007` means notifications are switched off.

### Other IT tabs

- **Audit reports:** the same `AuditReports` as Business administration.
- **About:** `About` with `role="tenantIt"`, which adds `Licence`. IT can also export usage with `POST /api/v1/admin/licence/usage-export?startAgain=`; `SDV-LIC-003` shows "start again".

## Platform operations (`Operations.tsx`, `opsWords.ts`, `OpsSession.tsx`, `opsSessionRules.ts`; task 0116)

- **Who:** `PLATFORM_OPERATIONS_ADMIN` (`VIEW_TECHNICAL_FAILURES`). Task 0110b: the server gives Platform Operations its capabilities in an entity only during a support session (`GET /api/v1/support-session` tells whether one is open); outside one the area's calls are refused.
- **Design:** SPEC §9, boards `PlatformOps.dc.html` (tweak `page`) and `IpadV2.dc.html` "Platform operations". Tokens only, so the dark theme follows.
- **Tabs** (`AREA_TABS.operations`): Overview, Problems, Storage, Health, Checks (task 0116; before inside Health), Audit log (`audit`; the label read "Audit"), About. Old addresses: `#/operations/intake` and `incidents` open Problems, `configuration` opens About.
- **Frame:** the session bar, then `AreaFrame` (crumb "Platform operations", tab list "Platform operations sections"). The area tab on the top bar shows the problem count in red (`Shell.tsx` `useIncidentCount`, only while the session gives `VIEW_TECHNICAL_FAILURES`).
- **Support-session bar** (`OpsSessionBar`, `SessionBarView`; `sessionBar`): under the header, quiet: "Support session · <customer> · granted by <name> (IT) · “<reason>” · technical only, no document content · <3 h 12 min left> · End session" (task 0118, 0116b: the reason from the status call, left out when empty; End session only while open with a known `sessionId`, `canEndOwnSession`; otherwise "The customer's IT ends it"). The customer is the session's `tenantDisplayName`. Calls `GET /api/v1/support-session`, again every minute; the time left moves every 30 seconds. When the session has ended (or the time ran out) the bar turns amber: "The support session has ended… new requests are refused" with Reload; when the status can't be read: "Vero couldn't say whether the support session is still open" with Reload. **End session** (task 0118): the dialog `EndSessionDialog` "End the support session now?" (you leave the customer now; Operations shows nothing until their IT admin grants a new session; you can't open or extend one; the end is recorded in their audit with your name), Keep it / End session; it calls `POST /api/v1/support-session/{sessionId}/end` (`endOwnSupportSession`), then reloads the page, so `Shell.tsx` shows the no-session page; a refusal (e.g. `SDV-SUP-003`, already ended) shows in the dialog in `problemWords.ts`'s words ("The session didn't end"). Platform operations never grants or extends a session.
- **No session** (`OpsNoSession`, shown by `Shell.tsx` instead of "This page isn't part of your role" when the person holds the Platform operations role but the session gives no `VIEW_TECHNICAL_FAILURES`): "No support session is open for <entity>", what to ask the customer's IT admin (IT › Status, at most 4 hours, recorded in their audit), Check again (reload; "A session is open now. Reload to start." once `GET /api/v1/support-session` says open).
- **iPad** (SPEC §10): below 900 px the tables marked `ops-rows` (problems, attempts, checks, services, storage, audit) become rows; panels are bottom sheets (`Drawer`); with a coarse pointer chips, links in tiles and buttons are at least 44 px.

### Overview

- **Shows:**
  - one opening sentence (`overviewSentence`)
  - four tiles: Problems, Storage, Services and Cleanup, each opening its tab (Services names each of `SERVICE_KEYS` that is down or unknown; task 0125 added storage)
  - Latest activity: meaningful events only (`isMeaningfulActivity`), reading up to 5 pages back
- **Calls:**
  - `GET /api/v1/operations/summary`
  - `GET /api/v1/operations/retention-status`
  - `GET /api/v1/operations/audit-events?limit=100`
  - documents deleted today: `GET .../audit-events` with `action=DOCUMENT_RETENTION_DELETED`
- **Loading:** `SkeletonRows`; the cleanup tile says "Counting…".
- **Empty:** "Nothing lately besides searches and routine views."
- **Error:** `FailureNotice` "The overview didn't load"; "The latest activity didn't load."

### Problems (`Problems.tsx`, `opsProblemRules.ts`, `problemWords.ts`; task 0116)

- **Who:** Platform operations (this tab) and IT (inside IT › Status), read only.
- **Kinds** (`opsProblemRules.ts`): the server's states map onto the chips: `PROCESSING_FAILED` Could not store; `PROCESSING`, `REDACTION_PROCESSING`, `RETENTION_DELETING` Stuck; `INCOMPLETE`, `OPEN`, `RECEIVING` Missing documents (`STATE_KIND`). A state of no kind is listed under All as "Other" and named in the callout "Some problems fit no kind"; a could-not-store code without words (`codesWithoutWords`, not in `PROCESSING_ERROR_WORDS`) is named in "Some codes have no words yet".
- **Shows:**
  - one card "Problems by kind": chips All · Could not store · Stuck · Missing documents with counts (group "Show"), a note, Check again
  - a callout when part of the list didn't load; the "too busy" callout when `busyAnswers.lastHour` is above 0
  - the list "Problems list": Kind, What happened, Record, Sending system, Code (Platform operations only: the error code, the state, or "1 of 2 received · attention after 24 h"), Attempts, Last activity
  - a panel for each problem (`ProblemBody`): What happened, What it means, What you can do, "Copy a note for the … team" (`problemNote`; not for "Other"), Technical details
  - Unidentified intake attempts (last 7 days)
- **Calls:** `GET /api/v1/operations/summary` (`useProblems`). "Check again" loads it again.
- **Loading:** `SkeletonRows`.
- **Empty:** "No problems right now." / "None of this kind right now." / "None in the last 7 days."
- **Error:** `FailureNotice` "Problems didn't load".

### Storage (read only)

- **Shows:** each volume's role (`storageRoleWord`), how full it is and whether it can store (`canStoreWords`), "What to do" (`storageWhatToDo`) and Technical details.
- **Calls:** `GET /api/v1/operations/summary`.
- **Loading:** `SkeletonRows`.
- **Empty:** "No storage volume is set up."
- **Error:** `FailureNotice` "Storage didn't load".

### Health

- **Shows:**
  - services (`ServiceRows`, `SERVICE_KEYS`): Vero, Database, Key service and Storage (task 0125), each with status, response time (`responseTimeWords`: "12 ms", "Under 1 ms", "Not measured" when the server sent none) and last checked (`lastCheckedWords`: `fmtWhen`, "Not checked" when none). A service that is down gets a callout; storage that needs attention (`WARNING`) or a service not set up gets a yellow dot and its sentence in the row. Below 900 px the rows stack with their labels (`.ops-rows`)
  - a line pointing to Checks (task 0116: the checks moved to their own tab)
  - Automatic cleanup (`cleanupWords`)
  - Audit chain (`ChainLockView`, words `auditIntegrityRules.ts` › `chainLockWords`; task 0133, Q-26 (a)): "N sealings in the last hour. Wait for the chain: median …, 95% within …, longest …. Busiest second: N (measured limit about 1,117 a second)."; yellow with "What to do: … Tell support" when the busiest second passes half of it; "No audit row of this entity was sealed on this server in the last hour."; read again with Check now (`GET /api/v1/operations/audit-integrity/chain-lock`)
  - a callout when the database schema doesn't match (`schemaWords`)
  - Technical details (per service: component, status, server time and check time; the whole check's time in the browser)
- **Calls:**
  - `GET /api/v1/operations/summary`
  - `GET /api/v1/operations/retention-status`
  - `GET /api/v1/system/info`
  - "Check now" loads them again.
- **Loading:** "Checking…".
- **Error:** `FailureNotice` "Vero couldn't check its services"; the cleanup panel says "Vero couldn't say how automatic cleanup is doing."

### Checks (`Checks.tsx`, `checkWords.ts`)

- **Who:** Platform operations (tab Checks) and IT (IT › Status).
- **Shows:** check, state, why, what to do and code; Check again; Download diagnostic bundle with its note. Task 0126: why and what to do are this screen's words for the check's code (`CHECK_WORDS`, `checkSentences`), filled with the server's values; a value not given reads "(not known)"; a code without words says so.
- **Calls:**
  - `GET /api/v1/operations/checks` (Check again reads it again)
  - Download diagnostic bundle: `GET /api/v1/operations/diagnostic-bundle` (audited)
- **Loading:** `SkeletonRows`.
- **Empty:** "Not checked yet. Check again in a minute."
- **Error:** `FailureNotice` "The checks didn't load"; "Not saved".

### Audit log (`AuditLog.tsx`, `auditWords.ts`; tab `audit`)

- **Shows:**
  - filters: activity group (`ACTIVITY_GROUPS`), person, period (default last 7 days), sensitivity and record number
  - More filters: action code, actor, target, correlation ID, result, and "Include view events"
  - audit events as sentences (`auditSentence`)
  - a drawer for each event, with Technical details
- **Calls:**
  - `GET /api/v1/operations/audit-events` with a cursor; "Load older events" gets the next page
  - Export: `GET /api/v1/operations/audit-events/export` (audited)
- **Loading:** `SkeletonRows`.
- **Empty:** "Nothing matches in the events loaded so far."
- **Error:** `FailureNotice` "The audit didn't load"; "Older events didn't load"; an inline note when the export failed.

### About (`About.tsx`)

- **Who:** Platform operations and IT.
- **Shows:**
  - facts: product, status, organization, sign-in, database (task 0116: whether it matches this version, from `databaseSchema`), checked
  - "Copy details for support"
  - Technical details
  - IT also sees `Licence`
- **Calls:**
  - `GET /api/v1/system/info`
  - `GET /api/v1/session`
  - IT only: `GET /api/v1/admin/login-connection`
- **Loading:** `SkeletonRows`.
- **Error:** `FailureNotice` "About this installation didn't load".

## Design system (`DesignSystem.tsx`)

- **Who:** development builds only (area `system`).
- **Tabs:**
  - Foundations: colour, type and layout
  - Components: buttons, status, inputs and callouts
  - States: loading, empty, error and permission boundary
- **Calls:** none.

## Source files

- `frontend/sdv-ui/src/api.ts`
- `frontend/sdv-ui/src/auth.ts`
- `frontend/sdv-ui/src/main.tsx`
- `frontend/sdv-ui/src/vite-env.d.ts`
- `frontend/sdv-ui/src/r7/About.tsx`
- `frontend/sdv-ui/src/r7/AdminDecisions.tsx`
- `frontend/sdv-ui/src/r7/adminNotificationRules.ts`
- `frontend/sdv-ui/src/r7/AdminRoles.tsx`
- `frontend/sdv-ui/src/r7/adminRules.ts`
- `frontend/sdv-ui/src/r7/AuditLog.tsx`
- `frontend/sdv-ui/src/r7/AuditReports.tsx`
- `frontend/sdv-ui/src/r7/auditReportWords.ts`
- `frontend/sdv-ui/src/r7/auditWords.ts`
- `frontend/sdv-ui/src/r7/brand.ts`
- `frontend/sdv-ui/src/r7/CardError.tsx`
- `frontend/sdv-ui/src/r7/Checks.tsx`
- `frontend/sdv-ui/src/r7/checkWords.ts`
- `frontend/sdv-ui/src/r7/DesignSystem.tsx`
- `frontend/sdv-ui/src/r7/EntityChoice.tsx`
- `frontend/sdv-ui/src/r7/entry.tsx`
- `frontend/sdv-ui/src/r7/FieldList.tsx`
- `frontend/sdv-ui/src/r7/firstStartWords.ts`
- `frontend/sdv-ui/src/r7/ForYou.tsx`
- `frontend/sdv-ui/src/r7/ForYouPanel.tsx`
- `frontend/sdv-ui/src/r7/ForYouOwn.tsx`
- `frontend/sdv-ui/src/r7/forYouRules.ts`
- `frontend/sdv-ui/src/r7/Governance.tsx`
- `frontend/sdv-ui/src/r7/Integrations.tsx`
- `frontend/sdv-ui/src/r7/KeepingDocuments.tsx`
- `frontend/sdv-ui/src/r7/LegalHolds.tsx`
- `frontend/sdv-ui/src/r7/Licence.tsx`
- `frontend/sdv-ui/src/r7/licenceWords.ts`
- `frontend/sdv-ui/src/r7/liveApi.ts`
- `frontend/sdv-ui/src/r7/Mark.tsx`
- `frontend/sdv-ui/src/r7/model.ts`
- `frontend/sdv-ui/src/r7/Notices.tsx`
- `frontend/sdv-ui/src/r7/NotificationParts.tsx`
- `frontend/sdv-ui/src/r7/NotificationsBusiness.tsx`
- `frontend/sdv-ui/src/r7/NotificationsIt.tsx`
- `frontend/sdv-ui/src/r7/notificationWords.ts`
- `frontend/sdv-ui/src/r7/Operations.tsx`
- `frontend/sdv-ui/src/r7/opsWords.ts`
- `frontend/sdv-ui/src/r7/Problems.tsx`
- `frontend/sdv-ui/src/r7/problemWords.ts`
- `frontend/sdv-ui/src/r7/Quarantine.tsx`
- `frontend/sdv-ui/src/r7/QuarantineExposure.tsx`
- `frontend/sdv-ui/src/r7/QuarantinePanel.tsx`
- `frontend/sdv-ui/src/r7/quarantineRules.ts`
- `frontend/sdv-ui/src/r7/quarantineWords.ts`
- `frontend/sdv-ui/src/r7/quickSearchRules.ts`
- `frontend/sdv-ui/src/r7/r7.css`
- `frontend/sdv-ui/src/r7/recordColumns.ts`
- `frontend/sdv-ui/src/r7/LiveMatches.tsx`
- `frontend/sdv-ui/src/r7/liveMatchRules.ts`
- `frontend/sdv-ui/src/r7/readOnlyActions.ts`
- `frontend/sdv-ui/src/r7/RecordPanel.tsx`
- `frontend/sdv-ui/src/r7/recordMarks.tsx`
- `frontend/sdv-ui/src/r7/Records.tsx`
- `frontend/sdv-ui/src/r7/RecordsFilters.tsx`
- `frontend/sdv-ui/src/r7/RecordsResults.tsx`
- `frontend/sdv-ui/src/r7/RecordsStart.tsx`
- `frontend/sdv-ui/src/r7/recordSearchRules.ts`
- `frontend/sdv-ui/src/r7/typedDates.ts`
- `frontend/sdv-ui/src/r7/Reports.tsx`
- `frontend/sdv-ui/src/r7/Restrictions.tsx`
- `frontend/sdv-ui/src/r7/restrictionWords.ts`
- `frontend/sdv-ui/src/r7/SealedOriginal.tsx`
- `frontend/sdv-ui/src/r7/SearchFields.tsx`
- `frontend/sdv-ui/src/r7/searchRouting.ts`
- `frontend/sdv-ui/src/r7/Sensitivity.tsx`
- `frontend/sdv-ui/src/r7/Shell.tsx`
- `frontend/sdv-ui/src/r7/SignIn.tsx`
- `frontend/sdv-ui/src/r7/SignInGate.tsx`
- `frontend/sdv-ui/src/r7/signInTestWords.ts`
- `frontend/sdv-ui/src/r7/signInWords.ts`
- `frontend/sdv-ui/src/r7/sourceChoice.ts`
- `frontend/sdv-ui/src/r7/Storage.tsx`
- `frontend/sdv-ui/src/r7/storageWords.ts`
- `frontend/sdv-ui/src/r7/store.tsx`
- `frontend/sdv-ui/src/r7/TenantAdmin.tsx`
- `frontend/sdv-ui/src/r7/ui.tsx`
- `frontend/sdv-ui/src/r7/Viewer.tsx`
- `frontend/sdv-ui/src/r7/ViewerInfo.tsx`
- `frontend/sdv-ui/src/r7/ViewerPages.tsx`
- `frontend/sdv-ui/src/r7/ViewerRail.tsx`
- `frontend/sdv-ui/src/r7/viewerRules.ts`
- `frontend/sdv-ui/src/r7/ItLook.tsx`
- `frontend/sdv-ui/src/r7/itLookRules.ts`
- `frontend/sdv-ui/src/r7/AuditIntegrity.tsx`
- `frontend/sdv-ui/src/r7/auditIntegrityRules.ts`
- `frontend/sdv-ui/src/r7/ItAccess.tsx`
- `frontend/sdv-ui/src/r7/ItStatus.tsx`
- `frontend/sdv-ui/src/r7/itStatusRules.ts`
- `frontend/sdv-ui/src/r7/OpsSession.tsx`
- `frontend/sdv-ui/src/r7/opsSessionRules.ts`
- `frontend/sdv-ui/src/r7/opsProblemRules.ts`
- `frontend/sdv-ui/src/r7/topbar/AccountMenu.tsx`
- `frontend/sdv-ui/src/r7/topbar/topbar.css`
- `frontend/sdv-ui/src/r7/topbar/TopBar.tsx`

## Open points seen while reading

File paths are relative to `frontend/sdv-ui/src/`.

| File:line | Kind | Observation |
|---|---|---|
| `r7/About.tsx:52` | later | The Build line falls back to `'SDV'` when the server sends no `productCode`. **Later (task 0132):** BACKLOG item 9. |
| `r7/Sensitivity.tsx:239` | fixed | The request text says "within 24 hours" as a fixed value. **Fixed in task 0132.** |
| `r7/EntityChoice.tsx:72` | unused | Tells a Business Admin they can activate further entities, but no screen calls `POST /api/v1/admin/entities/{slotId}/activate`. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/Notices.tsx:143` | doc-code gap | The `IntakeNotices` pop-up shows the server's notice `message` text (For you's Updates uses its own words, `sentAgainLine`). |
| `r7/topbar/TopBar.tsx:21` | unused | The `extra` prop is never passed by `Shell`. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/topbar/AccountMenu.tsx:18` | unused | `AccountPerson.entity` is never set. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/liveApi.ts:254` | unused | `recordLevelHistory` has no caller. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/opsWords.ts:146` | unused | `setOnPurpose` has no caller. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/notificationWords.ts:20` | unused | `frequencyWords` is used only by tests. Listed in `docs/work/0132-unused.md` (task 0132). |
| `api.ts:6` | unused | `LOCAL_ISOLATION_ENTITY_ID` is used only by tests. Listed in `docs/work/0132-unused.md` (task 0132). |
| `r7/liveApi.ts` (no line) | unused | No screen calls these endpoints (see `API-MAP.md`): `role-conflicts`, `grant-history`, `foundation/context`, `capacity-banner`, `GET storage-volumes/{volumeId}`, `placement-preview`, `GET ingestion-sources/{sourceId}`, `PUT ingestion-sources/{sourceId}/metadata-fields/{fieldKey}`, `.../metadata-fields/{fieldKey}/history`, `POST /api/v1/admin/entities/{slotId}/activate`. Listed in `docs/work/0132-unused.md` (task 0132). |
