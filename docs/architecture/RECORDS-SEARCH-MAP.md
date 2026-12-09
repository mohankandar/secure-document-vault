# Records, fields and search map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

## What it is for

A sending system delivers documents together with field values (a contract number, a borrower name, a loan type). Vero groups every delivery that carries the same identifier values into one **record**, so people find "contract 300000000041" once, with all its documents. People search records by one field, by several fields, by date, or by typing text into one box that is tried in every searchable field ("quick search"). A Business Admin decides which fields can be searched, how they match, in which order they appear, what a record is called, and which fields are sensitive (stored encrypted and found only by their whole value).

## Who uses it

| Role (capability) | What they do here |
|---|---|
| Business User, Document Steward, Restricted Steward (`SEARCH_RECORDS`) | Home, quick search, Filters, results, the record panel, Recently viewed. What they see of a record depends on their clearance (`Clearance`). |
| Business Admin (`CONFIGURE_METADATA_SEARCH`) | Search fields page: searchable on/off, how it matches, label, order, record title, sensitive on/off, field list export and import. |
| IT Admin (`CONFIGURE_INGESTION_SOURCES`) | Defines the fields a sending system sends (source fields); may read the entity's case field list. Screens for that are in the ingestion map. |

Screens (task 0112: one Records page replaced Home and the Records workspace; screen detail in SCREENS-MAP.md): `frontend/sdv-ui/src/r7/Records.tsx` (the page: greeting, search box, start state, results, record panel), `RecordsStart.tsx` (Recently viewed, Needs attention), `RecordsFilters.tsx` (filter row, All filters), `RecordsResults.tsx` (count line, Sort, table, documents in place), `RecordPanel.tsx` (record panel), `LiveMatches.tsx` (the list under the search box), `frontend/sdv-ui/src/r7/SearchFields.tsx` and `frontend/sdv-ui/src/r7/FieldList.tsx` (Business Admin, Governance tab `metadata`). Helpers: `quickSearchRules.ts`, `searchRouting.ts`, `recordColumns.ts`, `recordSearchRules.ts`, `liveMatchRules.ts`, `typedDates.ts`, `recordMarks.tsx`, `readOnlyActions.ts`. Shared helpers not mapped here: `sourceChoice.ts`, `liveApi.ts`, `model.ts`.

## Functions

