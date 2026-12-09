package com.sdv.platform.application.quarantine;

import com.sdv.platform.application.port.RecordValuesPort;

import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.approvals.ApprovalSettings;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.MetadataFieldDefinitionRepository;
import com.sdv.platform.application.port.QuarantineRepository.DocumentFacts;
import com.sdv.platform.application.port.QuarantineRepository.Exposure;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.metadata.MetadataFieldDefinition;
import com.sdv.platform.domain.metadata.MetadataFieldType;
import com.sdv.platform.domain.metadata.MetadataNormalization;
import com.sdv.platform.domain.metadata.MetadataSearchMode;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Task 0048: the quarantine rules, with the store in memory and the levels as the guard gives them. Each test names the
 * rule it holds.
 */
class QuarantineServiceTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID OTHER_TENANT = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final UUID SOURCE = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private static final UUID STD = UUID.fromString("40000000-0000-0000-0000-000000000001");
    private static final UUID CONF = UUID.fromString("40000000-0000-0000-0000-000000000002");
    private static final UUID HIGH = UUID.fromString("40000000-0000-0000-0000-000000000003");
    private static final UUID OLD = UUID.fromString("40000000-0000-0000-0000-000000000004");
    private static final UUID DELETED = UUID.fromString("40000000-0000-0000-0000-000000000005");
    private static final Instant NOW = Instant.parse("2026-11-20T10:00:00Z");

    private static final Clearance STEWARD = new Clearance(true, false, List.of("DOCUMENT_STEWARD"), true);
    private static final Clearance RESTRICTED = new Clearance(true, true, List.of("RESTRICTED_STEWARD"), true);
    private static final Clearance ADMIN = new Clearance(false, false, List.of("BUSINESS_ADMIN"), false);

    private final InMemoryQuarantineRepository store = new InMemoryQuarantineRepository();
    private final DocumentAccessGuard access = mock(DocumentAccessGuard.class);
    private final MetadataFieldDefinitionRepository definitions = mock(MetadataFieldDefinitionRepository.class);
    private final List<AuditEvent> events = new ArrayList<>();
    private final AuditEventPort audit = events::add;
    private final PlatformTransactionManager tx = mock(PlatformTransactionManager.class);
    private final MutableClock clock = new MutableClock(NOW);
    private QuarantineService service;

    static final class MutableClock extends Clock {
        Instant now;
        MutableClock(Instant now) { this.now = now; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    @BeforeEach
    void setUp() {
        when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(access.effectiveLevels(any(), any())).thenAnswer(inv -> {
            Map<UUID, SensitivityLevel> out = new LinkedHashMap<>();
            for (DocumentAccessGuard.DocumentLevelRef r : inv.<List<DocumentAccessGuard.DocumentLevelRef>>getArgument(1)) {
                out.put(r.documentId(), r.ownLevel());
            }
            return out;
        });
        when(definitions.findCurrent(any(), any(), anyString())).thenReturn(Optional.empty());
        when(definitions.findCurrent(TENANT, SOURCE, "contractNumber")).thenReturn(Optional.of(new MetadataFieldDefinition(
                UUID.randomUUID(), TENANT, SOURCE, "contractNumber", 1, "Contract number", MetadataFieldType.TEXT, true, true,
                true, MetadataNormalization.DIGITS_ONLY, MetadataSearchMode.EXACT, null, true, NOW, null, NOW)));
        service = new QuarantineService(store, access, definitions, audit, ApprovalSettings.defaults(), tx, clock);
        add(STD, SensitivityLevel.STANDARD, "2026-11-02T09:00:00Z", "AVAILABLE", "300000000001");
        add(CONF, SensitivityLevel.CONFIDENTIAL, "2026-11-03T09:00:00Z", "AVAILABLE", "300000000001");
        add(HIGH, SensitivityLevel.HIGHLY_CONFIDENTIAL, "2026-11-04T09:00:00Z", "AVAILABLE", "300000000001");
        add(OLD, SensitivityLevel.STANDARD, "2026-10-01T09:00:00Z", "AVAILABLE", "300000000001");
        add(DELETED, SensitivityLevel.STANDARD, "2026-11-05T09:00:00Z", "EXPIRED_DELETED", "300000000001");
    }

    private void add(UUID id, SensitivityLevel level, String received, String status, String contract) {
        store.add(TENANT, new DocumentFacts(id, SOURCE, UUID.randomUUID(), status, level, Instant.parse(received), 4,
                contract, "Contract number"), Map.of("contractNumber", contract));
    }

    private static QuarantineService.Actor as(String who, Clearance clearance) {
        return new QuarantineService.Actor(TENANT, who, who + " Person", clearance, "corr-" + who);
    }

    private static void refused(String code, Executable call) {
        CodedRefusal refusal = (CodedRefusal) assertThrows(RuntimeException.class, call);
        assertEquals(code, refusal.errorCode().code());
    }

    private QuarantineService.FilterRequest november() {
        return new QuarantineService.FilterRequest("2026-11-01", "2026-11-30", SOURCE.toString(), Map.of("contractNumber", "3000-0000-0001"));
    }

    private long count(String action) {
        return events.stream().filter(e -> e.action().equals(action)).count();
    }

    // ------------------------------------------------------------------ who quarantines

    @Test
    void aStewardQuarantinesLevelsTheyCanOpenAndNoOther() {
        QuarantineService.IncidentView one = service.quarantineDocument(as("steward", STEWARD), CONF.toString(), null,
                "  Wrong delivery  ", "Sent to the wrong branch");
        assertEquals("Wrong delivery", one.name(), "trimmed");
        assertEquals("DOCUMENT", one.scope());
        assertEquals(1, one.documentsInForce());
        assertTrue(store.isQuarantined(TENANT, CONF));

        refused("SDV-QUA-002", () -> service.quarantineDocument(as("steward", STEWARD), HIGH.toString(), null, "Leak", "Suspected leak"));
        assertFalse(store.isQuarantined(TENANT, HIGH), "a Steward can't quarantine Highly Confidential");
        service.quarantineDocument(as("restricted", RESTRICTED), HIGH.toString(), null, "Leak", "Suspected leak");
        assertTrue(store.isQuarantined(TENANT, HIGH), "a Restricted Steward can");

        // Someone without review rights (the web layer refuses them first; the service checks the level too).
        refused("SDV-QUA-002", () -> service.quarantineDocument(as("admin", ADMIN), STD.toString(), null, "No", "Not allowed"));
    }

    @Test
    void aDocumentIsInOneQuarantineAtATimeAndCanJoinAnOpenIncident() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Leak", "Suspected leak");
        refused("SDV-QUA-006", () -> service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Again", "Again please"));
        QuarantineService.IncidentView joined = service.quarantineDocument(as("steward", STEWARD), CONF.toString(),
                incident.incidentId().toString(), null, null);
        assertEquals(incident.incidentId(), joined.incidentId());
        assertEquals(2, joined.documentsInForce());
        refused("SDV-QUA-006", () -> service.quarantineDocument(as("steward", STEWARD), DELETED.toString(), null, "Gone", "Deleted one"));
        refused("SDV-QUA-005", () -> service.quarantineDocument(as("steward", STEWARD), UUID.randomUUID().toString(), null, "X", "Unknown"));
        refused("SDV-QUA-005", () -> service.quarantineDocument(as("steward", STEWARD), "not-a-reference", null, "X", "Unknown"));
        refused("SDV-QUA-007", () -> service.quarantineDocument(as("steward", STEWARD), OLD.toString(), UUID.randomUUID().toString(), null, null));
        refused("SDV-QUA-004", () -> service.quarantineDocument(as("steward", STEWARD), OLD.toString(), null, " ", "Reason ok"));
        refused("SDV-QUA-004", () -> service.quarantineDocument(as("steward", STEWARD), OLD.toString(), null, "Name", "no"));
        refused("SDV-QUA-004", () -> service.quarantineDocument(as("steward", STEWARD), OLD.toString(), null, "x".repeat(201), "Reason ok"));

        // Another entity's document is not found, whatever its reference.
        QuarantineService.Actor elsewhere = new QuarantineService.Actor(OTHER_TENANT, "steward", null, STEWARD, "c");
        refused("SDV-QUA-005", () -> service.quarantineDocument(elsewhere, OLD.toString(), null, "Name", "Reason ok"));
    }

    // ------------------------------------------------------------------ by filter

    @Test
    void aFailedFirstPreparationBatchIsLoggedAndTheIncidentStillStands() {
        // Task 0131 (#6): the failure was swallowed with no log line; the job retries, but nobody could see why.
        Logger logger = (Logger) org.slf4j.LoggerFactory.getLogger(QuarantineService.class);
        ListAppender<ILoggingEvent> lines = new ListAppender<>();
        lines.start();
        logger.addAppender(lines);
        try {
            store.failNextPrepare = new IllegalStateException("storage away");
            QuarantineService.IncidentView incident = service.quarantineByFilter(as("restricted", RESTRICTED), november(), 3L, "Leak", "Suspected leak");
            assertEquals("FILTER", incident.scope());
            ILoggingEvent line = lines.list.stream().filter(e -> e.getLevel() == Level.WARN).findFirst().orElseThrow();
            assertTrue(line.getFormattedMessage().contains(incident.incidentId().toString()), line.getFormattedMessage());
            assertTrue(line.getFormattedMessage().contains("first preparation batch failed"));
            assertEquals("storage away", line.getThrowableProxy().getMessage());
        } finally {
            logger.detachAppender(lines);
        }
    }

    @Test
    void theFilterCountIsWhatGetsQuarantined() {
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        QuarantineService.MatchCount count = service.countMatching(restricted, november());
        assertEquals(3, count.count(), "STD, CONF, HIGH: received in November, same contract; OLD is October, DELETED is gone");

        refused("SDV-QUA-009", () -> service.quarantineByFilter(restricted, november(), 2L, "Leak", "Suspected leak"));
        assertTrue(store.quarantines.isEmpty(), "a count that doesn't match quarantines nothing");

        QuarantineService.IncidentView incident = service.quarantineByFilter(restricted, november(), 3L, "Leak", "Suspected leak");
        assertEquals("FILTER", incident.scope());
        assertEquals(3, incident.documentsInForce());
        assertEquals(3, count(QuarantineService.QUARANTINED_ACTION));
        assertEquals(0, service.countMatching(restricted, november()).count(), "already quarantined ones no longer match");
    }

    @Test
    void countingByASensitiveFieldNeedsEveryLevelToBeOpenable() {
        // Task 0101 (VSEC-202): the count would say which levels the steward can't open hold the value.
        RecordValuesPort sensitive = new RecordValuesPort() {
            @Override public UUID store(UUID t, UUID s, UUID sub, Map<String, String> v) { return sub; }
            @Override public List<RecordValuesPort.Opened> open(UUID t, UUID s, UUID r) { return List.of(); }
            @Override public Map<UUID, List<RecordValuesPort.Opened>> openPage(UUID t, UUID s, java.util.Collection<UUID> r) { return Map.of(); }
            @Override public java.util.Set<String> sensitiveKeys(UUID t) { return java.util.Set.of("contractNumber"); }
            @Override public Map<String, List<String>> fingerprints(UUID t, Map<String, String> v) { return Map.of(); }
            @Override public boolean partialSearch() { return true; }
        };
        QuarantineService withSensitive = new QuarantineService(store, access, definitions, audit, ApprovalSettings.defaults(), tx, sensitive, clock);
        refused("SDV-QUA-002", () -> withSensitive.countMatching(as("steward", STEWARD), november()));
        assertEquals(0, withSensitive.countMatching(as("restricted", RESTRICTED), november()).count(),
                "who can open every level may count; without fingerprints the field matches nothing, it is never dropped");
        assertEquals(4, withSensitive.countMatching(as("steward", STEWARD),
                new QuarantineService.FilterRequest("2026-10-01", "2026-11-30", null, null)).count(), "dates alone, as before");
    }

    @Test
    void theFilterIsCheckedBeforeAnythingIsCounted() {
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        refused("SDV-QUA-004", () -> service.countMatching(restricted, new QuarantineService.FilterRequest(null, "2026-11-30", null, null)));
        refused("SDV-QUA-004", () -> service.countMatching(restricted, new QuarantineService.FilterRequest("2026-11-30", "2026-11-01", null, null)));
        refused("SDV-QUA-004", () -> service.countMatching(restricted, new QuarantineService.FilterRequest("1 Nov", "2026-11-30", null, null)));
        refused("SDV-QUA-004", () -> service.countMatching(restricted,
                new QuarantineService.FilterRequest("2026-11-01", "2026-11-30", null, Map.of("contractNumber", "1"))));
        refused("SDV-QUA-004", () -> service.countMatching(restricted,
                new QuarantineService.FilterRequest("2026-11-01", "2026-11-30", SOURCE.toString(), Map.of("originalFilename", "a.pdf"))));
        refused("SDV-QUA-004", () -> service.quarantineByFilter(restricted, november(), null, "Leak", "Suspected leak"));
        // Task 0051: no limit; a count that doesn't match is still refused (nothing is quarantined).
        refused("SDV-QUA-009", () -> service.quarantineByFilter(restricted, november(), 1_000_001L, "Leak", "Suspected leak"));
        assertTrue(store.preparations.isEmpty());
        assertEquals(4, service.countMatching(restricted,
                new QuarantineService.FilterRequest("2026-10-01", "2026-11-30", null, null)).count(), "dates alone");
    }

    @Test
    void aFilterQuarantineNeedsEveryLevelToBeOpenable() {
        refused("SDV-QUA-002", () -> service.quarantineByFilter(as("steward", STEWARD), november(), 3L, "Leak", "Suspected leak"));
        assertTrue(store.quarantines.isEmpty());
    }

    // ------------------------------------------------------------------ review and single release

    @Test
    void reviewersSeeOnlyTheLevelsTheyCanOpenAndReleaseOneDocument() {
        QuarantineService.IncidentView incident = service.quarantineByFilter(as("restricted", RESTRICTED), november(), 3L, "Leak", "Suspected leak");
        QuarantineService.IncidentView seenBySteward = service.incident(as("steward", STEWARD), incident.incidentId().toString());
        assertEquals(2, seenBySteward.documents().size());
        assertEquals(1, seenBySteward.hiddenCount(), "the Highly Confidential one is counted, not shown");
        assertTrue(seenBySteward.documents().stream().noneMatch(d -> d.documentId().equals(HIGH)));

        refused("SDV-QUA-002", () -> service.releaseDocument(as("steward", STEWARD), HIGH.toString(), "Checked, fine"));
        refused("SDV-QUA-004", () -> service.releaseDocument(as("steward", STEWARD), STD.toString(), ""));
        QuarantineService.QuarantinedDocumentView released = service.releaseDocument(as("steward", STEWARD), STD.toString(), "Checked, fine");
        assertFalse(released.inForce());
        assertFalse(store.isQuarantined(TENANT, STD));
        refused("SDV-QUA-011", () -> service.releaseDocument(as("steward", STEWARD), STD.toString(), "Checked again"));

        service.releaseDocument(as("steward", STEWARD), CONF.toString(), "Checked, fine");
        assertEquals("OPEN", store.incidents.get(incident.incidentId()).status(), "HIGH is still in force");
        service.releaseDocument(as("restricted", RESTRICTED), HIGH.toString(), "Checked, fine");
        assertEquals("RELEASED", store.incidents.get(incident.incidentId()).status(), "closed when nothing is left");
        assertEquals(1, count(QuarantineService.INCIDENT_CLOSED_ACTION));
        refused("SDV-QUA-008", () -> service.quarantineDocument(as("steward", STEWARD), OLD.toString(),
                incident.incidentId().toString(), null, null));
    }

    /** Task 0071: 25 of one incident in a day, each person; the creator sees every one. */
    @Test
    void releasingOneByOneIsLimitedAndTheCreatorSeesIt() {
        List<UUID> ids = many(QuarantineService.SINGLE_RELEASES_A_DAY + 5);
        QuarantineService.Actor steward = as("steward", STEWARD), restricted = as("restricted", RESTRICTED);
        String incident = service.quarantineByFilter(restricted, november(), ids.size() + 3L, "Leak", "Suspected leak").incidentId().toString();
        assertEquals(0, service.incident(steward, incident).singleReleasesToday());
        for (int i = 0; i < QuarantineService.SINGLE_RELEASES_A_DAY; i++) {
            service.releaseDocument(steward, ids.get(i).toString(), "Checked, fine");
            // Task 0118 (0115b): the view's n is the limit check's own count, after every release.
            assertEquals(i + 1, service.incident(steward, incident).singleReleasesToday());
        }
        assertEquals(store.countSingleReleases(TENANT, UUID.fromString(incident), "steward", clock.now.minus(java.time.Duration.ofDays(1))),
                service.incident(steward, incident).singleReleasesToday(), "the same count as SDV-QUA-012's");
        String next = ids.get(QuarantineService.SINGLE_RELEASES_A_DAY).toString();
        refused("SDV-QUA-012", () -> service.releaseDocument(steward, next, "Checked, fine"));
        assertEquals(QuarantineService.SINGLE_RELEASES_A_DAY, service.incident(steward, incident).singleReleasesToday(), "25 of 25: refused");
        assertTrue(store.isQuarantined(TENANT, UUID.fromString(next)));
        service.releaseDocument(as("steward2", STEWARD), next, "Checked, fine");
        assertEquals(1, service.incident(as("steward2", STEWARD), incident).singleReleasesToday(), "each person their own");
        assertEquals(0, service.incident(restricted, incident).singleReleasesToday());
        clock.now = clock.now.plus(java.time.Duration.ofDays(1)).plusSeconds(1);
        assertEquals(0, service.incident(steward, incident).singleReleasesToday(), "the last 24 hours only");
        service.releaseDocument(steward, ids.getLast().toString(), "Checked, fine");
        assertEquals(1, service.incident(steward, incident).singleReleasesToday());

        List<QuarantineService.SingleRelease> seen = service.incident(restricted, incident).singleReleases();
        assertEquals(QuarantineService.SINGLE_RELEASES_A_DAY + 2, seen.size());
        assertEquals("steward Person", seen.getFirst().releasedByName(), "newest first");
        assertNotNull(seen.getFirst().primaryIdentifier());
        assertNull(service.incident(steward, incident).singleReleases(), "only its creator");
    }

    /** Task 0071: an incident with nothing a Steward can open doesn't exist for them. */
    @Test
    void anIncidentIsKnownOnlyToWhoCanOpenOneOfItsDocuments() {
        String high = service.quarantineDocument(as("restricted", RESTRICTED), HIGH.toString(), null, "Person X", "Suspected leak").incidentId().toString();
        QuarantineService.Actor steward = as("steward", STEWARD);
        assertTrue(service.incidents(steward).isEmpty());
        refused("SDV-QUA-007", () -> service.incident(steward, high));
        refused("SDV-QUA-007", () -> service.exposure(steward, high));
        refused("SDV-QUA-007", () -> service.openExposureExport(steward, high));
        assertEquals(1, service.incidents(as("restricted2", RESTRICTED)).size());
        service.quarantineDocument(as("restricted", RESTRICTED), STD.toString(), high, null, null);
        assertEquals("Person X", service.incidents(steward).getFirst().name());
        assertEquals(1, service.incident(steward, high).documents().size());
    }

    /**
     * Task 0108 (#7): who may know of an incident is decided before the page is cut. A Steward whose one visible
     * incident is older than a page of Highly Confidential ones still finds it; a Restricted Steward pages through all.
     */
    @Test
    void incidentsComeAPageAtATimeAndHiddenOnesNeverCrowdOutVisibleOnes() {
        service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Visible", "Suspected leak");
        int hidden = QuarantineService.LIST_PAGE + 11;
        for (int i = 0; i < hidden; i++) {
            UUID doc = UUID.randomUUID();
            add(doc, SensitivityLevel.HIGHLY_CONFIDENTIAL, "2026-11-04T09:00:00Z", "AVAILABLE", "300000000001");
            clock.now = clock.now.plusSeconds(60);
            service.quarantineDocument(as("restricted", RESTRICTED), doc.toString(), null, "Hidden " + i, "Suspected leak");
        }

        QuarantineService.IncidentPage stewards = service.incidentPage(as("steward2", STEWARD), null);
        assertEquals(List.of("Visible"), stewards.items().stream().map(QuarantineService.IncidentSummary::name).toList());
        assertNull(stewards.next());

        QuarantineService.Actor restricted = as("restricted2", RESTRICTED);
        QuarantineService.IncidentPage first = service.incidentPage(restricted, null);
        assertEquals(QuarantineService.LIST_PAGE, first.items().size());
        assertEquals("Hidden " + (hidden - 1), first.items().getFirst().name(), "newest first");
        assertNotNull(first.next());
        QuarantineService.IncidentPage second = service.incidentPage(restricted, first.next());
        assertEquals(hidden + 1 - QuarantineService.LIST_PAGE, second.items().size());
        assertEquals("Visible", second.items().getLast().name(), "the oldest last");
        assertNull(second.next());
        java.util.Set<UUID> seen = new java.util.HashSet<>();
        first.items().forEach(i -> seen.add(i.incidentId()));
        second.items().forEach(i -> seen.add(i.incidentId()));
        assertEquals(hidden + 1, seen.size(), "every incident once");

        refused("SDV-QUA-004", () -> service.incidentPage(restricted, "not-a-page"));
        refused("SDV-QUA-004", () -> service.incidentPage(restricted,
                QuarantineService.listCursor("PENDING", NOW, UUID.randomUUID())));
        refused("SDV-QUA-004", () -> service.pendingReleasePage(as("admin", ADMIN), first.next()));
    }

    /**
     * Task 0118 (0115b, Q-13): the tiles count what the list would show the person, and never a document of a level
     * they can't open, even in an incident they know of (as its creator or through another document).
     */
    @Test
    void theSummaryCountsOnlyIncidentsAndLevelsThePersonMayKnow() {
        UUID high2 = UUID.randomUUID();
        add(high2, SensitivityLevel.HIGHLY_CONFIDENTIAL, "2026-11-06T09:00:00Z", "AVAILABLE", "300000000001");
        QuarantineService.Actor steward = as("steward", STEWARD), restricted = as("restricted", RESTRICTED);
        // Highly Confidential only: unknown to a Steward.
        String hidden = service.quarantineDocument(restricted, HIGH.toString(), null, "Hidden", "Suspected leak").incidentId().toString();
        // Mixed: the Steward knows it through STD, but its Highly Confidential document is not theirs to count.
        String mixed = service.quarantineDocument(steward, STD.toString(), null, "Mixed", "Suspected leak").incidentId().toString();
        service.quarantineDocument(restricted, high2.toString(), mixed, null, null);

        assertEquals(new QuarantineService.QuarantineSummary(1, 1, 0, 0), service.summary(steward));
        assertEquals(new QuarantineService.QuarantineSummary(3, 2, 0, 0), service.summary(as("restricted2", RESTRICTED)));
        assertEquals(service.incidentPage(steward, null).items().size(), service.summary(steward).openIncidents(), "as the list");

        // The creator knows their incident even without the clearance now (Hidden, and Mixed through STD), but its
        // Highly Confidential documents are never counted.
        assertEquals(new QuarantineService.QuarantineSummary(1, 2, 0, 0), service.summary(as("restricted", STEWARD)));

        service.requestIncidentRelease(restricted, mixed, "Investigation closed");
        service.requestIncidentRelease(restricted, hidden, "Investigation closed");
        assertEquals(1, service.summary(steward).releaseRequested(), "only the request on an incident they know");
        assertEquals(2, service.summary(restricted).releaseRequested());

        // Released, by closedAt: a CONF incident released one by one now counts; the hidden one never does.
        String conf = service.quarantineDocument(steward, CONF.toString(), null, "Conf", "Suspected leak").incidentId().toString();
        service.releaseDocument(steward, CONF.toString(), "Checked, fine");
        assertEquals("RELEASED", store.incidents.get(UUID.fromString(conf)).status());
        QuarantineService.QuarantineSummary afterRelease = service.summary(steward);
        assertEquals(1, afterRelease.releasedLast30Days());
        assertEquals(1, afterRelease.openIncidents());
        // CONF is released, so a Steward knows that incident by its released document.
        clock.now = clock.now.plus(java.time.Duration.ofDays(QuarantineService.RELEASED_WINDOW_DAYS));
        assertEquals(1, service.summary(steward).releasedLast30Days(), "exactly 30 days ago still counts");
        clock.now = clock.now.plusSeconds(1);
        assertEquals(0, service.summary(steward).releasedLast30Days());

        QuarantineService.Actor elsewhere = new QuarantineService.Actor(OTHER_TENANT, "steward", null, RESTRICTED, "c");
        assertEquals(new QuarantineService.QuarantineSummary(0, 0, 0, 0), service.summary(elsewhere), "one entity only");
        long before = events.size();
        service.summary(restricted);
        assertEquals(before, events.size(), "reading the summary writes nothing");
    }

    /** Task 0118: an open filter incident still being prepared holds every document it caught (for who reviews every level). */
    @Test
    void theSummaryCountsAFilterIncidentBeingPreparedWhole() {
        List<UUID> ids = many(QuarantineService.BATCH_SIZE + 10);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L;
        service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak");
        QuarantineService.QuarantineSummary s = service.summary(restricted);
        assertEquals(expected, s.documentsHeld(), "every document caught, rows written or not");
        assertEquals(1, s.openIncidents());
        // A Steward counts only the rows already written at the levels they open.
        long stewardHeld = store.quarantines.values().stream()
                .filter(r -> r.releasedAt == null && r.level != SensitivityLevel.HIGHLY_CONFIDENTIAL).count();
        assertEquals(stewardHeld, service.summary(as("steward", STEWARD)).documentsHeld());
        assertTrue(stewardHeld < expected);
    }

    // ------------------------------------------------------------------ whole-incident release

    @Test
    void aWholeIncidentIsReleasedByRequestAndAnotherPersonsApproval() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Leak", "Suspected leak");
        service.quarantineDocument(as("steward", STEWARD), CONF.toString(), incident.incidentId().toString(), null, null);

        service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Investigation closed");
        refused("SDV-QUA-010", () -> service.requestIncidentRelease(as("steward2", STEWARD), incident.incidentId().toString(), "Again"));

        QuarantineService.ReleaseRequestPage page = service.pendingReleasePage(as("admin", ADMIN), null);
        assertEquals(1, page.total());
        assertNull(page.next());
        List<QuarantineService.ReleaseRequestView> pending = page.items();
        assertEquals(1, pending.size());
        QuarantineService.ReleaseRequestView view = pending.getFirst();
        assertEquals("Leak", view.incidentName());
        assertEquals(2, view.documentCount());
        assertEquals(1, view.standard());
        assertEquals(1, view.confidential());
        assertEquals(Instant.parse("2026-11-02T09:00:00Z"), view.firstReceivedAt());
        assertFalse(view.toString().contains("Investigation closed"), "the Business Admin's view carries no reason");
        assertFalse(view.toString().contains("Suspected leak"));

        // Nobody decides their own request (a Steward who is also asked can't approve their own).
        refused("SDV-QUA-010", () -> service.decide(as("steward", ADMIN), view.requestId().toString(), true, null));

        QuarantineService.ReleaseRequestView approved = service.decide(as("admin", ADMIN), view.requestId().toString(), true, null);
        assertEquals("APPROVED", approved.status());
        assertFalse(store.isQuarantined(TENANT, STD));
        assertFalse(store.isQuarantined(TENANT, CONF));
        assertEquals("RELEASED", store.incidents.get(incident.incidentId()).status());
        assertTrue(store.quarantines.values().stream().allMatch(r -> view.requestId().equals(r.requestId)),
                "each release names the request that approved it");
        refused("SDV-QUA-010", () -> service.decide(as("admin2", ADMIN), view.requestId().toString(), false, "Not needed now"));
        assertEquals(1, count(QuarantineService.RELEASE_APPROVED_ACTION));
        assertEquals(2, count(QuarantineService.RELEASED_ACTION));
    }

    /**
     * Task 0114: the decision panel lists the documents of an incident whose release waits: by the level check of opening
     * (the Business Admin reviews no quarantine), others counted; only while a release waits; never a title or reason.
     */
    @Test
    void theApproverSeesTheDocumentsOfAWaitingReleaseTheirLevelOpens() {
        QuarantineService.IncidentView incident = service.quarantineByFilter(as("restricted", RESTRICTED), november(), 3L, "Leak", "Suspected leak");
        String id = incident.incidentId().toString();
        refused("SDV-QUA-010", () -> service.releaseDocuments(as("admin", ADMIN), id, null));
        service.requestIncidentRelease(as("restricted", RESTRICTED), id, "Investigation closed");

        QuarantineService.ReleaseDocuments standardOnly = service.releaseDocuments(as("admin", ADMIN), id, null);
        assertEquals(List.of(SensitivityLevel.STANDARD), standardOnly.documents().stream().map(QuarantineService.ReleaseDocument::level).toList());
        assertEquals(2, standardOnly.hiddenCount(), "Confidential and Highly Confidential counted, not listed");
        QuarantineService.ReleaseDocument first = standardOnly.documents().getFirst();
        assertEquals("300000000001", first.primaryIdentifier());
        assertEquals(Instant.parse("2026-11-02T09:00:00Z"), first.receivedAt());
        assertTrue(first.inForce());
        assertNull(standardOnly.next());

        Clearance confidentialAdmin = new Clearance(true, false, List.of("BUSINESS_ADMIN"), false);
        QuarantineService.ReleaseDocuments more = service.releaseDocuments(as("admin", confidentialAdmin), id, null);
        assertEquals(2, more.documents().size());
        assertEquals(1, more.hiddenCount());
        String text = more.toString();
        assertFalse(text.contains("Investigation closed") || text.contains("Suspected leak") || text.contains(STD.toString()),
                "no reason and no document ID");

        refused("SDV-QUA-010", () -> service.releaseDocuments(new QuarantineService.Actor(OTHER_TENANT, "admin", null, ADMIN, "c"), id, null));
        refused("SDV-QUA-007", () -> service.releaseDocuments(as("admin", ADMIN), "not-an-id", null));
        String request = service.pendingReleasePage(as("admin", ADMIN), null).items().getFirst().requestId().toString();
        service.decide(as("admin", ADMIN), request, false, "Not needed now");
        refused("SDV-QUA-010", () -> service.releaseDocuments(as("admin", ADMIN), id, null)); // not after it was decided
    }

    /**
     * Task 0114b (Q-11): declining a whole-incident release needs a reason (3 to 500, else SDV-QUA-004); the person who
     * asked sees who declined it, when and why in the incident, nobody else does; the audit says only that one was given.
     */
    @Test
    void aDeclinedReleaseShowsItsReasonToThePersonWhoAskedOnly() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Leak", "Suspected leak");
        String id = incident.incidentId().toString();
        service.requestIncidentRelease(as("steward", STEWARD), id, "Investigation closed");
        String request = service.pendingReleasePage(as("admin", ADMIN), null).items().getFirst().requestId().toString();
        refused("SDV-QUA-004", () -> service.decide(as("admin", ADMIN), request, false, null));
        refused("SDV-QUA-004", () -> service.decide(as("admin", ADMIN), request, false, "no"));
        assertNotNull(service.incident(as("steward", STEWARD), id).pendingRequestId(), "still waiting after a refusal");

        service.decide(as("admin", ADMIN), request, false, " The legal team is still reviewing ");
        QuarantineService.DeclinedReleaseView seen = service.incident(as("steward", STEWARD), id).declinedRelease();
        assertEquals("The legal team is still reviewing", seen.reason());
        assertEquals("admin Person", seen.declinedByName());
        assertNotNull(seen.declinedAt());
        assertNull(service.incident(as("steward2", STEWARD), id).declinedRelease(), "only the person who asked");
        assertTrue(events.stream().filter(e -> e.action().equals(QuarantineService.RELEASE_DECLINED_ACTION))
                .allMatch(e -> e.safeDetailsJson().contains("\"declineReasonGiven\":true")));
        assertTrue(events.stream().noneMatch(e -> e.safeDetailsJson().contains("legal team")), "never the text");

        service.requestIncidentRelease(as("steward", STEWARD), id, "Asking again now");
        assertNull(service.incident(as("steward", STEWARD), id).declinedRelease(), "not while a new request waits");
    }

    @Test
    void aStewardCantAskToReleaseAnIncidentWithLevelsTheyCantOpen() {
        QuarantineService.IncidentView incident = service.quarantineByFilter(as("restricted", RESTRICTED), november(), 3L, "Leak", "Suspected leak");
        refused("SDV-QUA-002", () -> service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Done"));
        service.requestIncidentRelease(as("restricted", RESTRICTED), incident.incidentId().toString(), "Done here");
    }

    @Test
    void aDeclinedRequestReleasesNothingAndAnExpiredOneCantBeDecided() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Leak", "Suspected leak");
        service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Investigation closed");
        UUID first = service.pendingReleaseRequests(as("admin", ADMIN)).getFirst().requestId();
        assertEquals("DECLINED", service.decide(as("admin", ADMIN), first.toString(), false, "Not needed now").status());
        assertTrue(store.isQuarantined(TENANT, STD));
        assertEquals(1, count(QuarantineService.RELEASE_DECLINED_ACTION));

        service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Asking again");
        UUID second = service.pendingReleaseRequests(as("admin", ADMIN)).getFirst().requestId();
        clock.now = NOW.plus(Duration.ofDays(7)).plusSeconds(1);
        assertTrue(service.pendingReleaseRequests(as("admin", ADMIN)).isEmpty(), "expired after 7 days");
        assertEquals(1, count(QuarantineService.RELEASE_EXPIRED_ACTION));
        refused("SDV-QUA-010", () -> service.decide(as("admin", ADMIN), second.toString(), true, null));
        assertTrue(store.isQuarantined(TENANT, STD));
        refused("SDV-QUA-010", () -> service.decide(as("admin", ADMIN), UUID.randomUUID().toString(), true, null));
    }

    @Test
    void aWaitingRequestEndsWhenItsIncidentIsReleasedDocumentByDocument() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Leak", "Suspected leak");
        service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Investigation closed");
        service.releaseDocument(as("steward2", STEWARD), STD.toString(), "Checked, fine");
        assertTrue(service.pendingReleaseRequests(as("admin", ADMIN)).isEmpty());
        assertEquals(1, count(QuarantineService.RELEASE_EXPIRED_ACTION));
    }

    // ------------------------------------------------------------------ exposure

    @Test
    void theExposureReportListsWhoOpenedPrintedOrDownloadedBeforeTheQuarantineAndNeverContent() throws Exception {
        store.exposure.add(new Exposure(STD, "u1", "Uma User", "DOCUMENT_VIEW_OPENED", NOW.minusSeconds(7200)));
        store.exposure.add(new Exposure(STD, "u2", "Ola Other", "DOCUMENT_PRINTED", NOW.minusSeconds(3600)));
        store.exposure.add(new Exposure(STD, "u3", "Late Person", "DOCUMENT_DOWNLOADED", NOW.plusSeconds(60)));
        store.exposure.add(new Exposure(HIGH, "u4", "Hidden Person", "DOCUMENT_VIEW_OPENED", NOW.minusSeconds(60)));
        QuarantineService.IncidentView incident = service.quarantineByFilter(as("restricted", RESTRICTED), november(), 3L,
                "Leak", "Suspected leak: secret reason");

        QuarantineService.ExposureReport bySteward = service.exposure(as("steward", STEWARD), incident.incidentId().toString());
        assertEquals(1, bySteward.standard());
        assertEquals(1, bySteward.confidential());
        assertEquals(0, bySteward.highlyConfidential(), "a Steward sees only the levels they can open");
        assertEquals(1, bySteward.hiddenCount());
        QuarantineService.ExposureDocument std = bySteward.documents().stream().filter(d -> d.documentId().equals(STD)).findFirst().orElseThrow();
        assertEquals("300000000001", std.primaryIdentifier());
        assertEquals(4, std.pageCount());
        assertEquals(List.of("Opened", "Printed"), std.exposure().stream().map(QuarantineService.ExposureEntry::what).toList(),
                "only what happened before the quarantine");

        QuarantineService.ExposureReport all = service.exposure(as("restricted", RESTRICTED), incident.incidentId().toString());
        assertEquals(1, all.highlyConfidential());
        assertEquals(0, all.hiddenCount());

        QuarantineService.Export export = service.exportExposure(as("restricted", RESTRICTED), incident.incidentId().toString());
        String csv = new String(export.csv(), StandardCharsets.UTF_8);
        assertTrue(csv.startsWith("﻿" + QuarantineService.CSV_HEADER));
        assertTrue(csv.contains("Uma User") && csv.contains("Hidden Person"));
        assertFalse(csv.contains("Late Person"));
        assertFalse(csv.contains("secret reason"), "no reason in the report");
        assertFalse(csv.contains(".pdf"), "no file name");
        assertEquals(4, export.rowCount(), "STD twice, CONF once (nothing happened), HIGH once");
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(export.csv())), export.fingerprint());
        assertTrue(export.filename().startsWith("vero-quarantine-exposure-2026-11-20-"));
        AuditEvent exported = events.stream().filter(e -> e.action().equals(QuarantineService.EXPOSURE_EXPORTED_ACTION)).findFirst().orElseThrow();
        assertTrue(exported.safeDetailsJson().contains(export.fingerprint()));
        assertTrue(exported.safeDetailsJson().contains(export.reference().toString()));
    }

    // ------------------------------------------------------------------ task 0051: no limit

    /** {@code n} Standard documents received in November (one a minute from 2 Nov), same contract. */
    private List<UUID> many(int n) {
        List<UUID> ids = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            UUID id = new UUID(0x5100_0000_0000_0000L, i + 1);
            add(id, SensitivityLevel.STANDARD, Instant.parse("2026-11-02T00:00:00Z").plusSeconds(60L * i).toString(),
                    "AVAILABLE", "300000000001");
            ids.add(id);
        }
        return ids;
    }

    @Test
    void everythingMatchingIsQuarantinedAtOnceAndTheRowsFollowInBatches() {
        List<UUID> ids = many(QuarantineService.BATCH_SIZE + 500);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L; // and STD, CONF, HIGH
        assertEquals(expected, service.countMatching(restricted, november()).count(), "no limit on the count");

        QuarantineService.IncidentView incident = service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak");
        // One batch is written at once; every matching document is quarantined already, with or without its row.
        assertTrue(incident.preparing(), "being prepared");
        assertEquals(QuarantineService.BATCH_SIZE, incident.preparedCount());
        assertEquals(expected, incident.expectedCount());
        assertEquals(QuarantineService.BATCH_SIZE, store.quarantines.size());
        assertTrue(ids.stream().allMatch(id -> store.isQuarantined(TENANT, id)), "blocked before its row exists");
        assertEquals(ids.size(), store.quarantined(TENANT, ids).size(), "record views see them all as quarantined");
        assertFalse(store.isQuarantined(TENANT, OLD), "October is outside the filter");
        assertEquals(0, service.countMatching(restricted, november()).count(), "nothing left to quarantine");

        // A whole release waits until the incident is prepared; the incident never closes while it is prepared.
        refused("SDV-QUA-010", () -> service.requestIncidentRelease(restricted, incident.incidentId().toString(), "Done here"));

        assertTrue(service.prepare(10) >= 1);
        QuarantineService.IncidentView ready = service.incident(restricted, incident.incidentId().toString());
        assertFalse(ready.preparing());
        assertEquals(expected, ready.preparedCount());
        assertEquals(expected, ready.documentsInForce());
        assertEquals(expected, store.quarantines.size(), "each document has one row");
        assertEquals(QuarantineService.PAGE, ready.documents().size(), "a page of the list; the counts are complete");
        assertNotNull(ready.next(), "more pages follow");
        assertEquals(expected, count(QuarantineService.QUARANTINED_ACTION), "each row audited once");
        assertEquals(0, service.prepare(10), "nothing left to do");
    }

    @Test
    void aDocumentReceivedAfterTheCutOffIsNotCaught() {
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        service.quarantineByFilter(restricted, november(), 3L, "Leak", "Suspected leak");
        // Received later in November: it matches the filter but arrived after the confirmation.
        UUID late = UUID.fromString("40000000-0000-0000-0000-000000000099");
        add(late, SensitivityLevel.STANDARD, "2026-11-25T09:00:00Z", "AVAILABLE", "300000000001");
        assertFalse(store.isQuarantined(TENANT, late));
        service.prepare(10);
        assertFalse(store.isQuarantined(TENANT, late), "the job doesn't write it either");
        assertEquals(1, service.countMatching(restricted, november()).count(), "it can be quarantined on its own");
    }

    @Test
    void theJobContinuesAfterARestartAndABatchRunTwiceWritesNothingTwice() {
        List<UUID> ids = many(2 * QuarantineService.BATCH_SIZE + 10);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L;
        UUID incident = service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak").incidentId();
        var p = store.findPreparation(TENANT, incident).orElseThrow();

        // The same batch again (as if its commit had been lost after writing): nothing more is written.
        var again = store.prepareBatch(new com.sdv.platform.application.port.QuarantineRepository.Preparation(p.incidentId(),
                p.tenantId(), p.filter(), p.cutoffReceivedAt(), p.expectedCount(), 0, null, null, null, p.createdBy(),
                p.createdByName(), p.createdAt(), p.status()), QuarantineService.BATCH_SIZE, "x", "x", NOW,
                docs -> java.util.Map.of());
        assertEquals(QuarantineService.BATCH_SIZE, again.scanned());
        assertTrue(again.placed().isEmpty(), "every one already has its row");

        // A restart: a new service on the same store continues after the last batch.
        QuarantineService restarted = new QuarantineService(store, access, definitions, audit, ApprovalSettings.defaults(), tx, clock);
        while (restarted.prepare(1) > 0) { /* one batch per run */ }
        assertEquals(expected, store.quarantines.size());
        assertEquals(expected, store.quarantines.values().stream().map(r -> r.documentId).distinct().count(), "no duplicates");
        assertFalse(store.findPreparation(TENANT, incident).orElseThrow().preparing());
    }

    @Test
    void aSingleReleaseFreesOneDocumentAndAWholeReleaseEndsTheFilter() {
        List<UUID> ids = many(QuarantineService.BATCH_SIZE + 5);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L;
        UUID incident = service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak").incidentId();

        // A document without its row yet: released, it is free even though the filter still matches it.
        UUID noRowYet = ids.getLast();
        assertTrue(store.findActive(TENANT, noRowYet).isEmpty());
        service.releaseDocument(as("steward", STEWARD), noRowYet.toString(), "Checked, fine");
        assertFalse(store.isQuarantined(TENANT, noRowYet));
        // One with its row.
        service.releaseDocument(as("steward", STEWARD), ids.getFirst().toString(), "Checked, fine");
        assertFalse(store.isQuarantined(TENANT, ids.getFirst()));
        assertEquals("OPEN", store.incidents.get(incident).status());

        service.prepare(10);
        assertFalse(store.isQuarantined(TENANT, noRowYet), "the job doesn't quarantine it again");
        assertFalse(store.isQuarantined(TENANT, ids.getFirst()));

        // The whole release: every row in force, and the filter no longer blocks anything.
        service.requestIncidentRelease(restricted, incident.toString(), "Investigation closed");
        UUID request = service.pendingReleaseRequests(as("admin", ADMIN)).getFirst().requestId();
        assertEquals(expected - 2, service.pendingReleaseRequests(as("admin", ADMIN)).getFirst().documentCount());
        service.decide(as("admin", ADMIN), request.toString(), true, null);
        // Task 0052: the first batch at once, the rest in the background; the filter blocks until the end.
        QuarantineService.IncidentView releasing = service.incident(restricted, incident.toString());
        assertTrue(releasing.releasing());
        assertEquals("OPEN", releasing.status());
        assertEquals(QuarantineService.BATCH_SIZE + 2, releasing.releasedCount(), "two single releases and one batch");
        assertTrue(store.isQuarantined(TENANT, HIGH), "not released yet: still blocked");
        refused("SDV-QUA-008", () -> service.quarantineDocument(as("steward", STEWARD), ids.get(3).toString(),
                incident.toString(), null, null));
        assertEquals(1, service.release(10), "the rest in one more batch");
        assertEquals(0, service.release(10), "nothing twice");
        assertEquals("RELEASED", store.incidents.get(incident).status());
        assertTrue(ids.stream().noneMatch(id -> store.isQuarantined(TENANT, id)));
        assertFalse(store.isQuarantined(TENANT, HIGH));
        assertEquals(expected, count(QuarantineService.RELEASED_ACTION), "each release audited: two single, the rest together");
    }

    @Test
    void releasingEveryWrittenRowDoesNotEndAnIncidentStillBeingPrepared() {
        List<UUID> ids = many(QuarantineService.BATCH_SIZE + 1);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        UUID incident = service.quarantineByFilter(restricted, november(), ids.size() + 3L, "Leak", "Suspected leak").incidentId();
        for (var r : List.copyOf(store.quarantines.values())) {
            // Task 0071: a person releases 25 a day one by one, so each is released by another.
            service.releaseDocument(as("restricted" + r.documentId, RESTRICTED), r.documentId.toString(), "Checked, fine");
        }
        assertEquals("OPEN", store.incidents.get(incident).status(), "the documents not yet written are still quarantined");
        assertTrue(store.isQuarantined(TENANT, ids.getLast()));
        service.prepare(10);
        assertEquals("OPEN", store.incidents.get(incident).status(), "its last rows are in force");
    }

    // ------------------------------------------------------------------ audit

    @Test
    void everyChangeIsAuditedWithoutItsReason() {
        QuarantineService.IncidentView incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null,
                "Leak", "Reason that must not be in the audit");
        service.requestIncidentRelease(as("steward", STEWARD), incident.incidentId().toString(), "Request reason not in audit");
        service.releaseDocument(as("steward2", STEWARD), STD.toString(), "Release reason not in audit");
        assertEquals(1, count(QuarantineService.INCIDENT_CREATED_ACTION));
        assertEquals(1, count(QuarantineService.QUARANTINED_ACTION));
        assertEquals(1, count(QuarantineService.RELEASE_REQUESTED_ACTION));
        assertEquals(1, count(QuarantineService.RELEASED_ACTION));
        assertTrue(events.stream().noneMatch(e -> e.safeDetailsJson().contains("audit")), "no reason in any event");
        AuditEvent placed = events.stream().filter(e -> e.action().equals(QuarantineService.QUARANTINED_ACTION)).findFirst().orElseThrow();
        assertEquals("DOCUMENT", placed.targetType());
        assertEquals(STD.toString(), placed.targetId());
        assertTrue(placed.safeDetailsJson().contains(incident.incidentId().toString()), "the incident ID is recorded");
        assertEquals("corr-steward", placed.correlationId());
    }

    // ------------------------------------------------------------------ task 0052: a million documents

    @Test
    void theListsPageThroughTheIncidentWithTheTotalFromTheCounts() {
        List<UUID> ids = many(250);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L;
        UUID incident = service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak").incidentId();
        service.releaseDocument(restricted, ids.get(7).toString(), "Checked, fine");

        // Pages of 100: in force first, oldest first; then the released one; the counts cover the whole incident.
        List<UUID> seen = new ArrayList<>();
        QuarantineService.IncidentView page = service.incident(restricted, incident.toString());
        assertEquals(expected, page.documentCount());
        assertEquals(expected - 1, page.documentsInForce());
        assertEquals(1, page.releasedCount());
        assertEquals(QuarantineService.PAGE, page.listLimit());
        int pages = 0;
        while (true) {
            pages++;
            assertTrue(page.documents().size() <= QuarantineService.PAGE);
            page.documents().forEach(d -> seen.add(d.documentId()));
            if (page.next() == null) break;
            page = service.incident(restricted, incident.toString(), page.next());
        }
        assertEquals(3, pages);
        assertEquals(expected, seen.size(), "every document once");
        assertEquals(expected, seen.stream().distinct().count());
        assertEquals(ids.get(7), seen.getLast(), "the released one after those in force");
        assertEquals(ids.getFirst(), seen.getFirst(), "oldest first");

        // A Steward sees the levels they can open; the rest is counted from the incident, never listed.
        QuarantineService.IncidentView steward = service.incident(as("steward", STEWARD), incident.toString());
        assertEquals(1, steward.hiddenCount(), "the Highly Confidential one");
        assertTrue(steward.documents().stream().noneMatch(d -> d.documentId().equals(HIGH)));

        // The exposure view pages the same way; a page position nobody gave is refused.
        QuarantineService.ExposureReport exposure = service.exposure(restricted, incident.toString());
        assertEquals(QuarantineService.PAGE, exposure.documents().size());
        assertNotNull(exposure.next());
        assertEquals(expected, exposure.documentCount());
        assertEquals(ids.size() + 1, exposure.standard());
        assertEquals(1, exposure.highlyConfidential());
        refused("SDV-QUA-004", () -> service.incident(restricted, incident.toString(), "not-a-page"));
        refused("SDV-QUA-004", () -> service.exposure(restricted, incident.toString(), "Rnx8"));
    }

    @Test
    void theExportStreamsEveryDocumentAndAuditsItsStartAndItsFingerprint() throws Exception {
        List<UUID> ids = many(2 * QuarantineService.EXPORT_PAGE + 7);
        QuarantineService.Actor restricted = as("restricted", RESTRICTED);
        long expected = ids.size() + 3L;
        UUID incident = service.quarantineByFilter(restricted, november(), expected, "Leak", "Suspected leak").incidentId();
        while (service.prepare(10) > 0) { /* to the end */ }
        store.exposure.add(new Exposure(ids.get(5), "uma", "Uma User", "DOCUMENT_PRINTED", NOW.minusSeconds(60)));

        QuarantineService.ExposureExport export = service.openExposureExport(restricted, incident.toString());
        assertEquals(1, count(QuarantineService.EXPOSURE_EXPORT_STARTED_ACTION), "audited before the first byte");
        assertEquals(0, count(QuarantineService.EXPOSURE_EXPORTED_ACTION));
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        QuarantineService.Written written = export.writeTo(out);
        String csv = out.toString(StandardCharsets.UTF_8);
        assertEquals(expected, written.documentCount());
        assertEquals(expected, written.rowCount(), "one row per document (the printed one has one access)");
        assertEquals(expected + 1, csv.split("\r\n").length, "the header and every row");
        assertTrue(csv.contains("Uma User"));
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(out.toByteArray())), written.fingerprint());
        AuditEvent finished = events.stream().filter(e -> e.action().equals(QuarantineService.EXPOSURE_EXPORTED_ACTION)).findFirst().orElseThrow();
        assertTrue(finished.safeDetailsJson().contains(written.fingerprint()));
        assertTrue(finished.safeDetailsJson().contains(export.reference().toString()));
    }

    @Test
    void rowsWrittenBeforeTheCountsGetTheirLevelAndCountAsHiddenUntilThen() {
        UUID incident = service.quarantineDocument(as("steward", STEWARD), STD.toString(), null, "Old", "Before the counts").incidentId();
        // As changeset 039 leaves a row written before it: no level yet.
        store.quarantines.values().forEach(r -> r.level = null);
        assertEquals(1, service.incident(as("steward", STEWARD), incident.toString()).hiddenCount(), "fail closed");
        assertEquals(0, service.incident(as("restricted", RESTRICTED), incident.toString()).hiddenCount());
        refused("SDV-QUA-002", () -> service.requestIncidentRelease(as("steward", STEWARD), incident.toString(), "Done here"));
        assertEquals(1, service.fillLevels(5));
        assertEquals(0, service.fillLevels(5), "nothing left");
        QuarantineService.IncidentView filled = service.incident(as("steward", STEWARD), incident.toString());
        assertEquals(0, filled.hiddenCount());
        assertEquals(1, filled.documents().size());
    }
}
