package com.sdv.platform.application.redaction;

import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.approvals.AccessRequestService;
import com.sdv.platform.application.pdf.PdfWork;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.DocumentRedactionRepository;
import com.sdv.platform.application.port.ErasePort;
import com.sdv.platform.application.port.HeldRedactionRepository;
import com.sdv.platform.application.port.IngestionSourceRepository;
import com.sdv.platform.application.port.StorageVolumeRepository;
import com.sdv.platform.application.port.StreamingCryptoPort;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.application.storage.StoragePlacementService;
import com.sdv.platform.domain.document.Document;
import com.sdv.platform.domain.document.DocumentStatus;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

/** Task 0131 (#21): an approved redaction whose document changed is given up once, also on its last attempt. */
class HeldRedactionGiveUpTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID DOCUMENT = UUID.fromString("40000000-0000-0000-0000-000000000121");
    private static final UUID REQUEST = UUID.fromString("60000000-0000-0000-0000-000000000121");

    @Test
    void aChangedDocumentOnItsLastAttemptIsGivenUpOnce() {
        HeldRedactionRepository held = mock(HeldRedactionRepository.class);
        DocumentIntakeRepository documents = mock(DocumentIntakeRepository.class);
        Document changed = mock(Document.class);
        when(changed.status()).thenReturn(DocumentStatus.AVAILABLE);
        when(changed.contentSha256()).thenReturn("new");
        when(documents.findDocumentByIdForTenant(TENANT, DOCUMENT)).thenReturn(Optional.of(changed));
        when(held.claimApproved(10)).thenReturn(List.of(new HeldRedactionRepository.Approved(REQUEST, TENANT, DOCUMENT, "steward",
                "Wrong customer", "[]", "old", CorrectiveRedactionService.MAX_ATTEMPTS)));
        CorrectiveRedactionService service = new CorrectiveRedactionService(mock(TenantRepository.class), mock(IngestionSourceRepository.class),
                documents, mock(DocumentRedactionRepository.class), mock(StorageVolumeRepository.class), mock(StoragePlacementService.class),
                List.of(), mock(StreamingCryptoPort.class), mock(PdfSanitizingRedactor.class), mock(AuditEventPort.class),
                mock(PlatformTransactionManager.class), mock(DocumentAccessGuard.class), PdfWork.defaults(), held,
                mock(AccessRequestService.class), mock(ErasePort.class));

        CorrectiveRedactionService.ApplySweepResult result = service.applyApproved(10);

        assertEquals(1, result.failed());
        verify(held, times(1)).giveUp(TENANT, REQUEST);
    }
}
