package com.sdv.platform.application.port;

import java.util.UUID;

/**
 * Task 0133 (docs/design/AUDIT-INTEGRITY.md): seals the audit rows a transaction writes, in that transaction, just
 * before it commits. The audit writers insert their rows inside {@link #inTransaction} and name each row they inserted
 * with {@link #written}; the sealer numbers them in the entity's chain and stores their seals.
 */
public interface AuditSealer {
    /** Runs the write in the caller's transaction, or in a new short one when there is none, so its rows are sealed. */
    void inTransaction(Runnable write);

    /** A row this transaction inserted; it is sealed before the commit. */
    void written(UUID tenantId, UUID auditEventId);

    /** Seals nothing: only for tests that build a writer without a chain. Production wiring never uses it. */
    AuditSealer NONE = new AuditSealer() {
        @Override public void inTransaction(Runnable write) { write.run(); }
        @Override public void written(UUID tenantId, UUID auditEventId) { }
    };
}
