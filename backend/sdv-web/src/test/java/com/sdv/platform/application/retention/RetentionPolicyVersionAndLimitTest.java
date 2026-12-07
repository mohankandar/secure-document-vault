package com.sdv.platform.application.retention;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.RetentionRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Task 0107 items 9 and 10: no silent overwrite of the keeping rule (SDV-RET-004) and coded limits (SDV-RET-001). */
class RetentionPolicyVersionAndLimitTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");

    private final TenantRepository tenants = mock(TenantRepository.class);
    private final RetentionRepository retention = mock(RetentionRepository.class);
    private final AuditEventPort audit = mock(AuditEventPort.class);
    private final RetentionPolicyService service =
            new RetentionPolicyService(tenants, retention, audit, mock(PlatformTransactionManager.class));

    @BeforeEach
    void ruleVersionThreeIsInUse() {
        when(tenants.findById(TENANT)).thenReturn(Optional.of(new Tenant(TENANT, "acme", "Acme", TenantStatus.ACTIVE,
                TenantGuardrails.defaults(), T0, T0)));
        RetentionRepository.PolicyVersion current = new RetentionRepository.PolicyVersion(UUID.randomUUID(), TENANT, 3,
                "Rule 3", null, 365, T0, null, "sub", "Name", T0);
        when(retention.findCurrentPolicy(TENANT)).thenReturn(Optional.of(current));
        when(retention.findPolicyHistory(eq(TENANT), anyInt())).thenReturn(List.of(current));
        when(retention.nextPolicyVersion(TENANT)).thenReturn(4);
    }

    private SdvErrorCode refusal(Integer days, Integer expectedVersion) {
        return refusal("Keep", "why", days, expectedVersion);
    }

    private SdvErrorCode refusal(String name, String description, Integer days, Integer expectedVersion) {
        RuntimeException e = assertThrows(RuntimeException.class,
                () -> service.update(TENANT, name, description, days, expectedVersion, "sub", "Name", "corr"));
        assertInstanceOf(CodedRefusal.class, e);
        verify(retention, never()).insertPolicyVersion(any());
        verifyNoInteractions(audit);
        return ((CodedRefusal) e).errorCode();
    }

    @Test
    void theRuleInUseCanBeReplacedWhenThePersonReadIt() {
        assertDoesNotThrow(() -> service.update(TENANT, "Keep", "why", 365, 3, "sub", "Name", "corr"));
        verify(retention).insertPolicyVersion(any());
    }

    @Test
    void aRuleStartedFromAnOlderVersionIsRefusedAndNothingChanges() {
        assertEquals(SdvErrorCode.RET_004, refusal(365, 2));
        verify(retention, never()).closeCurrentPolicy(any(), any());
    }

    @Test
    void twoAtOnceTheSecondInsertIsAnsweredAsChangedMeanwhile() {
        doThrow(new DuplicateKeyException("unique (tenant_id, version)")).when(retention).insertPolicyVersion(any());
        CodedRefusal e = (CodedRefusal) assertThrows(RuntimeException.class,
                () -> service.update(TENANT, "Keep", "why", 365, 3, "sub", "Name", "corr"));
        assertEquals(SdvErrorCode.RET_004, e.errorCode());
        assertInstanceOf(CodedRefusal.Conflict.class, e);
    }

    @Test
    void aMissingVersionIsRefused() {
        assertEquals(SdvErrorCode.RET_001, refusal(365, null));
    }

    @Test
    void theMaximumIs36500DaysOnTheServerToo() {
        assertDoesNotThrow(() -> service.update(TENANT, "Keep", "why", 36_500, 3, "sub", "Name", "corr"));
        reset(retention, audit);
        ruleVersionThreeIsInUse();
        assertEquals(SdvErrorCode.RET_001, refusal(36_501, 3));
        assertEquals(SdvErrorCode.RET_001, refusal(0, 3));
        assertEquals(SdvErrorCode.RET_001, refusal(-1, 3));
    }

    @Test
    void foreverIsStillAllowed() {
        assertDoesNotThrow(() -> service.update(TENANT, "Keep", "why", null, 3, "sub", "Name", "corr"));
    }

    @Test
    void overLongNameOrDescriptionGetsACodedRefusal() {
        assertEquals(SdvErrorCode.RET_001, refusal("n".repeat(201), "why", 365, 3));
        assertEquals(SdvErrorCode.RET_001, refusal("Keep", "d".repeat(1001), 365, 3));
    }
}
