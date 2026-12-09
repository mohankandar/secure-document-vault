package com.sdv.platform.application.audit;

import com.documentplatform.crypto.CustomerId;
import com.documentplatform.crypto.testkit.InMemoryKeyService;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.persistence.audit.JdbcAuditChain;
import com.sdv.platform.persistence.audit.JdbcAuditSealKeyStore;
import com.sdv.platform.persistence.foundation.JdbcFoundationRepository;
import com.sdv.platform.web.audit.ChainSealKeys;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Task 0133: what an audit write costs, on a real PostgreSQL (runs in Test-SDV-SchemaUpgrade.ps1 step 4f and CI).
 * Prints "PERF" lines (median and p95 per transaction, and throughput) for the report: one event per transaction,
 * a batch of 100 events per transaction, and 8 threads writing for one entity. It asserts only that every event was
 * stored, so a slow computer never fails it; the report compares the numbers before and after sealing.
 * Since part 2 it measures both in the same run, on the same machine: without sealing (a tenant of its own, as before
 * changeset 060) and with sealing (another tenant, keyed by the test key service), and checks every sealed row has its seal.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class AuditWritePerfPostgresTest {
    private static final UUID TENANT = UUID.fromString("10000000-0000-0000-0000-000000013301");
    private static final UUID SEALED_TENANT = UUID.fromString("10000000-0000-0000-0000-000000013302");
    private static final int SINGLE = 2000;
    private static final int BATCHES = 100;
    private static final int BATCH = 100;
    private static final int THREADS = 8;
    private static final int PER_THREAD = 500;

    private static HikariDataSource dataSource;
    private static NamedParameterJdbcTemplate jdbc;
    private static JdbcFoundationRepository plain;
    private static JdbcFoundationRepository sealed;
    private static TransactionTemplate tx;

    @BeforeAll
    static void open() {
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(System.getenv("SDV_IT_JDBC_URL"));
        config.setUsername(System.getenv("SDV_IT_JDBC_USER"));
        config.setPassword(System.getenv("SDV_IT_JDBC_PASSWORD"));
        config.setMaximumPoolSize(THREADS + 1);
        dataSource = new HikariDataSource(config);
        jdbc = new NamedParameterJdbcTemplate(dataSource);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(dataSource);
        tx = new TransactionTemplate(transactions);
        plain = new JdbcFoundationRepository(jdbc);
        ChainSealKeys keys = new ChainSealKeys(new InMemoryKeyService().createKeysOnDemand(),
                CustomerId.of(UUID.fromString("10000000-0000-0000-0000-00000013300d")), new JdbcAuditSealKeyStore(jdbc), transactions);
        sealed = new JdbcFoundationRepository(jdbc, new JdbcAuditChain(jdbc, transactions, keys, Clock.systemUTC(), (t, v) -> { }));
        jdbc.getJdbcTemplate().execute("insert into tenants(tenant_id, tenant_key, display_name, status) values ('"
                + TENANT + "', 'audit-write-perf', 'Audit write performance', 'ACTIVE') on conflict do nothing");
        jdbc.getJdbcTemplate().execute("insert into tenants(tenant_id, tenant_key, display_name, status) values ('"
                + SEALED_TENANT + "', 'audit-write-perf-sealed', 'Audit write performance, sealed', 'ACTIVE') on conflict do nothing");
    }

    @AfterAll
    static void close() {
        dataSource.close();
    }

    private static AuditEvent event(UUID tenant, int n) {
        return new AuditEvent(UUID.randomUUID(), tenant, "USER", "perf-user", "DOCUMENT_VIEW_OPENED", "DOCUMENT",
                UUID.randomUUID().toString(), Instant.now(), "perf-" + n, AuditOutcome.SUCCESS,
                "{\"pageCount\":3,\"viewingId\":\"" + UUID.randomUUID() + "\"}", "Perf User");
    }

    private static String timings(long[] nanos) {
        long[] sorted = nanos.clone();
        Arrays.sort(sorted);
        double median = sorted[sorted.length / 2] / 1e6;
        double p95 = sorted[(int) Math.min(sorted.length - 1, Math.round(sorted.length * 0.95))] / 1e6;
        return String.format(Locale.ROOT, "median %.3f ms, p95 %.3f ms", median, p95);
    }

    @Test
    void anAuditWriteCostsThisMuch() throws Exception {
        measure("", plain, TENANT);
        long sealedBefore = seals();
        long written = measure(", sealed", sealed, SEALED_TENANT);
        assertEquals(written, seals() - sealedBefore, "every sealed write has its seal");
    }

    /** Writes the same load for one tenant; returns how many rows it wrote. */
    private static long measure(String label, JdbcFoundationRepository foundation, UUID tenant) throws Exception {
        long before = count(tenant);
        for (int i = 0; i < 200; i++) { int n = i; tx.executeWithoutResult(s -> foundation.append(event(tenant, n))); } // warm-up

        long[] single = new long[SINGLE];
        for (int i = 0; i < SINGLE; i++) {
            int n = i;
            long t = System.nanoTime();
            tx.executeWithoutResult(s -> foundation.append(event(tenant, n)));
            single[i] = System.nanoTime() - t;
        }
        System.out.println("PERF audit write" + label + ", 1 event a transaction: " + timings(single));

        long[] batch = new long[BATCHES];
        for (int i = 0; i < BATCHES; i++) {
            List<AuditEvent> events = new ArrayList<>(BATCH);
            for (int j = 0; j < BATCH; j++) events.add(event(tenant, j));
            long t = System.nanoTime();
            tx.executeWithoutResult(s -> foundation.appendAll(events));
            batch[i] = System.nanoTime() - t;
        }
        System.out.println("PERF audit write" + label + ", 100 events a transaction: " + timings(batch));

        ExecutorService pool = Executors.newFixedThreadPool(THREADS);
        try {
            List<Future<?>> work = new ArrayList<>();
            long t = System.nanoTime();
            for (int w = 0; w < THREADS; w++) {
                work.add(pool.submit(() -> {
                    for (int i = 0; i < PER_THREAD; i++) { int n = i; tx.executeWithoutResult(s -> foundation.append(event(tenant, n))); }
                }));
            }
            for (Future<?> f : work) f.get();
            double seconds = (System.nanoTime() - t) / 1e9;
            System.out.println(String.format(Locale.ROOT, "PERF audit write%s, %d threads, one entity: %.0f transactions a second",
                    label, THREADS, THREADS * PER_THREAD / seconds));
        } finally {
            pool.shutdownNow();
        }
        long written = 200 + SINGLE + BATCHES * BATCH + THREADS * PER_THREAD;
        assertEquals(written, count(tenant) - before);
        return written;
    }

    private static long count(UUID tenant) {
        // The test's own rows: the sealed tenant's chain also gets its start marker (AUDIT_CHAIN_STARTED) at the first write.
        Long n = jdbc.getJdbcTemplate().queryForObject("select count(*) from audit_events where tenant_id = '" + tenant
                + "' and action = 'DOCUMENT_VIEW_OPENED'", Long.class);
        return n == null ? 0 : n;
    }

    /** Seals of the sealed tenant's rows (its chain-start marker has one too, but it was written before the first count). */
    private static long seals() {
        Long n = jdbc.getJdbcTemplate().queryForObject("select count(*) from audit_seals where tenant_id = '" + SEALED_TENANT
                + "' and audit_event_id in (select audit_event_id from audit_events where action = 'DOCUMENT_VIEW_OPENED')", Long.class);
        return n == null ? 0 : n;
    }
}