| What it does (plain words) | Where | Endpoint | Tables | Audit event |
|---|---|---|---|---|
| List each sending system with its searchable fields, how each matches, whether it is sensitive, whether "contains" falls back to "starts with", ACTIVE/PAUSED, and when it last delivered | `BusinessExperienceService.searchSchema`; `JdbcBusinessRecordRepository.findSourceActivity`; `PlatformFieldRepository.findCurrent`/`findDisplayOrder`; `PlatformRecordValues.sensitiveKeys`/`partialSearch`; UI `liveApi.schema`, `Records.tsx` | `GET /api/v1/business/search-schema` | `ingestion_sources`, `submissions`, `fld_field_definition`, `fld_field_extension` | none |
| Search records of one sending system by fields, "anywhere" text, received range, last-updated range, "missing documents only"; page by page | `BusinessExperienceService.search` (criteria, `anywhereCriterion`, `normalizedVariants`); `JdbcBusinessRecordRepository.findMatchingSubmissions`, `findAnywhere`, `rankCondition`; UI `Records.tsx` (`runSearch`), `RecordsFilters.tsx` (`RecordsFilterRow`, `AllFilters`) | `POST /api/v1/business/search` | `submissions`, `fld_record`, `fld_value`, `record_sensitivity_levels`, `documents` | `BUSINESS_SEARCH` (target `INGESTION_SOURCE`; details `criteriaCount`, `resultCount`, `anywhere:true`; never the text) |
| Quick search: rank matches (exact identifier, exact other field, starts with, contains; then newest) and name the fields that matched | `BusinessExperienceService.matchedFields`, `matchRank`; `JdbcBusinessRecordRepository.findAnywhere` (`RANK_RECORDS_MAX` = 5 000); UI `RecordsResults.tsx` (Matched column; count line from `recordSearchRules.matchedIn`) | same as search | `fld_value`, `fld_record`, `submissions` | `BUSINESS_SEARCH` |
| Find by a sensitive value: the value is turned into fingerprints and compared; only records the person may open can match | `BusinessExperienceService.criteria`; `PlatformRecordValues.fingerprints`; `JdbcBusinessRecordRepository.openableOnly` | same as search | `fld_value.fingerprint`, `record_sensitivity_levels`, `documents` | `BUSINESS_SEARCH` |
| Build each result row: title, identifiers, up to 4 preview fields, counts, missing-document counts, restricted level, temporarily unavailable count; open sensitive names for one page in one key-service call | `BusinessExperienceService.summary`, `aggregate`, `opened`, `mayOpen`, `restrictedLevel`; `PlatformRecordValues.openPage` | same as search | `submissions`, `fld_value`, `documents`, `document_redaction_operations`, `submission_expected_documents`, `record_sensitivity_levels` (quarantine via `QuarantineLookup`) | none extra |
| Open one record: identifiers, fields, documents the person can open, locked documents (reference and level only), temporarily unavailable documents, missing-document attention, record level | `BusinessExperienceService.record`, `recordView`, `openOne`; `BusinessRecordRefCodec.decode`; UI `RecordPanel.tsx` `RecordPanelBody` | `GET /api/v1/business/records/{recordRef}` | as above | `BUSINESS_RECORD_OPENED` (target `BUSINESS_RECORD`, target ID = SHA-256 of the reference; details `sourceId`, `submissionId`, counts) |
| Recently viewed: the person's own records, newest open first, only while a document is still AVAILABLE, last 90 days | `BusinessExperienceService.recentRecords`; `JdbcBusinessRecordRepository.findRecentlyViewedDocuments`; UI `Records.tsx` (once per visit, and again when Clear brings the start back after a search), `RecordsStart.tsx`, `LiveMatches.tsx` | `GET /api/v1/business/me/recent-records?limit=` | `audit_events` (`DOCUMENT_VIEW_OPENED`), `documents`, `submissions` | `BUSINESS_RECENT_RECORDS_LISTED` |
| Needs attention on the Records start: records with missing documents received in the last 30 days, 5 at most | `Records.tsx` (calls search with `incompleteOnly`, `pageSize` 5 per source), `RecordsStart.tsx` | `POST /api/v1/business/search` | as search | `BUSINESS_SEARCH` per source |
| Search box list: a typed date reading, live record matches, the protected hint, "Or only in one field", "Search everywhere", "Records you opened recently" | `LiveMatches.tsx` `useLiveMatches` (250 ms pause, earlier requests aborted, cache per source and text); `liveMatchRules.ts`; `typedDates.readTypedDate`; `quickSearchRules.fieldsFor`, `recentMatches`, `markParts`; `searchRouting.boxLabel`, `MODE_WORD`, `notEverywhere` | `POST /api/v1/business/live-matches` (body exactly `{sourceId, text}`); the rest is local | as search | see the live-matches rows of API-MAP.md and AUDIT-MAP.md |
| Open a record from Recently viewed, the live list or Go to (search by its identifiers, then open its panel or documents) | `quickSearchRules.identifierCriteria`; `Records.tsx` `findRecord` and search-request effect | `POST /api/v1/business/search` | as search | `BUSINESS_SEARCH` |
| Result columns: number, title, one extra field, title column heading | `recordColumns.ts` (`extraField`, `orderedPreview`, `titleLabel`, `inTitle`) | none | none | none |
| Record title: the one or two fields that name a record (never an identifier); default is the first non-identifier field with a value | `BusinessExperienceService.recordTitle`, `title`; `MetadataFieldAdminService.updateRecordTitleFields`; `PlatformFieldRepository.findRecordTitleFields`/`replaceRecordTitleFields`; UI `SearchFields.tsx` | `GET`/`PUT /api/v1/admin/metadata-sources/{sourceId}/record-title` (in `FoundationAdminController`) | `fld_field_extension` (`source.<id>` JSON `title`) | `RECORD_TITLE_FIELDS_UPDATED` |
| Field order for Filters, results and the primary identifier | `MetadataFieldAdminService.updateDisplayOrder`; `PlatformFieldRepository.replaceDisplayOrder`; UI `SearchFields.tsx` drag or arrow keys, read back after save | `GET`/`PUT /api/v1/admin/metadata-sources/{sourceId}/display-order` | `fld_field_extension` (`order`) | `METADATA_DISPLAY_ORDER_UPDATED` |
| Business Admin changes a field's label, searchable, match, normalization, identifier flag | `MetadataFieldAdminService.reviseBusinessBehavior`; `PlatformFieldRepository.insert`; UI `SearchFields.tsx` `saveField` | `PUT /api/v1/admin/metadata-sources/{sourceId}/fields/{fieldKey}` | `fld_field_definition`, `fld_field_extension` | `METADATA_BEHAVIOR_REVISED` |
| List a source's current fields (Business Admin / IT) | `MetadataFieldAdminService.listCurrent` | `GET /api/v1/admin/ingestion-sources/{sourceId}/metadata-fields`, `GET .../source-fields` | `fld_field_definition`, `fld_field_extension` | none |
| Create or revise a full field definition (used by seed and test scripts, no screen) | `MetadataFieldAdminService.createOrRevise` | `PUT /api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}` | as above | `METADATA_FIELD_CREATED` / `METADATA_FIELD_REVISED` |
| IT defines a field a sending system sends (keeps identifier, searchable and match as they were) | `MetadataFieldAdminService.createOrReviseSourceField` (ingestion map has the screen) | `PUT /api/v1/admin/ingestion-sources/{sourceId}/source-fields/{fieldKey}` | as above | `SOURCE_FIELD_DEFINED` / `SOURCE_FIELD_REVISED` |
| A field's history: current settings, then earlier definition versions | `MetadataFieldAdminService.history`; `PlatformFieldRepository.findHistory` | `GET /api/v1/admin/ingestion-sources/{sourceId}/metadata-fields/{fieldKey}/history` | platform-core field history | none |
| Entity's case field list: type, primary, sensitive, locked, active | `CaseFieldService.list`; `PlatformFieldRepository.fields` | `GET /api/v1/admin/case-fields` | `fld_field_definition`, `fld_value` (locked = values exist) | none |
| Mark a field sensitive or not (a sensitive searchable field becomes Exact) | `CaseFieldService.setSensitive`; `PlatformFieldRepository.setSensitive`; UI `SearchFields.tsx` drawer switch | `PUT /api/v1/admin/case-fields/{fieldKey}/sensitive` | `fld_field_definition` | `FIELD_SENSITIVITY_CHANGED` (target `CASE_FIELD`) |
| Export the field list as a file `vero-field-list.json` | `CaseFieldService.export`; `PlatformFieldRepository.exportFile`; UI `FieldList.tsx` | `GET /api/v1/admin/case-fields/export` | `fld_field_definition` | `FIELD_LIST_EXPORTED` |
| Preview an import (changes nothing), then import new fields only | `CaseFieldService.preview`/`importFile`; `PlatformFieldRepository.previewImport`/`importFile`; UI `FieldList.tsx` dialog | `POST /api/v1/admin/case-fields/import/preview`, `POST /api/v1/admin/case-fields/import` | `fld_field_definition` | `FIELD_LIST_IMPORTED` (details `created`, `conflicts`); none for preview |
| Store a delivery's values: find or make the record its identifiers name, move the submission onto it, replace sent fields | `PlatformRecordValues.store` (called by intake, see ingestion map) | none (intake) | `records`, `submissions.record_id`, `fld_record`, `fld_value` | (intake events) |
| Keep a record's values while any of its documents is on legal hold or quarantined | `PlatformRecordValues.held` (used by the erase log handler) | none | `legal_holds`, `quarantined_documents`, `documents`, `submissions` | (erase map) |
| Record references: encode/decode the URL token `{s: source, r: record}`; resolve a record by reference, by ID or by one of its submissions | `BusinessRecordRefCodec`; `RecordReferences` (used by sensitivity, access requests, intake) | path `{recordRef}` | `submissions` | none |
| Primary identifier rule: first identifier in the saved order; unsaved after; ties by key; sensitive identifiers skipped in SQL | `PrimaryIdentifierRule.fieldOrder` (Java, used by `ProblemRecordResolver`); `PrimaryIdentifierSql.join` (SQL, used by legal hold, quarantine, operations, reports, restrictions, access request repositories) | none | `fld_value`, `fld_field_extension` | none |
| Key-service wiring for record values (no key service in a local start: sensitive work refused, the rest works) | `RecordValuesConfiguration` | none | none | none |
| Business document endpoints that live in this package but belong to other maps: download, viewer, sealed originals, redaction, tags/comments/print/activity, sensitivity raise/lower/history, access requests, intake notices | `ControlledDownloadController`, `SecurePdfViewerController`, `SealedOriginalController`, `CorrectiveRedactionController`, `DocumentActionController`, `SensitivityLevelController`, `AccessRequestController`, `IntakeNoticeController` (documents, sensitivity, approvals, notifications maps) | `/api/v1/business/documents/{documentId}/...`, `/api/v1/business/records/{recordRef}/sensitivity/...`, `/api/v1/business/access-requests`, `/api/v1/business/intake-notices` | see those maps | see those maps |
| Document activity in the record panel (one call per document, 100 entries each) | `DocumentActionController.activity` → `DocumentActionService.activity` → `BusinessActivityQueryPort` (`JdbcDocumentActionRepository.findDocumentActivity`); UI `RecordPanel.tsx` `RecordPanelBody` | `GET /api/v1/business/documents/{documentId}/activity` | `audit_events` | (documents map) |

