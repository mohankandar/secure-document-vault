package com.sdv.platform.web.licensing;

import com.documentplatform.crypto.CustomerId;
import com.documentplatform.crypto.fingerprint.Fingerprinter;
import com.documentplatform.crypto.testkit.InMemoryKeyService;
import com.sdv.platform.security.SdvRole;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0108 item 1, on a real PostgreSQL (changeset 054): two Vero instances on one database count concurrent seats
 * together. The same person on both counts once; two people on two instances count two; the day's peak is right.
 */
@EnabledIfEnvironmentVariable(named = "SDV_IT_JDBC_URL", matches = "jdbc:postgresql://localhost:5433/sdv_schema_test(_[1-9])?")
class ActiveSeatsPostgresTest {
    private static final UUID A = UUID.fromString("10000000-0000-0000-0000-000000010801"), B = UUID.fromString("10000000-0000-0000-0000-000000010802");
    private static final CustomerId CUSTOMER = CustomerId.fromTenantId("TEN-ACTIVE-SEATS-0001");
    private static final Instant T0 = Instant.parse("2027-03-10T10:00:00Z");
    private static final LocalDate DAY = LocalDate.of(2027, 3, 10);
    private final JdbcTemplate db = new JdbcTemplate(new DriverManagerDataSource(System.getenv("SDV_IT_JDBC_URL"), System.getenv("SDV_IT_JDBC_USER"), System.getenv("SDV_IT_JDBC_PASSWORD")));
    private final InMemoryKeyService keys = new InMemoryKeyService().createKeysOnDemand();
    private final AtomicReference<Instant> now = new AtomicReference<>(T0);
    private final Clock clock = new Clock() {
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now.get(); }
    };

    /** One Vero instance: its own meter, the same database and key service. */
    private record Instance(SeatMeter meter, ActiveSeats shared) {
        void share() { meter.recent().forEach(shared::record); }
    }

    private Instance instance() {
        return new Instance(new SeatMeter(clock), new ActiveSeats(db, new NamedSeats(db, new Fingerprinter(keys), CUSTOMER)));
    }

    private int across(Instance i, UUID entity) {
        return i.shared().count(entity, now.get().minus(SeatMeter.ACTIVE));
    }

    @Test
    void twoInstancesCountTogetherAndAPersonOnce() {
        for (UUID e : List.of(A, B)) db.update("insert into tenants(tenant_id, tenant_key, display_name, status) values (?, ?, 'Seats', 'ACTIVE')", e, "active-seats-" + e);
        Instance one = instance(), two = instance();
        Set<SdvRole> user = Set.of(SdvRole.BUSINESS_USER);

        // The same person on both instances counts once.
        one.meter().seen(A, "dana", user);
        now.set(T0.plusSeconds(60));
        two.meter().seen(A, "dana", user);
        one.share();
        two.share();
        assertEquals(1, across(one, A));
        assertEquals(1, across(two, A));
        assertEquals(1, db.queryForObject("select count(*) from usage_active_seats where tenant_id = ?", Integer.class, A));
        assertEquals(java.sql.Timestamp.from(T0.plusSeconds(60)), db.queryForObject("select last_seen_at from usage_active_seats where tenant_id = ?", java.sql.Timestamp.class, A),
                "the later time wins");
        one.share();
        assertEquals(java.sql.Timestamp.from(T0.plusSeconds(60)), db.queryForObject("select last_seen_at from usage_active_seats where tenant_id = ?", java.sql.Timestamp.class, A),
                "an earlier time never moves the row back");

        // Two people on two instances count two; each instance alone sees one.
        two.meter().seen(B, "jonas", user);
        one.meter().seen(B, "priya", user);
        one.share();
        two.share();
        assertEquals(2, across(one, B));
        assertEquals(1, one.meter().counts().get(B).concurrentPeak(), "alone, an instance sees one");

        // The day's peak: two across instances, then one has gone quiet; the peak stays two.
        SeatMeter.Counts peak = UsageJob.combined(DAY, one.meter().counts().get(B), across(one, B), null);
        assertEquals(new SeatMeter.Counts(DAY, 2), peak);
        now.set(T0.plus(Duration.ofMinutes(20)));
        two.meter().seen(B, "jonas", user);
        two.share();
        assertEquals(1, across(two, B), "priya is no longer active");
        assertEquals(new SeatMeter.Counts(DAY, 2), UsageJob.combined(DAY, two.meter().counts().get(B), across(two, B), peak));

        // The hashes name nobody, and old rows go.
        for (String hash : db.queryForList("select person_hash from usage_active_seats where tenant_id in (?, ?)", String.class, A, B)) {
            for (String person : List.of("dana", "jonas", "priya")) assertFalse(hash.contains(person));
        }
        assertEquals(2, one.shared().deleteBefore(T0.plus(Duration.ofMinutes(19))), "dana and priya; jonas was seen again at 20 minutes");
        assertEquals(1, db.queryForObject("select count(*) from usage_active_seats where tenant_id in (?, ?)", Integer.class, A, B));
        db.update("delete from usage_active_seats where tenant_id in (?, ?)", A, B);
    }
}
