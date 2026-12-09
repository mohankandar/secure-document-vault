package com.sdv.platform.application.audit;

import com.documentplatform.crypto.CustomerId;
import com.documentplatform.crypto.testkit.InMemoryKeyService;
import com.sdv.platform.application.port.AuditAnchors;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.persistence.audit.JdbcAuditChain;
import com.sdv.platform.persistence.audit.JdbcAuditChainReader;
import com.sdv.platform.persistence.audit.JdbcAuditSealKeyStore;
import com.sdv.platform.persistence.business.JdbcPageViewAuditRepository;
import com.sdv.platform.persistence.foundation.JdbcFoundationRepository;
import com.sdv.platform.web.audit.ChainSealKeys;
import com.sdv.platform.web.audit.FileAuditAnchors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md), on a real PostgreSQL (Test-SDV-SchemaUpgrade.ps1 step 4f and CI).
 * Vero seals every audit row in the transaction that writes it; then someone with the tables' owner account (triggers
 * switched off, as an attacker would) changes, deletes, adds, re-orders or cuts off rows, or forges a seal without the
 * key, and the check finds each. Each case uses its own entity; findings are read for that entity only.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class AuditIntegrityPostgresTest {
    private static final DriverManagerDataSource dataSource = new DriverManagerDataSource(
            System.getenv("SDV_IT_JDBC_URL"), System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD"));
    private static final NamedParameterJdbcTemplate jdbc = new NamedParameterJdbcTemplate(dataSource);
    private static final DataSourceTransactionManager transactions = new DataSourceTransactionManager(dataSource);
    private static final TransactionTemplate tx = new TransactionTemplate(transactions);
    private static final CustomerId CUSTOMER = CustomerId.of(UUID.fromString("10000000-0000-0000-0000-00000013300c"));
    private static InMemoryKeyService keyService;
    @TempDir
    static Path anchorFolder;

    private static ChainSealKeys keys;
    private static JdbcAuditChain chain;
    private static JdbcFoundationRepository foundation;
    private static AuditIntegrityService integrity;

    @BeforeAll
    static void wire() {
        keyService = new InMemoryKeyService().createKeysOnDemand();
        keys = new ChainSealKeys(keyService, CUSTOMER, new JdbcAuditSealKeyStore(jdbc), transactions);
        AuditIntegrityService[] holder = new AuditIntegrityService[1];
        chain = new JdbcAuditChain(jdbc, transactions, keys, Clock.systemUTC(), (t, v) -> holder[0].headWentBack(t, v));
        foundation = new JdbcFoundationRepository(jdbc, chain);
        AuditAnchors anchors = new FileAuditAnchors(anchorFolder.toString(), List.of(), null);
        integrity = new AuditIntegrityService(new JdbcAuditChainReader(jdbc), keys, anchors, foundation, Clock.systemUTC());
        holder[0] = integrity;
    }

    private static void sql(String statement) {
        jdbc.getJdbcTemplate().execute(statement);
    }

    private static long number(String query) {
        Long n = jdbc.getJdbcTemplate().queryForObject(query, Long.class);
        return n == null ? 0 : n;
    }

    /** As the tables' owner, with the append-only triggers off: what an attacker with the database account can do. */
    private static void asOwner(String... statements) {
        tx.executeWithoutResult(s -> {
            sql("alter table audit_events disable trigger user");
            sql("alter table audit_seals disable trigger user");
            for (String st : statements) sql(st);
            sql("alter table audit_events enable trigger user");
            sql("alter table audit_seals enable trigger user");
        });
    }

    private static AuditEvent event(UUID tenant, String action, int n) {
        return new AuditEvent(UUID.randomUUID(), tenant, "USER", "ari", action, "DOCUMENT", UUID.randomUUID().toString(),
                Instant.now(), "c-" + n, AuditOutcome.SUCCESS, "{\"n\":" + n + ",\"note\":\"é \\\" end\"}", "Ari Lane");
    }

    /** An entity with 2 rows from before the chain, then 8 sealed rows one by one and 4 in one batch; checked clean and anchored. */
    private static UUID entityWithAChain(String name) {
        UUID tenant = UUID.randomUUID();
        sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + tenant + "', '" + name + "-"
                + tenant.toString().substring(0, 8) + "', 'Audit integrity " + name + "', 'ACTIVE')");
        for (int i = 0; i < 2; i++) {
            sql("insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, occurred_at, outcome, safe_details) "
                    + "values ('" + UUID.randomUUID() + "', '" + tenant + "', 'USER', 'old', 'BUSINESS_SEARCH', 'TENANT', '" + tenant
                    + "', timestamptz '2026-01-0" + (i + 1) + " 10:00:00+00', 'SUCCESS', '{\"resultCount\":" + i + "}'::jsonb)");
        }
        for (int i = 0; i < 8; i++) foundation.append(event(tenant, "DOCUMENT_VIEW_OPENED", i));
        foundation.appendAll(List.of(event(tenant, "DOCUMENT_PRINTED", 8), event(tenant, "DOCUMENT_PRINTED", 9),
                event(tenant, "DOCUMENT_PRINTED", 10), event(tenant, "DOCUMENT_PRINTED", 11)));
        assertEquals(List.of(), findings(tenant, true), "a fresh chain is clean");
        return tenant;
    }

    private static List<AuditIntegrityService.Finding> findings(UUID tenant, boolean full) {
        return integrity.check(full).findings().stream().filter(f -> f.tenantId().equals(tenant)).toList();
    }

    private static List<AuditIntegrityService.Kind> kinds(UUID tenant) {
        return findings(tenant, true).stream().map(AuditIntegrityService.Finding::kind).distinct().toList();
    }

    private static String eventAt(UUID tenant, long seq) {
        return jdbc.queryForObject("select audit_event_id::text from audit_seals where tenant_id = :t and chain_seq = :s",
                new MapSqlParameterSource("t", tenant).addValue("s", seq), String.class);
    }

    @Test
    void everyRowIsSealedInOrderAndTheChainStartsWithACountOfTheRowsBefore() {
        UUID tenant = entityWithAChain("clean");
        assertEquals(13, number("select last_seq from audit_chain_heads where tenant_id = '" + tenant + "'"), "marker + 12 rows");
        assertEquals(13, number("select count(*) from audit_seals where tenant_id = '" + tenant + "'"));
        assertEquals(2, number("select count(*) from audit_events e where tenant_id = '" + tenant
                + "' and not exists (select 1 from audit_seals s where s.audit_event_id = e.audit_event_id)"), "old rows are not rewritten");
        String marker = jdbc.queryForObject("select e.safe_details::text from audit_seals s join audit_events e using (audit_event_id) "
                + "where s.tenant_id = :t and s.chain_seq = 1", new MapSqlParameterSource("t", tenant), String.class);
        assertTrue(marker.contains("\"earlierRows\": 2"), marker);
        assertTrue(integrity.check(false).findings().stream().noneMatch(f -> f.tenantId().equals(tenant)), "the incremental check agrees");
    }

    @Test
    void aChangedRowShows() {
        UUID tenant = entityWithAChain("changed");
        asOwner("update audit_events set safe_details = '{\"n\":5}'::jsonb where audit_event_id = '" + eventAt(tenant, 6) + "'");
        List<AuditIntegrityService.Finding> found = findings(tenant, true);
        assertTrue(found.contains(new AuditIntegrityService.Finding(tenant, AuditIntegrityService.Kind.CHANGED_ROW, "6")), found.toString());
    }

    @Test
    void aDeletedRowShowsWithOrWithoutItsSeal() {
        UUID tenant = entityWithAChain("deleted");
        String fifth = eventAt(tenant, 5);
        asOwner("delete from audit_seals where audit_event_id = '" + fifth + "'", "delete from audit_events where audit_event_id = '" + fifth + "'");
        assertTrue(kinds(tenant).contains(AuditIntegrityService.Kind.MISSING_NUMBERS), "both gone: a hole in the numbers");

        UUID other = entityWithAChain("deleted-row");
        String seventh = eventAt(other, 7);
        try {
            asOwner("alter table audit_seals drop constraint audit_seals_audit_event_id_fkey",
                    "delete from audit_events where audit_event_id = '" + seventh + "'");
            assertTrue(findings(other, true).contains(new AuditIntegrityService.Finding(other, AuditIntegrityService.Kind.ROW_GONE, "7")));
        } finally {
            sql("alter table audit_seals add constraint audit_seals_audit_event_id_fkey foreign key (audit_event_id) references audit_events(audit_event_id) not valid");
        }
    }

    @Test
    void anAddedRowShowsWithoutASealAndWithAMadeUpOne() {
        UUID tenant = entityWithAChain("added");
        asOwner("insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, occurred_at, outcome, safe_details) "
                + "values ('" + UUID.randomUUID() + "', '" + tenant + "', 'USER', 'ari', 'DOCUMENT_VIEW_OPENED', 'TENANT', '" + tenant
                + "', now(), 'SUCCESS', '{}'::jsonb)");
        assertTrue(kinds(tenant).contains(AuditIntegrityService.Kind.EARLIER_ROWS_CHANGED), "an unsealed row is not one of the rows before the chain");

        // No forgery: someone with the database but not the key makes a seal with a key of their own.
        UUID forged = entityWithAChain("forged");
        UUID row = UUID.randomUUID();
        byte[] made = new byte[32];
        new SecureRandom().nextBytes(made);
        String hex = java.util.HexFormat.of().formatHex(made);
        UUID keyId = jdbc.queryForObject("select key_id from audit_chain_heads where tenant_id = :t", new MapSqlParameterSource("t", forged), UUID.class);
        asOwner("insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id, occurred_at, outcome, safe_details) "
                        + "values ('" + row + "', '" + forged + "', 'USER', 'ari', 'DOCUMENT_VIEW_OPENED', 'TENANT', '" + forged + "', now(), 'SUCCESS', '{}'::jsonb)",
                "insert into audit_seals(audit_event_id, tenant_id, chain_seq, key_id, seal) values ('" + row + "', '" + forged + "', 14, '" + keyId + "', '\\x" + hex + "')",
                "update audit_chain_heads set last_seq = 14, last_seal = '\\x" + hex + "' where tenant_id = '" + forged + "'");
        assertTrue(findings(forged, true).contains(new AuditIntegrityService.Finding(forged, AuditIntegrityService.Kind.CHANGED_ROW, "14")));
    }

    @Test
    void reOrderedRowsShow() {
        UUID tenant = entityWithAChain("reordered");
        String third = eventAt(tenant, 3);
        String fourth = eventAt(tenant, 4);
        asOwner("update audit_seals set chain_seq = 1000 where audit_event_id = '" + third + "'",
                "update audit_seals set chain_seq = 3 where audit_event_id = '" + fourth + "'",
                "update audit_seals set chain_seq = 4 where audit_event_id = '" + third + "'");
        List<AuditIntegrityService.Finding> found = findings(tenant, true);
        assertTrue(found.contains(new AuditIntegrityService.Finding(tenant, AuditIntegrityService.Kind.CHANGED_ROW, "3")), found.toString());
    }

    @Test
    void cuttingOffTheNewestRowsShowsThroughTheAnchorAndAnAcknowledgedRestoreClearsIt() {
        UUID tenant = entityWithAChain("cut");
        List<String> last = List.of(eventAt(tenant, 11), eventAt(tenant, 12), eventAt(tenant, 13));
        byte[] tenth = jdbc.queryForObject("select seal from audit_seals where tenant_id = :t and chain_seq = 10", new MapSqlParameterSource("t", tenant), byte[].class);
        String tenthHex = java.util.HexFormat.of().formatHex(tenth);
        asOwner("delete from audit_seals where audit_event_id in ('" + String.join("','", last) + "')",
                "delete from audit_events where audit_event_id in ('" + String.join("','", last) + "')",
                "update audit_chain_heads set last_seq = 10, last_seal = '\\x" + tenthHex + "' where tenant_id = '" + tenant + "'");
        List<AuditIntegrityService.Finding> found = findings(tenant, true);
        AuditIntegrityService.Finding cut = found.stream().filter(f -> f.kind() == AuditIntegrityService.Kind.CHAIN_SHORTER_THAN_ANCHOR
                && f.where().startsWith("13@")).findFirst().orElseThrow(() -> new AssertionError(found.toString()));

        CodedRefusal.BadRequest noReason = assertThrows(CodedRefusal.BadRequest.class,
                () -> integrity.acknowledge(tenant, cut.key(), " ", "it-admin", "IT Admin", "c-ack"));
        assertEquals("SDV-AUD-020", noReason.errorCode().code());
        integrity.acknowledge(tenant, cut.key(), "Database restored from the 02:00 backup", "it-admin", "IT Admin", "c-ack");
        assertEquals(List.of(), findings(tenant, true), "after the acknowledgement the current end is the base");
        assertEquals(1, number("select count(*) from audit_events where tenant_id = '" + tenant + "' and action = 'AUDIT_INTEGRITY_ACKNOWLEDGED'"));
        assertEquals(1, number("select count(*) from audit_events where tenant_id = '" + tenant + "' and action = 'AUDIT_INTEGRITY_FAILED'"),
                "a finding is written once, however many checks find it");
    }

    @Test
    void aChangedRowFromBeforeTheChainShows() {
        UUID tenant = entityWithAChain("earlier");
        asOwner("update audit_events set actor_id = 'someone-else' where tenant_id = '" + tenant + "' and actor_id = 'old' "
                + "and occurred_at = timestamptz '2026-01-01 10:00:00+00'");
        assertTrue(kinds(tenant).contains(AuditIntegrityService.Kind.EARLIER_ROWS_CHANGED));
    }

    @Test
    void aRolledBackTransactionLeavesNoHoleAndTwoEntitiesInOneTransactionAreBothSealed() {
        UUID a = entityWithAChain("rollback-a");
        UUID b = entityWithAChain("rollback-b");
        tx.executeWithoutResult(s -> {
            foundation.append(event(a, "DOCUMENT_VIEW_OPENED", 20));
            s.setRollbackOnly();
        });
        tx.executeWithoutResult(s -> {
            foundation.append(event(b, "DOCUMENT_VIEW_OPENED", 21));
            foundation.append(event(a, "DOCUMENT_VIEW_OPENED", 22));
        });
        assertEquals(14, number("select last_seq from audit_chain_heads where tenant_id = '" + a + "'"));
        assertEquals(14, number("select last_seq from audit_chain_heads where tenant_id = '" + b + "'"));
        assertEquals(List.of(), findings(a, true));
        assertEquals(List.of(), findings(b, true));
    }

    @Test
    void thePageViewWritesAreSealedToo() {
        UUID tenant = entityWithAChain("pages");
        JdbcPageViewAuditRepository pages = new JdbcPageViewAuditRepository(jdbc, chain);
        UUID viewing = UUID.randomUUID();
        AuditEvent page = new AuditEvent(UUID.randomUUID(), tenant, "USER", "ari", "DOCUMENT_PAGE_VIEWED", "DOCUMENT",
                UUID.randomUUID().toString(), Instant.now(), "c-page", AuditOutcome.SUCCESS,
                "{\"viewingId\":\"" + viewing + "\",\"page\":\"1\"}", "Ari Lane");
        assertEquals(Boolean.TRUE, tx.execute(s -> pages.appendPageEventOnce(page, viewing, 1, Instant.now().minusSeconds(60))));
        assertEquals(14, number("select last_seq from audit_chain_heads where tenant_id = '" + tenant + "'"));
        assertEquals(List.of(), findings(tenant, true));
    }

    @Test
    void anActionWhoseAuditCantBeSealedDoesNotHappen() {
        UUID tenant = UUID.randomUUID();
        sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + tenant + "', 'down-" + tenant.toString().substring(0, 8)
                + "', 'Audit integrity key service down', 'ACTIVE')");
        keyService.down(true);
        try {
            assertThrows(RuntimeException.class, () -> foundation.append(event(tenant, "DOCUMENT_VIEW_OPENED", 1)));
            assertEquals(0, number("select count(*) from audit_events where tenant_id = '" + tenant + "'"), "rolled back with its action");
        } finally {
            keyService.down(false);
        }
    }

    /**
     * An entity whose key this key service can't unwrap (made by another one): the check doesn't stop, names the rows
     * UNKNOWN_KEY for that entity only, and the other entities are still checked. Found when the performance test's
     * entity, keyed by its own test key service, was in the same database.
     */
    @Test
    void anEntityWhoseKeyCantBeReadDoesNotStopTheCheck() {
        UUID clean = entityWithAChain("clean-beside-foreign");
        UUID foreign = UUID.randomUUID();
        sql("insert into tenants(tenant_id, tenant_key, display_name, status) values ('" + foreign + "', 'foreign-"
                + foreign.toString().substring(0, 8) + "', 'Audit integrity foreign key', 'ACTIVE')");
        ChainSealKeys otherKeys = new ChainSealKeys(new InMemoryKeyService().createKeysOnDemand(), CUSTOMER, new JdbcAuditSealKeyStore(jdbc), transactions);
        JdbcFoundationRepository other = new JdbcFoundationRepository(jdbc, new JdbcAuditChain(jdbc, transactions, otherKeys, Clock.systemUTC(), (t, v) -> { }));
        for (int i = 0; i < 3; i++) other.append(event(foreign, "DOCUMENT_VIEW_OPENED", i));

        List<AuditIntegrityService.Finding> all = integrity.check(true).findings();
        assertTrue(all.stream().anyMatch(f -> f.tenantId().equals(foreign) && f.kind() == AuditIntegrityService.Kind.UNKNOWN_KEY), all.toString());
        assertEquals(List.of(), findings(clean, true), "the other entity is still checked, and clean");
    }

    /** Q-25 (a): a new install is changeset 060 applied in the first changeset's run; set both ways, then rolled back. */
    @Test
    void aNewInstallIsTheSchemaStepsFirstRun() {
        tx.executeWithoutResult(status -> {
            sql("update databasechangelog set deployment_id = 'upgrade-run' where id = '060-audit-integrity'");
            assertEquals(false, com.sdv.platform.web.audit.AuditIntegrityConfiguration.newInstall(jdbc), "060 in a later run: an upgrade");
            sql("update databasechangelog set deployment_id = (select deployment_id from databasechangelog order by orderexecuted limit 1) "
                    + "where id = '060-audit-integrity'");
            assertEquals(true, com.sdv.platform.web.audit.AuditIntegrityConfiguration.newInstall(jdbc), "060 in the first run: a new install");
            status.setRollbackOnly();
        });
    }
}
