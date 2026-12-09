# Vero v2 screens: the approved design (owner, 2026-12-07 22:12)

Written by the SDV design chat. The owner approved every board in `boards/` and the review comments below. This file and the boards are the source for UI tasks 0111–0117. Where a board and this file differ, this file wins; where either is silent, keep today's behaviour and wording from the r7 code.

**How to read a board.** Each `boards/*.dc.html` is a static mock-up from the design canvas (it needs the canvas runtime to render, so read it as HTML). Its last paragraph "Covers: …" lists every function it holds. A `data-props` tweak (`state`, `view`, `page`, `panels`) at the bottom switches between states; `renderVals()` shows which parts each state turns on. Copy wording exactly; colours and sizes are the tokens in §2, not the hex values in the board.

**Rule that wins over any board: nothing is lost.** Every function, rule, limit, message and error code of today's r7 screens stays. If you find something in the code that no board shows, keep it in the nearest matching place and say so in your report.

## 1. Owner standards
- Hero screens: professional, calm, powerful; never amateur, never "dumb".
- Tabs only, never left menus. Every page also works on iPad (portrait 820×1180, touch targets ≥ 44 px).
- Family look: IBM Plex Sans / Mono, ink + white, yellow only for "needs you", 6 px corners, one filled (primary) button per screen area.
- Full-width frame: every page starts at the same left edge (24 px gutter), nothing centred. Tables use the full width; forms and long text keep a reading width, left-aligned.
- Panels open **on top of the list from the right** (case panel pattern), never as a column that squeezes the list. × closes; Esc closes.
- Light and dark themes (account menu: Light / Dark / System), every colour from tokens.
- Name "Vero" comes from `brand.ts` (`PRODUCT_NAME`); never hard-code it.

## 2. Tokens (light / dark)
| Token | Light | Dark |
|---|---|---|
| page | #f2f3f4 | #0f1113 |
| surface | #ffffff | #17191c |
| surface-2 (selected row, panel tint) | #f7f8f9 | #1c1f23 |
| ink (text, primary button) | #15171a | #e8e9eb |
| on-ink (text on primary) | #ffffff | #17191c |
| muted text | #626872 | #9aa0a8 |
| line | #e1e3e6 | #2a2e33 |
| control border | #c9cdd2 | #3a3f45 |
| field border | #828993 | #6b7280 |
| needs-you (yellow) | #f4d03f on #2a2200 | same |
| warn bg / text | #fbf3cc / #5a4700 | #3a3210 / #f4d03f |
| ok bg / text | #e3f1ea / #155c3a | #12352a / #7fd1a8 |
| bad bg / text | #f8e5e3 / #8f2a20 | #3d1714 / #f19a8f |
| document page | #fdfdfc, text #1b1d20 (stays light in dark theme) | same |
Kind colours (dots and small marks only, never tile edges): blue #3d63c7, green #1f8a70, grey #626872, red #c43d30, orange #c76a1f. Tiles are neutral; only a tile with something waiting for this person gets the yellow needs-you mark (owner-approved polish, 0120).
Motion: buttons press `scale(.97)` 160 ms `cubic-bezier(.23,1,.32,1)`; panels slide in 200–250 ms ease-out, out faster; hover effects only under `(hover:hover) and (pointer:fine)`; under reduced motion nothing moves, opacity only. No animation on keyboard-triggered actions.

