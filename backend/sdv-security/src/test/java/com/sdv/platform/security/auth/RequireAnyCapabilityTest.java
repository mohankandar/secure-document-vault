package com.sdv.platform.security.auth;

import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.application.port.SupportSessionGate;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.SdvRole;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0131 (#40): the licence view lets an IT Admin or a Business Admin in, through the one capability check every
 * other screen uses, and a refusal is audited once, naming both rules (before: only VIEW_RESTRICTIONS).
 */
class RequireAnyCapabilityTest {
    private static final UUID ENTITY = UUID.randomUUID();

    private final List<AuditEvent> denied = new ArrayList<>();
    private final SupportSessionGate noSessions = new SupportSessionGate() {
        @Override public boolean open(UUID tenantId) { return false; }
        @Override public void used(UUID tenantId, String subject, String capability) { }
    };
    private final RoleCapabilityPolicyPort policy = new RoleCapabilityPolicyPort() {
        @Override public Map<String, Boolean> findOverrides(UUID tenantId, String roleName) { return Map.of(); }
        @Override public void replaceOverrides(UUID tenantId, String roleName, Map<String, Boolean> states, String by) { }
    };
    private final AuthorizationService authorization = new AuthorizationService(denied::add, new CapabilityPolicyService(policy, noSessions));

    private static SdvPrincipal person(SdvRole role) {
        return new SdvPrincipal(ENTITY, "someone", Set.of(role));
    }

    @Test
    void eitherCapabilityIsEnoughAndNothingIsAudited() {
        authorization.requireAny(person(SdvRole.IT_ADMIN), Capability.CONFIGURE_TENANT_AUTH, Capability.VIEW_RESTRICTIONS);
        authorization.requireAny(person(SdvRole.BUSINESS_ADMIN), Capability.CONFIGURE_TENANT_AUTH, Capability.VIEW_RESTRICTIONS);
        assertTrue(denied.isEmpty());
    }

    @Test
    void aRefusalIsAuditedOnceNamingBothRules() {
        CapabilityDenied refused = assertThrows(CapabilityDenied.class, () ->
                authorization.requireAny(person(SdvRole.BUSINESS_USER), Capability.CONFIGURE_TENANT_AUTH, Capability.VIEW_RESTRICTIONS));

        assertEquals(1, denied.size());
        assertEquals("AUTHORIZATION_DENIED", denied.get(0).action());
        assertEquals("{\"capability\":\"CONFIGURE_TENANT_AUTH\",\"anyOf\":[\"CONFIGURE_TENANT_AUTH\",\"VIEW_RESTRICTIONS\"]}", denied.get(0).safeDetailsJson());
        assertEquals("Your role doesn't include changing the sign-in settings or seeing the Restrictions page. Ask someone who has it.", refused.getMessage());
    }

    @Test
    void aSingleCapabilityIsAuditedAsBefore() {
        assertThrows(CapabilityDenied.class, () -> authorization.require(person(SdvRole.BUSINESS_USER), Capability.VIEW_RESTRICTIONS));
        assertEquals("{\"capability\":\"VIEW_RESTRICTIONS\"}", denied.get(0).safeDetailsJson());
    }
}
