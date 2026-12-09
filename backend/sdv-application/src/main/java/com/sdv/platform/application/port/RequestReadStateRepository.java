package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Task 0125 (backlog 7, Q-18): what a requester has been told about their own access requests (changeset 058,
 * access_request_reads and access_request_notice_marks). Every call is limited to one entity and one person.
 */
public interface RequestReadStateRepository {
    /**
     * The first time Vero reads this person's state: makes their mark row with every decision they have now counted
     * as read (noticed up to the latest decision time), in one statement. When the row is there already (another
     * session made it), nothing changes. Returns whether it made the row.
     */
    boolean start(UUID tenantId, String subject, Instant at);

    /** The person's mark row, empty before {@link #start}. */
    Optional<Mark> findMark(UUID tenantId, String subject);

    /** The state each request was marked read in, by request. */
    Map<UUID, String> findReads(UUID tenantId, String subject);

    /** Of these requests, the ones this person asked for in this entity. */
    Set<UUID> findOwn(UUID tenantId, String subject, Collection<UUID> requestIds);

    /** Marks these requests read in these states (a later state replaces an earlier one). */
    void markRead(UUID tenantId, String subject, Map<UUID, String> states, Instant at);

    /** The pop-up told them up to this decision time (never moves back). */
    void noticedUpTo(UUID tenantId, String subject, Instant upTo);

    record Mark(Instant noticedUpTo, Instant createdAt) { }
}
