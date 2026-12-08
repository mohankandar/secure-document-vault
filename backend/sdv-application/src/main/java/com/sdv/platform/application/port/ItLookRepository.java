package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Task 0110b: it_look_grants (changeset 055), "Let IT look". */
public interface ItLookRepository {

    record Grant(UUID grantId, UUID tenantId, UUID documentId, String grantedBy, String grantedByName, String grantedTo,
                 String reason, int minutes, Instant grantedAt, Instant expiresAt, Instant firstOpenedAt,
                 Instant endedAt, String endedBy, String endReason) {
        public boolean openAt(Instant now) {
            return endedAt == null && expiresAt.isAfter(now);
        }
    }

    void insert(Grant grant);

    Optional<Grant> find(UUID tenantId, UUID grantId);

    /** An open grant (not ended, not past its end) for this document and IT Admin. */
    Optional<Grant> findOpen(UUID tenantId, UUID documentId, String grantedTo, Instant now);

    /** Ends the grant if not ended yet; false when it was. */
    boolean end(UUID tenantId, UUID grantId, String endedBy, String endReason, Instant at);

    /** Sets the first opening time if not set yet. */
    void markOpened(UUID tenantId, UUID grantId, Instant at);

    /** Grants given by this person since {@code since}, newest first. */
    List<Grant> grantedBy(UUID tenantId, String grantedBy, Instant since, int limit);

    /** Grants given to this IT Admin since {@code since}, newest first. */
    List<Grant> grantedTo(UUID tenantId, String grantedTo, Instant since, int limit);

    /** Grants of every entity not ended whose end time is at or before {@code now}, oldest first. */
    List<Grant> due(Instant now, int limit);
}
