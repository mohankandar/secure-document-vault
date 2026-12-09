package com.sdv.platform.application.grants;

import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.access.DocumentAccessGuard;
import com.sdv.platform.application.itlook.ItLookService;
import com.sdv.platform.application.itlook.ItLookService.Granter;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.DocumentIntakeRepository;
import com.sdv.platform.application.port.RoleHolderRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.domain.document.Document;
import com.sdv.platform.domain.document.DocumentStatus;
import com.sdv.platform.domain.document.SensitivityLevel;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Task 0110b, ROLES-AND-ACCESS.md section 6: "Let IT look". */
class ItLookServiceTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID DOC = UUID.randomUUID();
    private static final Clearance CONFIDENTIAL = new Clearance(true, false, List.of("BUSINESS_USER"), false);
    private static final Granter BU = new Granter("bu.lina", "Lina", CONFIDENTIAL, false);

    private final MemoryGrants.MovingClock clock = new MemoryGrants.MovingClock(Instant.parse("2026-12-07T09:00:00Z"));
    private final MemoryGrants.Looks looks = new MemoryGrants.Looks();
    private final List<AuditEvent> events = new ArrayList<>();
    private final DocumentIntakeRepository documents = mock(DocumentIntakeRepository.class);
    private final DocumentAccessGuard guard = mock(DocumentAccessGuard.class);
    private final RoleHolderRepository roleHolders = mock(RoleHolderRepository.class);
    private final ItLookService service = new ItLookService(looks, documents, guard, roleHolders, events::add,
            mock(PlatformTransactionManager.class), clock);
    private SensitivityLevel level = SensitivityLevel.CONFIDENTIAL;

    @BeforeEach
    void setUp() {
        when(documents.findDocumentByIdForTenant(ENTITY, DOC)).thenAnswer(i -> Optional.of(document(level, DocumentStatus.AVAILABLE)));
        when(guard.requireOpenable(any(), any(), eq(DocumentAccessGuard.Attempt.OPEN), any(), any())).thenAnswer(i -> level);
        when(guard.effectiveLevel(any())).thenAnswer(i -> level);
        when(roleHolders.roles(ENTITY, "it.sam")).thenReturn(Set.of("IT_ADMIN"));
        when(roleHolders.roles(ENTITY, "bu.otto")).thenReturn(Set.of("BUSINESS_USER"));
    }

    @Test
    void someoneWhoCanOpenTheDocumentLetsANamedItAdminLookAndItIsAudited() {
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 30, "INC-7 garbled page", "c1");

        assertThat(view.open()).isTrue();
        assertThat(view.expiresAt()).isEqualTo(clock.now.plusSeconds(30 * 60));
        assertThat(events).singleElement().satisfies(e -> {
            assertThat(e.action()).isEqualTo(ItLookService.GRANTED_ACTION);
            assertThat(e.actorId()).isEqualTo("bu.lina");
            assertThat(e.targetId()).isEqualTo(DOC.toString());
            assertThat(e.safeDetailsJson()).contains("INC-7 garbled page").contains("it.sam").contains("CONFIDENTIAL");
        });
    }

    @Test
    void onlyFifteenThirtyOrSixtyMinutesWithATicketAndANamedItAdmin() {
        for (Integer minutes : new Integer[] {null, 10, 45, 120}) {
            assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "it.sam", minutes, "INC-7", "c"), SdvErrorCode.ITL_001);
        }
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "ab", "c"), SdvErrorCode.ITL_001);
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "", 15, "INC-7", "c"), SdvErrorCode.ITL_001);
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "it sam;drop", 15, "INC-7", "c"), SdvErrorCode.ITL_001);
        assertThat(looks.rows).isEmpty();
    }

    @Test
    void neverForAHighlyConfidentialDocumentAndTheRefusalIsAudited() {
        level = SensitivityLevel.HIGHLY_CONFIDENTIAL;
        Granter steward = new Granter("rs.ray", "Ray", Clearance.ALL, false);

        assertCode(() -> service.grant(ENTITY, steward, DOC.toString(), "it.sam", 15, "INC-7", "c"), SdvErrorCode.ITL_002);

        assertThat(looks.rows).isEmpty();
        assertThat(events).singleElement().satisfies(e -> {
            assertThat(e.action()).isEqualTo(ItLookService.REFUSED_ACTION);
            assertThat(e.outcome()).isEqualTo(AuditOutcome.DENIED);
        });
    }

    @Test
    void itCannotGrantItselfAndTheReceiverMustBeAnItAdminOfThisEntity() {
        Granter itAdmin = new Granter("it.sam", "Sam", CONFIDENTIAL, true);
        assertCode(() -> service.grant(ENTITY, itAdmin, DOC.toString(), "it.sam", 15, "INC-7", "c"), SdvErrorCode.ITL_003);
        Granter otherIt = new Granter("it.zoe", "Zoe", CONFIDENTIAL, true);
        assertCode(() -> service.grant(ENTITY, otherIt, DOC.toString(), "it.sam", 15, "INC-7", "c"), SdvErrorCode.ITL_003);
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "bu.lina", 15, "INC-7", "c"), SdvErrorCode.ITL_003);
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "bu.otto", 15, "INC-7", "c"), SdvErrorCode.ITL_003);
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "it.unknown", 15, "INC-7", "c"), SdvErrorCode.ITL_003);
        assertThat(looks.rows).isEmpty();
        assertThat(events).extracting(AuditEvent::action).containsOnly(ItLookService.REFUSED_ACTION);
    }

    @Test
    void someoneWhoCannotOpenTheDocumentCannotGrantIt() {
        when(guard.requireOpenable(any(), eq(Clearance.STANDARD_ONLY), any(), any(), any()))
                .thenThrow(new NoSuchElementException("Document not found."));
        Granter standardOnly = new Granter("bu.x", "X", Clearance.STANDARD_ONLY, false);

        assertThatThrownBy(() -> service.grant(ENTITY, standardOnly, DOC.toString(), "it.sam", 15, "INC-7", "c"))
                .isInstanceOf(NoSuchElementException.class);
        assertThatThrownBy(() -> service.grant(ENTITY, BU, UUID.randomUUID().toString(), "it.sam", 15, "INC-7", "c"))
                .isInstanceOf(NoSuchElementException.class);
        assertThat(looks.rows).isEmpty();
    }

    @Test
    void oneOpenLookPerDocumentAndItAdmin() {
        service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");
        assertCode(() -> service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c"), SdvErrorCode.ITL_005);
    }

    @Test
    void theItAdminOpensTheDocumentReadOnlyAtExactlyItsLevelAndTheOpeningIsAudited() {
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");

        var opening = service.open(ENTITY, view.grantId().toString(), "it.sam", true, "c2");

        assertThat(opening.clearance().confidential()).isTrue();
        assertThat(opening.clearance().highlyConfidential()).isFalse();
        assertThat(opening.clearance().roles()).containsExactly("IT_ADMIN");
        assertThat(looks.rows.get(view.grantId()).firstOpenedAt()).isEqualTo(clock.now);
        assertThat(events).extracting(AuditEvent::action)
                .containsExactly(ItLookService.GRANTED_ACTION, ItLookService.OPENED_ACTION);

        service.open(ENTITY, view.grantId().toString(), "it.sam", false, "c3"); // a page request: not audited again
        assertThat(events).hasSize(2);
    }

    @Test
    void aStandardDocumentGivesNoConfidentialClearance() {
        level = SensitivityLevel.STANDARD;
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");
        assertThat(service.open(ENTITY, view.grantId().toString(), "it.sam", true, "c").clearance().confidential()).isFalse();
    }

    @Test
    void onlyTheNamedItAdminOpensAndOnlyWhileTheLookIsOpen() {
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");
        String id = view.grantId().toString();

        assertCode(() -> service.open(ENTITY, id, "it.zoe", true, "c"), SdvErrorCode.ITL_004);
        assertCode(() -> service.open(UUID.randomUUID(), id, "it.sam", true, "c"), SdvErrorCode.ITL_004);
        assertCode(() -> service.open(ENTITY, "nonsense", "it.sam", true, "c"), SdvErrorCode.ITL_004);
        clock.advanceMinutes(15);
        assertCode(() -> service.open(ENTITY, id, "it.sam", true, "c"), SdvErrorCode.ITL_004);
    }

    @Test
    void aLevelRaisedToHighlyConfidentialAfterTheGrantClosesTheLook() {
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 60, "INC-7", "c");
        level = SensitivityLevel.HIGHLY_CONFIDENTIAL;

        assertCode(() -> service.open(ENTITY, view.grantId().toString(), "it.sam", true, "c"), SdvErrorCode.ITL_002);
        assertThat(events).extracting(AuditEvent::action).containsExactly(ItLookService.GRANTED_ACTION, ItLookService.REFUSED_ACTION);
    }

    @Test
    void theGranterEndsTheLookEarlyAndNobodyElseCan() {
        var view = service.grant(ENTITY, BU, DOC.toString(), "it.sam", 60, "INC-7", "c");
        String id = view.grantId().toString();

        assertCode(() -> service.end(ENTITY, id, "it.sam", "c"), SdvErrorCode.ITL_004);
        assertCode(() -> service.end(ENTITY, id, "bu.otto", "c"), SdvErrorCode.ITL_004);
        var ended = service.end(ENTITY, id, "bu.lina", "c");

        assertThat(ended.open()).isFalse();
        assertThat(ended.endReason()).isEqualTo("ENDED_BY_GRANTER");
        assertCode(() -> service.open(ENTITY, id, "it.sam", true, "c"), SdvErrorCode.ITL_004);
        assertThat(events).extracting(AuditEvent::action).containsExactly(ItLookService.GRANTED_ACTION, ItLookService.ENDED_ACTION);
    }

    @Test
    void theLookEndsByItselfAndTheEndIsAudited() {
        service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");
        clock.advanceMinutes(15);

        assertThat(service.expireDue("sweep")).isEqualTo(1);
        assertThat(service.expireDue("sweep")).isZero();
        assertThat(events.get(1).action()).isEqualTo(ItLookService.ENDED_ACTION);
        assertThat(events.get(1).actorType()).isEqualTo("SYSTEM");
        assertThat(events.get(1).safeDetailsJson()).contains("EXPIRED");
    }

    @Test
    void theGranterAndTheItAdminSeeTheirOwnLooks() {
        service.grant(ENTITY, BU, DOC.toString(), "it.sam", 15, "INC-7", "c");
        assertThat(service.grantedBy(ENTITY, "bu.lina")).hasSize(1);
        assertThat(service.grantedBy(ENTITY, "bu.otto")).isEmpty();
        assertThat(service.grantedTo(ENTITY, "it.sam")).hasSize(1);
        assertThat(service.grantedTo(ENTITY, "it.zoe")).isEmpty();
    }

    private static void assertCode(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, SdvErrorCode code) {
        assertThatThrownBy(call).isInstanceOf(CodedRefusal.class)
                .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(code));
    }

    private static Document document(SensitivityLevel level, DocumentStatus status) {
        return new Document(DOC, ENTITY, UUID.randomUUID(), UUID.randomUUID(), "src-1", "key-1", "a.pdf", "application/pdf",
                "0".repeat(64), 10L, status, 30, Instant.EPOCH, null, Instant.EPOCH, 0, null, null, level);
    }
}
