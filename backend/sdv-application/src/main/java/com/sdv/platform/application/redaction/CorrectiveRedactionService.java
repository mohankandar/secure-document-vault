package com.sdv.platform.application.redaction;

import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.application.port.HeldRedactionRepository;
import com.sdv.platform.application.approvals.AccessRequestService;
import com.sdv.platform.application.access.ActiveTenant;

import com.sdv.platform.domain.error.InternalCheckFailed;
import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.sdv.platform.application.pdf.PdfWork;
import com.sdv.platform.application.port.*;
import com.sdv.platform.application.storage.StoragePlacementService;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.document.*;
import com.sdv.platform.domain.source.IngestionSource;
import com.sdv.platform.domain.storage.StorageVolume;
import com.sdv.platform.domain.tenant.Tenant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;

@Service
public class CorrectiveRedactionService {
    private static final int MAX_REGIONS = 100;
    private static final int MAX_REASON_LENGTH = 1000;
    private static final int RECOVERY_STALE_AFTER_MINUTES = 10;

    private final TenantRepository tenants;
    private final IngestionSourceRepository sources;
    private final DocumentIntakeRepository documents;
    private final DocumentRedactionRepository redactions;
    private final StorageVolumeRepository volumes;
    private final StoragePlacementService placement;
    private final List<StorageProvider> storageProviders;
    private final StreamingCryptoPort crypto;
    private final PdfSanitizingRedactor sanitizer;
    private final AuditEventPort audit;
    private final DocumentAccessGuard access;
    private final TransactionTemplate transactions;
    private final PdfWork work;
    private final HeldRedactionRepository held;
    private final ErasePort erase;
    private final AccessRequestService requests;
    private final ObjectMapper json = VeroJson.mapper();
    private final Clock clock = Clock.systemUTC();

    public CorrectiveRedactionService(
            TenantRepository tenants,
            IngestionSourceRepository sources,
            DocumentIntakeRepository documents,
            DocumentRedactionRepository redactions,
            StorageVolumeRepository volumes,
            StoragePlacementService placement,
            List<StorageProvider> storageProviders,
            StreamingCryptoPort crypto,
            PdfSanitizingRedactor sanitizer,
            AuditEventPort audit,
            PlatformTransactionManager transactionManager,
            DocumentAccessGuard access,
            PdfWork work,
            HeldRedactionRepository held,
            AccessRequestService requests,
            ErasePort erase) {
        this.erase = Objects.requireNonNull(erase, "erase");
        this.held = Objects.requireNonNull(held, "held");
        this.requests = Objects.requireNonNull(requests, "requests");
        this.work = Objects.requireNonNull(work, "work");
        this.tenants = tenants;
        this.sources = sources;
        this.documents = documents;
        this.redactions = redactions;
        this.volumes = volumes;
        this.placement = placement;
        this.storageProviders = List.copyOf(storageProviders);
        this.crypto = crypto;
        this.sanitizer = sanitizer;
        this.audit = audit;
        this.access = java.util.Objects.requireNonNull(access, "access");
        this.transactions = new TransactionTemplate(transactionManager);
    }

    private static final java.time.Duration REDACTION_LIMIT = java.time.Duration.ofMinutes(10);

    public RedactionResult redact(UUID tenantId, UUID documentId, String reason, boolean confirmed,
                                  List<RedactionRegion> requestedRegions, Clearance clearance,
                                  String actorId, String actorName, String correlationId) {
        if (!confirmed) throw new IllegalArgumentException("Permanent corrective redaction requires explicit confirmation.");
        String normalizedReason = normalizeReason(reason);
        List<RedactionRegion> regions = normalizeRegions(requestedRegions);
        String regionsJson = toJson(regions);
        String requestSha = requestSha256(normalizedReason, regions);

        Document current = documents.findDocumentByIdForTenant(tenantId, documentId)
                .orElseThrow(() -> new NoSuchElementException("Document not found."));
        // Task 0026: before anything else about the document is looked at or changed.
        SensitivityLevel level = access.requireOpenable(current, clearance, DocumentAccessGuard.Attempt.REDACT, actorId, correlationId);

        if (current.status() == DocumentStatus.REDACTION_PROCESSING) {
            RedactionOperation pending = redactions.findPending(tenantId, documentId)
                    .orElseThrow(() -> new RedactionFailedException(
                            "Document has an incomplete corrective-redaction state requiring operational recovery."));
            if (!pending.actorId().equals(actorId) || !pending.requestSha256().equals(requestSha)) {
                throw new IllegalStateException("A different corrective redaction is already in progress.");
            }
            UUID claimToken = UUID.randomUUID();
            RedactionOperation claimed = redactions.claimPendingForCompletion(tenantId, documentId, claimToken)
                    .orElseThrow(() -> new IllegalStateException(
                            "Corrective redaction is already being completed or recovered by another instance."));
            try {
                return completeStaged(claimed, regions.size(), correlationId);
            } catch (RuntimeException ex) {
                safeReleaseRecoveryClaim(claimed, claimToken);
                safeFailureAudit(tenantId, documentId, actorId, pending.operationId(), regions.size(), correlationId, ex);
                throw ex;
            }
        }
        if (current.status() != DocumentStatus.AVAILABLE) {
            throw new IllegalStateException("Only AVAILABLE documents may be permanently redacted.");
        }
        // Task 0066: on legal hold, a Business Admin approves first. Nothing is changed now.
        if (held.onHold(tenantId, documentId)) {
            AccessRequestService.RequestView asked = requests.requestHeldRedaction(tenantId, actorId, actorName, current, level,
                    normalizedReason, regionsJson, regions.size(), correlationId);
            return new RedactionResult(null, documentId, RedactionResult.APPROVAL_REQUESTED, regions.size(), null,
                    current.expiresAt(), asked.requestId());
        }
        return replace(current, normalizedReason, regions, regionsJson, requestSha, actorId, correlationId, null);
    }

