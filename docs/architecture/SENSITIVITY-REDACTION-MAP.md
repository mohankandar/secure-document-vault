# Sensitivity, redaction and restrictions map

Checked against `c9ce280`; roles updated for task 0110a (`release/vero-v2`).

Read this map before changing this area; update it in the same change.

## What it is for

Every document has a sensitivity level (Standard, Confidential, Highly Confidential), and a whole record (a contract, a
patient file) can have one too; the higher of the two counts. Vero checks that level against the person's role every time
a document is opened, printed, downloaded, changed or described, and refuses (and audits) when the role may not see it.
Stewards can raise a level at once; lowering is a request a Business Admin approves (see `APPROVALS-MAP.md`). Stewards can
also permanently black out parts of a document ("corrective redaction"); on a document under legal hold this needs a
Business Admin's approval and the original is kept sealed until no hold keeps it. Business Admins see everything
restricted on one read-only page, **Restrictions**.

## Who uses it

| Role | What they do here |
|---|---|
| Document Steward | Opens Standard and Confidential documents; raises levels; asks to lower from Confidential only; redacts (`PERMANENT_REDACTION`, `CHANGE_SENSITIVITY_LEVEL`). |
| Restricted Steward | Everything a Document Steward does, plus Highly Confidential documents; asks to lower from any level; the only role that reads a sealed original. |
| Business User | Opens Standard and Confidential documents (task 0110: `VIEW_CONFIDENTIAL` built in, no request); never Highly Confidential; redacts only when a Business Admin switches `PERMANENT_REDACTION` on for the role (Roles & permissions). |
| Business Admin | Task 0110: opens Standard and Confidential documents read-only (`SEARCH_RECORDS`, `VIEW_PDF`, `VIEW_CONFIDENTIAL`, tags and notes); never Highly Confidential; never prints, downloads, redacts, changes a level or quarantines (forbidden grants). Reads the level history and the **Restrictions** page (`VIEW_RESTRICTIONS`); approves lowerings and held redactions (`APPROVALS-MAP.md`). |
| IT Admin, Platform Operations Admin | Never open sensitive documents (separation rules); see only refusal events in the audit. |
| Vero (background) | Applies approved held redactions, destroys sealed originals, finishes interrupted redactions (`RedactionRecoveryScheduler`). |

Screens (frontend `frontend/sdv-ui/src/r7`):

- `Sensitivity.tsx`: shared pieces: `LevelBadge`, the **Change sensitivity level** dialog (`LevelDialog`), the
  **Request a print / download** popover (`RequestPopover`), the record's level box (`RecordLevelBox`), and the
  requester's request list items (`RequestItem`, `requestState`, `validGrant`). Used by `RecordPanel.tsx` (record panel)
  and `Viewer.tsx` (document viewer).
- `Restrictions.tsx` with `restrictionWords.ts`: the Business Admin's **Governance › Restrictions** tab (`Governance.tsx`).
- Redaction is drawn and sent from `Viewer.tsx` (`permanentRedaction` in `liveApi.ts`); sealed originals are shown by
  `SealedOriginal.tsx`. Those two screens belong to the documents map and the screens map.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| Work out a document's effective level (the higher of its own and its record's); unknown record or level counts as Highly Confidential | `APP/access/DocumentAccessGuard.java` › `effectiveLevel`, `effectiveLevels` | (used by every document path) | `documents`, `record_sensitivity_levels` (through `BusinessRecordRepository`) | none |
