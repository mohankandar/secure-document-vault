package com.sdv.platform.persistence.audit;

import com.sdv.platform.application.port.AuditChainReader;
import com.sdv.platform.domain.audit.AuditSeal;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

/** Task 0133: what the audit integrity check reads, through the same row reader as the sealer ({@link JdbcAuditChain.StoredRows}). */
@Repository
public class JdbcAuditChainReader implements AuditChainReader {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcAuditChainReader(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Head> heads() {
        return jdbc.query("select tenant_id, last_seq, last_seal, key_id from audit_chain_heads order by tenant_id",
                (rs, n) -> new Head(rs.getObject(1, UUID.class), rs.getLong(2), rs.getBytes(3), rs.getObject(4, UUID.class)));
    }

    @Override
    public Optional<Head> head(UUID tenantId) {
        return jdbc.query("select tenant_id, last_seq, last_seal, key_id from audit_chain_heads where tenant_id = :t",
                new MapSqlParameterSource("t", tenantId),
                (rs, n) -> new Head(rs.getObject(1, UUID.class), rs.getLong(2), rs.getBytes(3), rs.getObject(4, UUID.class))).stream().findFirst();
    }

    @Override
    public List<Link> links(UUID tenantId, long afterSeq, int limit) {
        // The audit row is joined by the seal's own ID and entity: a row moved to another entity counts as gone.
        String sql = """
                select s.chain_seq, s.audit_event_id as sealed_id, s.key_id, s.seal, x.*
                  from audit_seals s
                  left join (""" + JdbcAuditChain.StoredRows.SELECT + """
                  ) x on x.audit_event_id = s.audit_event_id and x.tenant_id = s.tenant_id
                 where s.tenant_id = :t and s.chain_seq > :after
                 order by s.chain_seq
                 limit :limit
                """;
        return jdbc.query(sql, new MapSqlParameterSource("t", tenantId).addValue("after", afterSeq).addValue("limit", limit),
                (rs, n) -> new Link(rs.getLong("chain_seq"), rs.getObject("sealed_id", UUID.class), rs.getObject("key_id", UUID.class),
                        rs.getBytes("seal"), rs.getObject("audit_event_id") == null ? null : JdbcAuditChain.StoredRows.map(rs)));
    }

    @Override
    public void unsealed(UUID tenantId, Consumer<AuditSeal.StoredRow> each) {
        jdbc.query(JdbcAuditChain.StoredRows.SELECT + """
                 where e.tenant_id = :t
                   and not exists (select 1 from audit_seals s where s.audit_event_id = e.audit_event_id)
                 order by e.occurred_at, e.audit_event_id
                """, new MapSqlParameterSource("t", tenantId), rs -> { each.accept(JdbcAuditChain.StoredRows.map(rs)); });
    }

    @Override
    public List<Long> sealsWithoutRow(UUID tenantId, int limit) {
        return jdbc.queryForList("""
                select s.chain_seq from audit_seals s
                 where s.tenant_id = :t
                   and not exists (select 1 from audit_events e where e.audit_event_id = s.audit_event_id and e.tenant_id = s.tenant_id)
                 order by s.chain_seq limit :limit
                """, new MapSqlParameterSource("t", tenantId).addValue("limit", limit), Long.class);
    }

    @Override
    public List<Acknowledged> acknowledged(UUID tenantId) {
        return jdbc.query("""
                select tenant_id, safe_details->>'finding', occurred_at from audit_events
                 where tenant_id = :t and action = 'AUDIT_INTEGRITY_ACKNOWLEDGED' and safe_details->>'finding' is not null
                 order by occurred_at
                """, new MapSqlParameterSource("t", tenantId), (rs, n) -> new Acknowledged(rs.getObject(1, UUID.class), rs.getString(2), rs.getTimestamp(3).toInstant()));
    }

    @Override
    public java.util.Set<String> reported(UUID tenantId) {
        return new java.util.HashSet<>(jdbc.queryForList("""
                select distinct safe_details->>'finding' from audit_events
                 where tenant_id = :t and action = 'AUDIT_INTEGRITY_FAILED' and safe_details->>'finding' is not null
                """, new MapSqlParameterSource("t", tenantId), String.class));
    }
}
