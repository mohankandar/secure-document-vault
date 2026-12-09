package com.sdv.platform.persistence.approvals;

import com.sdv.platform.application.port.RequestReadStateRepository;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Task 0125: access_request_reads and access_request_notice_marks (changeset 058). Every query names the entity and
 * the person. A decision's time is the screens' decisionTime: an expiry nobody decided counts at its expiry time.
 */
@Repository
public class JdbcRequestReadStateRepository implements RequestReadStateRepository {
    private static final String DECIDED = "r.status in ('APPROVED', 'DECLINED', 'EXPIRED')";
    private static final String DECISION_TIME =
            "case when r.status = 'EXPIRED' and r.decided_at is null then r.expires_at else coalesce(r.decided_at, r.expires_at) end";

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcRequestReadStateRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean start(UUID tenantId, String subject, Instant at) {
        // One statement: the mark row and the first reads come together or not at all; a second session's start finds
        // the row there (on conflict do nothing) and adds no reads.
        MapSqlParameterSource p = params(tenantId, subject).addValue("at", Timestamp.from(at));
        Integer made = jdbc.queryForObject("""
                with mark as (
                    insert into access_request_notice_marks(tenant_id, subject, noticed_up_to, created_at)
                    select :tenantId, :subject,
                           (select max(%s) from access_requests r
                             where r.tenant_id = :tenantId and r.requested_by = :subject and %s),
                           :at
                    on conflict (tenant_id, subject) do nothing
                    returning tenant_id),
                reads as (
                    insert into access_request_reads(tenant_id, subject, request_id, read_state, read_at)
                    select :tenantId, :subject, r.request_id, r.status, :at
                      from access_requests r
                     where exists (select 1 from mark) and r.tenant_id = :tenantId and r.requested_by = :subject and %s
                    on conflict (tenant_id, subject, request_id) do nothing
                    returning request_id)
                select count(*) from mark
                """.formatted(DECISION_TIME, DECIDED, DECIDED), p, Integer.class);
        return made != null && made > 0;
    }

    @Override
    public Optional<Mark> findMark(UUID tenantId, String subject) {
        return jdbc.query("""
                select noticed_up_to, created_at from access_request_notice_marks where tenant_id = :tenantId and subject = :subject
                """, params(tenantId, subject), (rs, row) -> {
            Timestamp noticed = rs.getTimestamp("noticed_up_to");
            return new Mark(noticed == null ? null : noticed.toInstant(), rs.getTimestamp("created_at").toInstant());
        }).stream().findFirst();
    }

    @Override
    public Map<UUID, String> findReads(UUID tenantId, String subject) {
        Map<UUID, String> out = new HashMap<>();
        jdbc.query("""
                select request_id, read_state from access_request_reads where tenant_id = :tenantId and subject = :subject
                """, params(tenantId, subject), rs -> {
            out.put(rs.getObject("request_id", UUID.class), rs.getString("read_state"));
        });
        return out;
    }

    @Override
    public Set<UUID> findOwn(UUID tenantId, String subject, Collection<UUID> requestIds) {
        if (requestIds.isEmpty()) return Set.of();
        return new HashSet<>(jdbc.queryForList("""
                select request_id from access_requests
                 where tenant_id = :tenantId and requested_by = :subject and request_id in (:ids)
                """, params(tenantId, subject).addValue("ids", List.copyOf(requestIds)), UUID.class));
    }

    @Override
    public void markRead(UUID tenantId, String subject, Map<UUID, String> states, Instant at) {
        if (states.isEmpty()) return;
        MapSqlParameterSource[] batch = states.entrySet().stream().map(e -> params(tenantId, subject)
                .addValue("requestId", e.getKey()).addValue("state", e.getValue()).addValue("at", Timestamp.from(at)))
                .toArray(MapSqlParameterSource[]::new);
        jdbc.batchUpdate("""
                insert into access_request_reads(tenant_id, subject, request_id, read_state, read_at)
                values (:tenantId, :subject, :requestId, :state, :at)
                on conflict (tenant_id, subject, request_id) do update set read_state = excluded.read_state, read_at = excluded.read_at
                """, batch);
    }

    @Override
    public void noticedUpTo(UUID tenantId, String subject, Instant upTo) {
        jdbc.update("""
                update access_request_notice_marks set noticed_up_to = greatest(noticed_up_to, :upTo)
                 where tenant_id = :tenantId and subject = :subject
                """, params(tenantId, subject).addValue("upTo", Timestamp.from(upTo)));
    }

    private static MapSqlParameterSource params(UUID tenantId, String subject) {
        return new MapSqlParameterSource().addValue("tenantId", tenantId).addValue("subject", subject);
    }
}
