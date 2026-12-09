<#
.SYNOPSIS
  Repeatable upgrade check for task 0024: a database at an earlier schema moves to this version's schema with its data
  unchanged. -From 042 (the default, task 0055) starts at 041 and checks changeset 042 (two indexes for the Restrictions
  page's lists; no table or row changes), then runs every PostgreSQL-only test (RestrictionsPostgresTest included).
  Earlier: -From 041 (task 0054) starts at 040 and checks changeset 041 (the Activity report's kept days:
  report_activity_counts and report_activity_days, there, empty, their checks), then runs every PostgreSQL-only test
  (ActivityReportPostgresTest included: 10,000 agents, -ActivityPerDay opens each a day for 30 days). Earlier: -From 040 (task 0053) starts at 039 and checks changeset 040 (report_storage_counts, the kept
  counts of the Storage and retention report: there, empty, its checks), then runs every PostgreSQL-only test
  (StorageReportPostgresTest included, -ReportScale documents, 250,000 by default). Earlier: -From 039 (task 0052) starts at 038 and checks changeset 039 (the counts kept on each quarantine
  incident by a trigger, the level and received time on each row, the release being carried out; rows already there get
  their received time and their counts), then runs every PostgreSQL-only test (QuarantineScalePostgresTest included,
  -QuarantineScale documents, 250,000 by default). Earlier: -From 038 (task 0051) starts at 037 and checks changeset 038 (the filter, cut-off and progress
  columns of a filter quarantine without a limit; existing incidents unchanged; the checks refuse a half-stored filter), then runs
  every PostgreSQL-only test (QuarantineFilterBlockingPostgresTest included, 20,000 documents). Earlier: -From 037 (task 0050) starts at 036 and checks changeset 037 (the audit report register; the
  audit trail and the register append-only: the owner's UPDATE and DELETE refused), then runs every PostgreSQL-only test
  (SealedAuditPostgresTest included). Earlier: -From 036 (task 0048) starts at 035 and checks changeset 036 (the quarantine tables: there,
  empty, their checks refuse bad rows), then runs every PostgreSQL-only test (QuarantinePostgresTest included). Earlier:
  -From 035 (task 0041) starts at 034 and checks changeset 035 (the old identity tables dropped)
  and platform-core's identity and licensing runs, then runs every PostgreSQL-only test (PlatformIdentityPostgresTest
  and the sender profile against a running Vero, SenderProfileServerContractTest, included). -From 025 and earlier are
  no longer offered: 035 drops two of the tables 025 made. Earlier text:
  unchanged. -From 034 (the default, task 0039 part 2) starts at 033 and checks changeset 034 (counts on unidentified
  intake attempts, with rows already there); -From 033 (task 0039) starts at 032 and checks changeset 033 (unidentified
  intake attempts) and then 034; -From 032 (task 0033) starts at 031 and checks changeset 032 (the stewards' notices) and then 033;
  -From 030 starts at 029 and checks changesets 030 (the tenant time zone), 031 (the report indexes) and 032;
  -From 031 starts at 030 and checks 031 and 032; -From 029 starts at 028 and checks changeset 029 (exact
  duplicates) and then 030 and 031;
  -From 028 starts at 027 and checks changeset 028 (the level-change history) and then 029;
  -From 027 starts at 026 and checks changeset 027 (access requests, hold names) and then 028;
  -From 026 starts at 025 and checks changeset 026 (legal holds) and then 027; -From 025
  starts at 024 and checks changeset 025 (the role tables) and then 026; -From 024
  starts at 023 and checks 024 (record sensitivity levels) and then 025; -From 023 starts at 022 and checks 023 (the
  document sensitivity level), 024 and 025.

.DESCRIPTION
  Uses a scratch database, sdv_schema_test, inside the existing sdv-postgres server, and one scratch role,
  sdv_schema_owner, that owns it and runs the schema step. Its password is random for each run, held only in memory
  and never printed. The script never touches the sdv database and never creates, removes or recreates a container.
  Everything it creates is dropped at the end, also when a step fails.

  Steps:
    1. Previous version: the schema step's own "sql" output for an empty database, cut just before changeset -From,
       is applied with psql. The changesets before it are the same files as when they were released, so this is the
       previous version's schema and changelog. Checked: the last changeset, and that the new objects don't exist yet.
    2. Data at the previous version: a tenant, a sending system, a submission and documents in four states (with
       different sensitivity levels when the column already exists).
    3. Schema step: status lists exactly the new changesets; sql (the SQL the database team reviews) holds their
       statements and changes nothing; update.
    4. After, for 023: every document is STANDARD, the column is not null with default STANDARD, the check refuses
       unknown and lower-case values. For 024: record_sensitivity_levels exists and is empty, its checks refuse an
       unknown level, a key whose SHA-256 doesn't match, a second row for the same record and an unknown sending
       system; "insert ... on conflict do nothing" (what intake runs) adds nothing for the same record; the database
       computes the same SHA-256 as the application. For 025: the three role tables exist and are empty, the
       statements the application runs on them behave as it expects, and their checks refuse bad rows. For 026: legal_holds
       exists and is empty, its checks refuse bad rows, and LegalHoldPostgresTest runs the application's legal-hold and
       retention code against the scratch database (held documents kept, released ones deleted, races, tenants). For 027:
       access_requests exists and is empty, a hold placed before keeps its columns and gets no names, and
       AccessRequestPostgresTest runs requests, grants, expiry and the table's checks. For 028: sensitivity_level_changes
       exists and is empty, an access request made before keeps every column, and AccessRequestPostgresTest also writes
       and reads the history and checks its table. For 029: document_duplicate_receipts exists and is empty, a level
       change made before keeps every column, and DuplicateIntakePostgresTest runs the duplicate lookup, the intake
       service's duplicate path, the received counts and the table's checks. For 030: tenants.time_zone exists, is null for every
       tenant and its check refuses padded, blank and long values. For 031: the three report indexes exist and are valid, and
       IntakeReportPostgresTest runs the uncorrected-copy check (task 0032, section 0) and the Daily intake report's SQL.
       For 032 (task 0033): steward_notices exists, an uncorrected copy received before became one unread notice (the
       audit event is unchanged), its checks refuse bad rows, IntakeReportPostgresTest writes and reads the stored
       notices (read per person), and SensitivityReportPostgresTest runs the Sensitivity report's SQL.
       For 033 (task 0039): unidentified_intake_attempts exists and is empty, its checks refuse a bad status and an
       unknown tenant, and UnidentifiedIntakeAttemptPostgresTest writes and reads attempts (per tenant and without
       one) and runs the Daily intake report's SQL for intake failures (INTAKE_FAILED).
       For 034 (task 0039 part 2): attempts written at 033 get attempt_count 1 and last_seen_at = occurred_at, those
       with the same key in the same minute become one row with their count and last time, the columns are not null,
       the unique minute index exists and is valid, its checks refuse a second row per minute, a count below 1 and a
       last time before the first, and UnidentifiedIntakeAttemptPostgresTest sends 1,000 requests in a minute.
       Always: every other column of every row is unchanged, no other
       table changed, status is up to date.

  Prerequisite: the application jar is built (.\Build-SDV-All.ps1).
#>
[CmdletBinding()]
param(
    [string]$Jar,
    # The first changeset the upgrade applies; the scratch database is built up to the one before it.
    # Task 0078: earlier ones are no longer offered: 048 replaces the record key and drops the field tables they check.
    [ValidateSet('048', '049', '050', '051', '052', '053', '054', '055', '056', '057', '058', '059', '060')]
    [string]$From = '052',
    # Task 0052: documents in QuarantineScalePostgresTest's one incident (250,000 as in CI; 1,000,000 for the local run).
    [ValidateRange(1000, 5000000)]
    [int]$QuarantineScale = 250000,
    # Task 0079: records of one document in RecordSearchScalePostgresTest (100,000; 1,000,000 for the local run).
    [ValidateRange(10000, 5000000)]
    [int]$SearchScale = 100000,
    # Task 0053: documents in StorageReportPostgresTest's large entity (250,000 as in CI).
    [ValidateRange(1000, 5000000)]
    [int]$ReportScale = 250000,
    # Task 0054: opens per agent a day in ActivityReportPostgresTest's busy month (10,000 agents, 30 days; 5 as in CI).
    [ValidateRange(1, 100)]
    [int]$ActivityPerDay = 5,
    # Task 0086: the processes of step 4f, each on its own copy of the checked scratch database. Task 0073: 1 runs the tests one
    # after the other, so that the time limits measure the screens and not the other tests on a busy computer.
    [ValidateRange(1, 8)]
    [int]$Forks = 4,
    # Drop a scratch database and role left by an earlier run of this script that could not clean up.
    [switch]$DropLeftover
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
# Task 0103: macOS too (as task 0104's scripts). Windows PowerShell 5.1 has no $IsWindows.
$OnWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT
$powershell = if ($OnWindows) { 'powershell.exe' } else { (Get-Process -Id $PID).Path }
$container = 'sdv-postgres'
$db = 'sdv_schema_test'
$owner = 'sdv_schema_owner'
$hostUrl = 'jdbc:postgresql://localhost:5433/' + $db
# In order. The upgrade applies every changeset from -From on.
$checked = @('022-retention-policy-creator-name', '023-document-sensitivity-level', '024-record-sensitivity-levels', '025-role-separation', '026-legal-holds', '027-access-requests', '028-sensitivity-level-changes', '029-document-duplicate-receipts', '030-tenant-time-zone', '031-intake-report-indexes', '032-steward-notices', '033-unidentified-intake-attempts', '034-unidentified-intake-attempt-counts', '035-drop-old-identity', '036-quarantine', '037-sealed-audit', '038-quarantine-filter-blocking', '039-quarantine-scale', '040-report-storage', '041-report-activity', '042-restrictions-indexes', '043-held-redaction', '044-hold-release', '045-usage-export-anchor', '046-usage-named-seats', '047-document-object-version', '048-records', '049-notifications', '050-approval-links', '051-role-holders', '052-first-start-attempts', '053-redaction-history', '054-usage-active-seats', '055-it-look-support-sessions', '056-decline-reasons', '057-support-session-end-by-support', '058-request-read-state', '059-quarantine-release-request-key', '060-audit-integrity')
$start = [array]::IndexOf(($checked | ForEach-Object { $_.Substring(0, 3) }), $From)
$newChangesets = @($checked[$start..($checked.Count - 1)])
$newChangeset = $newChangesets[0]
$lastPrevious = $checked[$start - 1]
$has023 = $newChangesets -contains '023-document-sensitivity-level'
$has024 = $newChangesets -contains '024-record-sensitivity-levels'
$has025 = $newChangesets -contains '025-role-separation'
$has026 = $newChangesets -contains '026-legal-holds'
$has027 = $newChangesets -contains '027-access-requests'
$has028 = $newChangesets -contains '028-sensitivity-level-changes'
$has029 = $newChangesets -contains '029-document-duplicate-receipts'
$has030 = $newChangesets -contains '030-tenant-time-zone'
$has031 = $newChangesets -contains '031-intake-report-indexes'
$has032 = $newChangesets -contains '032-steward-notices'
$has033 = $newChangesets -contains '033-unidentified-intake-attempts'
$has034 = $newChangesets -contains '034-unidentified-intake-attempt-counts'
# Task 0041: 035 drops the old identity tables (014-016) and two of 025's tables; the schema step then also runs
# platform-core's identity (V1-V5 since task 0067) and licensing (V1-V2) tables, which no earlier version had.
$has035 = $newChangesets -contains '035-drop-old-identity'
# Task 0048: 036 adds the three quarantine tables.
$has036 = $newChangesets -contains '036-quarantine'
$quarantineTables = @('quarantine_incidents', 'quarantined_documents', 'quarantine_release_requests')
$hasQuarantineTablesSql = "select count(*) from information_schema.tables where table_name in ('quarantine_incidents', 'quarantined_documents', 'quarantine_release_requests');"
$quarantineTablesBefore = if ($has036) { '0' } else { '3' }
# Task 0050: 037 adds the report register and makes it and the audit trail append-only (a function and four triggers).
$has037 = $newChangesets -contains '037-sealed-audit'
$hasReportTableSql = "select count(*) from information_schema.tables where table_name = 'audit_reports';"
$hasAppendOnlySql = "select count(*) from pg_trigger where tgname in ('trg_audit_events_append_only', 'trg_audit_events_no_truncate', 'trg_audit_reports_append_only', 'trg_audit_reports_no_truncate');"
$reportTableBefore = if ($has037) { '0' } else { '1' }
# Task 0051: 038 adds the filter, cut-off and progress columns to quarantine_incidents (no limit on a filter quarantine).
$has038 = $newChangesets -contains '038-quarantine-filter-blocking'
$hasFilterColumnsSql = "select count(*) from information_schema.columns where table_name = 'quarantine_incidents' and column_name in ('filter_received_from', 'filter_received_to', 'filter_source_id', 'filter_fields', 'cutoff_received_at', 'expected_count', 'prepared_count', 'prepared_at', 'cursor_received_at', 'cursor_document_id');"
$filterColumnsBefore = if ($has038) { '0' } else { '10' }
# Task 0052: 039 adds the counts to quarantine_incidents and the level and received time to quarantined_documents.
$has039 = $newChangesets -contains '039-quarantine-scale'
$hasCountColumnsSql = "select count(*) from information_schema.columns where (table_name = 'quarantine_incidents' and column_name in ('document_count', 'released_count', 'standard_count', 'confidential_count', 'highly_confidential_count', 'standard_in_force', 'confidential_in_force', 'highly_confidential_in_force', 'first_received_at', 'last_received_at', 'release_request_id')) or (table_name = 'quarantined_documents' and column_name in ('level', 'received_at'));"
$countColumnsBefore = if ($has039) { '0' } else { '13' }
$hasCountTriggersSql = "select count(*) from pg_trigger where tgname in ('trg_quarantined_documents_counts_insert', 'trg_quarantined_documents_counts_update');"
$scaleIncident = '52000000-0000-0000-0000-000000000001'
# Task 0053: 040 adds report_storage_counts.
$has040 = $newChangesets -contains '040-report-storage'
$hasStorageTableSql = "select count(*) from information_schema.tables where table_name = 'report_storage_counts';"
$storageTableBefore = if ($has040) { '0' } else { '1' }
# Task 0054: 041 adds report_activity_counts and report_activity_days.
$has041 = $newChangesets -contains '041-report-activity'
$hasActivityTablesSql = "select count(*) from information_schema.tables where table_name in ('report_activity_counts', 'report_activity_people', 'report_activity_days');"
$activityTablesBefore = if ($has041) { '0' } else { '3' }
# Task 0055: 042 adds two indexes for the Restrictions page.
$has042 = $newChangesets -contains '042-restrictions-indexes'
$hasRestrictionIndexesSql = "select count(*) from pg_indexes where indexname in ('idx_record_levels_restricted', 'idx_level_changes_recent');"
$restrictionIndexesBefore = if ($has042) { '0' } else { '2' }
# Task 0066: 043 adds held_redactions and sealed_originals, a request kind and a column.
$has043 = $newChangesets -contains '043-held-redaction'
$hasHeldTablesSql = "select count(*) from information_schema.tables where table_name in ('held_redactions', 'sealed_originals');"
$heldTablesBefore = if ($has043) { '0' } else { '2' }
# Task 0071: 044 adds a request kind and the hold it is about.
$has044 = $newChangesets -contains '044-hold-release'
$hasHoldColumnSql = "select count(*) from information_schema.columns where table_name='access_requests' and column_name='hold_id';"
$holdColumnBefore = if ($has044) { '0' } else { '1' }
# Task 0075: 045 adds the anchors of the usage exports.
$has045 = $newChangesets -contains '045-usage-export-anchor'
$hasAnchorTableSql = "select count(*) from information_schema.tables where table_name = 'usage_export_anchor';"
$anchorTableBefore = if ($has045) { '0' } else { '1' }
# Task 0090: 046 adds the named seats of a month.
$has046 = $newChangesets -contains '046-usage-named-seats'
$hasSeatsTableSql = "select count(*) from information_schema.tables where table_name = 'usage_named_seats';"
$seatsTableBefore = if ($has046) { '0' } else { '1' }
# Task 0091: 047 adds the stored document's version.
$has047 = $newChangesets -contains '047-document-object-version'
$hasObjectVersionSql = "select count(*) from information_schema.columns where table_name='document_crypto_metadata' and column_name='object_version';"
$objectVersionBefore = if ($has047) { '0' } else { '1' }
# Task 0078: 048 adds records and drops Vero's own field tables.
$has048 = $newChangesets -contains '048-records'
# Task 0081: 049 adds the admins' recipient lists and moves tenants.time_zone to identity (idn_entity.time_zone).
$has049 = $newChangesets -contains '049-notifications'
# Task 0082: 050 adds access_requests.link_request_id (the one-click links' request).
$has050 = $newChangesets -contains '050-approval-links'
# Task 0100: 051 adds role_holders (who held which list role in which entity at their last sign-in).
$has051 = $newChangesets -contains '051-role-holders'
# Task 0098 follow-up: 052 adds first_start_attempts (refused first starts, kept until the first entity is active).
$has052 = $newChangesets -contains '052-first-start-attempts'
# Task 0107: 053 adds document_redaction_history (kept until the document is erased) and documents.retention_previous_status.
$has053 = $newChangesets -contains '053-redaction-history'
# Task 0108: 054 adds usage_active_seats (who was active lately, as keyed hashes, shared by every Vero of the database).
$has054 = $newChangesets -contains '054-usage-active-seats'
# Task 0110b: 055 adds it_look_grants ("Let IT look") and support_sessions (IT lets Platform Operations in).
$has055 = $newChangesets -contains '055-it-look-support-sessions'
# Task 0114b: 056 adds decline_reason to access_requests and quarantine_release_requests (nullable, only on a decline).
$has056 = $newChangesets -contains '056-decline-reasons'
# Task 0118 (Q-17): 057 lets support_sessions.end_reason be ENDED_BY_SUPPORT (the check replaced by a named one).
$has057 = $newChangesets -contains '057-support-session-end-by-support'
# Task 0125 (backlog 7): 058 adds access_request_reads and access_request_notice_marks (a requester's read state on the server).
$has058 = $newChangesets -contains '058-request-read-state'
# Task 0131 (#62): 059 adds the release-request key on quarantined_documents (no row changes).
$has059 = $newChangesets -contains '059-quarantine-release-request-key'
# Task 0133 (VSEC-14): 060 adds the audit seals, the seal keys and the chain heads (empty; chains start when Vero starts).
$has060 = $newChangesets -contains '060-audit-integrity'
$hasRecordsSql = "select count(*) from information_schema.tables where table_name='records';"
$oldFieldTablesSql = "select count(*) from information_schema.tables where table_name in ('metadata_field_definitions', 'business_metadata_values', 'metadata_field_display_order', 'record_title_fields');"
$submissionsOldColumnsSql = "select count(*) || ':' || md5(string_agg((to_jsonb(x) - 'record_id')::text, '|' order by x.submission_id)) from submissions x;"
$recordsBefore = if ($has048) { '0' } else { '1' }
$platformRuns = @('identity V1 (platform-core)', 'identity V2 (platform-core)', 'identity V3 (platform-core)', 'identity V4 (platform-core)', 'identity V5 (platform-core)', 'identity V6 (platform-core)', 'licensing V1 (platform-core)', 'licensing V2 (platform-core)', 'fields V1 (platform-core)', 'fields V2 (platform-core)', 'fields V3 (platform-core)', 'erase log V1 (platform-core)', 'erase log V2 (platform-core)', 'erase log V3 (platform-core)', 'notifications V1 (platform-core)')
# Task 0033: an uncorrected copy received at the previous version, which 032 must turn into one stored notice.
$oldCopyEvent = '50000000-0000-0000-0000-0000000000c1'
$reportIndexes = @('idx_submissions_tenant_created', 'idx_documents_tenant_ingested', 'idx_audit_events_redaction_old_sha')
$roleTables = @('role_conflict_problems', 'role_group_mappings_seen', 'role_mapping_notices')
$run = Join-Path $root ('.runtime\schema-upgrade\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $run | Out-Null

$results = New-Object System.Collections.Generic.List[object]
function Write-Step([string]$name, [double]$seconds, [string]$detail) {
    $results.Add([pscustomobject]@{ Step = $name; Seconds = [math]::Round($seconds, 1); Result = $detail })
    Write-Host ("PASS  {0,-58} {1,6:N1} s  {2}" -f $name, $seconds, $detail) -ForegroundColor Green
}
function Assert-That([bool]$condition, [string]$message) { if (-not $condition) { throw "FAIL: $message" } }

# Runs a program; secrets go in $Environment (passed to the child only), never in its arguments.
function Invoke-Native {
    param([string]$File, [string[]]$Arguments, [string]$InputText, [hashtable]$Environment = @{})
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $File
    $psi.Arguments = ($Arguments | ForEach-Object { if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ } }) -join ' '
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.WorkingDirectory = $root
    foreach ($k in $Environment.Keys) { $psi.EnvironmentVariables[$k] = $Environment[$k] }
    $p = [System.Diagnostics.Process]::Start($psi)
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    if ($InputText) { $p.StandardInput.Write($InputText) }
    $p.StandardInput.Close()
    $p.WaitForExit()
    [pscustomobject]@{ Code = $p.ExitCode; Out = $outTask.Result; Err = $errTask.Result }
}

# psql inside the container as the server's superuser (local socket), or as the scratch owner over TCP.
function Invoke-Sql {
    param([string]$Database, [string]$Sql, [switch]$AsOwner, [switch]$AllowFailure)
    $environment = @{}
    $dockerArgs = @('exec', '-i')
    if ($AsOwner) { $environment['PGPASSWORD'] = $ownerPassword; $dockerArgs += @('-e', 'PGPASSWORD') }
    $dockerArgs += @($container, 'psql', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', $Database)
    if ($AsOwner) { $dockerArgs += @('-h', '127.0.0.1', '-U', $owner) } else { $dockerArgs += @('-U', 'sdv') }
    $r = Invoke-Native -File 'docker' -Arguments $dockerArgs -InputText $Sql -Environment $environment
    if (-not $AllowFailure -and $r.Code -ne 0) { throw "psql failed on $Database (exit $($r.Code)): $($r.Err.Trim())" }
    $r
}
function Get-Value([string]$Sql) { ((Invoke-Sql -Database $db -Sql $Sql).Out -split "`n" | Where-Object { $_.Trim() } | Select-Object -Last 1).Trim() }

function New-Secret { -join ((1..32) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) }) }

function Remove-Scratch {
    $null = Invoke-Sql -Database 'postgres' -Sql @"
select pg_terminate_backend(pid) from pg_stat_activity where datname = '$db' and pid <> pg_backend_pid();
drop database if exists $db;
$((1..$forks | ForEach-Object { "drop database if exists ${db}_$_;" }) -join "`n")
drop role if exists $owner;
"@
}

function Invoke-SchemaStep([string[]]$StepArgs) {
    $psArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $root 'Update-SDV-Schema.ps1')) + $StepArgs + @('-Url', $hostUrl, '-Username', $owner, '-Jar', $jarPath)
    $watch = [System.Diagnostics.Stopwatch]::StartNew()
    $r = Invoke-Native -File $powershell -Arguments $psArgs -Environment @{ SDV_SCHEMA_DB_PASSWORD = $ownerPassword }
    $r | Add-Member -NotePropertyName Seconds -NotePropertyValue $watch.Elapsed.TotalSeconds
    $r
}

