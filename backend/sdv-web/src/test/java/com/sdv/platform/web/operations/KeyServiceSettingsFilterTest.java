package com.sdv.platform.web.operations;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Task 0131 (#44): when the key-service settings are taken out, the manifest's checksum of the settings entry is
 * written again. If that line can't be found, the bundle would fail its own check, so it is refused instead.
 */
class KeyServiceSettingsFilterTest {
    private static final String WITH_KEY = "server.port=8280\nplatform.crypto.vault.role-id=abc\n";
    private static final String WITHOUT_KEY = "server.port=8280\n";

    private static String sha256(String text) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    }

    private static byte[] zip(Map<String, String> entries) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            for (var e : entries.entrySet()) {
                zip.putNextEntry(new ZipEntry(e.getKey()));
                zip.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        return out.toByteArray();
    }

    private static Map<String, String> read(byte[] bundle) throws IOException {
        Map<String, String> entries = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bundle))) {
            for (var e = zip.getNextEntry(); e != null; e = zip.getNextEntry()) entries.put(e.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
        }
        return entries;
    }

    private static Map<String, String> bundle(String settings, String manifest) {
        Map<String, String> entries = new LinkedHashMap<>();
        entries.put("configuration.properties", settings);
        entries.put("manifest.txt", manifest);
        return entries;
    }

    @Test
    void theManifestGetsTheFilteredEntrysChecksum() throws Exception {
        var out = read(KeyServiceSettingsFilter.filter(zip(bundle(WITH_KEY, "sha256 " + sha256(WITH_KEY) + "  configuration.properties\n"))));
        String settings = out.get("configuration.properties");
        assertFalse(settings.contains("role-id"), settings);
        assertTrue(settings.contains("server.port=8280"), settings);
        assertEquals("sha256 " + sha256(settings) + "  configuration.properties\n", out.get("manifest.txt"));
    }

    @Test
    void aChecksumLineWrittenDifferentlyRefusesTheBundle() throws Exception {
        byte[] odd = zip(bundle(WITH_KEY, "sha256 " + sha256(WITH_KEY) + " configuration.properties\n"));
        assertThrows(IOException.class, () -> KeyServiceSettingsFilter.filter(odd));
    }

    @Test
    void aManifestBeforeTheSettingsRefusesTheBundle() throws Exception {
        Map<String, String> entries = new LinkedHashMap<>();
        entries.put("manifest.txt", "sha256 " + sha256(WITH_KEY) + "  configuration.properties\n");
        entries.put("configuration.properties", WITH_KEY);
        byte[] early = zip(entries);
        assertThrows(IOException.class, () -> KeyServiceSettingsFilter.filter(early));
    }

    @Test
    void nothingTakenOutNeedsNoNewChecksum() throws Exception {
        // The settings have no key-service line, so the manifest is copied as it is, whatever its spacing.
        String manifest = "sha256 " + sha256(WITHOUT_KEY) + " configuration.properties\n";
        var out = read(KeyServiceSettingsFilter.filter(zip(bundle(WITHOUT_KEY, manifest))));
        assertEquals(manifest, out.get("manifest.txt"));
    }
}
