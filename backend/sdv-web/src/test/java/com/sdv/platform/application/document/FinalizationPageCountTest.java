package com.sdv.platform.application.document;

import com.sdv.platform.application.pdf.EncryptedScratch;
import com.sdv.platform.application.pdf.PdfWork;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.StorageProvider;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.StreamingCryptoPort;
import com.sdv.platform.domain.document.Document;
import com.sdv.platform.domain.document.DocumentCryptoMetadata;
import com.sdv.platform.domain.document.DocumentStatus;
import com.sdv.platform.domain.document.DocumentStorageRef;
import com.sdv.platform.domain.storage.StorageVolume;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Callable;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Task 0131 (#10): the page count after intake uses the installer's working space ({@link PdfWork#scratch()}) and runs
 * inside {@link PdfWork#run}, so it has the same time limit and places as every other PDF work. One that takes too
 * long leaves the count unknown; the document, already checked end to end, still becomes available.
 */
class FinalizationPageCountTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID SOURCE = UUID.fromString("20000000-0000-0000-0000-000000000131");
    private static final UUID SUBMISSION = UUID.fromString("30000000-0000-0000-0000-000000000131");
    private static final UUID DOCUMENT = UUID.fromString("40000000-0000-0000-0000-000000000131");
    private static final UUID VOLUME = UUID.fromString("50000000-0000-0000-0000-000000000131");
    private static final byte[] CIPHER = "ciphertext".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] PLAIN = "%PDF-1.7 not really a pdf".getBytes(StandardCharsets.US_ASCII);

    private final DocumentIntakeRepository documents = mock(DocumentIntakeRepository.class);
    private final StorageVolumeRepository volumes = mock(StorageVolumeRepository.class);
    private final StorageProvider provider = mock(StorageProvider.class);
    private final StreamingCryptoPort crypto = mock(StreamingCryptoPort.class);
    private final PdfWork work = mock(PdfWork.class);

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private DocumentFinalizationService service() throws Exception {
        Document document = mock(Document.class);
        when(document.status()).thenReturn(DocumentStatus.RECEIVED);
        when(document.contentSizeBytes()).thenReturn((long) PLAIN.length);
        when(document.contentSha256()).thenReturn(sha256(PLAIN));
        when(documents.findDocumentById(TENANT, SOURCE, SUBMISSION, DOCUMENT)).thenReturn(Optional.of(document));
        when(documents.findDocumentByIdForTenant(TENANT, DOCUMENT)).thenReturn(Optional.of(document));
        when(documents.transitionDocumentToProcessing(eq(TENANT), eq(SOURCE), eq(SUBMISSION), eq(DOCUMENT), any())).thenReturn(true);

        DocumentStorageRef ref = mock(DocumentStorageRef.class);
        when(ref.storageVolumeId()).thenReturn(VOLUME);
        when(ref.providerId()).thenReturn("local");
        when(ref.objectKey()).thenReturn("k");
        when(ref.encryptedSizeBytes()).thenReturn((long) CIPHER.length);
        when(ref.integrityValue()).thenReturn(sha256(CIPHER));
        when(documents.findStorageRef(TENANT, DOCUMENT)).thenReturn(Optional.of(ref));
        DocumentCryptoMetadata crypto = mock(DocumentCryptoMetadata.class);
        when(crypto.objectVersion()).thenReturn(1);
        when(documents.findCryptoMetadata(TENANT, DOCUMENT)).thenReturn(Optional.of(crypto));
        StorageVolume volume = mock(StorageVolume.class);
        when(volumes.findById(TENANT, VOLUME)).thenReturn(Optional.of(volume));

        when(provider.providerId()).thenReturn("local");
        when(provider.exists(TENANT, volume, "k")).thenReturn(true);
        when(provider.open(TENANT, volume, "k")).thenAnswer(inv -> new ByteArrayInputStream(CIPHER));
        doAnswer(inv -> {
            inv.<InputStream>getArgument(2).readAllBytes();
            inv.<OutputStream>getArgument(3).write(PLAIN);
            return null;
        }).when(this.crypto).decrypt(any(), any(), any(), any());

        when(work.scratch()).thenReturn(new EncryptedScratch(null, 1024, 1024 * 1024));
        PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
        when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        return new DocumentFinalizationService(documents, volumes, List.of(provider), this.crypto, mock(AuditEventPort.class),
                new TransactionTemplate(tx), Clock.fixed(Instant.parse("2026-12-09T12:00:00Z"), ZoneOffset.UTC), work);
    }

    @Test
    void thePageCountRunsInPdfWorkWithItsWorkingSpace() throws Exception {
        DocumentFinalizationService service = service();
        when(work.run(anyString(), any())).thenAnswer(inv -> inv.<Callable<?>>getArgument(1).call());

        service.finalizeDocument(TENANT, SOURCE, SUBMISSION, DOCUMENT, "sender", "c");

        verify(work).scratch();
        verify(work).run(eq("intake:" + TENANT + ":" + SOURCE), any());
        verify(documents).markDocumentAvailable(eq(TENANT), eq(SOURCE), eq(SUBMISSION), eq(DOCUMENT), any(), isNull());
    }

    @Test
    void aPageCountThatTakesTooLongLeavesTheCountUnknownAndTheDocumentAvailable() throws Exception {
        DocumentFinalizationService service = service();
        when(work.run(anyString(), any())).thenThrow(new PdfWork.TookTooLong());

        service.finalizeDocument(TENANT, SOURCE, SUBMISSION, DOCUMENT, "sender", "c");

        verify(documents).markDocumentAvailable(eq(TENANT), eq(SOURCE), eq(SUBMISSION), eq(DOCUMENT), any(), isNull());
        verify(documents, never()).markDocumentProcessingFailed(any(), any(), any(), any(), any());
    }
}