| Refuse to open/print/download/change a document the role can't open, or a quarantined document for anyone but its reviewers | `DocumentAccessGuard` › `requireOpenable` | (every document path) | as above, `quarantined_documents` (through `QuarantineLookup`) | `DOCUMENT_ACCESS_REFUSED` (DENIED, with level, attempt, code, roles) |
| Allow print or download of a Highly Confidential document only with a one-use grant; give the grant back if nothing left Vero | `DocumentAccessGuard` › `requirePrintOrDownload`, `giveBack`; `APP/access/SensitiveAccessGrants.java` | (print and download paths) | `access_requests` | `DOCUMENT_ACCESS_REFUSED`; grant use and return in `APPROVALS-MAP.md` |
| Which levels a person may open, from `VIEW_CONFIDENTIAL` / `VIEW_HIGHLY_CONFIDENTIAL` | `APP/access/Clearance.java` | none | none | none |
| Role names written in access events | `APP/access/AuditRoles.java` › `of`, `field` | none | none | none |
| Refuse requests from a missing or suspended tenant (cached up to 60 s) | `APP/access/ActiveTenant.java`, `ActiveTenantCache.java` › `requireActive` | (every signed-in request; security map) | `tenants` | none |
| Steward raises a document's level (applies at once; must be higher than the effective level now) | `APP/sensitivity/SensitivityLevelService.java` › `raiseDocument`; `UI/Sensitivity.tsx` › `LevelDialog` | `POST /api/v1/business/documents/{documentId}/sensitivity/raise` (`SensitivityLevelController`) | `documents.sensitivity_level`, `sensitivity_level_changes` | `DOCUMENT_SENSITIVITY_RAISED` |
| Steward raises a whole record's level (first level or higher) | `SensitivityLevelService` › `raiseRecord`; `JdbcRecordSensitivityRepository` › `insertIfAbsent`, `lockByKey`, `setLevel` | `POST /api/v1/business/records/{recordRef}/sensitivity/raise` | `record_sensitivity_levels`, `sensitivity_level_changes` | `RECORD_SENSITIVITY_RAISED` |
| Steward asks to lower a document's own level or a record's level (becomes an access request) | `SensitivityLevelService` › `requestLowerDocument`, `requestLowerRecord` → `AccessRequestService` | `POST /api/v1/business/documents/{documentId}/sensitivity/lower-request`, `POST /api/v1/business/records/{recordRef}/sensitivity/lower-request` (201) | `access_requests` | `ACCESS_REQUEST_CREATED` |
| Level-change history with reasons, newest first, at most 100 | `SensitivityLevelService` › `documentHistory`, `recordHistory` | `GET /api/v1/business/documents/{documentId}/sensitivity/history`, `GET /api/v1/business/records/{recordRef}/sensitivity/history` | `sensitivity_level_changes` | `DOCUMENT_ACCESS_REFUSED` when a Steward can't open the document |
| Sending system sets or raises a record level on intake | `JdbcRecordSensitivityRepository` › `insertIfAbsent`, `raise` (called by `SubmissionService`, ingestion map) | intake endpoints | `record_sensitivity_levels` | (ingestion map) |
| Permanently redact a document: draw every page again as an image with black boxes, encrypt, swap in, erase the old version | `APP/redaction/CorrectiveRedactionService.java` › `redact`, `replace`, `stage`, `completeStaged`, `finalizeTransaction`; `PdfSanitizingRedactor` › `sanitize`; `UI/Viewer.tsx` | `POST /api/v1/business/documents/{documentId}/redactions` (`CorrectiveRedactionController`, 200) | `document_redaction_operations`, `documents`, `document_storage_refs`, `document_crypto_metadata`; erase log (legal holds map) | `DOCUMENT_PERMANENTLY_REDACTED`; `DOCUMENT_REDACTION_FAILED` (FAILED) |
| Redaction of a document on legal hold: nothing changes, a request goes to a Business Admin | `CorrectiveRedactionService` › `redact` → `AccessRequestService.requestHeldRedaction` | same endpoint, answers 202 with status `APPROVAL_REQUESTED` | `access_requests`, `held_redactions` (state `WAITING`) | `ACCESS_REQUEST_CREATED` |
| Apply approved held redactions; the original is sealed, not erased (tried up to 5 times) | `CorrectiveRedactionService` › `applyApproved`, `sealCopy`; `JdbcHeldRedactionRepository` › `claimApproved`, `markApplied`, `giveUp`, `insertSealed`; `WEB/redaction/RedactionRecoveryScheduler.java` › `heldDocuments` | none (background, every 10 s) | `held_redactions`, `sealed_originals`, plus the redaction tables | `DOCUMENT_PERMANENTLY_REDACTED` (with `accessRequestId`, `sealedOriginalId`) |
| List and read a sealed original (Restricted Steward only, viewer only, no print/download) | `APP/redaction/SealedOriginalService.java` › `list`, `open`, `page`; `DocumentAccessGuard` › `requireSealedOpenable` | `GET /api/v1/business/documents/{documentId}/sealed-originals`, `GET .../sealed-originals/{sealedId}/viewer`, `GET .../sealed-originals/{sealedId}/viewer/pages/{pageNumber}` (`SealedOriginalController`, `VIEW_PDF`) | `sealed_originals` | viewer events (documents map); `DOCUMENT_ACCESS_REFUSED` with `SDV-HLD-011` |
| Destroy sealed originals once no hold (and no quarantine) keeps the document | `SealedOriginalService` › `destroyDue`; `JdbcHeldRedactionRepository` › `findToDestroy`, `startDestroying`, `markDestroyed`; scheduler `heldDocuments` | none (background) | `sealed_originals` (state `SEALED` → `DESTROYING` → `DESTROYED`, key reference cleared) | `SEALED_ORIGINAL_DESTROYED` (written by the erase log handler, `EraseHandlersConfiguration`) |
| Finish redactions that stopped half way (older than 10 minutes), 20 at a time | `CorrectiveRedactionService` › `recoverStale`; `JdbcDocumentRedactionRepository` › `claimStaleForRecovery`; scheduler `recoverStale` | none (background, every 60 s) | `document_redaction_operations`, `documents` | `DOCUMENT_PERMANENTLY_REDACTED` or `DOCUMENT_REDACTION_FAILED` |
| Restrictions overview: documents above Standard by sending system, restricted records, last 30 days' level changes, waiting lowerings, legal holds, open quarantine incidents | `APP/restrictions/RestrictionsService.java` › `overview`; `JdbcRestrictionsRepository`; `UI/Restrictions.tsx` | `GET /api/v1/admin/restrictions` (`RestrictionsController`) | `record_sensitivity_levels`, `sensitivity_level_changes`, `documents`, `submissions` (primary identifier), `access_requests`, `legal_holds`, `quarantine_incidents`; document counts from the Storage and retention report (`StorageReportService`) | `AUTHORIZATION_DENIED` on refusal only |
| Next page (50) of restricted records / level changes | `RestrictionsService` › `records`, `changes`, `cursor` | `GET /api/v1/admin/restrictions/records?after=`, `GET /api/v1/admin/restrictions/level-changes?after=` | as above | none |
| Separation of duties: roles that may never be held together, and capabilities an override may never give | `SEC/separation/RoleSeparationRule.java`, `RoleSeparationPolicy.java` › `resolve`, `ForbiddenGrant.java` › `find`; data in `SEC/SdvAccessRules.java` (security map) | (sign-in and Roles & permissions) | none | recorded by the callers (`RoleSeparationGuard`, `CapabilityPolicyService`) |

