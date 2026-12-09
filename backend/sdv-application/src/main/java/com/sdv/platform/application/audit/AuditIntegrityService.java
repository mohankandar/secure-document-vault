package com.sdv.platform.application.audit;

import com.sdv.platform.application.port.AuditAnchors;
import com.sdv.platform.application.port.AuditChainReader;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.AuditSealKeys;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.audit.AuditSeal;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md section 6): checks each entity's audit chain.
 *
 * <ul>
 *   <li>Every seal again, under its key, with its number and the seal before: a changed row, a missing number, a seal
 *   whose row is gone, an unknown key, a chain whose first row isn't the start marker.</li>
 *   <li>The head equals the last seal; the newest anchor (outside the database) is not past the head and matches the
 *   seal at its number; anchor lines carry a valid seal of their own.</li>
 *   <li>Full check only: the rows written before the chain still give the start marker's count and digest.</li>
 * </ul>
 *
 * <p>The incremental check (every few minutes) starts where the last one ended; the full check (daily, and "Check now")
 * starts at 1. Each new finding is written once as a sealed {@code AUDIT_INTEGRITY_FAILED} event; IT acknowledges a
 * finding with a reason ({@code AUDIT_INTEGRITY_ACKNOWLEDGED}). After a check the head of each entity without open
 * findings is anchored. Findings name chain numbers, IDs and times only, never a row's contents.
 */
public class AuditIntegrityService {
    public static final String FAILED = "AUDIT_INTEGRITY_FAILED";
    public static final String ACKNOWLEDGED = "AUDIT_INTEGRITY_ACKNOWLEDGED";
    public static final String CHECKED = "AUDIT_INTEGRITY_CHECKED";
    public static final String CHAIN_STARTED = "AUDIT_CHAIN_STARTED";
    static final int PAGE = 10_000;
    static final int REASON_MAX = 500;

    public enum Kind {
        CHANGED_ROW, MISSING_NUMBERS, ROW_GONE, UNKNOWN_KEY, MARKER_MISSING, HEAD_MISMATCH, HEAD_WENT_BACK,
        CHAIN_SHORTER_THAN_ANCHOR, ANCHOR_MISMATCH, ANCHOR_DAMAGED, EARLIER_ROWS_CHANGED, UNKEYED_CHAIN
    }

    /**
     * where: chain numbers, an anchor (number@time), a line number or an ID; never contents. It never names the head's
     * number, which moves (the check's own AUDIT_INTEGRITY_FAILED rows extend the chain), so a finding keeps one key
     * and an acknowledgement stays valid. key: what an acknowledgement names.
     */
    public record Finding(UUID tenantId, Kind kind, String where) {
        public String key() {
            return kind + ":" + tenantId + ":" + where;
        }
    }

    public enum State { NOT_CHECKED, OK, FAILED }

    public record Status(State state, Instant checkedAt, boolean full, List<Finding> findings, boolean keyed, boolean anchorsOn) { }

    private final AuditChainReader chain;
    private final AuditSealKeys keys;
    private final AuditAnchors anchors;
    private final AuditEventPort audit;
    private final Clock clock;
    private final Map<UUID, long[]> wentBack = new ConcurrentHashMap<>();
    private final Map<UUID, Verified> verified = new ConcurrentHashMap<>();
    private volatile Status status;

    private record Verified(long seq, byte[] seal) { }

    public AuditIntegrityService(AuditChainReader chain, AuditSealKeys keys, AuditAnchors anchors, AuditEventPort audit, Clock clock) {
        this.chain = chain;
        this.keys = keys;
        this.anchors = anchors;
        this.audit = audit;
        this.clock = clock;
        this.status = new Status(State.NOT_CHECKED, null, false, List.of(), keys.keyed(), anchors.enabled());
    }

    public Status status() {
        return status;
    }

    /** The sealer saw an entity's head go back while Vero runs (design section 3). Reported at the next check. */
    public void headWentBack(UUID tenantId, long[] dbAndSeen) {
        wentBack.put(tenantId, dbAndSeen.clone());
    }

