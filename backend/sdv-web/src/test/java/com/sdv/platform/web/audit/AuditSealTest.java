package com.sdv.platform.web.audit;

import com.sdv.platform.domain.audit.AuditSeal;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Task 0133: a seal covers every column, the chain number, the seal before, the entity and the key. */
class AuditSealTest {
    private static final UUID TENANT = UUID.fromString("10000000-0000-0000-0000-000000013310");
    private static final byte[] KEY = new byte[32];

    private static AuditSeal.StoredRow row(String details, String name) {
        return new AuditSeal.StoredRow(UUID.fromString("20000000-0000-0000-0000-000000000001"), TENANT, "USER", "ari",
                "DOCUMENT_VIEW_OPENED", "DOCUMENT", "d1", 1_765_000_000_000_000L, null, "SUCCESS", details, name);
    }

    @Test
    void anyChangeGivesAnotherSeal() {
        byte[] seal = AuditSeal.seal(KEY, TENANT, 5, AuditSeal.NONE, row("{\"n\": 1}", "Ari"));
        assertEquals(32, seal.length);
        assertArrayEquals(seal, AuditSeal.seal(KEY, TENANT, 5, AuditSeal.NONE, row("{\"n\": 1}", "Ari")), "the same row gives the same seal");
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(KEY, TENANT, 5, AuditSeal.NONE, row("{\"n\": 2}", "Ari"))), "details");
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(KEY, TENANT, 5, AuditSeal.NONE, row("{\"n\": 1}", null))), "a name taken away");
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(KEY, TENANT, 6, AuditSeal.NONE, row("{\"n\": 1}", "Ari"))), "the chain number");
        byte[] before = new byte[32];
        before[0] = 1;
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(KEY, TENANT, 5, before, row("{\"n\": 1}", "Ari"))), "the seal before");
        byte[] other = KEY.clone();
        other[0] = 1;
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(other, TENANT, 5, AuditSeal.NONE, row("{\"n\": 1}", "Ari"))), "another key");
        assertFalse(AuditSeal.same(seal, AuditSeal.seal(null, TENANT, 5, AuditSeal.NONE, row("{\"n\": 1}", "Ari"))), "no key is not the same as a key");
    }

    @Test
    void partsCantBeShiftedFromOneColumnToTheNext() {
        AuditSeal.StoredRow a = new AuditSeal.StoredRow(UUID.randomUUID(), TENANT, "USER", "ab", "C", "T", "x", 1, null, "SUCCESS", "{}", null);
        AuditSeal.StoredRow b = new AuditSeal.StoredRow(a.auditEventId(), TENANT, "USER", "a", "bC", "T", "x", 1, null, "SUCCESS", "{}", null);
        assertFalse(AuditSeal.same(AuditSeal.seal(KEY, TENANT, 1, AuditSeal.NONE, a), AuditSeal.seal(KEY, TENANT, 1, AuditSeal.NONE, b)));
    }

    @Test
    void aRowOfAnotherEntityOrANumberBelowOneIsRefused() {
        AuditSeal.StoredRow r = row("{}", null);
        assertThrows(IllegalArgumentException.class, () -> AuditSeal.seal(KEY, UUID.randomUUID(), 1, AuditSeal.NONE, r));
        assertThrows(IllegalArgumentException.class, () -> AuditSeal.seal(KEY, TENANT, 0, AuditSeal.NONE, r));
    }

    @Test
    void theDigestOfTheRowsBeforeDependsOnEveryRowAndTheirOrder() {
        AuditSeal.Digest one = new AuditSeal.Digest();
        one.add(row("{\"n\": 1}", null));
        one.add(row("{\"n\": 2}", null));
        AuditSeal.Digest two = new AuditSeal.Digest();
        two.add(row("{\"n\": 2}", null));
        two.add(row("{\"n\": 1}", null));
        assertEquals(2, one.rows());
        assertNotEquals(one.hex(), two.hex());
    }
}