    /** Task 0066: how often an approved redaction is tried before it is given up. */
    static final int MAX_ATTEMPTS = 5;

    public record ApplySweepResult(int taken, int applied, int failed) { }

    /** Task 0066: applies approved redactions of held documents; the originals are sealed. */
    public ApplySweepResult applyApproved(int limit) {
        int applied = 0, failed = 0;
        List<HeldRedactionRepository.Approved> taken = held.claimApproved(limit);
        for (HeldRedactionRepository.Approved a : taken) {
            String correlationId = "held-redaction-" + a.requestId();
            Document current = documents.findDocumentByIdForTenant(a.tenantId(), a.documentId()).orElse(null);
            if (current != null && current.status() == DocumentStatus.REDACTION_PROCESSING) {
                // Another redaction, or this one already staged: the recovery sweep finishes it.
                held.releaseClaim(a.tenantId(), a.requestId());
                continue;
            }
            int regionCount = 0;
            boolean givenUp = false;
            try {
                if (current == null || current.status() != DocumentStatus.AVAILABLE
                        || !Objects.equals(current.contentSha256(), a.contentSha256())) {
                    held.giveUp(a.tenantId(), a.requestId());
                    givenUp = true;
                    throw new IllegalStateException("The document changed since the redaction was asked for.");
                }
                List<RedactionRegion> regions = normalizeRegions(json.readValue(a.regionsJson(),
                        new tools.jackson.core.type.TypeReference<List<RedactionRegion>>() { }));
                regionCount = regions.size();
                replace(current, a.reason(), regions, toJson(regions), requestSha256(a.reason(), regions), a.requestedBy(),
                        correlationId, a.requestId());
                applied++;
            } catch (RuntimeException ex) {
                failed++;
                // replace() audits its own failures; these never reached it.
                if (regionCount == 0) safeFailureAudit(a.tenantId(), a.documentId(), a.requestedBy(), null, 0, correlationId, ex);
                // Task 0131 (#21): once, not again when the document had already changed.
                if (!givenUp && a.attempts() >= MAX_ATTEMPTS) held.giveUp(a.tenantId(), a.requestId());
            }
        }
        return new ApplySweepResult(taken.size(), applied, failed);
    }

