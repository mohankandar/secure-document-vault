package com.sdv.platform.domain.audit;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.UUID;

/**
 * Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md): the seal of one audit row.
 *
 * <p>{@code seal(n) = HMAC-SHA256(key, "VERO-AUDIT-1" | tenant | n | seal(n-1) | row)}, where the row is every column
 * of {@code audit_events} as the database returns it ({@link StoredRow}). Every part is written with its length, so
 * two different rows never give the same bytes. Without a key (a local start with no key service) the seal is plain
 * SHA-256 over the same bytes: it catches mistakes, not someone who wants to forge a row.
 *
 * <p>The writer and the check both seal what the database returned, so they never disagree about how JSON is spelled.
 */
public final class AuditSeal {
    public static final int LENGTH = 32;
    /** The seal before chain number 1. */
    public static final byte[] NONE = new byte[LENGTH];
    private static final byte[] DOMAIN = "VERO-AUDIT-1".getBytes(StandardCharsets.UTF_8);
    private static final byte[] ANCHOR_DOMAIN = "VERO-AUDIT-ANCHOR-1".getBytes(StandardCharsets.UTF_8);

    private AuditSeal() { }

    /**
     * One audit row as stored. occurredAtMicros: microseconds since 1970 (PostgreSQL's own precision);
     * safeDetails: {@code safe_details::text}, whose spelling PostgreSQL fixes.
     */
    public record StoredRow(UUID auditEventId, UUID tenantId, String actorType, String actorId, String action,
                            String targetType, String targetId, long occurredAtMicros, String correlationId,
                            String outcome, String safeDetails, String actorDisplayName) {
        /** The row's bytes: the same for the seal and for the digest of the rows written before the chain. */
        public byte[] bytes() {
            Out out = new Out();
            out.text(auditEventId.toString()).text(tenantId.toString()).text(actorType).text(actorId).text(action)
                    .text(targetType).text(targetId).number(occurredAtMicros).text(correlationId).text(outcome)
                    .text(safeDetails).text(actorDisplayName);
            return out.bytes();
        }
    }

    /** key null: no key service, plain SHA-256. */
    public static byte[] seal(byte[] key, UUID tenantId, long chainSeq, byte[] previous, StoredRow row) {
        if (chainSeq < 1) throw new IllegalArgumentException("A chain number starts at 1.");
        if (previous == null || previous.length != LENGTH) throw new IllegalArgumentException("The seal before must be 32 bytes.");
        if (!tenantId.equals(row.tenantId())) throw new IllegalArgumentException("The row belongs to another entity.");
        Out out = new Out();
        out.raw(DOMAIN).text(tenantId.toString()).number(chainSeq).raw(previous).raw(row.bytes());
        return mac(key, out.bytes());
    }

    /** An anchor line's own seal, so a line can't be made or changed without the key (key null: SHA-256). */
    public static byte[] anchor(byte[] key, UUID tenantId, long lastSeq, byte[] lastSeal, long atMillis) {
        Out out = new Out();
        out.raw(ANCHOR_DOMAIN).text(tenantId.toString()).number(lastSeq).raw(lastSeal).number(atMillis);
        return mac(key, out.bytes());
    }

    /** Constant-time comparison. */
    public static boolean same(byte[] a, byte[] b) {
        return a != null && b != null && MessageDigest.isEqual(a, b);
    }

    /** The digest of the rows written before an entity's chain started, fed one row at a time. */
    public static final class Digest {
        private final MessageDigest sha;
        private long rows;

        public Digest() {
            try {
                sha = MessageDigest.getInstance("SHA-256");
            } catch (GeneralSecurityException e) {
                throw new IllegalStateException("SHA-256 is not available.", e);
            }
        }

        public void add(StoredRow row) {
            byte[] b = row.bytes();
            sha.update(ByteBuffer.allocate(4).putInt(b.length).array());
            sha.update(b);
            rows++;
        }

        public long rows() {
            return rows;
        }

        public String hex() {
            return java.util.HexFormat.of().formatHex(sha.digest());
        }
    }

    private static byte[] mac(byte[] key, byte[] input) {
        try {
            if (key == null) return MessageDigest.getInstance("SHA-256").digest(input);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(input);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 is not available.", e);
        }
    }

    /** Length-prefixed parts: -1 for null, else the UTF-8 length and the bytes. */
    private static final class Out {
        private final ByteArrayOutputStream b = new ByteArrayOutputStream(256);

        Out text(String s) {
            if (s == null) return int32(-1);
            byte[] v = s.getBytes(StandardCharsets.UTF_8);
            int32(v.length);
            b.writeBytes(v);
            return this;
        }

        Out number(long n) {
            b.writeBytes(ByteBuffer.allocate(8).putLong(n).array());
            return this;
        }

        Out raw(byte[] v) {
            int32(v.length);
            b.writeBytes(v);
            return this;
        }

        private Out int32(int n) {
            b.writeBytes(ByteBuffer.allocate(4).putInt(n).array());
            return this;
        }

        byte[] bytes() {
            return b.toByteArray();
        }
    }
}
