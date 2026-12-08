package com.sdv.platform.application.grants;

import com.sdv.platform.application.operations.TechnicalDocumentService;
import com.sdv.platform.application.port.TechnicalDocumentRepository;
import com.sdv.platform.application.port.TechnicalDocumentRepository.TechnicalDocument;
import com.sdv.platform.domain.audit.AuditEvent;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;
import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Task 0110b, ROLES-AND-ACCESS.md section 4: IT's technical view of a document; never content, always audited. */
class TechnicalDocumentServiceTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID DOC = UUID.randomUUID();

    private final List<AuditEvent> events = new ArrayList<>();
    private final TechnicalDocumentRepository repository = (tenantId, documentId) ->
            ENTITY.equals(tenantId) && DOC.equals(documentId)
                    ? Optional.of(new TechnicalDocument(DOC, "AVAILABLE", UUID.randomUUID(), "Claims", "application/pdf",
                    1000L, 3, Instant.EPOCH, Instant.EPOCH, null, null, 1, null, UUID.randomUUID(), "vol-1", "ACTIVE", 1100L, false))
                    : Optional.empty();
    private final TechnicalDocumentService service = new TechnicalDocumentService(repository, events::add);

    @Test
    void itSeesTheTechnicalFactsOfAnyDocumentAndEachLookIsAudited() {
        TechnicalDocument found = service.view(ENTITY, DOC.toString(), "it.anna", "c1");

        assertThat(found.pageCount()).isEqualTo(3);
        assertThat(events).singleElement().satisfies(e -> {
            assertThat(e.action()).isEqualTo(TechnicalDocumentService.VIEWED_ACTION);
            assertThat(e.actorId()).isEqualTo("it.anna");
            assertThat(e.targetId()).isEqualTo(DOC.toString());
            assertThat(e.safeDetailsJson()).isEqualTo("{\"status\":\"AVAILABLE\"}");
        });
    }

    @Test
    void anotherEntitysOrAnUnknownDocumentIsNotFoundAndNotAudited() {
        assertThatThrownBy(() -> service.view(UUID.randomUUID(), DOC.toString(), "it.anna", "c"))
                .isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> service.view(ENTITY, "nonsense", "it.anna", "c"))
                .isInstanceOf(NoSuchElementException.class);
        assertThat(events).isEmpty();
    }

    @Test
    void theTechnicalViewCarriesNoContent() {
        List<String> fields = Arrays.stream(TechnicalDocument.class.getRecordComponents())
                .map(c -> c.getName().toLowerCase(Locale.ROOT)).toList();
        for (String content : List.of("filename", "title", "field", "tag", "comment", "page", "text", "identifier", "sha")) {
            assertThat(fields).as(content).noneMatch(f -> f.contains(content) && !f.equals("pagecount"));
        }
    }
}
