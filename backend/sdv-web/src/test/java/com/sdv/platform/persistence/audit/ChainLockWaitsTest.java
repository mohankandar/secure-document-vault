package com.sdv.platform.persistence.audit;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Task 0133 (Q-26 (a)): the chain lock's waits per entity over the last hour, with the busiest second. */
class ChainLockWaitsTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private static final class Moving extends Clock {
        Instant now = Instant.parse("2026-12-09T14:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @Test
    void medianP95LongestAndTheBusiestSecondForOneEntity() {
        Moving clock = new Moving();
        ChainLockWaits waits = new ChainLockWaits(clock);
        for (int i = 1; i <= 100; i++) waits.record(ENTITY, i * 10_000L);   // 0.01 ms to 1 ms
        clock.now = clock.now.plusSeconds(1);
        waits.record(ENTITY, 5_000_000L);                                    // 5 ms, the next second
        waits.record(OTHER, 1L);

        ChainLockWaits.Summary s = waits.summary(ENTITY);
        assertEquals(101, s.sealings());
        assertEquals(0.51, s.medianMs());
        assertEquals(0.97, s.p95Ms(), "index round(101 x 0.95) = 96, the 97th smallest");
        assertEquals(5.0, s.longestMs());
        assertEquals(100, s.busiestSecond());
        assertEquals(60, s.overMinutes());
        assertEquals(1, waits.summary(OTHER).sealings(), "each entity its own");
    }

    @Test
    void onlyTheLastHourCounts() {
        Moving clock = new Moving();
        ChainLockWaits waits = new ChainLockWaits(clock);
        waits.record(ENTITY, 2_000_000L);
        clock.now = clock.now.plus(Duration.ofMinutes(61));
        assertEquals(new ChainLockWaits.Summary(0, 0, 0, 0, 0, 60), waits.summary(ENTITY));
        assertEquals(0, waits.summary(UUID.randomUUID()).sealings(), "an entity with no sealing");
    }
}
