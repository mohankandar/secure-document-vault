package com.sdv.platform.application.metadata;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** Task 0132: a field's display label is at most 200 characters on the server too, as the screen allows (SearchFields.tsx). */
class FieldLabelLengthTest {
    @Test
    void twoHundredCharactersAreKeptAndOneMoreIsRefused() {
        assertDoesNotThrow(() -> MetadataFieldAdminService.requireLabel("a".repeat(200)));
        assertDoesNotThrow(() -> MetadataFieldAdminService.requireLabel("  " + "a".repeat(200) + "  "));
        IllegalArgumentException refused = assertThrows(IllegalArgumentException.class,
                () -> MetadataFieldAdminService.requireLabel("a".repeat(201)));
        assertEquals("displayLabel must be 200 characters or fewer.", refused.getMessage());
        assertThrows(IllegalArgumentException.class, () -> MetadataFieldAdminService.requireLabel(" "));
        assertThrows(IllegalArgumentException.class, () -> MetadataFieldAdminService.requireLabel(null));
    }
}
