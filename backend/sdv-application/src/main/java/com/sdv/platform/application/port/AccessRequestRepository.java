package com.sdv.platform.application.port;

import com.sdv.platform.application.approvals.AccessRequestKind;
import com.sdv.platform.application.approvals.AccessRequestStatus;
import com.sdv.platform.domain.document.SensitivityLevel;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Task 0028: access_requests (migration 027) and the few document facts the approvals need. Every statement is
 * limited to one tenant.
 */
public interface AccessRequestRepository {
    /**
     * Stores a new PENDING request. False, with nothing stored, when the same person already has the same request
     * pending (same kind and document, or the same record).
     */
    boolean insertPending(AccessRequest request);

    /** Task 0071: the hold a RELEASE_HOLD request is about; written with it. */
    default boolean insertHoldRelease(AccessRequest request, UUID holdId) {
        throw new com.sdv.platform.domain.error.InternalCheckFailed("Hold releases are not available here.");
    }

    /** The hold of a RELEASE_HOLD request. */
    default Optional<UUID> holdOf(UUID tenantId, UUID requestId) {
        return Optional.empty();
    }

    /** Whether someone's request to release this hold waits (the hold's row is locked by the caller). */
    default boolean holdReleaseWaiting(UUID tenantId, UUID holdId, Instant now) {
        return false;
    }

    /** Waiting RELEASE_HOLD requests: the hold, who asked and when. */
    default List<HoldReleaseWaiting> holdReleasesWaiting(UUID tenantId, Instant now) {
        return List.of();
    }

    record HoldReleaseWaiting(UUID holdId, UUID requestId, String requestedBy, Instant requestedAt) { }

    /** Task 0066: what a REDACT_HELD request asks for, written with the request. */
    default void insertHeldRedaction(AccessRequest request, String regionsJson, String contentSha256) {
        throw new com.sdv.platform.domain.error.InternalCheckFailed("Redactions of held documents are not available here.");
    }

    /**
     * Task 0066: marks the request's redaction approved, for the background job. Call with the document's row locked:
     * false when the document is no longer available in the version the redaction was asked for.
     */
    default boolean approveHeldRedaction(UUID tenantId, UUID requestId, UUID documentId) {
        return false;
    }

    /** The request, with its row locked until the transaction ends; empty when unknown. */
    Optional<AccessRequest> lock(UUID tenantId, UUID requestId);

    /** Task 0082: the one-click links' request that belongs to this request (changeset 050). False when it had one. */
    default boolean setLinkRequest(UUID tenantId, UUID requestId, UUID linkRequestId) {
        return false;
    }

    /** Task 0082: the links' request of this request, if it has one. */
    default Optional<UUID> findLinkRequest(UUID tenantId, UUID requestId) {
        return Optional.empty();
    }

    /** Task 0082: the request a links' request belongs to. */
    default Optional<UUID> findByLinkRequest(UUID tenantId, UUID linkRequestId) {
        return Optional.empty();
    }

    /**
     * Records a decision on a PENDING request. Task 0037: false when no pending request changed (someone else decided
     * it at the same moment); the caller refuses with SDV-APR-008. Task 0114b: declineReason is kept with a decline
     * (null for any other decision).
     */
    boolean decide(UUID tenantId, UUID requestId, AccessRequestStatus status, String decidedBy, String decidedByName,
                Instant decidedAt, Instant expiresAt, String declineReason);

    /**
     * Pending requests whose time is up, and approved print or download grants whose use window has ended, become
     * EXPIRED. Returns the requests that changed (as they were before), so each can be audited.
     */
    List<AccessRequest> expireDue(UUID tenantId, Instant now);

    /** An approved, unused, unexpired grant for this person, document and kind (without using it). */
    Optional<UUID> findValidGrant(UUID tenantId, UUID documentId, String requestedBy, AccessRequestKind kind, Instant now);

    /**
     * Uses one such grant: marks it USED in one statement, so two uses at once can't both succeed. Empty when there
     * is none.
     */
    Optional<UUID> useGrant(UUID tenantId, UUID documentId, String requestedBy, AccessRequestKind kind, Instant now);

    /**
     * Task 0043: gives a used grant back: USED becomes APPROVED again and its use time is cleared; its use window
     * (expires_at) is unchanged. Only this grant, of this person, document and kind, and only while it is USED. True
     * when it changed.
     */
    boolean giveBackGrant(UUID tenantId, UUID requestId, UUID documentId, String requestedBy, AccessRequestKind kind);

    /**
     * Task 0110b: an approved, unused, still valid print or download grant ends now (status EXPIRED, end time now).
     * False when it is not such a grant any more.
     */
    boolean endGrant(UUID tenantId, UUID requestId, Instant now);

