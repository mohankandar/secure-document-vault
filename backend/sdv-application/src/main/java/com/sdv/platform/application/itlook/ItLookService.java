package com.sdv.platform.application.itlook;

import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.ItLookRepository;
import com.sdv.platform.application.port.ItLookRepository.Grant;
import com.sdv.platform.application.port.RoleHolderRepository;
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
import tools.jackson.databind.node.ObjectNode;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Task 0110b (docs/product/ROLES-AND-ACCESS.md section 6, "Let IT look"). Someone who can open a document lets one
 * named IT Admin read it, read-only, for 15, 30 or 60 minutes, with a ticket reference or reason.
 * <ul>
 *   <li>Only someone who can open the document grants it (the document's own access check, audited when refused).</li>
 *   <li>Never Highly Confidential: checked at the grant and at every opening (a level can rise meanwhile).</li>
 *   <li>IT can't grant itself: the granter holds no IT Admin role and isn't the receiver; the receiver must have signed
 *   in to this entity as an IT Admin ({@code role_holders}).</li>
 *   <li>Ends by itself; the granter can end it early.</li>
 *   <li>Audited: {@value #GRANTED_ACTION}, {@value #OPENED_ACTION}, {@value #ENDED_ACTION} (by the granter or by time),
 *   {@value #REFUSED_ACTION}. The sealed audit reports carry them like every other event.</li>
 * </ul>
 * The IT Admin's read-only view (pages only: no download, print, tags, comments, redaction or level) is served by
 * {@code ItLookController} through the viewer with {@link Opening#clearance()}.
 */
@Service
public class ItLookService {
    public static final String GRANTED_ACTION = "IT_LOOK_GRANTED";
    public static final String OPENED_ACTION = "IT_LOOK_OPENED";
    public static final String ENDED_ACTION = "IT_LOOK_ENDED";
    public static final String REFUSED_ACTION = "IT_LOOK_REFUSED";
    public static final Set<Integer> MINUTES = Set.of(15, 30, 60);
    public static final String IT_ADMIN = "IT_ADMIN";
    static final Pattern USER_ID = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$");
    static final Duration LISTED = Duration.ofDays(30);
    static final int LIST_LIMIT = 100;
    static final int SWEEP = 100;

    private final ItLookRepository grants;
    private final DocumentIntakeRepository documents;
    private final DocumentAccessGuard guard;
    private final RoleHolderRepository roleHolders;
    private final AuditEventPort audit;
    private final TransactionTemplate transactions;
    private final Clock clock;

    @Autowired
    public ItLookService(ItLookRepository grants, DocumentIntakeRepository documents, DocumentAccessGuard guard,
                         RoleHolderRepository roleHolders, AuditEventPort audit, PlatformTransactionManager transactionManager) {
        this(grants, documents, guard, roleHolders, audit, transactionManager, Clock.systemUTC());
    }

    public ItLookService(ItLookRepository grants, DocumentIntakeRepository documents, DocumentAccessGuard guard,
                         RoleHolderRepository roleHolders, AuditEventPort audit, PlatformTransactionManager transactionManager,
                         Clock clock) {
        this.grants = Objects.requireNonNull(grants, "grants");
        this.documents = Objects.requireNonNull(documents, "documents");
        this.guard = Objects.requireNonNull(guard, "guard");
        this.roleHolders = Objects.requireNonNull(roleHolders, "roleHolders");
        this.audit = Objects.requireNonNull(audit, "audit");
        this.transactions = new TransactionTemplate(Objects.requireNonNull(transactionManager, "transactionManager"));
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /** The person asking: their clearance (from their capabilities) and whether they hold the IT Admin role. */
    public record Granter(String actorId, String actorName, Clearance clearance, boolean itAdmin) { }

    public record GrantView(UUID grantId, UUID documentId, String grantedBy, String grantedByName, String grantedTo,
                            String reason, int minutes, Instant grantedAt, Instant expiresAt, Instant firstOpenedAt,
                            Instant endedAt, String endReason, boolean open) {
        static GrantView of(Grant g, Instant now) {
            return new GrantView(g.grantId(), g.documentId(), g.grantedBy(), g.grantedByName(), g.grantedTo(), g.reason(),
                    g.minutes(), g.grantedAt(), g.expiresAt(), g.firstOpenedAt(), g.endedAt(), g.endReason(), g.openAt(now));
        }
    }

    /** What the IT Admin may read through one grant: the document and the clearance for exactly its level. */
    public record Opening(Grant grant, Clearance clearance) { }

    public GrantView grant(UUID tenantId, Granter granter, String documentId, String itAdminId, Integer minutes,
                           String reason, String correlationId) {
        String why = reason == null ? "" : reason.trim();
        String to = itAdminId == null ? "" : itAdminId.trim();
        if (minutes == null || !MINUTES.contains(minutes) || why.length() < 3 || why.length() > 200 || !USER_ID.matcher(to).matches()) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.ITL_001,
                    "Choose 15, 30 or 60 minutes, write the ticket reference or reason (3 to 200 characters) and name the IT Admin.");
        }
        UUID docId = documentId(documentId);
        Document document = documents.findDocumentByIdForTenant(tenantId, docId)
                .filter(d -> d.status() == DocumentStatus.AVAILABLE)
                .orElseThrow(() -> new java.util.NoSuchElementException("Document not found."));
        // Only someone who can open it: the document's own check (quarantine, level), audited when refused.
        SensitivityLevel level = guard.requireOpenable(document, granter.clearance(), DocumentAccessGuard.Attempt.OPEN,
                granter.actorId(), correlationId);
        Instant now = clock.instant();
        if (level == SensitivityLevel.HIGHLY_CONFIDENTIAL) {
            refused(tenantId, granter.actorId(), docId, null, SdvErrorCode.ITL_002, level, now, correlationId);
            throw new CodedRefusal.Forbidden(SdvErrorCode.ITL_002, "\"Let IT look\" is never given for a Highly Confidential document.");
        }
        if (granter.itAdmin() || to.equals(granter.actorId()) || !roleHolders.roles(tenantId, to).contains(IT_ADMIN)) {
            refused(tenantId, granter.actorId(), docId, null, SdvErrorCode.ITL_003, level, now, correlationId);
            throw new CodedRefusal.Forbidden(SdvErrorCode.ITL_003,
                    "Name an IT Admin who has signed in to this entity. An IT Admin can't give themselves a look.");
        }
        return transactions.execute(status -> {
            if (grants.findOpen(tenantId, docId, to, now).isPresent()) {
                throw new CodedRefusal.Conflict(SdvErrorCode.ITL_005, "This IT Admin can already look at this document.");
            }
            Grant g = new Grant(UUID.randomUUID(), tenantId, docId, granter.actorId(), granter.actorName(), to, why, minutes,
                    now, now.plus(Duration.ofMinutes(minutes)), null, null, null, null);
            grants.insert(g);
            ObjectNode d = details(g);
            d.put("level", level.name());
            d.put("minutes", minutes);
            d.put("expiresAt", g.expiresAt().toString());
            d.put("ticket", why);
            append(tenantId, "USER", granter.actorId(), GRANTED_ACTION, docId, AuditOutcome.SUCCESS, now, correlationId, d);
            return GrantView.of(g, now);
        });
    }

    /** The granter ends their own open grant now. */
    public GrantView end(UUID tenantId, String grantId, String actorId, String correlationId) {
        UUID id = grantId(grantId);
        Instant now = clock.instant();
        return transactions.execute(status -> {
            Grant g = grants.find(tenantId, id).filter(found -> found.grantedBy().equals(actorId) && found.openAt(now))
                    .orElseThrow(ItLookService::noSuchLook);
            if (!grants.end(tenantId, id, actorId, "ENDED_BY_GRANTER", now)) throw noSuchLook();
            ObjectNode d = details(g);
            d.put("endReason", "ENDED_BY_GRANTER");
            append(tenantId, "USER", actorId, ENDED_ACTION, g.documentId(), AuditOutcome.SUCCESS, now, correlationId, d);
            return GrantView.of(new Grant(g.grantId(), g.tenantId(), g.documentId(), g.grantedBy(), g.grantedByName(),
                    g.grantedTo(), g.reason(), g.minutes(), g.grantedAt(), g.expiresAt(), g.firstOpenedAt(), now, actorId,
                    "ENDED_BY_GRANTER"), now);
        });
    }

    /** Grants this person gave in the last 30 days, newest first. */
    public List<GrantView> grantedBy(UUID tenantId, String actorId) {
        Instant now = clock.instant();
        return grants.grantedBy(tenantId, actorId, now.minus(LISTED), LIST_LIMIT).stream().map(g -> GrantView.of(g, now)).toList();
    }

    /** Grants given to this IT Admin in the last 30 days, newest first (IT › Status). */
    public List<GrantView> grantedTo(UUID tenantId, String itAdminId) {
        Instant now = clock.instant();
        return grants.grantedTo(tenantId, itAdminId, now.minus(LISTED), LIST_LIMIT).stream().map(g -> GrantView.of(g, now)).toList();
    }

    /**
     * The IT Admin opens the document of their grant. Checks the grant (theirs, open) and the level now (never Highly
     * Confidential); records the opening ({@value #OPENED_ACTION}). {@code audited}: false for the page requests of an
     * opening (the viewer records each page itself).
     */
    public Opening open(UUID tenantId, String grantId, String itAdminId, boolean audited, String correlationId) {
        UUID id = grantId(grantId);
        Instant now = clock.instant();
        Grant g = grants.find(tenantId, id).filter(found -> found.grantedTo().equals(itAdminId) && found.openAt(now))
                .orElseThrow(ItLookService::noSuchLook);
        Document document = documents.findDocumentByIdForTenant(tenantId, g.documentId())
                .filter(d -> d.status() == DocumentStatus.AVAILABLE)
                .orElseThrow(ItLookService::noSuchLook);
        SensitivityLevel level = guard.effectiveLevel(document);
        if (level == null || level == SensitivityLevel.HIGHLY_CONFIDENTIAL) {
            refused(tenantId, itAdminId, g.documentId(), g.grantId(), SdvErrorCode.ITL_002, SensitivityLevel.HIGHLY_CONFIDENTIAL, now, correlationId);
            throw new CodedRefusal.Forbidden(SdvErrorCode.ITL_002, "\"Let IT look\" is never given for a Highly Confidential document.");
        }
        Clearance clearance = new Clearance(level == SensitivityLevel.CONFIDENTIAL, false, List.of(IT_ADMIN), false);
        if (audited) {
            transactions.executeWithoutResult(status -> {
                grants.markOpened(tenantId, g.grantId(), now);
                ObjectNode d = details(g);
                d.put("level", level.name());
                append(tenantId, "USER", itAdminId, OPENED_ACTION, g.documentId(), AuditOutcome.SUCCESS, now, correlationId, d);
            });
        }
        return new Opening(g, clearance);
    }

    /** Ends grants past their end time, each with its audit event (background, every entity). */
    public int expireDue(String correlationId) {
        Instant now = clock.instant();
        Integer count = transactions.execute(status -> {
            int n = 0;
            for (Grant g : grants.due(now, SWEEP)) {
                if (!grants.end(g.tenantId(), g.grantId(), null, "EXPIRED", now)) continue;
                ObjectNode d = details(g);
                d.put("endReason", "EXPIRED");
                append(g.tenantId(), "SYSTEM", "vero", ENDED_ACTION, g.documentId(), AuditOutcome.SUCCESS, now, correlationId, d);
                n++;
            }
            return n;
        });
        return count == null ? 0 : count;
    }

    private void refused(UUID tenantId, String actorId, UUID documentId, UUID grantId, SdvErrorCode code,
                         SensitivityLevel level, Instant now, String correlationId) {
        try {
            ObjectNode d = VeroJson.mapper().createObjectNode();
            if (grantId != null) d.put("grantId", grantId.toString());
            d.put("code", code.code());
            d.put("level", level.name());
            append(tenantId, "USER", actorId, REFUSED_ACTION, documentId, AuditOutcome.DENIED, now, correlationId, d);
        } catch (RuntimeException ignored) {
            // The refusal stands even when the audit store is down.
        }
    }

    private static ObjectNode details(Grant g) {
        ObjectNode d = VeroJson.mapper().createObjectNode();
        d.put("grantId", g.grantId().toString());
        d.put("grantedBy", g.grantedBy());
        d.put("grantedTo", g.grantedTo());
        return d;
    }

    private void append(UUID tenantId, String actorType, String actorId, String action, UUID documentId,
                        AuditOutcome outcome, Instant at, String correlationId, ObjectNode details) {
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, actorType, actorId, action, "DOCUMENT",
                documentId.toString(), at, correlationId, outcome, details.toString()));
    }

    private static CodedRefusal.NotFound noSuchLook() {
        return new CodedRefusal.NotFound(SdvErrorCode.ITL_004, "This look has ended or isn't yours. Ask for it again.");
    }

    private static UUID grantId(String id) {
        try {
            return UUID.fromString(id);
        } catch (RuntimeException ex) {
            throw noSuchLook();
        }
    }

    private static UUID documentId(String id) {
        try {
            return UUID.fromString(id);
        } catch (RuntimeException ex) {
            throw new java.util.NoSuchElementException("Document not found.");
        }
    }
}
