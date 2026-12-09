package com.sdv.platform.web.grants;

import com.sdv.platform.application.support.SupportSessionService;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Task 0110b: the support session (docs/product/ROLES-AND-ACCESS.md section 6). The entity's IT Admin grants and ends
 * it (CONFIGURE_TENANT_AUTH, the IT Admin's own capability); Platform Operations reads whether one is open and, task
 * 0118 (Q-14 B), why, and may end the entity's open session (the one it works in) early. It never grants or extends
 * one: those need CONFIGURE_TENANT_AUTH, which Platform Operations never holds.
 */
@RestController
public class SupportSessionController {
    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final SupportSessionService sessions;

    public SupportSessionController(SecurityContextFacade security, AuthorizationService authorization,
                                    SupportSessionService sessions) {
        this.security = security;
        this.authorization = authorization;
        this.sessions = sessions;
    }

    public record GrantRequest(Integer minutes, String reason) { }

    @GetMapping("/api/v1/admin/support-sessions")
    public List<SupportSessionService.SessionView> recent() {
        SdvPrincipal p = requireItAdmin();
        return sessions.recent(p.tenantId());
    }

    @PostMapping("/api/v1/admin/support-sessions")
    public ResponseEntity<SupportSessionService.SessionView> grant(@RequestBody(required = false) GrantRequest body) {
        SdvPrincipal p = requireItAdmin();
        GrantRequest r = body == null ? new GrantRequest(null, null) : body;
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(sessions.grant(p.tenantId(), p.subject(), p.displayName(), r.minutes(), r.reason(), correlationId()));
    }

    @PostMapping("/api/v1/admin/support-sessions/{sessionId}/end")
    public SupportSessionService.SessionView end(@PathVariable String sessionId) {
        SdvPrincipal p = requireItAdmin();
        return sessions.end(p.tenantId(), sessionId, p.subject(), p.displayName(), SupportSessionService.BY_IT_ADMIN,
                correlationId());
    }

    /**
     * Task 0118 (Q-14 B): Platform Operations ends the session it works in early. Only the PLATFORM_OPERATIONS_ADMIN
     * role (anyone else: SDV-SUP-003, as for a session that isn't theirs; the IT Admin uses its own address). The
     * capability check goes through the support-session gate, so it passes only while this entity's session is open
     * (else refused and audited, AUTHORIZATION_DENIED). The service then ends only the open session of this entity with
     * this reference (else SDV-SUP-003). Answers the entity's status after the end.
     */
    @PostMapping("/api/v1/support-session/{sessionId}/end")
    public SupportSessionService.Status endOwn(@PathVariable String sessionId) {
        SdvPrincipal p = security.requirePrincipal();
        if (!p.roles().contains(SdvRole.PLATFORM_OPERATIONS_ADMIN)) {
            throw new CodedRefusal.NotFound(SdvErrorCode.SUP_003,
                    "No open support session has this reference in this entity.", "not platform operations");
        }
        authorization.require(p, Capability.VIEW_TECHNICAL_FAILURES);
        sessions.end(p.tenantId(), sessionId, p.subject(), p.displayName(), SupportSessionService.BY_PLATFORM_OPERATIONS,
                correlationId());
        return sessions.status(p.tenantId());
    }

    /** Whether a support session is open in this entity: for Platform Operations (its session bar) and the IT Admin. */
    @GetMapping("/api/v1/support-session")
    public SupportSessionService.Status status() {
        SdvPrincipal p = security.requirePrincipal();
        if (!p.roles().contains(SdvRole.PLATFORM_OPERATIONS_ADMIN) && !authorization.has(p, Capability.CONFIGURE_TENANT_AUTH)) {
            authorization.require(p, Capability.CONFIGURE_TENANT_AUTH); // refused and audited
        }
        return sessions.status(p.tenantId());
    }

    private SdvPrincipal requireItAdmin() {
        SdvPrincipal p = security.requirePrincipal();
        authorization.require(p, Capability.CONFIGURE_TENANT_AUTH);
        return p;
    }

    private static String correlationId() {
        return MDC.get("correlationId");
    }
}
