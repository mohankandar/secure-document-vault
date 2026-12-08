package com.sdv.platform.application.support;

import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.SupportSessionGate;
import com.sdv.platform.application.port.SupportSessionRepository;
import com.sdv.platform.application.port.SupportSessionRepository.Session;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.node.ObjectNode;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Task 0110b (docs/product/ROLES-AND-ACCESS.md section 6, "support session"). The entity's IT Admin lets the
 * vendor's Platform Operations Admins in for at most 4 hours, with a reason; any IT Admin of the entity ends it early;
 * task 0118 (Q-14 B): Platform Operations may end the entity's open session (the one it works in) early too, never
 * start or extend one; it ends by itself. A session names only the entity, not a person, so "its own" session is the
 * entity's open one. While a session is open, PLATFORM_OPERATIONS_ADMIN's capabilities count in that entity (technical
 * view, problems, health, checks, audit list); outside one it has nothing there ({@link #open}, read by the capability
 * check). Granted, ended and every use are audited in the entity's trail.
 */
@Service
public class SupportSessionService implements SupportSessionGate {
    public static final String GRANTED_ACTION = "SUPPORT_SESSION_GRANTED";
    public static final String ENDED_ACTION = "SUPPORT_SESSION_ENDED";
    public static final String USED_ACTION = "SUPPORT_SESSION_USED";
    public static final int MAX_MINUTES = 240;
    static final int RECENT = 50;
    static final int SWEEP = 100;
    /** One use event per session, person and capability at most this often. */
    static final Duration USE_EVENT_EVERY = Duration.ofMinutes(1);
    static final int MAX_REMEMBERED_USES = 10_000;
    /** Task 0118: who ended a session early, by the role that let them ({@link #end}); in the audit's details. */
    public static final String BY_IT_ADMIN = "IT_ADMIN";
    public static final String BY_PLATFORM_OPERATIONS = "PLATFORM_OPERATIONS_ADMIN";
    /**
     * The stored end_reason of an early end, whoever ended it: changeset 055's check allows only ENDED_BY_IT and
     * EXPIRED (no schema change in task 0118). Who ended it is ended_by, and the audit's endReason and endedByRole.
     */
    static final String ENDED_EARLY_STORED = "ENDED_BY_IT";

    private final SupportSessionRepository sessions;
    private final AuditEventPort audit;
    private final TransactionTemplate transactions;
    private final Clock clock;
    private final Map<String, Instant> lastUse = new ConcurrentHashMap<>();

    @Autowired
    public SupportSessionService(SupportSessionRepository sessions, AuditEventPort audit,
                                 PlatformTransactionManager transactionManager) {
        this(sessions, audit, transactionManager, Clock.systemUTC());
    }

    public SupportSessionService(SupportSessionRepository sessions, AuditEventPort audit,
                                 PlatformTransactionManager transactionManager, Clock clock) {
        this.sessions = Objects.requireNonNull(sessions, "sessions");
        this.audit = Objects.requireNonNull(audit, "audit");
        this.transactions = new TransactionTemplate(Objects.requireNonNull(transactionManager, "transactionManager"));
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public record SessionView(UUID sessionId, String grantedBy, String grantedByName, String reason, Instant startedAt,
                              Instant expiresAt, Instant endedAt, String endedBy, String endedByName, String endReason,
                              boolean open) {
        static SessionView of(Session s, Instant now) {
            return new SessionView(s.sessionId(), s.grantedBy(), s.grantedByName(), s.reason(), s.startedAt(),
                    s.expiresAt(), s.endedAt(), s.endedBy(), s.endedByName(), s.endReason(), s.openAt(now));
        }
    }

    /**
     * What Platform Operations sees of the entity's session: the granter's name and, task 0118 (Q-14 B), the reason
     * the IT Admin gave, so the person in the session knows why they are there. No other names.
     */
    public record Status(boolean open, UUID sessionId, Instant expiresAt, String grantedByName, String reason) { }

    /** IT Admin grants a session (the caller checked the capability). One open session per entity. */
    public SessionView grant(UUID tenantId, String actorId, String actorName, Integer minutes, String reason,
                             String correlationId) {
        String why = reason == null ? "" : reason.trim();
        if (minutes == null || minutes < 1 || minutes > MAX_MINUTES || why.length() < 3 || why.length() > 500) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.SUP_001,
                    "Give a reason (3 to 500 characters) and a length of 1 to 240 minutes.");
        }
        Instant now = clock.instant();
        return transactions.execute(status -> {
            Optional<Session> unended = sessions.lockUnended(tenantId);
            if (unended.isPresent()) {
                Session s = unended.get();
                if (s.openAt(now)) {
                    throw new CodedRefusal.Conflict(SdvErrorCode.SUP_002,
                            "A support session is open for this entity already. End it first.", "session=" + s.sessionId());
                }
                endExpired(s, now, correlationId);
            }
            Session session = new Session(UUID.randomUUID(), tenantId, actorId, actorName, why, now,
                    now.plus(Duration.ofMinutes(minutes)), null, null, null, null);
            sessions.insert(session);
            ObjectNode d = VeroJson.mapper().createObjectNode();
            d.put("sessionId", session.sessionId().toString());
            d.put("minutes", minutes);
            d.put("expiresAt", session.expiresAt().toString());
            d.put("reason", why);
            append(tenantId, "USER", actorId, actorName, GRANTED_ACTION, session.sessionId(), now, correlationId, d);
            return SessionView.of(session, now);
        });
    }

    /**
     * Ends the entity's open session now (the caller checked who may): any IT Admin of the entity
     * ({@link #BY_IT_ADMIN}), or, task 0118, Platform Operations working in it ({@link #BY_PLATFORM_OPERATIONS}). Only
     * the open session of this entity, else SDV-SUP-003. Audited SUPPORT_SESSION_ENDED with who ended it and their role.
     */
    public SessionView end(UUID tenantId, String sessionId, String actorId, String actorName, String actorRole,
                           String correlationId) {
        String auditReason = switch (actorRole == null ? "" : actorRole) {
            case BY_IT_ADMIN -> "ENDED_BY_IT";
            case BY_PLATFORM_OPERATIONS -> "ENDED_BY_SUPPORT";
            default -> throw new IllegalArgumentException("Unknown role ending a support session."); // fail closed
        };
        UUID id = parse(sessionId);
        Instant now = clock.instant();
        return transactions.execute(status -> {
            Session s = sessions.lockUnended(tenantId).filter(found -> found.sessionId().equals(id) && found.openAt(now))
                    .orElseThrow(() -> new CodedRefusal.NotFound(SdvErrorCode.SUP_003,
                            "No open support session has this reference in this entity.", "session=" + sessionId));
            sessions.end(tenantId, s.sessionId(), actorId, actorName, ENDED_EARLY_STORED, now);
            ObjectNode d = VeroJson.mapper().createObjectNode();
            d.put("sessionId", s.sessionId().toString());
            d.put("endReason", auditReason);
            d.put("endedBy", actorId);
            d.put("endedByRole", actorRole);
            d.put("grantedBy", s.grantedBy());
            append(tenantId, "USER", actorId, actorName, ENDED_ACTION, s.sessionId(), now, correlationId, d);
            return SessionView.of(new Session(s.sessionId(), s.tenantId(), s.grantedBy(), s.grantedByName(), s.reason(),
                    s.startedAt(), s.expiresAt(), now, actorId, actorName, ENDED_EARLY_STORED), now);
        });
    }

    /** The entity's sessions, newest first (IT Admin). */
    public List<SessionView> recent(UUID tenantId) {
        Instant now = clock.instant();
        return sessions.recent(tenantId, RECENT).stream().map(s -> SessionView.of(s, now)).toList();
    }

    /** Platform Operations' view: is there an open session now, until when, granted by whom and why. */
    public Status status(UUID tenantId) {
        return sessions.findOpen(tenantId, clock.instant())
                .map(s -> new Status(true, s.sessionId(), s.expiresAt(), s.grantedByName(), s.reason()))
                .orElse(new Status(false, null, null, null, null));
    }

    @Override
    public boolean open(UUID tenantId) {
        if (tenantId == null) return false;
        try {
            return sessions.findOpen(tenantId, clock.instant()).isPresent();
        } catch (RuntimeException ex) {
            return false; // fail closed
        }
    }

    @Override
    public void used(UUID tenantId, String subject, String capability) {
        Instant now = clock.instant();
        try {
            Optional<Session> open = sessions.findOpen(tenantId, now);
            if (open.isEmpty()) return;
            String key = open.get().sessionId() + "|" + subject + "|" + capability;
            Instant last = lastUse.get(key);
            if (last != null && last.plus(USE_EVENT_EVERY).isAfter(now)) return;
            if (lastUse.size() >= MAX_REMEMBERED_USES) lastUse.clear();
            lastUse.put(key, now);
            ObjectNode d = VeroJson.mapper().createObjectNode();
            d.put("sessionId", open.get().sessionId().toString());
            d.put("capability", capability);
            append(tenantId, "USER", subject, null, USED_ACTION, open.get().sessionId(), now, null, d);
        } catch (RuntimeException ignored) {
            // The use was allowed by an open session; a failed record does not undo the check (as AUTHORIZATION_DENIED).
        }
    }

    /** Ends sessions past their end time, each with its audit event (background, every entity). */
    public int expireDue(String correlationId) {
        Instant now = clock.instant();
        Integer count = transactions.execute(status -> {
            int n = 0;
            for (Session s : sessions.due(now, SWEEP)) {
                if (endExpired(s, now, correlationId)) n++;
            }
            return n;
        });
        return count == null ? 0 : count;
    }

    private boolean endExpired(Session s, Instant now, String correlationId) {
        if (!sessions.end(s.tenantId(), s.sessionId(), null, null, "EXPIRED", now)) return false;
        ObjectNode d = VeroJson.mapper().createObjectNode();
        d.put("sessionId", s.sessionId().toString());
        d.put("endReason", "EXPIRED");
        d.put("grantedBy", s.grantedBy());
        append(s.tenantId(), "SYSTEM", "vero", null, ENDED_ACTION, s.sessionId(), now, correlationId, d);
        return true;
    }

    private static UUID parse(String id) {
        try {
            return UUID.fromString(id);
        } catch (RuntimeException ex) {
            throw new CodedRefusal.NotFound(SdvErrorCode.SUP_003, "No open support session has this reference in this entity.",
                    "session reference malformed");
        }
    }

    private void append(UUID tenantId, String actorType, String actorId, String actorName, String action, UUID sessionId,
                        Instant at, String correlationId, ObjectNode details) {
        // The actor's display name is added to every event by the session-named audit port (sdv-web).
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, actorType, actorId, action, "SUPPORT_SESSION",
                sessionId.toString(), at, correlationId, AuditOutcome.SUCCESS, details.toString()));
    }
}
