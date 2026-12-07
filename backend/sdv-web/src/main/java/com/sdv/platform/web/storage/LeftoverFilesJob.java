package com.sdv.platform.web.storage;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.StorageProvider;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.storage.StorageVolume;
import com.sdv.platform.domain.storage.StorageVolumeState;
import com.sdv.platform.storage.local.LocalFilesystemLeftovers;
import com.sdv.platform.storage.local.LocalFilesystemStorageProvider;
import com.sdv.platform.web.erase.WorkGate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Task 0108 item 2 (owner: a daily job). Once a day, behind the work gate like the retention cleanup, on every volume of
 * every active entity: staging files of writes that never finished, and stored files no row points to, both older than
 * {@code sdv.storage.leftovers.min-age-hours} (24), are removed. A stored file is kept when any document, pending
 * redaction (old or new file) or sealed original names its key, in any entity; an erase deletes the file before its rows,
 * so a file being erased is still named and kept. Several Vero instances may both run it: removing is idempotent.
 * One audit event per volume and run ({@code STORAGE_LEFTOVERS_REMOVED}), and one log line with the counts.
 */
@Component
public class LeftoverFilesJob {
    private static final Logger log = LoggerFactory.getLogger(LeftoverFilesJob.class);
    static final String ACTION = "STORAGE_LEFTOVERS_REMOVED";
    private static final int CHECK_BATCH = 1000;

    private final WorkGate gate;
    private final TenantRepository tenants;
    private final StorageVolumeRepository volumes;
    private final List<StorageProvider> providers;
    private final JdbcTemplate db;
    private final AuditEventPort audit;
    private final Clock clock;
    private final boolean enabled;
    private final Duration minAge;

    @org.springframework.beans.factory.annotation.Autowired
    public LeftoverFilesJob(WorkGate gate, TenantRepository tenants, StorageVolumeRepository volumes, List<StorageProvider> providers,
                            JdbcTemplate db, AuditEventPort audit,
                            @Value("${sdv.storage.leftovers.enabled:true}") boolean enabled,
                            @Value("${sdv.storage.leftovers.min-age-hours:24}") int minAgeHours) {
        this(gate, tenants, volumes, providers, db, audit, Clock.systemUTC(), enabled, minAgeHours);
    }

    LeftoverFilesJob(WorkGate gate, TenantRepository tenants, StorageVolumeRepository volumes, List<StorageProvider> providers,
                     JdbcTemplate db, AuditEventPort audit, Clock clock, boolean enabled, int minAgeHours) {
        if (minAgeHours < 1) throw new IllegalArgumentException("sdv.storage.leftovers.min-age-hours must be 1 or more.");
        this.gate = gate;
        this.tenants = tenants;
        this.volumes = volumes;
        this.providers = List.copyOf(providers);
        this.db = db;
        this.audit = audit;
        this.clock = clock;
        this.enabled = enabled;
        this.minAge = Duration.ofHours(minAgeHours);
    }

    /** Counts of one volume's run. */
    record Swept(int partFiles, int orphanFiles, int failed) { }

    @Scheduled(cron = "${sdv.storage.leftovers.cron:0 30 3 * * *}")
    public void run() {
        if (!enabled || !gate.open()) return; // switched off; or the database doesn't match this version, or the erase log stops all work
        Instant cutoff = clock.instant().minus(minAge);
        int parts = 0, orphans = 0, failed = 0;
        for (var tenant : tenants.findActive()) {
            for (StorageVolume volume : volumes.findAll(tenant.tenantId())) {
                if (!LocalFilesystemStorageProvider.PROVIDER_ID.equals(volume.providerId()) || volume.state() == StorageVolumeState.OFFLINE) continue;
                Swept s = sweep(volume, cutoff);
                parts += s.partFiles();
                orphans += s.orphanFiles();
                failed += s.failed();
            }
        }
        if (failed > 0) log.warn("Left-over files: {} staging and {} unreferenced stored files removed, {} could not be checked or removed", parts, orphans, failed);
        else log.info("Left-over files: {} staging and {} unreferenced stored files removed", parts, orphans);
    }

    Swept sweep(StorageVolume volume, Instant cutoff) {
        int parts = 0, orphans = 0, failed = 0;
        try {
            for (Path part : LocalFilesystemLeftovers.oldParts(volume, cutoff)) {
                try {
                    if (LocalFilesystemLeftovers.deletePart(volume, part)) parts++;
                } catch (Exception ex) {
                    failed++;
                }
            }
            List<String> keys = LocalFilesystemLeftovers.oldObjectKeys(volume, cutoff);
            StorageProvider provider = provider(volume.providerId());
            for (int from = 0; from < keys.size(); from += CHECK_BATCH) {
                List<String> batch = keys.subList(from, Math.min(keys.size(), from + CHECK_BATCH));
                Set<String> named = named(volume, batch);
                for (String key : batch) {
                    if (named.contains(key)) continue;
                    try {
                        provider.delete(volume.tenantId(), volume, key);
                        orphans++;
                    } catch (Exception ex) {
                        failed++;
                    }
                }
            }
        } catch (Exception ex) {
            failed++;
            log.warn("Left-over files: volume {} could not be checked this run ({}).", volume.volumeId(), ex.getClass().getSimpleName());
        }
        Swept swept = new Swept(parts, orphans, failed);
        try {
            audit.append(new AuditEvent(UUID.randomUUID(), volume.tenantId(), "SYSTEM", "storage-cleanup", ACTION,
                    "STORAGE_VOLUME", volume.volumeId().toString(), clock.instant(), null,
                    failed > 0 ? AuditOutcome.FAILED : AuditOutcome.SUCCESS,
                    "{\"partFiles\":" + parts + ",\"orphanFiles\":" + orphans + ",\"failed\":" + failed + ",\"minAgeHours\":" + minAge.toHours() + "}"));
        } catch (RuntimeException ex) {
            log.warn("Left-over files: the summary of volume {} could not be audited ({}).", volume.volumeId(), ex.getClass().getSimpleName());
        }
        return swept;
    }

    /**
     * The keys of the batch some row of the volume's entity names: a stored document, a pending redaction's old or new
     * file, a sealed original (each through its unique (tenant, provider, key) index; pending redactions are few).
     */
    private Set<String> named(StorageVolume volume, List<String> keys) {
        String[] array = keys.toArray(String[]::new);
        return new HashSet<>(db.queryForList("""
                select k from unnest(?::text[]) as k
                 where exists (select 1 from document_storage_refs r where r.tenant_id = ? and r.provider_id = ? and r.object_key = k)
                    or exists (select 1 from document_redaction_operations o where o.tenant_id = ?
                                and ((o.old_provider_id = ? and o.old_object_key = k) or (o.new_provider_id = ? and o.new_object_key = k)))
                    or exists (select 1 from sealed_originals s where s.tenant_id = ? and s.provider_id = ? and s.object_key = k)
                """, String.class, array, volume.tenantId(), volume.providerId(), volume.tenantId(), volume.providerId(), volume.providerId(),
                volume.tenantId(), volume.providerId()));
    }

    private StorageProvider provider(String providerId) {
        return providers.stream().filter(p -> p.providerId().equals(providerId)).findFirst()
                .orElseThrow(() -> new IllegalStateException("no provider " + providerId));
    }
}
