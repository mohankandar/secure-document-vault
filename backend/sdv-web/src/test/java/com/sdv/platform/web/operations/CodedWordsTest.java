package com.sdv.platform.web.operations;

import com.documentplatform.errors.PlatformCode;
import com.documentplatform.monitoring.CheckResult;
import com.documentplatform.monitoring.DependencyCheck;
import com.documentplatform.monitoring.DependencyStatus;
import com.documentplatform.monitoring.MonitoringCode;
import com.documentplatform.monitoring.Verdict;
import com.documentplatform.notifications.FailureCode;
import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import com.sdv.platform.web.monitoring.VeroCheckCode;
import com.sdv.platform.web.notifications.NotificationSettingsService;
import com.documentplatform.monitoring.spring.DiagnosticBundles;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.lang.reflect.RecordComponent;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Task 0126: the checks and the notification destinations reach the screen as codes and values, never as sentences, and
 * the screen has words for every code: Vero's own checks (VeroCheckCode), platform-core's checks (MonitoringCode) and
 * the notification module's delivery failures (FailureCode).
 */
class CodedWordsTest {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z][A-Za-z0-9]*)}");

    private static List<PlatformCode> checkCodes() {
        return Stream.concat(Arrays.stream(VeroCheckCode.values()), Arrays.stream(MonitoringCode.values())).map(c -> (PlatformCode) c).toList();
    }

    private static Set<String> placeholders(String... texts) {
        Set<String> names = new TreeSet<>();
        for (String text : texts) {
            if (text == null) continue;
            // ${PRODUCT_NAME} and the like are the screen's own, not the server's values.
            Matcher m = PLACEHOLDER.matcher(text.replaceAll("\\$\\{[^}]*}", ""));
            while (m.find()) names.add(m.group(1));
        }
        return names;
    }

    /** A check that finds what it is given, as platform-core's own checks do. */
    private static DependencyCheck finding(String name, Verdict verdict) {
        return new DependencyCheck() {
            @Override public String name() { return name; }
            @Override public Verdict check() { return verdict; }
        };
    }

    private static CheckResult run(Verdict verdict) {
        try (DependencyStatus status = new DependencyStatus(List.of(finding("x", verdict)))) {
            return status.runAll().getFirst();
        }
    }

    private static Map<String, String> sample(PlatformCode code) {
        Map<String, String> values = new LinkedHashMap<>();
        int i = 0;
        for (String name : placeholders(code.cause(), code.fix())) values.put(name, "v" + (++i) + " " + name + "/x");
        return values;
    }

    @Test
    void everyChecksSentenceGivesBackTheValuesItWasFilledWith() {
        for (PlatformCode code : checkCodes()) {
            Map<String, String> values = sample(code);
            CheckResult r = run(Verdict.problems(code, new HashMap<>(values)));
            assertEquals(code.code(), r.code().code());
            Map<String, String> back = SentenceValues.of(r.code().cause(), r.cause(), r.code().fix(), r.fix());
            assertEquals(values.keySet(), back.keySet(), code.code() + ": " + r.cause());
            // A value platform-core hides in its own sentence (the key service's address) stays hidden.
            for (String name : values.keySet()) assertTrue(Set.of(values.get(name), "[removed]").contains(back.get(name)), code.code() + " " + name + ": " + back);
        }
    }

    @Test
    void aSentenceThatIsNotItsTemplatesGivesNoValues() {
        assertEquals(Map.of("path", "/data", "used", "91"), SentenceValues.of("The disk of {path} is {used}% full.", "The disk of /data is 91% full."));
        assertTrue(SentenceValues.of("The disk of {path} is {used}% full.", "Something else happened.").isEmpty());
        assertTrue(SentenceValues.of("{a} and {a}", "x and y").isEmpty(), "the same placeholder twice, two values");
        assertEquals(Map.of("a", "x"), SentenceValues.of("{a} and {a}", "x and x"));
        assertTrue(SentenceValues.of(null, "x").isEmpty());
        assertTrue(SentenceValues.of("{a}.", null).isEmpty());
        // A cause that follows its template and a fix that doesn't: no values at all, rather than half of them.
        assertTrue(SentenceValues.of("Cause {a}.", "Cause 1.", "Fix {b}.", "Something else").isEmpty());
        assertEquals(Map.of("a", "1", "b", "2"), SentenceValues.of("Cause {a}.", "Cause 1.", "Fix {b}.", "Fix 2."));
        assertEquals(Map.of("a", "1"), SentenceValues.of("Cause {a}.", "Cause 1.", "Nothing to do.", "Nothing to do."));
    }

    @Test
    void theChecksAnswerCarriesCodesAndValuesNeverSentences() throws Exception {
        SecurityContextFacade security = mock(SecurityContextFacade.class);
        when(security.requirePrincipal()).thenReturn(mock(SdvPrincipal.class));
        Map<String, Object> disk = Map.of("path", "/srv/vero/files", "location", "documents", "used", "91", "warnAt", "85");
        try (DependencyStatus status = new DependencyStatus(List.of(finding("files", Verdict.problems(MonitoringCode.MON_DISK_ALMOST_FULL, disk)),
                finding("database", Verdict.working()), finding("busy", Verdict.problems(VeroCheckCode.POOL_BUSY, Map.of("count", 4)))))) {
            List<CheckResult> results = status.runAll();
            ChecksController controller = new ChecksController(security, mock(AuthorizationService.class), status,
                    mock(DiagnosticBundles.class), mock(AuditEventPort.class));
            List<ChecksController.Check> checks = controller.checks().getBody().checks();
            String json = VeroJson.mapper().writeValueAsString(controller.checks().getBody());

            ChecksController.Check files = checks.stream().filter(c -> c.name().equals("files")).findFirst().orElseThrow();
            assertEquals("MON_DISK_ALMOST_FULL", files.code());
            assertEquals(Map.of("path", "/srv/vero/files", "location", "documents", "used", "91", "warnAt", "85"), files.values());
            ChecksController.Check busy = checks.stream().filter(c -> c.name().equals("busy")).findFirst().orElseThrow();
            assertEquals(Map.of("count", "4"), busy.values());
            assertNull(checks.stream().filter(c -> c.name().equals("database")).findFirst().orElseThrow().values(), "working: nothing to say");

            assertFalse(json.contains("\"cause\"") || json.contains("\"fix\""), json);
            for (CheckResult r : results) {
                for (String sentence : new String[]{r.cause(), r.fix()}) {
                    if (sentence != null && !sentence.isBlank()) assertFalse(json.contains(sentence), "a sentence in the answer: " + sentence);
                }
            }
            // Not even a piece of a sentence: the template's fixed words between the values.
            for (PlatformCode code : List.of(MonitoringCode.MON_DISK_ALMOST_FULL, VeroCheckCode.POOL_BUSY)) {
                for (String piece : code.cause().split("\\{[A-Za-z0-9]+}")) if (piece.trim().length() > 6) assertFalse(json.contains(piece.trim()), piece);
            }
        }
    }

    @Test
    void theAnswersHaveNoFieldForASentence() {
        assertEquals(List.of("name", "group", "state", "code", "values", "checkedAt"),
                Arrays.stream(ChecksController.Check.class.getRecordComponents()).map(RecordComponent::getName).toList());
        assertEquals(List.of("id", "channel", "secretPath", "state", "code", "lastAttempt"),
                Arrays.stream(NotificationSettingsService.Destination.class.getRecordComponents()).map(RecordComponent::getName).toList());
    }

    // ------------------------------------------------------------------------------------------------ the screen's words

    private static Path screenFile(String name) {
        Path at = Path.of("").toAbsolutePath();
        for (; at != null; at = at.getParent()) {
            Path file = at.resolve("frontend/sdv-ui/src/r7").resolve(name);
            if (Files.isRegularFile(file)) return file;
        }
        return fail("frontend/sdv-ui/src/r7/" + name + " not found above " + Path.of("").toAbsolutePath());
    }

    /** The table's lines: one code a line, `CODE: { cause: `...`, fix: `...` }` or `CODE: `...``. */
    private static Map<String, String> table(String file, String name) throws IOException {
        String text = Files.readString(screenFile(file), StandardCharsets.UTF_8);
        int start = text.indexOf("export const " + name);
        assertTrue(start >= 0, name + " in " + file);
        int end = text.indexOf("\n}\n", start);
        Map<String, String> words = new LinkedHashMap<>();
        Matcher line = Pattern.compile("^\\s*'?([A-Z][A-Z0-9_-]*)'?:\\s*(.*?),?$", Pattern.MULTILINE).matcher(text.substring(start, end));
        while (line.find()) {
            assertNull(words.put(line.group(1), line.group(2)), "twice: " + line.group(1));
        }
        return words;
    }

    @Test
    void everyChecksCodeHasWordsOnTheScreenWithItsOwnValues() throws IOException {
        Map<String, String> words = table("checkWords.ts", "CHECK_WORDS");
        List<String> known = new ArrayList<>();
        for (PlatformCode code : checkCodes()) {
            known.add(code.code());
            String line = words.get(code.code());
            assertNotNull(line, "no words on the screen for " + code.code());
            assertEquals(placeholders(code.cause(), code.fix()), placeholders(line), code.code() + ": the words name other values than the code's");
        }
        for (String code : words.keySet()) assertTrue(known.contains(code), "words for a code no check sends: " + code);
    }

    @Test
    void everyDeliveryFailureHasWordsOnTheScreenWithTheChannelOnly() throws IOException {
        Map<String, String> words = table("notificationWords.ts", "DESTINATION_FAILURE_WORDS");
        List<String> known = new ArrayList<>();
        for (FailureCode code : FailureCode.values()) {
            known.add(code.code());
            String line = words.get(code.code());
            assertNotNull(line, "no words on the screen for " + code.code());
            assertEquals(placeholders(code.cause()), placeholders(line), code.code());
            assertTrue(Set.of("channel").containsAll(placeholders(line)), code.code() + ": the answer gives the channel only");
        }
        for (String code : words.keySet()) assertTrue(known.contains(code), "words for a code the module doesn't send: " + code);
    }
}
