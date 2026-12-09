package com.sdv.platform.persistence.audit;

import com.sdv.platform.application.port.AuditSealKeys;
import com.sdv.platform.application.port.AuditSealer;
import com.sdv.platform.domain.audit.AuditSeal;
import com.sdv.platform.domain.error.InternalCheckFailed;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiConsumer;

/**
 * Task 0133 (docs/design/AUDIT-INTEGRITY.md, sections 2 to 4): seals every audit row in the transaction that wrote it.
 *
 * <p>The writers insert as before and name each inserted row ({@link #written}). Just before the commit
 * ({@code beforeCommit}) this takes the entity's chain lock (a transaction advisory lock, so the lock is held only from
 * here to the commit), reads the rows back as stored, numbers them after the chain's head, stores their seals in
 * {@code audit_seals} and moves the head. Entities are locked in ID order, so two transactions never wait on each other.
 * Anything that fails here rolls the transaction back: an action whose audit can't be sealed doesn't happen.
 *
 * <p>An entity's first sealed transaction starts its chain: a sealed {@code AUDIT_CHAIN_STARTED} row (number 1) with the
 * count and SHA-256 digest of the rows written before ({@link AuditSeal.Digest}). Old rows are never changed.
 *
 * <p>Each Vero remembers the last chain number it saw per entity; a head that went back while it runs is reported to
 * {@code headWentBack} at once (a restore, or rows cut off).
 */
public class JdbcAuditChain implements AuditSealer {
    public static final String CHAIN_STARTED = "AUDIT_CHAIN_STARTED";
    private static final int CHUNK = 1000;

    private final NamedParameterJdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final AuditSealKeys keys;
    private final Clock clock;
    private final BiConsumer<UUID, long[]> headWentBack;
    private final Map<UUID, Long> lastSeen = new ConcurrentHashMap<>();

    private final ChainLockWaits waits;

    public JdbcAuditChain(NamedParameterJdbcTemplate jdbc, PlatformTransactionManager transactions, AuditSealKeys keys,
                          Clock clock, BiConsumer<UUID, long[]> headWentBack) {
        this(jdbc, transactions, keys, clock, headWentBack, new ChainLockWaits(clock));
    }

    /** waits: where the time to get each entity's chain lock is kept (Operations › Health, Q-26 (a)). */
    public JdbcAuditChain(NamedParameterJdbcTemplate jdbc, PlatformTransactionManager transactions, AuditSealKeys keys,
                          Clock clock, BiConsumer<UUID, long[]> headWentBack, ChainLockWaits waits) {
        this.waits = waits;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(transactions);
        this.keys = keys;
        this.clock = clock;
        this.headWentBack = headWentBack;
    }

    @Override
    public void inTransaction(Runnable write) {
        if (TransactionSynchronizationManager.isSynchronizationActive() && TransactionSynchronizationManager.isActualTransactionActive()) {
            write.run();
        } else {
            tx.executeWithoutResult(status -> write.run());
        }
    }