## 3. App frame (every page) — boards: all; SharedScreens
- Top bar: mark + name · area tabs for the role (Records, For you with a yellow count, Quarantine for stewards, Admin, IT, Operations) · **"Go to a record or page ⌘K"** (today's box) · account button (avatar, name, role · organization).
- Account menu: name and role · entity switch (radio list when 2+, plain text when 1, hidden when none; "Switching shows only that entity's records.") · Theme Light / Dark / System · Sign out.
- Page title + one-line description under the top bar; page tabs below when the area has pages; admin areas group their pages (see §9).
- Loading: quiet grey skeleton rows; for waits over 0.3 s the mark draws in. No bare "Loading…" text on a blank page.
- Error card: title, one plain sentence, **Try again** (primary) and **Details for support** (reference, copy).
- Messages after an action (toasts): bottom-left, ink background, one at a time, 6 s, errors stay until closed.
- Signed out / sign-in ended / sign-in errors / choose an entity / activate the first entity: centred card (SharedScreens), today's exact sentences.
- Company sign-in page (the platform's own sign-in page): mark, IBM Plex, ink button, light and dark; a customer's own sign-in system's page is theirs and unchanged.

## 4. Records (search + results + documents) — boards: RecordsC (+Dark), RecordsResults (record panel), IpadV2
One page. Before a search: greeting, search box, filter row, then **Recently viewed** (each row has "Open documents →") and **Needs attention** side by side. After a search the box stays in place and the results replace those two cards.
- **Search box** placeholder from the source's fields that can be searched everywhere (e.g. "Contract number or co-borrower"). **Filters** button with a count, **Search** primary.
- **Filter row** (always visible under the box): Source first (button; list shows each source with its fields; default = today's `sourceChoice.ts` rule), the typed text chip "Anywhere: …", then **the source's own searchable fields** in search-field order, each showing how it matches (`· exact`, `· contains`, `· starts with`; a lock icon and `· whole name` for sensitive whole-value fields), the source's date fields, Received, Last updated, a Missing documents checkbox, "All filters · N", Clear. A used filter turns dark with its value and ×.
- **All filters** = panel from the right: Source; the source's fields with their placeholders and match hints (Exact · digits only / Contains · any part / Starts with · first letters / Protected · whole value only); date fields From–To; Received and Last updated with Today / Last 7 days / Last 30 days / This month / From–To; Only records with missing documents; "Up to 25 records per page. You only see records your role allows."; Clear; Show N results.
- **Typing (live matches)** — new: after 2 characters and ~250 ms pause, a list under the box: up to 5 records in the current source (contract number, name, which field matched with the typed part marked, document count, **Open documents →** straight to the viewer); then "Or only in one field" picks; then "Search everywhere for … ↵". Live matches use only fields that allow partial matching; a protected (sensitive) field is never partially matched or shown as a match: show the hint "*Borrower* is protected: it matches the whole name only. Type the full name and press Enter." Each settled lookup (not each keystroke) is audited as a search, same event as today's search.
- **Typed dates**: "closing date 11/01 to 11/30", "last 30 days", "November", "since 11/01" for the source's date fields and Received / Last updated. Show "Vero reads this as: Closing date 1 Nov 2026 – 30 Nov 2026" before Enter, in the customer's date format; otherwise search the words as typed.
- **Results**: count line ("3 records for “turner” in Loan Origination · matched in …"), Sort, **Expand all documents**, table (▸, contract number, the source's identifying fields, Matched field, Documents with "N of M received", Last updated, **Record details**), "Up to 25 records per page · you only see records your role allows", pager. ▸ opens the record's documents in place as first-page pictures (name, pages, level; "redacted"; restricted ones without a picture; "Still expected: …" dashed). One click opens that document in the viewer. One result: its documents open at once.
- **Record details** opens today's record panel from the right (identifiers, level box + Level, missing callout, documents with states, Quarantine a document, Details with match hints, **Open documents**, Recent activity with Include views).
- States: no matches (what to try, Remove filters, Open all filters), nothing to search yet (today's sentence), error card.
- iPad: same, rows instead of table; documents scroll sideways; Filters as a full-height sheet; record panel as a bottom sheet.

## 5. Viewer — boards: ViewerV2 (+Dark; tweaks `view`, `panels`), IpadV2
- App top bar stays. Document toolbar: ← Records, document switch (name · person, identifiers, "N of M documents"), level badge, then by role: Find, **Reading view (F)**, Download, Print / Request download, Request print (Highly Confidential: "Download (approved, use by …)", "Print requested"), Quarantine, Level ▾, Redact. Today's rules for who sees what.
- Three panels, **all open by default every time the viewer opens**: left rail (record N of M ‹ ›, identifiers, documents, pages), document, right side tabs (Details, Requests [stewards], Comments, Tags, Activity, Ask [later release]). Rail folds ⇤, details fold ⇥, Reading view hides both; folding lasts while moving through that record.
- Reading size: opens at Fit width of the reading area, capped at a comfortable reading width; the page grows when sides fold but never past the cap. Zoom 50–250 % in 25 % steps (today's code), Fit width, Fit page; the person's last zoom is remembered.
- **Page and zoom bar floats at the bottom of the reading area, always visible**: ‹ page n / N ›, −, zoom select, +, Fit page.
- Pages scroll continuously, one under the next.
- Left rail scrolls on its own. Long records (60+ documents): current document + "All N documents" opening a list with a filter box. Long PDFs (100+ pages): pages fill the rail's remaining height and scroll on their own; only visible thumbnails load.
- **Thumbnails are real page pictures** (rendered page images from the page-by-page service, small), with page number, current page outlined, marks: Find matches on that page (yellow count), redaction bars, comment dot.
- Keep everything today's viewer has: find bar, "Opening secure document…", "Loading page N…", sealed original bar and dialog, quarantined banner, redaction mode (banner, marks, N regions marked, Review dialog with reason and "cannot be undone"), Level dialog (this document / whole contract, needs approval), request popovers, Requests tab empty sentence, toasts.
- **Ask tab** (later release; build only the tab shell behind the existing flag, if any): "Answers only from contract … · N documents · only what you can see. Redacted text is never used."; answers cite pages, a click jumps and highlights. It never searches other records. Remove the Ask Vero card from Home/Records.
- iPad: rail and side tabs as sheets; floating page/zoom bar; swipe pages, pinch zoom.

## 6. For you — boards: ForYouV2 (+Dark; tweak `view`), IpadV2
Cases pattern of the product family.
- Neutral tiles by kind with counts (Downloads, Prints, Lower level, Legal holds, Quarantine releases); a tile filters the list.
- One yellow line: "Needs you: N" + "oldest … · N expires today · requests nobody decides expire after 7 days and the requester is told". When nothing waits: green "All clear".
- Requested by, Group by contract, Oldest/Newest first.
- Folding groups: **Needs you** (open; light contract headers), **Updates** (corrected document … Mark as read), **Decided recently** (last 30 days).
- Rows are plain sentences, no buttons: kind, "<who> wants to … · “reason”", level, age ("today" in warn colour when it expires today), ›. "From your e-mail" tag on the request the e-mail link opened.
- Click a row → decision panel from the right: kind, title, contract · person, e-mail note, Asked by / When / Reason / Level, document card with first-page picture + Open in the viewer, **If you approve: …** (what it allows and until when), this person's requests last 30 days, also waiting on this contract; footer: keys hint, **Decline…**, **Approve** (only filled button). After a decision the next request opens. Keys A / D / J / K / Esc.
- Decline asks a reason (3–500 characters, the requester is told). Quarantine release request lists the incident's documents. Whole-contract request says what changes for later documents too.
- Bulk: checkboxes appear on hover / Select; light bar at the bottom (N selected · names what is ticked · Clear · Decline N · Approve N; up to 100).
- Keep: refusals "Not approved / Not declined", "you can't decide your own request", paging, stewards' notices, "Only a Business admin decides requests".

## 7. Quarantine — board: QuarantineV2 (tweak `view`)
- Tiles: Documents held now, Open incidents, Release requested, Released (last 30 days).
- Groups: Open (plain rows: name, documents · how · who, date, status chip, ›), Released (folded, history).
- Incident opens **from the right** over the list: summary, Exposure report, Request release of whole incident, documents to review (Open, Release…; "Releases one by one today: n of 25"), request-release dialog.
- New incident by filter (Restricted steward) and Exposure report: as the board, today's text.

## 8. Business admin Records, "Let IT look" — board: RoleScreens
Built in **0110** together with the roles change: Business admin Records is read-only (Internal + Confidential, notes and tags; Download/Quarantine shown greyed with "Ask a Document steward"); "Let IT look" grant dialog in the viewer (who in IT, ticket or reason, 15/30/60 minutes, never Highly Confidential) and IT's view (dark banner with countdown and Done, pages + technical panel, no download/print/redact/level/comments).

## 9. Admin, IT, Operations — boards: AdminRules, AdminOversight, ItAdmin, PlatformOps (tweak `page`)
- Business admin: area **Admin** with group tabs **Access** (Roles and permissions [with "To give someone a role, add them to the group … in your sign-in system … Platform operations is not listed"], Notifications), **Records rules** (Search fields [with limits], Keeping documents), **Oversight** (Legal holds, Restrictions [read-only summary, each part links to where it is changed], Decisions made, Reports ["Counts only. No document contents, titles or names."; Daily intake, Sensitivity, Storage and retention, Activity; Export CSV], Audit reports [generate, list, verify], Licence [valid banner, licence facts, this entity's use this month incl. people at the same time]). Approvals live in **For you**, not in Admin.
- Business notifications: every event the server lists (today: Approval waiting; Your request was approved; … declined; Quarantine incident opened; … released; Legal hold placed; … release asked; … released; Roles withheld at sign-in) with On, How often (Immediately, Every hour, Every 4 hours, Once a day), By e-mail, Teams and Slack, the privacy sentence, entity time zone, recipients; **one Save for the list** with Discard.
- IT: area **IT**, tabs Status (plain-words tiles; Problems by kind **All · Could not store · Stuck · Missing documents** + Check again; checks; "Access granted to you and to support"), Sending systems, Storage, Sign-in, Notifications (channels, "Nothing is sent yet", app address + Connect, customer time zone, technical notifications), Audit reports, About (+ Copy details for support).
- Platform operations: same light header with area tab **Operations** (red problem count) and a quiet support-session bar under it (customer, granted by, reason, time left, End session). Tabs Overview, Problems (same kinds, codes, what happened / means / you can do), Storage (read only), Health, Checks (+ diagnostic bundle), Audit log, About.

## 10. iPad (portrait) — board: IpadV2 (tweak `page`)
Every page above has a state there: Records start/results/record sheet/filters sheet, Viewer (+ Restricted steward), For you (+ decision sheet), Quarantine, Business admin (rules, oversight, records), IT, Operations, Let IT look both sides, sign-in ended. Top tabs scroll sideways; panels become bottom sheets; tables become rows; ≥ 44 px targets.

## 11. Review comments behind this design
Owner comments 1–11 of 2026-12-07 (owner's review notes), summarised in §1–§10. Roles: `docs/product/ROLES-AND-ACCESS.md` as changed by 0110 (no Auditor role).
