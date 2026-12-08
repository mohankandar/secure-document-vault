package com.sdv.platform.application.operations;

import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.TechnicalDocumentRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.NoSuchElementException;
import java.util.UUID;

/**
 * Task 0110b (docs/product/ROLES-AND-ACCESS.md section 4, "Technical view of a document"): status, sending system,
 * size, pages, storage volume and where it failed, for any document of the entity whatever its level; never content.
 * The caller checks VIEW_TECHNICAL_FAILURES. Each look is audited ({@value #VIEWED_ACTION}).
 */
@Service
public class TechnicalDocumentService {
    public static final String VIEWED_ACTION = "DOCUMENT_TECHNICAL_VIEWED";

    private final TechnicalDocumentRepository documents;
    private final AuditEventPort audit;

    public TechnicalDocumentService(TechnicalDocumentRepository documents, AuditEventPort audit) {
        this.documents = documents;
        this.audit = audit;
    }

    public TechnicalDocumentRepository.TechnicalDocument view(UUID tenantId, String documentId, String actorId,
                                                              String correlationId) {
        UUID id;
        try {
            id = UUID.fromString(documentId);
        } catch (RuntimeException ex) {
            throw new NoSuchElementException("Document not found.");
        }
        TechnicalDocumentRepository.TechnicalDocument found = documents.find(tenantId, id)
                .orElseThrow(() -> new NoSuchElementException("Document not found."));
        var details = VeroJson.mapper().createObjectNode().put("status", found.status());
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, "USER", actorId, VIEWED_ACTION, "DOCUMENT", id.toString(),
                Instant.now(), correlationId, AuditOutcome.SUCCESS, details.toString()));
        return found;
    }
}
