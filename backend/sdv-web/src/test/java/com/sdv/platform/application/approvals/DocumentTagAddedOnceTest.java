package com.sdv.platform.application.approvals;

import com.sdv.platform.application.document.DocumentActionService;
import com.sdv.platform.application.port.BusinessActivityQueryPort;
import com.sdv.platform.application.port.DocumentCommentRepository;
import com.sdv.platform.application.port.DocumentTagRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static com.sdv.platform.application.approvals.ApprovalsFixture.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Task 0107 item 7 (#11): adding a tag the document already has changes nothing and writes no DOCUMENT_TAG_ADDED. */
class DocumentTagAddedOnceTest {
    private final ApprovalsFixture w = new ApprovalsFixture();
    private final DocumentTagRepository tags = mock(DocumentTagRepository.class);
    private final DocumentActionService actions = new DocumentActionService(w.intake, tags, mock(DocumentCommentRepository.class),
            mock(BusinessActivityQueryPort.class), w.audit, w.guard);

    @Test
    void aNewTagIsAuditedOnceAndTheSameTagAgainIsNot() {
        DocumentTagRepository.DocumentTag tag = new DocumentTagRepository.DocumentTag(UUID.randomUUID(), S1, "urgent", "u-1",
                Instant.parse("2026-11-20T10:00:00Z"));
        when(tags.add(any(), eq(S1), eq("urgent"), any(), any()))
                .thenReturn(new DocumentTagRepository.Added(tag, true), new DocumentTagRepository.Added(tag, false));

        assertEquals(tag, actions.addTag(TENANT, S1, " urgent ", USER, "u-1", "c"));
        assertEquals(1, w.events("DOCUMENT_TAG_ADDED").size());
        assertEquals(tag, actions.addTag(TENANT, S1, "urgent", USER, "u-2", "c"), "the existing tag comes back");
        assertEquals(1, w.events("DOCUMENT_TAG_ADDED").size(), "no second event");
    }
}
