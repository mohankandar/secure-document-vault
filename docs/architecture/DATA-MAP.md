# Data map

Checked against `c9ce280`.

Read this map before changing this area; update it in the same change.

This map lists every table that Vero's own changesets create (`backend/sdv-web/src/main/resources/db/changelog`, master file `db.changelog-master.yaml`, changesets 000 to 056), as each table stands after changeset 056. Tables that platform-core creates (`idn_`, `lic_`, `fld_`, `erl_`, `notif_`) are out of scope; they are named only where a Vero changeset or a Vero query touches them.

Path abbreviations: PER = `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence`, WEB = `backend/sdv-web/src/main/java/com/sdv/platform/web`, CL = `backend/sdv-web/src/main/resources/db/changelog`.

## How the schema is applied

- **Starting Vero never changes the database**, in any profile. `application.yml` sets `spring.liquibase.enabled: false` and `spring.flyway.enabled: false`.
- **The schema step** (`WEB/schema/SchemaStep.java`, run by the database team as the database owner, without Spring) does it:
  - `status` lists the changesets that would run.
  - `sql --output FILE` writes the SQL for teams that review and run it themselves.
  - `update` runs the Liquibase changesets, then platform-core's own Flyway runs (`WEB/schema/PlatformSchemaRuns.java`).
  - The connection comes from `SDV_SCHEMA_DB_URL`, `SDV_SCHEMA_DB_USERNAME` and `SDV_SCHEMA_DB_PASSWORD` (or a prompt). The password is never taken from the command line. The context is always `production`.
- **Platform-core runs** happen after Liquibase, in this order: identity, licensing, fields, erase log, notifications (`SchemaVersion.PLATFORM_RUNS`). Each run has its own history table. `PlatformSchemaRuns.narrowGrants` then takes some rights on `lic_last_seen`, `lic_clock_reset`, `erl_position`, `erl_schema_version` and `notif_schema_version` away from every role except the owner.
- **The startup check** (`WEB/schema/DatabaseSchemaCheck.java` with `SchemaVersion.check`) compares the changesets this version ships with the rows in `databasechangelog`, and each platform run's version table with the version it expects. The check never changes anything.
  - If the database is older or newer, `SchemaGateFilter` answers every request except health and system information with 503 (`SDV-SYS-001` older, `SDV-SYS-002` newer).
  - If the database cannot be reached, Vero keeps trying and answers `SDV-SYS-014` meanwhile. `DatabaseSchemaHealthIndicator` and `DatabaseConnectionHealthIndicator` report this to readiness.
- **Retired changeset:** `002-local-foundation-seed` (the old local demo seed) is no longer in the file. `SchemaVersion.RETIRED` lists it, so a database that ran it is not called "newer".
- **Special run options:**
  - 018 and 031 set `runInTransaction: false`, because `CREATE INDEX CONCURRENTLY` cannot run inside a transaction.
  - 037 (second file), 039 (second file), 047, 048, 049, 050, 051 and 052 set `splitStatements: false`, because their bodies use dollar quotes.

## Changeset index