    /** accessRequestId: the approved request of a held document (its original is sealed); null: the original is deleted. */
    private RedactionResult replace(Document current, String normalizedReason, List<RedactionRegion> regions, String regionsJson,
                                    String requestSha, String actorId, String correlationId, UUID accessRequestId) {
        UUID tenantId = current.tenantId(), documentId = current.documentId();

        Tenant tenant = ActiveTenant.require(tenants, tenantId);
        IngestionSource source = sources.findById(tenantId, current.sourceId())
                .orElseThrow(() -> new NoSuchElementException("Ingestion source not found."));

        DocumentStorageRef oldStorage = documents.findStorageRef(tenantId, documentId)
                .orElseThrow(() -> new RedactionFailedException("Document storage metadata is unavailable."));
        DocumentCryptoMetadata oldCrypto = documents.findCryptoMetadata(tenantId, documentId)
                .orElseThrow(() -> new RedactionFailedException("Document crypto metadata is unavailable."));
        StorageVolume oldVolume = volumes.findById(tenantId, oldStorage.storageVolumeId())
                .orElseThrow(() -> new RedactionFailedException("Document storage volume is unavailable."));
        StorageProvider oldProvider = provider(oldStorage.providerId());

        byte[] plaintext = null;
        byte[] sanitized = null;
        StorageProvider.StoredObject newStored = null;
        StorageVolume newVolume = null;
        StorageProvider newProvider = null;
        boolean staged = false;
        UUID operationId = UUID.randomUUID();

        try {
            plaintext = verifiedPlaintext(current, oldStorage, oldCrypto, oldVolume, oldProvider);
            // Task 0063: every page is drawn again, so this has a place (and a longer limit) of its own.
            byte[] original = plaintext;
            sanitized = work.run(tenantId + ":" + actorId, REDACTION_LIMIT,
                    () -> sanitizer.sanitize(original, regions, effectiveMaxPdfBytes(tenant, source)));
            String newContentSha = sha256(sanitized);

            newVolume = placement.select(tenantId, estimateEncryptedSize(sanitized.length)).volume();
            newProvider = provider(newVolume.providerId());

            final StreamingCryptoPort.CryptoEnvelope[] holder = new StreamingCryptoPort.CryptoEnvelope[1];
            byte[] replacementBytes = sanitized;
            newStored = newProvider.store(tenantId, newVolume, output ->
                    holder[0] = crypto.encrypt(StreamingCryptoPort.Binding.document(tenantId, documentId, oldCrypto.objectVersion() + 1), new ByteArrayInputStream(replacementBytes), output));
            StreamingCryptoPort.CryptoEnvelope envelope = Objects.requireNonNull(
                    holder[0], "Corrective-redaction encryption did not return envelope metadata.");

            if (newStored.sizeBytes() != envelope.encryptedSizeBytes()) {
                throw new RedactionFailedException("Replacement ciphertext size did not match crypto metadata.");
            }

            RedactionOperation operation = new RedactionOperation(
                    operationId, tenantId, documentId, current.sourceId(), current.submissionId(),
                    actorId, requestSha, normalizedReason, regionsJson,
                    oldStorage.providerId(), oldStorage.storageVolumeId(), oldStorage.objectKey(),
                    oldStorage.encryptedSizeBytes(), oldStorage.integrityValue(),
                    current.contentSha256(), Objects.requireNonNull(current.contentSizeBytes()),
                    newVolume.providerId(), newVolume.volumeId(), newStored.objectKey(),
                    envelope.encryptedSizeBytes(), envelope.ciphertextSha256(),
                    envelope.cryptoProfile(), envelope.cryptoVersion(), envelope.keyProviderId(),
                    envelope.protectedDataKeyReference(), envelope.keyProviderVersion(),
                    newContentSha, sanitized.length, clock.instant(), accessRequestId);

            Boolean stageResult = transactions.execute(status -> stage(operation, oldStorage, oldCrypto));
            staged = Boolean.TRUE.equals(stageResult);
            if (!staged) throw new IllegalStateException("Corrective redaction could not acquire the current document version.");
            UUID claimToken = UUID.randomUUID();
            RedactionOperation claimed = redactions.claimPendingForCompletion(tenantId, documentId, claimToken)
                    .orElseThrow(() -> new IllegalStateException("Corrective redaction could not acquire its completion lease."));
            try {
                return completeStaged(claimed, regions.size(), correlationId);
            } catch (RuntimeException ex) {
                safeReleaseRecoveryClaim(claimed, claimToken);
                throw ex;
            }
        } catch (RuntimeException ex) {
            if (!staged && newProvider != null && newVolume != null && newStored != null) {
                safeDelete(newProvider, tenantId, newVolume, newStored.objectKey());
            }
            safeFailureAudit(tenantId, documentId, actorId, operationId, regions.size(), correlationId, ex);
            throw ex;
        } catch (IOException ex) {
            if (!staged && newProvider != null && newVolume != null && newStored != null) {
                safeDelete(newProvider, tenantId, newVolume, newStored.objectKey());
            }
            safeFailureAudit(tenantId, documentId, actorId, operationId, regions.size(), correlationId, ex);
            throw new RedactionFailedException("Corrective redaction failed safely.", ex);
        } finally {
            if (plaintext != null) Arrays.fill(plaintext, (byte) 0);
            if (sanitized != null) Arrays.fill(sanitized, (byte) 0);
        }
    }

    public RecoverySweepResult recoverStale(int limit) {
        if (limit < 1 || limit > 100) throw new IllegalArgumentException("limit must be between 1 and 100.");
        UUID claimToken = UUID.randomUUID();
        List<RedactionOperation> claimed = redactions.claimStaleForRecovery(RECOVERY_STALE_AFTER_MINUTES, limit, claimToken);
        int completed = 0;
        int failed = 0;
        for (RedactionOperation operation : claimed) {
            int regionCount = 0;
            String recoveryCorrelationId = "redaction-recovery-" + operation.operationId();
            try {
                regionCount = regionCount(operation.regionsJson());
                completeStaged(operation, regionCount, recoveryCorrelationId);
                completed++;
            } catch (RuntimeException ex) {
                failed++;
                safeFailureAudit(operation.tenantId(), operation.documentId(), operation.actorId(),
                        operation.operationId(), regionCount, recoveryCorrelationId, ex);
                // Keep the DB-time claim in place as a bounded retry backoff. A crashed or
                // failed recovery becomes eligible again after the same 10-minute lease.
            }
        }
        return new RecoverySweepResult(claimed.size(), completed, failed);
    }