## Rules and limits

| Rule | Code | Enforced in |
|---|---|---|
| Level names are exactly `STANDARD`, `CONFIDENTIAL`, `HIGHLY_CONFIDENTIAL` | `SDV-SEN-011` (400) | `SensitivityLevelService.level` |
| Raising or asking to lower needs `CHANGE_SENSITIVITY_LEVEL` | `SDV-SEN-010` (403) | `SensitivityLevelController.requireSteward` |
| Level history: Steward or Business Admin only; a Steward must be able to open the document | `SDV-SEN-018` (403), `SDV-SEN-008` | `SensitivityLevelController.requireHistoryReader`, `SensitivityLevelService.documentHistory` |
| Reason 3 to 500 characters (trimmed) | `SDV-SEN-012` (400) | `AccessRequestService.reasonOf` |
| Task 0110b: "Let IT look" is never given for a Highly Confidential document, checked at the grant and again at every opening (a raised level closes an open look); the IT Admin reads with the clearance of exactly the document's level | `SDV-ITL-002` (403, audited `IT_LOOK_REFUSED`) | `ItLookService.grant`, `ItLookService.open` (SECURITY-MAP) |
| Task 0110b: IT's technical view shows a document of any level but never its content (no file name, title, identifiers, fields, tags, comments or pages) | – | `TechnicalDocumentService`, `JdbcTechnicalDocumentRepository` (OPERATIONS-MAP) |
| A raise must go above the level now (document: effective level; record: stored level, or above Standard when none) | `SDV-SEN-013` (409) | `SensitivityLevelService.raiseDocument`, `requireRaise` |
| A lowering must go below the document's own level / the record's level; a record without a level can't be lowered | `SDV-SEN-014` (409) | `requestLowerDocument`, `requestLowerRecord` |
| A Steward without Highly Confidential clearance may ask to lower only from Confidential | `SDV-SEN-015` (403) | `SensitivityLevelService.requireStewardFromConfidential` |
| Unknown or malformed document / record reference (only the canonical UUID form is a reference) | `SDV-SEN-016` (404) | `AccessRequestService.referenceOf`, `SensitivityLevelService.record` |
| Only an `AVAILABLE` document's level changes; deleted or being deleted is refused | `SDV-SEN-017` (409) | `SensitivityLevelService.openableDocument`, `raiseDocument` |
| The person must be able to open the document at its effective level | `SDV-SEN-008` (403, "This document is restricted.") | `DocumentAccessGuard.requireOpenable` |
| Highly Confidential print/download needs a valid grant | `SDV-SEN-009` (403) | `DocumentAccessGuard.requirePrintOrDownload` |
| Quarantined document: only its reviewers, and only `OPEN`, `PAGE`, `PREVIEWS`, `TEXT_SEARCH`, `TAGS`, `COMMENTS`, `ACTIVITY`, `REDACT`, `LEVEL_HISTORY` | `SDV-QUA-001` (403) | `DocumentAccessGuard.REVIEW_ATTEMPTS`, `requireOpenable` |
| A missing level, missing record or unknown sending system counts as Highly Confidential (fail closed) | none | `DocumentAccessGuard.effectiveLevel`, `effectiveLevels`; `Clearance.canOpen(null)` is false |
| Sealed original: Restricted Steward only | `SDV-HLD-011` (403); unknown sealed ID `SDV-HLD-010` (404) | `DocumentAccessGuard.requireSealedOpenable`, `SealedOriginalService.require` |
| Redaction needs `PERMANENT_REDACTION` | `AUTHORIZATION_DENIED` / `SDV-ROL-006` (403) | `CorrectiveRedactionController` |
| Redaction must be confirmed; reason 3 to 1000 characters; 1 to 100 regions | generic `BAD_REQUEST` (400) | `CorrectiveRedactionService.redact`, `normalizeReason`, `normalizeRegions` |
| A region: page ≥ 1, finite, inside the page (0 to 1, normalised), at least 0.001 wide and high | generic `BAD_REQUEST` (400) | `RedactionRegion` |
| Region page must exist in the PDF | generic `BAD_REQUEST` (400) | `PdfSanitizingRedactor.sanitize` |
| Only `AVAILABLE` documents are redacted; another redaction in progress is refused; same person + same request may resume | generic `CONFLICT` (409) | `CorrectiveRedactionService.redact` |
| A page larger than 24,000,000 pixels at 144 dpi is refused; the result must fit the tenant's / sending system's PDF size limit | `REDACTION_FAILED` (422) | `PdfSanitizingRedactor` (`MAX_RENDER_PIXELS`, `SANITIZE_DPI`), `CorrectiveRedactionService.effectiveMaxPdfBytes` |
| Redaction work has its own 10-minute limit per tenant and person | (busy answer of `PdfWork`) | `CorrectiveRedactionService.REDACTION_LIMIT` |
| Old content is checked (size, SHA-256, `%PDF-` header, ciphertext hash) before it is used; the new ciphertext is decrypted and checked before the switch | `REDACTION_FAILED` (422) | `CorrectiveRedactionService.verifiedPlaintext`, `verifyReplacementObject`, `FixedPlaintextBuffer` |
| A hold placed while a redaction runs stops it before staging | `SDV-HLD-009` (409) | `CorrectiveRedactionService.stage` |
| On hold at finalising time, the original is sealed instead of erased | none | `CorrectiveRedactionService.finalizeTransaction` |
| Approved held redaction is given up when the document changed (content SHA-256), is no longer available, or after 5 attempts | none (`held_redactions.state='FAILED'`) | `CorrectiveRedactionService.applyApproved`, `MAX_ATTEMPTS` |
| Metadata of the redacted PDF is cleared (title, author, subject, keywords) | none | `PdfSanitizingRedactor` |
| Restrictions page needs `VIEW_RESTRICTIONS` | `SDV-RST-001` (403) | `RestrictionsController.admin` |
| A page position Vero did not hand out | `SDV-RST-002` (400) | `RestrictionsService.cursor` |
| Restrictions never shows a document ID, title, file name, content or reason; records only by primary identifier | none | `JdbcRestrictionsRepository`, `RestrictionsService` |
| Separation: Restricted Steward never with Business Admin, IT Admin or Platform Operations Admin; Business Admin never with Document Steward or (task 0110) Business User; IT Admin never with Business User / Document Steward / Restricted Steward. A broken rule withholds every role it names | none (audited by caller) | `RoleSeparationPolicy.resolve` with `SdvAccessRules.SEPARATION` |
| Overrides may never give (task 0110): Business User, Business Admin, IT Admin, Platform Ops `VIEW_HIGHLY_CONFIDENTIAL` or `REQUEST_SENSITIVE_ACCESS`; IT Admin and Platform Ops `VIEW_CONFIDENTIAL`, download, print or redaction; Business Admin download, print, redaction, level change or quarantine; Stewards `APPROVE_SENSITIVE_ACCESS` | `SDV-ROL-001` (security map) | `ForbiddenGrant.find` with `SdvAccessRules.FORBIDDEN_GRANTS` |
| A rule needs an ID and roles on both sides that don't overlap; rule IDs are unique | `InternalCheckFailed` | `RoleSeparationRule`, `RoleSeparationPolicy` |
| Tenant must exist and be active | `SDV-AUT-009` (403) | `ActiveTenant.require`, `ActiveTenantCache.requireActive` |
| UI: reason 3 to 500 characters before the button works; levels the person can't lower are shown blocked; "Now" unknown blocks every choice | none | `Sensitivity.tsx` › `LevelDialog` |

