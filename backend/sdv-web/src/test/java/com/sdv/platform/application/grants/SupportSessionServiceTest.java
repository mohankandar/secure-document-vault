package com.sdv.platform.application.grants;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.support.SupportSessionService;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/** Task 0110b, ROLES-AND-ACCESS.md section 6: the support session (IT Admin lets Platform Operations in). */
class SupportSessionServiceTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private final MemoryGrants.MovingClock clock = new MemoryGrants.MovingClock(Instant.parse("2026-12-07T09:00:00Z"));
    private final MemoryGrants.Sessions sessions = new MemoryGrants.Sessions();
    private final List<AuditEvent> events = new ArrayList<>();
    private final AuditEventPort audit = events::add;
    private final SupportSessionService service =
            new SupportSessionService(sessions, audit, mock(PlatformTransactionManager.class), clock);

    @Test
    void anItAdminOpensASessionOfAtMostFourHoursWithAReasonAndItIsAudited() {
        var view = service.grant(ENTITY, "it.anna", "Anna", 240, "INC-42 slow search", "c1");

        assertThat(view.open()).isTrue();
        assertThat(view.expiresAt()).isEqualTo(clock.now.plusSeconds(240 * 60));
        assertThat(service.open(ENTITY)).isTrue();
        assertThat(service.open(OTHER)).isFalse();
        assertThat(events).extracting(AuditEvent::action).containsExactly(SupportSessionService.GRANTED_ACTION);
        assertThat(events.get(0).tenantId()).isEqualTo(ENTITY);
        assertThat(events.get(0).safeDetailsJson()).contains("INC-42 slow search");
    }

    @Test
    void moreThanFourHoursNoReasonOrNoLengthIsRefused() {
        for (Integer minutes : new Integer[] {null, 0, 241}) {
            assertThatThrownBy(() -> service.grant(ENTITY, "it.anna", "Anna", minutes, "a reason", "c"))
                    .isInstanceOf(CodedRefusal.BadRequest.class)
                    .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(SdvErrorCode.SUP_001));
        }
        for (String reason : new String[] {null, "  ", "ab", "x".repeat(501)}) {
            assertThatThrownBy(() -> service.grant(ENTITY, "it.anna", "Anna", 60, reason, "c"))
                    .isInstanceOf(CodedRefusal.BadRequest.class);
        }
        assertThat(sessions.rows).isEmpty();
        assertThat(events).isEmpty();
    }

    @Test
    void oneOpenSessionPerEntity() {
        service.grant(ENTITY, "it.anna", "Anna", 60, "first", "c");
        assertThatThrownBy(() -> service.grant(ENTITY, "it.ben", "Ben", 60, "second", "c"))
                .isInstanceOf(CodedRefusal.Conflict.class)
                .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(SdvErrorCode.SUP_002));
        service.grant(OTHER, "it.cleo", "Cleo", 60, "other entity", "c");
        assertThat(sessions.rows).hasSize(2);
    }

    @Test
    void anItAdminEndsTheSessionNowAndPlatformOperationsLosesItsAccessAtOnce() {
        var view = service.grant(ENTITY, "it.anna", "Anna", 120, "INC-1", "c");
        clock.advanceMinutes(10);

        var ended = service.end(ENTITY, view.sessionId().toString(), "it.ben", "Ben", "c2");

        assertThat(ended.open()).isFalse();
        assertThat(ended.endReason()).isEqualTo("ENDED_BY_IT");
        assertThat(service.open(ENTITY)).isFalse();
        assertThat(service.status(ENTITY).open()).isFalse();
        assertThat(events).extracting(AuditEvent::action)
                .containsExactly(SupportSessionService.GRANTED_ACTION, SupportSessionService.ENDED_ACTION);
        assertThatThrownBy(() -> service.end(ENTITY, view.sessionId().toString(), "it.ben", "Ben", "c3"))
                .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(SdvErrorCode.SUP_003));
    }

    @Test
    void anotherEntitysItAdminCannotEndTheSessionAndAMalformedReferenceIsRefused() {
        var view = service.grant(ENTITY, "it.anna", "Anna", 60, "INC-1", "c");
        assertThatThrownBy(() -> service.end(OTHER, view.sessionId().toString(), "it.x", "X", "c"))
                .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(SdvErrorCode.SUP_003));
        assertThatThrownBy(() -> service.end(ENTITY, "not-a-uuid", "it.x", "X", "c"))
                .satisfies(e -> assertThat(((CodedRefusal) e).errorCode()).isEqualTo(SdvErrorCode.SUP_003));
        assertThat(service.open(ENTITY)).isTrue();
    }

    @Test
    void theSessionEndsByItselfAndTheEndIsAudited() {
        service.grant(ENTITY, "it.anna", "Anna", 30, "INC-1", "c");
        clock.advanceMinutes(30);

        assertThat(service.open(ENTITY)).isFalse();
        assertThat(service.expireDue("sweep")).isEqualTo(1);
        assertThat(service.expireDue("sweep")).isZero();
        assertThat(events).extracting(AuditEvent::action)
                .containsExactly(SupportSessionService.GRANTED_ACTION, SupportSessionService.ENDED_ACTION);
        assertThat(events.get(1).actorType()).isEqualTo("SYSTEM");
        assertThat(events.get(1).safeDetailsJson()).contains("EXPIRED");
    }

    @Test
    void anExpiredButUnsweptSessionDoesNotBlockANewOne() {
        service.grant(ENTITY, "it.anna", "Anna", 15, "INC-1", "c");
        clock.advanceMinutes(16);

        service.grant(ENTITY, "it.anna", "Anna", 15, "INC-2", "c");

        assertThat(events).extracting(AuditEvent::action).containsExactly(SupportSessionService.GRANTED_ACTION,
                SupportSessionService.ENDED_ACTION, SupportSessionService.GRANTED_ACTION);
        assertThat(service.open(ENTITY)).isTrue();
    }

    @Test
    void everyUseInsideASessionIsAuditedInTheEntitysTrailOncePerMinute() {
        service.used(ENTITY, "po.max", "VIEW_TECHNICAL_FAILURES");
        assertThat(events).isEmpty(); // no session: nothing to record (the check refused already)

        service.grant(ENTITY, "it.anna", "Anna", 60, "INC-1", "c");
        service.used(ENTITY, "po.max", "VIEW_TECHNICAL_FAILURES");
        service.used(ENTITY, "po.max", "VIEW_TECHNICAL_FAILURES");
        service.used(ENTITY, "po.max", "VIEW_AUDIT_EVENTS");
        clock.advanceMinutes(1);
        service.used(ENTITY, "po.max", "VIEW_TECHNICAL_FAILURES");

        assertThat(events).extracting(AuditEvent::action).containsExactly(SupportSessionService.GRANTED_ACTION,
                SupportSessionService.USED_ACTION, SupportSessionService.USED_ACTION, SupportSessionService.USED_ACTION);
        assertThat(events.get(1).actorId()).isEqualTo("po.max");
        assertThat(events.get(1).tenantId()).isEqualTo(ENTITY);
    }

    @Test
    void theGateFailsClosedWhenTheStoreFails() {
        SupportSessionService broken = new SupportSessionService(new MemoryGrants.Sessions() {
            @Override public java.util.Optional<Session> findOpen(UUID tenantId, Instant now) {
                throw new IllegalStateException("database down");
            }
        }, audit, mock(PlatformTransactionManager.class), clock);
        assertThat(broken.open(ENTITY)).isFalse();
        assertThat(broken.open(null)).isFalse();
    }
}
