# 0131 report: P2 and P3 defects, and the scripts

Branch `fix/p2-p3-defects` from `main` at 71d32b7, which is also where `staging` starts; `staging` (with 0135) merged in before the PR. The PR goes into **`staging`** (task 0135, note N-2). Run 2026-12-09, New York. The lists are in `docs/work/0130-defects.md`.

## Outcome

Each of the 47 items in the P2, P3 and Scripts lists was checked against today's code. **21 were still open and are fixed**, each with a test and its map row marked `fixed`. **21 were already fixed** by an earlier task or are gone with the v2 screens. **#16 is kept on purpose** (it is now on the backlog), and **four old scripts are listed for the owner**, not deleted. One item not on the design chat's list, **#38**, was still open and is fixed too.

### Fixed in this task

| # | Confirmed in today's code? | Fixed in commit | Test |
|---|---|---|---|
| #2 sending-system lengths reach the database | Yes | `520a1b0` | `SourceChecksTest` |
| #3 activity summary without the active-entity check | Yes | `520a1b0` | `SourceChecksTest` |
| #4 "Last problem" shows the arrival date | Yes (Integrations) | `520a1b0` | `itStatusRules.test.ts` |
| #6 first-batch failure not logged | Yes | `0bac533` | `QuarantineServiceTest.aFailedFirstPreparationBatchIsLoggedAndTheIncidentStillStands` |
| #8 quarantine panel re-sorts one page | Yes | `0bac533` (the panel keeps the server's order) | `quarantinePieces.test.tsx` |
| #62 no foreign key on `quarantined_documents.release_request_id` | Yes | `0bac533`, **changeset 059** | `QuarantinePostgresTest.aQuarantinedDocumentNamesARealReleaseRequest`; schema upgrade check |
| #10 PDF working space ignores its settings | Yes (page count after intake) | `765aa7a` (`DocumentFinalizationService` uses `PdfWork`) | `FinalizationPageCountTest` |
| #12 new comment shown in the wrong place | Yes | `765aa7a` (`viewerRules.withNewComment`) | `viewerRules` tests |
| #13 / #61 refusals without an `SDV-…` code | Yes (storage volumes, case fields) | `765aa7a` (new **SDV-STO-006**; STO-005, FLD-001) | `StorageFolderCheckTest.storageRefusalsCarryTheirCodes`, `problemWords` test, `ErrorCodesDocumentedTest` |
| #21 duplicate `giveUp` call | Yes | `dfe13cb` | `HeldRedactionGiveUpTest` |
| #22 Restrictions dated by the first level | Yes | `dfe13cb` (`set_at = greatest(…)` on raise and set) | `RestrictionsPostgresTest` |
| #33 refused download reads "do something" | Yes (key `DOWNLOAD_PDF` is not a capability) | `6c4a5f1` | `CapabilityWordsTest`, `AuditExportTest` |
| #34 the stamp shows level codes | Yes | `6c4a5f1` | `SealedAuditStampWordsTest` |
| #35 Audit reports tab sends a refused, audited request | Yes | `6c4a5f1` (`loadIfAllowed`) | `auditReportsLoad.test.ts` |
| #36 Activity access table doesn't add up | Yes | `6c4a5f1` ("Level not recorded" column) | `activityAccessTable.test.tsx` |
| #32 form allows longer user ID and e-mail | Yes | `d5d2853` (128 and 254) | `notificationWords.test.ts` |
| #41 usage file named after the wrong month | Yes | `d5d2853` (server's file name) | `apiFilename.test.ts` |
| #40 licence view refusal under the wrong capability | Yes | `f61902f` (`AuthorizationService.requireAny`; one refusal naming both rules) | `RequireAnyCapabilityTest`, `CapabilityWordsTest`, `auditWords.test.ts` |
| #38 (not on the list) login-connection test reads the mode exactly | Yes | `f2ad457` (`SecurityConfiguration.authMode`) | `TestSignInTokenNotKeptTest.theModeIsReadAsTheSignInFiltersReadIt` |
| #44 key-service checksum replace can fail silently | Yes | `e182dca` (the bundle is refused) | `KeyServiceSettingsFilterTest` |
| #48 `Start-SDV-OIDC.ps1` Windows-only | Yes | `840ab95` (stops at once outside Windows and names `Start-SDV-OwnerTest.ps1`) | run once on macOS: stops with that message |

### Already fixed, or gone with v2

