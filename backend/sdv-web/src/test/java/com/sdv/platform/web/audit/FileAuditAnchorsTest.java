package com.sdv.platform.web.audit;

import com.sdv.platform.application.port.AuditAnchors;
import com.sdv.platform.domain.error.StartupFailure;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Task 0133: the anchor file is appended to and read back; a damaged line is reported, the folder's place is checked. */
class FileAuditAnchorsTest {
    @TempDir
    Path folder;

    @Test
    void anchorsAreAppendedAndReadBackAndADamagedLineIsReported() throws Exception {
        FileAuditAnchors anchors = new FileAuditAnchors(folder.resolve("anchors").toString(), List.of(), null);
        assertTrue(anchors.enabled());
        UUID tenant = UUID.randomUUID();
        anchors.append(new AuditAnchors.Anchor(Instant.ofEpochMilli(1000), tenant, 7, new byte[32], new byte[32]));
        anchors.append(new AuditAnchors.Anchor(Instant.ofEpochMilli(2000), tenant, 9, new byte[32], new byte[32]));
        Files.writeString(folder.resolve("anchors").resolve(FileAuditAnchors.FILE), "not an anchor\n", StandardCharsets.US_ASCII, StandardOpenOption.APPEND);
        AuditAnchors.Read read = anchors.readAll();
        assertEquals(2, read.anchors().size());
        assertEquals(9, anchors.newest(tenant).orElseThrow().lastSeq());
        assertEquals(List.of(new AuditAnchors.Damaged(3, "not an anchor line")), read.damaged());
    }

    @Test
    void noFolderTurnsAnchorsOffAndAFolderInAVolumeOrTheEraseLogIsRefused() {
        assertFalse(new FileAuditAnchors(" ", List.of(), null).enabled());
        Path volume = folder.resolve("volume");
        StartupFailure inVolume = assertThrows(StartupFailure.class,
                () -> new FileAuditAnchors(volume.resolve("anchors").toString(), List.of(volume.toString()), null));
        assertEquals("SDV-AUD-021", inVolume.errorCode().code());
        assertThrows(StartupFailure.class, () -> new FileAuditAnchors(folder.resolve("erase").toString(), List.of(), folder.resolve("erase").toString()));
        assertThrows(StartupFailure.class, () -> new FileAuditAnchors(folder.toString(), List.of(), folder.resolve("erase").toString()));
    }

    /** Q-25 (a): a new install without the folder doesn't start; an upgraded database does, with the warning. */
    @Test
    void aNewInstallNeedsTheFolderAnUpgradeDoesNot() {
        StartupFailure missing = assertThrows(StartupFailure.class, () -> AuditIntegrityConfiguration.requireFolderOnNewInstall(" ", true));
        assertEquals("SDV-AUD-021", missing.errorCode().code());
        assertThrows(StartupFailure.class, () -> AuditIntegrityConfiguration.requireFolderOnNewInstall(null, true));
        AuditIntegrityConfiguration.requireFolderOnNewInstall(null, false);
        AuditIntegrityConfiguration.requireFolderOnNewInstall(folder.toString(), true);
    }
}
