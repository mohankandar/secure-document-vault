package com.sdv.platform.web.audit;

import com.documentplatform.crypto.CustomerId;
import com.documentplatform.crypto.KeyService;
import com.sdv.platform.application.audit.AuditIntegrityService;
import com.sdv.platform.application.port.AuditAnchors;
import com.sdv.platform.application.port.AuditChainReader;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.AuditSealKeys;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.domain.error.StartupFailure;
import com.sdv.platform.persistence.audit.ChainLockWaits;
import com.sdv.platform.persistence.audit.JdbcAuditChain;
import com.sdv.platform.persistence.audit.JdbcAuditSealKeyStore;
import com.sdv.platform.web.erase.WorkGate;
import com.sdv.platform.web.schema.DatabaseSchemaCheck;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

/**
 * Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md): the sealed audit chain's parts.
 *
 * <ul>
 *   <li>{@code auditSealer}: every audit writer seals through it ({@link JdbcAuditChain}).</li>
 *   <li>{@code auditSealKeys}: each entity's key, from the key service when {@code platform.crypto.enabled} (else plain SHA-256).</li>
 *   <li>{@code auditAnchors}: {@code sdv.audit.anchor-folder} ({@code SDV_AUDIT_ANCHOR_FOLDER}); blank turns anchors off (a warning,
 *   {@code SDV-AUD-022}) on a database upgraded to changeset 060, and stops the start on a new install ({@code SDV-AUD-021};
 *   owner answer Q-25 (a)).</li>
 *   <li>At start, before Vero is ready, each active entity's chain is started (key and start marker).</li>
 *   <li>The check: incremental every {@code sdv.audit.check-every-ms} (5 minutes), full at {@code sdv.audit.full-check-cron}
 *   (03:30 every day, the install's time zone). Neither runs while {@link WorkGate} is closed.</li>
 * </ul>
 */
@Configuration
public class AuditIntegrityConfiguration {
    private static final Logger log = LoggerFactory.getLogger(AuditIntegrityConfiguration.class);

    @Bean
    AuditSealKeys auditSealKeys(@Value("${platform.crypto.enabled:true}") boolean cryptoOn, ObjectProvider<KeyService> keys,
                                ObjectProvider<CustomerId> customer, JdbcAuditSealKeyStore store, PlatformTransactionManager transactions) {
        return cryptoOn
                ? new ChainSealKeys(keys.getObject(), customer.getObject(), store, transactions)
                : new ChainSealKeys(null, null, store, transactions);
    }

    @Bean
    JdbcAuditChain auditSealer(NamedParameterJdbcTemplate jdbc, PlatformTransactionManager transactions, AuditSealKeys keys,
                               ObjectProvider<AuditIntegrityService> integrity, ChainLockWaits waits) {
        return new JdbcAuditChain(jdbc, transactions, keys, Clock.systemUTC(),
                (tenant, dbAndSeen) -> integrity.getObject().headWentBack(tenant, dbAndSeen), waits);
    }

    /** Q-26 (a): the chain lock's waits, kept by the sealer and shown on Operations › Health. */
    @Bean
    ChainLockWaits auditChainLockWaits() {
        return new ChainLockWaits(Clock.systemUTC());
    }

    @Bean
    AuditAnchors auditAnchors(@Value("${sdv.audit.anchor-folder:}") String folder, @Value("${platform.erase-log.location:}") String eraseLog,
                              StorageVolumeRepository volumes, DatabaseSchemaCheck schema, NamedParameterJdbcTemplate jdbc) {
        requireFolderOnNewInstall(folder, schema.current() && newInstall(jdbc));
        List<String> roots = schema.current()
                ? volumes.findConfiguredRoots("LOCAL_FILESYSTEM").stream().map(StorageVolumeRepository.ConfiguredRoot::rootPath).toList()
                : List.of();
        FileAuditAnchors anchors = new FileAuditAnchors(folder, roots, eraseLog);
        if (!anchors.enabled()) log.warn("code={} Audit anchors are off: set SDV_AUDIT_ANCHOR_FOLDER so cutting off the newest audit rows shows.", SdvErrorCode.AUD_022.code());
        return anchors;
    }

    /** Q-25 (a): a new install needs the folder; an upgraded database starts without it and warns. */
    static void requireFolderOnNewInstall(String folder, boolean newInstall) {
        if (newInstall && (folder == null || folder.isBlank())) {
            throw new StartupFailure(SdvErrorCode.AUD_021, "SDV_AUDIT_ANCHOR_FOLDER is not set, and this is a new install.");
        }
    }

    /**
     * A new install: the schema step applied changeset 060 in the same run as the first changeset. An upgrade applied it
     * in a later run (another deployment ID). Unknown (no changelog, no 060) counts as an upgrade: the warning, not a stop.
     */
    public static boolean newInstall(NamedParameterJdbcTemplate jdbc) {
        Boolean same = jdbc.getJdbcTemplate().queryForObject("""
                select (select deployment_id from databasechangelog where id = '060-audit-integrity' limit 1)
                     = (select deployment_id from databasechangelog order by orderexecuted limit 1)""", Boolean.class);
        return Boolean.TRUE.equals(same);
    }

    @Bean
    AuditIntegrityService auditIntegrity(AuditChainReader chain, AuditSealKeys keys, AuditAnchors anchors, AuditEventPort audit) {
        return new AuditIntegrityService(chain, keys, anchors, audit, Clock.systemUTC());
    }

    /** Before Vero is ready: each active entity's key and start marker, so a user's first action never waits for them. */
    @Bean
    ApplicationRunner auditChainsStarted(JdbcAuditChain chain, TenantRepository tenants, WorkGate gate) {
        return args -> {
            if (!gate.open()) return;
            for (var tenant : tenants.findActive()) {
                UUID id = tenant.tenantId();
                try {
                    chain.start(id);
                } catch (RuntimeException e) {
                    // The entity's audit writes start it later; until then they fail closed (SDV-AUD-019) if the key can't be had.
                    log.warn("code={} The audit chain of entity {} could not be started now ({}).", SdvErrorCode.AUD_019.code(), id, e.getClass().getSimpleName());
                }
            }
        };
    }

    @Bean
    AuditIntegrityRuns auditIntegrityRuns(AuditIntegrityService integrity, WorkGate gate) {
        return new AuditIntegrityRuns(integrity, gate);
    }

    /** The scheduled checks. A check that fails to run is logged with its code and tried again next time. */
    public static class AuditIntegrityRuns {
        private final AuditIntegrityService integrity;
        private final WorkGate gate;

        AuditIntegrityRuns(AuditIntegrityService integrity, WorkGate gate) {
            this.integrity = integrity;
            this.gate = gate;
        }

        @Scheduled(initialDelayString = "${sdv.audit.first-check-delay-ms:60000}", fixedDelayString = "${sdv.audit.check-every-ms:300000}")
        public void incremental() {
            run(false);
        }

        @Scheduled(cron = "${sdv.audit.full-check-cron:0 30 3 * * *}")
        public void full() {
            run(true);
        }

        private void run(boolean full) {
            if (!gate.open()) return;
            try {
                AuditIntegrityService.Status s = integrity.check(full);
                if (s.state() == AuditIntegrityService.State.FAILED) {
                    log.warn("code={} Audit integrity check found {} problem(s) (full={}).", SdvErrorCode.AUD_018.code(), s.findings().size(), full);
                }
            } catch (RuntimeException e) {
                log.warn("code={} The audit integrity check could not run ({}).", SdvErrorCode.AUD_018.code(), e.getClass().getSimpleName());
            }
        }
    }
}
