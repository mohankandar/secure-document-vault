package com.sdv.platform.web.licensing;

import com.documentplatform.licensing.AllowanceType;
import com.documentplatform.licensing.LicenceService;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.persistence.identity.PlatformIdentityReads;
import com.sdv.platform.web.erase.WorkGate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Task 0075: writes the usage into platform-core's ledger: storage once a day (whole GB, rounded up), the seats whenever a
 * count grew. Numbers only, per entity; recorded, never enforced. The month's highest counts, so writing one again after
 * a restart changes nothing.
 */
@Component
public class UsageJob {
    private static final Logger log = LoggerFactory.getLogger(UsageJob.class);
    static final long GB = 1_000_000_000L;

    @FunctionalInterface
    interface Ledger { void record(String slotId, AllowanceType type, YearMonth month, long amount); }

    private final WorkGate gate;
    private final TenantRepository tenants;
    private final PlatformIdentityReads identity;
    private final JdbcTemplate db;
    private final SeatMeter seats;
    private final Ledger ledger;
    private final Clock clock = Clock.systemUTC();
    private LocalDate cleaned;
    private final Map<UUID, LocalDate> storageDone = new HashMap<>();
    private final Map<UUID, SeatMeter.Counts> written = new HashMap<>();
    private final Map<SeatMeter.Month, Integer> namedWritten = new HashMap<>();
    private final NamedSeats named;
    private final ActiveSeats active;
    /** Task 0108: rows of the shared active people older than this are removed. */
    static final Duration KEEP_ACTIVE = Duration.ofHours(1);

    public UsageJob(WorkGate gate, TenantRepository tenants, PlatformIdentityReads identity, JdbcTemplate db,
                    SeatMeter seats, LicenceService licence, NamedSeats named, ActiveSeats active) {
        this.gate = gate;
        this.tenants = tenants;
        this.identity = identity;
        this.db = db;
        this.seats = seats;
        this.named = named;
        this.active = active;
        this.ledger = (slot, type, month, amount) -> licence.usage().record(slot, licence.productCode().orElseThrow(), type, month, amount, true);
    }

    @Scheduled(initialDelayString = "${sdv.licensing.usage-initial-delay-ms:60000}", fixedDelayString = "${sdv.licensing.usage-delay-ms:300000}")
    public synchronized void run() {
        if (!gate.open()) return;
        writeNamed();
        try {
            LocalDate today = LocalDate.now(clock.withZone(ZoneOffset.UTC));
            YearMonth thisMonth = YearMonth.from(today);
            if (!today.equals(cleaned)) {
                named.deleteOlder(thisMonth);
                cleaned = today;
            }
            Map<UUID, SeatMeter.Counts> counts = seats.counts();
            boolean shared = shareActive();
            for (var tenant : tenants.findActive()) {
                UUID entity = tenant.tenantId();
                String slot = identity.slotOf(entity).map(PlatformIdentityReads.EntitySlot::slotId).orElse(null);
                if (slot == null) continue;
                if (!today.equals(storageDone.get(entity))) {
                    Long bytes = db.queryForObject("select coalesce(sum(content_size_bytes), 0) from documents where tenant_id = ? and status = 'AVAILABLE'", Long.class, entity);
                    ledger.record(slot, AllowanceType.STORAGE, thisMonth, gigabytes(bytes == null ? 0 : bytes));
                    storageDone.put(entity, today);
                }
                SeatMeter.Counts now = combined(today, counts.get(entity), shared ? acrossInstances(entity) : 0, written.get(entity));
                if (now != null) {
                    seats(slot, now, written.get(entity), thisMonth, ledger);
                    written.put(entity, now);
                }
                // The previous month too, for who signed in just before it ended.
                for (YearMonth month : new YearMonth[]{thisMonth.minusMonths(1), thisMonth}) {
                    SeatMeter.Month key = new SeatMeter.Month(entity, month);
                    int people = named.count(entity, month);
                    boolean known = namedWritten.containsKey(key);
                    if (month.equals(thisMonth) ? people > namedWritten.getOrDefault(key, 0) : known && people > namedWritten.get(key)) {
                        ledger.record(slot, AllowanceType.NAMED_SEATS, month, people);
                        namedWritten.put(key, people);
                    }
                }
            }
        } catch (RuntimeException ex) {
            log.warn("Writing the usage failed; the next run continues. Nothing is limited by it. Cause: {}", ex.getClass().getSimpleName());
        }
    }

    /**
     * Task 0108: writes who this Vero saw lately into the table every Vero shares, and removes old rows. False when there is
     * no key service or the writing failed: then this Vero counts only its own people, as before.
     */
    private boolean shareActive() {
        if (!active.usable()) return false;
        try {
            seats.recent().forEach(active::record);
            active.deleteBefore(clock.instant().minus(KEEP_ACTIVE));
            return true;
        } catch (RuntimeException ex) {
            log.warn("The active people can't be shared just now; this Vero counts its own. Cause: {}", ex.getClass().getSimpleName());
            return false;
        }
    }

    private int acrossInstances(UUID entity) {
        try {
            return active.count(entity, clock.instant().minus(SeatMeter.ACTIVE));
        } catch (RuntimeException ex) {
            log.warn("The active people of every Vero can't be counted just now. Cause: {}", ex.getClass().getSimpleName());
            return 0;
        }
    }

    /**
     * Task 0108: the day's concurrent peak: the highest of this Vero's own peak, the people active now in every Vero
     * together, and what was already written today. Null when nobody was seen.
     */
    static SeatMeter.Counts combined(LocalDate today, SeatMeter.Counts local, int across, SeatMeter.Counts before) {
        int peak = across;
        if (local != null && today.equals(local.day())) peak = Math.max(peak, local.concurrentPeak());
        if (before != null && today.equals(before.day())) peak = Math.max(peak, before.concurrentPeak());
        if (peak > 0) return new SeatMeter.Counts(today, peak);
        return local;
    }

    /** Task 0090: also when Vero stops, so a planned restart loses nobody. */
    @jakarta.annotation.PreDestroy
    void writeNamed() {
        if (!named.usable() || !gate.open()) return;
        seats.takePending().forEach((month, people) -> {
            try {
                named.add(month.entity(), month.month(), people);
            } catch (RuntimeException ex) {
                seats.giveBack(month, people);
                log.warn("Named seats can't be written just now; the next run continues. Cause: {}", ex.getClass().getSimpleName());
            }
        });
    }

    static long gigabytes(long bytes) {
        return bytes == 0 ? 0 : (bytes - 1) / GB + 1;
    }

    /** A count goes in when it grew, or when its day or month is new. A day of an earlier month is left out. */
    static void seats(String slot, SeatMeter.Counts now, SeatMeter.Counts before, YearMonth month, Ledger ledger) {
        if (YearMonth.from(now.day()).equals(month) && now.concurrentPeak() > 0
                && (before == null || !now.day().equals(before.day()) || now.concurrentPeak() > before.concurrentPeak())) {
            ledger.record(slot, AllowanceType.CONCURRENT_SEATS, month, now.concurrentPeak());
        }
    }
}
