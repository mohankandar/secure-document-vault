package com.sdv.platform.application.operations;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.KeyServiceHealthProbe;
import com.sdv.platform.application.port.OperationalRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.application.storage.StorageVolumeAdminService;
import com.sdv.platform.application.storage.StorageVolumeView;
import com.sdv.platform.domain.storage.StorageCapacitySnapshot;
import com.sdv.platform.domain.storage.StorageVolume;
import com.sdv.platform.domain.storage.StorageVolumeState;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * Task 0125 (Q-16): the health answer carries, per service (Vero, database, key service, storage), the response time
 * of the server's own check and the instant of that check; a time that can't be measured is null, never made up.
 */
class ServiceHealthTimesTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");

    private final OperationalRepository ops = mock(OperationalRepository.class);
    private final StorageVolumeAdminService storage = mock(StorageVolumeAdminService.class);
    private final KeyServiceHealthProbe keys = mock(KeyServiceHealthProbe.class);

    private OperationsService service() {
        TenantRepository tenants = mock(TenantRepository.class);
        Tenant tenant = mock(Tenant.class);
        when(tenant.status()).thenReturn(TenantStatus.ACTIVE);
        when(tenants.findById(TENANT)).thenReturn(Optional.of(tenant));
        return new OperationsService(ops, storage, keys, tenants, mock(ProblemRecordResolver.class),
                new com.sdv.platform.application.access.DocumentAccessGuard(
                        com.sdv.platform.application.business.TestRecordRefs.grouped(), mock(AuditEventPort.class)));
    }

    private static StorageVolumeView volume(StorageVolumeState state, int usedPercent, String error) {
        StorageVolume v = new StorageVolume(UUID.randomUUID(), TENANT, "local", "primary", "/data", state, 0, 80, 95,
                Instant.EPOCH, Instant.EPOCH);
        if (error != null) return new StorageVolumeView(v, null, false, true, error);
        StorageCapacitySnapshot c = new StorageCapacitySnapshot(100, 100 - usedPercent, usedPercent, true, Instant.now());
        return new StorageVolumeView(v, c, usedPercent >= 80, usedPercent >= 95, null);
    }

    private void keyServiceUp() {
        when(keys.check()).thenAnswer(i -> new KeyServiceHealthProbe.Health(
                KeyServiceHealthProbe.Status.UP, "vault", "The key service answers.", Instant.now()));
    }

    @Test
    void everyServiceCarriesItsOwnMeasuredTimeAndTheInstantItWasChecked() {
        when(ops.databaseAvailable()).thenAnswer(i -> { Thread.sleep(25); return true; });
        keyServiceUp();
        when(storage.list(TENANT)).thenReturn(List.of(volume(StorageVolumeState.ACTIVE, 40, null)));
        Instant before = Instant.now();

        var summary = service().summary(TENANT);
        Instant after = Instant.now();

        for (var c : List.of(summary.application(), summary.database(), summary.keyService(), summary.storage())) {
            assertNotNull(c.responseTimeMs(), c.component() + " has a response time");
            assertTrue(c.responseTimeMs() >= 0, c.component());
            assertNotNull(c.lastCheckedAt(), c.component() + " has a last-checked time");
            assertFalse(c.lastCheckedAt().isBefore(before), c.component() + " was checked during this request");
            assertFalse(c.lastCheckedAt().isAfter(after), c.component());
        }
        assertTrue(summary.database().responseTimeMs() >= 25, "the database's time is its own check's time");
        assertTrue(summary.application().responseTimeMs() >= summary.database().responseTimeMs(),
                "Vero's time is the whole answer, the other checks included");
        assertEquals("storage", summary.storage().component());
        assertEquals("UP", summary.storage().status());
    }

    @Test
    void aCheckThatFailsWithoutAnAnswerHasNoResponseTimeButStillSaysWhenItRan() {
        when(ops.databaseAvailable()).thenThrow(new IllegalStateException("no connection"));
        when(keys.check()).thenThrow(new IllegalStateException("sealed"));
        when(storage.list(TENANT)).thenThrow(new IllegalStateException("unreadable"));

        var summary = service().summary(TENANT);

        for (var c : List.of(summary.database(), summary.keyService(), summary.storage())) {
            assertEquals("DOWN", c.status(), c.component());
            assertNull(c.responseTimeMs(), c.component() + ": no time is made up");
            assertNotNull(c.lastCheckedAt(), c.component());
        }
        assertEquals("DOWN", summary.overallStatus());
    }

    @Test
    void theKeyServicesOwnInstantIsTheLastCheckedTime() {
        Instant probed = Instant.parse("2026-12-08T10:00:00Z");
        when(ops.databaseAvailable()).thenReturn(true);
        when(keys.check()).thenReturn(new KeyServiceHealthProbe.Health(
                KeyServiceHealthProbe.Status.UP, "vault", "The key service answers.", probed));
        when(storage.list(TENANT)).thenReturn(List.of());

        var key = service().summary(TENANT).keyService();
        assertEquals(probed, key.lastCheckedAt(), "the time of the real check, not of the request");
        assertNotNull(key.responseTimeMs());
    }

    @Test
    void storageSaysWhetherItCanStore() {
        when(ops.databaseAvailable()).thenReturn(true);
        keyServiceUp();

        when(storage.list(TENANT)).thenReturn(List.of());
        assertEquals("NOT_CONFIGURED", service().summary(TENANT).storage().status());

        when(storage.list(TENANT)).thenReturn(List.of(volume(StorageVolumeState.ACTIVE, 40, null),
                volume(StorageVolumeState.ACTIVE, 85, null)));
        assertEquals("WARNING", service().summary(TENANT).storage().status());

        when(storage.list(TENANT)).thenReturn(List.of(volume(StorageVolumeState.ACTIVE, 40, null),
                volume(StorageVolumeState.OFFLINE, 0, "Volume is configured OFFLINE.")));
        assertEquals("UP", service().summary(TENANT).storage().status(), "an offline volume is set that way on purpose");

        when(storage.list(TENANT)).thenReturn(List.of(volume(StorageVolumeState.ACTIVE, 97, null),
                volume(StorageVolumeState.READ_ONLY, 10, null)));
        assertEquals("DOWN", service().summary(TENANT).storage().status(), "no active volume below its stop-write mark");
    }

    @Test
    void theJsonCarriesTheNewFieldsPerService() throws Exception {
        when(ops.databaseAvailable()).thenThrow(new IllegalStateException("no connection"));
        keyServiceUp();
        when(storage.list(TENANT)).thenReturn(List.of(volume(StorageVolumeState.ACTIVE, 10, null)));

        // The field names and nulls (the HTTP converter decides the date format).
        var mapper = com.sdv.platform.application.json.VeroJson.mapper();
        String json = mapper.writeValueAsString(service().summary(TENANT));
        var tree = mapper.readTree(json);
        for (String k : List.of("application", "database", "keyService", "storage")) {
            assertTrue(tree.get(k).has("responseTimeMs"), k);
            assertTrue(tree.get(k).has("lastCheckedAt"), k);
            assertFalse(tree.get(k).get("lastCheckedAt").isNull(), k + ": every check has its instant");
        }
        assertTrue(tree.get("database").get("responseTimeMs").isNull(), "an unmeasured time is null in the answer");
        assertTrue(tree.get("storage").get("responseTimeMs").isNumber());
    }
}
