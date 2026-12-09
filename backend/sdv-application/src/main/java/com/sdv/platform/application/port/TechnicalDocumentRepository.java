package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * Task 0110b: the technical facts of one document for IT (and Platform Operations in a support session). Never content:
 * no file name, title, identifiers, field values, tags, comments or pages.
 */
public interface TechnicalDocumentRepository {

    record TechnicalDocument(UUID documentId, String status, UUID sourceId, String sourceName, String mediaType,
                             Long sizeBytes, Integer pageCount, Instant receivedAt, Instant availableAt,
                             Instant keepUntil, Instant deletedAt, int processingAttempts, String processingErrorCode,
                             UUID volumeId, String volumeName, String volumeState, Long encryptedSizeBytes,
                             boolean quarantined) { }

    Optional<TechnicalDocument> find(UUID tenantId, UUID documentId);
}
