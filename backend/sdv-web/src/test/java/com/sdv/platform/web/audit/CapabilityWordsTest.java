package com.sdv.platform.web.audit;

import com.sdv.platform.application.audit.AuditQueryService;
import com.sdv.platform.application.audit.AuditSentences;
import com.sdv.platform.domain.audit.AuditOutcome;
import com.sdv.platform.security.Capability;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0131 (#33): the words for a refused permission ("tried to download a document without permission") are looked up
 * by the capability's name. A key that isn't a real capability never matches, and the export and the screen fall back
 * to "do something". Both lists, the export's (AuditSentences) and the screen's (auditWords.ts), use real names only.
 */
class CapabilityWordsTest {
    private static final Set<String> CAPABILITIES = Arrays.stream(Capability.values()).map(Enum::name).collect(Collectors.toSet());

    private static Path above(String relative) {
        for (Path at = Path.of("").toAbsolutePath(); at != null; at = at.getParent()) {
            if (Files.isRegularFile(at.resolve(relative))) return at.resolve(relative);
        }
        return fail(relative + " not found above " + Path.of("").toAbsolutePath());
    }

    private static Set<String> keys(String text, String start, String end, Pattern key) {
        int from = text.indexOf(start);
        assertTrue(from >= 0, start);
        String block = text.substring(from, text.indexOf(end, from));
        Set<String> found = new LinkedHashSet<>();
        Matcher m = key.matcher(block);
        while (m.find()) found.add(m.group(1));
        assertFalse(found.isEmpty(), "no keys read after " + start);
        return found;
    }

    @Test
    void theExportsWordsNameRealCapabilities() throws IOException {
        String java = Files.readString(above("backend/sdv-application/src/main/java/com/sdv/platform/application/audit/AuditSentences.java"), StandardCharsets.UTF_8);
        Set<String> keys = keys(java, "CAPABILITY_WORDS = Map.ofEntries(", ");", Pattern.compile("Map\\.entry\\(\"([A-Z_]+)\""));
        assertTrue(keys.contains("DOWNLOAD_CURRENT_PDF"));
        for (String k : keys) assertTrue(CAPABILITIES.contains(k), k + " is not a capability");
    }

    @Test
    void theScreensWordsNameRealCapabilities() throws IOException {
        String ts = Files.readString(above("frontend/sdv-ui/src/r7/auditWords.ts"), StandardCharsets.UTF_8);
        Set<String> keys = keys(ts, "const CAPABILITY_WORDS", "\n}", Pattern.compile("\\b([A-Z][A-Z_]+):\\s*'"));
        assertTrue(keys.contains("DOWNLOAD_CURRENT_PDF"));
        for (String k : keys) assertTrue(CAPABILITIES.contains(k), k + " is not a capability");
    }

    private static String refused(String details) {
        return AuditSentences.sentence(new AuditQueryService.AuditEntry(UUID.randomUUID(), "USER", "ari", "AUTHORIZATION_DENIED", "CAPABILITY",
                "x", Instant.parse("2026-12-09T10:00:00Z"), "corr", AuditOutcome.DENIED, details, "Ari", null, null, null, null, null));
    }

    /** Task 0131 (#40): a refusal where either of two capabilities would have done names both, as auditWords.ts does. */
    @Test
    void aRefusalWithSeveralRulesNamesThemAll() {
        assertEquals("Ari tried to change the sign-in settings or see the Restrictions page without permission",
                refused("{\"capability\":\"CONFIGURE_TENANT_AUTH\",\"anyOf\":[\"CONFIGURE_TENANT_AUTH\",\"VIEW_RESTRICTIONS\"]}"));
        assertEquals("Ari tried to see the Restrictions page without permission", refused("{\"capability\":\"VIEW_RESTRICTIONS\"}"));
    }
}
