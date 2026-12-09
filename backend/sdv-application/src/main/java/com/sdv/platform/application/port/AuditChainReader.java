package com.sdv.platform.application.port;

import com.sdv.platform.domain.audit.AuditSeal;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Consumer;

/** Task 0133: what the audit integrity check reads. Rows come back as the database stores them. */
public interface AuditChainReader {
    record Head(UUID tenantId, long lastSeq, byte[] lastSeal, UUID keyId) { }

    /** One chain entry: its seal row and the audit row it seals (row null: the audit row is gone). */
    record Link(long chainSeq, UUID auditEventId, UUID keyId, byte[] seal, AuditSeal.StoredRow row) { }

    List<Head> heads();

    Optional<Head> head(UUID tenantId);

    /** Chain entries with chainSeq > afterSeq, in chain order, at most limit. */
    List<Link> links(UUID tenantId, long afterSeq, int limit);

    /** Audit rows of the entity with no seal, oldest first ((occurred_at, audit_event_id)), one at a time. */
    void unsealed(UUID tenantId, Consumer<AuditSeal.StoredRow> each);

    /** Seal rows of the entity whose audit row is gone (their chain numbers). */
    List<Long> sealsWithoutRow(UUID tenantId, int limit);

    /** An acknowledged finding: the sealed AUDIT_INTEGRITY_ACKNOWLEDGED event's finding key and time. */
    record Acknowledged(UUID tenantId, String finding, java.time.Instant at) { }

    /** Uses the (tenant_id, action, occurred_at) index of changeset 009. */
    List<Acknowledged> acknowledged(UUID tenantId);

    /** Finding keys already written as AUDIT_INTEGRITY_FAILED, so a finding is written once, also across restarts. */
    java.util.Set<String> reported(UUID tenantId);
}
