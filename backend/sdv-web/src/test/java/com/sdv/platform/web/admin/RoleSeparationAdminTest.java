package com.sdv.platform.web.admin;

import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.RoleCapabilityPolicyPort;
import com.sdv.platform.application.port.RoleGovernancePort;
import com.sdv.platform.application.roles.RoleConflictService;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.CapabilityPolicyService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import com.sdv.platform.web.foundation.FoundationExceptionHandler;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Task 0025, rule 2 through the real Roles & permissions endpoint and error handler: forbidden overrides are refused
 * with a code and a plain message, nothing is stored for any role in the request, and the refusal is audited.
 * Also who may read the role-conflict and role-notice lists.
 */
class RoleSeparationAdminTest {
    private static final UUID TENANT = UUID.fromString("11111111-1111-1111-1111-111111111111");

    private final AuditEventPort audit = mock(AuditEventPort.class);
    private final RoleCapabilityPolicyPort overrides = mock(RoleCapabilityPolicyPort.class);
    private final CapabilityPolicyService policy = new CapabilityPolicyService(overrides);
    private final AuthorizationService authorization = new AuthorizationService(audit, policy);
    private final RoleGovernancePort governance = mock(RoleGovernancePort.class);
    /** Records what the controller's transaction did; the database's rollback itself is Spring's. */
    private final List<String> transactionsEnded = new java.util.ArrayList<>();
    private final org.springframework.transaction.PlatformTransactionManager tx =
            new org.springframework.transaction.support.AbstractPlatformTransactionManager() {
                @Override protected Object doGetTransaction() { return new Object(); }
                @Override protected void doBegin(Object t, org.springframework.transaction.TransactionDefinition d) { }
                @Override protected void doCommit(org.springframework.transaction.support.DefaultTransactionStatus st) { transactionsEnded.add("commit"); }
                @Override protected void doRollback(org.springframework.transaction.support.DefaultTransactionStatus st) { transactionsEnded.add("rollback"); }
            };
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        when(overrides.findOverrides(any(), anyString())).thenReturn(Map.of());
        mvc = MockMvcBuilders.standaloneSetup(
                        new RoleCapabilityAdminController(new SecurityContextFacade(), authorization, policy, audit, tx))
                .setControllerAdvice(new FoundationExceptionHandler()).build();
        signIn(SdvRole.BUSINESS_ADMIN);
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private static void signIn(SdvRole role) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                new SdvPrincipal(TENANT, "person-" + role.name().toLowerCase(), Set.of(role)), null, List.of()));
    }

    private ResultActions save(String body) throws Exception {
        return mvc.perform(put("/api/v1/admin/role-capabilities").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void eachForbiddenOverrideIsRefusedWithItsCodeAndNothingIsStored() throws Exception {
        String[][] forbidden = {
                // Task 0110: the Business Admin reads Confidential (built in); it never prints, downloads or redacts.
                {"BUSINESS_ADMIN", "PRINT_DOCUMENT"}, {"BUSINESS_ADMIN", "VIEW_HIGHLY_CONFIDENTIAL"},
                {"BUSINESS_ADMIN", "REQUEST_SENSITIVE_ACCESS"}, {"BUSINESS_ADMIN", "DOWNLOAD_CURRENT_PDF"},
                {"BUSINESS_ADMIN", "PERMANENT_REDACTION"}, {"IT_ADMIN", "PRINT_DOCUMENT"},
                {"IT_ADMIN", "VIEW_CONFIDENTIAL"}, {"IT_ADMIN", "VIEW_HIGHLY_CONFIDENTIAL"},
                {"IT_ADMIN", "REQUEST_SENSITIVE_ACCESS"},
                {"PLATFORM_OPERATIONS_ADMIN", "VIEW_CONFIDENTIAL"}, {"PLATFORM_OPERATIONS_ADMIN", "VIEW_HIGHLY_CONFIDENTIAL"},
                {"PLATFORM_OPERATIONS_ADMIN", "REQUEST_SENSITIVE_ACCESS"},
                {"DOCUMENT_STEWARD", "APPROVE_SENSITIVE_ACCESS"}, {"RESTRICTED_STEWARD", "APPROVE_SENSITIVE_ACCESS"}};
        for (String[] pair : forbidden) {
            // A valid change for Business User comes first in the same request: it must not be stored either.
            save("{\"roles\":{\"BUSINESS_USER\":{\"PRINT_DOCUMENT\":true},\"" + pair[0] + "\":{\"" + pair[1] + "\":true}}}")
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("SDV-ROL-001"))
                    .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith(
                            pair[0] + " can never be given " + pair[1] + ".")));
        }
        verify(overrides, never()).replaceOverrides(any(), anyString(), anyMap(), anyString());
        verify(audit, times(forbidden.length)).append(argThat(e -> e.action().equals("ROLE_CAPABILITIES_UPDATE_REFUSED")
                && e.outcome() == AuditOutcome.DENIED && e.safeDetailsJson().contains("\"code\":\"SDV-ROL-001\"")));
        verify(audit, never()).append(argThat(e -> e.action().equals("ROLE_CAPABILITIES_UPDATED")));
    }

    @Test
    void theRestrictedStewardIsFixedAndOtherCapabilitiesAreRefused() throws Exception {
        save("{\"roles\":{\"RESTRICTED_STEWARD\":{\"PRINT_DOCUMENT\":false}}}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SDV-ROL-002"));
        save("{\"roles\":{\"DOCUMENT_STEWARD\":{\"VIEW_HIGHLY_CONFIDENTIAL\":true}}}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SDV-ROL-003"));
        verify(overrides, never()).replaceOverrides(any(), anyString(), anyMap(), anyString());
    }

    @Test
    void anAllowedChangeIsStillSaved() throws Exception {
        save("{\"roles\":{\"BUSINESS_USER\":{\"PRINT_DOCUMENT\":true},\"DOCUMENT_STEWARD\":{\"PRINT_DOCUMENT\":false}}}")
                .andExpect(status().isOk());
        verify(overrides).replaceOverrides(eq(TENANT), eq("BUSINESS_USER"), anyMap(), anyString());
        verify(overrides).replaceOverrides(eq(TENANT), eq("DOCUMENT_STEWARD"), anyMap(), anyString());
        verify(audit).append(argThat(e -> e.action().equals("ROLE_CAPABILITIES_UPDATED")));
        assertEquals(List.of("commit"), transactionsEnded, "both roles and the event in one transaction");
    }

    @Test
    void aFailureOnTheSecondRoleRollsTheWholeSaveBackAndWritesNoSuccessEvent() throws Exception {
        // Task 0107 (VERO-DOC-004).
        doThrow(new org.springframework.dao.QueryTimeoutException("database gone"))
                .when(overrides).replaceOverrides(eq(TENANT), eq("DOCUMENT_STEWARD"), anyMap(), anyString());
        save("{\"roles\":{\"BUSINESS_USER\":{\"PRINT_DOCUMENT\":true},\"DOCUMENT_STEWARD\":{\"PRINT_DOCUMENT\":false}}}")
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("SDV-SYS-014"));
        verify(overrides).replaceOverrides(eq(TENANT), eq("BUSINESS_USER"), anyMap(), anyString());
        assertEquals(List.of("rollback"), transactionsEnded, "the first role's change is rolled back with the rest");
        verify(audit, never()).append(argThat(e -> e.action().equals("ROLE_CAPABILITIES_UPDATED")));
    }

    @Test
    void noRolesOrAnUnknownRoleGetsItsCode() throws Exception {
        // Task 0107 (#61): SDV-ROL-007 instead of a plain BAD_REQUEST.
        save("{}").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SDV-ROL-007"));
        save("{\"roles\":{\"BUSINESS_USER\":{\"PRINT_DOCUMENT\":true},\"CHIEF\":{\"PRINT_DOCUMENT\":true}}}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SDV-ROL-007"))
                .andExpect(jsonPath("$.message").value("Vero has no role named CHIEF. Nothing was changed."));
        verify(overrides, never()).replaceOverrides(any(), anyString(), anyMap(), anyString());
        assertEquals(List.of(), transactionsEnded);
    }

    @Test
    void onlyTheItAdminReadsRoleConflictsAndOnlyTheBusinessAdminReadsGrantHistory() {
        when(governance.findRoleConflicts(eq(TENANT), anyInt())).thenReturn(List.of());
        var controller = new RoleGovernanceAdminController(new SecurityContextFacade(), authorization,
                new RoleConflictService(governance, audit), (entity, from, to) -> List.of());

        signIn(SdvRole.IT_ADMIN);
        assertEquals(List.of(), controller.roleConflicts());
        assertThrows(AccessDeniedException.class, controller::grantHistory);

        signIn(SdvRole.BUSINESS_ADMIN);
        assertEquals(List.of(), controller.grantHistory());
        assertThrows(AccessDeniedException.class, controller::roleConflicts);

        for (SdvRole other : List.of(SdvRole.BUSINESS_USER, SdvRole.DOCUMENT_STEWARD, SdvRole.RESTRICTED_STEWARD,
                SdvRole.PLATFORM_OPERATIONS_ADMIN)) {
            signIn(other);
            assertThrows(AccessDeniedException.class, controller::roleConflicts, other.name());
            assertThrows(AccessDeniedException.class, controller::grantHistory, other.name());
        }
    }
}
