package com.sdv.platform.security.auth;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.security.Capability;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
public class AuthorizationService {
    private final AuditEventPort audit;
    private final CapabilityPolicyService capabilities;

    public AuthorizationService(AuditEventPort audit, CapabilityPolicyService capabilities) {
        this.audit = audit;
        this.capabilities = capabilities;
    }

    public void require(SdvPrincipal principal, Capability capability) {
        if (!capabilities.has(principal, capability)) {
            safeDeniedAudit(principal, List.of(capability));
            // Task 0038: SDV-ROL-006, with the action in plain words.
            throw new CapabilityDenied(capability);
        }
        // Task 0110b: Platform Operations acting inside a support session is recorded (SUPPORT_SESSION_USED).
        capabilities.recordSupportSessionUse(principal, capability);
    }

    /**
     * Task 0131 (#40): one of several capabilities is enough. A refusal is audited once, naming every one of them
     * ({@code anyOf}), so the trail shows the real rule and not only the last capability checked.
     */
    public void requireAny(SdvPrincipal principal, Capability first, Capability... others) {
        List<Capability> anyOf = Stream.concat(Stream.of(first), Stream.of(others)).toList();
        for (Capability capability : anyOf) {
            if (capabilities.has(principal, capability)) {
                capabilities.recordSupportSessionUse(principal, capability);
                return;
            }
        }
        safeDeniedAudit(principal, anyOf);
        throw new CapabilityDenied(anyOf);
    }

    /** Task 0029: whether the person holds the capability, without auditing a refusal (for "one of two" checks). */
    public boolean has(SdvPrincipal principal, Capability capability) {
        return capabilities.has(principal, capability);
    }

    /**
     * Task 0026: the sensitivity levels this person may open, from their effective capabilities. Nothing else in
     * the request (headers, parameters) can change it.
     */
    public com.sdv.platform.application.access.Clearance clearance(SdvPrincipal principal) {
        // Task 0033: the role names go with it, for the refusal's audit event only (attempts by role in the
        // Sensitivity report); they decide nothing.
        return new com.sdv.platform.application.access.Clearance(
                capabilities.has(principal, Capability.VIEW_CONFIDENTIAL),
                capabilities.has(principal, Capability.VIEW_HIGHLY_CONFIDENTIAL),
                principal.roles().stream().map(Enum::name).toList(),
                capabilities.has(principal, Capability.QUARANTINE_DOCUMENTS));
    }

    private void safeDeniedAudit(SdvPrincipal principal, List<Capability> anyOf) {
        Capability capability = anyOf.get(0);
        String details = "{\"capability\":\"" + capability.name() + "\""
                + (anyOf.size() > 1 ? ",\"anyOf\":" + anyOf.stream().map(c -> "\"" + c.name() + "\"").collect(Collectors.joining(",", "[", "]")) : "")
                + "}";
        try {
            audit.append(new AuditEvent(
                    UUID.randomUUID(), principal.tenantId(), "USER", principal.subject(),
                    "AUTHORIZATION_DENIED", "CAPABILITY", capability.name(), Instant.now(),
                    MDC.get("correlationId"), AuditOutcome.DENIED,
                    details));
        } catch (RuntimeException ignored) {
            // Authorization must still fail closed even when the audit store itself is unavailable.
        }
    }
}