    /** PENDING requests, oldest first. kinds: null or empty for all; requester: matches the subject or the name exactly. */
    List<AccessRequest> findPending(UUID tenantId, Collection<AccessRequestKind> kinds, String requester, int limit);

    /** This person's own requests, newest first. */
    List<AccessRequest> findByRequester(UUID tenantId, String requestedBy, int limit);

    /**
     * Task 0031 (0.2): requests any Business Admin of the tenant decided at or after {@code since}, newest decision
     * first (whatever happened to them afterwards: used or expired).
     */
    List<AccessRequest> findDecidedSince(UUID tenantId, Instant since, int limit);

    /**
     * Task 0114: how many requests each of these people made at or after {@code since}, by status (one row per person
     * and status that has any). Counts only, for the decision panel's "this person's requests, last 30 days".
     */
    List<RequesterCount> countByRequesterSince(UUID tenantId, Collection<String> requestedBy, Instant since);

    record RequesterCount(String requestedBy, AccessRequestStatus status, int count) { }

    /** The documents' facts a Business Admin may see, plus what the server needs to work out levels and records. */
    List<DocumentFacts> findDocumentFacts(UUID tenantId, Collection<UUID> documentIds);

    /** The record's primary identifier: the submission's first business identifier in display order, and its label. */
    Optional<PrimaryIdentifier> findPrimaryIdentifier(UUID tenantId, UUID submissionId);

    /** The document row's own level and status, locked until the transaction ends; empty when unknown. */
    Optional<LockedDocument> lockDocument(UUID tenantId, UUID documentId);

    /** Sets a document's own level; fails unless exactly one row changed. */
    void updateDocumentLevel(UUID tenantId, UUID documentId, SensitivityLevel level);

    /**
     * Task 0029 (0.4): one row of the level-change history (sensitivity_level_changes), written in the same
     * transaction as the change. The reason lives here, not in the audit.
     */
    void insertLevelChange(LevelChange change);

    /** A document's level changes, newest first. */
    List<LevelChange> findDocumentLevelChanges(UUID tenantId, UUID documentId, int limit);

    /** A record's level changes, newest first. */
    List<LevelChange> findRecordLevelChanges(UUID tenantId, UUID sourceId, UUID recordId, int limit);

    record AccessRequest(
            UUID requestId,
            UUID tenantId,
            AccessRequestKind kind,
            UUID documentId,
            UUID sourceId,
            UUID recordId,
            SensitivityLevel requestedLevel,
            String reason,
            String requestedBy,
            String requestedByName,
            Instant requestedAt,
            AccessRequestStatus status,
            String decidedBy,
            String decidedByName,
            Instant decidedAt,
            Instant expiresAt,
            Instant usedAt,
            String declineReason) {
        /** Task 0114b: declineReason is the Business Admin's reason for a decline (changeset 056); null otherwise. */
        public AccessRequest(UUID requestId, UUID tenantId, AccessRequestKind kind, UUID documentId, UUID sourceId,
                             UUID recordId, SensitivityLevel requestedLevel, String reason, String requestedBy,
                             String requestedByName, Instant requestedAt, AccessRequestStatus status, String decidedBy,
                             String decidedByName, Instant decidedAt, Instant expiresAt, Instant usedAt) {
            this(requestId, tenantId, kind, documentId, sourceId, recordId, requestedLevel, reason, requestedBy,
                    requestedByName, requestedAt, status, decidedBy, decidedByName, decidedAt, expiresAt, usedAt, null);
        }

        /** The name to show for the requester: their name when known, otherwise the sign-in subject. */
        public String requesterShown() {
            return requestedByName == null || requestedByName.isBlank() ? requestedBy : requestedByName;
        }
    }

    record DocumentFacts(
            UUID documentId,
            UUID sourceId,
            UUID submissionId,
            String status,
            SensitivityLevel ownLevel,
            Instant receivedAt,
            Integer pageCount,
            String primaryIdentifier,
            String primaryIdentifierLabel) { }

    record PrimaryIdentifier(String value, String label) { }

    record LockedDocument(UUID documentId, String status, SensitivityLevel ownLevel) { }

    /**
     * Task 0029 (0.4): one level change. scope DOCUMENT names documentId; scope RECORD names sourceId and recordId.
     * from is null only for a record's first level. accessRequestId names the approved request of a lowering.
     */
    record LevelChange(
            UUID changeId,
            UUID tenantId,
            Scope scope,
            UUID documentId,
            UUID sourceId,
            UUID recordId,
            Direction direction,
            SensitivityLevel from,
            SensitivityLevel to,
            String reason,
            String changedBy,
            String changedByName,
            Instant changedAt,
            UUID accessRequestId) {
        public enum Scope { DOCUMENT, RECORD }

        public enum Direction { RAISED, LOWERED }
    }
}
