package com.sdv.platform.application.approvals;

import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.persistence.approvals.JdbcRequestReadStateRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.function.Executable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0125 (backlog 7, Q-18): a requester's read state on a real PostgreSQL database (changeset 058), with the
 * application's own repository and service: two sessions of the same person agree; nobody reads or marks another
 * person's state or request (nor one in another entity); the first read counts every decision there as read; the
 * pop-up's time only moves forward and never past now; the tables' checks refuse bad rows; a request's reads go with it.
 * <p>
 * Runs only when SDV_IT_JDBC_URL is set (Test-SDV-SchemaUpgrade.ps1, its scratch database); skipped in the normal build.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class RequestReadStatePostgresTest {
    private static final UUID T1 = UUID.fromString("10000000-0000-0000-0000-0000000125e1");
    private static final UUID T2 = UUID.fromString("10000000-0000-0000-0000-0000000125e2");
    private static final UUID S1 = UUID.fromString("20000000-0000-0000-0000-0000000125e1");
    private static final UUID S2 = UUID.fromString("20000000-0000-0000-0000-0000000125e2");
    private static final UUID SUB1 = UUID.fromString("30000000-0000-0000-0000-0000000125e1");
    private static final UUID SUB2 = UUID.fromString("30000000-0000-0000-0000-0000000125e2");
    private static final UUID D1 = UUID.fromString("41000000-0000-0000-0000-0000000125e1");
    private static final UUID D2 = UUID.fromString("41000000-0000-0000-0000-0000000125e2");
    /** Alice's in T1: approved, declined, waiting, expired with nobody deciding. */
    private static final UUID A_APPROVED = UUID.fromString("50000000-0000-0000-0000-0000000125e1");
    private static final UUID A_DECLINED = UUID.fromString("50000000-0000-0000-0000-0000000125e2");
    private static final UUID A_WAITING = UUID.fromString("50000000-0000-0000-0000-0000000125e3");
    private static final UUID A_EXPIRED = UUID.fromString("50000000-0000-0000-0000-0000000125e4");
    /** Bob's in T1; Alice's (same subject) in T2. */
    private static final UUID B_APPROVED = UUID.fromString("50000000-0000-0000-0000-0000000125e5");
    private static final UUID A_OTHER_ENTITY = UUID.fromString("50000000-0000-0000-0000-0000000125e6");
    private static final String ALICE = "alice-0125";
    private static final String BOB = "bob-0125";

    private final DriverManagerDataSource dataSource = new DriverManagerDataSource(
            System.getenv("SDV_IT_JDBC_URL"), System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD"));
    private final NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(dataSource);
    private final JdbcRequestReadStateRepository repository = new JdbcRequestReadStateRepository(jdbc);
    // Whole seconds, as PostgreSQL keeps them exactly.
    private final ApprovalsFixture.MutableClock clock =
            new ApprovalsFixture.MutableClock(Instant.now().truncatedTo(ChronoUnit.SECONDS));
    /** Two services on one database: two sessions (devices) of the same people. */
    private final RequestReadStateService laptop = new RequestReadStateService(repository, clock);
    private final RequestReadStateService tablet = new RequestReadStateService(new JdbcRequestReadStateRepository(jdbc), clock);

    private void sql(String statement) {
        jdbc.getJdbcTemplate().execute(statement);
    }

    private long count(String query) {
        Long value = jdbc.queryForObject(query, new MapSqlParameterSource(), Long.class);
        return value == null ? 0 : value;
    }

    private static String code(Executable call) {
        Throwable thrown = assertThrows(RuntimeException.class, call);
        assertInstanceOf(CodedRefusal.class, thrown, thrown.toString());
        return ((CodedRefusal) thrown).errorCode().code();
    }

    private void seed(Instant t0) {
        for (Object[] t : new Object[][]{{T1, S1, SUB1, D1, "rrs-t1"}, {T2, S2, SUB2, D2, "rrs-t2"}}) {
            sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + t[0] + "', '" + t[4] + "', 'Read state test', 'ACTIVE')");
            sql("insert into ingestion_sources(source_id, tenant_id, source_key, display_name, status, auth_type) values ('"
                    + t[1] + "', '" + t[0] + "', 'loans', 'Loans', 'ACTIVE', 'JWT_BEARER')");
            sql("insert into submissions(submission_id, tenant_id, source_id, source_submission_id, expected_document_count, status) values ('"
                    + t[2] + "', '" + t[0] + "', '" + t[1] + "', 'sub', 1, 'COMPLETE')");
            sql("insert into documents(document_id, tenant_id, submission_id, source_id, source_document_id, original_filename, media_type, "
                    + "content_sha256, content_size_bytes, status, ingested_at, available_at, page_count, sensitivity_level) values ('"
                    + t[3] + "', '" + t[0] + "', '" + t[2] + "', '" + t[1] + "', '" + t[3] + "', 'doc.pdf', 'application/pdf', "
                    + "repeat('a', 64), 100, 'AVAILABLE', now(), now(), 2, 'HIGHLY_CONFIDENTIAL')");
        }
        request(A_APPROVED, T1, D1, ALICE, "APPROVED", t0.minus(Duration.ofHours(5)), t0.plus(Duration.ofDays(1)));
        request(A_DECLINED, T1, D1, ALICE, "DECLINED", t0.minus(Duration.ofHours(3)), t0.plus(Duration.ofDays(1)));
        request(A_WAITING, T1, D1, ALICE, "PENDING", null, t0.plus(Duration.ofHours(6)));
        // Nobody decided: it counts at its expiry time, which is later than the decline.
        request(A_EXPIRED, T1, D1, ALICE, "EXPIRED", null, t0.minus(Duration.ofHours(1)));
        request(B_APPROVED, T1, D1, BOB, "APPROVED", t0.minus(Duration.ofMinutes(30)), t0.plus(Duration.ofDays(1)));
        request(A_OTHER_ENTITY, T2, D2, ALICE, "APPROVED", t0.minus(Duration.ofMinutes(10)), t0.plus(Duration.ofDays(1)));
    }

    private void request(UUID id, UUID tenant, UUID document, String by, String status, Instant decidedAt, Instant expiresAt) {
        String decided = decidedAt == null ? "null, null" : "'approver', '" + decidedAt + "'";
        sql("insert into access_requests(request_id, tenant_id, kind, document_id, reason, requested_by, requested_at, status, "
                + "expires_at, decided_by, decided_at) values ('" + id + "', '" + tenant + "', 'PRINT', '" + document
                + "', 'Hearing bundle', '" + by + "', now() - interval '2 days', '" + status + "', '" + expiresAt + "', " + decided + ")");
    }

    @Test
    void eachPersonHasOneStateOnEveryDeviceAndOnlyTheirOwn() {
        Instant t0 = clock.instant();
        seed(t0);

        // ---- The first read counts every decision there as read; the pop-up has told up to the latest one.
        RequestReadStateService.ReadState first = laptop.state(T1, ALICE);
        assertEquals(Map.of(A_APPROVED, "APPROVED", A_DECLINED, "DECLINED", A_EXPIRED, "EXPIRED"), first.viewed());
        assertEquals(t0.minus(Duration.ofHours(1)), first.noticedUpTo(), "an expiry nobody decided counts at its expiry time");
        assertEquals(1, count("select count(*) from access_request_notice_marks where tenant_id = '" + T1 + "' and subject = '" + ALICE + "'"));

        // ---- The second device reads the same state and starts nothing new.
        assertEquals(first, tablet.state(T1, ALICE));
        assertFalse(repository.start(T1, ALICE, clock.instant()), "the state is there already");

        // ---- A request decided later is unread on both devices until one marks it.
        sql("update access_requests set status = 'APPROVED', decided_by = 'approver', decided_at = '" + t0 + "' where request_id = '" + A_WAITING + "'");
        assertFalse(laptop.state(T1, ALICE).viewed().containsKey(A_WAITING));
        RequestReadStateService.ReadState marked = tablet.mark(T1, ALICE,
                List.of(new RequestReadStateService.Item(A_WAITING, "APPROVED")), t0);
        assertEquals("APPROVED", marked.viewed().get(A_WAITING));
        assertEquals(t0, marked.noticedUpTo());
        assertEquals(marked, laptop.state(T1, ALICE), "the other device shows it read too");

        // ---- A later state replaces an earlier one; the pop-up's time never moves back, nor past now.
        laptop.mark(T1, ALICE, List.of(new RequestReadStateService.Item(A_WAITING, "EXPIRED")), t0.minus(Duration.ofDays(3)));
        assertEquals("EXPIRED", tablet.state(T1, ALICE).viewed().get(A_WAITING));
        assertEquals(t0, tablet.state(T1, ALICE).noticedUpTo(), "an earlier time leaves it");
        clock.advance(Duration.ofMinutes(5));
        assertEquals(t0.plus(Duration.ofMinutes(5)), laptop.mark(T1, ALICE, null, t0.plus(Duration.ofDays(30))).noticedUpTo(),
                "a later time than now is kept as now");

        // ---- Nobody reads another person's state: Bob's is his own, from his own requests.
        RequestReadStateService.ReadState bob = laptop.state(T1, BOB);
        assertEquals(Map.of(B_APPROVED, "APPROVED"), bob.viewed());
        assertEquals(t0.minus(Duration.ofMinutes(30)), bob.noticedUpTo());
        // ... and the same subject in another entity is another state.
        assertEquals(Map.of(A_OTHER_ENTITY, "APPROVED"), laptop.state(T2, ALICE).viewed());
        assertFalse(laptop.state(T1, ALICE).viewed().containsKey(A_OTHER_ENTITY));

        // ---- Nobody marks a request that isn't theirs, nor one in another entity, nor one that isn't there.
        long before = count("select count(*) from access_request_reads");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, ALICE, List.of(new RequestReadStateService.Item(B_APPROVED, "APPROVED")), null)));
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, ALICE, List.of(new RequestReadStateService.Item(A_OTHER_ENTITY, "APPROVED")), null)));
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, ALICE, List.of(new RequestReadStateService.Item(UUID.randomUUID(), "APPROVED")), null)));
        // One of theirs with one that isn't: nothing is marked.
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, ALICE, List.of(
                new RequestReadStateService.Item(A_APPROVED, "APPROVED"), new RequestReadStateService.Item(B_APPROVED, "APPROVED")), null)));
        assertEquals(before, count("select count(*) from access_request_reads"));
        assertEquals("APPROVED", tablet.state(T1, BOB).viewed().get(B_APPROVED), "Bob's state is unchanged");

        // ---- The tables' checks.
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.getJdbcTemplate().update(
                "insert into access_request_reads(tenant_id, subject, request_id, read_state, read_at) values (?, ?, ?, 'SEEN', now())",
                T1, BOB, A_APPROVED), "ck_access_request_reads_state");
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.getJdbcTemplate().update(
                "insert into access_request_notice_marks(tenant_id, subject, created_at) values (?, ' ', now())", T1),
                "ck_access_request_notice_marks_subject");
        assertEquals(0, count("select count(*) from information_schema.columns where table_name in "
                + "('access_request_reads', 'access_request_notice_marks') and data_type in ('text', 'character varying') "
                + "and column_name not in ('subject', 'read_state')"), "IDs, state codes and times only, never text");

        // ---- A request's reads go with it.
        sql("delete from access_requests where request_id = '" + A_DECLINED + "'");
        assertFalse(laptop.state(T1, ALICE).viewed().containsKey(A_DECLINED));
    }
}