    @Override
    public void written(UUID tenantId, UUID auditEventId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive() || !TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new InternalCheckFailed("An audit row was written outside a transaction, so it can't be sealed.");
        }
        // The list lives in this transaction's own synchronization: an inner REQUIRES_NEW transaction suspends it and
        // gets its own, so each transaction seals exactly the rows it wrote.
        Pending pending = null;
        for (TransactionSynchronization s : TransactionSynchronizationManager.getSynchronizations()) {
            if (s instanceof Pending p && p.owner == this) pending = p;
        }
        if (pending == null) {
            pending = new Pending(this);
            TransactionSynchronizationManager.registerSynchronization(pending);
        }
        pending.rows.computeIfAbsent(tenantId, t -> new ArrayList<>()).add(auditEventId);
    }

    private static final class Pending implements TransactionSynchronization {
        private final JdbcAuditChain owner;
        private final Map<UUID, List<UUID>> rows = new LinkedHashMap<>();

        private Pending(JdbcAuditChain owner) {
            this.owner = owner;
        }

        @Override
        public void beforeCommit(boolean readOnly) {
            owner.seal(rows);
        }
    }

    public ChainLockWaits waits() {
        return waits;
    }

    /** Starts the entity's chain now if it has none (at start-up, so a user's first action doesn't wait for it). */
    public void start(UUID tenantId) {
        tx.executeWithoutResult(status -> {
            lock(tenantId);
            if (head(tenantId) == null) startChain(tenantId, List.of());
        });
    }

    /**
     * Seals what the transaction wrote. The chain's lock is held from here to the commit, so only what needs it runs
     * under it: the rows are read back first; then per entity one SELECT ... FOR UPDATE of the head (the lock and the
     * read) and one statement that inserts the seals and moves the head. The advisory lock is only for an entity
     * without a chain yet (two first writers must not both start one).
     */
    private void seal(Map<UUID, List<UUID>> pending) {
        List<UUID> all = new ArrayList<>();
        for (List<UUID> ids : pending.values()) all.addAll(ids);
        Map<UUID, AuditSeal.StoredRow> stored = rows(all);
        List<UUID> tenants = new ArrayList<>(pending.keySet());
        tenants.sort(Comparator.comparing(UUID::toString));
        for (UUID tenant : tenants) {
            List<UUID> ids = pending.get(tenant);
            if (ids.isEmpty()) continue;
            long asked = System.nanoTime();
            Head head = lockedHead(tenant);
            if (head == null) {
                lock(tenant);
                head = lockedHead(tenant);
                if (head == null) head = startChain(tenant, ids);
            }
            waits.record(tenant, System.nanoTime() - asked);
            Long seen = lastSeen.get(tenant);
            if (seen != null && head.lastSeq < seen) {
                headWentBack.accept(tenant, new long[]{head.lastSeq, seen});
                lastSeen.put(tenant, head.lastSeq);   // told once; the finding stays open until IT acknowledges it
            }
            Head end = sealRows(tenant, head, ids, stored);
            lastSeen.merge(tenant, end.lastSeq, Math::max);
        }
        pending.clear();
    }

    private Head lockedHead(UUID tenant) {
        List<Head> rows = jdbc.query("select last_seq, last_seal, key_id from audit_chain_heads where tenant_id = :tenant for update",
                new MapSqlParameterSource("tenant", tenant),
                (rs, n) -> new Head(rs.getLong(1), rs.getBytes(2), rs.getObject(3, UUID.class)));
        return rows.isEmpty() ? null : rows.get(0);
    }

    private void lock(UUID tenant) {
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(:k, 0))",
                new MapSqlParameterSource("k", "sdv-audit-chain:" + tenant), rs -> { });
    }

    private record Head(long lastSeq, byte[] lastSeal, UUID keyId) { }

    private Head head(UUID tenant) {
        List<Head> rows = jdbc.query("select last_seq, last_seal, key_id from audit_chain_heads where tenant_id = :tenant",
                new MapSqlParameterSource("tenant", tenant),
                (rs, n) -> new Head(rs.getLong(1), rs.getBytes(2), rs.getObject(3, UUID.class)));
        return rows.isEmpty() ? null : rows.get(0);
    }

    /** Chain number 1: the marker with the count and digest of the rows before (not those this transaction wrote). */
    private Head startChain(UUID tenant, List<UUID> excluded) {
        AuditSealKeys.SealKey key = keys.current(tenant);
        AuditSeal.Digest digest = new AuditSeal.Digest();
        long[] newest = {Long.MIN_VALUE};
        MapSqlParameterSource p = new MapSqlParameterSource("tenant", tenant)
                .addValue("excluded", excluded.isEmpty() ? List.of(new UUID(0, 0)) : excluded);
        jdbc.query(StoredRows.SELECT + """
                 where e.tenant_id = :tenant and e.audit_event_id not in (:excluded)
                   and not exists (select 1 from audit_seals s where s.audit_event_id = e.audit_event_id)
                 order by e.occurred_at, e.audit_event_id
                """, p, rs -> {
            AuditSeal.StoredRow row = StoredRows.map(rs);
            digest.add(row);
            newest[0] = Math.max(newest[0], row.occurredAtMicros());
        });
        UUID marker = UUID.randomUUID();
        String until = newest[0] == Long.MIN_VALUE ? null
                : Instant.EPOCH.plusNanos(newest[0] * 1000L).toString();
        String details = "{\"earlierRows\":" + digest.rows() + ",\"earlierDigest\":\"" + digest.hex() + "\""
                + (until == null ? "" : ",\"earlierUntil\":\"" + until + "\"") + "}";
        jdbc.update("""
                insert into audit_events(audit_event_id, tenant_id, actor_type, actor_id, action, target_type, target_id,
                                         occurred_at, correlation_id, outcome, safe_details)
                values (:id, :tenant, 'SYSTEM', 'vero', :action, 'TENANT', :target, :at, null, 'SUCCESS', cast(:details as jsonb))
                """, new MapSqlParameterSource("id", marker).addValue("tenant", tenant).addValue("action", CHAIN_STARTED)
                .addValue("target", tenant.toString()).addValue("at", Timestamp.from(clock.instant())).addValue("details", details));
        AuditSeal.StoredRow row = rows(List.of(marker)).get(marker);
        byte[] seal = AuditSeal.seal(key.secret(), tenant, 1, AuditSeal.NONE, row);
        insertSeals(tenant, key.keyId(), List.of(new Sealed(marker, 1, seal)));
        jdbc.update("""
                insert into audit_chain_heads(tenant_id, last_seq, last_seal, key_id) values (:tenant, 1, :seal, :key)
                """, new MapSqlParameterSource("tenant", tenant).addValue("seal", seal).addValue("key", key.keyId()));
        lastSeen.merge(tenant, 1L, Math::max);
        return new Head(1, seal, key.keyId());
    }

    private record Sealed(UUID auditEventId, long seq, byte[] seal) { }

    private Head sealRows(UUID tenant, Head head, List<UUID> ids, Map<UUID, AuditSeal.StoredRow> stored) {
        AuditSealKeys.SealKey key = keys.byId(tenant, head.keyId);
        List<Sealed> sealed = new ArrayList<>(ids.size());
        long seq = head.lastSeq;
        byte[] previous = head.lastSeal;
        for (UUID id : ids) {
            AuditSeal.StoredRow row = stored.get(id);
            if (row == null || !tenant.equals(row.tenantId())) {
                throw new InternalCheckFailed("An audit row named for sealing is not in the database for its entity.");
            }
            seq++;
            previous = AuditSeal.seal(key.secret(), tenant, seq, previous, row);
            sealed.add(new Sealed(id, seq, previous));
        }
        // All but the last part on their own, the last part with the head's move: one statement for a usual write.
        int last = Math.max(0, sealed.size() - CHUNK);
        if (last > 0) insertSeals(tenant, key.keyId(), sealed.subList(0, last));
        List<Sealed> rest = sealed.subList(last, sealed.size());
        StringBuilder values = new StringBuilder();
        MapSqlParameterSource p = new MapSqlParameterSource("tenant", tenant).addValue("key", key.keyId())
                .addValue("seq", seq).addValue("seal", previous);
        for (int i = 0; i < rest.size(); i++) {
            if (i > 0) values.append(", ");
            values.append("(:id").append(i).append(", :tenant, :seq").append(i).append(", :key, :seal").append(i).append(')');
            p.addValue("id" + i, rest.get(i).auditEventId()).addValue("seq" + i, rest.get(i).seq()).addValue("seal" + i, rest.get(i).seal());
        }
        int moved = jdbc.update("with sealed as (insert into audit_seals(audit_event_id, tenant_id, chain_seq, key_id, seal) values "
                + values + ") update audit_chain_heads set last_seq = :seq, last_seal = :seal, updated_at = now() where tenant_id = :tenant", p);
        if (moved != 1) throw new InternalCheckFailed("The entity's audit chain head could not be moved.");
        return new Head(seq, previous, head.keyId);
    }

    private void insertSeals(UUID tenant, UUID keyId, List<Sealed> sealed) {
        jdbc.batchUpdate("""
                insert into audit_seals(audit_event_id, tenant_id, chain_seq, key_id, seal) values (:id, :tenant, :seq, :key, :seal)
                """, sealed.stream().map(s -> new MapSqlParameterSource("id", s.auditEventId()).addValue("tenant", tenant)
                .addValue("seq", s.seq()).addValue("key", keyId).addValue("seal", s.seal())).toArray(MapSqlParameterSource[]::new));
    }

    private Map<UUID, AuditSeal.StoredRow> rows(List<UUID> ids) {
        Map<UUID, AuditSeal.StoredRow> out = new HashMap<>(ids.size() * 2);
        for (int from = 0; from < ids.size(); from += CHUNK) {
            List<UUID> part = ids.subList(from, Math.min(ids.size(), from + CHUNK));
            jdbc.query(StoredRows.SELECT + " where e.audit_event_id in (:ids)", new MapSqlParameterSource("ids", part),
                    rs -> {
                        AuditSeal.StoredRow row = StoredRows.map(rs);
                        out.put(row.auditEventId(), row);
                    });
        }
        return out;
    }

    /** The one way rows are read for sealing and checking, so the writer and the check see the same bytes. */
    static final class StoredRows {
        static final String SELECT = """
                select e.audit_event_id, e.tenant_id, e.actor_type, e.actor_id, e.action, e.target_type, e.target_id,
                       (extract(epoch from e.occurred_at) * 1000000)::bigint as occurred_micros, e.correlation_id,
                       e.outcome, e.safe_details::text as safe_details, e.actor_display_name
                  from audit_events e
                """;

        private StoredRows() { }

        static AuditSeal.StoredRow map(ResultSet rs) throws SQLException {
            return new AuditSeal.StoredRow(rs.getObject("audit_event_id", UUID.class), rs.getObject("tenant_id", UUID.class),
                    rs.getString("actor_type"), rs.getString("actor_id"), rs.getString("action"), rs.getString("target_type"),
                    rs.getString("target_id"), rs.getLong("occurred_micros"), rs.getString("correlation_id"),
                    rs.getString("outcome"), rs.getString("safe_details"), rs.getString("actor_display_name"));
        }
    }
}
