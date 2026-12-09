package com.sdv.platform.application.approvals;

import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.domain.error.InternalCheckFailed;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.business.RecordReferences;
import com.sdv.platform.application.notifications.VeroEvent;
import com.sdv.platform.application.notifications.VeroNotice;
import com.sdv.platform.application.port.NotificationPort;
import com.sdv.platform.application.port.ApprovalLinkPort;
import com.sdv.platform.application.port.AccessRequestRepository;
import com.sdv.platform.application.port.AccessRequestRepository.AccessRequest;
import com.sdv.platform.application.port.AccessRequestRepository.DocumentFacts;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.BusinessRecordRepository;
import com.sdv.platform.application.port.BusinessRecordRepository.AvailableDocumentSnapshot;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.RecordSensitivityRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.document.Document;
import com.sdv.platform.domain.document.DocumentStatus;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Task 0028 (S5 + S6): access requests and their decisions.
 * <ul>
 *   <li>A Restricted Steward asks to print or download one Highly Confidential document (the web layer checks
 *       REQUEST_SENSITIVE_ACCESS). A Steward's request to lower a level comes through {@link
 *       com.sdv.platform.application.sensitivity.SensitivityLevelService}.</li>
 *   <li>A Business Admin (APPROVE_SENSITIVE_ACCESS; the web layer checks it) lists what is waiting and approves or
 *       declines, one at a time or many at once. Nobody decides their own request.</li>
 *   <li>An approved print or download is a grant for one document and one use, usable for 24 hours by default
 *       ({@link ApprovalSettings}); {@link SensitiveAccessGrantStore} uses it. An approved lowering is applied at
 *       once. A request nobody decides expires after 7 days by default.</li>
 * </ul>
 * The Business Admin never sees a title, file name, other case fields or content: only what {@link PendingRequestView}
 * holds. Every request, decision, refused decision and expiry is audited; a change and its audit event are written in
 * one transaction. The request's free-text reason is not copied into the request and decision events (it stays in
 * access_requests, which IT Admins don't read). Task 0029 (0.4): neither does a level change's event; an approved
 * lowering writes a row of the level-change history (sensitivity_level_changes) with the reason, the approver as who
 * changed it and the request it came from, and its event names that row (levelChangeId).
 */
@Service
public class AccessRequestService {
    public static final String CREATED_ACTION = "ACCESS_REQUEST_CREATED";
    public static final String APPROVED_ACTION = "ACCESS_REQUEST_APPROVED";
    public static final String DECLINED_ACTION = "ACCESS_REQUEST_DECLINED";
    public static final String DECISION_REFUSED_ACTION = "ACCESS_REQUEST_DECISION_REFUSED";
    public static final String DOCUMENT_LOWERED_ACTION = "DOCUMENT_SENSITIVITY_LOWERED";
    public static final String RECORD_LOWERED_ACTION = "RECORD_SENSITIVITY_LOWERED";
    public static final int REASON_MIN = 3;
    public static final int REASON_MAX = 500;
    public static final int BULK_MAX = 100;
    static final int PENDING_LIMIT = 500;
    static final int MINE_LIMIT = 100;
    /** The retention cleanup deleted these, or is deleting them: nothing about them changes any more. */
    private static final Set<String> GONE = Set.of("EXPIRED_DELETED", "RETENTION_DELETING");

    /** What a Business Admin decides. */
    public enum Decision { APPROVE, DECLINE }

    private final HoldReleases holdReleases;
    private final AccessRequestRepository requests;
    private final DocumentIntakeRepository documents;
    private final DocumentAccessGuard access;
    private final RecordReferences recordReferences;
    private final BusinessRecordRepository records;
    private final RecordSensitivityRepository recordLevels;
    private final SensitiveAccessGrantStore grants;
    private final ApprovalSettings settings;
    private final AuditEventPort audit;
    private final TransactionTemplate transactions;
    private final Clock clock;
    private final ObjectMapper json = VeroJson.mapper();
    /** Task 0081: who is told (waiting requests to the approvers, the outcome to the requester). */
    private NotificationPort notifications = NotificationPort.NONE;
    /** Task 0082: one-click links for the requests decided on Vero's link page. */
    private ApprovalLinkPort links = ApprovalLinkPort.NONE;

    /** Tells nobody (tests). */
    public AccessRequestService(AccessRequestRepository requests, DocumentIntakeRepository documents,
                                DocumentAccessGuard access, RecordReferences recordReferences,
                                BusinessRecordRepository records, RecordSensitivityRepository recordLevels,
                                SensitiveAccessGrantStore grants, ApprovalSettings settings, AuditEventPort audit,
                                PlatformTransactionManager transactionManager, HoldReleases holdReleases) {
        this(requests, documents, access, recordReferences, records, recordLevels, grants, settings, audit,
                transactionManager, Clock.systemUTC(), holdReleases);
    }

    /** Task 0081: the one Spring uses: as above, and tells people. */
    @Autowired
    public AccessRequestService(AccessRequestRepository requests, DocumentIntakeRepository documents,
                                DocumentAccessGuard access, RecordReferences recordReferences,
                                BusinessRecordRepository records, RecordSensitivityRepository recordLevels,
                                SensitiveAccessGrantStore grants, ApprovalSettings settings, AuditEventPort audit,
                                PlatformTransactionManager transactionManager, HoldReleases holdReleases,
                                NotificationPort notifications, ApprovalLinkPort links) {
        this(requests, documents, access, recordReferences, records, recordLevels, grants, settings, audit,
                transactionManager, Clock.systemUTC(), holdReleases);
        this.notifications = Objects.requireNonNull(notifications, "notifications");
        this.links = Objects.requireNonNull(links, "links");
    }

    /** Without legal holds (tests of other kinds). */
    public AccessRequestService(AccessRequestRepository requests, DocumentIntakeRepository documents,
                                DocumentAccessGuard access, RecordReferences recordReferences,
                                BusinessRecordRepository records, RecordSensitivityRepository recordLevels,
                                SensitiveAccessGrantStore grants, ApprovalSettings settings, AuditEventPort audit,
                                PlatformTransactionManager transactionManager, Clock clock) {
        this(requests, documents, access, recordReferences, records, recordLevels, grants, settings, audit,
                transactionManager, clock, HoldReleases.NONE);
    }

