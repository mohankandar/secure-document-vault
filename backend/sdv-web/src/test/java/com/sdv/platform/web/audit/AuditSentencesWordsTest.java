package com.sdv.platform.web.audit;

import com.sdv.platform.application.audit.AuditQueryService;
import com.sdv.platform.application.audit.AuditSentences;
import com.sdv.platform.domain.audit.AuditOutcome;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Task 0132: the export words a search across all fields and a returned approval as the Audit screen does (auditWords.ts). */
class AuditSentencesWordsTest {
    private static String sentence(String action, String details) {
        return AuditSentences.sentence(new AuditQueryService.AuditEntry(UUID.randomUUID(), "USER", "ari", action, "DOCUMENT",
                "x", Instant.parse("2026-12-09T10:00:00Z"), "corr", AuditOutcome.SUCCESS, details, "Ari", null, null, null, null, null));
    }

    @Test
    void aSearchAcrossAllFieldsSaysSo() {
        assertEquals("Ari searched all fields and found 2", sentence("BUSINESS_SEARCH", "{\"anywhere\":true,\"resultCount\":2}"));
        assertEquals("Ari searched all fields and found 2 while typing", sentence("BUSINESS_SEARCH", "{\"anywhere\":true,\"resultCount\":2,\"live\":true}"));
        assertEquals("Ari searched records and found 3", sentence("BUSINESS_SEARCH", "{\"resultCount\":3}"));
    }

    @Test
    void aReturnedApprovalHasItsSentence() {
        assertEquals("Ari’s approval to print a document was given back, because nothing left Vero",
                sentence("SENSITIVE_ACCESS_GRANT_RETURNED", "{\"kind\":\"PRINT\"}"));
    }
}
