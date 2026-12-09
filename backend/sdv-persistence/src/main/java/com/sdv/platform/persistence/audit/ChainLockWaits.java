package com.sdv.platform.persistence.audit;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Task 0133 (Q-26 (a)): how long sealing waited for each entity's audit chain lock, over the last hour, kept in memory
 * by this Vero (each instance its own). Operations › Health shows it, with the busiest second, so the trigger for
 * several chains per entity (BACKLOG: an entity's audit writes pass 50% of the measured rate) can be watched.
 */
public final class ChainLockWaits {
    /** Times in milliseconds, the window in minutes (no Duration in an answer, JsonShapesBaselineTest); busiestSecond is the most sealings this Vero made for the entity in one second. */
    public record Summary(long sealings, double medianMs, double p95Ms, double longestMs, int busiestSecond, int overMinutes) { }

    static final Duration WINDOW = Duration.ofHours(1);
    /** At most this many samples per entity; the oldest go first (about 55 a second for the whole hour). */
    static final int MAX_SAMPLES = 200_000;

    private record Sample(long epochSecond, long nanos) { }

    private final Clock clock;
    private final Map<UUID, ArrayDeque<Sample>> byTenant = new ConcurrentHashMap<>();

    public ChainLockWaits(Clock clock) {
        this.clock = clock;
    }

    void record(UUID tenant, long nanos) {
        Instant now = clock.instant();
        ArrayDeque<Sample> samples = byTenant.computeIfAbsent(tenant, t -> new ArrayDeque<>());
        synchronized (samples) {
            samples.addLast(new Sample(now.getEpochSecond(), Math.max(0, nanos)));
            trim(samples, now);
        }
    }

    public Summary summary(UUID tenant) {
        Instant now = clock.instant();
        ArrayDeque<Sample> samples = byTenant.get(tenant);
        Sample[] copy;
        if (samples == null) {
            copy = new Sample[0];
        } else {
            synchronized (samples) {
                trim(samples, now);
                copy = samples.toArray(new Sample[0]);
            }
        }
        if (copy.length == 0) return new Summary(0, 0, 0, 0, 0, (int) WINDOW.toMinutes());
        long[] waits = new long[copy.length];
        Map<Long, Integer> perSecond = new HashMap<>();
        for (int i = 0; i < copy.length; i++) {
            waits[i] = copy[i].nanos();
            perSecond.merge(copy[i].epochSecond(), 1, Integer::sum);
        }
        Arrays.sort(waits);
        int busiest = perSecond.values().stream().mapToInt(Integer::intValue).max().orElse(0);
        return new Summary(copy.length, ms(waits[waits.length / 2]),
                ms(waits[(int) Math.min(waits.length - 1, Math.round(waits.length * 0.95))]), ms(waits[waits.length - 1]), busiest, (int) WINDOW.toMinutes());
    }

    private static void trim(ArrayDeque<Sample> samples, Instant now) {
        long oldest = now.minus(WINDOW).getEpochSecond();
        while (!samples.isEmpty() && (samples.peekFirst().epochSecond() < oldest || samples.size() > MAX_SAMPLES)) samples.removeFirst();
    }

    private static double ms(long nanos) {
        return Math.round(nanos / 10_000.0) / 100.0;
    }
}
