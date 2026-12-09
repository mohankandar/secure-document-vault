package com.sdv.platform.application.port;

import java.util.UUID;

/**
 * Task 0133: each entity's audit key. The key service makes it; the database holds it only wrapped. secret null means
 * no key service (a local start): the chain is then sealed with plain SHA-256.
 */
public interface AuditSealKeys {
    record SealKey(UUID keyId, byte[] secret) { }

    /** The entity's key, made the first time it is needed. Fails (fail closed) when it can't be had. */
    SealKey current(UUID tenantId);

    /** The key a seal names; fails when there is no such key or it can't be unwrapped. */
    SealKey byId(UUID tenantId, UUID keyId);

    /** True when a key service seals the chain (false: plain SHA-256, a local start). */
    boolean keyed();
}