| # | Where it was fixed |
|---|---|
| #5 in-memory quarantine defaults fail open | The default methods are gone. |
| #9 dialog offers incidents already being released | 0117 (`takesDocuments`). |
| #17 exact identifier match is case-sensitive | It compares in lower case now. |
| #18 Filters drops "Missing documents" | `RecordsFilters.tsx:190`. |
| #19 "SDV" instead of Vero | The Workspace screen is gone; About's `SDV` fallback is the product code, not the name. |
| #23 expired lowering requests counted; #25 refusal without a code | 0107. |
| #27 / #55 "Contract number" on every install | `holdLabel`. |
| #28 hold count capped at 200; #31 first watch window fixed | 0108. |
| #47 `Stop-SDV-OwnerTest.ps1` old jar name | 0107 (matches by pattern). |
| #51 home page loads forever | Home is gone; Records shows a card on a schema error. |
| #52 "The 's level" | 0113. |
| #53 a failed record load hides the results | A per-row error. |
| #54 three request kinds read "Lower the level" | `ApprovalLink` is gone; `forYouRules` words. |
| #56 "Next 50" | "Next page". |
| #57 to #60 empty-list text under an error card | v2 screens. |

### Kept, and listed

- **#16 download reads the file twice:** a deliberate integrity read (nothing unchecked is sent). Map row set to `later`; added to `~/dev/sdv/queue/BACKLOG.md` as item 8.
- **#45, #46, #49, #50, old scripts that can't run: not deleted.** The design chat's numbering isn't in the repository. These are the four scripts the maps mark as unable to run, and I take them to be those four: `Validate-SDV-UI-R1D.ps1` (a stray `\` before `param()`), `Test-SDV-UI-ADMIN-R2.ps1` (reads files that no longer exist), `New-SDV-V1-ReleasePackage.ps1` and `New-SDV-V1-GAPackage.ps1` (each requires a baseline file that doesn't exist; `New-SDV-Package.ps1` replaced them). 0132 collects them, with the other unused scripts, for the owner's approval.

## Test data changed (said so here)

`AuditExportTest` (line 65) used the capability `DOWNLOAD_PDF` in its data. That capability never existed; the real one is `DOWNLOAD_CURRENT_PDF`. The test data now uses the real name. The expected sentence stays the same.

## Also changed, beyond the item

- `filenameFrom` in `api.ts` (shared with `contentExport`) now matches the whole file name and refuses one that starts with a dot. Before, `filename="../x/y.json"` gave `..`.
- The Audit screen now has words for `GENERATE_AUDIT_REPORT`, `VIEW_RESTRICTIONS` and `CONFIGURE_TENANT_AUTH`, which it lacked; the export has `CONFIGURE_TENANT_AUTH`.
- #40: who may open the licence view is unchanged (neither capability can be overridden per entity); what changes is the audit event, which now names both rules, and the refusal's words.

## No other product's name or behaviour in code: yes

## Commands run and results

- `pwsh ./Build-SDV-All.ps1` (full build with all tests): BUILD SUCCESS, 2 min 15 s.
- `pwsh ./Test-SDV-SchemaUpgrade.ps1`: **PASS in 453 s** (third run; 59 changesets, step 4zk for 059, and the PostgreSQL tests of step 4f in 431 s). The first two runs failed, both from this task's own changes:
  1. `RestrictionsPostgresTest` saw 19,999 of 20,000 records: my #22 check raised a record while the test's page walk was going from an overview read before it. The check now runs after the walk (commit `342877d`); the check itself is unchanged.
  2. The script expected three `QuarantinePostgresTest` tests; #62 added a fourth. The script now expects four and runs its PostgreSQL step for 059 too (`Test-SDV-SchemaUpgrade.ps1`, commit after `342877d`).
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 489 files, 489 mapped, 0 left out.
- `npm test` (frontend): 47 files, 429 tests passed. `npm run typecheck`: clean.
- Module test runs while fixing (each passed at the end): `RequireAnyCapabilityTest` 3/3, `SupportSessionCapabilityTest` 6/6, `CapabilityWordsTest` 3/3, `AuditExportTest` 8/8, `TestSignInTokenNotKeptTest` 3/3, the sign-in suites (`SignInChainTest` 13/13 and the others), `KeyServiceSettingsFilterTest` 4/4, `VeroMonitoringTest` 8/8.
- `pwsh ./Start-SDV-OIDC.ps1` on macOS: stops at once with the Windows-only message.

## Decisions taken
- #48 is not ported to macOS. `Start-SDV-OwnerTest.ps1` already starts Vero with OIDC sign-in there (task 0104), so the old script stops at once outside Windows and names it.
- #44: a bundle whose checksum can't be rewritten is refused, the same way as an unreadable bundle (fail closed), rather than sent with a wrong checksum.
- #38: a blank sign-in mode is still refused at start, as before; only case and spaces are evened out.

## Not done, and why
Nothing.

0131 done