    private int regionCount(String regionsJson) {
        try {
            var node = json.readTree(regionsJson);
            if (!node.isArray()) throw new InternalCheckFailed("Stored redaction regions are not an array.");
            return node.size();
        } catch (JacksonException ex) {
            throw new InternalCheckFailed("Stored redaction regions cannot be parsed for recovery.", ex);
        }
    }

    private boolean stage(RedactionOperation operation, DocumentStorageRef expectedStorage,
                          DocumentCryptoMetadata expectedCrypto) {
        Document locked = redactions.lockDocument(operation.tenantId(), operation.documentId())
                .orElseThrow(() -> new NoSuchElementException("Document not found."));
        if (locked.status() != DocumentStatus.AVAILABLE
                || !Objects.equals(locked.contentSha256(), operation.oldContentSha256())) return false;
        // Task 0066: under the same row lock as placing a hold; a hold placed meanwhile needs the approval.
        if (operation.accessRequestId() == null && held.onHold(operation.tenantId(), operation.documentId())) {
            throw new CodedRefusal.Conflict(SdvErrorCode.HLD_009,
                    "This document was just put on legal hold, so it was not changed. Send the redaction again to ask for approval.");
        }

        DocumentStorageRef currentStorage = documents.findStorageRef(operation.tenantId(), operation.documentId())
                .orElseThrow(() -> new IllegalStateException("Document storage metadata disappeared."));
        DocumentCryptoMetadata currentCrypto = documents.findCryptoMetadata(operation.tenantId(), operation.documentId())
                .orElseThrow(() -> new IllegalStateException("Document crypto metadata disappeared."));
        if (!currentStorage.equals(expectedStorage) || !currentCrypto.equals(expectedCrypto)) return false;

        redactions.insertPending(operation);
        redactions.markRedactionProcessing(operation.tenantId(), operation.documentId(), operation.oldContentSha256());
        return true;
    }

    private RedactionResult completeStaged(RedactionOperation operation, int regionCount, String correlationId) {
        StorageVolume newVolume = volumes.findById(operation.tenantId(), operation.newStorageVolumeId())
                .orElseThrow(() -> new RedactionFailedException("Replacement storage volume is unavailable."));
        StorageProvider newProvider = provider(operation.newProviderId());
        verifyReplacementObject(operation, newVolume, newProvider);

        Instant completedAt = clock.instant();
        SealedCopy[] sealed = new SealedCopy[1];
        RedactionResult result;
        try {
            result = erase.inTurn(() -> transactions.execute(status -> finalizeTransaction(operation, regionCount, correlationId, completedAt, sealed)));
            if (result == null) throw new RedactionFailedException("Corrective redaction finalization returned no result.");
        } catch (RuntimeException ex) {
            // Not committed: the sealed copy belongs to nothing; the original is as it was and a later run seals it again.
            if (sealed[0] != null) safeDelete(sealed[0].provider(), operation.tenantId(), sealed[0].volume(), sealed[0].stored().objectKey());
            if (ex instanceof ErasePort.EraseFailed) throw new RedactionFailedException("Permanent redaction cannot complete until the prior ciphertext is removed.", ex);
            throw ex;
        }
        // Task 0076: committed, so the sealed copy is the original now. The old object's data key is gone from the database; what
        // a failed delete leaves behind can't be read by anyone.
        if (sealed[0] != null) safeDelete(sealed[0].provider(), operation.tenantId(), sealed[0].volume(), operation.oldObjectKey());
        return result;
    }

    /** The document's key row as it is now: before the switch, the old version's. */
    private DocumentCryptoMetadata crypto(RedactionOperation op) {
        return documents.findCryptoMetadata(op.tenantId(), op.documentId())
                .orElseThrow(() -> new RedactionFailedException("Document crypto metadata is unavailable."));
    }

    private record SealedCopy(StorageProvider provider, StorageVolume volume, StorageProvider.StoredObject stored, StreamingCryptoPort.CryptoEnvelope envelope) { }

