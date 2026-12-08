package com.sdv.platform.web.business;

import tools.jackson.databind.ObjectMapper;
import com.sdv.platform.application.access.Clearance;
import com.sdv.platform.application.business.BusinessExperienceService;
import com.sdv.platform.application.business.BusinessExperienceView;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.CapabilityPolicyService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import com.sdv.platform.web.foundation.FoundationExceptionHandler;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.JacksonJsonHttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Task 0112: live matches through the real permission check. Only roles that may search reach it; each gets its own
 * clearance (never one from the request); everyone else is refused SDV-ROL-006 before the service, and audited.
 */
class LiveMatchesControllerTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID SOURCE = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final ObjectMapper JSON = com.sdv.platform.application.json.VeroJson.mapper();
    private static final Set<SdvRole> SEARCHERS = EnumSet.of(SdvRole.BUSINESS_USER, SdvRole.DOCUMENT_STEWARD,
            SdvRole.RESTRICTED_STEWARD, SdvRole.BUSINESS_ADMIN);

    private final AuditEventPort audit = mock(AuditEventPort.class);
    private final BusinessExperienceService business = mock(BusinessExperienceService.class);
    private final AuthorizationService authorization =
            new AuthorizationService(audit, new CapabilityPolicyService(mock(RoleCapabilityPolicyPort.class)));
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
                    new BusinessExperienceController(new SecurityContextFacade(), authorization, business))
            .setControllerAdvice(new FoundationExceptionHandler())
            .setMessageConverters(new JacksonJsonHttpMessageConverter((tools.jackson.databind.json.JsonMapper) JSON))
            .build();

    private static void signIn(SdvRole role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new SdvPrincipal(TENANT, "person-" + role.name().toLowerCase(), Set.of(role), "Pat Person", null), null, List.of()));
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    private org.springframework.test.web.servlet.ResultActions ask() throws Exception {
        return mvc.perform(post("/api/v1/business/live-matches").contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceId\":\"" + SOURCE + "\",\"text\":\"patel\"}"));
    }

    @Test
    void rolesThatMaySearchGetLiveMatchesWithTheirOwnClearance() throws Exception {
        when(business.liveMatches(any(), any(), any(), any(), any(), any()))
                .thenReturn(new BusinessExperienceView.SearchResponse(SOURCE, List.of(), 1, 5, false, false));
        for (SdvRole role : SEARCHERS) {
            signIn(role);
            ask().andExpect(status().isOk()).andExpect(jsonPath("$.pageSize").value(5));
        }
        ArgumentCaptor<Clearance> clearances = ArgumentCaptor.forClass(Clearance.class);
        verify(business, times(SEARCHERS.size())).liveMatches(eq(TENANT), eq(SOURCE), eq("patel"), startsWith("person-"), any(), clearances.capture());
        // The clearance is the role's own: only the Restricted steward's opens Highly confidential.
        assertEquals(1, clearances.getAllValues().stream().filter(c -> c.canOpen(com.sdv.platform.domain.document.SensitivityLevel.HIGHLY_CONFIDENTIAL)).count());
        signIn(SdvRole.BUSINESS_USER);
        assertFalse(authorization.clearance(principal()).canOpen(com.sdv.platform.domain.document.SensitivityLevel.HIGHLY_CONFIDENTIAL));
        signIn(SdvRole.RESTRICTED_STEWARD);
        assertTrue(authorization.clearance(principal()).canOpen(com.sdv.platform.domain.document.SensitivityLevel.HIGHLY_CONFIDENTIAL));
        verify(audit, never()).append(any());
    }

    @Test
    void aRequestCannotBringItsOwnClearance() throws Exception {
        signIn(SdvRole.BUSINESS_USER);
        mvc.perform(post("/api/v1/business/live-matches").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"sourceId\":\"" + SOURCE + "\",\"text\":\"patel\",\"clearance\":\"ALL\"}"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(business);
    }

    @Test
    void everyOtherRoleIsRefusedBeforeTheServiceAndAudited() throws Exception {
        Set<SdvRole> others = EnumSet.complementOf(EnumSet.copyOf(SEARCHERS));
        for (SdvRole role : others) {
            signIn(role);
            ask().andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("SDV-ROL-006"));
        }
        verifyNoInteractions(business);
        ArgumentCaptor<AuditEvent> denied = ArgumentCaptor.forClass(AuditEvent.class);
        verify(audit, times(others.size())).append(denied.capture());
        assertTrue(denied.getAllValues().stream().allMatch(e -> e.action().equals("AUTHORIZATION_DENIED")
                && e.outcome() == AuditOutcome.DENIED && e.targetId().equals("SEARCH_RECORDS")));
    }

    private static SdvPrincipal principal() {
        return (SdvPrincipal) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
    }
}
