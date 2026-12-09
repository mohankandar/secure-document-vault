package com.sdv.platform.application.operations;

import com.sdv.platform.application.access.ActiveTenant;

import com.sdv.platform.application.port.KeyServiceHealthProbe;
import com.sdv.platform.application.port.OperationalRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.application.port.UnidentifiedIntakeAttemptRepository;
import com.sdv.platform.application.storage.StorageVolumeAdminService;
import com.sdv.platform.application.storage.StorageVolumeView;
import com.sdv.platform.domain.storage.StorageCapacitySnapshot;
import com.sdv.platform.domain.storage.StorageVolumeState;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class OperationsService {
    private static final int INCIDENT_LIMIT = 100;
    private static final Duration PROCESSING_STUCK_AFTER = Duration.ofMinutes(15);
    private static final Duration TRANSITION_STUCK_AFTER = Duration.ofMinutes(10);
    private static final Duration UNIDENTIFIED_DAYS = Duration.ofDays(7);
    private static final int UNIDENTIFIED_LIMIT = 50;

    private final OperationalRepository repository;
    private final StorageVolumeAdminService storage;
    private final KeyServiceHealthProbe keyHealth;
    private final TenantRepository tenants;
    private final ProblemRecordResolver problemRecords;
    private final com.sdv.platform.application.access.DocumentAccessGuard access;
    private final UnidentifiedIntakeAttemptRepository unidentified;
    private final BusyAnswers busyAnswers;
    private final Clock clock = Clock.systemUTC();

    /** Without unidentified intake attempts (for tests that build the service by hand): that list stays empty. */
    public OperationsService(OperationalRepository repository,
                             StorageVolumeAdminService storage,
                             KeyServiceHealthProbe keyHealth,
                             TenantRepository tenants,
                             ProblemRecordResolver problemRecords,
                             com.sdv.platform.application.access.DocumentAccessGuard access) {
        this(repository, storage, keyHealth, tenants, problemRecords, access, null);
    }

    /** Without a busy-answer count (for tests that build the service by hand): it stays at none. */
    public OperationsService(OperationalRepository repository,
                             StorageVolumeAdminService storage,
                             KeyServiceHealthProbe keyHealth,
                             TenantRepository tenants,
                             ProblemRecordResolver problemRecords,
                             com.sdv.platform.application.access.DocumentAccessGuard access,
                             UnidentifiedIntakeAttemptRepository unidentified) {
        this(repository, storage, keyHealth, tenants, problemRecords, access, unidentified, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public OperationsService(OperationalRepository repository,
                             StorageVolumeAdminService storage,
                             KeyServiceHealthProbe keyHealth,
                             TenantRepository tenants,
                             ProblemRecordResolver problemRecords,
                             com.sdv.platform.application.access.DocumentAccessGuard access,
                             UnidentifiedIntakeAttemptRepository unidentified,
                             BusyAnswers busyAnswers) {
        this.busyAnswers = busyAnswers;
        this.repository = repository;
        this.storage = storage;
        this.keyHealth = keyHealth;
        this.tenants = tenants;
        this.problemRecords = problemRecords;
        this.access = java.util.Objects.requireNonNull(access, "access");
        this.unidentified = unidentified;
    }

    public CapacityBanner capacityBanner(UUID tenantId) {
        requireActiveTenant(tenantId);
        List<StorageVolumeView> views;
        try {
            views = storage.list(tenantId);
        } catch (RuntimeException ex) {
            return new CapacityBanner("ATTENTION", true,
                    "Storage capacity cannot be verified right now. Technical administrators should review storage health.",
                    0, 1, clock.instant());
        }

        int warning = 0;
        int critical = 0;
        for (StorageVolumeView view : views) {
            if (view.volume().state() == StorageVolumeState.OFFLINE) continue;
            if (view.observationError() != null || view.stopWriteThresholdReached()) critical++;
            else if (view.warningThresholdReached()) warning++;
        }
        if (critical > 0) {
            return new CapacityBanner("CRITICAL", true,
                    "Document storage requires immediate technical attention. New document custody may be restricted.",
                    warning, critical, clock.instant());
        }
        if (warning > 0) {
            return new CapacityBanner("WARNING", true,
                    "Document storage has reached its configured capacity warning threshold.",
                    warning, 0, clock.instant());
        }
        return new CapacityBanner("NORMAL", false, null, 0, 0, clock.instant());
    }

    /**
     * Task 0027 (0.4, separation rule 4): Problems never show a file name, at any level (none is read). Each document
     * problem carries its effective level instead, with its received date and page count; the record's primary
     * identifier is in problemRecords. A level that can't be worked out is left empty. Counts are unchanged.
     */
    public OperationsSummary summary(UUID tenantId) {
        OperationsSummary full = summaryWithoutLevels(tenantId);
        List<com.sdv.platform.application.access.DocumentAccessGuard.DocumentLevelRef> refs = new java.util.ArrayList<>();
        full.processingFailures().forEach(f -> refs.add(new com.sdv.platform.application.access.DocumentAccessGuard
                .DocumentLevelRef(f.documentId(), f.sourceId(), f.submissionId(), f.sensitivityLevel())));
        full.stuckDocuments().forEach(s -> refs.add(new com.sdv.platform.application.access.DocumentAccessGuard
                .DocumentLevelRef(s.documentId(), s.sourceId(), s.submissionId(), s.sensitivityLevel())));
        java.util.Map<UUID, com.sdv.platform.domain.document.SensitivityLevel> levels;
        try {
            levels = refs.isEmpty() ? java.util.Map.of() : access.effectiveLevels(tenantId, refs);
        } catch (RuntimeException ex) {
            levels = java.util.Map.of(); // no level known: shown as unknown, never guessed
        }
        java.util.Map<UUID, com.sdv.platform.domain.document.SensitivityLevel> known = levels;
        List<OperationalRepository.ProcessingFailure> failures = full.processingFailures().stream()
                .map(f -> f.withLevel(known.get(f.documentId()))).toList();
        List<OperationalRepository.StuckDocument> stuck = full.stuckDocuments().stream()
                .map(s -> s.withLevel(known.get(s.documentId()))).toList();
        return new OperationsSummary(full.overallStatus(), full.observedAt(), full.application(), full.database(),
                full.keyService(), full.storage(), full.dataObservations(), full.storageVolumes(), full.processingFailureCount(), failures,
                full.stuckDocumentCount(), stuck, full.attentionSubmissionCount(), full.attentionSubmissions(),
                full.problemRecords(), full.unidentifiedIntakeAttemptCount(), full.unidentifiedIntakeAttempts(),
                full.busyAnswers());
    }

    private OperationsSummary summaryWithoutLevels(UUID tenantId) {
        requireActiveTenant(tenantId);
        Instant now = clock.instant();
        long started = System.nanoTime();
        ComponentHealth database = databaseHealth();
        ComponentHealth key = keyHealth(now);

        Instant storageCheckedAt = clock.instant();
        long storageStarted = System.nanoTime();
        SectionResult<StorageVolumeStatus> storageRead = storageStatuses(tenantId);
        ComponentHealth storageHealth = storageHealth(storageRead, storageCheckedAt, storageStarted);
        IncidentResult<OperationalRepository.ProcessingFailure> failures = incidentSection(
                "processing-failures",
                () -> repository.countProcessingFailures(tenantId),
                () -> repository.findProcessingFailures(tenantId, INCIDENT_LIMIT));
        IncidentResult<OperationalRepository.StuckDocument> stuck = incidentSection(
                "stuck-documents",
                () -> repository.countStuckDocuments(
                        tenantId, now.minus(PROCESSING_STUCK_AFTER), now.minus(TRANSITION_STUCK_AFTER)),
                () -> repository.findStuckDocuments(
                        tenantId, now.minus(PROCESSING_STUCK_AFTER), now.minus(TRANSITION_STUCK_AFTER), INCIDENT_LIMIT));
        IncidentResult<OperationalRepository.AttentionSubmission> incomplete = incidentSection(
                "attention-submissions",
                () -> repository.countAttentionSubmissions(tenantId, now),
                () -> repository.findAttentionSubmissions(tenantId, now, INCIDENT_LIMIT));

        // Task 0039: intake attempts with no known sending system (a failed sign-in, for example), the last 7 days.
        Instant attemptsSince = now.minus(UNIDENTIFIED_DAYS);
        IncidentResult<UnidentifiedIntakeAttemptRepository.Attempt> attempts = unidentified == null
                ? new IncidentResult<>(0L, List.of(), OperationalDataObservation.available("unidentified-intake-attempts"))
                : incidentSection("unidentified-intake-attempts",
                        () -> unidentified.count(tenantId, attemptsSince),
                        () -> unidentified.findRecent(tenantId, attemptsSince, UNIDENTIFIED_LIMIT));

        List<OperationalDataObservation> observations = List.of(
                storageRead.observation(), failures.observation(), stuck.observation(), incomplete.observation(),
                attempts.observation());

        boolean dataDegraded = observations.stream().anyMatch(OperationalDataObservation::degraded);
        boolean storageCritical = storageRead.items().stream()
                .anyMatch(v -> v.health().equals("DOWN") || v.stopWriteThresholdReached());
        boolean storageWarning = storageRead.items().stream().anyMatch(StorageVolumeStatus::warningThresholdReached);
        boolean incidentsPresent = positive(failures.count()) || positive(stuck.count()) || positive(incomplete.count());

        String overall = database.status().equals("DOWN") || key.status().equals("DOWN") || storageCritical
                ? "DOWN"
                : (dataDegraded || key.status().equals("NOT_CONFIGURED") || storageWarning || incidentsPresent)
                    ? "ATTENTION" : "UP";

        // The record behind each problem (task 0011); a failed lookup leaves the problems as they are.
        java.util.Map<UUID, UUID> submissions = new java.util.LinkedHashMap<>();
        failures.items().forEach(f -> submissions.putIfAbsent(f.submissionId(), f.sourceId()));
        stuck.items().forEach(s -> submissions.putIfAbsent(s.submissionId(), s.sourceId()));
        incomplete.items().forEach(a -> submissions.putIfAbsent(a.submissionId(), a.sourceId()));
        java.util.Map<UUID, ProblemRecordResolver.ProblemRecord> records;
        try {
            records = submissions.isEmpty() ? java.util.Map.of() : problemRecords.resolve(tenantId, submissions);
        } catch (RuntimeException ex) {
            records = java.util.Map.of();
        }

        // Task 0125 (Q-16): Vero's own row has no separate probe; its time is how long the server took to gather
        // this health answer (the other checks included), measured here, checked at the start of the answer.
        ComponentHealth application = new ComponentHealth("application", "UP", "SDV application is serving requests.",
                now, millisSince(started), now);
        return new OperationsSummary(overall, now, application, database, key, storageHealth, observations,
                storageRead.items(),
                failures.count(), failures.items(), stuck.count(), stuck.items(), incomplete.count(), incomplete.items(),
                records, attempts.count(), attempts.items(),
                busyAnswers == null ? BusyAnswers.Count.NONE : busyAnswers.count());
    }

    private static boolean positive(Long value) {
        return value != null && value > 0;
    }

    private <T> IncidentResult<T> incidentSection(String section, LongSupplier countSupplier, ListSupplier<T> listSupplier) {
        try {
            long count = countSupplier.get();
            List<T> items = List.copyOf(listSupplier.get());
            return new IncidentResult<>(count, items, OperationalDataObservation.available(section));
        } catch (RuntimeException ex) {
            return new IncidentResult<>(null, List.of(), OperationalDataObservation.degraded(section));
        }
    }

    private void requireActiveTenant(UUID tenantId) {
        var tenant = ActiveTenant.require(tenants, tenantId);
    }

    /*
     * Task 0125 (Q-16): each service check is timed by the server (a monotonic clock, whole milliseconds) and
     * carries the instant it ran. A check that fails without an answer has no response time (null): no time is
     * made up. Nothing here is cached, so the instant is always that of the real check.
     */
    private ComponentHealth databaseHealth() {
        Instant at = clock.instant();
        long started = System.nanoTime();
        try {
            boolean up = repository.databaseAvailable();
            Long took = millisSince(started);
            return up
                    ? new ComponentHealth("database", "UP", "PostgreSQL check succeeded.", at, took, at)
                    : new ComponentHealth("database", "DOWN", "PostgreSQL check failed.", at, took, at);
        } catch (RuntimeException ex) {
            return new ComponentHealth("database", "DOWN", "PostgreSQL check failed.", at, null, at);
        }
    }

    private ComponentHealth keyHealth(Instant now) {
        Instant at = clock.instant();
        long started = System.nanoTime();
        try {
            KeyServiceHealthProbe.Health health = keyHealth.check();
            Long took = millisSince(started);
            // The probe's own instant is the time of its real check; it is used when the probe gives one.
            Instant checked = health.observedAt() == null ? at : health.observedAt();
            return new ComponentHealth("key-service", health.status().name(), health.message(), health.observedAt(),
                    took, checked);
        } catch (RuntimeException ex) {
            return new ComponentHealth("key-service", "DOWN", "Key service health check failed.", now, null, at);
        }
    }

    /**
     * Task 0125 (Q-16): storage as one service. DOWN when the volumes could not be read or none can store (no ACTIVE
     * volume that answers and is below its stop-write mark); NOT_CONFIGURED with no volume; WARNING when any volume that is not
     * OFFLINE is not UP; UP otherwise. The time is that of reading and inspecting every volume.
     */
    private ComponentHealth storageHealth(SectionResult<StorageVolumeStatus> read, Instant at, long started) {
        if (read.observation().degraded()) {
            return new ComponentHealth("storage", "DOWN", "Storage volumes could not be read.", at, null, at);
        }
        Long took = millisSince(started);
        List<StorageVolumeStatus> volumes = read.items();
        if (volumes.isEmpty()) {
            return new ComponentHealth("storage", "NOT_CONFIGURED", "No storage volume is set up.", at, took, at);
        }
        boolean canStore = volumes.stream().anyMatch(v -> v.state().equals(StorageVolumeState.ACTIVE.name())
                && (v.health().equals("UP") || v.health().equals("WARNING")));
        if (!canStore) {
            return new ComponentHealth("storage", "DOWN", "No storage volume can store documents.", at, took, at);
        }
        boolean attention = volumes.stream().anyMatch(v -> !v.health().equals("UP") && !v.health().equals("OFFLINE"));
        return attention
                ? new ComponentHealth("storage", "WARNING", "A storage volume needs attention.", at, took, at)
                : new ComponentHealth("storage", "UP", "Storage volumes answer.", at, took, at);
    }

    private static Long millisSince(long startedNanos) {
        return Math.max(0L, (System.nanoTime() - startedNanos) / 1_000_000L);
    }

    private SectionResult<StorageVolumeStatus> storageStatuses(UUID tenantId) {
        try {
            List<StorageVolumeStatus> items = storage.list(tenantId).stream().map(view -> {
                StorageCapacitySnapshot capacity = view.capacity();
                String health;
                if (view.volume().state() == StorageVolumeState.OFFLINE) health = "OFFLINE";
                else if (view.observationError() != null) health = "DOWN";
                else if (view.stopWriteThresholdReached()) health = "CRITICAL";
                else if (view.warningThresholdReached()) health = "WARNING";
                else health = "UP";
                return new StorageVolumeStatus(
                        view.volume().volumeId(), view.volume().displayName(), view.volume().providerId(),
                        view.volume().rootPath(), view.volume().state().name(), view.volume().priority(),
                        view.volume().warningPercent(), view.volume().stopWritePercent(), health,
                        capacity == null ? null : capacity.totalBytes(),
                        capacity == null ? null : capacity.usableBytes(),
                        capacity == null ? null : capacity.usedPercent(),
                        capacity != null && capacity.writable(),
                        view.warningThresholdReached(), view.stopWriteThresholdReached(), view.observationError(),
                        capacity == null ? null : capacity.observedAt());
            }).toList();
            return new SectionResult<>(items, OperationalDataObservation.available("storage-volumes"));
        } catch (RuntimeException ex) {
            return new SectionResult<>(List.of(), OperationalDataObservation.degraded("storage-volumes"));
        }
    }

    private record SectionResult<T>(List<T> items, OperationalDataObservation observation) { }
    private record IncidentResult<T>(Long count, List<T> items, OperationalDataObservation observation) { }

    @FunctionalInterface private interface LongSupplier { long get(); }
    @FunctionalInterface private interface ListSupplier<T> { List<T> get(); }

    public record CapacityBanner(
            String severity,
            boolean visible,
            String message,
            int warningVolumeCount,
            int criticalVolumeCount,
            Instant observedAt) { }

    /**
     * One service's health. Task 0125 (Q-16): {@code responseTimeMs} is how long the server's own check of this
     * service took (null when it couldn't be measured); {@code lastCheckedAt} is the server's instant of that check.
     */
    public record ComponentHealth(String component, String status, String message, Instant observedAt,
                                  Long responseTimeMs, Instant lastCheckedAt) { }

    public record OperationalDataObservation(String section, String status, String message) {
        private static OperationalDataObservation available(String section) {
            return new OperationalDataObservation(section, "AVAILABLE", "Operational data is available.");
        }
        private static OperationalDataObservation degraded(String section) {
            return new OperationalDataObservation(section, "DEGRADED",
                    "Operational data could not be read completely. Retry or investigate the underlying service.");
        }
        public boolean degraded() { return "DEGRADED".equals(status); }
    }

    public record StorageVolumeStatus(
            UUID volumeId,
            String displayName,
            String providerId,
            String rootPath,
            String state,
            int priority,
            int warningPercent,
            int stopWritePercent,
            String health,
            Long totalBytes,
            Long usableBytes,
            Integer usedPercent,
            boolean writable,
            boolean warningThresholdReached,
            boolean stopWriteThresholdReached,
            String observationError,
            Instant observedAt) { }

    public record OperationsSummary(
            String overallStatus,
            Instant observedAt,
            ComponentHealth application,
            ComponentHealth database,
            ComponentHealth keyService,
            /* Task 0125 (Q-16): the storage volumes as one service. */
            ComponentHealth storage,
            List<OperationalDataObservation> dataObservations,
            List<StorageVolumeStatus> storageVolumes,
            Long processingFailureCount,
            List<OperationalRepository.ProcessingFailure> processingFailures,
            Long stuckDocumentCount,
            List<OperationalRepository.StuckDocument> stuckDocuments,
            Long attentionSubmissionCount,
            List<OperationalRepository.AttentionSubmission> attentionSubmissions,
            /* Keyed by submission ID: the record and sending system behind each problem. */
            java.util.Map<UUID, ProblemRecordResolver.ProblemRecord> problemRecords,
            /*
             * Task 0039: intake attempts with no known sending system in the last 7 days (this tenant's and those
             * with no tenant), newest first, at most 50: time, caller's address, Vero address, code, reference.
             */
            Long unidentifiedIntakeAttemptCount,
            List<UnidentifiedIntakeAttemptRepository.Attempt> unidentifiedIntakeAttempts,
            /*
             * Task 0040 part 2 (owner answer 4 to report 0040 part 2): busy answers (503 SDV-SYS-018) from this Vero
             * process, in the last hour and since it started. Vero-wide, not this tenant's alone.
             */
            BusyAnswers.Count busyAnswers) {
        public OperationsSummary {
            dataObservations = List.copyOf(dataObservations);
            storageVolumes = List.copyOf(storageVolumes);
            processingFailures = List.copyOf(processingFailures);
            stuckDocuments = List.copyOf(stuckDocuments);
            attentionSubmissions = List.copyOf(attentionSubmissions);
            problemRecords = java.util.Map.copyOf(problemRecords);
            unidentifiedIntakeAttempts = List.copyOf(unidentifiedIntakeAttempts);
        }
    }
}