    /**
     * Task 0076: the original under its sealed ID: read and checked as the document's, written again bound to the sealed ID, read
     * back and checked. Neither can then be put in the other's place.
     */
    private SealedCopy sealCopy(RedactionOperation op, DocumentCryptoMetadata oldCrypto, UUID sealedId) {
        StorageVolume volume = volumes.findById(op.tenantId(), op.oldStorageVolumeId())
                .orElseThrow(() -> new RedactionFailedException("Original storage volume is unavailable."));
        StorageProvider provider = provider(op.oldProviderId());
        StreamingCryptoPort.Binding asSealed = StreamingCryptoPort.Binding.sealed(op.tenantId(), op.documentId(), sealedId);
        DocumentStorageRef old = new DocumentStorageRef(op.documentId(), op.tenantId(), op.oldProviderId(), op.oldStorageVolumeId(),
                op.oldObjectKey(), op.oldEncryptedSizeBytes(), op.oldIntegrityValue());
        byte[] original = null;
        StorageProvider.StoredObject stored = null;
        try {
            original = verified(op.tenantId(), StreamingCryptoPort.Binding.document(op.tenantId(), op.documentId(), oldCrypto.objectVersion()), old, envelope(oldCrypto, old),
                    op.oldContentSha256(), op.oldContentSizeBytes(), volume, provider);
            byte[] bytes = original;
            StreamingCryptoPort.CryptoEnvelope[] holder = new StreamingCryptoPort.CryptoEnvelope[1];
            stored = provider.store(op.tenantId(), volume, output -> holder[0] = crypto.encrypt(asSealed, new ByteArrayInputStream(bytes), output));
            StreamingCryptoPort.CryptoEnvelope envelope = Objects.requireNonNull(holder[0], "Sealing did not return envelope metadata.");
            DocumentStorageRef copy = new DocumentStorageRef(op.documentId(), op.tenantId(), op.oldProviderId(), op.oldStorageVolumeId(),
                    stored.objectKey(), envelope.encryptedSizeBytes(), envelope.ciphertextSha256());
            Arrays.fill(verified(op.tenantId(), asSealed, copy, envelope, op.oldContentSha256(), op.oldContentSizeBytes(), volume, provider), (byte) 0);
            return new SealedCopy(provider, volume, stored, envelope);
        } catch (IOException | RuntimeException ex) {
            if (stored != null) safeDelete(provider, op.tenantId(), volume, stored.objectKey());
            throw new RedactionFailedException("The original could not be sealed; nothing was changed.", ex);
        } finally {
            if (original != null) Arrays.fill(original, (byte) 0);
        }
    }

    private byte[] verified(UUID tenantId, StreamingCryptoPort.Binding binding, DocumentStorageRef ref, StreamingCryptoPort.CryptoEnvelope envelope,
                            String contentSha256, long contentSize, StorageVolume volume, StorageProvider provider) throws IOException {
        if (contentSize <= 0 || contentSize > Integer.MAX_VALUE - 8L) throw new IOException("Document size is outside the in-memory boundary.");
        FixedPlaintextBuffer plaintext = new FixedPlaintextBuffer(Math.toIntExact(contentSize), contentSha256);
        try (InputStream raw = provider.open(tenantId, volume, ref.objectKey());
             DigestingCountingInputStream encrypted = new DigestingCountingInputStream(raw)) {
            crypto.decrypt(binding, envelope, encrypted, plaintext);
            plaintext.finish();
            if (encrypted.count() != ref.encryptedSizeBytes() || !encrypted.sha256().equals(ref.integrityValue())) {
                throw new IOException("Ciphertext no longer matches its metadata.");
            }
            return plaintext.take();
        } catch (IOException | RuntimeException ex) {
            plaintext.destroy();
            throw ex;
        }
    }