    /** IT's "Check now": a full check, audited for the entity of the person who asked. */
    public Status checkNow(UUID tenantId, String actorId, String actorName, String correlationId) {
        Status result = check(true);
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, "USER", actorId, CHECKED, "TENANT", tenantId.toString(),
                clock.instant(), correlationId, AuditOutcome.SUCCESS,
                "{\"findings\":" + result.findings().size() + ",\"full\":true}", actorName));
        return result;
    }

    public synchronized Status check(boolean full) {
        Instant now = clock.instant();
        AuditAnchors.Read anchorFile = anchors.readAll();
        List<Finding> open = new ArrayList<>();
        for (AuditChainReader.Head head : chain.heads()) {
            UUID tenant = head.tenantId();
            Map<String, Instant> acks = new HashMap<>();
            for (AuditChainReader.Acknowledged a : chain.acknowledged(tenant)) acks.put(a.finding(), a.at());
            List<Finding> found = checkTenant(head, full, anchorFile, acks);
            for (AuditAnchors.Damaged d : anchorFile.damaged()) found.add(new Finding(tenant, Kind.ANCHOR_DAMAGED, "line " + d.line()));
            long[] back = wentBack.get(tenant);
            if (back != null) found.add(new Finding(tenant, Kind.HEAD_WENT_BACK, Long.toString(back[1])));
            List<Finding> unacknowledged = found.stream().filter(f -> !acks.containsKey(f.key())).toList();
            try {
                report(tenant, unacknowledged);
            } catch (RuntimeException e) {
                // The entity's own audit can't take the event (its key can't be read, say): its findings stay open on
                // IT, Status and are written at the next check that can; the other entities are still checked.
            }
            open.addAll(unacknowledged);
            if (unacknowledged.isEmpty()) anchor(head, now);
        }
        status = new Status(open.isEmpty() ? State.OK : State.FAILED, now, full, List.copyOf(open), keys.keyed(), anchors.enabled());
        return status;
    }

    private List<Finding> checkTenant(AuditChainReader.Head head, boolean full, AuditAnchors.Read anchorFile, Map<String, Instant> acks) {
        UUID tenant = head.tenantId();
        List<Finding> found = new ArrayList<>();
        Verified from = full ? null : verified.get(tenant);
        long expected = from == null ? 1 : from.seq() + 1;
        byte[] previous = from == null ? AuditSeal.NONE : from.seal();
        // A key that can't be read is asked for once per check, not once per row (a null is kept as "unknown").
        Map<UUID, java.util.Optional<AuditSealKeys.SealKey>> keyCache = new HashMap<>();
        Map<Long, byte[]> sealAt = new HashMap<>();
        Set<Long> wanted = new java.util.HashSet<>();
        Instant lastAck = acks.values().stream().max(Instant::compareTo).orElse(Instant.MIN);
        List<AuditAnchors.Anchor> mine = anchorFile.anchors().stream()
                .filter(a -> a.tenantId().equals(tenant) && a.at().isAfter(lastAck)).toList();
        for (AuditAnchors.Anchor a : mine) wanted.add(a.lastSeq());
        String marker = null;
        boolean broken = false;
        long after = expected - 1;
        while (true) {
            List<AuditChainReader.Link> page = chain.links(tenant, after, PAGE);
            if (page.isEmpty()) break;
            for (AuditChainReader.Link link : page) {
                if (link.chainSeq() != expected) {
                    found.add(new Finding(tenant, Kind.MISSING_NUMBERS, expected + "-" + (link.chainSeq() - 1)));
                    broken = true;
                }
                expected = link.chainSeq() + 1;
                after = link.chainSeq();
                if (link.row() == null) {
                    found.add(new Finding(tenant, Kind.ROW_GONE, Long.toString(link.chainSeq())));
                    previous = link.seal();
                    broken = true;
                    continue;
                }
                AuditSealKeys.SealKey key = keyCache.computeIfAbsent(link.keyId(), id -> java.util.Optional.ofNullable(keyOrNull(tenant, id))).orElse(null);
                if (key == null) {
                    found.add(new Finding(tenant, Kind.UNKNOWN_KEY, Long.toString(link.chainSeq())));
                    previous = link.seal();
                    broken = true;
                    continue;
                }
                if (link.chainSeq() == 1) {
                    if (!CHAIN_STARTED.equals(link.row().action())) found.add(new Finding(tenant, Kind.MARKER_MISSING, "1"));
                    else marker = link.row().safeDetails();
                }
                byte[] again = AuditSeal.seal(key.secret(), tenant, link.chainSeq(), previous, link.row());
                if (!AuditSeal.same(again, link.seal())) {
                    found.add(new Finding(tenant, Kind.CHANGED_ROW, Long.toString(link.chainSeq())));
                    broken = true;
                }
                previous = link.seal();
                if (wanted.contains(link.chainSeq())) sealAt.put(link.chainSeq(), link.seal());
            }
        }
        long last = expected - 1;
        if (last != head.lastSeq() || (last > 0 && !AuditSeal.same(previous, head.lastSeal()))) {
            found.add(new Finding(tenant, Kind.HEAD_MISMATCH, "head"));
            broken = true;
        }
        if (!broken) verified.put(tenant, new Verified(last, previous));
        else verified.remove(tenant);

        AuditSealKeys.SealKey headKey = keyOrNull(tenant, head.keyId());
        if (headKey != null && headKey.secret() == null && keys.keyed()) found.add(new Finding(tenant, Kind.UNKEYED_CHAIN, head.keyId().toString()));
        for (AuditAnchors.Anchor a : mine) {
            byte[] mac = headKey == null ? null : AuditSeal.anchor(headKey.secret(), tenant, a.lastSeq(), a.lastSeal(), a.at().toEpochMilli());
            if (mac == null || !AuditSeal.same(mac, a.mac())) {
                found.add(new Finding(tenant, Kind.ANCHOR_DAMAGED, a.lastSeq() + "@" + a.at().toEpochMilli()));
            } else if (a.lastSeq() > head.lastSeq()) {
                found.add(new Finding(tenant, Kind.CHAIN_SHORTER_THAN_ANCHOR, a.lastSeq() + "@" + a.at().toEpochMilli()));
            } else if (sealAt.containsKey(a.lastSeq()) && !AuditSeal.same(sealAt.get(a.lastSeq()), a.lastSeal())) {
                found.add(new Finding(tenant, Kind.ANCHOR_MISMATCH, Long.toString(a.lastSeq())));
            }
        }
        if (full) {
            if (marker == null && head.lastSeq() > 0 && found.stream().noneMatch(f -> f.kind() == Kind.MARKER_MISSING)) {
                found.add(new Finding(tenant, Kind.MARKER_MISSING, "1"));
            } else if (marker != null) {
                AuditSeal.Digest digest = new AuditSeal.Digest();
                chain.unsealed(tenant, digest::add);
                long rows = number(marker, "earlierRows");
                String hex = text(marker, "earlierDigest");
                if (rows != digest.rows() || !digest.hex().equals(hex)) {
                    found.add(new Finding(tenant, Kind.EARLIER_ROWS_CHANGED, "before-chain"));
                }
            }
        }
        return found;
    }

    private AuditSealKeys.SealKey keyOrNull(UUID tenant, UUID keyId) {
        try {
            return keys.byId(tenant, keyId);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private void report(UUID tenant, List<Finding> findings) {
        if (findings.isEmpty()) return;
        Set<String> already = chain.reported(tenant);
        List<AuditEvent> events = new ArrayList<>();
        for (Finding f : findings) {
            if (already.contains(f.key())) continue;
            events.add(new AuditEvent(UUID.randomUUID(), tenant, "SYSTEM", "vero", FAILED, "TENANT", tenant.toString(),
                    clock.instant(), null, AuditOutcome.FAILED,
                    "{\"finding\":\"" + f.key() + "\",\"kind\":\"" + f.kind() + "\",\"where\":\"" + f.where() + "\"}", null));
        }
        if (!events.isEmpty()) audit.appendAll(events);
    }

    private void anchor(AuditChainReader.Head head, Instant at) {
        if (!anchors.enabled()) return;
        AuditSealKeys.SealKey key = keyOrNull(head.tenantId(), head.keyId());
        if (key == null) return;
        Instant when = Instant.ofEpochMilli(at.toEpochMilli());
        anchors.append(new AuditAnchors.Anchor(when, head.tenantId(), head.lastSeq(), head.lastSeal(),
                AuditSeal.anchor(key.secret(), head.tenantId(), head.lastSeq(), head.lastSeal(), when.toEpochMilli())));
    }

    /**
     * IT acknowledges an open finding with a reason (design section 9): written as a sealed AUDIT_INTEGRITY_ACKNOWLEDGED
     * event; the check then leaves that finding out and anchors the entity's current head again. SDV-AUD-020 when there
     * is no such open finding or no reason. A restore of the database shows as two findings, the chain shorter than the
     * anchor and the head gone back; acknowledging either is acknowledging the restore, so both go (the anchors before
     * an acknowledgement no longer count, and the head gone back is forgotten).
     */
    public void acknowledge(UUID tenantId, String findingKey, String reason, String actorId, String actorName, String correlationId) {
        String why = reason == null ? "" : reason.strip();
        if (why.isEmpty() || why.length() > REASON_MAX) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.AUD_020, "Say why, in 1 to " + REASON_MAX + " characters.");
        }
        Optional<Finding> finding = status.findings().stream()
                .filter(f -> f.key().equals(findingKey) && f.tenantId().equals(tenantId)).findFirst();
        if (finding.isEmpty()) throw new CodedRefusal.BadRequest(SdvErrorCode.AUD_020, "There is no such open finding for this entity.");
        Finding f = finding.get();
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("finding", f.key());
        details.put("kind", f.kind().name());
        details.put("where", f.where());
        details.put("reason", why);
        audit.append(new AuditEvent(UUID.randomUUID(), tenantId, "USER", actorId, ACKNOWLEDGED, "TENANT", tenantId.toString(),
                clock.instant(), correlationId, AuditOutcome.SUCCESS, json(details), actorName));
        if (f.kind() == Kind.HEAD_WENT_BACK || f.kind() == Kind.CHAIN_SHORTER_THAN_ANCHOR) wentBack.remove(tenantId);
        check(true);
    }

    private static String json(Map<String, Object> values) {
        StringBuilder b = new StringBuilder("{");
        for (Map.Entry<String, Object> e : values.entrySet()) {
            if (b.length() > 1) b.append(',');
            b.append('"').append(e.getKey()).append("\":\"").append(escape(String.valueOf(e.getValue()))).append('"');
        }
        return b.append('}').toString();
    }

    private static String escape(String s) {
        StringBuilder b = new StringBuilder(s.length() + 8);
        for (char c : s.toCharArray()) {
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                default -> {
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        return b.toString();
    }

    private static long number(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\"\\s*:\\s*(\\d+)").matcher(json);
        return m.find() ? Long.parseLong(m.group(1)) : -1;
    }

    private static String text(String json, String name) {
        Matcher m = Pattern.compile("\"" + name + "\"\\s*:\\s*\"([0-9a-f]*)\"").matcher(json);
        return m.find() ? m.group(1) : "";
    }
}
