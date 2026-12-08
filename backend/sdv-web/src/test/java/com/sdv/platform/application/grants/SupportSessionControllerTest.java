package com.sdv.platform.application.grants;

import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.application.support.SupportSessionService;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.CapabilityDenied;
import com.sdv.platform.security.auth.CapabilityPolicyService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import com.sdv.platform.web.grants.SupportSessionController;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Task 0118 (0116b, Q-14 B): the support-session addresses with the real capability check, whose support-session gate
 * is the service itself (as wired in the application). Platform Operations ends the session it works in, never one of
 * another entity or one that isn't open, and never grants or extends one; the status carries the reason.
 */
class SupportSessionControllerTest {
    private static final UUID ENTITY = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private final MemoryGrants.MovingClock clock = new MemoryGrants.MovingClock(Instant.parse("2026-12-08T09:00:00Z"));
    private final List<AuditEvent> events = new ArrayList<>();
    private final SupportSessionService service = new SupportSessionService(new MemoryGrants.Sessions(), events::add,
            mock(PlatformTransactionManager.class), clock);
    private final RoleCapabilityPolicyPort noOverrides = new RoleCapabilityPolicyPort() {
        @Override public Map<String, Boolean> findOverrides(UUID tenantId, String roleName) { return Map.of(); }
        @Override public void replaceOverrides(UUID tenantId, String roleName, Map<String, Boolean> states, String by) { }
    };
    private final AuthorizationService authorization =
            new AuthorizationService(events::add, new CapabilityPolicyService(noOverrides, service));

    private SupportSessionController as(UUID entity, String subject, SdvRole role) {
        SecurityContextFacade security = mock(SecurityContextFacade.class);
        when(security.requirePrincipal()).thenReturn(new SdvPrincipal(entity, subject, Set.of(role), subject + " name", null));
        return new SupportSessionController(security, authorization, service);
    }

    private SupportSessionController it(UUID entity) { return as(entity, "it.anna", SdvRole.IT_ADMIN); }
    private SupportSessionController ops(UUID entity) { return as(entity, "po.max", SdvRole.PLATFORM_OPERATIONS_ADMIN); }

    private static SdvErrorCode code(Throwable e) { return ((CodedRefusal) e).errorCode(); }

    @Test
    void theStatusCarriesTheReasonForPlatformOperationsAndTheItAdmin() {
        it(ENTITY).grant(new SupportSessionController.GrantRequest(60, "INC-42 slow search"));

        assertThat(ops(ENTITY).status().reason()).isEqualTo("INC-42 slow search");
        assertThat(it(ENTITY).status().reason()).isEqualTo("INC-42 slow search");
        assertThat(ops(OTHER).status().open()).isFalse();
        assertThat(ops(OTHER).status().reason()).isNull();
    }

    @Test
    void platformOperationsEndsItsOwnSessionAndTheAuditShowsWhoEndedIt() {
        var session = it(ENTITY).grant(new SupportSessionController.GrantRequest(60, "INC-1")).getBody();

        var after = ops(ENTITY).endOwn(session.sessionId().toString());

        assertThat(after.open()).isFalse();
        assertThat(service.open(ENTITY)).isFalse();
        AuditEvent end = events.stream().filter(e -> e.action().equals(SupportSessionService.ENDED_ACTION)).findFirst().orElseThrow();
        assertThat(end.actorId()).isEqualTo("po.max");
        assertThat(end.tenantId()).isEqualTo(ENTITY);
        assertThat(end.safeDetailsJson()).contains("\"endedByRole\":\"PLATFORM_OPERATIONS_ADMIN\"")
                .contains("\"endReason\":\"ENDED_BY_SUPPORT\"");
        // The end was itself a use of the open session.
        assertThat(events).extracting(AuditEvent::action).contains(SupportSessionService.USED_ACTION);
        // Its access ends with it: a second end is refused by the gate.
        assertThatThrownBy(() -> ops(ENTITY).endOwn(session.sessionId().toString())).isInstanceOf(CapabilityDenied.class);
    }

    @Test
    void platformOperationsCannotEndAnotherEntitysSession() {
        it(ENTITY).grant(new SupportSessionController.GrantRequest(60, "INC-1"));
        var theirs = it(OTHER).grant(new SupportSessionController.GrantRequest(60, "INC-9")).getBody();

        // Working in this entity (its session open), naming the other entity's session: not this entity's.
        assertThatThrownBy(() -> ops(ENTITY).endOwn(theirs.sessionId().toString()))
                .satisfies(e -> assertThat(code(e)).isEqualTo(SdvErrorCode.SUP_003));
        assertThat(service.open(OTHER)).isTrue();
        assertThat(service.open(ENTITY)).isTrue();
    }

    @Test
    void platformOperationsCannotEndASessionThatIsNotOpenAndTheRefusalIsAudited() {
        var session = it(ENTITY).grant(new SupportSessionController.GrantRequest(30, "INC-1")).getBody();
        clock.advanceMinutes(30);
        events.clear();

        assertThatThrownBy(() -> ops(ENTITY).endOwn(session.sessionId().toString())).isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(() -> ops(OTHER).endOwn(UUID.randomUUID().toString())).isInstanceOf(CapabilityDenied.class);
        assertThat(events).extracting(AuditEvent::action).containsOnly("AUTHORIZATION_DENIED");
    }

    @Test
    void platformOperationsNeverGrantsExtendsOrEndsThroughTheItAdminsAddresses() {
        var session = it(ENTITY).grant(new SupportSessionController.GrantRequest(60, "INC-1")).getBody();
        String id = session.sessionId().toString();

        // Even inside the open session: granting (a new or a longer session) and the IT Admin's list and end are refused.
        assertThatThrownBy(() -> ops(ENTITY).grant(new SupportSessionController.GrantRequest(240, "longer please")))
                .isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(() -> ops(ENTITY).recent()).isInstanceOf(CapabilityDenied.class);
        assertThatThrownBy(() -> ops(ENTITY).end(id)).isInstanceOf(CapabilityDenied.class);
        assertThat(service.recent(ENTITY)).hasSize(1);
        assertThat(service.status(ENTITY).expiresAt()).isEqualTo(session.expiresAt());
    }

    @Test
    void onlyPlatformOperationsUsesItsEndAddress() {
        var session = it(ENTITY).grant(new SupportSessionController.GrantRequest(60, "INC-1")).getBody();
        for (SdvRole role : SdvRole.values()) {
            if (role == SdvRole.PLATFORM_OPERATIONS_ADMIN) continue;
            assertThatThrownBy(() -> as(ENTITY, "someone", role).endOwn(session.sessionId().toString()))
                    .as(role.name())
                    .satisfies(e -> assertThat(code(e)).isEqualTo(SdvErrorCode.SUP_003));
        }
        assertThat(service.open(ENTITY)).isTrue();
        // The IT Admin still ends it at its own address.
        assertThat(it(ENTITY).end(session.sessionId().toString()).open()).isFalse();
    }
}
