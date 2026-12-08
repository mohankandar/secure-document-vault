package com.sdv.platform.application.port;

import java.util.UUID;

/**
 * Task 0110b (docs/product/ROLES-AND-ACCESS.md 6, "support session"): whether Platform Operations may act in
 * an entity now, and the record of each use. Read by the capability check (sdv-security): without an open session,
 * PLATFORM_OPERATIONS_ADMIN gives nothing in that entity.
 */
public interface SupportSessionGate {
    /** Fail closed: no gate means no session. */
    SupportSessionGate CLOSED = new SupportSessionGate() {
        @Override public boolean open(UUID tenantId) { return false; }
        @Override public void used(UUID tenantId, String subject, String capability) { }
    };

    boolean open(UUID tenantId);

    /** Platform Operations used a capability in the entity's open session (audited, at most once a minute each). */
    void used(UUID tenantId, String subject, String capability);
}
