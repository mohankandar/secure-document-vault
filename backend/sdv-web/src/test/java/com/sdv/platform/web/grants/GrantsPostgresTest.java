package com.sdv.platform.web.grants;

import com.sdv.platform.application.port.ItLookRepository.Grant;
import com.sdv.platform.application.port.SupportSessionRepository.Session;
import com.sdv.platform.persistence.grants.JdbcItLookRepository;
import com.sdv.platform.persistence.grants.JdbcSupportSessionRepository;
import com.sdv.platform.persistence.grants.JdbcTechnicalDocumentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0110b on a real PostgreSQL (changeset 055): it_look_grants and support_sessions with their rules in the database
 * (lengths, never to oneself, one open session per entity), and IT's technical view of a document.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class GrantsPostgresTest {
    private final DriverManagerDataSource source = new DriverManagerDataSource(System.getenv("SDV_IT_JDBC_URL"),
            System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD"));
    private final JdbcTemplate db = new JdbcTemplate(source);
    private final NamedParameterJdbcTemplate named = new NamedParameterJdbcTemplate(source);
    private final JdbcSupportSessionRepository sessions = new JdbcSupportSessionRepository(named);
    private final JdbcItLookRepository looks = new JdbcItLookRepository(named);
    private final JdbcTechnicalDocumentRepository technical = new JdbcTechnicalDocumentRepository(named);
    private final UUID entity = UUID.randomUUID();
    private final Instant t0 = Instant.now().truncatedTo(ChronoUnit.MICROS);

    @BeforeEach
    void entity() {
        db.update("insert into tenants(tenant_id, tenant_key, display_name, status) values (?, ?, 'Grants', 'ACTIVE')",
                entity, "grants-" + entity);
    }

    private Session session(Instant start, int minutes) {
        return new Session(UUID.randomUUID(), entity, "it.anna", "Anna", "INC-42", start, start.plus(Duration.ofMinutes(minutes)),
                null, null, null, null);
    }

    private Grant look(String to, int minutes) {
        return new Grant(UUID.randomUUID(), entity, UUID.randomUUID(), "bu.lina", "Lina", to, "INC-7", minutes, t0,
                t0.plus(Duration.ofMinutes(minutes)), null, null, null, null);
    }

    @Test
    void oneOpenSupportSessionPerEntityOfAtMostFourHours() {
        Session first = session(t0, 240);
        sessions.insert(first);
        assertEquals(first.sessionId(), sessions.findOpen(entity, t0.plusSeconds(60)).orElseThrow().sessionId());
        assertTrue(sessions.findOpen(entity, t0.plus(Duration.ofMinutes(240))).isEmpty(), "past its end time");
        assertThrows(DataAccessException.class, () -> sessions.insert(session(t0, 30)), "a second unended session");

        assertTrue(sessions.end(entity, first.sessionId(), "it.ben", "Ben", "ENDED_BY_IT", t0.plusSeconds(120)));
        assertFalse(sessions.end(entity, first.sessionId(), "it.ben", "Ben", "ENDED_BY_IT", t0.plusSeconds(180)), "only once");
        assertTrue(sessions.findOpen(entity, t0.plusSeconds(130)).isEmpty());
        Session ended = sessions.recent(entity, 10).getFirst();
        assertEquals("ENDED_BY_IT", ended.endReason());
        assertEquals("Ben", ended.endedByName());

        Session byOps = session(t0.plusSeconds(200), 60); // a new one after the end, ended by support (changeset 057)
        sessions.insert(byOps);
        assertTrue(sessions.end(entity, byOps.sessionId(), "po.max", "Max", "ENDED_BY_SUPPORT", t0.plusSeconds(260)));
        assertEquals("ENDED_BY_SUPPORT", sessions.recent(entity, 10).getFirst().endReason());
        assertThrows(DataAccessException.class, () -> db.update(
                "insert into support_sessions(session_id, tenant_id, granted_by, reason, started_at, expires_at, ended_at, ended_by, end_reason) values (?, ?, 'it.x', 'Some reason', ?, ?, ?, 'x', 'ENDED_BY_X')",
                UUID.randomUUID(), entity, java.sql.Timestamp.from(t0), java.sql.Timestamp.from(t0.plusSeconds(60)),
                java.sql.Timestamp.from(t0.plusSeconds(30))), "an unknown end reason");
        assertThrows(DataAccessException.class, () -> db.update(
                "insert into support_sessions(session_id, tenant_id, granted_by, reason, started_at, expires_at, ended_at, end_reason) values (?, ?, 'it.x', 'Too long', ?, ?, ?, 'EXPIRED')",
                UUID.randomUUID(), entity, java.sql.Timestamp.from(t0), java.sql.Timestamp.from(t0.plus(Duration.ofMinutes(241))),
                java.sql.Timestamp.from(t0)), "more than 4 hours");
    }

    @Test
    void dueSessionsAreFoundAndEndedByTime() {
        Session s = session(t0, 15);
        sessions.insert(s);
        assertTrue(sessions.due(t0.plusSeconds(60), 100).stream().noneMatch(d -> d.sessionId().equals(s.sessionId())));
        assertTrue(sessions.due(t0.plus(Duration.ofMinutes(15)), 1000).stream().anyMatch(d -> d.sessionId().equals(s.sessionId())));
        assertTrue(sessions.end(entity, s.sessionId(), null, null, "EXPIRED", t0.plus(Duration.ofMinutes(15))));
        assertTrue(sessions.lockUnended(entity).isEmpty());
    }

    @Test
    void itLookGrantsKeepTheirRulesInTheDatabase() {
        Grant g = look("it.sam", 30);
        looks.insert(g);
        assertEquals(g.grantId(), looks.findOpen(entity, g.documentId(), "it.sam", t0.plusSeconds(60)).orElseThrow().grantId());
        assertTrue(looks.findOpen(entity, g.documentId(), "it.zoe", t0.plusSeconds(60)).isEmpty());
        assertTrue(looks.findOpen(UUID.randomUUID(), g.documentId(), "it.sam", t0.plusSeconds(60)).isEmpty());

        looks.markOpened(entity, g.grantId(), t0.plusSeconds(90));
        looks.markOpened(entity, g.grantId(), t0.plusSeconds(500));
        assertEquals(t0.plusSeconds(90), looks.find(entity, g.grantId()).orElseThrow().firstOpenedAt(), "the first opening stays");

        assertEquals(1, looks.grantedBy(entity, "bu.lina", t0.minusSeconds(1), 10).size());
        assertEquals(1, looks.grantedTo(entity, "it.sam", t0.minusSeconds(1), 10).size());
        assertTrue(looks.end(entity, g.grantId(), "bu.lina", "ENDED_BY_GRANTER", t0.plusSeconds(120)));
        assertFalse(looks.end(entity, g.grantId(), "bu.lina", "ENDED_BY_GRANTER", t0.plusSeconds(130)));
        assertEquals("ENDED_BY_GRANTER", looks.find(entity, g.grantId()).orElseThrow().endReason());

        assertThrows(DataAccessException.class, () -> looks.insert(look("bu.lina", 15)), "never to oneself");
        assertThrows(DataAccessException.class, () -> looks.insert(look("it.sam", 45)), "15, 30 or 60 minutes only");
        assertThrows(DataAccessException.class, () -> looks.insert(look("it sam", 15)), "a user ID");
    }

    @Test
    void dueLooksAreFound() {
        Grant g = look("it.sam", 15);
        looks.insert(g);
        assertTrue(looks.due(t0.plus(Duration.ofMinutes(15)), 1000).stream().anyMatch(d -> d.grantId().equals(g.grantId())));
        assertTrue(looks.end(entity, g.grantId(), null, "EXPIRED", t0.plus(Duration.ofMinutes(15))));
        assertTrue(looks.due(t0.plus(Duration.ofMinutes(16)), 1000).stream().noneMatch(d -> d.grantId().equals(g.grantId())));
    }

    @Test
    void theTechnicalViewReadsADocumentsFactsAndOnlyInItsEntity() {
        UUID src = UUID.randomUUID(), sub = UUID.randomUUID(), vol = UUID.randomUUID(), doc = UUID.randomUUID();
        db.update("insert into ingestion_sources(source_id, tenant_id, source_key, display_name, status, auth_type) values (?, ?, ?, 'Loans', 'ACTIVE', 'JWT_BEARER')", src, entity, "loans-" + src);
        db.update("insert into submissions(submission_id, tenant_id, source_id, source_submission_id, expected_document_count, status) values (?, ?, ?, 'sub', 1, 'COMPLETE')", sub, entity, src);
        db.update("insert into storage_volumes(volume_id, tenant_id, provider_id, display_name, root_path, state, priority, warning_percent, stop_write_percent) values (?, ?, 'LOCAL_FILESYSTEM', 'Local', ?, 'ACTIVE', 1, 80, 90)",
                vol, entity, "/tmp/grants-" + vol);
        db.update("insert into documents(document_id, tenant_id, submission_id, source_id, source_document_id, original_filename, media_type, content_sha256, content_size_bytes, status, available_at, page_count) "
                + "values (?, ?, ?, ?, 'd', 'secret-name.pdf', 'application/pdf', ?, 1234, 'AVAILABLE', now(), 3)", doc, entity, sub, src, "a".repeat(64));
        db.update("insert into document_storage_refs(document_id, tenant_id, provider_id, storage_volume_id, object_key, encrypted_size_bytes, integrity_value) values (?, ?, 'LOCAL_FILESYSTEM', ?, ?, 1300, ?)",
                doc, entity, vol, "obj-" + doc, "a".repeat(64));

        var found = technical.find(entity, doc).orElseThrow();
        assertEquals("AVAILABLE", found.status());
        assertEquals("Loans", found.sourceName());
        assertEquals(1234L, found.sizeBytes());
        assertEquals(3, found.pageCount());
        assertEquals("Local", found.volumeName());
        assertEquals(1300L, found.encryptedSizeBytes());
        assertFalse(found.quarantined());
        assertFalse(found.toString().contains("secret-name"), "no file name");
        assertTrue(technical.find(UUID.randomUUID(), doc).isEmpty(), "another entity");
    }
}
