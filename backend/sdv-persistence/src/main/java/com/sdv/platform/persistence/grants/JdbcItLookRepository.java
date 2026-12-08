package com.sdv.platform.persistence.grants;

import com.sdv.platform.application.port.ItLookRepository;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static com.sdv.platform.persistence.grants.JdbcSupportSessionRepository.instant;

/** Task 0110b: it_look_grants (changeset 055), "Let IT look". */
@Repository
public class JdbcItLookRepository implements ItLookRepository {
    private static final String COLUMNS = "grant_id, tenant_id, document_id, granted_by, granted_by_name, granted_to, reason,"
            + " minutes, granted_at, expires_at, first_opened_at, ended_at, ended_by, end_reason";
    private static final RowMapper<Grant> ROW = (rs, n) -> new Grant(rs.getObject("grant_id", UUID.class),
            rs.getObject("tenant_id", UUID.class), rs.getObject("document_id", UUID.class), rs.getString("granted_by"),
            rs.getString("granted_by_name"), rs.getString("granted_to"), rs.getString("reason"), rs.getInt("minutes"),
            instant(rs.getTimestamp("granted_at")), instant(rs.getTimestamp("expires_at")),
            instant(rs.getTimestamp("first_opened_at")), instant(rs.getTimestamp("ended_at")), rs.getString("ended_by"),
            rs.getString("end_reason"));

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcItLookRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void insert(Grant g) {
        jdbc.update("insert into it_look_grants (grant_id, tenant_id, document_id, granted_by, granted_by_name, granted_to, reason,"
                        + " minutes, granted_at, expires_at) values (:id, :tenant, :doc, :by, :name, :to, :reason, :minutes, :at, :end)",
                new MapSqlParameterSource("id", g.grantId()).addValue("tenant", g.tenantId()).addValue("doc", g.documentId())
                        .addValue("by", g.grantedBy()).addValue("name", g.grantedByName()).addValue("to", g.grantedTo())
                        .addValue("reason", g.reason()).addValue("minutes", g.minutes())
                        .addValue("at", Timestamp.from(g.grantedAt())).addValue("end", Timestamp.from(g.expiresAt())));
    }

    @Override
    public Optional<Grant> find(UUID tenantId, UUID grantId) {
        return jdbc.query("select " + COLUMNS + " from it_look_grants where tenant_id = :tenant and grant_id = :id",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", grantId), ROW).stream().findFirst();
    }

    @Override
    public Optional<Grant> findOpen(UUID tenantId, UUID documentId, String grantedTo, Instant now) {
        return jdbc.query("select " + COLUMNS + " from it_look_grants where tenant_id = :tenant and document_id = :doc"
                        + " and granted_to = :to and ended_at is null and expires_at > :now limit 1",
                new MapSqlParameterSource("tenant", tenantId).addValue("doc", documentId).addValue("to", grantedTo)
                        .addValue("now", Timestamp.from(now)), ROW).stream().findFirst();
    }

    @Override
    public boolean end(UUID tenantId, UUID grantId, String endedBy, String endReason, Instant at) {
        return jdbc.update("update it_look_grants set ended_at = :at, ended_by = :by, end_reason = :why"
                        + " where tenant_id = :tenant and grant_id = :id and ended_at is null",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", grantId).addValue("by", endedBy)
                        .addValue("why", endReason).addValue("at", Timestamp.from(at))) == 1;
    }

    @Override
    public void markOpened(UUID tenantId, UUID grantId, Instant at) {
        jdbc.update("update it_look_grants set first_opened_at = :at where tenant_id = :tenant and grant_id = :id and first_opened_at is null",
                new MapSqlParameterSource("tenant", tenantId).addValue("id", grantId).addValue("at", Timestamp.from(at)));
    }

    @Override
    public List<Grant> grantedBy(UUID tenantId, String grantedBy, Instant since, int limit) {
        return jdbc.query("select " + COLUMNS + " from it_look_grants where tenant_id = :tenant and granted_by = :by"
                        + " and granted_at >= :since order by granted_at desc limit :limit",
                new MapSqlParameterSource("tenant", tenantId).addValue("by", grantedBy)
                        .addValue("since", Timestamp.from(since)).addValue("limit", limit), ROW);
    }

    @Override
    public List<Grant> grantedTo(UUID tenantId, String grantedTo, Instant since, int limit) {
        return jdbc.query("select " + COLUMNS + " from it_look_grants where tenant_id = :tenant and granted_to = :to"
                        + " and granted_at >= :since order by granted_at desc limit :limit",
                new MapSqlParameterSource("tenant", tenantId).addValue("to", grantedTo)
                        .addValue("since", Timestamp.from(since)).addValue("limit", limit), ROW);
    }

    @Override
    public List<Grant> due(Instant now, int limit) {
        return jdbc.query("select " + COLUMNS + " from it_look_grants where ended_at is null and expires_at <= :now"
                        + " order by expires_at limit :limit for update skip locked",
                new MapSqlParameterSource("now", Timestamp.from(now)).addValue("limit", limit), ROW);
    }
}
