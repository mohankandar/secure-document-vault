package com.sdv.platform.persistence.operations;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** Task 0132: the count and the list of submissions needing attention use the same condition (one text, not two copies). */
class JdbcAttentionSqlTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private final NamedParameterJdbcTemplate jdbc = mock(NamedParameterJdbcTemplate.class);
    private final JdbcOperationalRepository repository = new JdbcOperationalRepository(jdbc);

    private static String condition(String sql) {
        String s = sql.replaceAll("\\s+", " ");
        return s.substring(s.indexOf(" from submissions s"), s.contains(" order by") ? s.indexOf(" order by") : s.length()).trim();
    }

    @Test
    @SuppressWarnings("unchecked")
    void theCountAndTheListAskTheSameQuestion() {
        Instant now = Instant.parse("2026-12-09T12:00:00Z");
        repository.countAttentionSubmissions(TENANT, now);
        repository.findAttentionSubmissions(TENANT, now, 50);
        ArgumentCaptor<String> count = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> list = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForObject(count.capture(), any(SqlParameterSource.class), eq(Long.class));
        verify(jdbc).query(list.capture(), any(SqlParameterSource.class), any(RowMapper.class));
        String where = condition(count.getValue());
        assertTrue(where.contains("s.status='INCOMPLETE'") && where.contains("< s.expected_document_count"), where);
        assertEquals(where, condition(list.getValue()));
        assertTrue(count.getValue().startsWith("select count(*)"), count.getValue());
    }
}
