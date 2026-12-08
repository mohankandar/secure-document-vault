package com.sdv.platform.application.grants;

import com.sdv.platform.application.port.ItLookRepository;
import com.sdv.platform.application.port.SupportSessionRepository;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Task 0110b: in-memory stores for the two grant tables and a clock the tests move. */
final class MemoryGrants {
    private MemoryGrants() { }

    static final class MovingClock extends Clock {
        Instant now;
        MovingClock(Instant start) { now = start; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
        void advanceMinutes(long minutes) { now = now.plusSeconds(minutes * 60); }
    }

    static class Sessions implements SupportSessionRepository {
        final Map<UUID, Session> rows = new LinkedHashMap<>();

        @Override public Optional<Session> lockUnended(UUID tenantId) {
            return rows.values().stream().filter(s -> s.tenantId().equals(tenantId) && s.endedAt() == null).findFirst();
        }
        @Override public Optional<Session> findOpen(UUID tenantId, Instant now) {
            return rows.values().stream().filter(s -> s.tenantId().equals(tenantId) && s.openAt(now)).findFirst();
        }
        @Override public void insert(Session s) {
            if (lockUnended(s.tenantId()).isPresent()) throw new IllegalStateException("unique: one unended session per entity");
            rows.put(s.sessionId(), s);
        }
        @Override public boolean end(UUID tenantId, UUID id, String by, String name, String why, Instant at) {
            Session s = rows.get(id);
            if (s == null || !s.tenantId().equals(tenantId) || s.endedAt() != null) return false;
            rows.put(id, new Session(s.sessionId(), s.tenantId(), s.grantedBy(), s.grantedByName(), s.reason(), s.startedAt(),
                    s.expiresAt(), at, by, name, why));
            return true;
        }
        @Override public List<Session> recent(UUID tenantId, int limit) {
            return rows.values().stream().filter(s -> s.tenantId().equals(tenantId))
                    .sorted(Comparator.comparing(Session::startedAt).reversed()).limit(limit).toList();
        }
        @Override public List<Session> due(Instant now, int limit) {
            return rows.values().stream().filter(s -> s.endedAt() == null && !s.expiresAt().isAfter(now)).limit(limit).toList();
        }
    }

    static final class Looks implements ItLookRepository {
        final Map<UUID, Grant> rows = new LinkedHashMap<>();

        @Override public void insert(Grant g) { rows.put(g.grantId(), g); }
        @Override public Optional<Grant> find(UUID tenantId, UUID id) {
            return Optional.ofNullable(rows.get(id)).filter(g -> g.tenantId().equals(tenantId));
        }
        @Override public Optional<Grant> findOpen(UUID tenantId, UUID doc, String to, Instant now) {
            return rows.values().stream().filter(g -> g.tenantId().equals(tenantId) && g.documentId().equals(doc)
                    && g.grantedTo().equals(to) && g.openAt(now)).findFirst();
        }
        @Override public boolean end(UUID tenantId, UUID id, String by, String why, Instant at) {
            Grant g = rows.get(id);
            if (g == null || !g.tenantId().equals(tenantId) || g.endedAt() != null) return false;
            rows.put(id, with(g, g.firstOpenedAt(), at, by, why));
            return true;
        }
        @Override public void markOpened(UUID tenantId, UUID id, Instant at) {
            Grant g = rows.get(id);
            if (g != null && g.firstOpenedAt() == null) rows.put(id, with(g, at, g.endedAt(), g.endedBy(), g.endReason()));
        }
        @Override public List<Grant> grantedBy(UUID tenantId, String by, Instant since, int limit) {
            return list(g -> g.tenantId().equals(tenantId) && g.grantedBy().equals(by) && !g.grantedAt().isBefore(since), limit);
        }
        @Override public List<Grant> grantedTo(UUID tenantId, String to, Instant since, int limit) {
            return list(g -> g.tenantId().equals(tenantId) && g.grantedTo().equals(to) && !g.grantedAt().isBefore(since), limit);
        }
        @Override public List<Grant> due(Instant now, int limit) {
            return list(g -> g.endedAt() == null && !g.expiresAt().isAfter(now), limit);
        }
        private List<Grant> list(java.util.function.Predicate<Grant> keep, int limit) {
            List<Grant> out = new ArrayList<>(rows.values().stream().filter(keep).toList());
            out.sort(Comparator.comparing(Grant::grantedAt).reversed());
            return out.stream().limit(limit).toList();
        }
        private static Grant with(Grant g, Instant opened, Instant ended, String by, String why) {
            return new Grant(g.grantId(), g.tenantId(), g.documentId(), g.grantedBy(), g.grantedByName(), g.grantedTo(),
                    g.reason(), g.minutes(), g.grantedAt(), g.expiresAt(), opened, ended, by, why);
        }
    }
}