## Settings

| Setting | Default | Effect | Where |
|---|---|---|---|
| `sdv.redaction.held-initial-delay-ms` | `20000` | First run of the held-redaction and sealed-original sweep | `RedactionRecoveryScheduler.heldDocuments` |
| `sdv.redaction.held-sweep-delay-ms` | `10000` | Pause between those sweeps | same |
| `sdv.redaction.recovery-initial-delay-ms` | `30000` | First run of the stale-redaction recovery | `RedactionRecoveryScheduler.recoverStale` |
| `sdv.redaction.recovery-sweep-delay-ms` | `60000` | Pause between recovery runs | same |
| `sdv.tenant-status-cache-seconds` (`SDV_TENANT_STATUS_CACHE_SECONDS`) | `30` (0 to 60; else start refused `SDV-SYS-005`) | How long a tenant's active status is kept | `ActiveTenantCache` |
| Tenant guardrail `maxPdfBytes` and sending system `maxPdfBytes` | per tenant / source | Largest redacted PDF | `CorrectiveRedactionService.effectiveMaxPdfBytes` |
| Fixed in code | — | 20 per sweep (`SWEEP_LIMIT`), 10-minute stale lease, 100 regions, 1000-character reason, 144 dpi, 5 attempts, 50 rows a Restrictions page, 30-day change window, 100 history rows | the classes above |

