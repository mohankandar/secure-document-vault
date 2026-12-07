package com.sdv.platform.application.source;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.IngestionSourceRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.source.IngestionSource;
import com.sdv.platform.domain.source.IngestionSourceAuthType;
import com.sdv.platform.domain.source.IngestionSourceStatus;
import com.sdv.platform.domain.source.SourceLimits;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Task 0107 item 4 (#1): a sending system saved as paused is created paused, never ACTIVE first. */
class SourceCreateStatusTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");
    private static final SourceLimits OWN = new SourceLimits(1024L, 10, 5, 4096L, 24);

    private final TenantRepository tenants = mock(TenantRepository.class);
    private final IngestionSourceRepository sources = mock(IngestionSourceRepository.class);
    private final IngestionSourceAdminService service = new IngestionSourceAdminService(tenants, sources, mock(AuditEventPort.class));

    SourceCreateStatusTest() {
        when(tenants.findById(TENANT)).thenReturn(Optional.of(new Tenant(TENANT, "acme", "Acme", TenantStatus.ACTIVE, TenantGuardrails.defaults(), T0, T0)));
        when(sources.findByKey(any(), any())).thenReturn(Optional.empty());
    }

    private IngestionSource inserted() {
        ArgumentCaptor<IngestionSource> row = ArgumentCaptor.forClass(IngestionSource.class);
        verify(sources).insert(row.capture());
        verify(sources, never()).update(any());
        return row.getValue();
    }

    @Test
    void savedAsPausedIsInsertedPausedWithItsLimitsInOneStep() {
        IngestionSource made = service.create(TENANT, new CreateIngestionSourceCommand("loans", "Loans", IngestionSourceAuthType.JWT_BEARER,
                "loans-client", OWN, IngestionSourceStatus.DISABLED), "it-1", "c");
        assertEquals(IngestionSourceStatus.DISABLED, made.status());
        assertEquals(IngestionSourceStatus.DISABLED, inserted().status());
        assertEquals(OWN, inserted().limits());
    }

    @Test
    void theOldCreateShapeStillStartsActive() {
        service.create(TENANT, new CreateIngestionSourceCommand("loans", "Loans", IngestionSourceAuthType.JWT_BEARER, "loans-client", OWN), "it-1", "c");
        assertEquals(IngestionSourceStatus.ACTIVE, inserted().status());
    }

    @Test
    void aRefusedCreateLeavesNothing() {
        assertThrows(IllegalArgumentException.class, () -> service.create(TENANT, new CreateIngestionSourceCommand("loans", "Loans",
                IngestionSourceAuthType.JWT_BEARER, "loans-client", new SourceLimits(-1L, null, null, null, null), IngestionSourceStatus.DISABLED), "it-1", "c"));
        verify(sources, never()).insert(any());
    }
}