    private RedactionResult finalizeTransaction(RedactionOperation expected, int regionCount,
                                                String correlationId, Instant completedAt, SealedCopy[] sealed) {
        RedactionOperation pending = redactions.lockPending(expected.tenantId(), expected.documentId())
                .orElseThrow(() -> new RedactionFailedException("Pending corrective-redaction state is unavailable."));
        if (!pending.operationId().equals(expected.operationId())
                || !pending.requestSha256().equals(expected.requestSha256())) {
            throw new IllegalStateException("Corrective redaction pending state changed unexpectedly.");
        }

        Document locked = redactions.lockDocument(expected.tenantId(), expected.documentId())
                .orElseThrow(() -> new NoSuchElementException("Document not found."));
        if (locked.status() != DocumentStatus.REDACTION_PROCESSING) {
            throw new IllegalStateException("Document is not in corrective-redaction processing state.");
        }

        // Task 0066: decided here, under the document's row lock (placing a hold takes the same one): a held document's
        // original is sealed, also when the hold came while the redaction was running; any other is erased now.
        DocumentCryptoMetadata oldCrypto = crypto(expected);
        UUID auditId = UUID.randomUUID();
        UUID sealedId = null;
        if (expected.accessRequestId() == null && !held.onHold(expected.tenantId(), expected.documentId())) {
            // Task 0080: through the erase log, outside this transaction, which only holds the locks meanwhile.
            erase.replacedVersion(expected.tenantId(), expected.documentId(), oldCrypto.objectVersion(), auditId);
        } else {
            sealedId = UUID.randomUUID();
            sealed[0] = sealCopy(expected, oldCrypto, sealedId);
            StreamingCryptoPort.CryptoEnvelope e = sealed[0].envelope();
            held.insertSealed(new HeldRedactionRepository.Sealed(sealedId, expected.accessRequestId(),
                    new DocumentStorageRef(expected.documentId(), expected.tenantId(), expected.oldProviderId(),
                            expected.oldStorageVolumeId(), sealed[0].stored().objectKey(), e.encryptedSizeBytes(), e.ciphertextSha256()),
                    new DocumentCryptoMetadata(expected.documentId(), expected.tenantId(), e.cryptoProfile(), e.cryptoVersion(), e.keyProviderId(),
                            e.protectedDataKeyReference(), e.keyProviderVersion(), 0), expected.oldContentSha256(), expected.oldContentSizeBytes(), completedAt));
            if (expected.accessRequestId() != null) held.markApplied(expected.tenantId(), expected.accessRequestId(), completedAt);
        }

        redactions.finalizeReplacement(
                expected.tenantId(), expected.documentId(), expected.oldContentSha256(),
                expected.newContentSha256(), expected.newContentSizeBytes(),
                new DocumentStorageRef(expected.documentId(), expected.tenantId(), expected.newProviderId(),
                        expected.newStorageVolumeId(), expected.newObjectKey(),
                        expected.newEncryptedSizeBytes(), expected.newIntegrityValue()),
                new DocumentCryptoMetadata(expected.documentId(), expected.tenantId(),
                        expected.newCryptoProfile(), expected.newCryptoVersion(), expected.newKeyProviderId(),
                        expected.newProtectedDataKeyReference(), expected.newKeyProviderVersion(), oldCrypto.objectVersion() + 1),
                completedAt);

        audit.append(new AuditEvent(
                auditId, expected.tenantId(), "USER", expected.actorId(),
                "DOCUMENT_PERMANENTLY_REDACTED", "DOCUMENT", expected.documentId().toString(),
                completedAt, correlationId, AuditOutcome.SUCCESS, successAuditJson(expected, regionCount, sealedId)));

        // Task 0107: who, when, why and where are kept for good (document_redaction_history); the pending row goes.
        redactions.insertHistory(expected, completedAt);
        redactions.deletePending(expected.tenantId(), expected.operationId());

        Document updated = documents.findDocumentByIdForTenant(expected.tenantId(), expected.documentId())
                .orElseThrow(() -> new InternalCheckFailed("Redacted document could not be reloaded."));
        return new RedactionResult(expected.operationId(), expected.documentId(), updated.status().name(),
                regionCount, updated.contentSha256(), updated.expiresAt(), expected.accessRequestId());
    }

    private byte[] verifiedPlaintext(Document document, DocumentStorageRef storageRef,
                                     DocumentCryptoMetadata cryptoMetadata, StorageVolume volume,
                                     StorageProvider provider) throws IOException {
        Long expectedSize = document.contentSizeBytes();
        if (expectedSize == null || expectedSize <= 0 || expectedSize > Integer.MAX_VALUE - 8L) {
            throw new IOException("Document size is outside the corrective-redaction in-memory boundary.");
        }
        FixedPlaintextBuffer plaintext = new FixedPlaintextBuffer(Math.toIntExact(expectedSize), document.contentSha256());
        try (InputStream raw = provider.open(document.tenantId(), volume, storageRef.objectKey());
             DigestingCountingInputStream encrypted = new DigestingCountingInputStream(raw)) {
            crypto.decrypt(StreamingCryptoPort.Binding.document(document.tenantId(), document.documentId(), cryptoMetadata.objectVersion()), envelope(cryptoMetadata, storageRef), encrypted, plaintext);
            plaintext.finish();
            if (encrypted.count() != storageRef.encryptedSizeBytes()
                    || !encrypted.sha256().equals(storageRef.integrityValue())) {
                plaintext.destroy();
                throw new IOException("Original ciphertext no longer matches committed custody metadata.");
            }
            return plaintext.take();
        } catch (IOException | RuntimeException ex) {
            plaintext.destroy();
            throw ex;
        }
    }

