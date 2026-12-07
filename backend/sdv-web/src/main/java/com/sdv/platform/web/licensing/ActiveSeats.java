package com.sdv.platform.web.licensing;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Task 0108 (owner: concurrent seats counted across instances, changeset 054). Each Vero writes who it saw lately, as a
 * keyed hash with the last time, into one table shared by every Vero of the database; the concurrent count is the people
 * seen by any of them within the active window, each once. The hash's context has no month or day, so a person keeps one
 * row across midnight; rows older than an hour are removed. Without a key service nothing is written and each Vero counts
 * only its own people (as before).
 */
@Component
public class ActiveSeats {
    static final String CONTEXT = "usage-active-seat:";
    private final JdbcTemplate db;
    private final NamedSeats keys;

    public ActiveSeats(JdbcTemplate db, NamedSeats keys) {
        this.db = db;
        this.keys = keys;
    }

    boolean usable() {
        return keys.usable();
    }

    /** Writes this Vero's people of an entity; a later time wins, an earlier one never moves a row back. */
    void record(UUID entity, Map<String, Instant> lastSeen) {
        if (lastSeen.isEmpty()) return;
        List<String> subjects = new ArrayList<>(lastSeen.keySet());
        List<String> hashes = keys.keyed(CONTEXT + entity, subjects);
        List<Object[]> rows = new ArrayList<>();
        for (int i = 0; i < subjects.size(); i++) rows.add(new Object[]{entity, hashes.get(i), Timestamp.from(lastSeen.get(subjects.get(i)))});
        db.batchUpdate("""
                insert into usage_active_seats (tenant_id, person_hash, last_seen_at) values (?, ?, ?)
                on conflict (tenant_id, person_hash) do update set last_seen_at = greatest(usage_active_seats.last_seen_at, excluded.last_seen_at)
                """, rows);
    }

    /** People of the entity seen by any Vero at or after {@code since}. */
    int count(UUID entity, Instant since) {
        Integer n = db.queryForObject("select count(*) from usage_active_seats where tenant_id = ? and last_seen_at >= ?",
                Integer.class, entity, Timestamp.from(since));
        return n == null ? 0 : n;
    }

    /** Removes rows last seen before {@code cutoff}, for every entity. */
    int deleteBefore(Instant cutoff) {
        return db.update("delete from usage_active_seats where last_seen_at < ?", Timestamp.from(cutoff));
    }
}
