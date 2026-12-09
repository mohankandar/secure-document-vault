package com.sdv.platform.application.quarantine;

import com.sdv.platform.persistence.fields.CaseRows;
import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.approvals.ApprovalSettings;
import com.sdv.platform.application.port.QuarantineRepository;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.application.port.QuarantineRepository.Incident;
import com.sdv.platform.application.port.QuarantineRepository.ReleaseRequest;
import com.sdv.platform.application.retention.RetentionDeletionService;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.persistence.business.JdbcBusinessRecordRepository;
import com.sdv.platform.persistence.foundation.JdbcFoundationRepository;
import com.sdv.platform.persistence.ingestion.JdbcSecureIngestionRepository;
import com.sdv.platform.persistence.quarantine.JdbcQuarantineRepository;
import com.sdv.platform.persistence.retention.JdbcRetentionRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0048: quarantine against a real PostgreSQL database (changeset 036), with the application's own repositories
 * and services: the tables and their checks, the filter count, the exposure from the audit, the access refusal, and
 * the retention cleanup leaving quarantined documents alone.
 * <p>
 * Runs only when SDV_IT_JDBC_URL is set (Test-SDV-SchemaUpgrade.ps1 and the CI backend job set it to the scratch
 * database sdv_schema_test); never against the sdv database. In the normal build it is skipped.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class QuarantinePostgresTest {
    private static final UUID T1 = UUID.fromString("10000000-0000-0000-0000-000000004801");
    private static final UUID T2 = UUID.fromString("10000000-0000-0000-0000-000000004802");
    private static final UUID S1 = UUID.fromString("20000000-0000-0000-0000-000000004801");
    private static final UUID S2 = UUID.fromString("20000000-0000-0000-0000-000000004802");
    private static final UUID SUB1 = UUID.fromString("30000000-0000-0000-0000-000000004801");
    private static final UUID SUB2 = UUID.fromString("30000000-0000-0000-0000-000000004802");
    /** Past its retention date, Standard: quarantined, so the cleanup keeps it. */
    private static final UUID A = UUID.fromString("40000000-0000-0000-0000-0000000048a1");
    /** Past its retention date, never quarantined: deleted. */
    private static final UUID B = UUID.fromString("40000000-0000-0000-0000-0000000048b1");
    /** Highly Confidential, 7 pages. */
    private static final UUID C = UUID.fromString("40000000-0000-0000-0000-0000000048c1");
    /** Tenant 2's document on a record with the same identifier. */
    private static final UUID X = UUID.fromString("40000000-0000-0000-0000-0000000048f2");
    private static final String CONTRACT = "300000004801";
    private static final Clearance RESTRICTED = new Clearance(true, true, List.of("RESTRICTED_STEWARD"), true);
    private static final Clearance STEWARD = new Clearance(true, false, List.of("DOCUMENT_STEWARD"), true);
    private static final Clearance ADMIN = new Clearance(false, false, List.of("BUSINESS_ADMIN"), false);

    private final DriverManagerDataSource dataSource = new DriverManagerDataSource(
            System.getenv("SDV_IT_JDBC_URL"), System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD"));
    private final NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(dataSource);
    private final DataSourceTransactionManager tx = new DataSourceTransactionManager(dataSource);
    private final JdbcFoundationRepository foundation = new JdbcFoundationRepository(jdbc);
    private final JdbcQuarantineRepository repository = new JdbcQuarantineRepository(jdbc);
    private final DocumentAccessGuard guard = new DocumentAccessGuard(new JdbcBusinessRecordRepository(jdbc), foundation,
            com.sdv.platform.application.access.SensitiveAccessGrants.NONE, repository);
    private final QuarantineService quarantine = new QuarantineService(repository, guard,
            new com.sdv.platform.persistence.fields.PlatformFieldRepository(jdbc.getJdbcTemplate().getDataSource()), foundation, ApprovalSettings.defaults(), tx, com.sdv.platform.application.port.RecordValuesPort.NONE, com.sdv.platform.application.port.NotificationPort.NONE);
    private final JdbcSecureIngestionRepository ingestion = new JdbcSecureIngestionRepository(jdbc);
    private final com.sdv.platform.web.erase.EraseKit erase = new com.sdv.platform.web.erase.EraseKit(dataSource, tx, List.of());
    private final RetentionDeletionService retention = new RetentionDeletionService(
            new JdbcRetentionRepository(jdbc), ingestion, erase.port, erase.erased, foundation, tx);

    private void sql(String statement) {
        jdbc.getJdbcTemplate().execute(statement);
    }

    private long count(String query) {
        Long value = jdbc.queryForObject(query, new MapSqlParameterSource(), Long.class);
        return value == null ? 0 : value;
    }

    private String status(UUID document) {
        return jdbc.queryForObject("select status from documents where document_id=:id", new MapSqlParameterSource("id", document), String.class);
    }

    private static QuarantineService.Actor as(UUID tenant, String who, Clearance clearance) {
        return new QuarantineService.Actor(tenant, who, who + " Person", clearance, "corr-" + who);
    }

    private void seed() {
        for (Object[] t : new Object[][]{{T1, S1, SUB1, "quarantine-t1"}, {T2, S2, SUB2, "quarantine-t2"}}) {
            sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + t[0] + "', '" + t[3] + "', 'Quarantine test', 'ACTIVE')");
            sql("insert into ingestion_sources(source_id, tenant_id, source_key, display_name, status, auth_type) values ('"
                    + t[1] + "', '" + t[0] + "', 'loans', 'Loans', 'ACTIVE', 'JWT_BEARER')");
            sql("insert into submissions(submission_id, tenant_id, source_id, source_submission_id, expected_document_count, status) values ('"
                    + t[2] + "', '" + t[0] + "', '" + t[1] + "', 'sub', 3, 'COMPLETE')");
            CaseRows.field(jdbc.getJdbcTemplate(), (UUID) t[0], (UUID) t[1], "contractNumber", "Contract number", true, "DIGITS_ONLY", 0);
            CaseRows.value(jdbc.getJdbcTemplate(), (UUID) t[0], (UUID) t[1], (UUID) t[2], "contractNumber", CONTRACT);
        }
        insertDocument(T1, S1, SUB1, A, "a-secret-name.pdf", true, null, "STANDARD");
        insertDocument(T1, S1, SUB1, B, "b-secret-name.pdf", true, null, "STANDARD");
        insertDocument(T1, S1, SUB1, C, "c-secret-name.pdf", false, 7, "HIGHLY_CONFIDENTIAL");
        insertDocument(T2, S2, SUB2, X, "x-secret-name.pdf", false, 2, "STANDARD");
        // A was opened and printed before its quarantine (as the viewer and print paths write it).
        for (String action : List.of("DOCUMENT_VIEW_OPENED", "DOCUMENT_PRINTED")) {
            sql("insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, actor_display_name, action, target_type, target_id, "
                    + "occurred_at, correlation_id, outcome, safe_details) values ('" + UUID.randomUUID() + "', '" + T1
                    + "', 'USER', 'uma', 'Uma User', '" + action + "', 'DOCUMENT', '" + A + "', now() - interval '1 hour', 'c', 'SUCCESS', '{}')");
        }
    }

    private void insertDocument(UUID tenant, UUID source, UUID submission, UUID document, String name, boolean due, Integer pages,
                                String level) {
        sql("insert into documents(document_id, tenant_id, submission_id, source_id, source_document_id, original_filename, media_type, "
                + "content_sha256, content_size_bytes, status, available_at, page_count, retention_days_snapshot, expires_at, sensitivity_level) values ('"
                + document + "', '" + tenant + "', '" + submission + "', '" + source + "', '" + document + "', '" + name
                + "', 'application/pdf', repeat('a', 64), 100, 'AVAILABLE', now(), " + (pages == null ? "null" : pages) + ", 1, "
                + (due ? "now() - interval '1 day'" : "now() + interval '30 days'") + ", '" + level + "')");
    }

    @Test
    void quarantineWorksOnTheRealTables() {
        seed();
        String today = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString();
        String yesterday = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(1).toString();
        QuarantineService.FilterRequest filter = new QuarantineService.FilterRequest(yesterday, today, S1.toString(),
                Map.of("contractNumber", "3000-0000-4801"));

        // 1. The server's count, within the entity, normalized as search stores the value.
        QuarantineService.Actor restricted = as(T1, "rita", RESTRICTED);
        assertEquals(3, quarantine.countMatching(restricted, filter).count(), "A, B and C; tenant 2's X is not counted");
        assertEquals("SDV-QUA-009", assertThrows(CodedRefusal.Conflict.class,
                () -> quarantine.quarantineByFilter(restricted, filter, 2L, "Leak", "Suspected leak")).errorCode().code());
        assertEquals(0, count("select count(*) from quarantined_documents where tenant_id='" + T1 + "'"));

        // 2. Quarantine A alone (Steward), then C by filter would need all three: quarantine the two left by filter.
        QuarantineService.IncidentView single = quarantine.quarantineDocument(as(T1, "stan", STEWARD), A.toString(), null,
                "Wrong delivery", "Sent to the wrong branch");
        assertEquals("SDV-QUA-002", assertThrows(CodedRefusal.Forbidden.class, () -> quarantine.quarantineDocument(
                as(T1, "stan", STEWARD), C.toString(), null, "Leak", "Suspected leak")).errorCode().code());
        assertEquals(2, quarantine.countMatching(restricted, filter).count(), "A is already quarantined");
        QuarantineService.IncidentView byFilter = quarantine.quarantineByFilter(restricted, filter, 2L, "Leak", "Suspected leak");
        assertEquals(2, byFilter.documentsInForce());
        assertTrue(repository.isQuarantined(T1, A) && repository.isQuarantined(T1, B) && repository.isQuarantined(T1, C));
        assertFalse(repository.isQuarantined(T2, X));

        // 3. The database itself keeps one quarantine in force per document.
        assertThrows(DataIntegrityViolationException.class, () -> repository.insertQuarantine(UUID.randomUUID(), T1,
                byFilter.incidentId(), A, "rita", null, Instant.now(), com.sdv.platform.domain.document.SensitivityLevel.STANDARD, Instant.now()));

        // 4. The guard refuses others, never saying the level.
        com.sdv.platform.domain.document.Document a = ingestion.findDocumentByIdForTenant(T1, A).orElseThrow();
        assertEquals("SDV-QUA-001", assertThrows(CodedRefusal.Forbidden.class, () -> guard.requireOpenable(a,
                new Clearance(false, false), DocumentAccessGuard.Attempt.OPEN, "bob", "c")).errorCode().code());
        assertEquals(1, count("select count(*) from audit_events where tenant_id='" + T1 + "' and action='DOCUMENT_ACCESS_REFUSED' "
                + "and target_id='" + A + "' and safe_details::text like '%SDV-QUA-001%'"));

        // 5. The retention cleanup keeps quarantined documents (A and B are past their date), like a legal hold.
        RetentionDeletionService.SweepResult sweep = retention.sweep(100);
        assertEquals("AVAILABLE", status(A));
        assertEquals("AVAILABLE", status(B));
        assertTrue(sweep.heldSkipped() >= 2);

        // 6. Exposure from the audit, before the quarantine; never a file name.
        // Task 0063: pages, previews and searches of someone who is not in the report by an opening count too, once per kind.
        for (String action : List.of("DOCUMENT_PAGE_VIEWED", "DOCUMENT_PAGE_VIEWED", "DOCUMENT_PREVIEWED", "DOCUMENT_TEXT_SEARCHED")) {
            jdbc.update("insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, occurred_at, outcome, safe_details) "
                            + "select gen_random_uuid(), tenant_id, 'USER', 'reader-0063', :action, 'DOCUMENT', document_id::text, quarantined_at - interval '1 minute', 'SUCCESS', '{}'::jsonb "
                            + "from quarantined_documents where incident_id=:id limit 1",
                    new MapSqlParameterSource("id", single.incidentId()).addValue("action", action));
        }
        QuarantineService.ExposureReport exposure = quarantine.exposure(as(T1, "stan", STEWARD), single.incidentId().toString());
        assertEquals(List.of("Read pages (first time)", "Saw page previews (first time)", "Searched the text (first time)"),
                exposure.documents().stream().flatMap(d -> d.exposure().stream()).filter(e -> "reader-0063".equals(e.person()))
                        .map(QuarantineService.ExposureEntry::what).sorted().toList());
        assertEquals(List.of("Opened", "Printed"), exposure.documents().getFirst().exposure().stream().filter(e -> !"reader-0063".equals(e.person()))
                .map(QuarantineService.ExposureEntry::what).toList());
        assertEquals(CONTRACT, exposure.documents().getFirst().primaryIdentifier());
        QuarantineService.ExposureReport hidden = quarantine.exposure(as(T1, "stan", STEWARD), byFilter.incidentId().toString());
        assertEquals(1, hidden.hiddenCount(), "C is Highly Confidential: counted, not shown to a Steward");
        String csv = new String(quarantine.exportExposure(restricted, byFilter.incidentId().toString()).csv(),
                java.nio.charset.StandardCharsets.UTF_8);
        assertFalse(csv.contains("secret-name"));

        // 7. Whole-incident release: request, own decision refused (also by the table's check), approval releases all.
        quarantine.requestIncidentRelease(restricted, byFilter.incidentId().toString(), "Investigation closed");
        ReleaseRequest pending = repository.findPendingRequest(T1, byFilter.incidentId()).orElseThrow();
        assertThrows(DataIntegrityViolationException.class, () -> repository.decideRequest(T1, pending.requestId(), "APPROVED",
                "rita", null, Instant.now(), null));
        assertEquals("SDV-QUA-010", assertThrows(CodedRefusal.Conflict.class,
                () -> quarantine.decide(as(T1, "rita", ADMIN), pending.requestId().toString(), true, null)).errorCode().code());
        List<QuarantineService.ReleaseRequestView> forAdmin = quarantine.pendingReleaseRequests(as(T1, "ada", ADMIN));
        assertEquals(1, forAdmin.size());
        assertEquals(1, forAdmin.getFirst().highlyConfidential());
        assertEquals(1, forAdmin.getFirst().standard());
        assertTrue(quarantine.pendingReleaseRequests(as(T2, "ada2", ADMIN)).isEmpty(), "another entity sees nothing");
        // Task 0114b (changeset 056): a decline keeps its reason for the person who asked; then they ask again.
        assertThrows(DataIntegrityViolationException.class, () -> repository.decideRequest(T1, pending.requestId(), "APPROVED",
                "ada", null, Instant.now(), "A reason"), "ck_quarantine_release_requests_decline_reason");
        quarantine.decide(as(T1, "ada", ADMIN), pending.requestId().toString(), false, "Legal is still reviewing");
        assertEquals("Legal is still reviewing", repository.findLastDeclined(T1, byFilter.incidentId()).orElseThrow().declineReason());
        assertEquals("Legal is still reviewing", quarantine.incident(restricted, byFilter.incidentId().toString()).declinedRelease().reason());
        assertTrue(repository.findLastDeclined(T2, byFilter.incidentId()).isEmpty(), "another entity");
        quarantine.requestIncidentRelease(restricted, byFilter.incidentId().toString(), "Investigation closed now");
        ReleaseRequest again = repository.findPendingRequest(T1, byFilter.incidentId()).orElseThrow();
        quarantine.decide(as(T1, "ada", ADMIN), again.requestId().toString(), true, null);
        assertFalse(repository.isQuarantined(T1, B));
        assertFalse(repository.isQuarantined(T1, C));
        assertTrue(repository.isQuarantined(T1, A), "A is in its own incident");
        assertEquals("RELEASED", jdbc.queryForObject("select status from quarantine_incidents where incident_id=:id",
                new MapSqlParameterSource("id", byFilter.incidentId()), String.class));

        // 8. Released: B is deleted on the next run; A stays.
        retention.sweep(100);
        assertEquals("EXPIRED_DELETED", status(B));
        assertEquals("AVAILABLE", status(A));

        // 9. Audit: who, what, when, the incident; never the reason.
        assertEquals(3, count("select count(*) from audit_events where tenant_id='" + T1 + "' and action='DOCUMENT_QUARANTINED'"));
        assertEquals(2, count("select count(*) from audit_events where tenant_id='" + T1 + "' and action='DOCUMENT_QUARANTINE_RELEASED'"));
        assertEquals(0, count("select count(*) from audit_events where tenant_id='" + T1 + "' and (safe_details::text like '%Suspected%' "
                + "or safe_details::text like '%wrong branch%' or safe_details::text like '%Investigation%')"));
        assertEquals(1, count("select count(*) from quarantine_release_requests where tenant_id='" + T1
                + "' and status='APPROVED' and decided_by='ada'"));

        // Leave nothing due or quarantined, so LegalHoldPostgresTest's own counts of the cleanup (same database) hold.
        UUID last = repository.findActive(T1, A).orElseThrow().incidentId();
        Instant dayAgo = Instant.now().minus(java.time.Duration.ofDays(1));
        long before = repository.countSingleReleases(T1, last, "stan", dayAgo);
        quarantine.releaseDocument(as(T1, "stan", STEWARD), A.toString(), "Checked, fine");
        // Task 0071: single releases are counted and listed.
        assertEquals(before + 1, repository.countSingleReleases(T1, last, "stan", dayAgo));
        assertEquals(0, repository.countSingleReleases(T1, last, "nobody", dayAgo));
        assertEquals(A, repository.findSingleReleases(T1, last, 5).getFirst().document().documentId());
        sql("update documents set expires_at = now() + interval '30 days' where tenant_id in ('" + T1 + "','" + T2 + "')"
                + " and status <> 'EXPIRED_DELETED'");
    }

    /** Task 0108 (#7): the list query decides who may know of an incident before it cuts the page, and pages on its order. */
    @Test
    void theIncidentListFiltersBeforeItCutsAndPagesOnItsOrder() {
        UUID t3 = UUID.fromString("10000000-0000-0000-0000-000000004803");
        sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + t3 + "', 'quarantine-t3', 'Quarantine paging', 'ACTIVE')");
        try {
            Instant start = Instant.parse("2026-11-01T09:00:00Z");
            UUID visible = UUID.randomUUID();
            insertIncident(t3, visible, "OPEN", start, "stan", 1, 0);
            int hidden = 60;
            for (int i = 1; i <= hidden; i++) insertIncident(t3, UUID.randomUUID(), i % 7 == 0 ? "RELEASED" : "OPEN", start.plusSeconds(60L * i), "rory", 0, 1);

            QuarantineRepository.Visibility steward = new QuarantineRepository.Visibility("sam",
                    java.util.EnumSet.of(SensitivityLevel.STANDARD, SensitivityLevel.CONFIDENTIAL));
            assertEquals(List.of(visible), repository.findIncidents(t3, steward, null, 51).stream().map(Incident::incidentId).toList(),
                    "the visible one, older than a page of hidden ones, is found");
            assertEquals(1, repository.findIncidents(t3, new QuarantineRepository.Visibility("stan", java.util.EnumSet.noneOf(SensitivityLevel.class)),
                    null, 51).size(), "its creator knows of it");

            QuarantineRepository.Visibility all = new QuarantineRepository.Visibility("rita", null);
            List<Incident> everything = repository.findIncidents(t3, all, null, 1000);
            List<Incident> paged = new java.util.ArrayList<>();
            QuarantineRepository.IncidentAfter after = null;
            for (int guard = 0; guard < 20; guard++) {
                List<Incident> page = repository.findIncidents(t3, all, after, 7);
                paged.addAll(page);
                if (page.size() < 7) break;
                Incident last = page.getLast();
                after = new QuarantineRepository.IncidentAfter(last.status(), last.createdAt(), last.incidentId());
            }
            assertEquals(hidden + 1, everything.size());
            assertEquals(everything.stream().map(Incident::incidentId).toList(), paged.stream().map(Incident::incidentId).toList(),
                    "pages add up to the whole list, in its order");
            assertEquals("OPEN", everything.getFirst().status());
            assertEquals(0, repository.countPendingRequests(t3));
            assertTrue(repository.findPendingRequests(t3, null, 51).isEmpty());
        } finally {
            sql("delete from quarantine_incidents where tenant_id='" + t3 + "'");
            sql("delete from tenants where tenant_id='" + t3 + "'");
        }
    }

    /** Task 0131 (#62, changeset 059): a quarantined document's release request must exist, as an incident's already did. */
    @Test
    void aQuarantinedDocumentNamesARealReleaseRequest() {
        assertEquals(1, count("select count(*) from pg_constraint where conname = 'fk_quarantined_documents_release_request'"
                + " and conrelid = 'quarantined_documents'::regclass and confrelid = 'quarantine_release_requests'::regclass and contype = 'f'"));
        assertEquals(1, count("select count(*) from pg_constraint where conname = 'fk_quarantine_incidents_release_request' and contype = 'f'"),
                "the incident's key, which this one matches");
    }

    /**
     * Task 0118 (0115b, Q-13): the summary query counts what the list query lets the person know of, and the service
     * never counts a document of a level the person can't open; a filter incident being prepared counts every document
     * it caught for who reviews every level; released by closed_at within 30 days; one entity only.
     */
    @Test
    void theSummaryCountsWhatTheListShowsAndNoLevelThePersonCantOpen() {
        UUID t4 = UUID.fromString("10000000-0000-0000-0000-000000004804");
        sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + t4 + "', 'quarantine-t4', 'Quarantine summary', 'ACTIVE')");
        try {
            Instant now = Instant.now();
            UUID mixed = UUID.randomUUID(), hcOnly = UUID.randomUUID();
            // status, by, closed, Standard (all, in force), Highly Confidential (all, in force), a filter's expected count
            summaryIncident(t4, mixed, "OPEN", "stan", null, 2, 1, 3, 3, null);
            summaryIncident(t4, hcOnly, "OPEN", "rory", null, 0, 0, 2, 2, null);
            summaryIncident(t4, UUID.randomUUID(), "RELEASED", "stan", now.minusSeconds(86_400), 1, 0, 0, 0, null);
            summaryIncident(t4, UUID.randomUUID(), "RELEASED", "rory", now.minusSeconds(86_400), 0, 0, 1, 0, null);
            summaryIncident(t4, UUID.randomUUID(), "RELEASED", "stan", now.minusSeconds(31L * 86_400), 1, 0, 0, 0, null);
            summaryIncident(t4, UUID.randomUUID(), "OPEN", "rita", null, 2, 2, 0, 0, 10L); // a filter incident being prepared
            for (UUID incident : List.of(mixed, hcOnly)) {
                jdbc.update("insert into quarantine_release_requests(request_id, tenant_id, incident_id, reason, requested_by, requested_at, "
                        + "status, expires_at) values (:id, :t, :i, 'Investigation closed', 'rory', now(), 'PENDING', now() + interval '7 days')",
                        new MapSqlParameterSource().addValue("id", UUID.randomUUID()).addValue("t", t4).addValue("i", incident));
            }
            Instant since = now.minusSeconds(30L * 86_400);

            QuarantineRepository.Visibility steward = new QuarantineRepository.Visibility("sam",
                    java.util.EnumSet.of(SensitivityLevel.STANDARD, SensitivityLevel.CONFIDENTIAL));
            QuarantineRepository.Summary seen = repository.summary(t4, steward, since);
            assertEquals(repository.findIncidents(t4, steward, null, 1000).stream().filter(Incident::open).count(), seen.openIncidents(), "as the list");
            assertEquals(2, seen.openIncidents(), "mixed and the filter incident, never the Highly Confidential one");
            assertEquals(1, seen.releaseRequested(), "the request on the Highly Confidential incident is not counted");
            assertEquals(1, seen.releasedSince(), "released a day ago, Standard; not the one 31 days ago, nor the hidden one");
            assertEquals(new QuarantineService.QuarantineSummary(3, 2, 1, 1), quarantine.summary(as(t4, "sam", STEWARD)),
                    "held: the Standard rows in force only (1 + 2), never mixed's three Highly Confidential ones");

            QuarantineRepository.Summary all = repository.summary(t4, new QuarantineRepository.Visibility("rita", null), since);
            assertEquals(new QuarantineRepository.Summary(3, 2, 2, 4 + 2 + 10, 3, 0, 5), all);
            assertEquals(new QuarantineService.QuarantineSummary(16, 3, 2, 2), quarantine.summary(as(t4, "rita", RESTRICTED)));

            // Who made an incident knows of it, but with no level to open counts none of its documents.
            assertEquals(new QuarantineService.QuarantineSummary(0, 1, 1, 1), quarantine.summary(as(t4, "stan", ADMIN)));
            assertEquals(new QuarantineService.QuarantineSummary(0, 0, 0, 0), quarantine.summary(as(UUID.randomUUID(), "rita", RESTRICTED)),
                    "another entity's incidents are not counted");
        } finally {
            sql("delete from quarantine_release_requests where tenant_id='" + t4 + "'");
            sql("delete from quarantine_incidents where tenant_id='" + t4 + "'");
            sql("delete from tenants where tenant_id='" + t4 + "'");
        }
    }

    private void summaryIncident(UUID tenant, UUID id, String status, String by, Instant closedAt, int standard, int standardInForce,
                                 int highly, int highlyInForce, Long expected) {
        int documents = standard + highly, released = documents - standardInForce - highlyInForce;
        String filter = expected == null ? "null, null, null, null, null"
                : "now() - interval '10 days', now(), '{}'::jsonb, now(), :expected";
        jdbc.update("insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_by_display_name, "
                + "created_at, status, closed_at, document_count, released_count, standard_count, standard_in_force, "
                + "highly_confidential_count, highly_confidential_in_force, "
                + "filter_received_from, filter_received_to, filter_fields, cutoff_received_at, expected_count) values (:id, :t, 'Incident', "
                + "'Reason', :scope, :by, 'Person', now() - interval '40 days', :status, :closed, :docs, :released, :std, :stdIn, :hc, :hcIn, "
                + filter + ")",
                new MapSqlParameterSource().addValue("id", id).addValue("t", tenant).addValue("by", by).addValue("status", status)
                        .addValue("scope", expected == null ? "DOCUMENT" : "FILTER")
                        .addValue("closed", closedAt == null ? null : java.sql.Timestamp.from(closedAt), java.sql.Types.TIMESTAMP)
                        .addValue("docs", documents).addValue("released", released).addValue("std", standard).addValue("stdIn", standardInForce)
                        .addValue("hc", highly).addValue("hcIn", highlyInForce).addValue("expected", expected));
    }

    private void insertIncident(UUID tenant, UUID id, String status, Instant at, String by, int standard, int highly) {
        jdbc.update("insert into quarantine_incidents(incident_id, tenant_id, name, reason, scope, created_by, created_by_display_name, "
                + "created_at, status, closed_at, document_count, standard_count, highly_confidential_count) values (:id, :t, 'Incident', 'Reason', "
                + "'DOCUMENT', :by, 'Person', :at, :status, case when cast(:status as text)='RELEASED' then cast(:at as timestamptz) end, :std + :hc, :std, :hc)",
                new MapSqlParameterSource().addValue("id", id).addValue("t", tenant).addValue("by", by)
                        .addValue("at", java.sql.Timestamp.from(at)).addValue("status", status).addValue("std", standard).addValue("hc", highly));
    }
}
