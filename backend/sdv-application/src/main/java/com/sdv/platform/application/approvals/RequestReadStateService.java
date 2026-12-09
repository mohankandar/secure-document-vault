package com.sdv.platform.application.approvals;

import com.sdv.platform.application.port.RequestReadStateRepository;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.InternalCheckFailed;
import com.sdv.platform.domain.error.SdvErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Task 0125 (backlog 7, Q-18): a requester's read state for their own access requests, kept on the server so every
 * device shows the same (before, each browser kept it). It holds what they marked read, per request and state (a
 * decision, or EXPIRING while a waiting request is about to expire), and up to which decision time the pop-up told them.
 * <ul>
 *   <li>The first read makes the state: everything decided by then counts as read, so old decisions aren't announced
 *       as new (as each browser did on its first run).</li>
 *   <li>A person reads and marks only their own state, and marks only requests they made in this entity; anything else
 *       is refused with SDV-APR-019, the same whether the request is someone else's or isn't there.</li>
 *   <li>Times are the server's: a "noticed up to" later than now is kept as now.</li>
 * </ul>
 * Nothing here is audited: it is what a person has looked at, not an access or a change to a record.
 */
@Service
public class RequestReadStateService {
    /** The states a request can be marked read in (the screens' notices). */
    public static final Set<String> STATES = Set.of("APPROVED", "DECLINED", "EXPIRED", "EXPIRING");
    /** At most this many requests in one call (the request list shows at most 100). */
    public static final int MARK_LIMIT = 100;
    public static final String REFUSED = "Vero couldn't record this as read: it names a request that isn't one of yours, or a state Vero doesn't know.";

    private final RequestReadStateRepository reads;
    private final Clock clock;

    @Autowired
    public RequestReadStateService(RequestReadStateRepository reads) {
        this(reads, Clock.systemUTC());
    }

    RequestReadStateService(RequestReadStateRepository reads, Clock clock) {
        this.reads = reads;
        this.clock = clock;
    }

    /** This person's state; made on the first call. */
    public ReadState state(UUID tenantId, String subject) {
        require(tenantId, subject);
        reads.start(tenantId, subject, clock.instant());
        return current(tenantId, subject);
    }

    /**
     * Marks requests read (each in the state it is in on the screen) and/or moves the pop-up's "told up to" time; then
     * this person's state.
     */
    public ReadState mark(UUID tenantId, String subject, List<Item> viewed, Instant noticedUpTo) {
        require(tenantId, subject);
        List<Item> items = viewed == null ? List.of() : viewed;
        if (items.size() > MARK_LIMIT || (items.isEmpty() && noticedUpTo == null)) throw refused();
        Map<UUID, String> states = new LinkedHashMap<>();
        for (Item i : items) {
            if (i == null || i.requestId() == null || i.state() == null || !STATES.contains(i.state())) throw refused();
            states.put(i.requestId(), i.state());
        }
        Instant now = clock.instant();
        reads.start(tenantId, subject, now);
        if (!states.isEmpty()) {
            if (!reads.findOwn(tenantId, subject, states.keySet()).containsAll(states.keySet())) throw refused();
            reads.markRead(tenantId, subject, states, now);
        }
        if (noticedUpTo != null) reads.noticedUpTo(tenantId, subject, noticedUpTo.isAfter(now) ? now : noticedUpTo);
        return current(tenantId, subject);
    }

    private ReadState current(UUID tenantId, String subject) {
        Instant noticed = reads.findMark(tenantId, subject).map(RequestReadStateRepository.Mark::noticedUpTo).orElse(null);
        return new ReadState(noticed, Map.copyOf(reads.findReads(tenantId, subject)));
    }

    private static CodedRefusal.BadRequest refused() {
        return new CodedRefusal.BadRequest(SdvErrorCode.APR_019, REFUSED);
    }

    private static void require(UUID tenantId, String subject) {
        if (tenantId == null) throw new InternalCheckFailed("tenantId is required.");
        if (subject == null || subject.isBlank()) throw new InternalCheckFailed("subject is required.");
    }

    /** One request marked read in a state. */
    public record Item(UUID requestId, String state) { }

    /** What the person has been told: the pop-up's time (null: nothing decided yet) and each request's read state. */
    public record ReadState(Instant noticedUpTo, Map<UUID, String> viewed) { }
}
