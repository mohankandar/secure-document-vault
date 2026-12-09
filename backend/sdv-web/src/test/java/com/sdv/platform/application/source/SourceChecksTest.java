package com.sdv.platform.application.source;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.IngestionSourceRepository;
import com.sdv.platform.application.port.SourceOperationalQueryPort;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.source.IngestionSourceAuthType;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Task 0131: #2 (lengths refused before the database) and #3 (the activity summary needs an active entity). */
class SourceChecksTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final Instant T0 = Instant.parse("2026-01-01T00:00:00Z");

    private final TenantRepository tenants = mock(TenantRepository.class);
    private final IngestionSourceRepository sources = mock(IngestionSourceRepository.class);
    private final SourceOperationalQueryPort query = mock(SourceOperationalQueryPort.class);

    private void entity(TenantStatus status) {
        when(tenants.findById(TENANT)).thenReturn(Optional.of(new Tenant(TENANT, "acme", "Acme", status, TenantGuardrails.defaults(), T0, T0)));
    }

    private CreateIngestionSourceCommand create(String name, String credential) {
        return new CreateIngestionSourceCommand("loans", name, IngestionSourceAuthType.JWT_BEARER, credential, null);
    }

    @Test
    void namesAndCredentialReferencesLongerThanTheColumnsAreRefusedBeforeTheDatabase() {
        entity(TenantStatus.ACTIVE);
        when(sources.findByKey(any(), any())).thenReturn(Optional.empty());
        IngestionSourceAdminService service = new IngestionSourceAdminService(tenants, sources, mock(AuditEventPort.class));

        IllegalArgumentException name = assertThrows(IllegalArgumentException.class,
                () -> service.create(TENANT, create("n".repeat(201), "client"), "it-1", "c"));
        assertEquals("displayName must be 200 characters or fewer.", name.getMessage());
        IllegalArgumentException credential = assertThrows(IllegalArgumentException.class,
                () -> service.create(TENANT, create("Loans", "c".repeat(301)), "it-1", "c"));
        assertEquals("credentialReference must be 300 characters or fewer.", credential.getMessage());
        verify(sources, never()).insert(any());

        service.create(TENANT, create("n".repeat(200), "c".repeat(300)), "it-1", "c");
        verify(sources).insert(any());
    }

    @Test
    void theActivitySummaryIsRefusedForASuspendedEntity() {
        entity(TenantStatus.SUSPENDED);
        SourceOperationsService service = new SourceOperationsService(sources, query, tenants);

        assertThrows(CodedRefusal.Forbidden.class, () -> service.summarize(TENANT, UUID.randomUUID()));
        verifyNoInteractions(sources, query);
    }
}