    public AccessRequestService(AccessRequestRepository requests, DocumentIntakeRepository documents,
                                DocumentAccessGuard access, RecordReferences recordReferences,
                                BusinessRecordRepository records, RecordSensitivityRepository recordLevels,
                                SensitiveAccessGrantStore grants, ApprovalSettings settings, AuditEventPort audit,
                                PlatformTransactionManager transactionManager, Clock clock, HoldReleases holdReleases) {
        this.holdReleases = Objects.requireNonNull(holdReleases, "holdReleases");
        this.requests = Objects.requireNonNull(requests, "requests");
        this.documents = Objects.requireNonNull(documents, "documents");
        this.access = Objects.requireNonNull(access, "access");
        this.recordReferences = Objects.requireNonNull(recordReferences, "recordReferences");
        this.records = Objects.requireNonNull(records, "records");
        this.recordLevels = Objects.requireNonNull(recordLevels, "recordLevels");
        this.grants = Objects.requireNonNull(grants, "grants");
        this.settings = Objects.requireNonNull(settings, "settings");
        this.audit = Objects.requireNonNull(audit, "audit");
        this.transactions = new TransactionTemplate(Objects.requireNonNull(transactionManager, "transactionManager"));
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    // ------------------------------------------------------------------------------------------------ requests

    /**
     * A Restricted Steward asks to print or download one Highly Confidential document they can open. The document
     * must be available and Highly Confidential (at its effective level).
     */
    public RequestView requestPrintOrDownload(UUID tenantId, String actorId, String actorName, Clearance clearance,
                                              String documentReference, String kindText, String reason,
                                              String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        AccessRequestKind kind = kind(kindText);
        if (!kind.grant()) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.APR_012, "Ask for PRINT or DOWNLOAD.");
        }
        UUID documentId = referenceOf(documentReference, SdvErrorCode.APR_013, NO_DOCUMENT);
        Document document = documents.findDocumentByIdForTenant(tenantId, documentId)
                .orElseThrow(() -> new CodedRefusal.NotFound(SdvErrorCode.APR_013, NO_DOCUMENT));
        SensitivityLevel level = access.requireOpenable(document, clearance, DocumentAccessGuard.Attempt.REQUEST_ACCESS,
                actorId, correlationId);
        if (document.status() != DocumentStatus.AVAILABLE) {
            throw new CodedRefusal.Conflict(SdvErrorCode.APR_014,
                    "This document isn't available, so it can't be printed or downloaded.");
        }
        if (level != SensitivityLevel.HIGHLY_CONFIDENTIAL) {
            throw new CodedRefusal.Conflict(SdvErrorCode.APR_003,
                    "This document isn't Highly Confidential, so printing or downloading it needs no approval.");
        }
        String why = reasonOf(reason, SdvErrorCode.APR_002);
        // Task 0107 (#24): an overdue request still marked waiting must not block this one (SDV-APR-004).
        grants.expireDue(tenantId, correlationId);
        Instant now = clock.instant();
        AccessRequest request = new AccessRequest(UUID.randomUUID(), tenantId, kind, documentId, null, null, null, why,
                actorId, blankToNull(actorName), now, AccessRequestStatus.PENDING, null, null, null,
                now.plus(settings.pendingWindow(tenantId)), null);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("level", level.name());
        return create(request, details, correlationId);
    }

    /** A Steward's request to lower a document's own level; {@code SensitivityLevelService} has checked the rules. */
    public RequestView requestLowerDocument(UUID tenantId, String actorId, String actorName, UUID documentId,
                                            SensitivityLevel currentLevel, SensitivityLevel requestedLevel,
                                            String reason, String correlationId) {
        grants.expireDue(tenantId, correlationId); // Task 0107 (#24)
        Instant now = clock.instant();
        AccessRequest request = new AccessRequest(UUID.randomUUID(), tenantId, AccessRequestKind.LOWER_LEVEL, documentId,
                null, null, requestedLevel, reason, actorId, blankToNull(actorName), now, AccessRequestStatus.PENDING,
                null, null, null, now.plus(settings.pendingWindow(tenantId)), null);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("level", currentLevel.name());
        details.put("requestedLevel", requestedLevel.name());
        return create(request, details, correlationId);
    }

    /** A Steward's request to lower a whole record's level; {@code SensitivityLevelService} has checked the rules. */
    public RequestView requestLowerRecord(UUID tenantId, String actorId, String actorName,
                                          RecordReferences.ResolvedRecord record, SensitivityLevel currentLevel,
                                          SensitivityLevel requestedLevel, String reason, String correlationId) {
        grants.expireDue(tenantId, correlationId); // Task 0107 (#24)
        Instant now = clock.instant();
        AccessRequest request = new AccessRequest(UUID.randomUUID(), tenantId, AccessRequestKind.LOWER_RECORD_LEVEL, null,
                record.sourceId(), record.recordId(), requestedLevel, reason, actorId, blankToNull(actorName), now,
                AccessRequestStatus.PENDING, null, null, null, now.plus(settings.pendingWindow(tenantId)), null);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("level", currentLevel.name());
        details.put("requestedLevel", requestedLevel.name());
        details.put("sourceId", record.sourceId().toString());
        details.put("submissionId", record.submissionIds().getFirst().toString());
        return create(request, details, correlationId);
    }

    /**
     * Task 0066: a redaction of a document on legal hold, to be approved by a Business Admin. The caller ({@code
     * CorrectiveRedactionService}) has checked that the person may redact the document. The reason stays in the request.
     */
    public RequestView requestHeldRedaction(UUID tenantId, String actorId, String actorName, Document document,
                                            SensitivityLevel level, String reason, String regionsJson, int regionCount,
                                            String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        String why = reasonOf(reason, SdvErrorCode.APR_002);
        Instant now = clock.instant();
        grants.expireDue(tenantId, correlationId);
        AccessRequest request = new AccessRequest(UUID.randomUUID(), tenantId, AccessRequestKind.REDACT_HELD,
                document.documentId(), null, null, null, why, actorId, blankToNull(actorName), now,
                AccessRequestStatus.PENDING, null, null, null, now.plus(settings.pendingWindow(tenantId)), null);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("level", level.name());
        details.put("regionCount", regionCount);
        return create(request, details, () -> requests.insertHeldRedaction(request, regionsJson, document.contentSha256()), correlationId);
    }

    /**
     * Task 0071: a Business Admin asks to release a legal hold (the web layer checks MANAGE_LEGAL_HOLD). One waiting
     * request per hold. The reason stays in the request.
     */
    public RequestView requestHoldRelease(UUID tenantId, String actorId, String actorName, String holdReference, String reason,
                                          String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        String why = reasonOf(reason, SdvErrorCode.HLD_002);
        grants.expireDue(tenantId, correlationId);
        return transactions.execute(status -> {
            Instant now = clock.instant();
            HoldReleases.Held hold = holdReleases.requireInPlace(tenantId, holdReference);
            if (requests.holdReleaseWaiting(tenantId, hold.holdId(), now)) {
                throw new CodedRefusal.Conflict(SdvErrorCode.APR_004, "The release of this hold is already waiting for a decision.");
            }
            AccessRequest request = new AccessRequest(UUID.randomUUID(), tenantId, AccessRequestKind.RELEASE_HOLD, hold.documentId(),
                    null, null, null, why, actorId, blankToNull(actorName), now, AccessRequestStatus.PENDING, null, null, null,
                    now.plus(settings.pendingWindow(tenantId)), null);
            if (!requests.insertHoldRelease(request, hold.holdId())) {
                throw new CodedRefusal.Conflict(SdvErrorCode.APR_004, "You already have this request waiting.");
            }
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("accessRequestId", request.requestId().toString());
            details.put("kind", request.kind().name());
            details.put("holdId", hold.holdId().toString());
            append(tenantId, "USER", actorId, actorName, CREATED_ACTION, targetType(request), targetId(request), now, correlationId,
                    AuditOutcome.SUCCESS, details);
            tell(VeroEvent.HOLD_RELEASE_ASKED, request, null);
            return RequestView.of(request);
        });
    }

    /** Task 0071: the holds whose release waits for a decision. */
    public List<AccessRequestRepository.HoldReleaseWaiting> holdReleasesWaiting(UUID tenantId, String correlationId) {
        requireTenant(tenantId);
        grants.expireDue(tenantId, correlationId);
        return requests.holdReleasesWaiting(tenantId, clock.instant());
    }

    /**
     * Task 0081: tells the approvers (a request waits) or the requester (decided). Inside the caller's transaction, so it
     * goes only once that commits. The record's primary identifier goes with it only when the record's level is known
     * and not Highly Confidential: a document request reads the document's level now (or takes the one the request was
     * made at); a whole-record request names its record only with the level it was made at. Any doubt: no identifier.
     */
    private void tell(VeroEvent event, AccessRequest r, SensitivityLevel knownLevel) {
        // Task 0082: links instead of the plain message, for the kinds decided on the link page (no identifier in them).
        if (event == VeroEvent.APPROVAL_WAITING && links.offer(r)) return;
        String identifier = null;
        SensitivityLevel level = knownLevel;
        try {
            if (r.kind().scope() == AccessRequestKind.Scope.DOCUMENT && r.documentId() != null) {
                List<DocumentFacts> found = requests.findDocumentFacts(r.tenantId(), List.of(r.documentId()));
                if (found.isEmpty()) {
                    level = null;
                } else {
                    DocumentFacts f = found.getFirst();
                    identifier = f.primaryIdentifier();
                    SensitivityLevel now = access.effectiveLevels(r.tenantId(), List.of(new DocumentAccessGuard.DocumentLevelRef(
                            f.documentId(), f.sourceId(), f.submissionId(), f.ownLevel()))).get(f.documentId());
                    level = higher(level, now);
                }
            } else if (knownLevel != null) {
                identifier = recordIdentifier(r.tenantId(), r).map(AccessRequestRepository.PrimaryIdentifier::value).orElse(null);
            }
        } catch (RuntimeException ex) {
            identifier = null;
            level = null;
        }
        VeroNotice.Builder notice = VeroNotice.of(event, r.tenantId()).record(identifier, level);
        if (event == VeroEvent.APPROVAL_WAITING || event == VeroEvent.HOLD_RELEASE_ASKED) notice.time(VeroEvent.TIME_EXPIRES, r.expiresAt());
        if (event.audience() == VeroEvent.Audience.REQUESTER) notice.to(r.requestedBy());
        notifications.publish(notice.build());
    }

    /** The more restricted of two levels; null (unknown) wins, so nothing is named. */
    private static SensitivityLevel higher(SensitivityLevel a, SensitivityLevel b) {
        if (a == null) return b;
        if (b == null) return null;
        return a.ordinal() >= b.ordinal() ? a : b;
    }

    private RequestView create(AccessRequest request, Map<String, Object> extra, String correlationId) {
        return create(request, extra, () -> { }, correlationId);
    }

    private RequestView create(AccessRequest request, Map<String, Object> extra, Runnable withIt, String correlationId) {
        return transactions.execute(status -> {
            if (!requests.insertPending(request)) {
                throw new CodedRefusal.Conflict(SdvErrorCode.APR_004, "You already have this request waiting.");
            }
            withIt.run();
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("accessRequestId", request.requestId().toString());
            details.put("kind", request.kind().name());
            details.putAll(extra);
            append(request.tenantId(), "USER", request.requestedBy(), request.requestedByName(), CREATED_ACTION,
                    targetType(request), targetId(request), request.requestedAt(), correlationId, AuditOutcome.SUCCESS,
                    details);
            tell(VeroEvent.APPROVAL_WAITING, request, extra.get("level") instanceof String l ? SensitivityLevel.valueOf(l) : null);
            return RequestView.of(request);
        });
    }

    /**
     * The person's own requests, newest first, with their status (waiting, approved, declined, used or expired).
     * Task 0030 (0.3): each names its record by the sending system and the primary identifier, so the viewer can list
     * a whole-record request with the documents of that record. Both are null when the record can't be found (gone).
     */
    public List<RequestView> mine(UUID tenantId, String actorId, String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        grants.expireDue(tenantId, correlationId);
        List<AccessRequest> rows = requests.findByRequester(tenantId, actorId, MINE_LIMIT);
        List<UUID> documentIds = rows.stream().map(AccessRequest::documentId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, DocumentFacts> facts = new HashMap<>();
        if (!documentIds.isEmpty()) requests.findDocumentFacts(tenantId, documentIds).forEach(f -> facts.put(f.documentId(), f));
        Map<String, Optional<AccessRequestRepository.PrimaryIdentifier>> recordIds = new HashMap<>();
        List<RequestView> views = new ArrayList<>();
        for (AccessRequest r : rows) {
            if (r.kind().scope() == AccessRequestKind.Scope.DOCUMENT) {
                DocumentFacts f = facts.get(r.documentId());
                views.add(f == null ? RequestView.of(r)
                        : RequestView.of(r, f.sourceId(), f.primaryIdentifier(), f.primaryIdentifierLabel()));
            } else {
                Optional<AccessRequestRepository.PrimaryIdentifier> id = recordIds.computeIfAbsent(
                        r.sourceId() + "|" + r.recordId(), k -> recordIdentifier(tenantId, r));
                views.add(id.map(p -> RequestView.of(r, r.sourceId(), p.value(), p.label())).orElseGet(() -> RequestView.of(r)));
            }
        }
        return List.copyOf(views);
    }

    private Optional<AccessRequestRepository.PrimaryIdentifier> recordIdentifier(UUID tenantId, AccessRequest r) {
        try {
            return recordReferences.ofRecord(tenantId, r.sourceId(), r.recordId())
                    .flatMap(found -> found.submissionIds().stream()
                            .map(id -> requests.findPrimaryIdentifier(tenantId, id))
                            .flatMap(Optional::stream).findFirst());
        } catch (RuntimeException ex) {
            // The record is named only to help the requester; without it the request is still listed.
            return Optional.empty();
        }
    }

    // ---------------------------------------------------------------------------------------- Business Admin

    /**
     * What is waiting, oldest first, grouped by the record's primary identifier (groups ordered by their oldest
     * request). kinds: comma-separated kind names, or empty for all; requester: the shown name (or subject) exactly.
     */
    public PendingList pending(UUID tenantId, String kinds, String requester, String correlationId) {
        requireTenant(tenantId);
        Set<AccessRequestKind> wanted = kinds(kinds);
        String who = requester == null || requester.isBlank() ? null : requester.strip();
        grants.expireDue(tenantId, correlationId);
        List<AccessRequest> rows = requests.findPending(tenantId, wanted, who, PENDING_LIMIT);

        List<UUID> documentIds = rows.stream().map(AccessRequest::documentId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, DocumentFacts> facts = new HashMap<>();
        if (!documentIds.isEmpty()) {
            requests.findDocumentFacts(tenantId, documentIds).forEach(f -> facts.put(f.documentId(), f));
        }
        Map<UUID, SensitivityLevel> levels = facts.isEmpty() ? Map.of() : access.effectiveLevels(tenantId,
                facts.values().stream().map(f -> new DocumentAccessGuard.DocumentLevelRef(
                        f.documentId(), f.sourceId(), f.submissionId(), f.ownLevel())).toList());
        Map<String, List<AvailableDocumentSnapshot>> recordDocuments = new HashMap<>();

        Map<String, RequesterHistory> histories = requesterHistories(tenantId, rows);
        List<PendingRequestView> views = new ArrayList<>();
        for (AccessRequest r : rows) {
            PendingRequestView v = r.kind().scope() == AccessRequestKind.Scope.DOCUMENT
                    ? documentView(tenantId, r, facts.get(r.documentId()), levels.get(r.documentId()), recordDocuments)
                    : recordView(tenantId, r, recordDocuments);
            views.add(v.withHistory(histories.getOrDefault(r.requestedBy(), RequesterHistory.NONE)));
        }
        Map<String, List<PendingRequestView>> grouped = new LinkedHashMap<>();
        Map<String, String> labels = new HashMap<>();
        for (PendingRequestView v : views) {
            String key = v.primaryIdentifier() == null ? "" : v.primaryIdentifier();
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(v);
            labels.putIfAbsent(key, v.primaryIdentifierLabel());
        }
        List<PendingGroup> groups = grouped.entrySet().stream()
                .map(e -> new PendingGroup(e.getKey().isEmpty() ? null : e.getKey(), labels.get(e.getKey()),
                        List.copyOf(e.getValue())))
                .toList();
        // Task 0031 (0.3): the tenant's own window, so the screen's expiry note is never a guess. Task 0114: and the
        // grant window, so "If you approve: …" says until when a print or download may be used.
        return new PendingList(groups, views.size(), settings.pendingWindow(tenantId).toDays(),
                settings.grantWindow(tenantId).toHours());
    }

    /** How far back a requester's history looks in the decision panel (task 0114). */
    static final java.time.Duration HISTORY_WINDOW = java.time.Duration.ofDays(30);

    /**
     * Task 0114: for each requester in the list, their requests of the last {@link #HISTORY_WINDOW} by status, in one
     * read (index idx_access_requests_requester). Counts only: never which documents or why.
     */
    private Map<String, RequesterHistory> requesterHistories(UUID tenantId, List<AccessRequest> rows) {
        List<String> who = rows.stream().map(AccessRequest::requestedBy).filter(Objects::nonNull).distinct().toList();
        if (who.isEmpty()) return Map.of();
        Map<String, RequesterHistory> out = new HashMap<>();
        for (AccessRequestRepository.RequesterCount c : requests.countByRequesterSince(tenantId, who,
                clock.instant().minus(HISTORY_WINDOW))) {
            out.merge(c.requestedBy(), RequesterHistory.of(c.status(), c.count()), RequesterHistory::plus);
        }
        return out;
    }

    /** How far back "Decided recently" looks, and the most it lists. */
    static final java.time.Duration DECIDED_WINDOW = java.time.Duration.ofDays(30);
    static final int DECIDED_LIMIT = 50;

    /**
     * Task 0031 (0.2): the last decisions by every Business Admin of the tenant (the last {@link #DECIDED_WINDOW},
     * at most {@link #DECIDED_LIMIT}), newest first: who decided, kind, scope, the record's primary identifier, the
     * decision and when. Never the reason or the requester.
     */
    public List<DecidedView> decidedRecently(UUID tenantId) {
        requireTenant(tenantId);
        List<AccessRequest> rows = requests.findDecidedSince(tenantId, clock.instant().minus(DECIDED_WINDOW), DECIDED_LIMIT);
        List<UUID> documentIds = rows.stream().map(AccessRequest::documentId).filter(Objects::nonNull).distinct().toList();
        Map<UUID, DocumentFacts> facts = new HashMap<>();
        if (!documentIds.isEmpty()) requests.findDocumentFacts(tenantId, documentIds).forEach(f -> facts.put(f.documentId(), f));
        Map<String, Optional<AccessRequestRepository.PrimaryIdentifier>> recordIds = new HashMap<>();
        List<DecidedView> views = new ArrayList<>();
        for (AccessRequest r : rows) {
            AccessRequestRepository.PrimaryIdentifier id;
            if (r.kind().scope() == AccessRequestKind.Scope.DOCUMENT) {
                DocumentFacts f = facts.get(r.documentId());
                id = f == null || f.primaryIdentifier() == null ? null
                        : new AccessRequestRepository.PrimaryIdentifier(f.primaryIdentifier(), f.primaryIdentifierLabel());
            } else {
                id = recordIds.computeIfAbsent(r.sourceId() + "|" + r.recordId(), k -> recordIdentifier(tenantId, r))
                        .orElse(null);
            }
            String decider = r.decidedByName() == null || r.decidedByName().isBlank() ? r.decidedBy() : r.decidedByName();
            views.add(new DecidedView(r.requestId(), r.kind(), r.kind().scope(), r.requestedLevel(),
                    id == null ? null : id.value(), id == null ? null : id.label(),
                    r.status() == AccessRequestStatus.DECLINED ? Decision.DECLINE : Decision.APPROVE,
                    decider, r.decidedAt()));
        }
        return List.copyOf(views);
    }

    private PendingRequestView documentView(UUID tenantId, AccessRequest r, DocumentFacts f, SensitivityLevel level,
                                            Map<String, List<AvailableDocumentSnapshot>> cache) {
        if (f == null) {
            return PendingRequestView.of(r, null, null, null, null, null, null, null, Levels.UNKNOWN);
        }
        Position position = null;
        SensitivityLevel recordLevel = null;
        boolean recordLevelKnown = false;
        try {
            RecordReferences.ResolvedRecord record = recordReferences.ofSubmission(tenantId, f.sourceId(), f.submissionId());
            recordLevel = records.findRecordSensitivityLevel(tenantId, f.sourceId(), record.recordId()).orElse(null);
            recordLevelKnown = true;
            List<AvailableDocumentSnapshot> onRecord = cache.computeIfAbsent(f.sourceId() + "|" + record.recordId(),
                    k -> records.findAvailableDocuments(tenantId, f.sourceId(), record.submissionIds()));
            position = position(r.documentId(), onRecord);
        } catch (RuntimeException ex) {
            // The position is a help for telling documents apart; without it the request is still listed.
        }
        return PendingRequestView.of(r, f.primaryIdentifier(), f.primaryIdentifierLabel(), f.receivedAt(), f.pageCount(),
                null, position, level, recordLevelKnown ? Levels.ofDocument(r, f.ownLevel(), recordLevel, level) : Levels.UNKNOWN);
    }

    private PendingRequestView recordView(UUID tenantId, AccessRequest r, Map<String, List<AvailableDocumentSnapshot>> cache) {
        Optional<RecordReferences.ResolvedRecord> record = recordReferences.ofRecord(tenantId, r.sourceId(), r.recordId());
        if (record.isEmpty()) return PendingRequestView.of(r, null, null, null, null, 0, null, null, Levels.UNKNOWN);
        RecordReferences.ResolvedRecord found = record.get();
        AccessRequestRepository.PrimaryIdentifier identifier = found.submissionIds().stream()
                .map(id -> requests.findPrimaryIdentifier(tenantId, id))
                .flatMap(Optional::stream).findFirst().orElse(null);
        int count = cache.computeIfAbsent(r.sourceId() + "|" + r.recordId(),
                k -> records.findAvailableDocuments(tenantId, r.sourceId(), found.submissionIds())).size();
        SensitivityLevel level = records.findRecordSensitivityLevel(tenantId, r.sourceId(), r.recordId()).orElse(null);
        return PendingRequestView.of(r, identifier == null ? null : identifier.value(),
                identifier == null ? null : identifier.label(), null, null, count, null, level,
                new Levels(null, level, null, null));
    }

    /**
     * "Document 2 of 6": only when another document on the record has the same received date (UTC) and page count,
     * so the two can't be told apart otherwise. Documents are counted oldest first.
     */
    static Position position(UUID documentId, List<AvailableDocumentSnapshot> onRecord) {
        List<AvailableDocumentSnapshot> ordered = onRecord.stream()
                .sorted(Comparator.comparing(AvailableDocumentSnapshot::ingestedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(AvailableDocumentSnapshot::documentId))
                .toList();
        AvailableDocumentSnapshot self = ordered.stream().filter(d -> d.documentId().equals(documentId)).findFirst().orElse(null);
        if (self == null) return null;
        boolean twin = ordered.stream().anyMatch(d -> !d.documentId().equals(documentId)
                && Objects.equals(day(d.ingestedAt()), day(self.ingestedAt()))
                && Objects.equals(d.pageCount(), self.pageCount()));
        return twin ? new Position(ordered.indexOf(self) + 1, ordered.size()) : null;
    }

    private static LocalDate day(Instant at) {
        return at == null ? null : LocalDate.ofInstant(at, ZoneOffset.UTC);
    }

    /**
     * One decision, from the approvals list. A whole-record request is decided here, one at a time. Task 0114b: a
     * decline carries its reason (3 to 500 characters, else SDV-APR-002), kept for the requester; ignored on approval.
     */
    public DecisionView decide(UUID tenantId, String actorId, String actorName, String requestReference,
                               Decision decision, String declineReason, String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        Objects.requireNonNull(decision, "decision");
        String why = declineReason(decision, declineReason);
        grants.expireDue(tenantId, correlationId);
        return decideOne(tenantId, actorId, actorName, requestReference, decision, why, false, correlationId);
    }

    /**
     * Many decisions at once. Each request is checked, decided and audited on its own; one refusal never stops the
     * rest. Whole-record requests are refused here (SDV-APR-009): they are decided one at a time.
     */
    public BulkResult decideMany(UUID tenantId, String actorId, String actorName, String decisionText,
                                 List<String> requestReferences, String declineReason, String correlationId) {
        requireTenant(tenantId);
        requireActor(actorId);
        Decision decision = decision(decisionText);
        String why = declineReason(decision, declineReason);
        if (requestReferences == null || requestReferences.isEmpty() || requestReferences.size() > BULK_MAX) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.APR_010,
                    "Choose from 1 to " + BULK_MAX + " requests to decide at once.");
        }
        grants.expireDue(tenantId, correlationId);
        List<BulkItem> results = new ArrayList<>();
        for (String reference : new LinkedHashSet<>(requestReferences)) {
            try {
                DecisionView done = decideOne(tenantId, actorId, actorName, reference, decision, why, true, correlationId);
                results.add(new BulkItem(done.requestId().toString(), done.status().name(), null, null));
            } catch (RuntimeException ex) {
                if (ex instanceof CodedRefusal coded) {
                    results.add(new BulkItem(reference, "REFUSED", coded.errorCode().code(), ex.getMessage()));
                } else {
                    results.add(new BulkItem(reference, "FAILED", null, "This request couldn't be decided. Try it on its own."));
                }
            }
        }
        long done = results.stream().filter(r -> !"REFUSED".equals(r.outcome()) && !"FAILED".equals(r.outcome())).count();
        return new BulkResult(List.copyOf(results), (int) done, results.size() - (int) done);
    }

    /** Task 0114b: the reason of a decline, checked as a request's reason (SDV-APR-002); null for an approval. */
    private static String declineReason(Decision decision, String reason) {
        return decision == Decision.DECLINE ? reasonOf(reason, SdvErrorCode.APR_002) : null;
    }

    private DecisionView decideOne(UUID tenantId, String actorId, String actorName, String reference, Decision decision,
                                   String declineReason, boolean bulk, String correlationId) {
        UUID requestId = referenceOf(reference, SdvErrorCode.APR_007, NO_REQUEST);
        try {
            return transactions.execute(status -> {
                Instant now = clock.instant();
                AccessRequest r = requests.lock(tenantId, requestId)
                        .orElseThrow(() -> new CodedRefusal.NotFound(SdvErrorCode.APR_007, NO_REQUEST));
                if (actorId.equals(r.requestedBy())) {
                    throw new CodedRefusal.Forbidden(SdvErrorCode.APR_006, "You can't approve or decline your own request.");
                }
                if (r.status() != AccessRequestStatus.PENDING || !r.expiresAt().isAfter(now)) {
                    throw new CodedRefusal.Conflict(SdvErrorCode.APR_008, "This request is no longer waiting: it "
                            + statusWords(r.status() == AccessRequestStatus.PENDING ? AccessRequestStatus.EXPIRED : r.status()) + ".");
                }
                if (bulk && r.kind().scope() == AccessRequestKind.Scope.RECORD) {
                    throw new CodedRefusal.Conflict(SdvErrorCode.APR_009,
                            "A request for a whole record is decided on its own, not with others.");
                }
                if (bulk && r.kind() == AccessRequestKind.RELEASE_HOLD) {
                    throw new CodedRefusal.Conflict(SdvErrorCode.APR_009,
                            "The release of a legal hold is decided on its own, not with others.");
                }
                if (bulk && r.kind() == AccessRequestKind.REDACT_HELD) {
                    throw new CodedRefusal.Conflict(SdvErrorCode.APR_009,
                            "A redaction of a document on legal hold is decided on its own, not with others.");
                }
                HoldReleases.Held hold = null;
                if (r.kind() == AccessRequestKind.RELEASE_HOLD) {
                    // Task 0071: never approved by the one who placed it. Declining keeps the hold, so anyone else may, also
                    // when the hold is gone meanwhile.
                    UUID holdId = requests.holdOf(tenantId, requestId).orElseThrow(() -> new InternalCheckFailed("A hold release names no hold."));
                    if (decision == Decision.APPROVE) {
                        hold = holdReleases.requireInPlace(tenantId, holdId.toString());
                        if (actorId.equals(hold.placedBy())) {
                            throw new CodedRefusal.Forbidden(SdvErrorCode.HLD_012,
                                    "You placed this hold, so another Business Admin decides its release.");
                        }
                    }
                }
                Map<String, Object> details = new LinkedHashMap<>();
                details.put("accessRequestId", r.requestId().toString());
                details.put("kind", r.kind().name());
                details.put("requestedBy", r.requestedBy());
                if (decision == Decision.DECLINE) {
                    stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.DECLINED, actorId, blankToNull(actorName), now,
                            r.expiresAt(), declineReason));
                    details.put("declineReasonGiven", true); // that a reason was given, never its text (task 0114b)
                    append(tenantId, "USER", actorId, actorName, DECLINED_ACTION, targetType(r), targetId(r), now,
                            correlationId, AuditOutcome.SUCCESS, details);
                    tell(VeroEvent.REQUEST_DECLINED, r, null);
                    links.decided(tenantId, requestId, false, actorId, actorName, now);
                    return new DecisionView(requestId, AccessRequestStatus.DECLINED, null);
                }
                Instant grantEnds = null;
                switch (r.kind()) {
                    case PRINT, DOWNLOAD -> {
                        grantEnds = now.plus(settings.grantWindow(tenantId));
                        stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.APPROVED, actorId, blankToNull(actorName),
                                now, grantEnds, null));
                        details.put("grantExpiresAt", grantEnds.toString());
                    }
                    case LOWER_LEVEL -> {
                        lowerDocument(r, actorId, actorName, now, correlationId);
                        stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.APPROVED, actorId, blankToNull(actorName),
                                now, r.expiresAt(), null));
                        details.put("requestedLevel", r.requestedLevel().name());
                    }
                    case RELEASE_HOLD -> {
                        stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.APPROVED, actorId, blankToNull(actorName),
                                now, r.expiresAt(), null));
                        details.put("holdId", hold.holdId().toString());
                        holdReleases.releaseApproved(tenantId, hold.holdId(), requestId, r.requestedBy(), actorId, actorName, now, correlationId);
                    }
                    case REDACT_HELD -> {
                        // Task 0066: under the document's row lock; the background job applies it.
                        requests.lockDocument(tenantId, r.documentId()).orElseThrow(AccessRequestService::redactionNoLongerApplies);
                        if (!requests.approveHeldRedaction(tenantId, requestId, r.documentId())) throw redactionNoLongerApplies();
                        stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.APPROVED, actorId, blankToNull(actorName),
                                now, r.expiresAt(), null));
                    }
                    case LOWER_RECORD_LEVEL -> {
                        lowerRecord(r, actorId, actorName, now, correlationId);
                        stillWaiting(requests.decide(tenantId, requestId, AccessRequestStatus.APPROVED, actorId, blankToNull(actorName),
                                now, r.expiresAt(), null));
                        details.put("requestedLevel", r.requestedLevel().name());
                    }
                }
                append(tenantId, "USER", actorId, actorName, APPROVED_ACTION, targetType(r), targetId(r), now,
                        correlationId, AuditOutcome.SUCCESS, details);
                tell(VeroEvent.REQUEST_APPROVED, r, null);
                links.decided(tenantId, requestId, true, actorId, actorName, now);
                return new DecisionView(requestId, AccessRequestStatus.APPROVED, grantEnds);
            });
        } catch (RuntimeException ex) {
            if (ex instanceof CodedRefusal coded) refused(tenantId, actorId, actorName, requestId, decision, coded, correlationId);
            throw ex;
        }
    }

    private void lowerDocument(AccessRequest r, String actorId, String actorName, Instant now, String correlationId) {
        AccessRequestRepository.LockedDocument document = requests.lockDocument(r.tenantId(), r.documentId())
                .orElseThrow(AccessRequestService::noLongerApplies);
        if (GONE.contains(document.status()) || document.ownLevel() == null
                || document.ownLevel().compareTo(r.requestedLevel()) <= 0) {
            throw noLongerApplies();
        }
        requests.updateDocumentLevel(r.tenantId(), r.documentId(), r.requestedLevel());
        UUID changeId = UUID.randomUUID();
        requests.insertLevelChange(new AccessRequestRepository.LevelChange(changeId, r.tenantId(),
                AccessRequestRepository.LevelChange.Scope.DOCUMENT, r.documentId(), null, null,
                AccessRequestRepository.LevelChange.Direction.LOWERED, document.ownLevel(), r.requestedLevel(),
                r.reason(), actorId, blankToNull(actorName), now, r.requestId()));
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("scope", "DOCUMENT");
        details.put("from", document.ownLevel().name());
        details.put("to", r.requestedLevel().name());
        details.put("levelChangeId", changeId.toString());
        details.put("accessRequestId", r.requestId().toString());
        details.put("requestedBy", r.requestedBy());
        append(r.tenantId(), "USER", actorId, actorName, DOCUMENT_LOWERED_ACTION, "DOCUMENT", r.documentId().toString(),
                now, correlationId, AuditOutcome.SUCCESS, details);
    }

    private void lowerRecord(AccessRequest r, String actorId, String actorName, Instant now, String correlationId) {
        RecordSensitivityRepository.StoredRecordLevel stored = recordLevels.lockByKey(r.tenantId(), r.sourceId(), r.recordId())
                .orElseThrow(AccessRequestService::noLongerApplies);
        if (stored.level().compareTo(r.requestedLevel()) <= 0) throw noLongerApplies();
        recordLevels.setLevel(r.tenantId(), stored.recordLevelId(), r.requestedLevel(), actorId, r.reason(), now);
        UUID changeId = UUID.randomUUID();
        requests.insertLevelChange(new AccessRequestRepository.LevelChange(changeId, r.tenantId(),
                AccessRequestRepository.LevelChange.Scope.RECORD, null, r.sourceId(), r.recordId(),
                AccessRequestRepository.LevelChange.Direction.LOWERED, stored.level(), r.requestedLevel(),
                r.reason(), actorId, blankToNull(actorName), now, r.requestId()));
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("scope", "RECORD");
        details.put("from", stored.level().name());
        details.put("to", r.requestedLevel().name());
        details.put("levelChangeId", changeId.toString());
        details.put("accessRequestId", r.requestId().toString());
        details.put("requestedBy", r.requestedBy());
        details.put("sourceId", r.sourceId().toString());
        append(r.tenantId(), "USER", actorId, actorName, RECORD_LOWERED_ACTION, "RECORD_SENSITIVITY",
                stored.recordLevelId().toString(), now, correlationId, AuditOutcome.SUCCESS, details);
    }

    private static CodedRefusal.Conflict noLongerApplies() {
        return new CodedRefusal.Conflict(SdvErrorCode.APR_011,
                "This lowering no longer applies: the level has changed since it was asked for, or the document is gone. "
                        + "Decline it.");
    }

    private static CodedRefusal.Conflict redactionNoLongerApplies() {
        return new CodedRefusal.Conflict(SdvErrorCode.APR_017,
                "This redaction no longer applies: the document has changed since it was asked for, or isn't available. Decline it.");
    }

    /** A refused decision is audited on its own (the decision itself was rolled back). Never stops the refusal. */
    private void refused(UUID tenantId, String actorId, String actorName, UUID requestId, Decision decision,
                         CodedRefusal refusal, String correlationId) {
        try {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("accessRequestId", requestId.toString());
            details.put("decision", decision.name());
            details.put("code", refusal.errorCode().code());
            append(tenantId, "USER", actorId, actorName, DECISION_REFUSED_ACTION, "ACCESS_REQUEST", requestId.toString(),
                    clock.instant(), correlationId, AuditOutcome.DENIED, details);
        } catch (RuntimeException ignored) {
            // The refusal stands even when the audit store is unavailable.
        }
    }

    /**
     * Task 0037 (owner answer 2 to report 0036): the decision changed no pending request, because another Business
     * Admin decided it at the same moment. A refusal, not an internal fault: 409 SDV-APR-008, audited like the others.
     */
    private static void stillWaiting(boolean changed) {
        if (!changed) throw new CodedRefusal.Conflict(SdvErrorCode.APR_008, DECIDED_BY_SOMEONE_ELSE);
    }

    static final String DECIDED_BY_SOMEONE_ELSE = "Someone else already decided this request.";

    // ------------------------------------------------------------------------------------------------ helpers

    private static final String NO_DOCUMENT = "No document has this reference.";
    private static final String NO_REQUEST = "No request has this reference.";

    static String targetType(AccessRequest r) {
        return r.kind().scope() == AccessRequestKind.Scope.DOCUMENT ? "DOCUMENT" : "RECORD";
    }

    /** A document request names the document; a record request names the record. */
    static String targetId(AccessRequest r) {
        return r.kind().scope() == AccessRequestKind.Scope.DOCUMENT ? r.documentId().toString() : r.recordId().toString();
    }

    private void append(UUID tenantId, String actorType, String actorId, String actorName, String action,
                        String targetType, String targetId, Instant at, String correlationId, AuditOutcome outcome,
                        Map<String, Object> details) {
        String safe;
        try {
            safe = json.writeValueAsString(details);
        } catch (JacksonException ex) {
            throw InternalCheckFailed.auditNotWritten("The request could not be audited, so nothing was changed.", ex);
        }
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, actorType, actorId, action, targetType, targetId, at,
                correlationId, outcome, safe, blankToNull(actorName)));
    }

    private static String statusWords(AccessRequestStatus status) {
        return switch (status) {
            case APPROVED -> "was approved";
            case DECLINED -> "was declined";
            case USED -> "was approved and used";
            case EXPIRED -> "has expired";
            case PENDING -> "is waiting";
        };
    }

    static AccessRequestKind kind(String text) {
        if (text != null) {
            for (AccessRequestKind kind : AccessRequestKind.values()) {
                if (kind.name().equals(text)) return kind;
            }
        }
        throw new CodedRefusal.BadRequest(SdvErrorCode.APR_012,
                "The request kind must be one of PRINT, DOWNLOAD, LOWER_LEVEL, LOWER_RECORD_LEVEL, REDACT_HELD, RELEASE_HOLD (exactly, in capitals).");
    }

    private static Set<AccessRequestKind> kinds(String text) {
        if (text == null || text.isBlank()) return EnumSet.allOf(AccessRequestKind.class);
        Set<AccessRequestKind> kinds = EnumSet.noneOf(AccessRequestKind.class);
        for (String part : text.split(",")) kinds.add(kind(part.strip()));
        return kinds;
    }

    private static Decision decision(String text) {
        if (text != null) {
            for (Decision d : Decision.values()) {
                if (d.name().equals(text)) return d;
            }
        }
        throw new CodedRefusal.BadRequest(SdvErrorCode.APR_010, "The decision must be APPROVE or DECLINE.");
    }

    public static String reasonOf(String reason, SdvErrorCode code) {
        String value = reason == null ? "" : reason.strip();
        if (value.length() < REASON_MIN || value.length() > REASON_MAX) {
            throw new CodedRefusal.BadRequest(code, "Give a reason of " + REASON_MIN + " to " + REASON_MAX + " characters.");
        }
        return value;
    }

    public static UUID referenceOf(String reference, SdvErrorCode code, String message) {
        if (reference == null) throw new CodedRefusal.NotFound(code, message);
        String value = reference.strip();
        try {
            UUID id = UUID.fromString(value);
            // UUID.fromString accepts short forms such as "1-1-1-1-1"; only the canonical form is a reference.
            if (!id.toString().equalsIgnoreCase(value)) throw new CodedRefusal.NotFound(code, message);
            return id;
        } catch (IllegalArgumentException ex) {
            throw new CodedRefusal.NotFound(code, message);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static void requireTenant(UUID tenantId) {
        if (tenantId == null) throw new InternalCheckFailed("tenantId is required.");
    }

    private static void requireActor(String actorId) {
        if (actorId == null || actorId.isBlank()) throw new InternalCheckFailed("actorId is required.");
    }

    // -------------------------------------------------------------------------------------------------- views

    /**
     * A request as its requester sees it. Task 0030 (0.3): sourceId, primaryIdentifier and primaryIdentifierLabel name
     * the record (the document's record, or the whole record asked about); null when it can't be found, and in the
     * answer to a new request. Task 0114b: declineReason is the Business Admin's reason when it was declined.
     */
    public record RequestView(
            UUID requestId,
            AccessRequestKind kind,
            AccessRequestKind.Scope scope,
            AccessRequestStatus status,
            UUID documentId,
            SensitivityLevel requestedLevel,
            String reason,
            Instant requestedAt,
            Instant decidedAt,
            Instant expiresAt,
            Instant usedAt,
            UUID sourceId,
            String primaryIdentifier,
            String primaryIdentifierLabel,
            String declineReason) {
        static RequestView of(AccessRequest r) {
            return of(r, null, null, null);
        }

        static RequestView of(AccessRequest r, UUID sourceId, String identifier, String label) {
            return new RequestView(r.requestId(), r.kind(), r.kind().scope(), r.status(), r.documentId(),
                    r.requestedLevel(), r.reason(), r.requestedAt(), r.decidedAt(), r.expiresAt(), r.usedAt(),
                    sourceId, identifier, label, r.declineReason());
        }
    }

    /** "Document 2 of 6". */
    public record Position(int index, int of) { }

    /**
     * A waiting request as the Business Admin sees it, and nothing more: no title, file name, other case fields or
     * content. receivedAt and pageCount are the document's (document requests); documentCount is the record's
     * (whole-record requests). level is the document's effective level, or the record's level. documentId is for
     * support only: the screen doesn't show it.
     * <p>Task 0029 (0.5), so an approver isn't misled by a lowering: ownLevel is the document's own level and
     * recordLevel its record's level (null when the record has none). For a document lowering, levelAfter is the
     * effective level once approved, and accessUnchanged is true when that is still the level now: the record keeps
     * the document where it is, so who can open it won't change. For a whole-record request recordLevel is the
     * record's level and the other three are null. All four are null when they can't be worked out.
     */
    public record PendingRequestView(
            UUID requestId,
            AccessRequestKind kind,
            AccessRequestKind.Scope scope,
            String primaryIdentifier,
            String primaryIdentifierLabel,
            Instant receivedAt,
            Integer pageCount,
            Integer documentCount,
            Position position,
            SensitivityLevel level,
            SensitivityLevel requestedLevel,
            String requester,
            String reason,
            Instant requestedAt,
            UUID documentId,
            SensitivityLevel ownLevel,
            SensitivityLevel recordLevel,
            SensitivityLevel levelAfter,
            Boolean accessUnchanged,
            RequesterHistory requesterLast30Days) {
        PendingRequestView withHistory(RequesterHistory history) {
            return new PendingRequestView(requestId, kind, scope, primaryIdentifier, primaryIdentifierLabel, receivedAt,
                    pageCount, documentCount, position, level, requestedLevel, requester, reason, requestedAt, documentId,
                    ownLevel, recordLevel, levelAfter, accessUnchanged, history);
        }

        static PendingRequestView of(AccessRequest r, String identifier, String label, Instant receivedAt, Integer pages,
                                     Integer documentCount, Position position, SensitivityLevel level, Levels levels) {
            return new PendingRequestView(r.requestId(), r.kind(), r.kind().scope(), identifier, label, receivedAt, pages,
                    documentCount, position, level, r.requestedLevel(), r.requesterShown(), r.reason(), r.requestedAt(),
                    r.documentId(), levels.own(), levels.record(), levels.after(), levels.accessUnchanged(), null);
        }
    }

    /** Task 0029 (0.5): the levels behind a waiting request (see {@link PendingRequestView}). */
    record Levels(SensitivityLevel own, SensitivityLevel record, SensitivityLevel after, Boolean accessUnchanged) {
        static final Levels UNKNOWN = new Levels(null, null, null, null);

        static Levels ofDocument(AccessRequest r, SensitivityLevel own, SensitivityLevel record, SensitivityLevel effective) {
            if (r.kind() != AccessRequestKind.LOWER_LEVEL || r.requestedLevel() == null || effective == null) {
                return new Levels(own, record, null, null);
            }
            SensitivityLevel after = SensitivityLevel.effective(r.requestedLevel(), record);
            return new Levels(own, record, after, after == effective);
        }
    }

    public record PendingGroup(String primaryIdentifier, String primaryIdentifierLabel, List<PendingRequestView> requests) { }

    /**
     * pendingExpiryDays (task 0031, 0.3): how long a request may wait undecided in this tenant. grantHours (task 0114):
     * how long an approved print or download may be used.
     */
    public record PendingList(List<PendingGroup> groups, int requestCount, long pendingExpiryDays, long grantHours) { }

    /**
     * Task 0114: one requester's requests of the last 30 days, the waiting one included. asked counts them all;
     * approved counts approved and used ones; declined and expired the rest that ended so. Counts only.
     */
    public record RequesterHistory(int asked, int approved, int declined, int expired) {
        static final RequesterHistory NONE = new RequesterHistory(0, 0, 0, 0);

        static RequesterHistory of(AccessRequestStatus status, int count) {
            return switch (status) {
                case APPROVED, USED -> new RequesterHistory(count, count, 0, 0);
                case DECLINED -> new RequesterHistory(count, 0, count, 0);
                case EXPIRED -> new RequesterHistory(count, 0, 0, count);
                case PENDING -> new RequesterHistory(count, 0, 0, 0);
            };
        }

        RequesterHistory plus(RequesterHistory o) {
            return new RequesterHistory(asked + o.asked, approved + o.approved, declined + o.declined, expired + o.expired);
        }
    }

    /**
     * Task 0031 (0.2): one decision as "Decided recently" shows it. decidedBy is the deciding Business Admin's name,
     * or their sign-in subject when none was known. requestedLevel is the level a lowering asked for (null otherwise).
     * The primary identifier and its label are null when the record can't be found any more.
     */
    public record DecidedView(UUID requestId, AccessRequestKind kind, AccessRequestKind.Scope scope,
                              SensitivityLevel requestedLevel, String primaryIdentifier, String primaryIdentifierLabel,
                              Decision decision, String decidedBy, Instant decidedAt) { }

    public record DecisionView(UUID requestId, AccessRequestStatus status, Instant grantExpiresAt) { }

    /** outcome: APPROVED, DECLINED, REFUSED (with its code) or FAILED. */
    public record BulkItem(String requestId, String outcome, String code, String message) { }

    public record BulkResult(List<BulkItem> results, int decided, int notDecided) { }
}
