package com.sdv.platform.application.port;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Task 0133: the end of each entity's audit chain, written outside the database (sdv.audit.anchor-folder), so that
 * cutting off the newest rows shows. Each line carries its own seal ({@code AuditSeal.anchor}).
 */
public interface AuditAnchors {
    record Anchor(Instant at, UUID tenantId, long lastSeq, byte[] lastSeal, byte[] mac) { }

    /** A line that could not be read as an anchor (its number in the file and why). */
    record Damaged(long line, String why) { }

    record Read(List<Anchor> anchors, List<Damaged> damaged) { }

    /** False when no folder is set: anchors are off (a warning, design section 5). */
    boolean enabled();

    void append(Anchor anchor);

    Read readAll();

    /** The newest anchor of the entity, if any. */
    default Optional<Anchor> newest(UUID tenantId) {
        return readAll().anchors().stream().filter(a -> a.tenantId().equals(tenantId))
                .reduce((a, b) -> b.lastSeq() >= a.lastSeq() ? b : a);
    }

    AuditAnchors OFF = new AuditAnchors() {
        @Override public boolean enabled() { return false; }
        @Override public void append(Anchor anchor) { }
        @Override public Read readAll() { return new Read(List.of(), List.of()); }
    };
}
