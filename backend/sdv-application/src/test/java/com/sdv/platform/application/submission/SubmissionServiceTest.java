package com.sdv.platform.application.submission;

import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.IngestionSourceRepository;
import com.sdv.platform.application.port.MetadataFieldDefinitionRepository;
import com.sdv.platform.application.port.RecordSensitivityRepository;
import com.sdv.platform.application.port.RecordValuesPort;
import com.sdv.platform.application.port.SubmissionRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.document.Document;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.domain.metadata.MetadataFieldDefinition;
import com.sdv.platform.domain.metadata.MetadataFieldType;
import com.sdv.platform.domain.metadata.MetadataNormalization;
import com.sdv.platform.domain.metadata.MetadataSearchMode;
import com.sdv.platform.domain.source.IngestionSource;
import com.sdv.platform.domain.source.IngestionSourceAuthType;
import com.sdv.platform.domain.source.IngestionSourceStatus;
import com.sdv.platform.domain.source.SourceLimits;
import com.sdv.platform.domain.submission.Submission;
import com.sdv.platform.domain.submission.SubmissionExpectedDocument;
import com.sdv.platform.domain.tenant.Tenant;
import com.sdv.platform.domain.tenant.TenantGuardrails;
import com.sdv.platform.domain.tenant.TenantStatus;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class SubmissionServiceTest {
    private static final Instant NOW = Instant.parse("2026-09-23T00:00:00Z");

    @Test
    void exactRetryReturnsOriginalSubmissionEvenAfterMetadataConfigurationChanges() {
        UUID tenantId = UUID.randomUUID();
        UUID sourceId = UUID.randomUUID();
        Tenant tenant = tenant(tenantId);
        IngestionSource source = source(tenantId, sourceId);
        MutableDefinitionRepository definitions = new MutableDefinitionRepository(
                List.of(contractDefinition(tenantId, sourceId, 1, true)));
        MemorySubmissionRepository submissions = new MemorySubmissionRepository();
        List<AuditEvent> audit = new ArrayList<>();

        SubmissionService service = new SubmissionService(
                id -> id.equals(tenantId) ? Optional.of(tenant) : Optional.empty(),
                new OneSourceRepository(source), definitions, submissions, new EmptyDocumentIntakeRepository(),
                new NoRecordLevelRepository(), audit::add, RecordValuesPort.NONE, null, Clock.fixed(NOW, ZoneOffset.UTC));

        CreateSubmissionCommand command = command("source-submission-1", "9375-5221-2763");
        SubmissionDetails created = service.create(tenantId, sourceId, command, "producer", "corr-1");
        assertFalse(created.idempotentReplay());
        assertEquals(Map.of("contractNumber", "9375-5221-2763"), created.metadata());

        // A later configuration revision must not make an exact retry revalidate/rewrite history.
        definitions.values = List.of();
        SubmissionDetails replay = service.create(tenantId, sourceId, command, "producer", "corr-2");
        assertTrue(replay.idempotentReplay());
        assertEquals(created.submission().submissionId(), replay.submission().submissionId());
        assertEquals(created.metadata(), replay.metadata());
        assertTrue(audit.getFirst().safeDetailsJson().contains("\"fields\":[\"contractNumber\"]"), "the fields delivered, never a value");
        assertFalse(audit.getFirst().safeDetailsJson().contains("9375"));
        assertEquals(1, audit.size(), "An idempotent replay must not append a second SUBMISSION_CREATED event.");
    }

    @Test
    void sameSourceSubmissionIdWithDifferentCreateRequestFailsClosed() {
        UUID tenantId = UUID.randomUUID();
        UUID sourceId = UUID.randomUUID();
        MemorySubmissionRepository submissions = new MemorySubmissionRepository();
        SubmissionService service = new SubmissionService(
                id -> Optional.of(tenant(tenantId)),
                new OneSourceRepository(source(tenantId, sourceId)),
                new MutableDefinitionRepository(List.of(contractDefinition(tenantId, sourceId, 1, true))),
                submissions, new EmptyDocumentIntakeRepository(), new NoRecordLevelRepository(), event -> { },
                RecordValuesPort.NONE, null, Clock.fixed(NOW, ZoneOffset.UTC));

        service.create(tenantId, sourceId, command("same-id", "9375-5221-2763"), "producer", "corr-1");
        CreateSubmissionCommand changed = new CreateSubmissionCommand(
                "same-id", 3, List.of("doc-a"), Map.of("contractNumber", "9375-5221-2763"));

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> service.create(tenantId, sourceId, changed, "producer", "corr-2"));
        assertTrue(ex.getMessage().contains("different submission create request"));
        assertEquals(1, submissions.values.size());
    }

    @Test
    void firstCreateUsesCurrentMetadataRules() {
        UUID tenantId = UUID.randomUUID();
        UUID sourceId = UUID.randomUUID();
        MutableDefinitionRepository definitions = new MutableDefinitionRepository(
                List.of(contractDefinition(tenantId, sourceId, 4, true)));
        MemorySubmissionRepository submissions = new MemorySubmissionRepository();
        SubmissionService service = new SubmissionService(
                id -> Optional.of(tenant(tenantId)),
                new OneSourceRepository(source(tenantId, sourceId)), definitions,
                submissions, new EmptyDocumentIntakeRepository(), new NoRecordLevelRepository(), event -> { },
                RecordValuesPort.NONE, null, Clock.fixed(NOW, ZoneOffset.UTC));

        assertThrows(IllegalArgumentException.class, () -> service.create(
                tenantId, sourceId,
                new CreateSubmissionCommand("bad", 1, List.of(), Map.of("contractNumber", "123")),
                "producer", "corr"));

        SubmissionDetails good = service.create(
                tenantId, sourceId, command("good", "9375-5221-2763"), "producer", "corr");
        assertEquals(Map.of("contractNumber", "9375-5221-2763"), good.metadata());
    }

    private static CreateSubmissionCommand command(String sourceSubmissionId, String contractNumber) {
        return new CreateSubmissionCommand(
                sourceSubmissionId, 2, List.of("doc-a"), Map.of("contractNumber", contractNumber));
    }

    private static Tenant tenant(UUID tenantId) {
        return new Tenant(tenantId, "tenant", "Tenant", TenantStatus.ACTIVE,
                TenantGuardrails.defaults(), NOW, NOW);
    }

    private static IngestionSource source(UUID tenantId, UUID sourceId) {
        return new IngestionSource(sourceId, tenantId, "source", "Source", IngestionSourceStatus.ACTIVE,
                IngestionSourceAuthType.OAUTH2_CLIENT_CREDENTIALS, "vault://source",
                new SourceLimits(null, null, 10, null, null), NOW, NOW);
    }

    private static MetadataFieldDefinition contractDefinition(UUID tenantId, UUID sourceId, int version, boolean required) {
        return new MetadataFieldDefinition(
                UUID.randomUUID(), tenantId, sourceId, "contractNumber", version, "Contract Number",
                MetadataFieldType.TEXT, required, true, true, MetadataNormalization.DIGITS_ONLY,
                MetadataSearchMode.EXACT, "{\"exactLength\":12}", true, NOW, null, NOW);
    }

    private static final class OneSourceRepository implements IngestionSourceRepository {
        private final IngestionSource source;
        private OneSourceRepository(IngestionSource source) { this.source = source; }
        @Override public List<IngestionSource> findAll(UUID tenantId) { return source.tenantId().equals(tenantId) ? List.of(source) : List.of(); }
        @Override public Optional<IngestionSource> findById(UUID tenantId, UUID sourceId) {
            return source.tenantId().equals(tenantId) && source.sourceId().equals(sourceId) ? Optional.of(source) : Optional.empty();
        }
        @Override public Optional<IngestionSource> findByKey(UUID tenantId, String sourceKey) { return Optional.empty(); }
        @Override public void insert(IngestionSource source) { throw new UnsupportedOperationException(); }
        @Override public void update(IngestionSource source) { throw new UnsupportedOperationException(); }
    }

    private static final class MutableDefinitionRepository implements MetadataFieldDefinitionRepository {
        private List<MetadataFieldDefinition> values;
        private MutableDefinitionRepository(List<MetadataFieldDefinition> values) { this.values = values; }
        @Override public List<MetadataFieldDefinition> findCurrent(UUID tenantId, UUID sourceId) {
            return values.stream().filter(MetadataFieldDefinition::active).toList();
        }
        @Override public List<MetadataFieldDefinition> findHistory(UUID tenantId, UUID sourceId, String fieldKey) { return values; }
        @Override public Optional<MetadataFieldDefinition> findCurrent(UUID tenantId, UUID sourceId, String fieldKey) {
            return values.stream().filter(MetadataFieldDefinition::active).filter(v -> v.fieldKey().equals(fieldKey)).findFirst();
        }
        @Override public void insert(MetadataFieldDefinition definition) { throw new UnsupportedOperationException(); }
    }

    private static final class MemorySubmissionRepository implements SubmissionRepository {
        private final Map<String, Submission> values = new LinkedHashMap<>();
        private final Map<UUID, List<SubmissionExpectedDocument>> expected = new LinkedHashMap<>();

        @Override public InsertResult insertIfAbsent(Submission candidate) {
            String key = key(candidate.tenantId(), candidate.sourceId(), candidate.sourceSubmissionId());
            Submission existing = values.get(key);
            if (existing != null) return new InsertResult(existing, false);
            values.put(key, candidate);
            return new InsertResult(candidate, true);
        }
        @Override public Optional<Submission> findById(UUID tenantId, UUID sourceId, UUID submissionId) {
            return values.values().stream().filter(v -> v.tenantId().equals(tenantId))
                    .filter(v -> v.sourceId().equals(sourceId)).filter(v -> v.submissionId().equals(submissionId)).findFirst();
        }
        @Override public Optional<Submission> findBySourceIdentity(UUID tenantId, UUID sourceId, String sourceSubmissionId) {
            return Optional.ofNullable(values.get(key(tenantId, sourceId, sourceSubmissionId)));
        }
        @Override public List<SubmissionExpectedDocument> findExpectedDocuments(UUID tenantId, UUID submissionId) {
            return expected.getOrDefault(submissionId, List.of());
        }
        @Override public void insertExpectedDocuments(List<SubmissionExpectedDocument> documents) {
            if (!documents.isEmpty()) expected.put(documents.getFirst().submissionId(), List.copyOf(documents));
        }
        private static String key(UUID tenantId, UUID sourceId, String sourceSubmissionId) {
            return tenantId + "|" + sourceId + "|" + sourceSubmissionId;
        }
    }

    /** Task 0136: these tests read no documents; moved here from SubmissionService's old test-only constructor. */
    private static final class EmptyDocumentIntakeRepository implements DocumentIntakeRepository {
        @Override public Submission lockSubmission(UUID tenantId, UUID sourceId, UUID submissionId) {
            throw new UnsupportedOperationException();
        }
        @Override public java.util.Optional<Document> findDocumentById(UUID tenantId, UUID sourceId, UUID submissionId, UUID documentId) {
            return java.util.Optional.empty();
        }
        @Override public java.util.Optional<Document> findDocumentByIdForTenant(UUID tenantId, UUID documentId) {
            return java.util.Optional.empty();
        }
        @Override public java.util.Optional<Document> findBySourceDocumentId(UUID tenantId, UUID sourceId, UUID submissionId, String sourceDocumentId) {
            return java.util.Optional.empty();
        }
        @Override public java.util.Optional<Document> findByProducerIdempotencyKey(UUID tenantId, UUID sourceId, UUID submissionId, String producerIdempotencyKey) {
            return java.util.Optional.empty();
        }
        @Override public List<Document> findDocuments(UUID tenantId, UUID sourceId, UUID submissionId) {
            return List.of();
        }
        @Override public long sumContentBytes(UUID tenantId, UUID submissionId) { return 0L; }
        @Override public long countReceived(UUID tenantId, UUID submissionId) { return 0L; }
        @Override public java.util.Optional<Document> findDuplicateOf(UUID tenantId, UUID sourceId, java.util.Collection<UUID> submissionIds, String contentSha256) { return java.util.Optional.empty(); }
        @Override public java.util.Optional<Document> findCorrectedOriginalOf(UUID tenantId, UUID sourceId, java.util.Collection<UUID> submissionIds, String contentSha256) { return java.util.Optional.empty(); }
        @Override public void lockDuplicateCheck(UUID tenantId, UUID sourceId, UUID recordId, String contentSha256) { throw new UnsupportedOperationException(); }
        @Override public java.util.Optional<DuplicateReceipt> findDuplicateReceipt(UUID tenantId, UUID submissionId, String sourceDocumentId, String producerIdempotencyKey) { return java.util.Optional.empty(); }
        @Override public void insertDuplicateReceipt(DuplicateReceipt receipt) { throw new UnsupportedOperationException(); }
        @Override public void insertUncorrectedCopyNotice(UUID noticeId, UUID tenantId, UUID sourceId, UUID submissionId,
                                                         UUID auditEventId, java.time.Instant createdAt) {
            throw new UnsupportedOperationException();
        }
        @Override public void insertDocument(Document document) { throw new UnsupportedOperationException(); }
        @Override public void insertStorageRef(com.sdv.platform.domain.document.DocumentStorageRef storageRef) { throw new UnsupportedOperationException(); }
        @Override public void insertCryptoMetadata(com.sdv.platform.domain.document.DocumentCryptoMetadata cryptoMetadata) { throw new UnsupportedOperationException(); }
        @Override public java.util.Optional<com.sdv.platform.domain.document.DocumentStorageRef> findStorageRef(UUID tenantId, UUID documentId) { return java.util.Optional.empty(); }
        @Override public java.util.Optional<com.sdv.platform.domain.document.DocumentCryptoMetadata> findCryptoMetadata(UUID tenantId, UUID documentId) { return java.util.Optional.empty(); }
        @Override public void markExpectedDocumentReceived(UUID tenantId, UUID submissionId, String sourceDocumentId, UUID documentId, Instant receivedAt) { }
        @Override public void updateSubmissionAfterReceipt(UUID tenantId, UUID sourceId, UUID submissionId, int expectedDocumentCount, Instant activityAt) { }
        @Override public boolean transitionDocumentToProcessing(UUID tenantId, UUID sourceId, UUID submissionId, UUID documentId, Instant processingAt) { return false; }
        @Override public void markDocumentAvailable(UUID tenantId, UUID sourceId, UUID submissionId, UUID documentId, Instant availableAt, Integer pageCount) { }
        @Override public void markDocumentProcessingFailed(UUID tenantId, UUID sourceId, UUID submissionId, UUID documentId, String errorCode) { }
        @Override public void markSubmissionIncompleteIfDue(UUID tenantId, UUID sourceId, UUID submissionId, Instant cutoff) { }
    }

    /** No record levels can be stored, so one sent fails (fail closed). */
    private static final class NoRecordLevelRepository implements RecordSensitivityRepository {
        private static UnsupportedOperationException unavailable() {
            return new UnsupportedOperationException("Record sensitivity levels are not available here.");
        }
        @Override public boolean insertIfAbsent(NewRecordLevel level) { throw unavailable(); }
        @Override public java.util.Optional<StoredRecordLevel> lockByKey(UUID tenantId, UUID sourceId, UUID recordId) {
            throw unavailable();
        }
        @Override public void raise(UUID tenantId, UUID recordLevelId, SensitivityLevel level, String setBy, Instant updatedAt) {
            throw unavailable();
        }
        @Override public long countForSource(UUID tenantId, UUID sourceId) { throw unavailable(); }
    }
}
