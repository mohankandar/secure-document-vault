package com.sdv.platform.web.storage;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.storage.StorageVolume;
import com.sdv.platform.domain.storage.StorageVolumeState;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import com.sdv.platform.storage.local.LocalFilesystemStorageProvider;
import com.sdv.platform.web.erase.WorkGate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * Task 0108 item 2, on a real PostgreSQL and a real folder: an old staging file and an old file no row names are removed;
 * a fresh staging file, a fresh unnamed file, a stored document's file, a pending redaction's new file and a sealed
 * original stay. One audit event for the volume.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class LeftoverFilesPostgresTest {
    private static final UUID T = UUID.fromString("10000000-0000-0000-0000-000000010821");
    private static final UUID S = UUID.fromString("20000000-0000-0000-0000-000000010821");
    private static final UUID SUB = UUID.fromString("30000000-0000-0000-0000-000000010821");
    private static final UUID VOL = UUID.fromString("50000000-0000-0000-0000-000000010821");
    private static final UUID DOC = UUID.fromString("42000000-0000-0000-0000-000000010821");
    private final JdbcTemplate db = new JdbcTemplate(new DriverManagerDataSource(System.getenv("SDV_IT_JDBC_URL"), System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD")));
    private final Instant now = Instant.now();
    @TempDir Path root;

    private static String key(char c) {
        return "objects/ab/cd/abcd" + String.valueOf(c).repeat(28) + ".sdvobj";
    }

    private Path file(String relative, Duration age) throws IOException {
        Path p = root.resolve(relative);
        Files.createDirectories(p.getParent());
        Files.writeString(p, "x");
        Files.setLastModifiedTime(p, FileTime.from(now.minus(age)));
        return p;
    }

    /**
     * The sealed original written here has no hold, so the sealed-original sweep (global, not per tenant) would take it
     * as due and fail on its made-up key; a later test sharing the database (HeldRedactionPostgresTest in the schema
     * upgrade check) then saw its own sweep stop. It is left destroyed, as a finished sweep would leave it.
     */
    @AfterEach
    void leaveTheSealedOriginalDestroyed() {
        db.update("update sealed_originals set state='DESTROYED', destroying_at=coalesce(destroying_at, now()), destroyed_at=now(), "
                + "protected_data_key_reference=null where tenant_id=? and state<>'DESTROYED'", T);
    }

    @Test
    void onlyOldLeftoversGoAndEveryNamedFileStays() throws IOException {
        Duration old = Duration.ofHours(30), fresh = Duration.ofHours(1);
        String stored = key('1'), orphan = key('2'), freshOrphan = key('3'), redactionNew = key('4'), sealed = key('5');
        Path oldPart = file(".staging/sdv-1.part", old);
        Path freshPart = file(".staging/sdv-2.part", fresh);
        for (String k : List.of(stored, orphan, redactionNew, sealed)) file(k, old);
        file(freshOrphan, fresh);

        db.update("insert into tenants(tenant_id, tenant_key, display_name, status) values (?, 'leftovers', 'Leftovers', 'ACTIVE')", T);
        db.update("insert into ingestion_sources(source_id, tenant_id, source_key, display_name, status, auth_type) values (?, ?, 'loans', 'Loans', 'ACTIVE', 'JWT_BEARER')", S, T);
        db.update("insert into submissions(submission_id, tenant_id, source_id, source_submission_id, expected_document_count, status) values (?, ?, ?, 'sub', 1, 'COMPLETE')", SUB, T, S);
        db.update("insert into storage_volumes(volume_id, tenant_id, provider_id, display_name, root_path, state, priority, warning_percent, stop_write_percent) values (?, ?, 'LOCAL_FILESYSTEM', 'Local', ?, 'ACTIVE', 1, 80, 90)",
                VOL, T, root.toString());
        db.update("insert into documents(document_id, tenant_id, submission_id, source_id, source_document_id, original_filename, media_type, content_sha256, content_size_bytes, status, available_at, page_count) "
                + "values (?, ?, ?, ?, 'd', 'x.pdf', 'application/pdf', ?, 1, 'AVAILABLE', now(), 1)", DOC, T, SUB, S, "a".repeat(64));
        db.update("insert into document_storage_refs(document_id, tenant_id, provider_id, storage_volume_id, object_key, encrypted_size_bytes, integrity_value) values (?, ?, 'LOCAL_FILESYSTEM', ?, ?, 1, ?)",
                DOC, T, VOL, stored, "a".repeat(64));

        String hex = "a".repeat(64);
        db.update("insert into document_redaction_operations(operation_id, tenant_id, document_id, source_id, submission_id, actor_id, request_sha256, reason, regions_json, "
                + "old_provider_id, old_storage_volume_id, old_object_key, old_encrypted_size_bytes, old_integrity_value, old_content_sha256, old_content_size_bytes, "
                + "new_provider_id, new_storage_volume_id, new_object_key, new_encrypted_size_bytes, new_integrity_value, new_crypto_profile, new_crypto_version, "
                + "new_key_provider_id, new_protected_data_key_reference, new_content_sha256, new_content_size_bytes, created_at) "
                + "values (?, ?, ?, ?, ?, 'stan', ?, 'why', '[]'::jsonb, 'LOCAL_FILESYSTEM', ?, ?, 1, ?, ?, 1, 'LOCAL_FILESYSTEM', ?, ?, 1, ?, 'COPY', 1, 'test', 'k', ?, 1, now())",
                UUID.randomUUID(), T, DOC, S, SUB, hex, VOL, stored, hex, hex, VOL, redactionNew, hex, hex);
        db.update("insert into sealed_originals(sealed_id, tenant_id, document_id, provider_id, storage_volume_id, object_key, encrypted_size_bytes, integrity_value, "
                + "crypto_profile, crypto_version, key_provider_id, protected_data_key_reference, content_sha256, content_size_bytes, sealed_at, state) "
                + "values (?, ?, ?, 'LOCAL_FILESYSTEM', ?, ?, 1, ?, 'COPY', 1, 'test', 'k', ?, 1, now(), 'SEALED')",
                UUID.randomUUID(), T, DOC, VOL, sealed, hex, hex);

        StorageVolume volume = new StorageVolume(VOL, T, LocalFilesystemStorageProvider.PROVIDER_ID, "Local", root.toString(),
                StorageVolumeState.ACTIVE, 1, 80, 90, now, now);
        WorkGate gate = mock(WorkGate.class);
        when(gate.open()).thenReturn(true);
        TenantRepository tenants = mock(TenantRepository.class);
        when(tenants.findActive()).thenReturn(List.of(new Tenant(T, "leftovers", "Leftovers", TenantStatus.ACTIVE, TenantGuardrails.defaults(), now, now)));
        StorageVolumeRepository volumes = mock(StorageVolumeRepository.class);
        when(volumes.findAll(T)).thenReturn(List.of(volume));
        AuditEventPort audit = mock(AuditEventPort.class);
        new LeftoverFilesJob(gate, tenants, volumes, List.of(new LocalFilesystemStorageProvider()), db, audit, Clock.systemUTC(), true, 24).run();

        assertFalse(Files.exists(oldPart), "an old staging file goes");
        assertTrue(Files.exists(freshPart), "a fresh staging file stays");
        assertTrue(Files.exists(root.resolve(stored)), "a stored document's file stays");
        assertFalse(Files.exists(root.resolve(orphan)), "an old file no row names goes");
        assertTrue(Files.exists(root.resolve(freshOrphan)), "a fresh unnamed file stays (it may be being stored)");
        assertTrue(Files.exists(root.resolve(redactionNew)), "a pending redaction's new file stays");
        assertTrue(Files.exists(root.resolve(sealed)), "a sealed original stays");
        ArgumentCaptor<AuditEvent> event = ArgumentCaptor.forClass(AuditEvent.class);
        verify(audit).append(event.capture());
        assertEquals("STORAGE_LEFTOVERS_REMOVED", event.getValue().action());
        assertEquals(AuditOutcome.SUCCESS, event.getValue().outcome());
        assertEquals(VOL.toString(), event.getValue().targetId());
        assertEquals("{\"partFiles\":1,\"orphanFiles\":1,\"failed\":0,\"minAgeHours\":24}", event.getValue().safeDetailsJson());
    }
}
