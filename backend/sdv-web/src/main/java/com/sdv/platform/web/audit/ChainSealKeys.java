package com.sdv.platform.web.audit;

import com.documentplatform.crypto.CustomerId;
import com.documentplatform.crypto.KeyService;
import com.sdv.platform.application.port.AuditSealKeys;
import com.sdv.platform.domain.error.InternalCheckFailed;
import com.sdv.platform.persistence.audit.JdbcAuditSealKeyStore;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Task 0133 (design section 1): each entity's audit key. With a key service it is a data key from
 * {@link KeyService#newDataKey}, stored only wrapped, unwrapped once and kept in memory only (never logged). Without
 * one (keys null: a local start) the entity still gets a key row, with nothing in it, and the chain is plain SHA-256.
 *
 * <p>The key row is stored in its own transaction, so a rolled-back action never leaves a seal naming a key that isn't there.
 */
public class ChainSealKeys implements AuditSealKeys {
    private final KeyService keys;
    private final CustomerId customer;
    private final JdbcAuditSealKeyStore store;
    private final TransactionTemplate own;
    private final Map<UUID, SealKey> byKey = new ConcurrentHashMap<>();
    private final Map<UUID, UUID> byTenant = new ConcurrentHashMap<>();

    public ChainSealKeys(KeyService keys, CustomerId customer, JdbcAuditSealKeyStore store, PlatformTransactionManager transactions) {
        this.keys = keys;
        this.customer = customer;
        this.store = store;
        this.own = new TransactionTemplate(transactions);
        this.own.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Override
    public boolean keyed() {
        return keys != null;
    }

    @Override
    public SealKey current(UUID tenantId) {
        UUID known = byTenant.get(tenantId);
        if (known != null) return byKey.get(known);
        JdbcAuditSealKeyStore.Stored stored = own.execute(s -> store.forTenant(tenantId).orElseGet(() -> {
            String wrapped = null;
            if (keys != null) {
                try (KeyService.DataKey made = keys.newDataKey(customer)) {
                    wrapped = made.wrapped();
                }
            }
            store.insertIfNone(new JdbcAuditSealKeyStore.Stored(UUID.randomUUID(), tenantId, wrapped));
            return store.forTenant(tenantId).orElseThrow(() -> new InternalCheckFailed("The entity's audit key could not be stored."));
        }));
        return remember(stored);
    }

    @Override
    public SealKey byId(UUID tenantId, UUID keyId) {
        SealKey known = byKey.get(keyId);
        if (known != null) {
            if (!tenantId.equals(byTenantOf(keyId))) throw new InternalCheckFailed("An audit key belongs to another entity.");
            return known;
        }
        JdbcAuditSealKeyStore.Stored stored = store.byId(keyId).orElseThrow(() -> new InternalCheckFailed("An audit seal names a key that isn't there."));
        if (!tenantId.equals(stored.tenantId())) throw new InternalCheckFailed("An audit key belongs to another entity.");
        return remember(stored);
    }

    private UUID byTenantOf(UUID keyId) {
        return byTenant.entrySet().stream().filter(e -> e.getValue().equals(keyId)).map(Map.Entry::getKey).findFirst().orElse(null);
    }

    private SealKey remember(JdbcAuditSealKeyStore.Stored stored) {
        byte[] secret = null;
        if (stored.wrapped() != null) {
            if (keys == null) throw new InternalCheckFailed("The audit key was made by a key service, and none is set up.");
            secret = keys.unwrap(customer, stored.wrapped());
        }
        // A key row with nothing in it was made without a key service. Writing goes on with it (plain SHA-256), and
        // with a key service set up the check reports the chain as not keyed (AuditIntegrityService, UNKEYED_CHAIN).
        SealKey key = new SealKey(stored.keyId(), secret);
        byKey.put(stored.keyId(), key);
        byTenant.put(stored.tenantId(), stored.keyId());
        return key;
    }
}
