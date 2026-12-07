package com.sdv.platform.web.licensing;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

/** Task 0108 item 1: the day's concurrent peak takes this Vero, every Vero together and what was written today. */
class UsageSeatPeakTest {
    private static final LocalDate DAY = LocalDate.of(2027, 3, 10);

    @Test
    void theHighestOfOwnAcrossAndAlreadyWrittenForTheDay() {
        assertEquals(new SeatMeter.Counts(DAY, 5), UsageJob.combined(DAY, new SeatMeter.Counts(DAY, 2), 5, null), "every Vero together");
        assertEquals(new SeatMeter.Counts(DAY, 4), UsageJob.combined(DAY, new SeatMeter.Counts(DAY, 4), 1, null), "own peak earlier in the day");
        assertEquals(new SeatMeter.Counts(DAY, 6), UsageJob.combined(DAY, new SeatMeter.Counts(DAY, 1), 2, new SeatMeter.Counts(DAY, 6)), "never below what was written");
        assertEquals(new SeatMeter.Counts(DAY, 2), UsageJob.combined(DAY, new SeatMeter.Counts(DAY.minusDays(1), 9), 2, new SeatMeter.Counts(DAY.minusDays(1), 9)),
                "yesterday's numbers don't count today");
        assertEquals(new SeatMeter.Counts(DAY, 3), UsageJob.combined(DAY, null, 3, null), "people on other instances only");
        assertNull(UsageJob.combined(DAY, null, 0, null), "nobody");
        SeatMeter.Counts old = new SeatMeter.Counts(DAY.minusDays(1), 4);
        assertSame(old, UsageJob.combined(DAY, old, 0, null), "nobody today: the meter's own day, as before");
    }
}
