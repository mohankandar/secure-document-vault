package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Task 0110b: support_sessions (changeset 055). */
public interface SupportSessionRepository {

    record Session(UUID sessionId, UUID tenantId, String grantedBy, String grantedByName, String reason,
                   Instant startedAt, Instant expiresAt, Instant endedAt, String endedBy, String endedByName,
                   String endReason) {
        public boolean openAt(Instant now) {
            return endedAt == null && expiresAt.isAfter(now);
        }
    }

    /** The entity's session that is not ended, locked for this transaction (expired or not). */
    Optional<Session> lockUnended(UUID tenantId);

    /** The entity's open session at {@code now}: not ended and not past its end time. */
    Optional<Session> findOpen(UUID tenantId, Instant now);

    void insert(Session session);

    /** Ends the session if it is not ended yet; false when it was. */
    boolean end(UUID tenantId, UUID sessionId, String endedBy, String endedByName, String endReason, Instant at);

    /** The entity's sessions, newest first. */
    List<Session> recent(UUID tenantId, int limit);

    /** Sessions of every entity not ended whose end time is at or before {@code now}, oldest first. */
    List<Session> due(Instant now, int limit);
}
