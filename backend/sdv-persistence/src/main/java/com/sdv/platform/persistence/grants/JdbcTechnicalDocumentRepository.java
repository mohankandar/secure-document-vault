package com.sdv.platform.persistence.grants;

import com.sdv.platform.application.port.TechnicalDocumentRepository;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

import static com.sdv.platform.persistence.grants.JdbcSupportSessionRepository.instant;

/** Task 0110b: the technical facts of one document (documents, ingestion_sources, document_storage_refs, storage_volumes, quarantined_documents). */
@Repository
public class JdbcTechnicalDocumentRepository implements TechnicalDocumentRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public JdbcTechnicalDocumentRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<TechnicalDocument> find(UUID tenantId, UUID documentId) {
        return jdbc.query("""
                select d.document_id, d.status, d.source_id, s.display_name as source_name, d.media_type,
                       d.content_size_bytes, d.page_count, d.ingested_at, d.available_at, d.expires_at, d.deleted_at,
                       d.processing_attempt_count, d.processing_error_code,
                       r.storage_volume_id, v.display_name as volume_name, v.state as volume_state, r.encrypted_size_bytes,
                       exists (select 1 from quarantined_documents q where q.tenant_id = d.tenant_id
                               and q.document_id = d.document_id and q.released_at is null) as quarantined
                  from documents d
                  left join ingestion_sources s on s.tenant_id = d.tenant_id and s.source_id = d.source_id
                  left join document_storage_refs r on r.tenant_id = d.tenant_id and r.document_id = d.document_id
                  left join storage_volumes v on v.tenant_id = r.tenant_id and v.volume_id = r.storage_volume_id
                 where d.tenant_id = :tenant and d.document_id = :doc
                """, new MapSqlParameterSource("tenant", tenantId).addValue("doc", documentId), (rs, n) -> new TechnicalDocument(
                rs.getObject("document_id", UUID.class), rs.getString("status"), rs.getObject("source_id", UUID.class),
                rs.getString("source_name"), rs.getString("media_type"), (Long) rs.getObject("content_size_bytes"),
                (Integer) rs.getObject("page_count"), instant(rs.getTimestamp("ingested_at")),
                instant(rs.getTimestamp("available_at")), instant(rs.getTimestamp("expires_at")),
                instant(rs.getTimestamp("deleted_at")), rs.getInt("processing_attempt_count"),
                rs.getString("processing_error_code"), rs.getObject("storage_volume_id", UUID.class),
                rs.getString("volume_name"), rs.getString("volume_state"), (Long) rs.getObject("encrypted_size_bytes"),
                rs.getBoolean("quarantined"))).stream().findFirst();
    }
}
