package com.sdv.platform.security.auth;

import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.application.port.SupportSessionGate;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.SdvRole;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0110b, ROLES-AND-ACCESS.md section 6: Platform Operations has its access in an entity only while that entity's
 * IT Admin has a support session open, and every use inside one is recorded in the entity's trail.
 */
class SupportSessionCapabilityTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private final Set<UUID> openIn = new HashSet<>();
    private final List<String> uses = new ArrayList<>();
    private final List<AuditEvent> denied = new ArrayList<>();
    private final SupportSessionGate gate = new SupportSessionGate() {
        @Override public boolean open(UUID tenantId) { return openIn.contains(tenantId); }
        @Override public void used(UUID tenantId, String subject, String capability) {
            uses.add(tenantId + "|" + subject + "|" + capability);
        }
    };
    private final RoleCapabilityPolicyPort noOverrides = new RoleCapabilityPolicyPort() {
        @Override public Map<String, Boolean> findOverrides(UUID tenantId, String roleName) { return Map.of(); }
        @Override public void replaceOverrides(UUID tenantId, String roleName, Map<String, Boolean> states, String by) { }
    };
    private final CapabilityPolicyService capabilities = new CapabilityPolicyService(noOverrides, gate);
    private final AuthorizationService authorization = new AuthorizationService(denied::add, capabilities);

    private static SdvPrincipal person(UUID entity, String subject, SdvRole... roles) {
        return new SdvPrincipal(entity, subject, Set.of(roles));
    }

    @Test
    void withoutASessionPlatformOperationsHasNothingInTheEntity() {
        SdvPrincipal po = person(ENTITY, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN);

        assertTrue(capabilities.effectiveCapabilities(ENTITY, SdvRole.PLATFORM_OPERATIONS_ADMIN).isEmpty());
        assertFalse(authorization.has(po, Capability.VIEW_TECHNICAL_FAILURES));
        assertThrows(RuntimeException.class, () -> authorization.require(po, Capability.VIEW_TECHNICAL_FAILURES));
        assertTrue(uses.isEmpty());
    }

    @Test
    void insideASessionPlatformOperationsHasItsCapabilitiesThereOnlyAndEachUseIsRecorded() {
        openIn.add(ENTITY);
        SdvPrincipal po = person(ENTITY, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN);
        SdvPrincipal elsewhere = person(OTHER, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN);

        authorization.require(po, Capability.VIEW_TECHNICAL_FAILURES);

        assertEquals(List.of(ENTITY + "|po.max|VIEW_TECHNICAL_FAILURES"), uses);
        assertFalse(authorization.has(elsewhere, Capability.VIEW_TECHNICAL_FAILURES));
        // Never content, even inside a session.
        assertFalse(authorization.has(po, Capability.VIEW_PDF));
        assertFalse(authorization.has(po, Capability.VIEW_CONFIDENTIAL));
    }

    @Test
    void theEndOfTheSessionTakesTheAccessAwayAtOnce() {
        openIn.add(ENTITY);
        SdvPrincipal po = person(ENTITY, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN);
        assertTrue(authorization.has(po, Capability.VIEW_TECHNICAL_FAILURES));

        openIn.remove(ENTITY);

        assertFalse(authorization.has(po, Capability.VIEW_TECHNICAL_FAILURES));
    }

    @Test
    void theItAdminsOwnAccessIsNotAUseOfASessionAndNeedsNone() {
        SdvPrincipal it = person(ENTITY, "it.anna", SdvRole.IT_ADMIN);

        authorization.require(it, Capability.VIEW_TECHNICAL_FAILURES);

        assertTrue(uses.isEmpty());
        assertFalse(capabilities.onlyThroughSupportSession(it, Capability.VIEW_TECHNICAL_FAILURES));
    }

    /**
     * Task 0118 (Q-14 B): inside a session Platform Operations may end it (the check is VIEW_TECHNICAL_FAILURES, through
     * the gate), but granting, extending and the IT Admin's end need CONFIGURE_TENANT_AUTH, which it never holds.
     */
    @Test
    void platformOperationsNeverHoldsTheItAdminsSessionCapabilityEvenInsideASession() {
        openIn.add(ENTITY);
        SdvPrincipal po = person(ENTITY, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN);

        assertTrue(authorization.has(po, Capability.VIEW_TECHNICAL_FAILURES));
        assertFalse(authorization.has(po, Capability.CONFIGURE_TENANT_AUTH));
        assertThrows(CapabilityDenied.class, () -> authorization.require(po, Capability.CONFIGURE_TENANT_AUTH));
        assertEquals(1, denied.size());
        assertEquals("AUTHORIZATION_DENIED", denied.get(0).action());
    }

    @Test
    void withoutAGateTheServiceFailsClosedForPlatformOperations() {
        CapabilityPolicyService closed = new CapabilityPolicyService(noOverrides);
        assertTrue(closed.effectiveCapabilities(ENTITY, SdvRole.PLATFORM_OPERATIONS_ADMIN).isEmpty());
        assertFalse(closed.effectiveCapabilities(ENTITY, SdvRole.IT_ADMIN).isEmpty());
    }
}
