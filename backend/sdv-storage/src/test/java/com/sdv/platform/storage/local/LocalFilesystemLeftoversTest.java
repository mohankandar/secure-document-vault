package com.sdv.platform.storage.local;

import com.sdv.platform.domain.storage.StorageVolume;
import com.sdv.platform.domain.storage.StorageVolumeState;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/** Task 0108 item 2: only the provider's own file shapes are listed, by age; links are not followed; nothing changes. */
class LocalFilesystemLeftoversTest {
    @TempDir Path temp;
    private final Instant now = Instant.now();
    private final Instant cutoff = now.minus(Duration.ofHours(24));

    private StorageVolume volume(Path root) {
        return new StorageVolume(UUID.randomUUID(), UUID.randomUUID(), "LOCAL_FILESYSTEM", "test", root.toString(),
                StorageVolumeState.ACTIVE, 10, 90, 95, now, now);
    }

    private Path file(String relative, Duration age) throws IOException {
        Path p = temp.resolve(relative);
        Files.createDirectories(p.getParent());
        Files.writeString(p, "x");
        Files.setLastModifiedTime(p, FileTime.from(now.minus(age)));
        return p;
    }

    @Test
    void oldPartsAndOldObjectsOfTheProvidersShapeOnly() throws IOException {
        Path oldPart = file(".staging/sdv-123.part", Duration.ofHours(30));
        file(".staging/sdv-456.part", Duration.ofHours(1));
        file(".staging/other.part", Duration.ofHours(30));
        file(".staging/sdv-789.tmp", Duration.ofHours(30));
        String oldKey = "objects/ab/cd/abcd" + "0".repeat(28) + ".sdvobj";
        file(oldKey, Duration.ofHours(48));
        file("objects/ab/cd/abcd" + "1".repeat(28) + ".sdvobj", Duration.ofHours(2));
        file("objects/ab/cd/ffff" + "2".repeat(28) + ".sdvobj", Duration.ofHours(48)); // not in its own folder
        file("objects/ab/cd/notes.txt", Duration.ofHours(48));
        file("other/abcd" + "3".repeat(28) + ".sdvobj", Duration.ofHours(48));

        StorageVolume v = volume(temp);
        assertEquals(List.of(oldPart), LocalFilesystemLeftovers.oldParts(v, cutoff));
        assertEquals(List.of(oldKey), LocalFilesystemLeftovers.oldObjectKeys(v, cutoff));
        assertTrue(Files.exists(oldPart), "listing changes nothing");

        assertTrue(LocalFilesystemLeftovers.deletePart(v, oldPart));
        assertFalse(Files.exists(oldPart));
        assertFalse(LocalFilesystemLeftovers.deletePart(v, oldPart), "already gone");
        Path notStaging = file("objects/ab/sdv-1.part", Duration.ofHours(30));
        assertThrows(IOException.class, () -> LocalFilesystemLeftovers.deletePart(v, notStaging));
        assertTrue(Files.exists(notStaging));
    }

    @Test
    void linksAreNotFollowedAndAMissingFolderGivesNothing() throws IOException {
        Path outside = Files.createDirectories(temp.resolve("outside/cd"));
        Path target = outside.resolve("abcd" + "4".repeat(28) + ".sdvobj");
        Files.writeString(target, "x");
        Files.setLastModifiedTime(target, FileTime.from(now.minus(Duration.ofHours(48))));
        Path root = Files.createDirectories(temp.resolve("volume/objects"));
        Files.createSymbolicLink(root.resolve("ab"), temp.resolve("outside"));
        Path stagingTarget = file("elsewhere/sdv-9.part", Duration.ofHours(30));
        Files.createSymbolicLink(temp.resolve("volume/.staging"), stagingTarget.getParent());

        StorageVolume v = volume(temp.resolve("volume"));
        assertEquals(List.of(), LocalFilesystemLeftovers.oldObjectKeys(v, cutoff));
        assertEquals(List.of(), LocalFilesystemLeftovers.oldParts(v, cutoff));
        assertEquals(List.of(), LocalFilesystemLeftovers.oldObjectKeys(volume(temp.resolve("not-mounted")), cutoff));
        StorageVolume other = new StorageVolume(UUID.randomUUID(), UUID.randomUUID(), "S3", "x", temp.toString(),
                StorageVolumeState.ACTIVE, 10, 90, 95, now, now);
        assertEquals(List.of(), LocalFilesystemLeftovers.oldParts(other, cutoff));
    }
}