The `sdv.redaction.*` keys are not in `application.yml`; only the code defaults apply unless set in the environment.

## Tests

Backend: `SensitivityLevelChangeTest`, `DocumentSensitivityReadTest`, `RecordSensitivityReadTest`,
`DocumentLevelEnforcementTest`, `RestrictedAttemptRolesTest`, `RestrictedNamesInAdminViewsTest`, `QuarantineAccessTest`,
`DownloadGrantFirstByteTest`, `PdfSanitizingRedactorTest`, `HeldRedactionApprovalTest`, `HeldRedactionPostgresTest`,
`RestrictionsServiceTest`, `RestrictionsControllerTest`, `RestrictionsPostgresTest`, `RoleSeparationPolicyTest`,
`SdvAccessRulesTest`, `CapabilityPolicyServiceTest`, `FinalRoleMatrixTest`, `ActiveTenantCacheTest`, `AuditRolesTest`,
`InternalChecksTest`, `StoredJsonBaselineTest`.

Frontend: `restrictionWords.test.ts`.

No test was found for a redaction of a document that is not on hold from start to finish, for `recoverStale`, or for
`RedactionRecoveryScheduler` (see open points).

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/sensitivity/SensitivityLevelService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/CorrectiveRedactionService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/PdfSanitizingRedactor.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/SealedOriginalService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/RedactionRegion.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/RedactionResult.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/RedactionOperation.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/RedactionFailedException.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/restrictions/RestrictionsService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/DocumentAccessGuard.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/Clearance.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/SensitiveAccessGrants.java` (also approvals)
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/AuditRoles.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/QuarantineLookup.java` (also quarantine)
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/ActiveTenant.java` (also security)
`backend/sdv-application/src/main/java/com/sdv/platform/application/access/ActiveTenantCache.java` (also security)
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/DocumentRedactionRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/HeldRedactionRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RecordSensitivityRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RestrictionsRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/redaction/JdbcDocumentRedactionRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/redaction/JdbcHeldRedactionRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/restrictions/JdbcRestrictionsRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcRecordSensitivityRepository.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/redaction/RedactionRecoveryScheduler.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/admin/RestrictionsController.java`
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/RoleSeparationRule.java` (also security)
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/RoleSeparationPolicy.java` (also security)
`backend/sdv-security/src/main/java/com/sdv/platform/security/separation/ForbiddenGrant.java` (also security)
`frontend/sdv-ui/src/r7/Sensitivity.tsx`
`frontend/sdv-ui/src/r7/Restrictions.tsx`
`frontend/sdv-ui/src/r7/restrictionWords.ts`

