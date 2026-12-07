package com.sdv.platform.web.notifications;

import com.sdv.platform.application.port.KeyServiceHealthProbe;
import com.sdv.platform.application.port.NotificationPort;
import com.sdv.platform.application.port.OperationalRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.application.port.UnidentifiedIntakeAttemptRepository;
import com.sdv.platform.application.storage.StorageVolumeAdminService;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import com.sdv.platform.web.erase.WorkGate;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Task 0108 items #30 and #31: the watch stops with the work gate, and its first window after a start is one interval. */
class TechnicalWatchTest {
    private static final UUID ENTITY = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final Instant T0 = Instant.parse("2026-12-07T10:00:00Z");

    private final TenantRepository tenants = mock(TenantRepository.class);
    private final OperationalRepository operations = mock(OperationalRepository.class);
    private final StorageVolumeAdminService storage = mock(StorageVolumeAdminService.class);
    private final UnidentifiedIntakeAttemptRepository attempts = mock(UnidentifiedIntakeAttemptRepository.class);
    private final KeyServiceHealthProbe keyService = mock(KeyServiceHealthProbe.class);
    private final NotificationPort notifications = mock(NotificationPort.class);
    private final WorkGate gate = mock(WorkGate.class);
    private final AtomicReference<Instant> now = new AtomicReference<>(T0);
    private final Clock clock = new Clock() {
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now.get(); }
    };
    private final TechnicalWatch watch = new TechnicalWatch(tenants, operations, storage, attempts, keyService, notifications,
            clock, gate, Duration.ofMinutes(2));

    @Test
    void whileTheWorkGateIsClosedNothingIsReadOrSent() {
        when(gate.open()).thenReturn(false);
        watch.run();
        verifyNoInteractions(tenants, operations, storage, attempts, keyService, notifications);
    }

    @Test
    void theFirstWindowIsOneIntervalAndTheNextStartsWhereTheLastEnded() {
        when(gate.open()).thenReturn(true);
        when(tenants.findActive()).thenReturn(List.of(new Tenant(ENTITY, "acme", "Acme", TenantStatus.ACTIVE,
                TenantGuardrails.defaults(), T0, T0)));
        when(storage.list(ENTITY)).thenReturn(List.of());
        watch.run();
        verify(attempts).count(ENTITY, T0.minus(Duration.ofMinutes(2)));
        now.set(T0.plus(Duration.ofMinutes(7)));
        watch.run();
        verify(attempts).count(ENTITY, T0);
        verify(attempts, never()).count(ENTITY, T0.minus(Duration.ofMinutes(5)));
    }

    @Test
    void attemptsMadeWhileTheGateWasClosedAreCountedAtTheNextOpenRound() {
        when(tenants.findActive()).thenReturn(List.of(new Tenant(ENTITY, "acme", "Acme", TenantStatus.ACTIVE,
                TenantGuardrails.defaults(), T0, T0)));
        when(storage.list(ENTITY)).thenReturn(List.of());
        when(gate.open()).thenReturn(true);
        watch.run();
        when(gate.open()).thenReturn(false);
        now.set(T0.plus(Duration.ofMinutes(5)));
        watch.run();
        when(gate.open()).thenReturn(true);
        now.set(T0.plus(Duration.ofMinutes(10)));
        watch.run();
        verify(attempts).count(ENTITY, T0);
        verify(attempts, times(2)).count(any(), any());
    }
}
