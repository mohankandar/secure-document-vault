package com.sdv.platform.web.audit;

import com.sdv.platform.application.audit.AuditIntegrityService;
import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.CapabilityDenied;
import com.sdv.platform.security.auth.CapabilityPolicyService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Task 0133: the audit integrity addresses with the real capability check. IT sees, checks and acknowledges; a
 * Business Admin does none of it; a person sees only their own entity's findings, and the state says FAILED only for them.
 */
class AuditIntegrityControllerTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private final List<AuditEvent> events = new ArrayList<>();
    private final RoleCapabilityPolicyPort noOverrides = new RoleCapabilityPolicyPort() {
        @Override public Map<String, Boolean> findOverrides(UUID tenantId, String roleName) { return Map.of(); }
        @Override public void replaceOverrides(UUID tenantId, String roleName, Map<String, Boolean> states, String by) { }
    };
    private final AuthorizationService authorization = new AuthorizationService(events::add, new CapabilityPolicyService(noOverrides));
    private final AuditIntegrityService integrity = mock(AuditIntegrityService.class);
    private final com.sdv.platform.persistence.audit.ChainLockWaits waits = new com.sdv.platform.persistence.audit.ChainLockWaits(java.time.Clock.systemUTC());
    private final AuditIntegrityService.Status otherFailed = new AuditIntegrityService.Status(AuditIntegrityService.State.FAILED,
            Instant.parse("2026-12-09T03:30:00Z"), true,
            List.of(new AuditIntegrityService.Finding(OTHER, AuditIntegrityService.Kind.CHANGED_ROW, "7")), true, true);

    private AuditIntegrityController as(UUID entity, SdvRole role) {
        SecurityContextFacade security = mock(SecurityContextFacade.class);
        when(security.requirePrincipal()).thenReturn(new SdvPrincipal(entity, "p." + role, Set.of(role), "Person", null));
        return new AuditIntegrityController(security, authorization, integrity, waits);
    }

    @Test
    void aPersonSeesOnlyTheirOwnEntitysFindings() {
        when(integrity.status()).thenReturn(otherFailed);

        var mine = as(ENTITY, SdvRole.IT_ADMIN).status();
        assertThat(mine.state()).isEqualTo("OK");
        assertThat(mine.findings()).isEmpty();

        var theirs = as(OTHER, SdvRole.IT_ADMIN).status();
        assertThat(theirs.state()).isEqualTo("FAILED");
        assertThat(theirs.findings()).singleElement().satisfies(f -> {
            assertThat(f.kind()).isEqualTo("CHANGED_ROW");
            assertThat(f.where()).isEqualTo("7");
            assertThat(f.finding()).isEqualTo("CHANGED_ROW:" + OTHER + ":7");
        });
    }

    @Test
    void itChecksAndAcknowledgesInItsOwnEntity() {
        when(integrity.status()).thenReturn(otherFailed);
        when(integrity.checkNow(eq(OTHER), any(), any(), any())).thenReturn(otherFailed);

        assertThat(as(OTHER, SdvRole.IT_ADMIN).checkNow().state()).isEqualTo("FAILED");
        as(OTHER, SdvRole.IT_ADMIN).acknowledge(new AuditIntegrityController.Acknowledgement("CHANGED_ROW:" + OTHER + ":7", "restored"));

        verify(integrity).acknowledge(eq(OTHER), eq("CHANGED_ROW:" + OTHER + ":7"), eq("restored"), eq("p.IT_ADMIN"), any(), any());
    }

    @Test
    void aBusinessAdminSeesChecksAndAcknowledgesNothing() {
        when(integrity.status()).thenReturn(otherFailed);
        var admin = as(ENTITY, SdvRole.BUSINESS_ADMIN);

        assertThatThrownBy(admin::status).isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(admin::checkNow).isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(() -> admin.acknowledge(new AuditIntegrityController.Acknowledgement("x", "y"))).isInstanceOf(CapabilityDenied.class);
        verify(integrity, never()).acknowledge(any(), any(), any(), any(), any(), any());
        verify(integrity, never()).checkNow(any(), any(), any(), any());
    }

    /** Q-26 (a): the chain lock's waits, for IT; a Business Admin gets nothing. */
    @Test
    void theChainLockWaitsAreForItAndNotForABusinessAdmin() {
        assertThat(as(ENTITY, SdvRole.IT_ADMIN).chainLock().sealings()).isZero();
        assertThatThrownBy(() -> as(ENTITY, SdvRole.BUSINESS_ADMIN).chainLock()).isInstanceOf(CapabilityDenied.class);
    }

    @Test
    void platformOperationsWithoutASupportSessionGetsNothing() {
        var ops = as(ENTITY, SdvRole.PLATFORM_OPERATIONS_ADMIN);
        assertThatThrownBy(ops::status).isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(() -> ops.acknowledge(new AuditIntegrityController.Acknowledgement("x", "y"))).isInstanceOf(CapabilityDenied.class);
    }
}
