package com.sdv.platform.application.port;

import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.document.SensitivityLevel;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface AuditQueryPort {
    List<AuditEvent> find(UUID tenantId, Filter filter, int limitPlusOne);

    /**
     * Task 0011 Part C.3: the events with, for document events, the record number (the record's primary identifier)
     * and the document's facts looked up when the list is read (never stored in the audit). Implementations without
     * the lookup return the events alone.
     */
    default List<Row> findRows(UUID tenantId, Filter filter, int limitPlusOne) {
        return find(tenantId, filter, limitPlusOne).stream().map(event -> new Row(event, null, null, null, null)).toList();
    }

    /**
     * document (task 0026): the document behind a document event, to work out its effective level; null when the
     * event names no stored document. Task 0027 (0.4): admin views never show a file name, so none is read; the
     * document is described by its received date and page count instead.
     */
    /** chainSeq and seal (hex): task 0133, the row's place in its entity's audit chain; null before the chain. */
    record Row(AuditEvent event, String recordNumber,
               com.sdv.platform.application.access.DocumentAccessGuard.DocumentLevelRef document,
               Instant documentReceivedAt, Integer documentPageCount, Long chainSeq, String seal) {
        public Row(AuditEvent event, String recordNumber) {
            this(event, recordNumber, null, null, null);
        }

        public Row(AuditEvent event, String recordNumber,
                   com.sdv.platform.application.access.DocumentAccessGuard.DocumentLevelRef document,
                   Instant documentReceivedAt, Integer documentPageCount) {
            this(event, recordNumber, document, documentReceivedAt, documentPageCount, null, null);
        }
    }

    record Filter(
            String action,
            AuditOutcome outcome,
            String actorType,
            String actorId,
            String targetType,
            String targetId,
            String correlationId,
            Instant from,
            Instant to,
            Instant beforeOccurredAt,
            UUID beforeEventId,
            /* Task 0011 Part C.4: only document events whose record has this identifier value, and (task 0020
               item 1) record opens whose submission has it. */
            String recordNumber,
            /* Task 0011 export: only these action codes (null: any; empty: nothing), and never these (null: none). */
            Set<String> actions,
            Set<String> excludeActions,
            /* Task 0030 (item 6): only events that recorded this level for their document when they happened
               (safe details "sensitivityLevel", or "level" for refusals and requests); null: any. */
            SensitivityLevel sensitivityLevel) {
        public Filter {
            actions = actions == null ? null : Set.copyOf(actions);
            excludeActions = excludeActions == null || excludeActions.isEmpty() ? null : Set.copyOf(excludeActions);
        }

        public Filter(String action, AuditOutcome outcome, String actorType, String actorId, String targetType,
                      String targetId, String correlationId, Instant from, Instant to, Instant beforeOccurredAt,
                      UUID beforeEventId, String recordNumber) {
            this(action, outcome, actorType, actorId, targetType, targetId, correlationId, from, to, beforeOccurredAt,
                    beforeEventId, recordNumber, null, null, null);
        }

        public Filter(String action, AuditOutcome outcome, String actorType, String actorId, String targetType,
                      String targetId, String correlationId, Instant from, Instant to, Instant beforeOccurredAt,
                      UUID beforeEventId, String recordNumber, Set<String> actions, Set<String> excludeActions) {
            this(action, outcome, actorType, actorId, targetType, targetId, correlationId, from, to, beforeOccurredAt,
                    beforeEventId, recordNumber, actions, excludeActions, null);
        }
    }
}
