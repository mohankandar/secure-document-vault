package com.sdv.platform.application.approvals;

import com.sdv.platform.application.port.RequestReadStateRepository;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.InternalCheckFailed;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0125 (backlog 7, Q-18): the rules of a requester's read state, with an in-memory repository (the SQL itself:
 * RequestReadStatePostgresTest). Two sessions of the same person agree; nobody reads or marks another person's; a bad
 * change is refused with SDV-APR-019 and records nothing.
 */
class RequestReadStateServiceTest {
    private static final UUID T1 = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID T2 = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID MINE = UUID.fromString("60000000-0000-0000-0000-000000000001");
    private static final UUID MINE_TOO = UUID.fromString("60000000-0000-0000-0000-000000000002");
    private static final UUID THEIRS = UUID.fromString("60000000-0000-0000-0000-000000000003");
    private static final Instant NOW = Instant.parse("2026-12-08T23:00:00Z");

    /** access_request_reads and access_request_notice_marks in memory; requests by (tenant, subject). */
    static final class MemoryReads implements RequestReadStateRepository {
        final Map<String, Set<UUID>> own = new HashMap<>();
        final Map<String, Mark> marks = new HashMap<>();
        final Map<String, Map<UUID, String>> reads = new HashMap<>();
        final List<String> writes = new ArrayList<>();

        private static String key(UUID tenantId, String subject) {
            return tenantId + "|" + subject;
        }

        @Override public boolean start(UUID tenantId, String subject, Instant at) {
            if (marks.containsKey(key(tenantId, subject))) return false;
            marks.put(key(tenantId, subject), new Mark(null, at));
            reads.put(key(tenantId, subject), new HashMap<>());
            writes.add("start " + subject);
            return true;
        }
        @Override public Optional<Mark> findMark(UUID tenantId, String subject) {
            return Optional.ofNullable(marks.get(key(tenantId, subject)));
        }
        @Override public Map<UUID, String> findReads(UUID tenantId, String subject) {
            return reads.getOrDefault(key(tenantId, subject), Map.of());
        }
        @Override public Set<UUID> findOwn(UUID tenantId, String subject, Collection<UUID> requestIds) {
            Set<UUID> out = new HashSet<>(requestIds);
            out.retainAll(own.getOrDefault(key(tenantId, subject), Set.of()));
            return out;
        }
        @Override public void markRead(UUID tenantId, String subject, Map<UUID, String> states, Instant at) {
            reads.get(key(tenantId, subject)).putAll(states);
            writes.add("read " + subject + " " + states);
        }
        @Override public void noticedUpTo(UUID tenantId, String subject, Instant upTo) {
            Mark m = marks.get(key(tenantId, subject));
            Instant t = m.noticedUpTo() == null || upTo.isAfter(m.noticedUpTo()) ? upTo : m.noticedUpTo();
            marks.put(key(tenantId, subject), new Mark(t, m.createdAt()));
            writes.add("noticed " + subject + " " + t);
        }
    }

    private final MemoryReads repository = new MemoryReads();
    private final ApprovalsFixture.MutableClock clock = new ApprovalsFixture.MutableClock(NOW);
    private final RequestReadStateService laptop = new RequestReadStateService(repository, clock);
    private final RequestReadStateService tablet = new RequestReadStateService(repository, clock);

    {
        repository.own.put(T1 + "|alice", Set.of(MINE, MINE_TOO));
        repository.own.put(T1 + "|bob", Set.of(THEIRS));
    }

    private static String code(Executable call) {
        Throwable thrown = assertThrows(RuntimeException.class, call);
        assertInstanceOf(CodedRefusal.class, thrown, thrown.toString());
        return ((CodedRefusal) thrown).errorCode().code();
    }

    private static RequestReadStateService.Item item(UUID id, String state) {
        return new RequestReadStateService.Item(id, state);
    }

    @Test
    void twoSessionsOfOnePersonAgree() {
        assertEquals(laptop.state(T1, "alice"), tablet.state(T1, "alice"));
        laptop.mark(T1, "alice", List.of(item(MINE, "APPROVED")), NOW.minus(Duration.ofHours(1)));
        RequestReadStateService.ReadState seen = tablet.state(T1, "alice");
        assertEquals(Map.of(MINE, "APPROVED"), seen.viewed());
        assertEquals(NOW.minus(Duration.ofHours(1)), seen.noticedUpTo());
        // A later state of the same request replaces the earlier one, on every device.
        tablet.mark(T1, "alice", List.of(item(MINE, "EXPIRING")), null);
        assertEquals("EXPIRING", laptop.state(T1, "alice").viewed().get(MINE));
        assertEquals(1, repository.writes.stream().filter(w -> w.startsWith("start")).count(), "the state is made once");
    }

    @Test
    void nobodyReadsOrMarksAnotherPersonsState() {
        laptop.mark(T1, "alice", List.of(item(MINE, "DECLINED")), NOW);
        assertEquals(Map.of(), laptop.state(T1, "bob").viewed(), "Bob's state is his own");
        assertNull(laptop.state(T1, "bob").noticedUpTo());
        assertEquals(Map.of(), laptop.state(T2, "alice").viewed(), "the same subject in another entity is another state");
        int before = repository.writes.size();
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(THEIRS, "APPROVED")), null)));
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T2, "alice", List.of(item(MINE, "APPROVED")), null)));
        // One of theirs among their own: nothing at all is marked.
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(MINE_TOO, "APPROVED"), item(THEIRS, "APPROVED")), NOW)));
        assertEquals(List.of(), repository.writes.subList(before, repository.writes.size()), "nothing was marked");
        assertFalse(laptop.state(T1, "alice").viewed().containsKey(MINE_TOO));
    }

    @Test
    void aBadChangeIsRefusedAndRecordsNothing() {
        int before = repository.writes.size();
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", null, null)), "nothing to mark");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(), null)), "nothing to mark");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(MINE, "SEEN")), null)), "an unknown state");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(MINE, "PENDING")), null)), "waiting is no notice");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(MINE, "USED")), null)), "used is no notice");
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(null, "APPROVED")), null)));
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", List.of(item(MINE, null)), null)));
        List<RequestReadStateService.Item> withNull = new ArrayList<>();
        withNull.add(null);
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", withNull, null)));
        List<RequestReadStateService.Item> tooMany = IntStream.rangeClosed(0, RequestReadStateService.MARK_LIMIT)
                .mapToObj(i -> item(MINE, "APPROVED")).toList();
        assertEquals("SDV-APR-019", code(() -> laptop.mark(T1, "alice", tooMany, null)), "more than 100");
        assertEquals(before, repository.writes.size(), "nothing was written, not even the state");
        assertThrows(InternalCheckFailed.class, () -> laptop.state(null, "alice"));
        assertThrows(InternalCheckFailed.class, () -> laptop.state(T1, " "));
    }

    @Test
    void thePopUpsTimeIsTheServersNeverLaterThanNow() {
        assertEquals(NOW, laptop.mark(T1, "alice", null, NOW.plus(Duration.ofDays(2))).noticedUpTo(), "a later time is kept as now");
        assertEquals(NOW, laptop.mark(T1, "alice", null, NOW.minus(Duration.ofDays(2))).noticedUpTo(), "it never moves back");
        assertEquals(Set.of("APPROVED", "DECLINED", "EXPIRED", "EXPIRING"), RequestReadStateService.STATES);
    }
}
