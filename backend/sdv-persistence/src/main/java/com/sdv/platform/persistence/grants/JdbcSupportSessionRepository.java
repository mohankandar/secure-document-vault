package com.sdv.platform.persistence.grants;

import com.sdv.platform.application.port.SupportSessionRepository;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Task 0110b: support_sessions (changeset 055). */
@Repository
public class JdbcSupportSessionRepository implements SupportSessionRepository {
    private static final String COLUMNS = "session_id, tenant_id, granted_by, granted_by_name, reason, started_at, expires_at,"
            + " ended_at, ended_by, ended_by_name, end_reason";
    private static final RowMapper<Session> ROW = (rs, n) -> new Session(rs.getObject("session_id", UUID.class),
            rs.getObject("tenant_id", UUID.class), rs.getString("granted_by"), rs.getString("granted_by_name"),
            rs.getString("reason"), instant(rs.getTimestamp("started_at")), instant(rs.getTimestamp("expires_at")),
            instant(rs.getTimestamp("ended_at")), rs.getString("ended_by"), rs.getString("ended_by_name"),
            rs.getString("end_reason"));

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcSupportSessionRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<Session> lockUnended(UUID tenantId) {
        return jdbc.query("select " + COLUMNS + " from support_sessions where tenant_id = :tenant and ended_at is null for update",
                new MapSqlParameterSource("tenant", tenantId), ROW).stream().findFirst();
    }

    @Override
    public Optional<Session> findOpen(UUID tenantId, Instant now) {
        return jdbc.query("select " + COLUMNS + " from support_sessions where tenant_id = :tenant and ended_at is null and expires_at > :now",
                new MapSqlParameterSource("tenant", tenantId).addValue("now", Timestamp.from(now)), ROW).stream().findFirst();
    }

    @Override
    public void insert(Session s) {
        jdbc.update("insert into support_sessions (session_id, tenant_id, granted_by, granted_by_name, reason, started_at, expires_at)"
                        + " values (:id, :tenant, :by, :name, :reason, :start, :end)",
                new MapSqlParameterSource("id", s.sessionId()).addValue("tenant", s.tenantId()).addValue("by", s.grantedBy())
                        .addValue("name", s.grantedByName()).addValue("reason", s.reason())
                        .addValue("start", Timestamp.from(s.startedAt())).addValue("end", Timestamp.from(s.expiresAt())));
    }

    @Override
    public boolean end(UUID tenantId, UUID sessionId, String endedBy, String endedByName, String endReason, Instant at) {
        return jdbc.update("update support_sessions set ended_at = :at, ended_by = :by, ended_by_name = :name, end_reason = :why"
                        + " where tenant_id = :tenant and session_id = :id and ended_at is null",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", sessionId).addValue("by", endedBy)
                        .addValue("name", endedByName).addValue("why", endReason).addValue("at", Timestamp.from(at))) == 1;
    }

    @Override
    public List<Session> recent(UUID tenantId, int limit) {
        return jdbc.query("select " + COLUMNS + " from support_sessions where tenant_id = :tenant order by started_at desc limit :limit",
                new MapSqlParameterSource("tenant", tenantId).addValue("limit", limit), ROW);
    }

    @Override
    public List<Session> due(Instant now, int limit) {
        return jdbc.query("select " + COLUMNS + " from support_sessions where ended_at is null and expires_at <= :now"
                        + " order by expires_at limit :limit for update skip locked",
                new MapSqlParameterSource("now", Timestamp.from(now)).addValue("limit", limit), ROW);
    }

    static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}