## Rules and limits

| Rule | Error / result | Enforced in |
|---|---|---|
| Every search, record and recent call needs `SEARCH_RECORDS` | 403 | `BusinessExperienceController.requireSearch` |
| `sourceId` is required | `SDV-SCH-001` | `BusinessExperienceController.SearchRequest` |
| Unknown or other tenant's `sourceId` in search | plain `NOT_FOUND` (no SDV code) | `BusinessExperienceService.requireSource` |
| Tenant must be active | (`ActiveTenant.require`) | `BusinessExperienceService.requireActiveTenant`, `MetadataFieldAdminService.requireSource`, `CaseFieldService` |
| Anywhere text 2 to 100 characters after trimming | `SDV-SCH-001` | `BusinessExperienceService.search`; same limits in `quickSearchRules.ts` (`ANYWHERE_MIN`, `ANYWHERE_MAX`) |
| Page 1 to 10 000; page size 1 to 50; default 25 (UI sends 25, `SEARCH_PAGE_SIZE`) | `SDV-SCH-001` | `BusinessExperienceService` (`MAX_PAGE`, `MAX_LIMIT`, `DEFAULT_LIMIT`) |
| At least one criterion: a field, anywhere text, a date bound or `incompleteOnly` | `SDV-SCH-001` | `BusinessExperienceService.search`; UI `recordSearchRules.hasCriteria` |
| From may not be after To (received and last updated) | `SDV-SCH-001` | `BusinessExperienceService.search` |
| At most 10 field criteria | `SDV-SCH-001` | `BusinessExperienceService` (`MAX_CRITERIA`) |
| A criterion field must be current and searchable; value required, at most 512 characters, not empty after normalization | `SDV-SCH-001` (message names the key, never the value) | `BusinessExperienceService.buildCriterion`; UI `FIELD_VALUE_MAX` in `searchRouting.ts` |
| A value is matched in every normalization the field has had, plus the platform's stored form for Exact | — | `BusinessExperienceService.normalizedVariants`, `PlatformFieldRepository.storedForms` |
| All comparisons use the stored search form: lower case, single spaces; `%`, `_`, `\` escaped in starts with / contains | — | `JdbcBusinessRecordRepository.pattern`, `escape`; `SearchValueNormalizer.searchForm` |
| Without PostgreSQL `pg_trgm`, "contains" runs as "starts with" and the schema says `partialAsPrefix` | — | `PlatformRecordValues.partialSearch`, `BusinessExperienceService.mode`; UI `searchRouting.panelHint` |
| Anywhere is tried in searchable, active, non-date, non-sensitive fields; digits-only fields only when the text has a digit; none fits = empty result, still audited | — | `BusinessExperienceService.anywhereCriterion`; UI `quickSearchRules.fieldsFor` |
| A sensitive field is found only by its whole value (fingerprints), and only in records whose level and every AVAILABLE document's level the person may open; no openable level = nothing matches | — | `BusinessExperienceService.criteria`; `JdbcBusinessRecordRepository.openableOnly` |
| Sensitive values are shown only to who may open all the record's non-quarantined documents; a title made of a hidden field is left out | — | `BusinessExperienceService.mayOpen`, `title` |
| Key service down while opening one record: the record opens without sensitive values; a page: list goes on without names | — | `BusinessExperienceService.openOne`; `PlatformRecordValues.openPage` |
| A results page opens at most `KeyService.MAX_BATCH` records | internal check | `PlatformRecordValues.openPage` (`PAGE_MAX`) |
| Record reference: at most 8 192 characters, decoded at most 6 144 bytes, JSON `s` and `r`; an old reference (`i`/`u`) or another tenant's source = not found | `SDV-SCH-002` (400 malformed, 404 not found, same sentence) | `BusinessRecordRefCodec`, `RecordRefusals`, `BusinessExperienceService.record` |
| Recently viewed: limit 1 to 20 (default 8), signed-in person required, last 90 days, at most 500 view events scanned | `SDV-SCH-003` | `BusinessExperienceService.recentRecords`; `JdbcBusinessRecordRepository.findRecentlyViewedDocuments` |
| Field key: starts with a letter, at most 100 of letters, digits, `.`, `_`, `-` | 400 (uncoded `IllegalArgumentException`) | `MetadataFieldAdminService.validateFieldKey` |
| Label, type, normalization, match required; a non-searchable field must store `EXACT`; `DIGITS_ONLY` not for `BOOLEAN` | 400 | `MetadataFieldAdminService.validate`, `reviseBusinessBehavior` |
| Display order must list every current field exactly once | 400 | `MetadataFieldAdminService.updateDisplayOrder` |
| Record title: at most 2 fields, each once, current, not an identifier | 400 | `MetadataFieldAdminService.updateRecordTitleFields`; UI `SearchFields.tsx` offers only non-identifiers |
| Changing which fields identify a record, or an identifier's normalization, is refused while any record of that source has a sensitivity level | `SDV-SEN-007` (409) | `MetadataFieldAdminService.refuseIfRecordIdentityChanges` |
| A field with values: type, identifier flag and sensitivity are locked | `SDV-FLD-002` (409) | `PlatformFieldRepository.coded` |
| A key taken, differs only in capitals, changed meanwhile, or sent by another system with another type | `SDV-FLD-003` (409) | `PlatformFieldRepository.insert`, `coded` |
| Other field definition refusals | `SDV-FLD-001` (400) | `PlatformFieldRepository.coded` |
| Field list file empty, larger than 2 000 000 characters, or unreadable | `SDV-FLD-004` (400) | `CaseFieldService.checked`; `PlatformFieldRepository.coded` |
| A new sensitive default: keys/labels that look like a name or address are sensitive unless primary | — | `FieldSpecs.spec` (`FieldSpec.suggestsSensitive`) |
| A field whose platform type is ADDRESS can't be read by intake | `SDV-INT-010` | `PlatformFieldRepository.merged` |
| A delivery value the field can't have | `SDV-INT-009` | `PlatformRecordValues.coded` |
| Key service problems in record values | `KeyServiceDown` (see sensitivity / operations maps) | `PlatformRecordValues.coded` |
| Case field list: read with `CONFIGURE_INGESTION_SOURCES` or `CONFIGURE_METADATA_SEARCH`; changes, export and import need `CONFIGURE_METADATA_SEARCH` | 403 | `CaseFieldController` |
| Deliveries to one record go one after another (row lock on `records`) | — | `PlatformRecordValues.lockRecord` |

## Settings

| Setting | Default | Effect |
|---|---|---|
| `platform.licensing.tenant-id` (`SDV_CUSTOMER_ID`) | empty | Customer ID for fingerprints and sealing of record values; empty means a zero UUID (`RecordValuesConfiguration`). |
| `platform.crypto.enabled` (`SDV_CRYPTO_ENABLED`), `platform.crypto.vault.address`, `transit-mount` | `true`, empty, `vero-transit` | Without a `KeyService` bean, `RecordValuesConfiguration` uses one that always fails: non-sensitive search works, sensitive values are refused. |
| PostgreSQL extension `pg_trgm` (database, not a property) | made by the schema step if allowed | Without it "contains" works as "starts with" (`PlatformRecordValues.partialSearch`). |
| Code constants | — | Page size 25/50, page 10 000, 10 criteria, 512 value length, anywhere 2–100, recent 8/20/90 days/500 events (`BusinessExperienceService`); `RANK_RECORDS_MAX` 5 000 (`JdbcBusinessRecordRepository`); `MAX_RECORD_TITLE_FIELDS` 2; `MAX_FILE` 2 000 000; UI `SEARCH_PAGE_SIZE` 25, `RECENT_LIMIT` 8, `ATTENTION_LIMIT` 5. |

## Tests

Backend: `QuickSearchTest`, `AnywhereSearchSqlTest`, `JdbcBusinessRecordRepositorySearchSqlTest`, `BusinessExperienceServiceHomeTest`, `SearchSchemaSourceStateTest`, `SourceActivitySqlTest`, `RecordOpenAuditTest`, `RecordQuarantineReadTest`, `RecordSensitivityReadTest`, `RecordTitleTest`, `RecordTitleSettingTest`, `RecordIdentityGuardTest`, `BusinessRecordRefCodecTest`, `TestRecordRefs` (helper), `RecordKeyTest`, `RecordKeyCheckTest`, `PrimaryIdentifierRuleTest`, `PrimaryIdentifierPostgresTest`, `SearchValueNormalizerTest`, `PlatformFieldsPostgresTest`, `PlatformRecordValuesPostgresTest`, `RecordSearchScalePostgresTest`, `DocumentLevelEnforcementTest`.

Frontend: `searchRouting.test.ts` (sensitive hints, `panelHint`), `fieldListWords.test.ts` (`importWords`), `typedDates.test.ts`, `recordSearchRules.test.ts` (also `readOnlyActions`, `mayShowPicture`), `liveMatchRules.test.ts`, `recordsPieces.test.tsx` (static render of the start lists, results head, pager, columns, greyed action). No unit tests for `quickSearchRules.ts`, `recordColumns.ts` or the stateful `Records.tsx` and `LiveMatches.tsx`; they are covered by the screen tour (`e2e/sdv-screen-tour.spec.ts`). No test found that calls `CaseFieldController` or `CaseFieldService` (audit events `FIELD_SENSITIVITY_CHANGED`, `FIELD_LIST_EXPORTED`, `FIELD_LIST_IMPORTED`).

## Source files

`backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceView.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessRecordRefCodec.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/PrimaryIdentifierRule.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/RecordKey.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/RecordReferences.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/RecordRefusals.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/business/SearchValueNormalizer.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/BusinessMetadataBehaviorCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/CaseFieldService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/MetadataFieldAdminService.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/SourceFieldContractCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/UpsertMetadataFieldCommand.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/BusinessRecordRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/CaseFieldsPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/MetadataFieldDefinitionRepository.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/RecordValuesPort.java`
`backend/sdv-application/src/main/java/com/sdv/platform/application/port/BusinessActivityQueryPort.java` (documents)
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/metadata/MetadataFieldDefinition.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/metadata/MetadataFieldType.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/metadata/MetadataNormalization.java`
`backend/sdv-domain/src/main/java/com/sdv/platform/domain/metadata/MetadataSearchMode.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcBusinessRecordRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/PrimaryIdentifierSql.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/CaseFieldSql.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/FieldSpecs.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/JoinedDataSource.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/PlatformFieldRepository.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/PlatformRecordValues.java`
`backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/SourceField.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/BusinessExperienceController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/AccessRequestController.java` (approvals)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/ControlledDownloadController.java` (documents)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/CorrectiveRedactionController.java` (documents)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/DocumentActionController.java` (documents)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/IntakeNoticeController.java` (notifications)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SealedOriginalController.java` (documents)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SecurePdfViewerController.java` (documents)
`backend/sdv-web/src/main/java/com/sdv/platform/web/business/SensitivityLevelController.java` (sensitivity)
`backend/sdv-web/src/main/java/com/sdv/platform/web/fields/CaseFieldController.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/fields/FieldAdoption.java`
`backend/sdv-web/src/main/java/com/sdv/platform/web/fields/RecordValuesConfiguration.java`
`frontend/sdv-ui/src/r7/FieldList.tsx`
`frontend/sdv-ui/src/r7/SearchFields.tsx`
`frontend/sdv-ui/src/r7/quickSearchRules.ts`
`frontend/sdv-ui/src/r7/searchRouting.ts`
`frontend/sdv-ui/src/r7/recordColumns.ts`
`frontend/sdv-ui/src/r7/Records.tsx`
`frontend/sdv-ui/src/r7/RecordsStart.tsx`
`frontend/sdv-ui/src/r7/RecordsFilters.tsx`
`frontend/sdv-ui/src/r7/RecordsResults.tsx`
`frontend/sdv-ui/src/r7/RecordPanel.tsx`
`frontend/sdv-ui/src/r7/LiveMatches.tsx`
`frontend/sdv-ui/src/r7/liveMatchRules.ts`
`frontend/sdv-ui/src/r7/recordSearchRules.ts`
`frontend/sdv-ui/src/r7/typedDates.ts`
`frontend/sdv-ui/src/r7/recordMarks.tsx`
`frontend/sdv-ui/src/r7/readOnlyActions.ts`

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java:695` | defect | `matchRank` compares an Exact identifier case-sensitively with the typed variant, but the stored `search_value` it is given is always lower case (`CaseFieldSql.searchForm`), so an identifier with capitals (for example UPPERCASE normalization) matches in SQL yet is missing from `matchedFields`. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java:612` | later | The Javadoc of `exactIgnoresCase` (and `QuickSearchTest` "an identifier keeps capitals") says identifiers and digits-only fields keep capitals, but the SQL compares the lower-case search form for every field; `SearchCriterion.ignoreCase`/`AnywhereField.ignoreCase` are never read by `JdbcBusinessRecordRepository`. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java:928` | fixed | `var tenant = ActiveTenant.require(...)` assigns a variable that is never used (same at `MetadataFieldAdminService.java:266`). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java:933` | later | An unknown `sourceId` in search is a plain `NoSuchElementException` (generic `NOT_FOUND`), not an `SDV-SCH-…` code like every other search refusal (same in `MetadataFieldAdminService.java:268`). **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/BusinessExperienceService.java:400` | fixed | `SearchResponse.truncated` is always the same value as `hasMore`. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/business/RecordKey.java:17` | unused | Since changeset 048 dropped `record_key`/`record_key_sha256`, no main code calls `RecordKey` (only unused imports in `JdbcRecordSensitivityRepository.java:4` and `JdbcAccessRequestRepository.java:7`); its Javadoc still describes the dropped key column. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcBusinessRecordRepository.java:298` | fixed | Javadoc says the page's levels are read "by the unique (tenant, source, key SHA-256) index", but the query is by `record_id` (the key columns no longer exist). **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/business/JdbcBusinessRecordRepository.java:32` | fixed | Rank constants `RANK_STARTS_WITH`/`RANK_CONTAINS` repeat `BusinessExperienceService.java:59-62`; the two must stay equal by hand. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/PlatformRecordValues.java:172` | fixed | `sourceFields` is the same query and parse as `PlatformFieldRepository.java:86`. **Fixed in task 0132.** |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/fields/FieldSpecs.java:21` | fixed | Javadoc points to `docs/design/case-fields.md`, which does not exist in the repository. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/fields/FieldAdoption.java:4` | unused | Empty class kept only to say it is not used; nothing references it. Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-domain/src/main/java/com/sdv/platform/domain/error/SdvErrorCode.java:378` | fixed | `FLD_001` has no description comment, unlike `FLD_002` to `FLD_004`. **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/CaseFieldService.java:42` | fixed | Audit actions `FIELD_SENSITIVITY_CHANGED`, `FIELD_LIST_EXPORTED`, `FIELD_LIST_IMPORTED` have no wording in `frontend/sdv-ui/src/r7/auditWords.ts` and are not in its "Settings changes" filter group (`auditWords.ts:138`). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/metadata/MetadataFieldAdminService.java:202` | fixed | No server-side length limit on `displayLabel` was found in Vero's code, while the Search fields drawer limits it to 200 characters (`SearchFields.tsx:220`). **Fixed in task 0132.** |
| `frontend/sdv-ui/src/r7/RecordsResults.tsx` (Sort, Last updated column) | later | Sort says "Last updated, newest first" and the "Updated" column shows `latestSubmissionAt` (`liveApi.ts:51`), but the server sorts by `submissions.created_at` (`JdbcBusinessRecordRepository.java:115`) and `latestSubmissionAt` is the newest submission's arrival, not `last_activity_at`. **Later (task 0132):** BACKLOG item 9. |
| `frontend/sdv-ui/src/r7/SearchFields.tsx:23` | fixed | `MAX_PAGE_SIZE = 50` copies the server's `MAX_LIMIT` by hand. **Fixed in task 0132.** |