    private void verifyReplacementObject(RedactionOperation op, StorageVolume volume, StorageProvider provider) {
        if (op.newContentSizeBytes() > Integer.MAX_VALUE - 8L) {
            throw new RedactionFailedException("Replacement document exceeds the in-memory verification boundary.");
        }
        FixedPlaintextBuffer plaintext = null;
        try {
            if (!provider.exists(op.tenantId(), volume, op.newObjectKey())) throw new IOException("Replacement ciphertext object is missing.");
            plaintext = new FixedPlaintextBuffer(Math.toIntExact(op.newContentSizeBytes()), op.newContentSha256());
            try (InputStream raw = provider.open(op.tenantId(), volume, op.newObjectKey());
                 DigestingCountingInputStream encrypted = new DigestingCountingInputStream(raw)) {
                crypto.decrypt(StreamingCryptoPort.Binding.document(op.tenantId(), op.documentId(), crypto(op).objectVersion() + 1),
                        new StreamingCryptoPort.CryptoEnvelope(
                                op.newCryptoProfile(), op.newCryptoVersion(), op.newKeyProviderId(),
                                op.newProtectedDataKeyReference(), op.newKeyProviderVersion(),
                                op.newEncryptedSizeBytes(), op.newIntegrityValue()),
                        encrypted, plaintext);
                plaintext.finish();
                if (encrypted.count() != op.newEncryptedSizeBytes()
                        || !encrypted.sha256().equals(op.newIntegrityValue())) {
                    throw new IOException("Replacement ciphertext integrity verification failed.");
                }
            }
        } catch (IOException | RuntimeException ex) {
            throw new RedactionFailedException("Replacement ciphertext failed pre-switch verification.", ex);
        } finally {
            if (plaintext != null) plaintext.destroy();
        }
    }

    private static StreamingCryptoPort.CryptoEnvelope envelope(DocumentCryptoMetadata crypto,
                                                                DocumentStorageRef storage) {
        return new StreamingCryptoPort.CryptoEnvelope(
                crypto.cryptoProfile(), crypto.cryptoVersion(), crypto.keyProviderId(),
                crypto.protectedDataKeyReference(), crypto.keyProviderVersion(),
                storage.encryptedSizeBytes(), storage.integrityValue());
    }

    private StorageProvider provider(String providerId) {
        return storageProviders.stream().filter(p -> p.providerId().equals(providerId)).findFirst()
                .orElseThrow(() -> new RedactionFailedException("Configured storage provider is unavailable."));
    }

    private static long effectiveMaxPdfBytes(Tenant tenant, IngestionSource source) {
        Long sourceLimit = source.limits().maxPdfBytes();
        return sourceLimit == null ? tenant.guardrails().maxPdfBytes()
                : Math.min(tenant.guardrails().maxPdfBytes(), sourceLimit);
    }

    private static long estimateEncryptedSize(long plaintextBytes) {
        long chunks = Math.max(1L, (plaintextBytes + 65535L) / 65536L);
        try {
            return Math.addExact(plaintextBytes, Math.addExact(64L, Math.multiplyExact(chunks, 32L)));
        } catch (ArithmeticException ex) {
            return Long.MAX_VALUE;
        }
    }

    private static String normalizeReason(String reason) {
        if (reason == null || reason.isBlank()) throw new IllegalArgumentException("Permanent corrective redaction requires a reason.");
        String value = reason.trim();
        if (value.length() < 3 || value.length() > MAX_REASON_LENGTH) {
            throw new IllegalArgumentException("Redaction reason must be between 3 and " + MAX_REASON_LENGTH + " characters.");
        }
        return value;
    }

    private static List<RedactionRegion> normalizeRegions(List<RedactionRegion> regions) {
        if (regions == null || regions.isEmpty()) throw new IllegalArgumentException("At least one redaction region is required.");
        if (regions.size() > MAX_REGIONS) throw new IllegalArgumentException("At most " + MAX_REGIONS + " redaction regions are allowed.");
        return regions.stream().sorted(Comparator.comparingInt(RedactionRegion::pageNumber)
                        .thenComparingDouble(RedactionRegion::y).thenComparingDouble(RedactionRegion::x)
                        .thenComparingDouble(RedactionRegion::height).thenComparingDouble(RedactionRegion::width))
                .toList();
    }

    private String toJson(List<RedactionRegion> regions) {
        try { return json.writeValueAsString(regions); }
        catch (JacksonException ex) { throw new InternalCheckFailed("Could not serialize redaction regions.", ex); }
    }

    private String successAuditJson(RedactionOperation op, int regionCount, UUID sealedId) {
        // Task 0062/0107: the reason (free text) and the regions are kept in document_redaction_history; the event holds its ID.
        try {
            Map<String,Object> safe = new LinkedHashMap<>();
            safe.put("operationId", op.operationId().toString());
            safe.put("regionCount", regionCount);
            safe.put("oldContentSha256", op.oldContentSha256());
            safe.put("newContentSha256", op.newContentSha256());
            safe.put("oldCiphertextSha256", op.oldIntegrityValue());
            safe.put("newCiphertextSha256", op.newIntegrityValue());
            safe.put("retentionPreserved", true);
            if (op.accessRequestId() != null) safe.put("accessRequestId", op.accessRequestId().toString());
            if (sealedId != null) safe.put("sealedOriginalId", sealedId.toString());
            return json.writeValueAsString(safe);
        } catch (JacksonException ex) {
            throw InternalCheckFailed.auditNotWritten("Could not serialize redaction audit details.", ex);
        }
    }

