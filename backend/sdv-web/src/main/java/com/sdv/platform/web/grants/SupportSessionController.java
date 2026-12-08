package com.sdv.platform.web.grants;

import com.sdv.platform.application.support.SupportSessionService;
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
 * it (CONFIGURE_TENANT_AUTH, the IT Admin's own capability); Platform Operations reads only whether one is open.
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
        return sessions.end(p.tenantId(), sessionId, p.subject(), p.displayName(), correlationId());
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
