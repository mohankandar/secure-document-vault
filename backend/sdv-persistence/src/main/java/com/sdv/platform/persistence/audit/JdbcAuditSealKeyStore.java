package com.sdv.platform.persistence.audit;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

/** Task 0133: the entities' audit keys as stored, wrapped by the key service (null: no key service). One per entity. */
@Repository
public class JdbcAuditSealKeyStore {
    public record Stored(UUID keyId, UUID tenantId, String wrapped) { }

    private final NamedParameterJdbcTemplate jdbc;

    public JdbcAuditSealKeyStore(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<Stored> forTenant(UUID tenantId) {
        return jdbc.query("select key_id, tenant_id, wrapped_key from audit_seal_keys where tenant_id = :t",
                new MapSqlParameterSource("t", tenantId), (rs, n) -> new Stored(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)))
                .stream().findFirst();
    }

    public Optional<Stored> byId(UUID keyId) {
        return jdbc.query("select key_id, tenant_id, wrapped_key from audit_seal_keys where key_id = :k",
                new MapSqlParameterSource("k", keyId), (rs, n) -> new Stored(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)))
                .stream().findFirst();
    }

    /** Stores the key unless the entity has one already (another Vero was first); the caller reads back which one won. */
    public void insertIfNone(Stored key) {
        jdbc.update("""
                insert into audit_seal_keys(key_id, tenant_id, wrapped_key) values (:k, :t, :w)
                on conflict (tenant_id) do nothing
                """, new MapSqlParameterSource("k", key.keyId()).addValue("t", key.tenantId()).addValue("w", key.wrapped()));
    }
}
