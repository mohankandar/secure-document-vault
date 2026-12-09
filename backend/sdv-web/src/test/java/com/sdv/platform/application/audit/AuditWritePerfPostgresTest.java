package com.sdv.platform.application.audit;

import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.persistence.foundation.JdbcFoundationRepository;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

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
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class AuditWritePerfPostgresTest {
    private static final UUID TENANT = UUID.fromString("10000000-0000-0000-0000-000000013301");
    private static final int SINGLE = 2000;
    private static final int BATCHES = 100;
    private static final int BATCH = 100;
    private static final int THREADS = 8;
    private static final int PER_THREAD = 500;

    private static HikariDataSource dataSource;
    private static NamedParameterJdbcTemplate jdbc;
    private static JdbcFoundationRepository foundation;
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
        foundation = new JdbcFoundationRepository(jdbc);
        tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        jdbc.getJdbcTemplate().execute("insert into tenants(tenant_id, tenant_key, display_name, status) values ('"
                + TENANT + "', 'audit-write-perf', 'Audit write performance', 'ACTIVE') on conflict do nothing");
    }

    @AfterAll
    static void close() {
        dataSource.close();
    }

    private static AuditEvent event(int n) {
        return new AuditEvent(UUID.randomUUID(), TENANT, "USER", "perf-user", "DOCUMENT_VIEW_OPENED", "DOCUMENT",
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
        long before = count();
        for (int i = 0; i < 200; i++) { int n = i; tx.executeWithoutResult(s -> foundation.append(event(n))); } // warm-up

        long[] single = new long[SINGLE];
        for (int i = 0; i < SINGLE; i++) {
            int n = i;
            long t = System.nanoTime();
            tx.executeWithoutResult(s -> foundation.append(event(n)));
            single[i] = System.nanoTime() - t;
        }
        System.out.println("PERF audit write, 1 event a transaction: " + timings(single));

        long[] batch = new long[BATCHES];
        for (int i = 0; i < BATCHES; i++) {
            List<AuditEvent> events = new ArrayList<>(BATCH);
            for (int j = 0; j < BATCH; j++) events.add(event(j));
            long t = System.nanoTime();
            tx.executeWithoutResult(s -> foundation.appendAll(events));
            batch[i] = System.nanoTime() - t;
        }
        System.out.println("PERF audit write, 100 events a transaction: " + timings(batch));

        ExecutorService pool = Executors.newFixedThreadPool(THREADS);
        try {
            List<Future<?>> work = new ArrayList<>();
            long t = System.nanoTime();
            for (int w = 0; w < THREADS; w++) {
                work.add(pool.submit(() -> {
                    for (int i = 0; i < PER_THREAD; i++) { int n = i; tx.executeWithoutResult(s -> foundation.append(event(n))); }
                }));
            }
            for (Future<?> f : work) f.get();
            double seconds = (System.nanoTime() - t) / 1e9;
            System.out.println(String.format(Locale.ROOT, "PERF audit write, %d threads, one entity: %.0f transactions a second",
                    THREADS, THREADS * PER_THREAD / seconds));
        } finally {
            pool.shutdownNow();
        }
        assertEquals(200 + SINGLE + BATCHES * BATCH + THREADS * PER_THREAD, count() - before);
    }

    private static long count() {
        Long n = jdbc.getJdbcTemplate().queryForObject("select count(*) from audit_events where tenant_id = '" + TENANT + "'", Long.class);
        return n == null ? 0 : n;
    }
}
