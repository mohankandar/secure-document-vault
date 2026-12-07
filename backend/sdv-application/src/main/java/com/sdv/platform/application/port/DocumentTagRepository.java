package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface DocumentTagRepository {
    List<DocumentTag> findByDocument(UUID tenantId, UUID documentId);
    /** Task 0107 (#11): the tag, and whether this call added it ({@code added} false: the document already had it). */
    Added add(UUID tenantId, UUID documentId, String tagValue, String createdBy, Instant createdAt);

    record DocumentTag(UUID tagId, UUID documentId, String tagValue, String createdBy, Instant createdAt) { }

    record Added(DocumentTag tag, boolean added) { }
}
