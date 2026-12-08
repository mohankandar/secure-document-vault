package com.sdv.platform.security;

import org.junit.jupiter.api.Test;

import java.util.EnumSet;

import static org.junit.jupiter.api.Assertions.*;

class RoleCapabilitiesTest {
    @Test
    void businessAdminReadsDocumentsButNeverTakesThemOut() {
        // Task 0110: the Business Admin reads Standard and Confidential documents; download stays out.
        var roles = EnumSet.of(SdvRole.BUSINESS_ADMIN);
        assertTrue(RoleCapabilities.has(roles, Capability.CONFIGURE_METADATA_SEARCH));
        assertTrue(RoleCapabilities.has(roles, Capability.VIEW_PDF));
        assertFalse(RoleCapabilities.has(roles, Capability.DOWNLOAD_CURRENT_PDF));
        assertFalse(RoleCapabilities.has(roles, Capability.PRINT_DOCUMENT));
    }

    @Test
    void tenantItAdminDoesNotImplicitlyReceiveDocumentAccess() {
        var roles = EnumSet.of(SdvRole.IT_ADMIN);
        assertTrue(RoleCapabilities.has(roles, Capability.CONFIGURE_INGESTION_SOURCES));
        assertFalse(RoleCapabilities.has(roles, Capability.VIEW_PDF));
    }

    @Test
    void multipleRolesComposeCapabilities() {
        var roles = EnumSet.of(SdvRole.BUSINESS_ADMIN, SdvRole.IT_ADMIN);
        var capabilities = RoleCapabilities.capabilities(roles);
        assertTrue(capabilities.contains(Capability.CONFIGURE_METADATA_SEARCH));
        assertTrue(capabilities.contains(Capability.CONFIGURE_INGESTION_SOURCES));
        assertFalse(capabilities.contains(Capability.DOWNLOAD_CURRENT_PDF));
    }
}