Read for endpoints only (owned by the documents and API maps): `SensitivityLevelController.java`,
`CorrectiveRedactionController.java`, `SealedOriginalController.java` in `backend/sdv-web/src/main/java/com/sdv/platform/web/business/`.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/CorrectiveRedactionService.java:577` | fixed | **Fixed in task 0107 item 1:** the finish writes `document_redaction_history` (changeset 053) in the same transaction, before the pending row is deleted. Was: The comment says the reason and regions "stay in `document_redaction_operations`", but line 464 (`deletePending`) deletes that row on success, so a redaction's reason is kept nowhere unless it came from a held-redaction request. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/CorrectiveRedactionService.java:102` | later | Redaction refusals use plain `IllegalArgumentException` / `IllegalStateException` / `NoSuchElementException` (lines 102, 109, 118, 133), so callers get generic `BAD_REQUEST`, `CONFLICT`, `NOT_FOUND`, `REDACTION_FAILED` instead of `SDV-…` codes like the rest of this area. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/CorrectiveRedactionService.java:142` | later | No test was found for a redaction of a document not on hold (erase of the old version), for `recoverStale` (line 274), or for `RedactionRecoveryScheduler`. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/redaction/CorrectiveRedactionService.java:166` | fixed | `giveUp` is called before the throw and again at line 179 when attempts reach 5; harmless (the second update matches nothing) but duplicated. **Fixed in task 0131:** given up once (`HeldRedactionGiveUpTest`). |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcRecordSensitivityRepository.java:16` | fixed | The class comment says rows are found "by the record key's SHA-256", but changeset 048 replaced that column with `record_id` and the code uses `(tenant_id, source_id, record_id)`. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcRecordSensitivityRepository.java:83` | fixed | A later raise or approved lowering updates `updated_at`, not `set_at`, so the Restrictions list ("newest set first", column "Set") orders and dates a record by its first level, not its latest change. **Fixed in task 0131:** a raise or an approved lowering moves `set_at` too (never back in time), so the list orders and dates by the latest change (`RestrictionsPostgresTest`). |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/restrictions/JdbcRestrictionsRepository.java:114` | fixed | **Fixed in task 0107 item 5:** the count adds `expires_at > current_timestamp`. Was: "Lowering requests waiting" counts `status='PENDING'` without checking `expires_at`, and nothing expires requests on this page, so expired requests still count until someone opens Approvals. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/redaction/JdbcHeldRedactionRepository.java:136` | fixed | Sealed originals are kept while the document is quarantined too (`ACTIVE_HOLD` includes quarantine), while `docs/guides/business-admin-guide.md:151` says the original is destroyed when the hold is released. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/access/DocumentAccessGuard.java:245` | fixed | The roles JSON fragment is built by hand here, the same as `AuditRoles.field`. **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/Restrictions.tsx:93` | fixed | The page says "the reasons stay in the audit", but level-change reasons are kept out of the audit on purpose and live in `sensitivity_level_changes` (`SensitivityLevelService.java:50`). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/Sensitivity.tsx:239` | fixed | The request popover always says "within 24 hours", but the grant window is a per-tenant setting (`sdv.approvals.grant-hours`, `tenant-grant-hours`). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/liveApi.ts:253` | unused | `documentLevelHistory` has no caller, so the two level-history endpoints (`SensitivityLevelController.java:92`, `:101`) have no screen. `recordLevelHistory` was deleted in task 0136; the endpoints were not on that list. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/redaction/RedactionRecoveryScheduler.java:27` | fixed | The four `sdv.redaction.*` timing settings are not in `application.yml` or the IT guide. **Fixed in task 0132.** |
