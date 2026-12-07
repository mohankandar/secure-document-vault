package com.sdv.platform.web.storage;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.web.erase.WorkGate;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Clock;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Task 0108 item 2: the clean-up does nothing while the work gate is closed or it is switched off; a bad age stops the start. */
class LeftoverFilesJobTest {
    private final WorkGate gate = mock(WorkGate.class);
    private final TenantRepository tenants = mock(TenantRepository.class);
    private final StorageVolumeRepository volumes = mock(StorageVolumeRepository.class);
    private final JdbcTemplate db = mock(JdbcTemplate.class);
    private final AuditEventPort audit = mock(AuditEventPort.class);

    private LeftoverFilesJob job(boolean enabled, int hours) {
        return new LeftoverFilesJob(gate, tenants, volumes, List.of(), db, audit, Clock.systemUTC(), enabled, hours);
    }

    @Test
    void aClosedWorkGateDoesNothing() {
        when(gate.open()).thenReturn(false);
        job(true, 24).run();
        verifyNoInteractions(tenants, volumes, db, audit);
    }

    @Test
    void switchedOffDoesNothing() {
        when(gate.open()).thenReturn(true);
        job(false, 24).run();
        verifyNoInteractions(tenants, volumes, db, audit);
    }

    @Test
    void anAgeBelowOneHourIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> job(true, 0));
    }
}
