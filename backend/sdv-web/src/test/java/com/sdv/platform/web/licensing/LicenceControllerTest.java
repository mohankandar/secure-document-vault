package com.sdv.platform.web.licensing;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.CapabilityDenied;
import com.sdv.platform.security.auth.CapabilityPolicyService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Task 0132 (an open point since 0105): the licence view and the usage file check who is asking before they read
 * anything. The view: IT Admin or Business Admin (task 0131: one refusal naming both). The usage file: IT Admin only.
 */
class LicenceControllerTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private final List<AuditEvent> audited = new ArrayList<>();
    private final com.documentplatform.licensing.LicenceService licence = mock(com.documentplatform.licensing.LicenceService.class);
    private final UsageExports exports = mock(UsageExports.class);
    private final LicenceController controller;

    LicenceControllerTest() {
        RoleCapabilityPolicyPort overrides = mock(RoleCapabilityPolicyPort.class);
        when(overrides.findOverrides(any(), anyString())).thenReturn(Map.of());
        AuditEventPort audit = audited::add;
        controller = new LicenceController(new SecurityContextFacade(), new AuthorizationService(audit, new CapabilityPolicyService(overrides)),
                licence, mock(com.sdv.platform.persistence.identity.PlatformIdentityReads.class), exports);
    }

    private static void signIn(SdvRole role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new SdvPrincipal(ENTITY, "someone", Set.of(role)), null, List.of()));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void aBusinessUserSeesNoLicenceAndTheRefusalNamesBothRules() {
        signIn(SdvRole.BUSINESS_USER);
        assertThrows(CapabilityDenied.class, controller::licence);
        assertEquals(1, audited.size());
        assertTrue(audited.get(0).safeDetailsJson().contains("\"anyOf\":[\"CONFIGURE_TENANT_AUTH\",\"VIEW_RESTRICTIONS\"]"), audited.get(0).safeDetailsJson());
        verifyNoInteractions(licence, exports);
    }

    @Test
    void onlyAnItAdminGetsTheUsageFile() {
        signIn(SdvRole.BUSINESS_ADMIN);
        CapabilityDenied refused = assertThrows(CapabilityDenied.class, () -> controller.export(false));
        assertEquals("CONFIGURE_TENANT_AUTH", refused.capability().name());
        verifyNoInteractions(licence, exports);
    }
}
