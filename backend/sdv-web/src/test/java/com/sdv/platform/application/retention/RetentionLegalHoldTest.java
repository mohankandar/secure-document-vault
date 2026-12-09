package com.sdv.platform.application.retention;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.ErasePort;
import com.sdv.platform.application.port.EraseRepository;
import com.sdv.platform.application.port.RetentionRepository;
import com.sdv.platform.persistence.legalhold.JdbcLegalHoldRepository;
import com.sdv.platform.persistence.retention.JdbcRetentionRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Task 0027: the retention cleanup never deletes a document with a legal hold in place, and its run summary says how
 * many it kept (a count only). The behaviour against PostgreSQL, including a hold and a claim at the same moment, is
 * in LegalHoldPostgresTest (run by Test-SDV-SchemaUpgrade.ps1).
 */
class RetentionLegalHoldTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID DOCUMENT = UUID.fromString("40000000-0000-0000-0000-000000000001");

    private static String flat(String sql) {
        return sql.replaceAll("\\s+", " ");
    }

    @Test
    void theRunSummaryCountsHeldDocumentsAndEachClaimRunsInItsOwnTransaction() {
        RetentionRepository repository = mock(RetentionRepository.class);
        PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
        when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(repository.findDueDocuments(anyInt())).thenReturn(List.of(new RetentionRepository.DueDocument(TENANT, DOCUMENT)));
        when(repository.countHeldDueDocuments()).thenReturn(3L);
        when(repository.claimDueDocument(eq(TENANT), eq(DOCUMENT), any())).thenReturn(false); // someone else had it
        DocumentIntakeRepository documents = mock(DocumentIntakeRepository.class);
        RetentionDeletionService service = new RetentionDeletionService(repository, documents,
                mock(ErasePort.class), mock(EraseRepository.class), mock(AuditEventPort.class), tx);

        RetentionDeletionService.SweepResult result = service.sweep(100);
        assertEquals(3L, result.heldSkipped());
        assertEquals(1, result.candidates());
        assertEquals(0, result.completed());
        InOrder order = inOrder(tx, repository);
        order.verify(tx).getTransaction(any());
        order.verify(repository).claimDueDocument(eq(TENANT), eq(DOCUMENT), any());
        order.verify(tx).commit(any());
        verifyNoInteractions(documents);
        assertEquals(0L, new RetentionDeletionService.SweepResult(1, 1, 0).heldSkipped());
    }

    @Test
    void aRefusedEraseReleasesTheClaimAndOtherFailuresKeepIt() {
        // Task 0107 (#29).
        for (String code : List.of("SDV-ERS-004", "SDV-ERS-001")) {
            RetentionRepository repository = mock(RetentionRepository.class);
            PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
            when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
            when(repository.findDueDocuments(anyInt())).thenReturn(List.of(new RetentionRepository.DueDocument(TENANT, DOCUMENT)));
            when(repository.claimDueDocument(eq(TENANT), eq(DOCUMENT), any())).thenReturn(true);
            DocumentIntakeRepository documents = mock(DocumentIntakeRepository.class);
            com.sdv.platform.domain.document.Document claimed = mock(com.sdv.platform.domain.document.Document.class);
            when(claimed.status()).thenReturn(com.sdv.platform.domain.document.DocumentStatus.RETENTION_DELETING);
            when(claimed.expiresAt()).thenReturn(java.time.Instant.parse("2026-01-01T00:00:00Z"));
            when(claimed.tenantId()).thenReturn(TENANT);
            when(claimed.documentId()).thenReturn(DOCUMENT);
            when(documents.findDocumentByIdForTenant(TENANT, DOCUMENT)).thenReturn(java.util.Optional.of(claimed));
            ErasePort erase = mock(ErasePort.class);
            org.mockito.Mockito.doThrow(new ErasePort.EraseFailed(code, null)).when(erase).document(eq(TENANT), eq(DOCUMENT), any());
            AuditEventPort audit = mock(AuditEventPort.class);
            RetentionDeletionService service = new RetentionDeletionService(repository, documents, erase, mock(EraseRepository.class), audit, tx);

            assertEquals(1, service.sweep(100).failed());
            verify(repository, code.equals("SDV-ERS-004") ? times(1) : never()).releaseRefusedClaim(TENANT, DOCUMENT);
            verify(audit).append(argThat(e -> e.action().equals("DOCUMENT_RETENTION_DELETE_FAILED")));
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void theCleanupsQueriesSkipActiveHoldsAndTheClaimLocksTheRowFirst() {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        JdbcRetentionRepository repository = new JdbcRetentionRepository(jdbc);
        String activeHold = "not exists (select 1 from legal_holds h where h.tenant_id=documents.tenant_id "
                + "and h.document_id=documents.document_id and h.released_at is null "
                // Task 0048: a quarantine in force pauses the cleanup the same way.
                + "union all select 1 from quarantined_documents q where q.tenant_id=documents.tenant_id "
                + "and q.document_id=documents.document_id and q.released_at is null "
                // Task 0051: and so does an open filter incident, before the document's row is written.
                + "union all select 1 where exists (select 1 from quarantine_incidents qi where qi.tenant_id=documents.tenant_id "
                + "and qi.status='OPEN' and qi.filter_received_from is not null";

        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of());
        repository.findDueDocuments(100);
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(sql.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        assertTrue(flat(sql.getValue()).contains(activeHold), sql.getValue());

        when(jdbc.queryForObject(anyString(), any(SqlParameterSource.class), eq(Long.class))).thenReturn(2L);
        assertEquals(2L, repository.countHeldDueDocuments());
        verify(jdbc).queryForObject(sql.capture(), any(SqlParameterSource.class), eq(Long.class));
        assertTrue(flat(sql.getValue()).contains("and exists (select 1 from legal_holds h"), sql.getValue());
        assertTrue(flat(sql.getValue()).contains("expires_at <= current_timestamp"), sql.getValue());

        // An unknown document: nothing locked, nothing claimed.
        assertFalse(repository.claimDueDocument(TENANT, DOCUMENT, Instant.now()));
        verify(jdbc, never()).update(anyString(), any(SqlParameterSource.class));

        reset(jdbc);
        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of(DOCUMENT));
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(1);
        assertTrue(repository.claimDueDocument(TENANT, DOCUMENT, Instant.now()));
        InOrder order = inOrder(jdbc);
        order.verify(jdbc).query(sql.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        assertTrue(flat(sql.getValue()).contains("for update"), "the row is locked first");
        assertTrue(flat(sql.getValue()).contains("tenant_id=:tenantId and document_id=:documentId"));
        order.verify(jdbc).update(sql.capture(), any(SqlParameterSource.class));
        assertTrue(flat(sql.getValue()).contains(activeHold), "then claimed only without an active hold: " + sql.getValue());
    }

    @Test
    @SuppressWarnings("unchecked")
    void everyLegalHoldStatementIsLimitedToTheTenantAndReadsNoFileNameOrTitle() {
        NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
        when(jdbc.query(anyString(), any(SqlParameterSource.class), any(RowMapper.class))).thenReturn(List.of(DOCUMENT));
        when(jdbc.update(anyString(), any(SqlParameterSource.class))).thenReturn(1);
        JdbcLegalHoldRepository repository = new JdbcLegalHoldRepository(jdbc);
        Optional<?> ignored = repository.lockDocument(TENANT, DOCUMENT);
        repository.lockHold(TENANT, DOCUMENT);
        repository.findByPrimaryIdentifier(TENANT, "300000000001", 100);
        repository.findActive(TENANT, null, 51);
        repository.findActive(TENANT, new com.sdv.platform.application.port.LegalHoldRepository.HoldAfter(Instant.now(), DOCUMENT), 51);
        repository.countActive(TENANT);
        repository.insert(new com.sdv.platform.application.port.LegalHoldRepository.LegalHold(UUID.randomUUID(), TENANT,
                DOCUMENT, "Litigation", "admin", "Ari Admin", Instant.now(), null, null, null));
        repository.release(TENANT, DOCUMENT, "admin", "Ari Admin", Instant.now());

        ArgumentCaptor<String> reads = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> readParams = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc, times(6)).query(reads.capture(), readParams.capture(), any(RowMapper.class));
        ArgumentCaptor<String> writes = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> writeParams = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc, times(2)).update(writes.capture(), writeParams.capture());
        for (String s : reads.getAllValues()) {
            String f = flat(s);
            assertTrue(f.contains("tenant_id=:tenantId"), f);
            assertFalse(f.contains("original_filename") || f.contains("title"), f);
        }
        for (SqlParameterSource p : readParams.getAllValues()) assertEquals(TENANT, p.getValue("tenantId"));
        for (SqlParameterSource p : writeParams.getAllValues()) assertEquals(TENANT, p.getValue("tenantId"));
        assertTrue(flat(reads.getAllValues().get(0)).contains("for update"), "placing a hold locks the document row");
        assertTrue(flat(reads.getAllValues().get(2)).contains("for update"), "releasing locks the hold row");
        String lookup = flat(reads.getAllValues().get(3));
        assertTrue(lookup.contains("d.status not in ('EXPIRED_DELETED', 'RETENTION_DELETING')"), lookup);
        assertTrue(lookup.contains("order by nullif((x.value::jsonb->>'order')::int, 0) nulls last, v.field_key"), "the primary identifier: " + lookup);
        assertTrue(flat(writes.getAllValues().get(1)).contains("released_at is null"), "only an active hold is released");
        // Task 0118: the list's pages are cut in the query, in a stable order, and the count is the tenant's.
        assertFalse(flat(reads.getAllValues().get(4)).contains(":afterAt"), "the first page starts at the top");
        String next = flat(reads.getAllValues().get(5));
        assertTrue(next.contains("(h.placed_at < :afterAt or (h.placed_at = :afterAt and h.hold_id > :afterId))"), next);
        assertTrue(next.contains("order by h.placed_at desc, h.hold_id"), next);
        ArgumentCaptor<String> counts = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<SqlParameterSource> countParams = ArgumentCaptor.forClass(SqlParameterSource.class);
        verify(jdbc).queryForObject(counts.capture(), countParams.capture(), eq(Long.class));
        assertTrue(flat(counts.getValue()).contains("tenant_id=:tenantId and released_at is null"), counts.getValue());
        assertEquals(TENANT, countParams.getValue().getValue("tenantId"));
    }
}