    private void safeFailureAudit(UUID tenantId, UUID documentId, String actorId, UUID operationId,
                                  int regionCount, String correlationId, Exception failure) {
        try {
            Map<String,Object> safe = new LinkedHashMap<>();
            if (operationId != null) safe.put("operationId", operationId.toString());
            safe.put("regionCount", regionCount);
            safe.put("errorCode", failure.getClass().getSimpleName());
            audit.append(new AuditEvent(UUID.randomUUID(), tenantId, "USER", actorId,
                    "DOCUMENT_REDACTION_FAILED", "DOCUMENT", documentId.toString(), clock.instant(),
                    correlationId, AuditOutcome.FAILED, json.writeValueAsString(safe)));
        } catch (Exception ignored) {
        }
    }

    private static String requestSha256(String reason, List<RedactionRegion> regions) {
        StringBuilder canonical = new StringBuilder(reason).append('\n');
        for (RedactionRegion r : regions) {
            canonical.append(r.pageNumber()).append('|').append(Double.toHexString(r.x())).append('|')
                    .append(Double.toHexString(r.y())).append('|').append(Double.toHexString(r.width())).append('|')
                    .append(Double.toHexString(r.height())).append('\n');
        }
        return sha256(canonical.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static String sha256(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException ex) { throw new InternalCheckFailed("SHA-256 is unavailable.", ex); }
    }

    private void safeReleaseRecoveryClaim(RedactionOperation operation, UUID claimToken) {
        try {
            redactions.releaseRecoveryClaim(operation.tenantId(), operation.operationId(), claimToken);
        } catch (RuntimeException ignored) {
        }
    }

    public record RecoverySweepResult(int candidates, int completed, int failed) { }

    private static void safeDelete(StorageProvider provider, UUID tenantId, StorageVolume volume, String objectKey) {
        try { provider.delete(tenantId, volume, objectKey); } catch (Exception ignored) { }
    }

    private static final class FixedPlaintextBuffer extends OutputStream {
        private static final byte[] PDF_MAGIC = new byte[]{'%', 'P', 'D', 'F', '-'};
        private final byte[] data;
        private final String expectedSha;
        private final MessageDigest digest;
        private int position;

        FixedPlaintextBuffer(int size, String expectedSha) throws IOException {
            data = new byte[size]; this.expectedSha = expectedSha;
            try { digest = MessageDigest.getInstance("SHA-256"); }
            catch (NoSuchAlgorithmException ex) { throw new IOException("SHA-256 is unavailable.", ex); }
        }
        @Override public void write(int b) throws IOException {
            if (position >= data.length) throw new IOException("Decrypted PDF exceeded committed plaintext size.");
            data[position++] = (byte)b; digest.update((byte)b);
        }
        @Override public void write(byte[] b, int off, int len) throws IOException {
            if (len < 0 || position > data.length - len) throw new IOException("Decrypted PDF exceeded committed plaintext size.");
            System.arraycopy(b, off, data, position, len); digest.update(b, off, len); position += len;
        }
        void finish() throws IOException {
            if (position != data.length) throw new IOException("Decrypted PDF size mismatch.");
            if (data.length < PDF_MAGIC.length) throw new IOException("Decrypted content is not a PDF.");
            for (int i=0;i<PDF_MAGIC.length;i++) if (data[i] != PDF_MAGIC[i]) throw new IOException("Decrypted content has invalid PDF header.");
            if (!Objects.equals(expectedSha, HexFormat.of().formatHex(digest.digest()))) throw new IOException("Decrypted PDF fingerprint mismatch.");
        }
        byte[] take() { return data; }
        void destroy() { Arrays.fill(data, (byte)0); }
    }

    private static final class DigestingCountingInputStream extends FilterInputStream {
        private final MessageDigest digest;
        private long count;
        DigestingCountingInputStream(InputStream input) throws IOException {
            super(input);
            try { digest = MessageDigest.getInstance("SHA-256"); }
            catch (NoSuchAlgorithmException ex) { throw new IOException("SHA-256 is unavailable.", ex); }
        }
        @Override public int read() throws IOException {
            int v=super.read(); if(v!=-1){digest.update((byte)v); count++;} return v;
        }
        @Override public int read(byte[] b,int off,int len)throws IOException{
            int r=super.read(b,off,len); if(r>0){digest.update(b,off,r); count+=r;} return r;
        }
        long count(){return count;}
        String sha256(){return HexFormat.of().formatHex(digest.digest());}
    }
}