# Every row of every application table except documents and the new table, as one fingerprint per table; and documents
# with the columns they had at the previous version (sensitivity_level too when it existed then).
# Task 0133: audit_seal_keys, audit_seals and audit_chain_heads are new in 060 (step 4zl checks they are empty).
$otherTablesSql = @"
select string_agg(t.relname || '=' || (xpath('/row/c/text()', query_to_xml(format('select count(*) || '':'' || coalesce(md5(string_agg(x::text, ''|'' order by x::text)), '''') as c from %I x', t.relname), false, true, '')))[1]::text, ',' order by t.relname)
  from pg_stat_user_tables t
 where t.relname not like 'idn_%' and t.relname not like 'lic_%' and t.relname not like 'fld_%' and t.relname not like 'erl_%' and t.relname not like 'notif_%' and t.relname not in ('audit_seal_keys', 'audit_seals', 'audit_chain_heads', 'notification_recipients', 'role_holders', 'first_start_attempts', 'document_redaction_history', 'usage_active_seats', 'it_look_grants', 'support_sessions', 'access_request_reads', 'access_request_notice_marks','submissions', 'records', 'metadata_field_definitions', 'business_metadata_values', 'metadata_field_display_order', 'record_title_fields', 'usage_export_anchor', 'usage_named_seats', 'document_crypto_metadata', 'enterprise_identity_connections', 'enterprise_identity_connection_history', 'documents', 'record_sensitivity_levels', 'role_conflict_problems', 'role_group_mappings_seen', 'role_mapping_notices', 'legal_holds', 'access_requests', 'sensitivity_level_changes', 'document_duplicate_receipts', 'tenants', 'steward_notices', 'unidentified_intake_attempts', 'quarantine_incidents', 'quarantined_documents', 'quarantine_release_requests', 'audit_reports', 'report_storage_counts', 'report_activity_counts', 'report_activity_people', 'report_activity_days', 'held_redactions', 'sealed_originals', 'databasechangelog', 'databasechangeloglock');
"@
# Task 0032: tenants with every column it had before 030 (030 adds time_zone, null for every existing tenant).
$tenantsOldColumnsSql = "select count(*) || ':' || md5(string_agg((to_jsonb(x) - 'time_zone')::text, '|' order by x.tenant_id)) from tenants x;"
$hasTimeZoneSql = "select count(*) from information_schema.columns where table_name = 'tenants' and column_name = 'time_zone';"
$reportIndexesSql = "select count(*) from pg_indexes where indexname in ('" + ($reportIndexes -join "', '") + "');"
$duplicateTableBefore = if ($has029) { '0' } else { '1' }
$levelColumn = if ($has023) { '' } else { ', sensitivity_level' }
$documentsOldColumnsSql = @"
select count(*) || ':' || md5(string_agg(row(document_id, tenant_id, submission_id, source_id, source_document_id, producer_idempotency_key,
       original_filename, media_type, content_sha256, content_size_bytes, status, retention_days_snapshot, ingested_at, expires_at,
       available_at, processing_attempt_count, processing_error_code, deleted_at, deletion_reason, page_count$levelColumn)::text, '|' order by document_id))
  from documents;
"@
$hasColumnSql = "select count(*) from information_schema.columns where table_name = 'documents' and column_name = 'sensitivity_level';"
$hasTableSql = "select count(*) from information_schema.tables where table_name = 'record_sensitivity_levels';"
$hasRoleTablesSql = "select count(*) from information_schema.tables where table_name in ('role_conflict_problems', 'role_group_mappings_seen', 'role_mapping_notices');"
$hasHoldTableSql = "select count(*) from information_schema.tables where table_name = 'legal_holds';"
$hasRequestTableSql = "select count(*) from information_schema.tables where table_name = 'access_requests';"
$hasChangeTableSql = "select count(*) from information_schema.tables where table_name = 'sensitivity_level_changes';"
$hasDuplicateTableSql = "select count(*) from information_schema.tables where table_name = 'document_duplicate_receipts';"
$hasNoticeTableSql = "select count(*) from information_schema.tables where table_name = 'steward_notices';"
$noticeTableBefore = if ($has032) { '0' } else { '1' }
$hasAttemptTableSql = "select count(*) from information_schema.tables where table_name = 'unidentified_intake_attempts';"
$attemptTableBefore = if ($has033) { '0' } else { '1' }
# Task 0039 part 2: changeset 034 adds attempt_count and last_seen_at.
$hasAttemptCountSql = "select count(*) from information_schema.columns where table_name = 'unidentified_intake_attempts' and column_name in ('attempt_count', 'last_seen_at');"
$attemptCountBefore = if ($has034) { '0' } else { '2' }
# One row per tenant, caller, method, address, code and status per minute, as 034 merges and the application reads it.
$attemptRowsSql = "select string_agg(coalesce(caller_address, '-') || '/' || code || '/' || to_char(date_trunc('minute', occurred_at at time zone 'UTC'), 'HH24:MI') || '/' || attempt_count || '/' || to_char(last_seen_at at time zone 'UTC', 'HH24:MI:SS') || '/' || reference, ',' order by occurred_at, code, reference) from unidentified_intake_attempts;"
$changeTableBefore = if ($has028) { '0' } else { '1' }
$requestTableBefore = if ($has027) { '0' } else { '1' }
$holdTableBefore = if ($has026) { '0' } else { '1' }
# Task 0048: from 036 on, the previous version already ran 035, which dropped two of the three role tables.
$roleTablesBefore = if ($has025) { '0' } elseif ($has035) { '3' } else { '1' }
$recordTableBefore = if ($has024) { '0' } else { '1' }

# ---------------------------------------------------------------- preconditions
if ($Jar) { $jarPath = (Resolve-Path -LiteralPath $Jar).Path }
else {
    $found = @(Get-ChildItem (Join-Path $root 'backend\sdv-web\target') -Filter 'sdv-web-*.jar' -File -ErrorAction SilentlyContinue)
    Assert-That ($found.Count -eq 1) 'build the application first (.\Build-SDV-All.ps1); backend\sdv-web\target has no single sdv-web jar'
    $jarPath = $found[0].FullName
}
$state = (Invoke-Native -File 'docker' -Arguments @('inspect', '-f', '{{.State.Running}}', $container)).Out.Trim()
Assert-That ($state -eq 'true') "$container is not running"
$leftover = (Invoke-Sql -Database 'postgres' -Sql "select count(*) from pg_database where datname = '$db' or datname ~ '^${db}_[0-9]+$'; select count(*) from pg_roles where rolname = '$owner';").Out -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { [int]$_ }
if (($leftover | Measure-Object -Sum).Sum -gt 0) {
    Assert-That $DropLeftover.IsPresent "$db or $owner exists from an earlier run; rerun with -DropLeftover to drop them"
    Remove-Scratch
}

$ownerPassword = New-Secret
$total = [System.Diagnostics.Stopwatch]::StartNew()
try {
    # ------------------------------------------------------------ scratch database and its owner
    $w = [System.Diagnostics.Stopwatch]::StartNew()
    $r = Invoke-Native -File 'docker' -Arguments @('exec', '-i', '-e', 'SDV_TEST_OWNER_PW', $container, 'psql', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', 'postgres', '-U', 'sdv') -Environment @{ SDV_TEST_OWNER_PW = $ownerPassword } -InputText @"
\getenv owner_pw SDV_TEST_OWNER_PW
create role $owner login password :'owner_pw';
create database $db owner $owner;
revoke all on database $db from public;
"@
    Assert-That ($r.Code -eq 0) "could not create the scratch database: $($r.Err.Trim())"
    Write-Step "Create $db and its owner" $w.Elapsed.TotalSeconds 'scratch only'

    # ------------------------------------------------------------ 1. previous version (up to the one before -From)
    $sqlFull = Join-Path $run 'all-changesets.sql'
    $sq = Invoke-SchemaStep @('sql', '-Output', $sqlFull)
    Assert-That ($sq.Code -eq 0 -and (Test-Path $sqlFull)) "sql on the empty database failed: $($sq.Err.Trim()) $($sq.Out.Trim())"
    $full = Get-Content -Raw $sqlFull
    $marker = [regex]::Match($full, '(?m)^-- Changeset [^\r\n]*::' + [regex]::Escape($newChangeset) + '::')
    Assert-That $marker.Success "the SQL for an empty database has no changeset $newChangeset"
    $previous = $full.Substring(0, $marker.Index)
    Assert-That ($previous.Contains("::$lastPrevious::")) "the cut SQL does not end with $lastPrevious"
    $previous | Set-Content -Encoding utf8 (Join-Path $run 'previous-version.sql')
    $w = [System.Diagnostics.Stopwatch]::StartNew()
    # Applied statement by statement (psql autocommit), as the install guide says for 018's concurrent indexes.
    $null = Invoke-Sql -Database $db -AsOwner -Sql $previous
    # The cut leaves out the lock release at the end of the file; release it as Liquibase would.
    $null = Invoke-Sql -Database $db -AsOwner -Sql 'update databasechangeloglock set locked = false, lockgranted = null, lockedby = null where id = 1;'
    $last = Get-Value 'select id from databasechangelog order by orderexecuted desc limit 1;'
    Assert-That ($last -eq $lastPrevious) "the previous version should end with $lastPrevious, ends with $last"
    $hasColumn = Get-Value $hasColumnSql
    Assert-That ($hasColumn -eq $(if ($has023) { '0' } else { '1' })) "documents.sensitivity_level should $(if ($has023) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasTableSql) -eq $recordTableBefore) "record_sensitivity_levels should $(if ($has024) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasRoleTablesSql) -eq $roleTablesBefore) "the role tables should $(if ($has025) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasHoldTableSql) -eq $holdTableBefore) "legal_holds should $(if ($has026) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasRequestTableSql) -eq $requestTableBefore) "access_requests should $(if ($has027) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasChangeTableSql) -eq $changeTableBefore) "sensitivity_level_changes should $(if ($has028) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasDuplicateTableSql) -eq $duplicateTableBefore) "document_duplicate_receipts should $(if ($has029) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasTimeZoneSql) -eq $(if ((-not $has030) -and $has049) { '1' } else { '0' })) "tenants.time_zone should $(if ($has030 -or -not $has049) { 'not ' })exist at the previous version (030 adds it, 049 drops it)"
    $indexesBefore = if ($has031) { '0' } else { '3' }
    Assert-That ((Get-Value $reportIndexesSql) -eq $indexesBefore) "the report indexes should $(if ($has031) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasNoticeTableSql) -eq $noticeTableBefore) "steward_notices should $(if ($has032) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasAttemptTableSql) -eq $attemptTableBefore) "unidentified_intake_attempts should $(if ($has033) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasAttemptCountSql) -eq $attemptCountBefore) "unidentified_intake_attempts.attempt_count and last_seen_at should $(if ($has034) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasQuarantineTablesSql) -eq $quarantineTablesBefore) "the quarantine tables should $(if ($has036) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasReportTableSql) -eq $reportTableBefore) "audit_reports should $(if ($has037) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasAppendOnlySql) -eq $(if ($has037) { '0' } else { '4' })) "the append-only triggers should $(if ($has037) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasFilterColumnsSql) -eq $filterColumnsBefore) "the quarantine filter columns should $(if ($has038) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasHeldTablesSql) -eq $heldTablesBefore) "the held-redaction tables should $(if ($has043) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasHoldColumnSql) -eq $holdColumnBefore) "access_requests.hold_id should $(if ($has044) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasRecordsSql) -eq $recordsBefore) 'records should not exist at the previous version'
    Assert-That ((Get-Value $hasObjectVersionSql) -eq $objectVersionBefore) "document_crypto_metadata.object_version should $(if ($has047) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasSeatsTableSql) -eq $seatsTableBefore) "usage_named_seats should $(if ($has046) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasAnchorTableSql) -eq $anchorTableBefore) "usage_export_anchor should $(if ($has045) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasRestrictionIndexesSql) -eq $restrictionIndexesBefore) "the restrictions indexes should $(if ($has042) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasActivityTablesSql) -eq $activityTablesBefore) "the activity report tables should $(if ($has041) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasStorageTableSql) -eq $storageTableBefore) "report_storage_counts should $(if ($has040) { 'not ' })exist at the previous version"
    Assert-That ((Get-Value $hasCountColumnsSql) -eq $countColumnsBefore) "the quarantine count columns should $(if ($has039) { 'not ' })exist at the previous version"
    $prevCount = Get-Value 'select count(*) from databasechangelog;'
    $missing = @(); if ($has023) { $missing += 'no sensitivity_level' }; if ($has024) { $missing += 'no record_sensitivity_levels' }; if ($has025) { $missing += 'no role tables' }; if ($has026) { $missing += 'no legal_holds' }; if ($has027) { $missing += 'no access_requests' }; if ($has028) { $missing += 'no sensitivity_level_changes' }; if ($has029) { $missing += 'no document_duplicate_receipts' }; if ($has030) { $missing += 'no tenants.time_zone' }; if ($has031) { $missing += 'no report indexes' }; if ($has032) { $missing += 'no steward_notices' }; if ($has033) { $missing += 'no unidentified_intake_attempts' }; if ($has034) { $missing += 'no attempt counts' }; if ($has036) { $missing += 'no quarantine tables' }; if ($has037) { $missing += 'no audit report register, audit not append-only' }
    Write-Step "1. Previous version (changesets up to $($lastPrevious.Substring(0, 3)))" $w.Elapsed.TotalSeconds "$prevCount changesets, last $last, $($missing -join ', ')"

    # ------------------------------------------------------------ 2. data at the previous version
    $w = [System.Diagnostics.Stopwatch]::StartNew()
    $null = Invoke-Sql -Database $db -AsOwner -Sql @"
insert into tenants(tenant_id, tenant_key, display_name, status) values ('10000000-0000-0000-0000-000000000001', 'upgrade-test', 'Upgrade test', 'ACTIVE');
insert into ingestion_sources(source_id, tenant_id, source_key, display_name, status, auth_type)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'loans', 'Loans', 'ACTIVE', 'JWT_BEARER');
insert into submissions(submission_id, tenant_id, source_id, source_submission_id, expected_document_count, status)
  values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sub-1', 4, 'COMPLETE');
insert into documents(document_id, tenant_id, submission_id, source_id, source_document_id, original_filename, media_type,
                      content_sha256, content_size_bytes, status, available_at, page_count, deleted_at, deletion_reason)
values ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'd1', 'a.pdf', 'application/pdf', repeat('a', 64), 100, 'AVAILABLE', now(), 3, null, null),
       ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'd2', 'b.pdf', 'application/pdf', repeat('b', 64), 200, 'RECEIVED', null, null, null, null),
       ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'd3', 'c.pdf', 'application/pdf', repeat('c', 64), 300, 'PROCESSING_FAILED', null, null, null, null),
       ('40000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'd4', 'd.pdf', 'application/pdf', repeat('d', 64), 400, 'EXPIRED_DELETED', null, null, now(), 'RETENTION_EXPIRED');
"@
    if (-not $has023) {
        # The level column exists already: give the documents different levels, which 024 must leave alone.
        $null = Invoke-Sql -Database $db -AsOwner -Sql "update documents set sensitivity_level = 'CONFIDENTIAL' where source_document_id = 'd1'; update documents set sensitivity_level = 'HIGHLY_CONFIDENTIAL' where source_document_id = 'd2';"
    }
    # Task 0033: an uncorrected copy received before 032 (task 0032 kept it in the audit only); 032 makes it a notice.
    if ($has032) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, occurred_at, outcome, safe_details) values ('$oldCopyEvent', '10000000-0000-0000-0000-000000000001', 'SOURCE', 'loans-producer', 'DOCUMENT_UNCORRECTED_COPY_RECEIVED', 'DOCUMENT', '40000000-0000-0000-0000-000000000001', now() - interval '2 days', 'SUCCESS', jsonb_build_object('sourceId', '20000000-0000-0000-0000-000000000001', 'submissionId', '30000000-0000-0000-0000-000000000001'));"
    }
    # Task 0052: an incident with two rows (one released) written at 038, before the counts: 039 must give them their
    # received time and count them on the incident (their level comes later, from the application's job).
    if ($has039 -and -not $has036) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql @"
insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status)
  values ('$scaleIncident', '10000000-0000-0000-0000-000000000001', 'Before the counts', 'Written at 038', 'DOCUMENT', 'stan', now() - interval '1 hour', 'OPEN');
insert into quarantined_documents(quarantine_id, tenant_id, incident_id, document_id, quarantined_by, quarantined_at, released_by, released_at, release_reason)
  values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '$scaleIncident', '40000000-0000-0000-0000-000000000001', 'stan', now() - interval '1 hour', null, null, null),
         (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '$scaleIncident', '40000000-0000-0000-0000-000000000002', 'stan', now() - interval '1 hour', 'stan', now(), 'Checked ok');
"@
    }
    # Task 0039 part 2: attempts written at 033, one row per request. 034 must merge the three of the same key in the
    # same minute (A, at :10, :20 and :40), and the two without a tenant or a caller address (N); the next minute (A
    # at 10:16), another code (B) and another tenant (T, none) stay rows of their own.
    if ($has034 -and -not $has033) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql @"
insert into unidentified_intake_attempts(attempt_id, tenant_id, occurred_at, caller_address, method, address, status, code, reference) values
 ('b0000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '2026-11-20 10:15:20+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-001', 'ref-a2'),
 ('b0000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '2026-11-20 10:15:10+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-001', 'ref-a1'),
 ('b0000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '2026-11-20 10:15:40+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-001', 'ref-a3'),
 ('b0000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '2026-11-20 10:16:05+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-001', 'ref-a4'),
 ('b0000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', '2026-11-20 10:15:30+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-003', 'ref-b1'),
 ('b0000000-0000-0000-0000-0000000000c1', null, '2026-11-20 10:15:50+00', '198.51.100.7', 'GET', '/api/v1/ingestion/submissions/{id}', 401, 'SDV-AUT-001', 'ref-t1'),
 ('b0000000-0000-0000-0000-0000000000d1', null, '2026-11-20 10:15:01+00', null, 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-006', 'ref-n1'),
 ('b0000000-0000-0000-0000-0000000000d2', null, '2026-11-20 10:15:59+00', null, 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-006', 'ref-n2');
"@
        Assert-That ((Get-Value 'select count(*) from unidentified_intake_attempts;') -eq '8') 'the attempts at 033 were not written'
    }
    # Task 0028: with legal_holds already there, a released hold placed before 027 must keep every column it had.
    $holdsOldColumnsSql = "select count(*) || ':' || coalesce(md5(string_agg(row(hold_id, tenant_id, document_id, reason, placed_by, placed_at, released_by, released_at)::text, '|' order by hold_id)), '') from legal_holds;"
    if (-not $has026) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into legal_holds(hold_id, tenant_id, document_id, reason, placed_by, placed_at, released_by, released_at) values ('80000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Litigation', 'admin', now() - interval '1 day', 'admin', now());"
        $holdsBefore = Get-Value $holdsOldColumnsSql
        Assert-That ($holdsBefore -match '^1:[0-9a-f]{32}$') "legal_holds fingerprint looks wrong: $holdsBefore"
    }
    # Task 0029: with access_requests already there, a request made before 028 must keep every column it had.
    $requestsOldColumnsSql = "select count(*) || ':' || coalesce(md5(string_agg((to_jsonb(x) - 'record_key' - 'record_key_sha256' - 'record_id')::text, '|' order by x.request_id)), '') from access_requests x;"
    if (-not $has027) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into access_requests(request_id, tenant_id, kind, document_id, requested_level, reason, requested_by, requested_at, status, expires_at) values ('90000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'LOWER_LEVEL', '40000000-0000-0000-0000-000000000001', 'STANDARD', 'Marked by mistake', 'steward', now(), 'PENDING', now() + interval '7 days');"
        $requestsBefore = Get-Value $requestsOldColumnsSql
        Assert-That ($requestsBefore -match '^1:[0-9a-f]{32}$') "access_requests fingerprint looks wrong: $requestsBefore"
    }
    # Task 0031: with sensitivity_level_changes already there, a level change made before 029 must keep every column.
    $changesOldColumnsSql = "select count(*) || ':' || coalesce(md5(string_agg((to_jsonb(x) - 'record_key' - 'record_key_sha256' - 'record_id')::text, '|' order by x.change_id)), '') from sensitivity_level_changes x;"
    if (-not $has028) {
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into sensitivity_level_changes(change_id, tenant_id, scope, document_id, direction, from_level, to_level, reason, changed_by, changed_at) values ('a0000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'DOCUMENT', '40000000-0000-0000-0000-000000000001', 'RAISED', 'CONFIDENTIAL', 'HIGHLY_CONFIDENTIAL', 'Salary details', 'steward', now());"
        $changesBefore = Get-Value $changesOldColumnsSql
        Assert-That ($changesBefore -match '^1:[0-9a-f]{32}$') "sensitivity_level_changes fingerprint looks wrong: $changesBefore"
    }
    $docsBefore = Get-Value $documentsOldColumnsSql
    $othersBefore = Get-Value $otherTablesSql
    if ($has049) {
        # Task 0081: an entity's own zone moves to identity. One tenant with its own zone and its identity row without one, when
        # the previous version's database has identity's tables (every database since task 0041; this script's has Liquibase's only).
        $script:zoneCopy = (Get-Value "select (to_regclass('idn_entity') is not null)::text;") -eq 'true'
        if ($script:zoneCopy) { $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into idn_customer(tenant_id, name) values ('TEN-UPGRADE-0049', 'Upgrade 0049') on conflict do nothing; insert into idn_entity(slot_id, entity_uuid, tenant_id, status) values ('ENT-UPGRADE-0049', '10000000-0000-0000-0000-000000000001', 'TEN-UPGRADE-0049', 'NOT_ACTIVATED') on conflict do nothing; update idn_entity set time_zone = null where entity_uuid = '10000000-0000-0000-0000-000000000001'; update tenants set time_zone = 'America/Chicago' where tenant_id = '10000000-0000-0000-0000-000000000001';" }
    }
    $tenantsBefore = Get-Value $tenantsOldColumnsSql
    Assert-That ($tenantsBefore -match '^[1-9][0-9]*:[0-9a-f]{32}$') "tenants fingerprint looks wrong: $tenantsBefore"
    # The fingerprints must really hold the rows, or "unchanged" below would prove nothing.
    Assert-That ($docsBefore -match '^4:[0-9a-f]{32}$') "documents fingerprint looks wrong: $docsBefore"
    Assert-That ($othersBefore -match '(^|,)ingestion_sources=1:[0-9a-f]{32}(,|$)') "table fingerprints look wrong: $othersBefore"
    $levelsNote = if ($has023) { '' } else { '; levels CONFIDENTIAL, HIGHLY_CONFIDENTIAL, STANDARD, STANDARD' }
    Write-Step '2. Data at the previous version' $w.Elapsed.TotalSeconds "4 documents (available, received, failed, deleted)$levelsNote"

    # ------------------------------------------------------------ 3. schema step
    $st = Invoke-SchemaStep @('status')
    Assert-That ($st.Code -eq 0) "status failed: $($st.Err.Trim())"
    $wouldRun = ([regex]::Match($st.Out, '(\d+) changesets would run')).Groups[1].Value
    # Task 0041: the earlier version has no platform-core tables, so status also lists their versions (task 0057: five, identity V4).
    Assert-That ($wouldRun -eq [string]($newChangesets.Count + $platformRuns.Count)) "status should list $($newChangesets.Count) changesets ($($newChangesets -join ', ')) and the $($platformRuns.Count) platform versions, said: $($st.Out.Trim())"
    foreach ($c in $platformRuns) { Assert-That ($st.Out.Contains($c)) "status does not list $c" }
    foreach ($c in $newChangesets) { Assert-That ($st.Out.Contains($c)) "status does not list $c" }
    Write-Step '3a. Schema step status' $st.Seconds "$wouldRun would run: $($newChangesets -join ', ')"

    $sqlUpgrade = Join-Path $run 'schema-upgrade.sql'
    $sq = Invoke-SchemaStep @('sql', '-Output', $sqlUpgrade)
    Assert-That ($sq.Code -eq 0 -and (Test-Path $sqlUpgrade)) "sql failed: $($sq.Err.Trim())"
    $upgradeText = Get-Content -Raw $sqlUpgrade
    if ($has023) {
        Assert-That ($upgradeText -match "add column if not exists sensitivity_level text not null default 'STANDARD'") 'the reviewable SQL lacks the new column'
        Assert-That ($upgradeText -match 'ck_documents_sensitivity_level') 'the reviewable SQL lacks the check constraint'
    }
    if ($has024) {
        Assert-That ($upgradeText -match 'create table if not exists record_sensitivity_levels') 'the reviewable SQL lacks record_sensitivity_levels'
        foreach ($c in @('ck_record_sensitivity_levels_level', 'ck_record_sensitivity_levels_key_sha256', 'uq_record_sensitivity_levels_record', 'fk_record_sensitivity_levels_source')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has025) {
        foreach ($c in ($roleTables | ForEach-Object { "create table $_" }) + @('uq_role_conflict_problems', 'ck_role_conflict_problems_seen', 'idx_role_conflict_problems_tenant_seen', 'idx_role_mapping_notices_tenant_time')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has026) {
        foreach ($c in @('create table legal_holds', 'fk_legal_holds_document', 'ck_legal_holds_reason', 'ck_legal_holds_release', 'ck_legal_holds_times', 'uq_legal_holds_active', 'idx_legal_holds_tenant_active')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has027) {
        foreach ($c in @('add column if not exists placed_by_display_name', 'add column if not exists released_by_display_name', 'create table access_requests',
                'ck_access_requests_target', 'ck_access_requests_not_own', 'ck_access_requests_used', 'idx_access_requests_pending',
                'idx_access_requests_grants', 'uq_access_requests_pending_document', 'uq_access_requests_pending_record')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has028) {
        foreach ($c in @('create table sensitivity_level_changes', 'ck_level_changes_target', 'ck_level_changes_from', 'ck_level_changes_request',
                'ck_level_changes_reason', 'fk_level_changes_document', 'idx_level_changes_document', 'idx_level_changes_record')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has029) {
        foreach ($c in @('create table document_duplicate_receipts', 'fk_duplicate_receipts_submission', 'fk_duplicate_receipts_document',
                'ck_duplicate_receipts_identity', 'ck_duplicate_receipts_sha', 'ck_duplicate_receipts_level', 'ck_duplicate_receipts_outcome',
                'uq_duplicate_receipts_source_document', 'uq_duplicate_receipts_idempotency', 'idx_duplicate_receipts_received',
                'idx_duplicate_receipts_submission')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has030) {
        foreach ($c in @('add column time_zone', 'ck_tenants_time_zone')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has031) {
        foreach ($c in $reportIndexes) {
            Assert-That ($upgradeText.Contains("create index concurrently $c")) "the reviewable SQL lacks create index concurrently $c"
        }
    }
    if ($has032) {
        foreach ($c in @('create table steward_notices', 'fk_steward_notices_source', 'ck_steward_notices_kind', 'ck_steward_notices_read_by',
                'uq_steward_notices_event', 'idx_steward_notices_tenant_created', 'insert into steward_notices')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has033) {
        foreach ($c in @('create table unidentified_intake_attempts', 'ck_unidentified_intake_attempts_status',
                'idx_unidentified_intake_attempts_time', 'idx_unidentified_intake_attempts_tenant_time')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has034) {
        foreach ($c in @('add column attempt_count', 'add column last_seen_at', 'ck_unidentified_intake_attempts_count',
                'ck_unidentified_intake_attempts_last_seen', 'create unique index uq_unidentified_intake_attempts_minute')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has036) {
        foreach ($c in @('create table quarantine_incidents', 'create table quarantined_documents', 'create table quarantine_release_requests',
                'uq_quarantined_documents_active', 'uq_quarantine_release_requests_pending', 'ck_quarantine_release_requests_not_own')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has037) {
        foreach ($c in @('create table audit_reports', 'ck_audit_reports_fingerprint', 'create function sdv_refuse_append_only_change',
                'trg_audit_events_append_only', 'trg_audit_reports_append_only', 'revoke update, delete, truncate')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has038) {
        foreach ($c in @('add column filter_received_from', 'add column cutoff_received_at', 'add column cursor_document_id',
                'ck_quarantine_incidents_filter', 'ck_quarantine_incidents_prepared', 'idx_quarantine_incidents_filter_open',
                'idx_quarantine_incidents_preparing', 'idx_quarantined_documents_released')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has039) {
        foreach ($c in @('add column level', 'add column received_at', 'add column document_count', 'add column release_request_id',
                'ck_quarantined_documents_level', 'ck_quarantine_incidents_counts', 'fk_quarantine_incidents_release_request',
                'idx_quarantined_documents_page_in_force', 'idx_quarantined_documents_page_released', 'idx_quarantined_documents_document',
                'idx_quarantined_documents_level_missing', 'idx_quarantine_incidents_releasing', 'create function sdv_quarantine_counts',
                'trg_quarantined_documents_counts_insert', 'trg_quarantined_documents_counts_update')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has050) { Assert-That ($upgradeText.Contains('add column link_request_id')) 'the reviewable SQL lacks 050' }
    if ($has051) { Assert-That ($upgradeText.Contains('create table role_holders')) 'the reviewable SQL lacks 051' }
    if ($has052) { Assert-That ($upgradeText.Contains('create table first_start_attempts')) 'the reviewable SQL lacks 052' }
    if ($has054) { Assert-That ($upgradeText.Contains('create table usage_active_seats')) 'the reviewable SQL lacks 054' }
    if ($has055) { Assert-That ($upgradeText.Contains('create table it_look_grants') -and $upgradeText.Contains('create table support_sessions')) 'the reviewable SQL lacks 055' }
    if ($has056) { Assert-That ($upgradeText.Contains('alter table access_requests add column decline_reason') -and $upgradeText.Contains('alter table quarantine_release_requests add column decline_reason')) 'the reviewable SQL lacks 056' }
    if ($has057) { Assert-That ($upgradeText.Contains('drop constraint support_sessions_end_reason_check') -and $upgradeText.Contains('add constraint ck_support_session_end_reason')) 'the reviewable SQL lacks 057' }
    if ($has059) { Assert-That ($upgradeText.Contains('add constraint fk_quarantined_documents_release_request')) 'the reviewable SQL lacks 059' }
    if ($has060) { Assert-That ($upgradeText.Contains('create table audit_seal_keys') -and $upgradeText.Contains('create table audit_seals') -and $upgradeText.Contains('create table audit_chain_heads')) 'the reviewable SQL lacks 060' }
    if ($has058) { Assert-That ($upgradeText.Contains('create table access_request_reads') -and $upgradeText.Contains('create table access_request_notice_marks')) 'the reviewable SQL lacks 058' }
    if ($has053) { Assert-That ($upgradeText.Contains('create table document_redaction_history') -and $upgradeText.Contains('add column retention_previous_status')) 'the reviewable SQL lacks 053' }
    if ($has049) { Assert-That ($upgradeText.Contains('create table notification_recipients') -and $upgradeText.Contains('drop column time_zone') -and $upgradeText.Contains('notif_schema_version')) 'the reviewable SQL lacks 049 or the notifications run' }
    if ($has048) { Assert-That ($upgradeText.Contains('create table records') -and $upgradeText.Contains('drop table business_metadata_values')) 'the reviewable SQL lacks records' }
    if ($has047) { Assert-That ($upgradeText.Contains('add column object_version')) 'the reviewable SQL lacks add column object_version' }
    if ($has046) { Assert-That ($upgradeText.Contains('create table usage_named_seats')) 'the reviewable SQL lacks create table usage_named_seats' }
    if ($has045) { Assert-That ($upgradeText.Contains('create table usage_export_anchor')) 'the reviewable SQL lacks create table usage_export_anchor' }
    if ($has044) {
        foreach ($c in @('add column hold_id', 'RELEASE_HOLD', 'ck_access_requests_hold')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has043) {
        foreach ($c in @('create table held_redactions', 'create table sealed_originals', 'ck_access_requests_kind', 'add column access_request_id')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has042) {
        foreach ($c in @('create index idx_record_levels_restricted', 'create index idx_level_changes_recent')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has041) {
        foreach ($c in @('create table report_activity_counts', 'create table report_activity_days', 'ck_report_activity_counts_kind',
                'create table report_activity_people', 'ck_report_activity_people_counts', 'idx_report_activity_counts_day', 'idx_report_activity_people_day')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    if ($has040) {
        foreach ($c in @('create table report_storage_counts', 'ck_report_storage_counts_took', 'ck_report_storage_counts_object')) {
            Assert-That ($upgradeText.Contains($c)) "the reviewable SQL lacks $c"
        }
    }
    Assert-That (-not ($upgradeText -match "::$lastPrevious::")) 'the reviewable SQL repeats an already applied changeset'
    Assert-That ((Get-Value $hasColumnSql) -eq $hasColumn) 'sql changed the database (documents)'
    Assert-That ((Get-Value $hasTableSql) -eq $recordTableBefore) 'sql changed the database (record_sensitivity_levels)'
    Assert-That ((Get-Value $hasRoleTablesSql) -eq $roleTablesBefore) 'sql changed the database (role tables)'
    Assert-That ((Get-Value $hasHoldTableSql) -eq $holdTableBefore) 'sql changed the database (legal_holds)'
    Assert-That ((Get-Value $hasRequestTableSql) -eq $requestTableBefore) 'sql changed the database (access_requests)'
    Assert-That ((Get-Value $hasChangeTableSql) -eq $changeTableBefore) 'sql changed the database (sensitivity_level_changes)'
    Assert-That ((Get-Value $hasDuplicateTableSql) -eq $duplicateTableBefore) 'sql changed the database (document_duplicate_receipts)'
    Assert-That ((Get-Value $hasTimeZoneSql) -eq $(if ((-not $has030) -and $has049) { '1' } else { '0' })) 'sql changed the database (tenants.time_zone)'
    Assert-That ((Get-Value $reportIndexesSql) -eq $indexesBefore) 'sql changed the database (report indexes)'
    Assert-That ((Get-Value $hasNoticeTableSql) -eq $noticeTableBefore) 'sql changed the database (steward_notices)'
    Assert-That ((Get-Value $hasAttemptTableSql) -eq $attemptTableBefore) 'sql changed the database (unidentified_intake_attempts)'
    Assert-That ((Get-Value $hasAttemptCountSql) -eq $attemptCountBefore) 'sql changed the database (attempt counts)'
    Assert-That ((Get-Value $hasQuarantineTablesSql) -eq $quarantineTablesBefore) 'sql changed the database (quarantine tables)'
    Assert-That ((Get-Value $hasReportTableSql) -eq $reportTableBefore) 'sql changed the database (audit_reports)'
    Assert-That ((Get-Value $hasFilterColumnsSql) -eq $filterColumnsBefore) 'sql changed the database (quarantine filter columns)'
    Write-Step '3b. Schema step sql (the SQL to review)' $sq.Seconds "only $($newChangesets.ForEach({ $_.Substring(0, 3) }) -join ' and '); database unchanged"

    if ($has048) {
        # Task 0078: a database that holds values of before is refused and unchanged; without them its levels go to the records by ID.
        $w = [System.Diagnostics.Stopwatch]::StartNew()
        $null = Invoke-Sql -Database $db -AsOwner -Sql @"
insert into metadata_field_definitions(definition_id, tenant_id, source_id, field_key, version, display_label, field_type, required, business_identifier, searchable, normalization, search_mode)
  select '48000000-0000-0000-0000-000000000001', s.tenant_id, s.source_id, 'contractNumber', 1, 'Contract number', 'TEXT', true, true, true, 'TRIM', 'EXACT' from submissions s order by s.submission_id limit 1;
insert into business_metadata_values(metadata_value_id, tenant_id, source_id, submission_id, definition_id, field_key, definition_version, stored_value, normalized_value)
  select gen_random_uuid(), s.tenant_id, s.source_id, s.submission_id, '48000000-0000-0000-0000-000000000001', 'contractNumber', 1, 'kept', 'kept' from submissions s order by s.submission_id limit 1;
insert into record_sensitivity_levels(record_level_id, tenant_id, source_id, record_key, record_key_sha256, sensitivity_level, set_by, set_at, updated_at)
  select gen_random_uuid(), s.tenant_id, s.source_id, k.key, encode(sha256(convert_to(k.key, 'UTF8')), 'hex'), k.level, 'SOURCE', now(), now()
    from (select * from submissions order by submission_id limit 1) s, lateral (values ('submission:' || s.submission_id, 'CONFIDENTIAL'), ('identifiers:[["contractNumber","1"]]', 'HIGHLY_CONFIDENTIAL')) k(key, level);
"@
        $submissionsBefore = Get-Value $submissionsOldColumnsSql
        $refused = Invoke-SchemaStep @('update')
        Assert-That ($refused.Code -ne 0 -and ($refused.Err + $refused.Out) -match 'does not move') "a database with values of before should be refused: $($refused.Err.Trim())"
        Assert-That ((Get-Value $hasRecordsSql) -eq '0' -and (Get-Value "select stored_value from business_metadata_values;") -eq 'kept') 'a refused update should change nothing'
        $null = Invoke-Sql -Database $db -AsOwner -Sql 'delete from business_metadata_values;'
        $refused = Invoke-SchemaStep @('update')
        Assert-That ($refused.Code -ne 0 -and ($refused.Err + $refused.Out) -match 'does not move') 'definitions of before without the case field tables should be refused'
        $null = Invoke-Sql -Database $db -AsOwner -Sql 'delete from metadata_field_definitions;'
        Write-Step '3d. A database with values of before' $w.Elapsed.TotalSeconds 'refused twice, nothing changed'
    }
    $up = Invoke-SchemaStep @('update')
    Assert-That ($up.Code -eq 0) "update failed: $($up.Err.Trim()) $($up.Out.Trim())"
    Write-Step '3c. Schema step update' $up.Seconds (($up.Out.Trim() -split "`n" | Select-Object -Last 1).Trim())

    # ------------------------------------------------------------ 4. after the upgrade
    $w = [System.Diagnostics.Stopwatch]::StartNew()
    Assert-That ((Get-Value $documentsOldColumnsSql) -eq $docsBefore) 'a document column that existed before changed'
    Assert-That ((Get-Value $otherTablesSql) -eq $othersBefore) 'a table other than documents and record_sensitivity_levels changed'
    Assert-That ((Get-Value $tenantsOldColumnsSql) -eq $tenantsBefore) 'a tenant column that existed before changed'
    if ($has023) {
        $levels = Get-Value "select string_agg(sensitivity_level, ',' order by document_id) from documents;"
        Assert-That ($levels -eq 'STANDARD,STANDARD,STANDARD,STANDARD') "every existing document should be STANDARD, got $levels"
        $column = Get-Value "select is_nullable || ' ' || data_type || ' ' || column_default from information_schema.columns where table_name = 'documents' and column_name = 'sensitivity_level';"
        Assert-That ($column -eq "NO text 'STANDARD'::text") "the column should be text, not null, default STANDARD; is $column"
        foreach ($bad in @('confidential', 'Confidential', 'SECRET', '')) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "update documents set sensitivity_level = '$bad' where source_document_id = 'd1';"
            Assert-That ($r.Code -ne 0 -and $r.Err -match 'ck_documents_sensitivity_level') "the check should refuse '$bad'"
        }
        $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "update documents set sensitivity_level = null where source_document_id = 'd1';"
        Assert-That ($r.Code -ne 0 -and $r.Err -match 'not-null') 'the column should refuse null'
        $null = Invoke-Sql -Database $db -AsOwner -Sql "begin; update documents set sensitivity_level = 'CONFIDENTIAL' where source_document_id = 'd1'; update documents set sensitivity_level = 'HIGHLY_CONFIDENTIAL' where source_document_id = 'd2'; rollback;"
        Write-Step '4a. After 023: existing documents STANDARD' $w.Elapsed.TotalSeconds 'not null, default STANDARD; check refuses lower-case, unknown, blank and null'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has024) {
        Assert-That ((Get-Value $hasTableSql) -eq '1') 'record_sensitivity_levels was not created'
        Assert-That ((Get-Value 'select count(*) from record_sensitivity_levels;') -eq '0') 'record_sensitivity_levels should start empty'
        if (-not $has023) {
            $levels = Get-Value "select string_agg(sensitivity_level, ',' order by document_id) from documents;"
            Assert-That ($levels -eq 'CONFIDENTIAL,HIGHLY_CONFIDENTIAL,STANDARD,STANDARD') "document levels should be unchanged, got $levels"
        }
        $nullable = Get-Value "select string_agg(column_name || ':' || is_nullable, ',' order by ordinal_position) from information_schema.columns where table_name = 'record_sensitivity_levels';"
        Assert-That ($nullable -eq 'record_level_id:NO,tenant_id:NO,source_id:NO,record_key:NO,record_key_sha256:NO,sensitivity_level:NO,reason:YES,set_by:NO,set_at:NO,updated_at:NO') "unexpected columns: $nullable"

        # The application computes the SHA-256 over the key's UTF-8 bytes (RecordKeyTest pins sha256('abc')); the
        # database check must agree, also for a non-ASCII value. The value is built from code points on both sides so
        # no console code page is involved.
        Assert-That ((Get-Value "select encode(sha256(convert_to('abc', 'UTF8')), 'hex');") -eq 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') 'the database SHA-256 of abc is wrong'
        $key = 'identifiers:[["name","Zo' + [char]0x00EB + '"]]'
        $sha = -join ([System.Security.Cryptography.SHA256]::Create().ComputeHash([System.Text.Encoding]::UTF8.GetBytes($key)) | ForEach-Object { $_.ToString('x2') })
        $dbSha = Get-Value "select encode(sha256(convert_to('identifiers:[[""name"",""Zo' || chr(235) || '""]]', 'UTF8')), 'hex');"
        Assert-That ($dbSha -eq $sha) "the database and the application disagree on the SHA-256 of a non-ASCII key ($dbSha vs $sha)"

        $t = "'10000000-0000-0000-0000-000000000001'"; $s = "'20000000-0000-0000-0000-000000000001'"
        $k = "'identifiers:[[""contractNumber"",""300000000076""]]'"
        $insert = { param($id, $key, $level, $source)
            "insert into record_sensitivity_levels(record_level_id, tenant_id, source_id, record_key, record_key_sha256, sensitivity_level, reason, set_by, set_at, updated_at) " +
            "values ('$id', $t, $source, $key, encode(sha256(convert_to($key, 'UTF8')), 'hex'), '$level', null, 'SOURCE', now(), now())" }
        $first = & $insert '50000000-0000-0000-0000-000000000001' $k 'CONFIDENTIAL' $s
        $null = Invoke-Sql -Database $db -AsOwner -Sql "begin; $first; $(& $insert '50000000-0000-0000-0000-000000000002' $k 'HIGHLY_CONFIDENTIAL' $s) on conflict (tenant_id, source_id, record_key_sha256) do nothing; select 1/(case when (select count(*) from record_sensitivity_levels) = 1 and (select sensitivity_level from record_sensitivity_levels) = 'CONFIDENTIAL' then 1 else 0 end); rollback;"
        $refusals = [ordered]@{
            'ck_record_sensitivity_levels_level'      = (& $insert '50000000-0000-0000-0000-000000000003' $k 'confidential' $s)
            'ck_record_sensitivity_levels_key_sha256' = "insert into record_sensitivity_levels(record_level_id, tenant_id, source_id, record_key, record_key_sha256, sensitivity_level, set_by, set_at, updated_at) values ('50000000-0000-0000-0000-000000000004', $t, $s, $k, repeat('0', 64), 'STANDARD', 'SOURCE', now(), now())"
            'uq_record_sensitivity_levels_record'     = "$first; $(& $insert '50000000-0000-0000-0000-000000000005' $k 'STANDARD' $s)"
            'fk_record_sensitivity_levels_source'     = (& $insert '50000000-0000-0000-0000-000000000006' $k 'STANDARD' "'20000000-0000-0000-0000-000000000099'")
            'ck_record_sensitivity_levels_key'        = (& $insert '50000000-0000-0000-0000-000000000007' "''" 'STANDARD' $s)
        }
        foreach ($name in $refusals.Keys) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "begin; $($refusals[$name]); rollback;"
            Assert-That ($r.Code -ne 0 -and $r.Err -match $name) "$name should refuse the row; got exit $($r.Code): $($r.Err.Trim())"
        }
        Assert-That ((Get-Value 'select count(*) from record_sensitivity_levels;') -eq '0') 'a check row was left behind'
        Write-Step '4b. After 024: record_sensitivity_levels' $w.Elapsed.TotalSeconds 'empty; checks refuse bad level, wrong SHA, duplicate, unknown source, blank key; SHA agrees'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has025) {
        Assert-That ((Get-Value $hasRoleTablesSql) -eq '3') 'the three role tables were not created'
        foreach ($table in $roleTables) { Assert-That ((Get-Value "select count(*) from $table;") -eq '0') "$table should start empty" }
        $t = "'10000000-0000-0000-0000-000000000001'"
        # The statements JdbcRoleGovernanceRepository runs, with literal values. A second sighting adds no row (the
        # insert does nothing) and the update counts it; the mapping upsert keeps one row per role.
        $conflictInsert = { param($id)
            "insert into role_conflict_problems(problem_id, tenant_id, subject, display_name, resolved_from, held_roles, withheld_roles, broken_rules, first_seen_at, last_seen_at, occurrences) " +
            "values ('$id', $t, 'person-1', 'Pat Lee', 'LOGIN_GROUPS', 'BUSINESS_ADMIN,BUSINESS_USER,RESTRICTED_STEWARD', 'BUSINESS_ADMIN,RESTRICTED_STEWARD', 'RESTRICTED_STEWARD_NOT_ADMIN', now(), now(), 1)" }
        $onConflict = ' on conflict (tenant_id, subject, resolved_from, held_roles) do nothing'
        $repositorySql = @"
begin;
$(& $conflictInsert '60000000-0000-0000-0000-000000000001')$onConflict;
$(& $conflictInsert '60000000-0000-0000-0000-000000000002')$onConflict;
update role_conflict_problems set last_seen_at = greatest(last_seen_at, now()), occurrences = occurrences + 1, display_name = coalesce(null, display_name), withheld_roles = 'BUSINESS_ADMIN,RESTRICTED_STEWARD', broken_rules = 'RESTRICTED_STEWARD_NOT_ADMIN'
 where tenant_id = $t and subject = 'person-1' and resolved_from = 'LOGIN_GROUPS' and held_roles = 'BUSINESS_ADMIN,BUSINESS_USER,RESTRICTED_STEWARD';
select 1/(case when (select count(*) from role_conflict_problems) = 1 and (select occurrences from role_conflict_problems) = 2 and (select display_name from role_conflict_problems) = 'Pat Lee' then 1 else 0 end);
insert into role_group_mappings_seen(role_name, login_groups, recorded_at) values ('RESTRICTED_STEWARD', '', now())
  on conflict (role_name) do update set login_groups = excluded.login_groups, recorded_at = excluded.recorded_at;
insert into role_group_mappings_seen(role_name, login_groups, recorded_at) values ('RESTRICTED_STEWARD', 'hc-readers,vero-restricted', now())
  on conflict (role_name) do update set login_groups = excluded.login_groups, recorded_at = excluded.recorded_at;
select 1/(case when (select count(*) from role_group_mappings_seen) = 1 and (select login_groups from role_group_mappings_seen) = 'hc-readers,vero-restricted' then 1 else 0 end);
insert into role_mapping_notices(notice_id, tenant_id, role_name, groups_before, groups_after, created_at) values ('70000000-0000-0000-0000-000000000001', $t, 'RESTRICTED_STEWARD', null, 'hc-readers,vero-restricted', now());
rollback;
"@
        $null = Invoke-Sql -Database $db -AsOwner -Sql $repositorySql
        $first = & $conflictInsert '60000000-0000-0000-0000-000000000003'
        $roleRefusals = [ordered]@{
            'role_conflict_problems_resolved_from_check' = $first -replace "'LOGIN_GROUPS'", "'SOMEWHERE_ELSE'"
            'role_conflict_problems_held_roles_check'    = $first -replace "'BUSINESS_ADMIN,BUSINESS_USER,RESTRICTED_STEWARD'", "''"
            'role_conflict_problems_occurrences_check'   = $first -replace ', 1\)$', ', 0)'
            'ck_role_conflict_problems_seen'             = $first -replace "now\(\), now\(\), 1\)$", "now(), now() - interval '1 minute', 1)"
            'role_conflict_problems_tenant_id_fkey'      = $first -replace [regex]::Escape($t), "'10000000-0000-0000-0000-000000000099'"
            'uq_role_conflict_problems'                  = "$first; $(& $conflictInsert '60000000-0000-0000-0000-000000000004')"
            'role_mapping_notices_tenant_id_fkey'        = "insert into role_mapping_notices(notice_id, tenant_id, role_name, groups_before, groups_after, created_at) values ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099', 'RESTRICTED_STEWARD', null, '', now())"
        }
        foreach ($name in $roleRefusals.Keys) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "begin; $($roleRefusals[$name]); rollback;"
            Assert-That ($r.Code -ne 0 -and $r.Err -match $name) "$name should refuse the row; got exit $($r.Code): $($r.Err.Trim())"
        }
        foreach ($table in $roleTables) { Assert-That ((Get-Value "select count(*) from $table;") -eq '0') "a check row was left behind in $table" }
        Write-Step '4c. After 025: role tables' $w.Elapsed.TotalSeconds 'empty; repository statements behave; checks refuse bad source, blank roles, count 0, time order, unknown tenant, duplicate'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has026) {
        Assert-That ((Get-Value $hasHoldTableSql) -eq '1') 'legal_holds was not created'
        Assert-That ((Get-Value 'select count(*) from legal_holds;') -eq '0') 'legal_holds should start empty'
        $nullable = Get-Value "select string_agg(column_name || ':' || is_nullable, ',' order by ordinal_position) from information_schema.columns where table_name = 'legal_holds';"
        $holdColumns = 'hold_id:NO,tenant_id:NO,document_id:NO,reason:NO,placed_by:NO,placed_at:NO,released_by:YES,released_at:YES'
        if ($has027) { $holdColumns += ',placed_by_display_name:YES,released_by_display_name:YES' }
        Assert-That ($nullable -eq $holdColumns) "unexpected columns: $nullable"
        $t = "'10000000-0000-0000-0000-000000000001'"; $d = "'40000000-0000-0000-0000-000000000001'"
        $hold = { param($id, $reason, $releasedBy, $releasedAt, $document)
            "insert into legal_holds(hold_id, tenant_id, document_id, reason, placed_by, placed_at, released_by, released_at) " +
            "values ('$id', $t, $document, $reason, 'admin', now(), $releasedBy, $releasedAt)" }
        # A released hold and a new active one for the same document are fine; a second active one is not.
        $null = Invoke-Sql -Database $db -AsOwner -Sql "begin; $(& $hold '80000000-0000-0000-0000-000000000001' "'Litigation'" "'admin'" 'now()' $d); $(& $hold '80000000-0000-0000-0000-000000000002' "'Litigation'" 'null' 'null' $d); $(& $hold '80000000-0000-0000-0000-000000000003' "'$('x' * 500)'" 'null' 'null' "'40000000-0000-0000-0000-000000000002'"); rollback;"
        $holdRefusals = [ordered]@{
            'ck_legal_holds_reason'      = (& $hold '80000000-0000-0000-0000-000000000004' "'ab'" 'null' 'null' $d)
            'ck_legal_holds_reason '     = (& $hold '80000000-0000-0000-0000-000000000005' "' Litigation'" 'null' 'null' $d)
            'value too long'             = (& $hold '80000000-0000-0000-0000-000000000006' "'$('x' * 501)'" 'null' 'null' $d)
            'ck_legal_holds_release'     = (& $hold '80000000-0000-0000-0000-000000000007' "'Litigation'" "'admin'" 'null' $d)
            'ck_legal_holds_times'       = (& $hold '80000000-0000-0000-0000-000000000008' "'Litigation'" "'admin'" "now() - interval '1 minute'" $d)
            'ck_legal_holds_released_by' = (& $hold '80000000-0000-0000-0000-000000000009' "'Litigation'" "''" 'now()' $d)
            'fk_legal_holds_document'    = (& $hold '80000000-0000-0000-0000-000000000010' "'Litigation'" 'null' 'null' "'40000000-0000-0000-0000-000000000099'")
            'uq_legal_holds_active'      = "$(& $hold '80000000-0000-0000-0000-000000000011' "'Litigation'" 'null' 'null' $d); $(& $hold '80000000-0000-0000-0000-000000000012' "'Inquiry'" 'null' 'null' $d)"
        }
        foreach ($key in $holdRefusals.Keys) {
            $name = $key.Trim()
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "begin; $($holdRefusals[$key]); rollback;"
            Assert-That ($r.Code -ne 0 -and $r.Err -match $name) "$name should refuse the row; got exit $($r.Code): $($r.Err.Trim())"
        }
        Assert-That ((Get-Value 'select count(*) from legal_holds;') -eq '0') 'a check row was left behind in legal_holds'
        Write-Step '4d. After 026: legal_holds' $w.Elapsed.TotalSeconds 'empty; history allowed; checks refuse short, padded and long reasons, half a release, release before placing, unknown document, second active hold'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has027) {
        Assert-That ((Get-Value $hasRequestTableSql) -eq '1') 'access_requests was not created'
        Assert-That ((Get-Value 'select count(*) from access_requests;') -eq '0') 'access_requests should start empty'
        $nullable = Get-Value "select string_agg(column_name || ':' || is_nullable, ',' order by ordinal_position) from information_schema.columns where table_name = 'access_requests';"
        Assert-That ($nullable -eq 'request_id:NO,tenant_id:NO,kind:NO,document_id:YES,source_id:YES,record_key:YES,record_key_sha256:YES,requested_level:YES,reason:NO,requested_by:NO,requested_by_display_name:YES,requested_at:NO,status:NO,decided_by:YES,decided_by_display_name:YES,decided_at:YES,expires_at:NO,used_at:YES') "unexpected columns: $nullable"
        if (-not $has026) {
            # The hold placed before 027 keeps every column and gets no name (none is made up).
            Assert-That ((Get-Value $holdsOldColumnsSql) -eq $holdsBefore) 'a legal hold placed before 027 changed'
            Assert-That ((Get-Value "select count(*) from legal_holds where placed_by_display_name is null and released_by_display_name is null;") -eq '1') 'an older hold should have no names'
        }
        Write-Step '4e. After 027: access_requests and hold names' $w.Elapsed.TotalSeconds "empty; hold name columns nullable$(if (-not $has026) { '; the older hold unchanged, no names' })"
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has028) {
        Assert-That ((Get-Value $hasChangeTableSql) -eq '1') 'sensitivity_level_changes was not created'
        Assert-That ((Get-Value 'select count(*) from sensitivity_level_changes;') -eq '0') 'sensitivity_level_changes should start empty'
        $nullable = Get-Value "select string_agg(column_name || ':' || is_nullable, ',' order by ordinal_position) from information_schema.columns where table_name = 'sensitivity_level_changes';"
        Assert-That ($nullable -eq 'change_id:NO,tenant_id:NO,scope:NO,document_id:YES,source_id:YES,record_key:YES,record_key_sha256:YES,direction:NO,from_level:YES,to_level:NO,reason:NO,changed_by:NO,changed_by_display_name:YES,changed_at:NO,access_request_id:YES') "unexpected columns: $nullable"
        if (-not $has027) {
            Assert-That ((Get-Value $requestsOldColumnsSql) -eq $requestsBefore) 'an access request made before 028 changed'
        }
        Write-Step '4g. After 028: sensitivity_level_changes' $w.Elapsed.TotalSeconds "empty$(if (-not $has027) { '; the older access request unchanged' })"
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has029) {
        Assert-That ((Get-Value $hasDuplicateTableSql) -eq '1') 'document_duplicate_receipts was not created'
        Assert-That ((Get-Value 'select count(*) from document_duplicate_receipts;') -eq '0') 'document_duplicate_receipts should start empty'
        $nullable = Get-Value "select string_agg(column_name || ':' || is_nullable, ',' order by ordinal_position) from information_schema.columns where table_name = 'document_duplicate_receipts';"
        Assert-That ($nullable -eq 'duplicate_id:NO,tenant_id:NO,source_id:NO,submission_id:NO,source_document_id:YES,producer_idempotency_key:YES,existing_document_id:NO,content_sha256:NO,content_size_bytes:NO,sent_level:NO,level_outcome:NO,received_at:NO') "unexpected columns: $nullable"
        if (-not $has028) {
            Assert-That ((Get-Value $changesOldColumnsSql) -eq $changesBefore) 'a level change made before 029 changed'
        }
        Write-Step '4h. After 029: document_duplicate_receipts' $w.Elapsed.TotalSeconds "empty$(if (-not $has028) { '; the older level change unchanged' })"
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has030) {
        Assert-That ((Get-Value $hasTimeZoneSql) -eq '1') 'tenants.time_zone was not created'
        $column = Get-Value "select is_nullable || ' ' || data_type || ' ' || character_maximum_length || ' ' || coalesce(column_default, 'no default') from information_schema.columns where table_name = 'tenants' and column_name = 'time_zone';"
        Assert-That ($column -eq 'YES character varying 64 no default') "time_zone should be a nullable varchar(64) without a default; is $column"
        Assert-That ((Get-Value 'select count(*) from tenants where time_zone is not null;') -eq '0') 'every existing tenant should keep the install default (time_zone null)'
        foreach ($bad in @("' UTC'", "'UTC '", "''", "repeat('x', 65)")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "update tenants set time_zone = $bad where tenant_id = '10000000-0000-0000-0000-000000000001';"
            Assert-That ($r.Code -ne 0) "the time_zone check should refuse $bad"
        }
        $null = Invoke-Sql -Database $db -AsOwner -Sql "update tenants set time_zone = 'America/New_York' where tenant_id = '10000000-0000-0000-0000-000000000001'; update tenants set time_zone = null where tenant_id = '10000000-0000-0000-0000-000000000001';"
        Write-Step '4i. After 030: tenants.time_zone' $w.Elapsed.TotalSeconds 'nullable, null for every tenant; check refuses padded, blank and long values'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has031) {
        Assert-That ((Get-Value $reportIndexesSql) -eq '3') 'the three report indexes were not created'
        $invalid = Get-Value ("select count(*) from pg_index i join pg_class c on c.oid = i.indexrelid where not i.indisvalid and c.relname in ('" + ($reportIndexes -join "', '") + "');")
        Assert-That ($invalid -eq '0') 'a report index is INVALID (an interrupted concurrent build)'
        $partial = Get-Value "select indexdef from pg_indexes where indexname = 'idx_audit_events_redaction_old_sha';"
        Assert-That ($partial -match "oldContentSha256" -and $partial -match "DOCUMENT_PERMANENTLY_REDACTED") "the redaction index should be on oldContentSha256, for redactions only: $partial"
        Write-Step '4j. After 031: report indexes' $w.Elapsed.TotalSeconds 'three indexes, valid; the old-checksum index is partial'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has032) {
        Assert-That ((Get-Value $hasNoticeTableSql) -eq '1') 'steward_notices was not created'
        # The uncorrected copy received before became exactly one notice, unread by everyone, for its sending system.
        $notice = Get-Value "select count(*) || ' ' || coalesce(min(kind), '-') || ' ' || coalesce(min(source_id::text), '-') || ' ' || coalesce(min(read_by::text), '-') || ' ' || bool_and(created_at = (select occurred_at from audit_events where audit_event_id = '$oldCopyEvent')) from steward_notices where audit_event_id = '$oldCopyEvent';"
        Assert-That ($notice -eq '1 UNCORRECTED_COPY_RECEIVED 20000000-0000-0000-0000-000000000001 {} true') "the earlier uncorrected copy should be one unread notice at its time: $notice"
        Assert-That ((Get-Value 'select count(*) from steward_notices;') -eq '1') 'only uncorrected copies become notices'
        foreach ($bad in @(
                "insert into steward_notices(notice_id, tenant_id, kind, audit_event_id, created_at) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 'OTHER', '$oldCopyEvent', now());",
                "insert into steward_notices(notice_id, tenant_id, kind, audit_event_id, created_at) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 'UNCORRECTED_COPY_RECEIVED', '$oldCopyEvent', now());",
                "insert into steward_notices(notice_id, tenant_id, kind, audit_event_id, created_at) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 'UNCORRECTED_COPY_RECEIVED', gen_random_uuid(), now());",
                "update steward_notices set read_by = '[]'::jsonb;",
                "update steward_notices set record_identifier = ' ';")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "steward_notices should refuse: $bad"
        }
        Assert-That ((Get-Value 'select max(version) from erl_schema_version;') -eq '3' -and [int](Get-Value 'select count(*) from erl_schema_history where success;') -ge 3) 'the erase log run (task 0080) should be at version 3 and recorded in erl_schema_history'
        Write-Step '4k. After 032: steward_notices' $w.Elapsed.TotalSeconds 'the earlier uncorrected copy is one unread notice; checks refuse a bad kind, a second notice, an unknown event, a bad read_by'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has033) {
        Assert-That ((Get-Value $hasAttemptTableSql) -eq '1') 'unidentified_intake_attempts was not created'
        Assert-That ((Get-Value 'select count(*) from unidentified_intake_attempts;') -eq '0') 'unidentified_intake_attempts should start empty'
        $nullable = Get-Value "select is_nullable from information_schema.columns where table_name = 'unidentified_intake_attempts' and column_name = 'tenant_id';"
        Assert-That ($nullable -eq 'YES') 'an attempt without a tenant must be allowed'
        # After 034 last_seen_at is required too; the rows below hold it, so each fails for the reason named.
        $ls = if ($has034) { ', last_seen_at' } else { '' }; $lsv = if ($has034) { ', now()' } else { '' }
        foreach ($bad in @(
                "insert into unidentified_intake_attempts(attempt_id, occurred_at$ls, method, address, status, code, reference) values (gen_random_uuid(), now()$lsv, 'POST', '/api/v1/ingestion/submissions', 200, 'SDV-AUT-003', 'r');",
                "insert into unidentified_intake_attempts(attempt_id, tenant_id, occurred_at$ls, method, address, status, code, reference) values (gen_random_uuid(), gen_random_uuid(), now()$lsv, 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-003', 'r');",
                "insert into unidentified_intake_attempts(attempt_id, occurred_at$ls, method, address, status, code, reference) values (gen_random_uuid(), now()$lsv, 'POST', '/api/v1/ingestion/submissions', 401, null, 'r');")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "unidentified_intake_attempts should refuse: $bad"
        }
        Write-Step '4l. After 033: unidentified_intake_attempts' $w.Elapsed.TotalSeconds 'empty; tenant optional; checks refuse a status below 400, an unknown tenant, no code'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has034) {
        Assert-That ((Get-Value $hasAttemptCountSql) -eq '2') 'attempt_count and last_seen_at were not added'
        $notNull = Get-Value "select string_agg(column_name || '=' || is_nullable, ',' order by column_name) from information_schema.columns where table_name = 'unidentified_intake_attempts' and column_name in ('attempt_count', 'last_seen_at');"
        Assert-That ($notNull -eq 'attempt_count=NO,last_seen_at=NO') "attempt_count and last_seen_at should be not null: $notNull"
        $index = Get-Value "select count(*) from pg_index i join pg_class c on c.oid = i.indexrelid where c.relname = 'uq_unidentified_intake_attempts_minute' and i.indisunique and i.indisvalid;"
        Assert-That ($index -eq '1') 'the unique minute index is missing or not valid'
        $merged = 'rows written at 033: none'
        if (-not $has033) {
            # A at 10:15 (3 requests, the first kept), B, T and N (2 requests) in that minute; A at 10:16 alone.
            $want = '-/SDV-AUT-006/10:15/2/10:15:59/ref-n1,198.51.100.7/SDV-AUT-001/10:15/3/10:15:40/ref-a1,198.51.100.7/SDV-AUT-003/10:15/1/10:15:30/ref-b1,198.51.100.7/SDV-AUT-001/10:15/1/10:15:50/ref-t1,198.51.100.7/SDV-AUT-001/10:16/1/10:16:05/ref-a4'
            $rows = Get-Value $attemptRowsSql
            Assert-That ($rows -eq $want) "the attempts at 033 should be merged per key and minute: $rows"
            $merged = 'rows written at 033: 8 became 5 (3 and 2 of a key in a minute merged, the first kept)'
            # Checked: removed, so UnidentifiedIntakeAttemptPostgresTest below starts from an empty table.
            $null = Invoke-Sql -Database $db -AsOwner -Sql "delete from unidentified_intake_attempts where reference like 'ref-%';"
        }
        foreach ($bad in @(
                "insert into unidentified_intake_attempts(attempt_id, occurred_at, last_seen_at, attempt_count, method, address, status, code, reference) values (gen_random_uuid(), now(), now(), 0, 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-003', 'r');",
                "insert into unidentified_intake_attempts(attempt_id, occurred_at, last_seen_at, attempt_count, method, address, status, code, reference) values (gen_random_uuid(), now(), now() - interval '1 second', 1, 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-003', 'r');",
                "insert into unidentified_intake_attempts(attempt_id, occurred_at, method, address, status, code, reference) values (gen_random_uuid(), now(), 'POST', '/api/v1/ingestion/submissions', 401, 'SDV-AUT-003', 'r');",
                "insert into unidentified_intake_attempts(attempt_id, occurred_at, last_seen_at, method, address, status, code, reference) values (gen_random_uuid(), '2026-11-21 08:00:01+00', '2026-11-21 08:00:01+00', 'GET', '/a', 401, 'SDV-AUT-001', 'r'), (gen_random_uuid(), '2026-11-21 08:00:59+00', '2026-11-21 08:00:59+00', 'GET', '/a', 401, 'SDV-AUT-001', 'r');")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "unidentified_intake_attempts should refuse: $bad"
        }
        Write-Step '4m. After 034: attempt counts' $w.Elapsed.TotalSeconds "$merged; not null; unique minute index valid; checks refuse a count below 1, a last time before the first, no last time, a second row in a minute"
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has036) {
        # Task 0048: the three quarantine tables exist and are empty; their checks refuse bad rows.
        Assert-That ((Get-Value $hasQuarantineTablesSql) -eq '3') 'the quarantine tables were not created'
        foreach ($t in $quarantineTables) { Assert-That ((Get-Value "select count(*) from $t;") -eq '0') "$t should start empty" }
        $tenant = '10000000-0000-0000-0000-000000000001'
        $incident = '48000000-0000-0000-0000-000000000001'
        # Task 0052: once 039 is applied too, a row needs its received time.
        $rc = if ($has039) { ', received_at' } else { '' }; $rv = if ($has039) { ', now()' } else { '' }
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status) values ('$incident', '$tenant', 'Upgrade check', 'Checked by the upgrade test', 'DOCUMENT', 'stan', now(), 'OPEN');"
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into quarantined_documents(quarantine_id, tenant_id, incident_id, document_id, quarantined_by, quarantined_at$rc) values (gen_random_uuid(), '$tenant', '$incident', '40000000-0000-0000-0000-000000000001', 'stan', now()$rv);"
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into quarantine_release_requests(request_id, tenant_id, incident_id, reason, requested_by, requested_at, status, expires_at) values (gen_random_uuid(), '$tenant', '$incident', 'Release please', 'stan', now(), 'PENDING', now() + interval '7 days');"
        foreach ($bad in @(
                "insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status) values (gen_random_uuid(), '$tenant', ' x', 'Reason ok', 'DOCUMENT', 'stan', now(), 'OPEN');",
                "insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status) values (gen_random_uuid(), '$tenant', 'Name', 'no', 'DOCUMENT', 'stan', now(), 'OPEN');",
                "insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'ALL', 'stan', now(), 'OPEN');",
                "insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_at, status) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'DOCUMENT', 'stan', now(), 'RELEASED');",
                "insert into quarantined_documents(quarantine_id, tenant_id, incident_id, document_id, quarantined_by, quarantined_at$rc) values (gen_random_uuid(), '$tenant', '$incident', '40000000-0000-0000-0000-000000000001', 'stan', now()$rv);",
                "insert into quarantined_documents(quarantine_id, tenant_id, incident_id, document_id, quarantined_by, quarantined_at$rc) values (gen_random_uuid(), '$tenant', '$incident', gen_random_uuid(), 'stan', now()$rv);",
                "update quarantined_documents set released_at = now(), released_by = 'stan';",
                "insert into quarantine_release_requests(request_id, tenant_id, incident_id, reason, requested_by, requested_at, status, expires_at) values (gen_random_uuid(), '$tenant', '$incident', 'Again please', 'ada', now(), 'PENDING', now() + interval '7 days');",
                "update quarantine_release_requests set status = 'APPROVED', decided_by = 'stan', decided_at = now();",
                "update quarantine_release_requests set status = 'APPROVED';")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "the quarantine tables should refuse: $bad"
        }
        # The rows written here are removed, so QuarantinePostgresTest below starts from empty tables.
        $null = Invoke-Sql -Database $db -AsOwner -Sql 'delete from quarantine_release_requests; delete from quarantined_documents; delete from quarantine_incidents;'
        Write-Step '4n. After 036: quarantine tables' $w.Elapsed.TotalSeconds 'three tables, empty; checks refuse a bad name, reason, scope or status, a second quarantine in force, an unknown document, a release without a reason, a second waiting request, deciding your own, approving without a decider'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has037) {
        # Task 0050: the register exists and is empty; the audit trail and the register refuse UPDATE, DELETE and
        # TRUNCATE for the owner too; the scratch owner keeps SELECT and INSERT.
        $tenant = '10000000-0000-0000-0000-000000000001'
        # A row to refuse changes on: a row trigger fires only for the rows a statement touches.
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, outcome) values (gen_random_uuid(), '$tenant', 'SYSTEM', 'upgrade-check', 'UPGRADE_CHECK', 'TENANT', '$tenant', 'SUCCESS');"
        Assert-That ((Get-Value $hasReportTableSql) -eq '1') 'audit_reports was not created'
        Assert-That ((Get-Value 'select count(*) from audit_reports;') -eq '0') 'audit_reports should start empty'
        Assert-That ((Get-Value $hasAppendOnlySql) -eq '4') 'the four append-only triggers were not created'
        $auditRows = Get-Value 'select count(*) from audit_events;'
        foreach ($bad in @('update audit_events set action = action;', 'delete from audit_events;', 'truncate audit_reports;',
                "insert into audit_reports(report_id, tenant_id, generated_by, generated_at, range_from, range_to, row_count, fingerprint, csv) values (gen_random_uuid(), '$tenant', 'stan', now(), now(), now() - interval '1 day', 0, repeat('a', 64), 'x');",
                "insert into audit_reports(report_id, tenant_id, generated_by, generated_at, range_from, range_to, row_count, fingerprint, csv) values (gen_random_uuid(), '$tenant', 'stan', now(), now() - interval '1 day', now(), 0, 'not-a-fingerprint', 'x');")) {
            $r = Invoke-Sql -Database $db -AsOwner -Sql $bad -AllowFailure
            Assert-That ($r.Code -ne 0) "the audit tables should refuse: $bad"
        }
        foreach ($bad in @('update audit_events set action = action;', 'delete from audit_events;')) {
            $r = Invoke-Sql -Database $db -AsOwner -Sql $bad -AllowFailure
            Assert-That ($r.Err -match 'append-only') "the refusal should say append-only: $bad"
        }
        Assert-That ((Get-Value 'select count(*) from audit_events;') -eq $auditRows) 'an audit row was changed or removed'
        Write-Step '4o. After 037: audit report register, append-only audit' $w.Elapsed.TotalSeconds 'register there and empty; UPDATE, DELETE and TRUNCATE refused for the owner; a bad range or fingerprint refused'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has038) {
        # Task 0051: the filter, cut-off and progress columns are there; existing incidents stay as they were (no filter,
        # so they block nothing by filter, and nothing to prepare); the checks refuse a half-stored filter.
        Assert-That ((Get-Value $hasFilterColumnsSql) -eq '10') 'the quarantine filter columns were not created'
        Assert-That ((Get-Value "select count(*) from quarantine_incidents where filter_received_from is not null or prepared_count <> 0 or prepared_at is not null;") -eq '0') 'existing incidents should have no filter and nothing prepared'
        $tenant = '10000000-0000-0000-0000-000000000001'
        $columns = 'incident_id, tenant_id, name, reason, scope, created_by, created_at, status'
        foreach ($bad in @(
                "insert into quarantine_incidents($columns, filter_received_from) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'FILTER', 'rita', now(), 'OPEN', now());",
                "insert into quarantine_incidents($columns, filter_received_from, filter_received_to, filter_fields, cutoff_received_at, expected_count) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'DOCUMENT', 'rita', now(), 'OPEN', now() - interval '1 day', now(), '{}', now(), 1);",
                "insert into quarantine_incidents($columns, filter_received_from, filter_received_to, filter_fields, cutoff_received_at, expected_count) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'FILTER', 'rita', now(), 'OPEN', now(), now() - interval '1 day', '{}', now(), 1);",
                "insert into quarantine_incidents($columns, filter_received_from, filter_received_to, filter_fields, cutoff_received_at, expected_count) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'FILTER', 'rita', now(), 'OPEN', now() - interval '1 day', now(), '[]', now(), 1);",
                "insert into quarantine_incidents($columns, filter_received_from, filter_received_to, filter_fields, cutoff_received_at, expected_count) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'FILTER', 'rita', now(), 'OPEN', now() - interval '1 day', now(), '{}', now(), 0);",
                "insert into quarantine_incidents($columns, prepared_at) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'DOCUMENT', 'rita', now(), 'OPEN', now());",
                "insert into quarantine_incidents($columns, cursor_received_at) values (gen_random_uuid(), '$tenant', 'Name', 'Reason ok', 'DOCUMENT', 'rita', now(), 'OPEN', now());")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "quarantine_incidents should refuse: $bad"
        }
        Write-Step '4p. After 038: quarantine by filter without a limit' $w.Elapsed.TotalSeconds 'ten new columns; existing incidents unchanged; checks refuse a half-stored filter, a filter on a one-by-one incident, days in the wrong order, fields not an object, a zero count, progress without a filter'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has039) {
        # Task 0052: the count columns and triggers are there; rows written at 038 have their received time, no level
        # yet, and are counted on their incident; a new row and a release move the counts in the same statement; the
        # checks refuse a bad level and counts that don't add up.
        Assert-That ((Get-Value $hasCountColumnsSql) -eq '13') 'the quarantine count columns were not created'
        Assert-That ((Get-Value $hasCountTriggersSql) -eq '2') 'the two count triggers were not created'
        Assert-That ((Get-Value 'select count(*) from quarantined_documents where received_at is null;') -eq '0') 'every row should have its received time'
        if (-not $has036) {
            Assert-That ((Get-Value "select count(*) from quarantined_documents q join documents d on d.document_id = q.document_id where q.incident_id = '$scaleIncident' and q.received_at = d.ingested_at and q.level is null;") -eq '2') 'the rows written at 038 should get the received time and no level'
            Assert-That ((Get-Value "select document_count || '/' || released_count || '/' || (standard_count + confidential_count + highly_confidential_count) || '/' || (first_received_at is not null) from quarantine_incidents where incident_id = '$scaleIncident';") -eq '2/1/0/true') 'the incident should count its two rows (one released), levels not known yet'
            $null = Invoke-Sql -Database $db -AsOwner -Sql "update quarantined_documents set level = 'STANDARD' where incident_id = '$scaleIncident';"
            Assert-That ((Get-Value "select standard_count || '/' || standard_in_force from quarantine_incidents where incident_id = '$scaleIncident';") -eq '2/1') 'filling in the levels should count them by level'
            $null = Invoke-Sql -Database $db -AsOwner -Sql "update quarantined_documents set released_at = now(), released_by = 'stan', release_reason = 'Checked ok' where incident_id = '$scaleIncident' and released_at is null;"
            Assert-That ((Get-Value "select released_count || '/' || standard_in_force from quarantine_incidents where incident_id = '$scaleIncident';") -eq '2/0') 'a release should move the counts'
            $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into quarantined_documents(quarantine_id, tenant_id, incident_id, document_id, quarantined_by, quarantined_at, level, received_at) values (gen_random_uuid(), '10000000-0000-0000-0000-000000000001', '$scaleIncident', '40000000-0000-0000-0000-000000000001', 'stan', now(), 'CONFIDENTIAL', now());"
            Assert-That ((Get-Value "select document_count || '/' || confidential_in_force from quarantine_incidents where incident_id = '$scaleIncident';") -eq '3/1') 'a new row should move the counts'
            foreach ($bad in @(
                    "update quarantined_documents set level = 'SECRET' where incident_id = '$scaleIncident';",
                    "update quarantine_incidents set released_count = document_count + 1 where incident_id = '$scaleIncident';",
                    "update quarantine_incidents set standard_in_force = standard_count + 1 where incident_id = '$scaleIncident';",
                    "update quarantined_documents set received_at = null where incident_id = '$scaleIncident';")) {
                $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
                Assert-That ($r.Code -ne 0) "the quarantine tables should refuse: $bad"
            }
            # Removed, so the PostgreSQL tests below start from empty quarantine tables.
            $null = Invoke-Sql -Database $db -AsOwner -Sql "delete from quarantined_documents where incident_id = '$scaleIncident'; delete from quarantine_incidents where incident_id = '$scaleIncident';"
        }
        Write-Step '4q. After 039: quarantine counts on the incident' $w.Elapsed.TotalSeconds 'thirteen new columns, two triggers; rows at 038 get their received time and are counted; level filled, release and new row move the counts; checks refuse a bad level, counts that do not add up, no received time'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has054) {
        Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = 'usage_active_seats';") -eq '1') 'usage_active_seats should be there (task 0108)'
        Assert-That ((Get-Value 'select count(*) from usage_active_seats;') -eq '0') 'nobody is active before the upgrade'
        Assert-That ((Get-Value "select count(*) from pg_indexes where indexname = 'idx_usage_active_seats_seen';") -eq '1') 'the last-seen index of usage_active_seats should be there'
        Write-Step '4zf. After 054: active seats across instances' $w.Elapsed.TotalSeconds 'table and index there, empty (rows: ActiveSeatsPostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has055) {
        foreach ($t in @('it_look_grants', 'support_sessions')) {
            Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = '$t';") -eq '1') "$t should be there (task 0110b)"
            Assert-That ((Get-Value "select count(*) from $t;") -eq '0') "$t is empty after the upgrade"
        }
        Assert-That ((Get-Value "select count(*) from pg_indexes where indexname = 'ux_support_session_open';") -eq '1') 'one open support session per entity (ux_support_session_open) should be there'
        Write-Step '4zg. After 055: Let IT look and support sessions' $w.Elapsed.TotalSeconds 'tables and indexes there, empty (rows: GrantsPostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has056) {
        foreach ($t in @('access_requests', 'quarantine_release_requests')) {
            Assert-That ((Get-Value "select count(*) from information_schema.columns where table_name = '$t' and column_name = 'decline_reason' and is_nullable = 'YES';") -eq '1') "$t.decline_reason should be there, nullable (task 0114b)"
            Assert-That ((Get-Value "select count(*) from $t where decline_reason is not null;") -eq '0') "declines before 056 keep no reason in $t"
            Assert-That ((Get-Value "select count(*) from pg_constraint where conname = 'ck_${t}_decline_reason';") -eq '1') "ck_${t}_decline_reason should be there"
        }
        Write-Step '4zh. After 056: decline reasons' $w.Elapsed.TotalSeconds 'two nullable columns and their checks there; no existing row has a reason (rows: AccessRequestPostgresTest, QuarantinePostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has057) {
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname = 'support_sessions_end_reason_check';") -eq '0') 'the unnamed end_reason check of 055 should be gone (task 0118)'
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname = 'ck_support_session_end_reason' and pg_get_constraintdef(oid) like '%ENDED_BY_SUPPORT%';") -eq '1') 'ck_support_session_end_reason should allow ENDED_BY_SUPPORT'
        Write-Step '4zi. After 057: support may end its own session' $w.Elapsed.TotalSeconds 'end_reason also allows ENDED_BY_SUPPORT; no data changed (rows: GrantsPostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has058) {
        foreach ($t in @('access_request_reads', 'access_request_notice_marks')) {
            Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = '$t';") -eq '1') "$t should be there (task 0125)"
            Assert-That ((Get-Value "select count(*) from $t;") -eq '0') "$t starts empty: each person's state is made on their first read"
        }
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname in ('ck_access_request_reads_state', 'ck_access_request_reads_subject', 'ck_access_request_notice_marks_subject');") -eq '3') 'the read-state checks should be there'
        Assert-That ((Get-Value "select count(*) from information_schema.columns where table_name in ('access_request_reads', 'access_request_notice_marks') and data_type in ('text', 'character varying') and column_name not in ('subject', 'read_state');") -eq '0') 'IDs, state codes and times only, never text'
        Write-Step '4zj. After 058: read state on the server' $w.Elapsed.TotalSeconds 'two tables and their checks there, empty (rows: RequestReadStatePostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has059) {
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname = 'fk_quarantined_documents_release_request' and contype = 'f';") -eq '1') 'the release-request key on quarantined_documents should be there (task 0131)'
        Write-Step '4zk. After 059: quarantined documents name a real release request' $w.Elapsed.TotalSeconds 'the key is there; no row changed (rows: QuarantinePostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has060) {
        Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name in ('audit_seal_keys', 'audit_seals', 'audit_chain_heads');") -eq '3') 'the three audit chain tables should be there (task 0133)'
        Assert-That ((Get-Value 'select (select count(*) from audit_seals) + (select count(*) from audit_seal_keys) + (select count(*) from audit_chain_heads);') -eq '0') 'no seals before Vero starts: the chains start on the first start after the upgrade'
        Assert-That ((Get-Value "select count(*) from pg_trigger where tgname in ('trg_audit_seals_append_only', 'trg_audit_seals_no_truncate', 'trg_audit_seal_keys_append_only', 'trg_audit_seal_keys_no_truncate');") -eq '4') 'seals and seal keys should be append-only'
        Write-Step '4zl. After 060: the audit chain tables' $w.Elapsed.TotalSeconds 'three tables, empty, seals and keys append-only (rows: AuditIntegrityPostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has053) {
        Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = 'document_redaction_history';") -eq '1') 'document_redaction_history should be there (task 0107)'
        Assert-That ((Get-Value 'select count(*) from document_redaction_history;') -eq '0') 'no redaction history before the upgrade (the pending rows of earlier redactions are not history)'
        Assert-That ((Get-Value "select count(*) from pg_trigger where tgname in ('trg_document_redaction_history_append_only', 'trg_document_redaction_history_no_truncate', 'trg_document_redaction_history_kept');") -eq '3') 'the three triggers of document_redaction_history should be there'
        Assert-That ((Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql 'truncate document_redaction_history;').Code -ne 0) 'document_redaction_history should refuse TRUNCATE'
        Assert-That ((Get-Value "select count(*) from information_schema.columns where table_name = 'documents' and column_name = 'retention_previous_status';") -eq '1') 'documents.retention_previous_status should be there'
        Assert-That ((Get-Value 'select count(*) from documents where retention_previous_status is not null;') -eq '0') 'documents received before 053 have no previous status'
        Write-Step '4ze. After 053: redaction history' $w.Elapsed.TotalSeconds 'table and three triggers there, empty, refuses TRUNCATE; documents.retention_previous_status there and empty (rows: HeldRedactionPostgresTest, LegalHoldPostgresTest)'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has052) {
        Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = 'first_start_attempts';") -eq '1') 'first_start_attempts should be there (task 0098)'
        Assert-That ((Get-Value 'select count(*) from first_start_attempts;') -eq '0') 'no refused first start before the upgrade'
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into first_start_attempts values (gen_random_uuid(), now(), 'u1', null, 'ENT-UPGRADE-0052', 'NOT_IT_ADMIN');"
        Assert-That ((Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "update first_start_attempts set result_code = 'X';").Code -ne 0) 'first_start_attempts should refuse UPDATE'
        Assert-That ((Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql 'truncate first_start_attempts;').Code -ne 0) 'first_start_attempts should refuse TRUNCATE'
        Assert-That ((Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql "insert into first_start_attempts values (gen_random_uuid(), now(), 'u1', null, 'ENT-1', 'bad code');").Code -ne 0) 'the result code check should refuse a bad code'
        Write-Step '4zd. After 052: refused first starts' $w.Elapsed.TotalSeconds 'table there and empty; refuses UPDATE, TRUNCATE and a bad code; DELETE only once an entity is active'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has051) {
        Assert-That ((Get-Value "select count(*) from information_schema.tables where table_name = 'role_holders';") -eq '1') 'role_holders should be there (task 0100)'
        Assert-That ((Get-Value 'select count(*) from role_holders;') -eq '0') 'nobody is known to hold a role before a sign-in'
        Assert-That ((Get-Value "select count(*) from pg_indexes where indexname = 'ix_role_holders_customer';") -eq '1') 'the customer index of role_holders should be there'
        foreach ($bad in @(
                "insert into role_holders values ('10000000-0000-0000-0000-000000000001', 'TEN-UPGRADE-0051', 'u1', 'PLATFORM_OPERATIONS_ADMIN', now());",
                "insert into role_holders values ('10000000-0000-0000-0000-000000000001', 'TEN-UPGRADE-0051', 'u 1', 'BUSINESS_ADMIN', now());",
                "insert into role_holders values ('10000000-0000-0000-0000-0000000000ff', 'TEN-UPGRADE-0051', 'u1', 'BUSINESS_ADMIN', now());")) {
            Assert-That ((Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad).Code -ne 0) "role_holders should refuse: $bad"
        }
        Write-Step '4zc. After 051: who holds a list role' $w.Elapsed.TotalSeconds 'table there and empty; checks refuse an unknown role, a bad user ID, an unknown entity'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has050) {
        Assert-That ((Get-Value "select count(*) from information_schema.columns where table_name = 'access_requests' and column_name = 'link_request_id' and is_nullable = 'YES';") -eq '1') 'access_requests.link_request_id should be there, nullable (task 0082)'
        Assert-That ((Get-Value 'select count(*) from access_requests where link_request_id is not null;') -eq '0') 'no request had links before'
        Assert-That ((Get-Value "select count(*) from pg_indexes where indexname = 'uq_access_requests_link_request';") -eq '1') 'the unique index of the links should be there'
        Write-Step '4zb. After 050: the links of a request' $w.Elapsed.TotalSeconds 'one nullable column, null for every request; one unique index'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has049) {
        Assert-That ((Get-Value $hasTimeZoneSql) -eq '0') 'tenants.time_zone should be gone (task 0081)'
        if ($script:zoneCopy) { Assert-That ((Get-Value "select coalesce(time_zone, '-') from idn_entity where entity_uuid = '10000000-0000-0000-0000-000000000001';") -eq 'America/Chicago') "the entity's own zone should be identity's now" }
        Assert-That ((Get-Value 'select count(*) from notification_recipients;') -eq '0') 'notification_recipients should be there and empty'
        foreach ($bad in @(
                "insert into notification_recipients values (gen_random_uuid(), 'TEN-UPGRADE-0049', '10000000-0000-0000-0000-000000000001', 'IT_ADMIN', 'u1', 'u1@example.test', 'test', now());",
                "insert into notification_recipients values (gen_random_uuid(), 'TEN-UPGRADE-0049', null, 'BUSINESS_ADMIN', 'u1', 'u1@example.test', 'test', now());",
                "insert into notification_recipients values (gen_random_uuid(), 'TEN-UPGRADE-0049', '10000000-0000-0000-0000-000000000001', 'BUSINESS_ADMIN', 'u 1', 'u1@example.test', 'test', now());",
                "insert into notification_recipients values (gen_random_uuid(), 'TEN-UPGRADE-0049', '10000000-0000-0000-0000-000000000001', 'BUSINESS_ADMIN', 'u1', 'no address', 'test', now());")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "notification_recipients should refuse: $bad"
        }
        Assert-That ((Get-Value 'select max(version) from notif_schema_version;') -eq '1' -and [int](Get-Value 'select count(*) from notif_schema_history where success;') -ge 1) 'the notifications run (task 0081) should be at version 1 and recorded in notif_schema_history'
        if ($script:zoneCopy) { $null = Invoke-Sql -Database $db -AsOwner -Sql "update idn_entity set time_zone = null where slot_id = 'ENT-UPGRADE-0049';" }
        Write-Step '4za. After 049: recipient lists, zones in identity' $w.Elapsed.TotalSeconds "tenants.time_zone gone$(if ($script:zoneCopy) { ' and copied to identity' } else { ' (no identity tables before: nothing to copy)' }); the list table there, empty, its checks refuse a bad scope, user ID and address; notif_ tables at V1"
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has048) {
        Assert-That ((Get-Value $hasRecordsSql) -eq '1' -and (Get-Value $oldFieldTablesSql) -eq '0') 'records should be there and the old field tables gone'
        Assert-That ((Get-Value $submissionsOldColumnsSql) -eq $submissionsBefore) 'a submission column that existed before changed'
        Assert-That ((Get-Value 'select count(*) from submissions where record_id <> submission_id;') -eq '0') 'every submission should be its own record'
        $kept = Get-Value "select string_agg(l.sensitivity_level || ' ' || (exists (select 1 from submissions s where s.record_id = l.record_id))::text, ',' order by l.sensitivity_level) from record_sensitivity_levels l join records r on r.record_id = l.record_id;"
        Assert-That ($kept -eq 'CONFIDENTIAL true,HIGHLY_CONFIDENTIAL false') "levels should be kept, the submission's on its record; got $kept"
        Assert-That ((Get-Value "select count(*) from information_schema.columns where column_name in ('record_key', 'record_key_sha256');") -eq '0') 'no record key should be left'
        $null = Invoke-Sql -Database $db -AsOwner -Sql 'delete from record_sensitivity_levels; delete from records r where not exists (select 1 from submissions s where s.record_id = r.record_id);'
        Write-Step '4z. After 048: records' $w.Elapsed.TotalSeconds 'every submission its own record, levels kept by ID, old field tables gone'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has047) {
        Assert-That ((Get-Value $hasObjectVersionSql) -eq '1' -and (Get-Value 'select count(*) from document_crypto_metadata where object_version <> 1;') -eq '0') 'every stored document should be at version 1'
        Write-Step '4y. After 047: the stored document''s version' $w.Elapsed.TotalSeconds 'one column, every document at version 1'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has046) {
        Assert-That ((Get-Value $hasSeatsTableSql) -eq '1' -and (Get-Value 'select count(*) from usage_named_seats;') -eq '0') 'usage_named_seats should be there, empty'
        Write-Step '4x. After 046: named seats' $w.Elapsed.TotalSeconds 'one table, empty'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has045) {
        Assert-That ((Get-Value $hasAnchorTableSql) -eq '1' -and (Get-Value 'select count(*) from usage_export_anchor;') -eq '0') 'usage_export_anchor should be there, empty'
        Write-Step '4w. After 045: the usage export anchors' $w.Elapsed.TotalSeconds 'one table, empty'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has044) {
        # Task 0071: the column and the checks (HeldRedactionPostgresTest does the rest).
        Assert-That ((Get-Value $hasHoldColumnSql) -eq '1') 'access_requests.hold_id was not created'
        Assert-That ((Get-Value "select count(*) from access_requests where hold_id is not null;") -eq '0') 'no existing request has a hold'
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname in ('ck_access_requests_kind', 'ck_access_requests_hold') and pg_get_constraintdef(oid) like '%RELEASE_HOLD%' and convalidated;") -eq '2') 'the request checks should know RELEASE_HOLD'
        Write-Step '4v. After 044: releases of legal holds as requests' $w.Elapsed.TotalSeconds 'one column; the new request kind; existing requests unchanged'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has043) {
        # Task 0066: the tables are there and empty; a request kind Vero doesn't know is still refused (HeldRedactionPostgresTest does the rest).
        Assert-That ((Get-Value $hasHeldTablesSql) -eq '2') 'the held-redaction tables were not created'
        Assert-That ((Get-Value 'select (select count(*) from held_redactions) + (select count(*) from sealed_originals);') -eq '0') 'the held-redaction tables should start empty'
        Assert-That ((Get-Value "select count(*) from pg_constraint where conname='ck_access_requests_kind' and pg_get_constraintdef(oid) like '%REDACT_HELD%' and convalidated;") -eq '1') 'the request kind check should know REDACT_HELD'
        Assert-That ((Get-Value "select count(*) from information_schema.columns where table_name='document_redaction_operations' and column_name='access_request_id';") -eq '1') 'document_redaction_operations.access_request_id was not created'
        Write-Step '4u. After 043: redaction of held documents' $w.Elapsed.TotalSeconds 'two tables there and empty; the new request kind; one column'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has042) {
        # Task 0055: the two indexes are there and valid; no table or row changed (checked in step 4).
        Assert-That ((Get-Value $hasRestrictionIndexesSql) -eq '2') 'the restrictions indexes were not created'
        Assert-That ((Get-Value "select count(*) from pg_index i join pg_class c on c.oid = i.indexrelid where c.relname in ('idx_record_levels_restricted', 'idx_level_changes_recent') and i.indisvalid;") -eq '2') 'the restrictions indexes should be valid'
        Write-Step '4t. After 042: Restrictions page indexes' $w.Elapsed.TotalSeconds 'two indexes there and valid'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has041) {
        # Task 0054: the activity report's tables are there and empty; their checks refuse a kind Vero doesn't know, a
        # level it doesn't know, no events, a person on anything but an open, a day counted twice.
        Assert-That ((Get-Value $hasActivityTablesSql) -eq '3') 'the activity report tables were not created'
        Assert-That ((Get-Value 'select (select count(*) from report_activity_counts) + (select count(*) from report_activity_people) + (select count(*) from report_activity_days);') -eq '0') 'the activity report tables should start empty'
        $tenant = '10000000-0000-0000-0000-000000000001'
        $null = Invoke-Sql -Database $db -AsOwner -Sql "insert into report_activity_days(tenant_id, day, time_zone, counted_at, events) values ('$tenant', current_date - 1, 'UTC', now(), 0);"
        foreach ($bad in @(
                "insert into report_activity_counts(tenant_id, day, kind, roles, events) values ('$tenant', current_date, 'VIEWED', '', 1);",
                "insert into report_activity_counts(tenant_id, day, kind, roles, level, events) values ('$tenant', current_date, 'OPENED', '', 'SECRET', 1);",
                "insert into report_activity_counts(tenant_id, day, kind, roles, events) values ('$tenant', current_date, 'OPENED', '', 0);",
                "insert into report_activity_people(tenant_id, day, actor_id, roles, standard, confidential, highly_confidential, level_not_recorded, total) values ('$tenant', current_date, 'bob', '', 1, 0, 0, 0, 2);",
                "insert into report_activity_people(tenant_id, day, actor_id, roles, standard, confidential, highly_confidential, level_not_recorded, total) values ('$tenant', current_date, 'bob', '', 0, 0, 0, 0, 0);",
                "insert into report_activity_days(tenant_id, day, time_zone, counted_at, events) values ('$tenant', current_date - 1, 'UTC', now(), 0);")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "the activity report tables should refuse: $bad"
        }
        $null = Invoke-Sql -Database $db -AsOwner -Sql 'delete from report_activity_days;'
        Write-Step '4s. After 041: Activity report kept days' $w.Elapsed.TotalSeconds 'two tables there and empty; checks refuse an unknown kind or level, no events, a person whose opens do not add up or who opened nothing, a day kept twice'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has040) {
        # Task 0053: the kept counts' table is there and empty; its checks refuse a negative time and counts not an object.
        Assert-That ((Get-Value $hasStorageTableSql) -eq '1') 'report_storage_counts was not created'
        Assert-That ((Get-Value 'select count(*) from report_storage_counts;') -eq '0') 'report_storage_counts should start empty'
        $tenant = '10000000-0000-0000-0000-000000000001'
        foreach ($bad in @(
                "insert into report_storage_counts(tenant_id, counted_at, took_ms, counts) values ('$tenant', now(), -1, '{}');",
                "insert into report_storage_counts(tenant_id, counted_at, took_ms, counts) values ('$tenant', now(), 1, '[]');",
                "insert into report_storage_counts(tenant_id, counted_at, took_ms, counts) values (gen_random_uuid(), now(), 1, '{}');")) {
            $r = Invoke-Sql -Database $db -AsOwner -AllowFailure -Sql $bad
            Assert-That ($r.Code -ne 0) "report_storage_counts should refuse: $bad"
        }
        Write-Step '4r. After 040: Storage and retention report counts' $w.Elapsed.TotalSeconds 'table there and empty; checks refuse a negative time, counts not an object, an unknown entity'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has027 -or $has028 -or $has029 -or $has030 -or $has031 -or $has032 -or $has033 -or $has034 -or $has035 -or $has036 -or $has037 -or $has038 -or $has039 -or $has040 -or $has041 -or $has042 -or $has043 -or $has044 -or $has045 -or $has046 -or $has047 -or $has048 -or $has049 -or $has050 -or $has051 -or $has052 -or $has053 -or $has054 -or $has055 -or $has056 -or $has057 -or $has058 -or $has059 -or $has060) {

        # The application's own repositories and services against this database: holds and the retention cleanup
        # (LegalHoldPostgresTest), requests, grants, expiry and the table's checks (AccessRequestPostgresTest), exact
        # duplicates (DuplicateIntakePostgresTest), uncorrected copies, stored notices and the Daily intake report (IntakeReportPostgresTest),
        # the Sensitivity report (SensitivityReportPostgresTest), platform-core identity and the demo step (PlatformIdentityPostgresTest) and the sender profile against a running Vero (SenderProfileServerContractTest, task 0041). The scratch owner's password goes to the child process only, as
        # SDV_IT_JDBC_PASSWORD.
        $w = [System.Diagnostics.Stopwatch]::StartNew()
        $copies = Invoke-Sql -Database 'postgres' -Sql ((1..$forks | ForEach-Object { "create database ${db}_$_ template $db owner $owner; revoke all on database ${db}_$_ from public;" }) -join "`n")
        Assert-That ($copies.Code -eq 0) "could not copy the scratch database: $($copies.Err.Trim())"
        $mvn = (Get-Command $(if ($OnWindows) { 'mvn.cmd' } else { 'mvn' }) -ErrorAction Stop).Source
        $it = Invoke-Native -File $mvn -Arguments @('-o', '-f', (Join-Path $root 'backend\pom.xml'), '-pl', 'sdv-web,sdv-setup', '-am', 'test',
            '-Dtest=LegalHoldPostgresTest,AccessRequestPostgresTest,DuplicateIntakePostgresTest,IntakeReportPostgresTest,SensitivityReportPostgresTest,PlatformIdentityPostgresTest,SenderProfileServerContractTest,UnidentifiedIntakeAttemptPostgresTest,QuarantinePostgresTest,QuarantineFilterBlockingPostgresTest,QuarantineScalePostgresTest,StorageReportPostgresTest,ActivityReportPostgresTest,RestrictionsPostgresTest,PrimaryIdentifierPostgresTest,SealedAuditPostgresTest,HeldRedactionPostgresTest,UsageExportPostgresTest,NamedSeatsPostgresTest,ActiveSeatsPostgresTest,LeftoverFilesPostgresTest,PlatformFieldsPostgresTest,PlatformRecordValuesPostgresTest,RecordSearchScalePostgresTest,EraseLogPostgresTest,VeroSetupPlanPostgresTest,RoleHoldersPostgresTest,FirstStartLockPostgresTest,GrantsPostgresTest,RequestReadStatePostgresTest,AuditIntegrityPostgresTest', '-Dsurefire.failIfNoSpecifiedTests=false', '-Ppostgres-copies', "-Dit.forks=$forks", "-Dit.url=$hostUrl") -Environment @{
            SDV_IT_JDBC_USER = $owner; SDV_IT_JDBC_PASSWORD = $ownerPassword; SDV_IT_QUARANTINE_SCALE = "$QuarantineScale"; SDV_IT_RECORDS = "$SearchScale"; SDV_IT_REPORT_SCALE = "$ReportScale"; SDV_IT_ACTIVITY_PER_DAY = "$ActivityPerDay" }
        foreach ($test in @('application.legalhold.LegalHoldPostgresTest', 'application.approvals.AccessRequestPostgresTest', 'application.document.DuplicateIntakePostgresTest', 'application.reports.IntakeReportPostgresTest', 'application.reports.SensitivityReportPostgresTest', 'application.identity.PlatformIdentityPostgresTest', 'web.SenderProfileServerContractTest', 'application.reports.UnidentifiedIntakeAttemptPostgresTest', 'application.quarantine.QuarantinePostgresTest', 'application.quarantine.QuarantineFilterBlockingPostgresTest', 'application.quarantine.QuarantineScalePostgresTest', 'application.reports.StorageReportPostgresTest', 'application.reports.ActivityReportPostgresTest', 'application.restrictions.RestrictionsPostgresTest', 'application.business.PrimaryIdentifierPostgresTest', 'application.audit.SealedAuditPostgresTest', 'application.redaction.HeldRedactionPostgresTest', 'web.licensing.UsageExportPostgresTest', 'web.licensing.NamedSeatsPostgresTest', 'web.licensing.ActiveSeatsPostgresTest', 'web.storage.LeftoverFilesPostgresTest', 'web.fields.PlatformFieldsPostgresTest', 'web.fields.PlatformRecordValuesPostgresTest', 'web.fields.RecordSearchScalePostgresTest', 'web.erase.EraseLogPostgresTest', 'setup.VeroSetupPlanPostgresTest', 'web.notifications.RoleHoldersPostgresTest', 'web.admin.FirstStartLockPostgresTest', 'application.approvals.RequestReadStatePostgresTest', 'application.audit.AuditIntegrityPostgresTest')) {
            $itLine = ($it.Out -split "`n" | Where-Object { $_ -match ('Tests run: .* in com\.sdv\.platform\.' + [regex]::Escape($test)) } | Select-Object -First 1)
            # Task 0039 part 2: UnidentifiedIntakeAttemptPostgresTest has two tests (the flood of 1,000 requests).
            # Task 0118: LegalHoldPostgresTest has two (paging past 200 holds), QuarantinePostgresTest three (the summary); task 0131 a fourth (the release request's key, 059).
            $wantRun = switch ($test) { 'application.legalhold.LegalHoldPostgresTest' { 2 } 'application.quarantine.QuarantinePostgresTest' { 4 } 'application.reports.UnidentifiedIntakeAttemptPostgresTest' { 2 } 'application.identity.PlatformIdentityPostgresTest' { 6 } 'setup.VeroSetupPlanPostgresTest' { 3 } 'web.fields.PlatformFieldsPostgresTest' { 6 } 'web.fields.PlatformRecordValuesPostgresTest' { 18 } 'web.erase.EraseLogPostgresTest' { 4 } 'web.admin.FirstStartLockPostgresTest' { 2 } 'application.audit.AuditIntegrityPostgresTest' { 12 } default { 1 } }
            if ($it.Code -ne 0 -or -not $itLine -or $itLine -notmatch "Tests run: $wantRun, Failures: 0, Errors: 0, Skipped: 0") {
                $it.Out | Set-Content -Encoding utf8 (Join-Path $run 'postgres-tests.log')
                throw "FAIL: $test did not pass (exit $($it.Code)): $(if ($itLine) { $itLine.Trim() } else { 'no result line' }). Log: $run\postgres-tests.log"
            }
        }
        # Task 0052: the measured times of the quarantine at scale, kept with this run's files.
        $scaleTimes = Join-Path $root 'backend\sdv-web\target\quarantine-scale-times.txt'
        if (Test-Path $scaleTimes) { Copy-Item $scaleTimes (Join-Path $run "quarantine-scale-times-$QuarantineScale.txt") }
        $storageTimes = Join-Path $root 'backend\sdv-web\target\storage-report-times.txt'
        if (Test-Path $storageTimes) { Copy-Item $storageTimes (Join-Path $run "storage-report-times-$ReportScale.txt") }
        $activityTimes = Join-Path $root 'backend\sdv-web\target\activity-report-times.txt'
        if (Test-Path $activityTimes) { Copy-Item $activityTimes (Join-Path $run "activity-report-times-$ActivityPerDay.txt") }
        $restrictionTimes = Join-Path $root 'backend\sdv-web\target\restrictions-times.txt'
        if (Test-Path $restrictionTimes) { Copy-Item $restrictionTimes (Join-Path $run 'restrictions-times.txt') }
        $searchTimes = Join-Path $root 'backend\sdv-web\target\record-search-times.txt'
        if (Test-Path $searchTimes) { Copy-Item $searchTimes (Join-Path $run 'record-search-times.txt') }
        Write-Step '4f. Holds, requests, grants, duplicates and reports on PostgreSQL' $w.Elapsed.TotalSeconds 'holds and cleanup; grants, expiry, level history, duplicates, uncorrected copies, stored notices, the intake and Sensitivity reports, checks'
        $w = [System.Diagnostics.Stopwatch]::StartNew()
    }
    if ($has035) {
        # Task 0041: the old identity tables and the Restricted Steward watch tables are gone; role conflicts stay;
        # platform-core's tables are at their versions, each run with its own history table.
        $gone = Get-Value "select count(*) from pg_tables where tablename in ('enterprise_identity_connections', 'enterprise_identity_connection_history', 'role_group_mappings_seen', 'role_mapping_notices');"
        Assert-That ($gone -eq '0') "035 should drop the old identity tables, $gone left"
        Assert-That ((Get-Value "select count(*) from pg_tables where tablename = 'role_conflict_problems';") -eq '1') 'role_conflict_problems must stay'
        Assert-That ((Get-Value 'select max(version) from idn_schema_version;') -eq '5') 'identity tables should be at version 5 (task 0067: platform-core 0.7.0)'
        Assert-That ((Get-Value 'select max(version) from lic_schema_version;') -eq '2') 'licensing tables should be at version 2'
        Assert-That ([int](Get-Value 'select count(*) from idn_schema_history where success;') -ge 6) 'the identity run should record V1-V6 in idn_schema_history'
        Assert-That ([int](Get-Value 'select count(*) from lic_schema_history where success;') -ge 2) 'the licensing run should record V1-V2 in lic_schema_history'
        Assert-That ((Get-Value 'select max(version) from fld_schema_version;') -eq '2' -and [int](Get-Value 'select count(*) from fld_schema_history where success;') -ge 2) 'the case field run (task 0077) should be at version 2 and recorded in fld_schema_history'
        Write-Step '4k. After 035 and the platform runs' 0 'old identity and watch tables dropped, role conflicts kept; identity V6 and licensing V2, own history tables'
    }
    Write-Step '4. After: nothing else changed' $w.Elapsed.TotalSeconds 'other document columns and every other table unchanged'

    $st2 = Invoke-SchemaStep @('status')
    Assert-That ($st2.Code -eq 0 -and $st2.Out -match 'Up to date') "status after update should say up to date: $($st2.Out.Trim())"
    $after = Get-Value 'select count(*) from databasechangelog;'
    Assert-That ([int]$after -eq [int]$prevCount + $newChangesets.Count) "the changelog should have $($newChangesets.Count) more rows ($prevCount -> $after)"
    Write-Step '   Schema step status again' $st2.Seconds "up to date; $after changesets"
}
finally {
    $w = [System.Diagnostics.Stopwatch]::StartNew()
    try { Remove-Scratch; $gone = (Invoke-Sql -Database 'postgres' -Sql "select count(*) from pg_database where datname = '$db';").Out.Trim() }
    catch { Write-Host "Cleanup failed: $($_.Exception.Message). Rerun with -DropLeftover." -ForegroundColor Red; $gone = '?' }
    if ($gone -eq '0') { Write-Step "Drop $db and its owner" $w.Elapsed.TotalSeconds 'dropped' }
    $results | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $run 'schema-upgrade-steps.json')
}

Write-Host ''
$results | Format-Table -AutoSize | Out-String | Write-Host
Write-Host ("PASS - schema upgrade check passed in {0:N0} s. Files: {1}" -f $total.Elapsed.TotalSeconds, $run) -ForegroundColor Green