| # | File | What it does |
|---|---|---|
| 000 | `000-unit0-baseline.yaml` | Tags the database `sdv-unit0`. No tables. |
| 001 | `001-foundation-core.sql` | Creates `tenants`, `ingestion_sources`, `metadata_field_definitions`, `submissions`, `submission_expected_documents`, `documents`, `business_metadata_values`, `document_storage_refs`, `document_crypto_metadata`, `audit_events`. |
| 003 | `003-foundation-integrity-hardening.sql` | Adds composite unique keys and foreign keys between tenant, source, submission and document. Adds `business_metadata_values.source_id`. |
| 004 | `004-secure-ingestion-checkpoint-a.sql` | Adds `submissions.create_request_sha256`. Creates `storage_volumes`. Adds a foreign key from `document_storage_refs` to the volume. |
| 005 | `005-secure-ingestion-checkpoint-b.sql` | Adds `documents.content_size_bytes`, `available_at`, `processing_attempt_count` and `processing_error_code`, plus receipt checks. Makes `document_storage_refs.storage_volume_id` required. |
| 006 | `006-business-experience-checkpoint-a.sql` | Adds search indexes on `business_metadata_values` and `documents`. |
| 007 | `007-permanent-corrective-redaction.sql` | Adds the `REDACTION_PROCESSING` document status. Creates `document_redaction_operations`. |
| 008 | `008-controlled-download-retention.sql` | Adds the `RETENTION_DELETING` status, `retention_delete_started_at`, `deletion_reason`, the tombstone check and the retention-due index. |
| 009 | `009-audit-operations-readiness.sql` | Adds audit and operations indexes. |
| 010 | `010-performance-resilience-hardening.sql` | Adds the redaction recovery claim columns and the retention transition index. |
| 011 | `011-business-ui-actions.sql` | Creates `tenant_role_capability_overrides` and `document_tags`. |
| 012 | `012-document-comments.sql` | Creates `document_comments`. |
| 013 | `013-admin-governance-history.sql` | Creates `retention_policy_versions` and fills it from the audit history. |
| 014 | `014-enterprise-identity-connection.sql` | Creates `enterprise_identity_connections` and `enterprise_identity_connection_history`. Both are dropped in 035. |
| 015 | `015-enterprise-identity-admin.sql` | Adds test columns and a staged-connection index to `enterprise_identity_connections` (dropped in 035). |
| 016 | `016-enterprise-identity-activation.sql` | Adds a one-active-per-tenant index (dropped with the table in 035). |
| 017 | `017-business-metadata-display-order.sql` | Creates `metadata_field_display_order` (dropped in 048). |
| 018 | `018-search-date-indexes.sql` | Builds date-search and "Recently viewed" indexes, concurrently. |
| 019 | `019-record-title-fields.sql` | Creates `record_title_fields` (dropped in 048). |
| 020 | `020-audit-actor-display-name.sql` | Adds `audit_events.actor_display_name`. |
| 021 | `021-document-page-count.sql` | Adds `documents.page_count`. |
| 022 | `022-retention-policy-creator-name.sql` | Adds `retention_policy_versions.created_by_display_name`. |
| 023 | `023-document-sensitivity-level.sql` | Adds `documents.sensitivity_level` (default `STANDARD`). |
| 024 | `024-record-sensitivity-levels.sql` | Creates `record_sensitivity_levels`, keyed by record key at first. |
| 025 | `025-role-separation.sql` | Creates `role_conflict_problems`, `role_group_mappings_seen` and `role_mapping_notices`. The last two are dropped in 035. |
| 026 | `026-legal-holds.sql` | Creates `legal_holds`. |
| 027 | `027-access-requests.sql` | Adds the hold display-name columns. Creates `access_requests`. Its comments still name `record_key` / `record_key_sha256`; changeset 048 replaced them with `record_id`. |
| 028 | `028-sensitivity-level-changes.sql` | Creates `sensitivity_level_changes`. |
| 029 | `029-document-duplicate-receipts.sql` | Creates `document_duplicate_receipts`. |
| 030 | `030-tenant-time-zone.sql` | Adds `tenants.time_zone` (dropped in 049). |
| 031 | `031-intake-report-indexes.sql` | Builds the Daily intake report indexes and the redaction old-checksum index, concurrently. |
| 032 | `032-steward-notices.sql` | Creates `steward_notices` and fills it from earlier `DOCUMENT_UNCORRECTED_COPY_RECEIVED` audit events. |
| 033 | `033-unidentified-intake-attempts.sql` | Creates `unidentified_intake_attempts`. |
| 034 | `034-unidentified-intake-attempt-counts.sql` | Adds `attempt_count` and `last_seen_at`, merges old rows, and adds a unique index for one row per minute. |
| 035 | `035-drop-old-identity.sql` | Drops `enterprise_identity_connection_history`, `enterprise_identity_connections`, `role_mapping_notices` and `role_group_mappings_seen`. |
| 036 | `036-quarantine.sql` | Creates `quarantine_incidents`, `quarantined_documents` and `quarantine_release_requests`. |
| 037 | `037-sealed-audit.sql`, `037-sealed-audit-append-only.sql` | Creates `audit_reports`. Creates `sdv_refuse_append_only_change()` and the append-only triggers on `audit_events` and `audit_reports`, and revokes UPDATE, DELETE and TRUNCATE. |
| 038 | `038-quarantine-filter-blocking.sql` | Adds the filter, cut-off and cursor columns to `quarantine_incidents`. |
| 039 | `039-quarantine-scale.sql`, `039-quarantine-counts-trigger.sql` | Adds `quarantined_documents.level` and `received_at`, and the count columns and `release_request_id` on incidents. Adds the count triggers. |
| 040 | `040-report-storage.sql` | Creates `report_storage_counts`. |
| 041 | `041-report-activity.sql` | Creates `report_activity_counts`, `report_activity_people` and `report_activity_days`. |
| 042 | `042-restrictions-indexes.sql` | Adds two Restrictions page indexes. |
| 043 | `043-held-redaction.sql` | Adds the `REDACT_HELD` request kind. Creates `held_redactions` and `sealed_originals`. Adds `document_redaction_operations.access_request_id`. |
| 044 | `044-hold-release.sql` | Adds `access_requests.hold_id` and the `RELEASE_HOLD` kind. |
| 045 | `045-usage-export-anchor.sql` | Creates `usage_export_anchor`. |
| 046 | `046-usage-named-seats.sql` | Creates `usage_named_seats`. |
| 047 | `047-document-object-version.sql` | Adds `document_crypto_metadata.object_version`, plus a trigger that refuses any decrease. |
| 048 | `048-records.sql` | Refuses to run on a database that holds old field values. Creates `records` and adds `submissions.record_id` with trigger `trg_submission_own_record`. Moves levels, requests and changes from record key to `record_id`. Drops `record_title_fields`, `metadata_field_display_order`, `business_metadata_values` and `metadata_field_definitions`. |
| 049 | `049-notifications.sql` | Creates `notification_recipients`. Copies `tenants.time_zone` to `idn_entity.time_zone`, then drops the column. |
| 050 | `050-approval-links.sql` | Adds `access_requests.link_request_id`. |
| 051 | `051-role-holders.sql` | Creates `role_holders`. |
| 052 | `052-first-start-attempts.sql` | Creates `first_start_attempts` with append-only triggers. |
| 054 | `054-usage-active-seats.sql` | Creates `usage_active_seats`. |
| 055 | `055-it-look-support-sessions.sql` | Creates `it_look_grants` and `support_sessions` (task 0110b). |
| 056 | `056-decline-reasons.sql` | Adds `decline_reason` to `access_requests` and `quarantine_release_requests` (task 0114b). |
| 057 | `057-support-session-end-by-support.sql` | Lets `support_sessions.end_reason` be `ENDED_BY_SUPPORT`; the unnamed check of 055 is replaced by `ck_support_session_end_reason` (task 0118, Q-17). |
| 058 | `058-request-read-state.sql` | Creates `access_request_reads` and `access_request_notice_marks`: a requester's read state for their own requests, on the server (task 0125, backlog 7). |
| 059 | `059-quarantine-release-request-key.sql` | Adds the key `fk_quarantined_documents_release_request`: a quarantined document's `release_request_id` names a real `quarantine_release_requests` row (task 0131, #62). No row changes. |
| 060 | `060-audit-integrity.sql`, `060-audit-integrity-append-only.sql` | Task 0133 (VSEC-14): creates `audit_seal_keys`, `audit_seals` and `audit_chain_heads` (empty; each entity's chain starts at the next start), and the append-only triggers and revokes on `audit_seals` and `audit_seal_keys` (the 037 function). No row changes. |
| 053 | `053-redaction-history.sql` | Creates `document_redaction_history` (append-only; DELETE only once the document is erased). Adds `documents.retention_previous_status`. |

## Tables

Live tables after 056: 42. Dropped along the way: 9 (listed at the end).

### `tenants`

- **Changesets:** 001 creates it. 030 adds `time_zone`; 049 drops it.
- **Purpose:** One row per entity (customer organisation unit). It holds the entity's intake limits, storage thresholds and default keeping period. Its identity (name, licence, time zone) lives in platform-core's `idn_entity`; this row is Vero's own part.
- **Key columns:**
  - `tenant_id uuid` PK.
  - `tenant_key varchar(80)` unique.
  - `display_name`.
  - `status varchar(20)`, either `ACTIVE` or `SUSPENDED`.
  - `default_retention_days integer` (null means keep forever).
  - `max_pdf_bytes` (default 262144000), `max_pages_per_pdf` (2000), `max_documents_per_submission` (100), `max_aggregate_submission_bytes` (2147483648), `incomplete_attention_hours` (24).
  - `storage_warning_percent` (90) and `storage_stop_write_percent` (95), with stop greater than warning.
- **Writes:**
  - `PER/foundation/JdbcFoundationRepository.createEntity` inserts with `ACTIVE`; `on conflict do nothing`.
  - `PER/retention/JdbcRetentionRepository` updates `default_retention_days`.
- **Reads:** `JdbcFoundationRepository` (`TenantRepository`: `findById`, `findActive`), `JdbcOperationalRepository`, `JdbcActivityReportRepository`, `JdbcStorageReportRepository`, `JdbcRetentionRepository` and `JdbcUnidentifiedIntakeAttemptRepository`. Almost every other table has a foreign key to it.
- **Retention/erase:** Never deleted.

### `ingestion_sources`

- **Changesets:** 001.
- **Purpose:** A sending system (producer) of an entity, with optional intake limits that override the entity's.
- **Key columns:**
  - `source_id uuid` PK; `tenant_id` FK to `tenants`.
  - Unique (`tenant_id`, `source_key`) and unique (`tenant_id`, `source_id`). Composite foreign keys elsewhere point at the second one.
  - `status` is `ACTIVE` or `DISABLED`.
  - `auth_type` is `OAUTH2_CLIENT_CREDENTIALS`, `JWT_BEARER` or `MTLS`.
  - `credential_reference varchar(300)`.
  - Nullable limit columns, same names as on `tenants`.
- **Index:** `idx_ingestion_sources_tenant_status`.
- **Writes:** `JdbcFoundationRepository` (`IngestionSourceRepository`: insert and update).
- **Reads:** `JdbcFoundationRepository`, `JdbcBusinessRecordRepository`, `JdbcIntakeReportRepository`, `JdbcOperationalRepository` and `JdbcStewardNoticeRepository`.
- **Retention/erase:** Never deleted. A source is disabled instead.

### `submissions`

- **Changesets:** 001 creates it. 003 adds unique (`tenant_id`, `submission_id`, `source_id`). 004 adds `create_request_sha256`. 009 and 018 add indexes. 031 adds `idx_submissions_tenant_created`. 048 adds `record_id` and the trigger.
- **Purpose:** One delivery from a sending system. It announces how many documents will come and carries the field values (now kept in platform-core's `fld_` tables). Each submission belongs to one record.
- **Key columns:**
  - `submission_id uuid` PK.
  - `tenant_id`, plus `source_id` with FK (`tenant_id`, `source_id`) to `ingestion_sources`.
  - `source_submission_id varchar(200)`, unique per tenant and source.
  - `expected_document_count`, between 1 and 100000.
  - `status`: `OPEN`, `RECEIVING`, `COMPLETE` or `INCOMPLETE`.
  - `created_at`, `last_activity_at`, `completed_at`.
  - `create_request_sha256 char(64)`, the idempotency fingerprint.
  - `record_id uuid not null`, FK (`tenant_id`, `source_id`, `record_id`) to `records`.
- **Indexes:**
  - `idx_submissions_tenant_source_status`, `idx_submissions_operations_status_activity`.
  - `idx_submissions_tenant_source_created`, `idx_submissions_tenant_source_activity`, `idx_submissions_tenant_created`.
  - `idx_submissions_record`.
- **Trigger:** `trg_submission_own_record` runs before insert. When `record_id` is null, it creates a `records` row with the submission's ID and points the submission at it.
- **Writes:**
  - `PER/ingestion/JdbcSecureIngestionRepository` inserts (`on conflict (tenant_id, source_id, source_submission_id) do nothing`) and updates status and activity.
  - `PER/fields/PlatformRecordValues.store` sets `record_id` when intake finds the record that the identifiers name.
- **Reads:** `JdbcSecureIngestionRepository`, `JdbcBusinessRecordRepository`, `JdbcAccessRequestRepository`, `JdbcEraseRepository`, `JdbcIntakeReportRepository`, `JdbcOperationalRepository`, `JdbcRestrictionsRepository`, `JdbcSensitivityReportRepository`, `JdbcSourceOperationalQueryRepository`, `PlatformRecordValues`, `CaseFieldSql` and `PrimaryIdentifierSql`.
- **Retention/erase:** Never deleted.

### `submission_expected_documents`

- **Changesets:** 001 creates it. 003 replaces the received-document FK with one that must stay in the same submission.
- **Purpose:** The manifest of a submission: one slot for each document the sender said it would send, and whether that document has arrived.
- **Key columns:**
  - `expected_document_id uuid` PK.
  - FK (`tenant_id`, `submission_id`) to `submissions`.
  - `source_document_id`, unique per submission.
  - `state` is `EXPECTED` or `RECEIVED`.
  - `received_document_id`, FK `fk_expected_received_document` (`tenant_id`, `submission_id`, `received_document_id`) to `documents`. It stays null when a duplicate fills the slot (see `document_duplicate_receipts`).
- **Index:** `idx_expected_documents_submission_state`.
- **Writes:** `JdbcSecureIngestionRepository`.
- **Reads:** `JdbcSecureIngestionRepository`, `JdbcBusinessRecordRepository`.
- **Retention/erase:** Never deleted.

### `documents`

- **Changesets:**
  - 001 creates it.
  - 003 adds FK `fk_document_submission_source`.
  - 005 adds size, availability and processing columns and checks.
  - 007 and 008 widen `documents_status_check`.
  - 008 adds `retention_delete_started_at`, `deletion_reason` and `ck_documents_expired_deleted_tombstone`.
  - 021 adds `page_count`. 023 adds `sensitivity_level`.
  - 053 adds `retention_previous_status`.
  - 006, 008, 009, 010 and 031 add indexes.
- **Purpose:** One stored PDF and its state. The file itself is encrypted in a storage volume (see `document_storage_refs` and `document_crypto_metadata`). After erase or retention deletion the row stays as a tombstone.
- **Key columns:**
  - `document_id uuid` PK.
  - `tenant_id`, `submission_id`, `source_id`, with FK (`tenant_id`, `submission_id`, `source_id`) to `submissions`.
  - Delivery identity, at least one required (`ck_document_receipt_identity`):
    - `source_document_id`, unique per tenant, source and submission (`uq_document_source_identity`).
    - `producer_idempotency_key`, unique the same way (`uq_document_retry_identity`).
  - `original_filename varchar(500)`, `media_type`.
  - `content_sha256 char(64)` (lower-case hex) and `content_size_bytes`. Both are required once the status is past `RECEIVING`.
  - `status`: `RECEIVING`, `RECEIVED`, `PROCESSING`, `AVAILABLE`, `REDACTION_PROCESSING`, `RETENTION_DELETING`, `PROCESSING_FAILED` or `EXPIRED_DELETED`.
  - `retention_days_snapshot`, `ingested_at`, `expires_at`, `available_at`.
  - `processing_attempt_count`, `processing_error_code`.
  - `deleted_at` and `deletion_reason`, both required when the status is `EXPIRED_DELETED`.
  - `retention_delete_started_at`.
  - `retention_previous_status varchar(40)`: the status before retention claimed the document (task 0107). Null for claims made before 053 and once the document is erased.
  - `page_count`, null or greater than 0. It is never backfilled.
  - `sensitivity_level text`: `STANDARD`, `CONFIDENTIAL` or `HIGHLY_CONFIDENTIAL`; default `STANDARD`.
- **Indexes:**
  - `idx_documents_submission_status`, `idx_documents_fingerprint`, `idx_documents_submission_ingested`, `idx_documents_source_content`.
  - `idx_documents_business_record_available`, `idx_documents_operations_status_time`, `idx_documents_tenant_ingested`.
  - `idx_documents_retention_due`, partial on the statuses the cleanup looks at.
  - `idx_documents_retention_transition_started`, partial where the status is `RETENTION_DELETING`.
- **Writes:**
  - `JdbcSecureIngestionRepository`: insert and the receipt states, including `page_count`.
  - `JdbcDocumentRedactionRepository`: redaction states and the new checksum and size.
  - `JdbcRetentionRepository.claimDueDocument`: sets `RETENTION_DELETING` and keeps the earlier status in `retention_previous_status` (a re-claim keeps the first one).
  - `JdbcRetentionRepository.releaseRefusedClaim`: when the erase log refuses the erase, puts the status back from `retention_previous_status` (only when it is not null; older claims stay `RETENTION_DELETING`).
  - `JdbcEraseRepository.eraseContent`: sets `EXPIRED_DELETED`, `deleted_at` and `deletion_reason`, and clears `retention_previous_status`.
  - `JdbcAccessRequestRepository`: `sensitivity_level`.
- **Reads:** Most repositories, including `JdbcBusinessRecordRepository`, `JdbcQuarantineRepository`, `JdbcLegalHoldRepository`, `JdbcHeldRedactionRepository`, `JdbcIntakeReportRepository`, `JdbcStorageReportRepository`, `JdbcSensitivityReportRepository`, `JdbcRestrictionsRepository`, `JdbcOperationalRepository`, `JdbcSourceOperationalQueryRepository` and `PlatformRecordValues`. `WEB/licensing/UsageJob` sums `content_size_bytes` of `AVAILABLE` documents.
- **Retention/erase:**
  - The row is never deleted.
  - **Retention:** `JdbcRetentionRepository` finds due documents. Due means `expires_at <= now` and a status in (`RECEIVED`, `PROCESSING`, `AVAILABLE`, `PROCESSING_FAILED`, `RETENTION_DELETING`). A document is skipped when it has an active legal hold, an active quarantine, or an open filter incident that blocks it (`JdbcRetentionRepository.ACTIVE_HOLD`). A claim stuck in `RETENTION_DELETING` for more than 10 minutes can be claimed again.
  - **Erase:** `JdbcEraseRepository.eraseContent` deletes the document's `document_redaction_operations`, `document_crypto_metadata` and `document_storage_refs` rows, marks the document `EXPIRED_DELETED`, then deletes its `document_redaction_history` rows (allowed only after the status change). The caller is `WEB/erase/DocumentContent`.

### `document_storage_refs`

- **Changesets:** 001 creates it. 004 adds FK `fk_document_storage_volume`. 005 makes `storage_volume_id` required and adds the `integrity_value` hex check.
- **Purpose:** Where a document's encrypted file is kept.
- **Key columns:**
  - `document_id uuid` PK, with FK (`tenant_id`, `document_id`) to `documents`.
  - `provider_id`, `storage_volume_id` (FK to `storage_volumes`), `object_key varchar(700)`. The triple (`tenant_id`, `provider_id`, `object_key`) is unique.
  - `encrypted_size_bytes`, `integrity_value` (SHA-256 hex).
- **Writes:** `JdbcSecureIngestionRepository` (insert), `JdbcDocumentRedactionRepository` (switches to the new object), `JdbcEraseRepository` (delete).
- **Reads:** The same three.
- **Retention/erase:** The row is deleted when the content is erased.

### `document_crypto_metadata`

- **Changesets:** 001 creates it. 047 adds `object_version` and its trigger.
- **Purpose:** How a document's file is encrypted: the crypto profile and the protected data key reference (wrapped by the Vault key service).
- **Key columns:**
  - `document_id uuid` PK, with FK to `documents`.
  - `crypto_profile`, `crypto_version`, `key_provider_id`.
  - `protected_data_key_reference varchar(700)`, `key_provider_version`.
  - `object_version integer`, default 1 and greater than 0.
- **Trigger:** `trg_document_object_version` runs before update. It calls `document_object_version_only_rises()`, which raises SQLSTATE 23514 when `object_version` would go down.
- **Writes:** `JdbcSecureIngestionRepository` (insert), `JdbcDocumentRedactionRepository` (new key and `object_version`), `JdbcEraseRepository` (delete).
- **Reads:** The same three.
- **Retention/erase:** The row is deleted when the content is erased. That forgets the data key.

### `audit_events`

- **Changesets:** 001 creates it. 009, 018 and 031 add indexes. 020 adds `actor_display_name`. 037 makes it append-only.
- **Purpose:** The audit trail: one row per action, refusal or failure.
- **Key columns:**
  - `audit_event_id uuid` PK; `tenant_id` FK to `tenants`.
  - `actor_type`, `actor_id varchar(300)`, `actor_display_name` (nullable, never backfilled).
  - `action varchar(120)`, `target_type`, `target_id`, `occurred_at`, `correlation_id`.
  - `outcome`: `SUCCESS`, `DENIED` or `FAILED`.
  - `safe_details jsonb`.
- **Indexes:**
  - `idx_audit_events_tenant_time`, `idx_audit_events_target`.
  - `idx_audit_events_tenant_action_time`, `idx_audit_events_tenant_outcome_time`.
  - `idx_audit_events_tenant_actor_action_time` (Recently viewed).
  - `idx_audit_events_redaction_old_sha`, an expression index on `safe_details ->> 'oldContentSha256'` where the action is `DOCUMENT_PERMANENTLY_REDACTED`.
- **Triggers:** `trg_audit_events_append_only` (before update or delete) and `trg_audit_events_no_truncate` call `sdv_refuse_append_only_change()`, which raises `SDV-AUD-017` with SQLSTATE `insufficient_privilege`. 037 also revokes UPDATE, DELETE and TRUNCATE from PUBLIC and from every grantee except the table owner.
- **Writes:**
  - `PER/foundation/JdbcFoundationRepository` (`AuditEventPort.append`). Every service writes through this port, including `WEB/licensing/UsageExports`.
  - `PER/business/JdbcPageViewAuditRepository` (preview and page events, written only once).
- **Reads:**
  - `JdbcOperationalRepository` (`AuditQueryPort`: audit search).
  - `JdbcDocumentActionRepository` (document activity), `JdbcBusinessRecordRepository`, `JdbcPageViewAuditRepository`.
  - `JdbcActivityReportRepository`, `JdbcIntakeReportRepository`, `JdbcSensitivityReportRepository`.
  - `JdbcQuarantineRepository` (exposure), `JdbcSecureIngestionRepository` (old checksum lookup), `JdbcEraseRepository.audited`.
  - `UsageExports.lastAudited`.
- **Retention/erase:** Kept forever. The triggers refuse every change and every removal, for the owner too.

### `storage_volumes`

- **Changesets:** 004.
- **Purpose:** An entity's local storage locations for encrypted files, with their state and fill thresholds.
- **Key columns:**
  - `volume_id uuid` PK; `tenant_id` FK; unique (`tenant_id`, `volume_id`).
  - `provider_id` and `root_path varchar(1200)`; the pair is unique across all entities.
  - `state`: `ACTIVE`, `READ_ONLY`, `OFFLINE` or `DRAINING`.
  - `priority`, `warning_percent` and `stop_write_percent`, with stop greater than warning.
- **Index:** `idx_storage_volumes_tenant_state_priority`.
- **Writes and reads:** `JdbcSecureIngestionRepository` (`StorageVolumeRepository`).
- **Retention/erase:** Never deleted.

### `document_redaction_operations`

- **Changesets:** 007 creates it. 010 adds `recovery_claimed_at` and `recovery_claim_token`, which must be set together. 043 adds `access_request_id` (FK to `held_redactions`).
- **Purpose:** The staged state of a permanent corrective redaction, so a crash can be recovered. It holds the old and the new file locations, keys and checksums. Only one is allowed per document.
- **Key columns:**
  - `operation_id uuid` PK; unique (`tenant_id`, `document_id`).
  - `actor_id`, `request_sha256`, `reason varchar(1000)`, `regions_json jsonb`.
  - The `old_*` columns and the `new_*` columns (provider, volume FK, object key, sizes, checksums, crypto). (`tenant_id`, `new_provider_id`, `new_object_key`) is unique.
  - `created_at`.
- **Indexes:** `idx_document_redaction_operations_created`, `idx_document_redaction_recovery_due`.
- **Writes:** `JdbcDocumentRedactionRepository`: insert, recovery claims, and delete when the redaction finishes. `JdbcEraseRepository` deletes it on erase.
- **Reads:** `JdbcDocumentRedactionRepository`, `JdbcOperationalRepository` (stuck `REDACTION_PROCESSING` documents).
- **Retention/erase:** Deleted when the redaction completes or the content is erased. When it completes, `CorrectiveRedactionService.finalizeTransaction` first copies the reason, regions, who and when into `document_redaction_history` in the same transaction.

### `tenant_role_capability_overrides`

- **Changesets:** 011.
- **Purpose:** Per-entity on/off settings for configurable document capabilities of a role.
- **Key columns:**
  - PK (`tenant_id`, `role_name`, `capability`).
  - `enabled boolean`, `updated_by`, `updated_at`.
- **Writes and reads:** `PER/business/JdbcDocumentActionRepository` (`RoleCapabilityPolicyPort`). `replaceOverrides` deletes the role's rows and inserts the new ones. Callers: `CapabilityPolicyService` in `sdv-security`, `RoleCapabilityAdminController`.
- **Retention/erase:** Replaced as a whole; there is no history.

### `document_tags`

- **Changesets:** 011.
- **Purpose:** Free tags that people add to a document.
- **Key columns:**
  - `tag_id uuid` PK; FK (`tenant_id`, `document_id`) to `documents`.
  - `tag_value varchar(80)`, unique per document.
  - `created_by`, `created_at`.
- **Index:** `idx_document_tags_document`.
- **Writes and reads:** `JdbcDocumentActionRepository` (`DocumentTagRepository`): insert `on conflict do nothing`, which tells whether the tag was new (task 0107: an existing tag writes no `DOCUMENT_TAG_ADDED`), and read. Service: `DocumentActionService`.
- **Retention/erase:** No code deletes tags, not even when the document is erased.

### `document_comments`

- **Changesets:** 012.
- **Purpose:** Viewer comments on a document. The changeset comment calls them append-only.
- **Key columns:**
  - `comment_id uuid` PK; FK (`tenant_id`, `document_id`) to `documents`.
  - `comment_text varchar(2000)`, `created_by`, `created_at`.
- **Index:** `idx_document_comments_document`.
- **Writes and reads:** `PER/business/JdbcDocumentCommentRepository`. Service: `DocumentActionService`.
- **Retention/erase:** No update or delete in code, and no trigger enforces that. Comments are kept after the document is erased.

### `retention_policy_versions`

- **Changesets:** 013 creates it and fills it from `RETENTION_POLICY_UPDATED` audit events. 022 adds `created_by_display_name`.
- **Purpose:** The named, versioned history of an entity's keeping rule. The current version is the one with `effective_until` null.
- **Key columns:**
  - `policy_version_id uuid` PK; `tenant_id` FK.
  - `version`, unique per tenant.
  - `policy_name`, `description`, `retention_days` (null means keep forever).
  - `effective_from`, `effective_until`.
  - `created_by`, `created_at`.
- **Indexes:** `uq_retention_policy_current` (one current version per tenant), `idx_retention_policy_history`.
- **Writes:**
  - `JdbcRetentionRepository`: ends the current version and inserts the next. `RetentionPolicyService.update` first checks, in the same transaction, that the current version is the one the person read (`expectedVersion`), else `SDV-RET-004`; two at once fail on the unique (`tenant_id`, `version`), also answered `SDV-RET-004` (task 0107).
  - `JdbcFoundationRepository.INITIAL_RETENTION_POLICY`: the first version for a new entity.
- **Reads:** `JdbcRetentionRepository`, `JdbcStorageReportRepository`, `JdbcFoundationRepository`.
- **Retention/erase:** History is kept. Existing documents keep their `expires_at` snapshot.

### `records`

- **Changesets:** 048.
- **Purpose:** A record: the group of a sending system's submissions that share their identifier values (for example a contract or a patient file). Field values are in platform-core's `fld_` tables, keyed by `record_id`.
- **Key columns:**
  - `record_id uuid` PK; `tenant_id` FK; FK (`tenant_id`, `source_id`) to `ingestion_sources`.
  - Unique `uq_records_scope` (`tenant_id`, `source_id`, `record_id`). `submissions`, `record_sensitivity_levels`, `access_requests` and `sensitivity_level_changes` point at it.
  - `created_at`.
- **Writes:**
  - Trigger `trg_submission_own_record` inserts a row for each new submission.
  - `PlatformRecordValues.store` deletes the submission's own record when it joins an existing one.
- **Reads:** `PlatformRecordValues` (row lock `for no key update`), `JdbcEraseRepository` (`findRecordsToErase`, `lockRecordToErase`).
- **Retention/erase:** The row stays. The record's field values are erased through platform-core's erase log when every document of the record is `EXPIRED_DELETED` and no delivery is still open (`JdbcEraseRepository.WITHOUT_DOCUMENTS`). `PlatformRecordValues.held` refuses while any document of the record is on hold or quarantined.

### `record_sensitivity_levels`

- **Changesets:** 024 creates it. 042 adds `idx_record_levels_restricted`. 048 replaces `record_key` and `record_key_sha256` with `record_id`.
- **Purpose:** A sensitivity level for a whole record. A document's effective level is the higher of its own level and its record's.
- **Key columns:**
  - `record_level_id uuid` PK.
  - `tenant_id`, `source_id`, `record_id`; unique `uq_record_levels_record`, FK `fk_record_levels_record`.
  - `sensitivity_level` (three values), `reason`.
  - `set_by` (`SOURCE` or a person), `set_at` (when the current level was set; task 0131: a raise or lowering moves it), `updated_at`.
  - FK `fk_record_sensitivity_levels_source`.
- **Writes:** `PER/business/JdbcRecordSensitivityRepository`: insert `on conflict (tenant_id, source_id, record_id) do nothing`, and update.
- **Reads:** `JdbcRecordSensitivityRepository`, `JdbcBusinessRecordRepository`, `JdbcRestrictionsRepository`, `JdbcSensitivityReportRepository`.
- **Retention/erase:** Never deleted. Its history is in `sensitivity_level_changes` and `audit_events`.

### `role_conflict_problems`

- **Changesets:** 025. It survived the 035 drops.
- **Purpose:** Sign-ins whose roles may never be held together (separation of duties). The Tenant IT Admin reads them.
- **Key columns:**
  - `problem_id uuid` PK; `tenant_id` FK.
  - `subject`, `display_name`.
  - `resolved_from`: `LOGIN_GROUPS` or `LOCAL_SIGN_IN`.
  - `held_roles`, `withheld_roles`, `broken_rules`.
  - `first_seen_at`, `last_seen_at`, `occurrences`.
  - Unique (`tenant_id`, `subject`, `resolved_from`, `held_roles`).
- **Index:** `idx_role_conflict_problems_tenant_seen`.
- **Writes:** `PER/business/JdbcRoleGovernanceRepository`: `recordRoleConflict` inserts or updates; `endRoleConflicts` deletes a person's rows when the conflict is gone.
- **Reads:** `JdbcRoleGovernanceRepository.findRoleConflicts`.
- **Retention/erase:** Rows are deleted when the person signs in without the conflict.

### `legal_holds`

- **Changesets:** 026 creates it. 027 adds `placed_by_display_name` and `released_by_display_name`. 044 adds a reference from `access_requests.hold_id`.
- **Purpose:** A legal hold on one document. While the hold is active (`released_at` null), the retention cleanup and erase leave the document alone.
- **Key columns:**
  - `hold_id uuid` PK; FK (`tenant_id`, `document_id`) to `documents`.
  - `reason`: 3 to 500 characters, already trimmed.
  - `placed_by`, `placed_at`.
  - `released_by` and `released_at`: both or neither, never before the hold was placed.
- **Indexes:** `uq_legal_holds_active` (one active hold per document), `idx_legal_holds_tenant_active`.
- **Writes:** `PER/legalhold/JdbcLegalHoldRepository` (insert; release by update).
- **Reads:** `JdbcLegalHoldRepository` (task 0118: `findActive` pages by keyset on (`placed_at` desc, `hold_id`) through `idx_legal_holds_tenant_active`; `countActive` through `uq_legal_holds_active`), `JdbcRetentionRepository.ACTIVE_HOLD`, `JdbcEraseRepository.kept`, `JdbcHeldRedactionRepository`, `JdbcRestrictionsRepository`, `JdbcSensitivityReportRepository`, `JdbcStorageReportRepository`, `PlatformRecordValues.held`.
- **Retention/erase:** Never deleted. A released hold stays as history.

### `access_requests`

- **Changesets:** 027 creates it. 043 adds `REDACT_HELD`. 044 adds `hold_id` and `RELEASE_HOLD`. 048 replaces the record key with `record_id`. 050 adds `link_request_id`. 056 adds `decline_reason`.
- **Purpose:** Requests that another person must approve:
  - a one-time print or download of a Highly Confidential document;
  - lowering a document's or a record's level;
  - redacting a held document;
  - releasing a legal hold.
- **Key columns:**
  - `request_id uuid` PK; `tenant_id`.
  - `kind`: `PRINT`, `DOWNLOAD`, `LOWER_LEVEL`, `LOWER_RECORD_LEVEL`, `REDACT_HELD` or `RELEASE_HOLD`.
  - The target, by kind (`ck_access_requests_target`):
    - `LOWER_RECORD_LEVEL` names `source_id` and `record_id` (FK `fk_access_requests_record`).
    - Every other kind names `document_id` (FK to `documents`).
  - `requested_level`, only for the two lowering kinds.
  - `hold_id`, FK to `legal_holds`. It is set if and only if the kind is `RELEASE_HOLD`.
  - `reason`: 3 to 500 characters, trimmed.
  - `requested_by`, `requested_by_display_name`, `requested_at`.
  - `status`: `PENDING`, `APPROVED`, `DECLINED`, `USED` or `EXPIRED`.
  - `decided_by`, `decided_by_display_name`, `decided_at`. Nobody may decide their own request (`ck_access_requests_not_own`).
  - `expires_at`.
  - `used_at`, only for `PRINT` and `DOWNLOAD`, only after approval.
  - `link_request_id`, the one-click approval link's request in platform-core notifications.
  - `decline_reason`: the Business Admin's reason, 3 to 500 characters, trimmed, only on a `DECLINED` row (`ck_access_requests_decline_reason`); null for declines before 056. Shown to the requester; the audit records only that one was given.
- **Indexes:** `idx_access_requests_pending`, `idx_access_requests_grants`, `idx_access_requests_requester`, `uq_access_requests_pending_document`, `uq_access_requests_pending_record`, `uq_access_requests_link_request`.
- **Writes:** `PER/approvals/JdbcAccessRequestRepository`.
- **Reads:** `JdbcAccessRequestRepository`, `JdbcHeldRedactionRepository`, `JdbcRestrictionsRepository`, `JdbcSensitivityReportRepository`.
- **Retention/erase:** Never deleted. Pending requests move to `EXPIRED`.

### `sensitivity_level_changes`

- **Changesets:** 028 creates it. 042 adds `idx_level_changes_recent`. 048 replaces the record key with `record_id` and rebuilds `idx_level_changes_record`.
- **Purpose:** The history of level raises and approved lowerings, with their free-text reasons. The reasons are kept here, not in the audit trail.
- **Key columns:**
  - `change_id uuid` PK; `tenant_id`.
  - `scope`: `DOCUMENT` (names `document_id`) or `RECORD` (names `source_id` and `record_id`).
  - `direction`: `RAISED` or `LOWERED`.
  - `from_level` (null only for a record's first raise), `to_level`.
  - `reason`, 3 to 500 characters.
  - `changed_by`, `changed_by_display_name`, `changed_at`.
  - `access_request_id`, FK to `access_requests`. It is set if and only if the direction is `LOWERED`.
- **Indexes:** `idx_level_changes_document`, `idx_level_changes_record`, `idx_level_changes_recent`.
- **Writes:** `JdbcAccessRequestRepository` (insert only).
- **Reads:** `JdbcAccessRequestRepository`, `JdbcRestrictionsRepository`.
- **Retention/erase:** Insert only in code. Never deleted.

### `document_duplicate_receipts`

- **Changesets:** 029.
- **Purpose:** An exact duplicate (same SHA-256 checksum, same source and record) that arrived in a new delivery. No second copy is stored; this row records the arrival.
- **Key columns:**
  - `duplicate_id uuid` PK.
  - FK (`tenant_id`, `submission_id`, `source_id`) to `submissions`.
  - `source_document_id` or `producer_idempotency_key`, exactly one.
  - `existing_document_id`, FK to `documents`.
  - `content_sha256`, `content_size_bytes`.
  - `sent_level`; `level_outcome` is `RAISED` or `KEPT`.
  - `received_at`.
- **Indexes:** `uq_duplicate_receipts_source_document`, `uq_duplicate_receipts_idempotency`, `idx_duplicate_receipts_received`, `idx_duplicate_receipts_submission`.
- **Writes:** `JdbcSecureIngestionRepository`.
- **Reads:** `JdbcSecureIngestionRepository`, `JdbcIntakeReportRepository`, `JdbcOperationalRepository`.
- **Retention/erase:** Never deleted.

### `access_request_reads`

- **Changesets:** 058 creates it (task 0125).
- **Purpose:** what each requester marked read about their own access requests, so every device shows the same (before, each browser kept it).
- **Key columns:** `tenant_id` (FK `tenants`), `subject` (the person, as `access_requests.requested_by`; not blank, `ck_access_request_reads_subject`), `request_id` (FK `access_requests`, `on delete cascade`), `read_state` (`APPROVED`, `DECLINED`, `EXPIRED` or `EXPIRING`, `ck_access_request_reads_state`), `read_at`. PK `(tenant_id, subject, request_id)`. IDs, state codes and times only, never text.
- **Indexes:** `idx_access_request_reads_request` (the cascade).
- **Writes:** `PER/approvals/JdbcRequestReadStateRepository` (`start`: the first read, every decision there; `markRead`: upsert, a later state replaces the earlier). The service checks that each request is the person's own in this entity (`findOwn`).
- **Reads:** `JdbcRequestReadStateRepository.findReads`, one person's only.
- **Retention/erase:** goes with its request (requests are never deleted today).

### `access_request_notice_marks`

- **Changesets:** 058 creates it (task 0125).
- **Purpose:** one row per requester: up to which decision time the pop-up has told them, and when Vero first read their state.
- **Key columns:** `tenant_id` (FK `tenants`), `subject` (not blank), `noticed_up_to` (null while nothing was decided; only moves forward, never past the server's now), `created_at`. PK `(tenant_id, subject)`.
- **Writes:** `JdbcRequestReadStateRepository` (`start`, in the same statement as the first reads; `noticedUpTo`: `greatest`).
- **Reads:** `JdbcRequestReadStateRepository.findMark`.
- **Retention/erase:** kept; no personal text (the subject is the sign-in ID, as in `access_requests`).

### `steward_notices`

- **Changesets:** 032. It also creates notices for earlier `DOCUMENT_UNCORRECTED_COPY_RECEIVED` events.
- **Purpose:** A notice to the record's stewards that an uncorrected copy of a corrected document was sent again (nothing was stored). Each steward sees it until they mark it read.
- **Key columns:**
  - `notice_id uuid` PK; `tenant_id`.
  - `kind`, only `UNCORRECTED_COPY_RECEIVED`.
  - `source_id`, `record_identifier`, `record_identifier_label`.
  - `audit_event_id`, FK to `audit_events`, unique.
  - `created_at`.
  - `read_by jsonb`, an object mapping each subject to the time they read it.
- **Index:** `idx_steward_notices_tenant_created`.
- **Writes:** `JdbcSecureIngestionRepository` (insert), `PER/reports/JdbcStewardNoticeRepository.markRead` (updates `read_by`).
- **Reads:** `JdbcStewardNoticeRepository` (`findUnread`, `countUnread`, `findExisting`).
- **Retention/erase:** Never deleted.

### `unidentified_intake_attempts`

- **Changesets:** 033 creates it. 034 adds `attempt_count`, `last_seen_at` and the unique index for one row per minute.
- **Purpose:** Intake calls that failed before Vero knew the sending system (for example a failed sign-in on an intake address). Shown in Problems.
- **Key columns:**
  - `attempt_id uuid` PK.
  - `tenant_id`, nullable FK.
  - `occurred_at`, `last_seen_at`, `attempt_count`.
  - `caller_address varchar(64)`, `method`, `address` (IDs blanked out).
  - `status` (400 to 599), `code`, `reference`.
- **Indexes:** `idx_unidentified_intake_attempts_time`, `idx_unidentified_intake_attempts_tenant_time`, `uq_unidentified_intake_attempts_minute` (an expression index per key and UTC minute).
- **Writes and reads:** `PER/reports/JdbcUnidentifiedIntakeAttemptRepository`: insert `on conflict do update`, and delete.
- **Retention/erase:** Rows older than 30 days (`UnidentifiedIntakeAttemptRepository.KEEP_DAYS = 30`) are deleted whenever a new row is written.

### `quarantine_incidents`

- **Changesets:** 036 creates it. 038 adds the filter, cut-off and cursor columns. 039 adds the count columns and `release_request_id` (FK to `quarantine_release_requests`).
- **Purpose:** A quarantine incident: one document, or every document matching a filter up to a cut-off. While the incident is open, only its reviewers can open its documents, and retention leaves them alone.
- **Key columns:**
  - `incident_id uuid` PK; unique (`tenant_id`, `incident_id`).
  - `name`, `reason` (3 to 500 characters).
  - `scope`: `DOCUMENT` or `FILTER`.
  - `created_by`, `created_by_display_name`, `created_at`.
  - `status`: `OPEN` or `RELEASED`; `closed_at`.
  - Filter (all or nothing, only for `FILTER`): `filter_received_from`, `filter_received_to`, `filter_source_id`, `filter_fields jsonb`, `cutoff_received_at`, `expected_count`.
  - Preparation: `prepared_count`, `prepared_at`, `cursor_received_at`, `cursor_document_id`.
  - Counts: `document_count`, `released_count`, `standard_count`, `confidential_count`, `highly_confidential_count`, the three `*_in_force` columns, `first_received_at`, `last_received_at`.
  - `release_request_id`.
- **Indexes:** `idx_quarantine_incidents_tenant`, `idx_quarantine_incidents_filter_open`, `idx_quarantine_incidents_preparing`, `idx_quarantine_incidents_releasing`.
- **Writes:** `PER/quarantine/JdbcQuarantineRepository`. The count columns are kept by triggers on `quarantined_documents`.
- **Reads:** `JdbcQuarantineRepository`, `JdbcRestrictionsRepository`. `JdbcQuarantineRepository.filterBlocked` is used by every document path and by `JdbcRetentionRepository`.
- **Retention/erase:** Never deleted.

### `quarantined_documents`

- **Changesets:** 036 creates it. 038 adds `idx_quarantined_documents_released`. 039 adds `level`, `received_at`, the paging indexes and the count triggers. 059 adds the key on `release_request_id` (task 0131).
- **Purpose:** One document in one incident. Released rows stay as history.
- **Key columns:**
  - `quarantine_id uuid` PK.
  - FK (`tenant_id`, `document_id`) to `documents`; FK (`tenant_id`, `incident_id`) to `quarantine_incidents`.
  - `quarantined_by`, `quarantined_by_display_name`, `quarantined_at`.
  - `released_by`, `released_by_display_name`, `released_at`. A release requires `release_reason`.
  - `release_request_id`. It has no foreign key.
  - `level` (null for rows written before 039, until the background job fills it), `received_at`.
- **Indexes:**
  - `uq_quarantined_documents_active` (one quarantine in force per document).
  - `idx_quarantined_documents_incident`, `idx_quarantined_documents_released`.
  - `idx_quarantined_documents_page_in_force`, `idx_quarantined_documents_page_released`.
  - `idx_quarantined_documents_document`, `idx_quarantined_documents_level_missing`.
- **Triggers:** `trg_quarantined_documents_counts_insert` (calls `sdv_quarantine_counts_on_insert()`) and `trg_quarantined_documents_counts_update` (calls `sdv_quarantine_counts()`). Both run once per statement, using transition tables, and update the incident's counts.
- **Writes:** `JdbcQuarantineRepository`: insert `on conflict (tenant_id, document_id) where released_at is null do nothing`, and release by update.
- **Reads:** `JdbcQuarantineRepository`, `JdbcRetentionRepository`, `JdbcStorageReportRepository`, `PlatformRecordValues.held`.
- **Retention/erase:** Never deleted. Because the counts trigger handles only insert and update, a delete would leave the incident's counts wrong.

### `quarantine_release_requests`

- **Changesets:** 036. 056 adds `decline_reason`.
- **Purpose:** A Steward's or Restricted Steward's request to release a whole incident, which a Business Admin decides.
- **Key columns:**
  - `request_id uuid` PK; FK (`tenant_id`, `incident_id`) to `quarantine_incidents`.
  - `reason`, 3 to 500 characters.
  - `requested_by`, `requested_by_display_name`, `requested_at`.
  - `status`: `PENDING`, `APPROVED`, `DECLINED` or `EXPIRED`.
  - `decided_by` and `decided_at`. Nobody may decide their own request.
  - `expires_at`.
  - `decline_reason`: 3 to 500 characters, trimmed, only on a `DECLINED` row (`ck_quarantine_release_requests_decline_reason`); shown to the person who asked, in the incident.
- **Indexes:** `uq_quarantine_release_requests_pending` (one pending request per incident), `idx_quarantine_release_requests_tenant`.
- **Writes and reads:** `JdbcQuarantineRepository`.
- **Retention/erase:** Never deleted.

### `audit_reports`

- **Changesets:** 037.
- **Purpose:** The register of sealed audit reports. Each row holds who made the report, the range and filters, the row count, the SHA-256 fingerprint and the CSV itself.
- **Key columns:**
  - `report_id uuid` PK; `tenant_id` FK.
  - `generated_by`, `generated_by_display_name`, `generated_at`.
  - `range_from` and `range_to`, with from before to.
  - `filters jsonb`, `row_count`, `fingerprint varchar(64)` (hex).
  - `csv bytea`, not empty.
- **Indexes:** `idx_audit_reports_tenant`, `idx_audit_reports_fingerprint`.
- **Triggers:** `trg_audit_reports_append_only` and `trg_audit_reports_no_truncate`, the same as `audit_events`. Rights are revoked the same way.

### `audit_seal_keys`

- **Changesets:** 060 (task 0133).
- **Purpose:** Each entity's audit seal key, only as the key service wrapped it; one per entity.
- **Key columns:** `key_id uuid` PK; `tenant_id` FK, unique; `wrapped_key text` (null: no key service, the chain is sealed with plain SHA-256; else 1–4000); `created_at`.
- **Triggers:** `trg_audit_seal_keys_append_only`, `trg_audit_seal_keys_no_truncate`; UPDATE, DELETE, TRUNCATE revoked.
- **Writes and reads:** `PER/audit/JdbcAuditSealKeyStore` (`insertIfNone` on conflict of `tenant_id`, `forTenant`, `byId`), through `WEB/audit/ChainSealKeys`.

### `audit_seals`

- **Changesets:** 060 (task 0133).
- **Purpose:** One seal per audit row: its number in the entity's chain and HMAC-SHA256 over the row as stored, that number and the seal before. Rows from before 060 have none.
- **Key columns:** `audit_event_id` PK, FK to `audit_events`; `tenant_id` FK; `chain_seq bigint` (≥ 1, unique with `tenant_id`, `uq_audit_seals_chain`); `key_id` FK to `audit_seal_keys`; `seal bytea` (32 bytes).
- **Triggers:** `trg_audit_seals_append_only`, `trg_audit_seals_no_truncate`; UPDATE, DELETE, TRUNCATE revoked.
- **Writes and reads:** `PER/audit/JdbcAuditChain` (insert, in the writing transaction's `beforeCommit`); `JdbcAuditChainReader` (`links`, `unsealed`, `sealsWithoutRow`); `PER/operations/JdbcOperationalRepository.findRows` (left join, for the list and the export).

### `audit_chain_heads`

- **Changesets:** 060 (task 0133).
- **Purpose:** The end of each entity's chain (last number, last seal, key); the one audit table Vero updates. The check compares it with the last seal and with the anchors outside the database.
- **Key columns:** `tenant_id` PK, FK; `last_seq` (≥ 1); `last_seal` (32 bytes); `key_id` FK; `updated_at`.
- **Writes and reads:** `PER/audit/JdbcAuditChain` (insert at the start, update with each sealing); `JdbcAuditChainReader.heads`, `head`.
- **Writes and reads:** `PER/audit/JdbcAuditReportRepository` (`insert`, `find`, `list`, `findByFingerprint`).
- **Retention/erase:** Kept forever. Change and removal are refused.

### `report_storage_counts`

- **Changesets:** 040.
- **Purpose:** The Storage and retention report's counts per entity, worked out in the background, so opening the screen never reads all the documents.
- **Key columns:**
  - `tenant_id` PK and FK.
  - `counted_at`, `took_ms`.
  - `counts jsonb`, a JSON object.
- **Writes:** `PER/reports/JdbcStorageReportRepository.keep`: insert `on conflict (tenant_id) do update`. The job is `WEB/reports/StorageReportScheduler`.
- **Reads:** `JdbcStorageReportRepository.findKept`.
- **Retention/erase:** One row per entity, overwritten each time.

### `report_activity_counts`

- **Changesets:** 041.
- **Purpose:** A closed day's activity counts by kind, roles and level, from the audit trail.
- **Key columns:**
  - `tenant_id`, `day`.
  - `kind`: `OPENED`, `PRINTED`, `DOWNLOADED`, `REFUSED_LEVEL`, `REFUSED_QUARANTINE`, `REQUESTED`, `APPROVED`, `DECLINED`, `EXPIRED`, `GRANT_USED` or `GRANT_RETURNED`.
  - `roles`, `level`, `events` (greater than 0).
  - The table has no primary key.
- **Index:** `idx_report_activity_counts_day`.
- **Writes:** `PER/reports/JdbcActivityReportRepository` deletes the day's rows, then inserts them from the audit. The job is `WEB/reports/ActivityReportScheduler`.
- **Reads:** `JdbcActivityReportRepository`.
- **Retention/erase:** Recounted per day. There is no clean-up of old days.

### `report_activity_people`

- **Changesets:** 041.
- **Purpose:** A closed day's document opens per person, by level, for the "busiest people" list.
- **Key columns:**
  - `tenant_id`, `day`, `actor_id`, `actor_name`, `roles`.
  - `standard`, `confidential`, `highly_confidential`, `level_not_recorded`, `total`. The total must equal the sum and be greater than 0.
  - The table has no primary key.
- **Index:** `idx_report_activity_people_day`.
- **Writes and reads:** `JdbcActivityReportRepository` (delete, then insert per day).
- **Retention/erase:** As `report_activity_counts`.

### `report_activity_days`

- **Changesets:** 041.
- **Purpose:** Which days have been counted, and in which time zone. When the entity's time zone changes, the days are counted again.
- **Key columns:** PK (`tenant_id`, `day`); `time_zone`, `counted_at`, `events`.
- **Writes and reads:** `JdbcActivityReportRepository`: insert `on conflict (tenant_id, day) do update`.
- **Retention/erase:** No clean-up.

### `held_redactions`

- **Changesets:** 043.
- **Purpose:** What a `REDACT_HELD` request asks to redact on a document under legal hold, and its progress. The background job applies the `APPROVED` rows.
- **Key columns:**
  - `request_id uuid` PK, FK to `access_requests`.
  - FK (`tenant_id`, `document_id`) to `documents`.
  - `regions_json jsonb`, a non-empty array.
  - `content_sha256`, the document version the request was made for.
  - `state`: `WAITING`, `APPROVED`, `APPLIED` or `FAILED`.
  - `attempts`, `claimed_at`.
  - `applied_at`, set if and only if the state is `APPLIED`.
- **Indexes:** `idx_held_redactions_approved`, `idx_held_redactions_document`.
- **Writes:** `JdbcAccessRequestRepository` (insert; set to approved). `PER/redaction/JdbcHeldRedactionRepository` (`claimApproved`, `releaseClaim`, `markApplied`, `giveUp`).
- **Reads:** The same two.
- **Retention/erase:** Never deleted.

### `sealed_originals`

- **Changesets:** 043.
- **Purpose:** The original encrypted file of a held document that was redacted. It is kept sealed until the last hold is released, then destroyed.
- **Key columns:**
  - `sealed_id uuid` PK; FK (`tenant_id`, `document_id`) to `documents`.
  - `request_id`: unique, FK to `held_redactions`, nullable.
  - Location: `provider_id`, `storage_volume_id` (FK), `object_key`; (`tenant_id`, `provider_id`, `object_key`) is unique.
  - `encrypted_size_bytes`, `integrity_value`.
  - Crypto columns. `protected_data_key_reference` is null if and only if the row is `DESTROYED`.
  - `content_sha256`, `content_size_bytes`, `sealed_at`.
  - `state`: `SEALED`, `DESTROYING` or `DESTROYED`; `destroying_at`, `destroyed_at`.
- **Indexes:** `idx_sealed_originals_document`, `idx_sealed_originals_kept`.
- **Writes:** `JdbcHeldRedactionRepository` (`insertSealed`, `startDestroying`, `markDestroyed`). Service: `SealedOriginalService`.
- **Reads:** `JdbcHeldRedactionRepository`.
- **Retention/erase:** The row stays as `DESTROYED`. The file and the data key reference are removed.

### `usage_export_anchor`

- **Changesets:** 045.
- **Purpose:** The chain anchor of the latest usage export (platform-core's `ExportAnchor`), so the next export continues from it. It covers the whole install and has no tenant column.
- **Key columns:** `sequence bigint` PK, `final_chain_value varchar(128)`, `period_to varchar(7)`, `created_at`.
- **Writes and reads:** `WEB/licensing/UsageExports`. It inserts the next anchor. When "start again" is chosen, it first deletes every row.
- **Retention/erase:** Rows grow by one per export. They are emptied only by a "start again".

### `usage_named_seats`

- **Changesets:** 046.
- **Purpose:** Who held a steward or admin role in a month, stored only as a keyed hash, for licence seat counting.
- **Key columns:**
  - PK (`tenant_id`, `month`, `person_hash`).
  - `month` matches `YYYY-MM`.
- **Index:** `idx_usage_named_seats_month`.
- **Writes and reads:** `WEB/licensing/NamedSeats`: insert `on conflict do nothing`, and delete.
- **Retention/erase:** Months before the previous month are deleted (`delete ... where month < current - 1 month`).

### `usage_active_seats`

- **Changesets:** 054 (task 0108).
- **Purpose:** Who was active in an entity lately, shared by every Vero of the database, so concurrent seats are counted across instances with each person once. A person is a keyed hash (HMAC with the customer's key, context `usage-active-seat:<entity>`, no month, so one row across midnight).
- **Key columns:**
  - PK (`tenant_id`, `person_hash`); `tenant_id` FK to `tenants`.
  - `last_seen_at`.
- **Index:** `idx_usage_active_seats_seen` (`last_seen_at`).
- **Writes:** `WEB/licensing/ActiveSeats.record` (from `UsageJob.run`, every run): upsert, a later `last_seen_at` wins (`greatest`). `ActiveSeats.deleteBefore`: rows older than an hour (`UsageJob.KEEP_ACTIVE`).
- **Reads:** `ActiveSeats.count`: people seen at or after now − 15 minutes (`SeatMeter.ACTIVE`).
- **Retention/erase:** Rows live at most about an hour. Nothing is written without a key service (each Vero then counts only its own people).

### `it_look_grants`

- **Changesets:** 055 (task 0110b).
- **Purpose:** "Let IT look": someone who can open a document lets one named IT Admin read it, read-only, for 15, 30 or 60 minutes, with a ticket reference or reason. Never Highly Confidential (the service checks at the grant and at every opening).
- **Key columns:**
  - PK `grant_id`; `tenant_id` FK to `tenants`; `document_id` (no FK: an erased document leaves its grants, which then can't be opened).
  - `granted_by`, `granted_by_name`, `granted_to` (a user ID, pattern `^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`), `reason` (3–200, trimmed), `minutes` (15, 30 or 60).
  - `granted_at`, `expires_at` (= `granted_at` + `minutes`, checked), `first_opened_at`, `ended_at`, `ended_by`, `end_reason` (`ENDED_BY_GRANTER`, `EXPIRED`).
  - Checks: `ck_it_look_not_self` (never to oneself), `ck_it_look_expires`, `ck_it_look_ended`, `ck_it_look_opened`.
- **Indexes:** `ix_it_look_open` (`tenant_id`, `granted_to`, `expires_at`) where not ended; `ix_it_look_granted_by` (`tenant_id`, `granted_by`, `granted_at desc`); `ix_it_look_due` (`expires_at`) where not ended.
- **Writes:** `PER/grants/JdbcItLookRepository` insert (`ItLookService.grant`), `markOpened` (first opening only), `end` (`ItLookService.end` by the granter, `expireDue` by time).
- **Reads:** `find`, `findOpen`, `grantedBy`, `grantedTo` (last 30 days, max 100), `due` (the sweep, 100 at a time).
- **Retention/erase:** Kept (small; the audit trail holds the same facts). Not part of a document erase.

### `support_sessions`

- **Changesets:** 055 (task 0110b).
- **Purpose:** The entity's IT Admin lets Platform Operations in for at most 4 hours, with a reason. Only while one is open does `PLATFORM_OPERATIONS_ADMIN` give anything in the entity.
- **Key columns:**
  - PK `session_id`; `tenant_id` FK to `tenants`.
  - `granted_by`, `granted_by_name`, `reason` (3–500, trimmed), `started_at`, `expires_at` (after the start, at most 4 hours later: `ck_support_session_length`).
  - `ended_at`, `ended_by`, `ended_by_name`, `end_reason` (`ENDED_BY_IT`, `EXPIRED`, and since changeset 057 (task 0118, Q-17) `ENDED_BY_SUPPORT` when Platform Operations ended it; `ck_support_session_end_reason`, which replaced 055's unnamed check; `ck_support_session_ended`), with `ended_by` whoever ended it.
- **Indexes:** `ux_support_session_open` (`tenant_id`) unique where not ended (one open session per entity); `ix_support_session_recent` (`tenant_id`, `started_at desc`); `ix_support_session_due` (`expires_at`) where not ended.
- **Writes:** `PER/grants/JdbcSupportSessionRepository` insert and `end` (`SupportSessionService.grant`, `end`, `expireDue`; a session past its time and not yet swept is ended before a new one).
- **Reads:** `lockUnended` (`for update`), `findOpen` (every capability check of Platform Operations, via `SupportSessionGate.open`), `recent` (max 50), `due`.
- **Retention/erase:** Kept (small; the audit trail holds the same facts).

### `notification_recipients`

- **Changesets:** 049.
- **Purpose:** The e-mail recipient lists that admins keep for each role: per entity, or for the whole customer for `IT_ADMIN`. Addresses are kept here and nowhere else.
- **Key columns:**
  - `recipient_id uuid` PK.
  - `customer_id text`, 1 to 128 characters, trimmed.
  - `entity_id`, FK to `tenants`. It is null if and only if the role is `IT_ADMIN`.
  - `role`: `BUSINESS_USER`, `DOCUMENT_STEWARD`, `RESTRICTED_STEWARD`, `BUSINESS_ADMIN` or `IT_ADMIN`.
  - `user_id` (pattern check), `email` (3 to 254 characters, simple pattern).
  - `added_by`, `added_at`.
- **Indexes:** `uq_notification_recipients`, `ix_notification_recipients_user`.
- **Writes and reads:** `PER/notifications/JdbcNotificationRecipientRepository` (`list`, `holders`, `person`, `insert`, `delete`).
- **Retention/erase:** Deleted by an admin, or when a sign-in shows the person no longer has the role (see `role_holders`).

### `role_holders`

- **Changesets:** 051.
- **Purpose:** Which list role each person held in each entity at their last sign-in. A role's recipient list accepts only people who are here with that role.
- **Key columns:**
  - PK (`entity_id`, `user_id`, `role`).
  - `entity_id`, FK to `tenants`.
  - `customer_id`, `role` (the same five values), `seen_at`.
- **Index:** `ix_role_holders_customer`.
- **Writes:** `PER/notifications/JdbcRoleHolderRepository.replace`. On each sign-in it deletes the roles the person no longer has and upserts the current ones.
- **Reads:** `JdbcRoleHolderRepository` (`roles`, `holders`).
- **Retention/erase:** Each sign-in replaces the person's rows.

### `first_start_attempts`

- **Changesets:** 052.
- **Purpose:** Refused attempts on the first-start screen, made before any entity is active. They are copied into the first entity's audit as `FIRST_START_REFUSED` when it is activated, and the table is emptied in the same transaction.
- **Key columns:**
  - `attempt_id uuid` PK.
  - `attempted_at`, `user_id`, `display_name`, `slot_id`.
  - `result_code`, matching `^[A-Z_]{1,60}$`.
- **Index:** `ix_first_start_attempts_time`.
- **Triggers:**
  - `trg_first_start_attempts_append_only` (before update) and `trg_first_start_attempts_no_truncate` call `sdv_refuse_append_only_change()`.
  - `trg_first_start_attempts_kept` (before delete) calls `sdv_first_start_attempts_kept()`. It raises `SDV-AUD-017` while no `idn_entity` row is `ACTIVE`.
- **Writes and reads:** `WEB/admin/JdbcFirstStartAttempts` (`add`; `takeAll` is a `delete ... returning`). Caller: `WEB/admin/FirstStart`.
- **Retention/erase:** Kept until the first activation, then moved to the audit trail.

### `document_redaction_history`

- **Changesets:** 053 (task 0107).
- **Purpose:** The permanent record of each finished permanent redaction: who, when, why and which regions. The pending row in `document_redaction_operations` is deleted when the redaction finishes; this row is written in the same transaction. The audit event `DOCUMENT_PERMANENTLY_REDACTED` carries no free text and points at `operation_id`.
- **Key columns:**
  - `operation_id uuid` PK (the operation's id).
  - `tenant_id`; FK (`tenant_id`, `document_id`) to `documents`.
  - `actor_id`, `reason varchar(1000)`, `regions_json jsonb`, `request_sha256` (lower-case hex), `access_request_id` (null unless a held redaction), `completed_at`.
- **Index:** `idx_document_redaction_history_document` (`tenant_id`, `document_id`, `completed_at`).
- **Triggers:**
  - `trg_document_redaction_history_append_only` (before update) and `trg_document_redaction_history_no_truncate` call `sdv_refuse_append_only_change()`.
  - `trg_document_redaction_history_kept` (before delete) calls `sdv_redaction_history_kept()`. It raises `SDV-AUD-017` unless the document's status is `EXPIRED_DELETED`.
  - `update, delete, truncate` are revoked from `public`. The app user keeps them through the install's default privileges; the triggers refuse what is not allowed.
- **Writes:** `JdbcDocumentRedactionRepository.insertHistory` (caller `CorrectiveRedactionService.finalizeTransaction`). `JdbcEraseRepository.eraseContent` deletes the document's rows after marking it `EXPIRED_DELETED`.
- **Reads:** `JdbcBusinessRecordRepository.findAvailableDocuments`: the record's document list marks a document "redacted" when it has a history row (task 0107; it read the pending row before, which is deleted on success, so the mark never showed). No screen shows a redaction's reason; it is there for support and audits (`psql`).
- **Retention/erase:** Kept as long as the document's content; removed when the content is erased.

### Dropped tables (no code found)

No Java code under `backend/*/src/main/java` uses these tables.

| Table | Created | Dropped | Replaced by |
|---|---|---|---|
| `metadata_field_definitions` | 001 (003 adds unique keys) | 048 | platform-core `fld_field_definition` |
| `business_metadata_values` | 001 (003 adds `source_id`) | 048 | platform-core `fld_` value tables |
| `metadata_field_display_order` | 017 | 048 | platform-core field settings |
| `record_title_fields` | 019 | 048 | platform-core field settings |
| `enterprise_identity_connections` | 014 (015, 016) | 035 | platform-core `idn_login_connection` |
| `enterprise_identity_connection_history` | 014 | 035 | platform-core `idn_login_connection_history` |
| `role_group_mappings_seen` | 025 | 035 | platform-core `idn_grant_history` |
| `role_mapping_notices` | 025 | 035 | platform-core `idn_grant_history` |
| `old_record_keys` | 048 (a work table) | 048 | — |

## Functions, triggers, views, sequences

| Kind | Name | Changeset | What it does |
|---|---|---|---|
| Function | `sdv_refuse_append_only_change()` | 037 | Raises `SDV-AUD-017 <table> is append-only` with SQLSTATE `insufficient_privilege`. |
| Trigger | `trg_audit_events_append_only`, `trg_audit_events_no_truncate` | 037 | Refuse UPDATE, DELETE and TRUNCATE on `audit_events`. |
| Trigger | `trg_audit_reports_append_only`, `trg_audit_reports_no_truncate` | 037 | The same for `audit_reports`. |
| Function and triggers | `sdv_quarantine_counts()`, `sdv_quarantine_counts_on_insert()`; `trg_quarantined_documents_counts_update`, `trg_quarantined_documents_counts_insert` | 039 | Keep the incident's counts in step with its rows, once per statement. |
| Function and trigger | `document_object_version_only_rises()`; `trg_document_object_version` | 047 | Refuses a lower `object_version`. |
| Function and trigger | `submission_own_record()`; `trg_submission_own_record` | 048 | Gives each new submission its own record. |
| Function and triggers | `sdv_first_start_attempts_kept()`; `trg_first_start_attempts_append_only`, `trg_first_start_attempts_no_truncate`, `trg_first_start_attempts_kept` | 052 | Append-only until the first entity is active. |
| Grants | revoke block in 037 | 037 | Every role except the owner keeps only SELECT and INSERT on `audit_events` and `audit_reports`. |

- There are no views and no sequences. Every primary key is a `uuid` that the code supplies, and `usage_export_anchor.sequence` is supplied by the code too.
- 048 uses `gen_random_uuid()`. 024, 027 and 028 use `sha256()`.
- Indexes worth knowing:
  - The partial "one active" indexes: `uq_legal_holds_active`, `uq_quarantined_documents_active`, `uq_retention_policy_current`, `uq_access_requests_pending_*`, `uq_quarantine_release_requests_pending`.
  - `idx_documents_retention_due`.
  - The expression indexes `idx_audit_events_redaction_old_sha` and `uq_unidentified_intake_attempts_minute`.

## Open points seen while reading

| File:line | Kind | One sentence |
|---|---|---|
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaCheck.java:29` | fixed | The class comment says local mode migrates at startup with Liquibase, but line 64 and `application.yml:20-24` say no profile migrates at startup, and there is no `application-local.yml`. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/DatabaseSchemaCheck.java:240` | unused | `localMode()` and the `local = true` path (line 98) are reached only from `DatabaseRecoveryTest`; the production constructor always passes `false` (line 65). Listed in `docs/work/0132-unused.md` (task 0132). |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/schema/SchemaStep.java:142` | fixed | The header of the `sql --output` file names only changeset 018 as using `CREATE INDEX CONCURRENTLY`; 031 does too. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/resources/db/changelog/001-foundation-core.sql:7` | later | `tenants.status` allows `SUSPENDED`, and `ActiveTenant`/`ActiveTenantCache` read it, but no Vero code ever writes `SUSPENDED` (`JdbcFoundationRepository.createEntity` inserts `ACTIVE`, and the only `update tenants` sets `default_retention_days`). **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/036-quarantine.sql:40` | fixed | `quarantined_documents.release_request_id` has no foreign key, while `quarantine_incidents.release_request_id` does (039:51). **Fixed in task 0131:** changeset 059 adds `fk_quarantined_documents_release_request` (`QuarantinePostgresTest.aQuarantinedDocumentNamesARealReleaseRequest`, upgrade check step 4zk). |
| `backend/sdv-web/src/main/resources/db/changelog/039-quarantine-counts-trigger.sql:80` | later | The count triggers handle only insert and update. A delete on `quarantined_documents` (none in code today) would leave the incident's counts wrong, and nothing refuses such a delete. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/java/com/sdv/platform/web/licensing/UsageExports.java:91` | later | `lastAudited` reads `audit_events where action = ? order by occurred_at desc` with no tenant filter, and every audit index starts with `tenant_id`, so each usage export may scan the whole audit trail. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/028-sensitivity-level-changes.sql:27` | later | The foreign key `sensitivity_level_changes.access_request_id` has no index. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/043-held-redaction.sql:37` | later | The foreign key `document_redaction_operations.access_request_id` has no index. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/044-hold-release.sql:2` | later | `access_requests.hold_id` has no index, although `JdbcAccessRequestRepository.java:64` looks up pending requests by `hold_id`. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/039-quarantine-scale.sql:33` | later | The foreign key `quarantine_incidents.release_request_id` has only the partial index `idx_quarantine_incidents_releasing` on `created_at`, not on the key itself. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-persistence/src/main/java/com/sdv/platform/persistence/retention/JdbcEraseRepository.java:47` | later | `eraseContent` removes storage, crypto and redaction rows but leaves `document_comments` (free text up to 2000 characters) and `document_tags`; no code removes them, at erase or ever. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/012-document-comments.sql:1` | later | The changeset calls comments append-only, but unlike `audit_events` no trigger or revoke enforces it; only the absence of update and delete code does. **Later (task 0132):** BACKLOG item 9. |
| `backend/sdv-web/src/main/resources/db/changelog/041-report-activity.sql:7` | fixed | `report_activity_counts` and `report_activity_people` have no primary key and no clean-up of old days; the code relies on delete-then-insert per day. **Gone by task 0132:** already true in today's code. |
| `docs/api/error-codes.md:568` | fixed | `SDV-AUD-017` is described for `audit_events` and `audit_reports` only, but changeset 052 raises it for `first_start_attempts` too (`052-first-start-attempts.sql:27`). **Fixed in task 0132.** |
| `backend/sdv-application/src/main/java/com/sdv/platform/application/port/MetadataFieldDefinitionRepository.java` | fixed | The port keeps the name of the table that 048 dropped; its only implementation, `PlatformFieldRepository`, reads platform-core's `fld_` tables. **Fixed in task 0132.** |
| `backend/sdv-web/src/main/resources/db/changelog/023-document-sensitivity-level.sql:3` | later | The comment says task 0026 would add an index on `documents.sensitivity_level` if needed; no later changeset adds one (042 indexes only `record_sensitivity_levels`). **Later (task 0132):** BACKLOG item 9. |
