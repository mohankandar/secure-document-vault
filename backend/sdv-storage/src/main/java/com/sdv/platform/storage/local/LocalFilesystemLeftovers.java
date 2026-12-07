package com.sdv.platform.storage.local;

import com.sdv.platform.domain.storage.StorageVolume;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Task 0108 item 2: what the daily clean-up may look at in a local volume. Only files this provider writes are listed,
 * by their exact shape: {@code .staging/sdv-*.part} and {@code objects/xx/yy/<32 hex>.sdvobj}; links are never followed
 * and anything else in the folder is left alone. Listing changes nothing; deciding what goes is the caller's (stored
 * objects only when no row points to them). A volume whose folder isn't there gives nothing (not mounted is no proof).
 */
public final class LocalFilesystemLeftovers {
    private static final Pattern PART = Pattern.compile("sdv-[^/\\\\]*\\.part");
    private static final Pattern OBJECT = Pattern.compile("objects/([0-9a-f]{2})/([0-9a-f]{2})/\\1\\2[0-9a-f]{28}\\.sdvobj");

    private LocalFilesystemLeftovers() { }

    /** Staging files (left by a write that never finished) last changed before {@code cutoff}. */
    public static List<Path> oldParts(StorageVolume volume, Instant cutoff) throws IOException {
        Path root = root(volume);
        if (root == null) return List.of();
        Path staging = root.resolve(".staging");
        if (!Files.isDirectory(staging, LinkOption.NOFOLLOW_LINKS)) return List.of();
        List<Path> out = new ArrayList<>();
        try (Stream<Path> files = Files.list(staging)) {
            for (Path p : (Iterable<Path>) files::iterator) {
                if (PART.matcher(p.getFileName().toString()).matches() && old(p, cutoff)) out.add(p);
            }
        }
        return out;
    }

    /** Removes one staging file found by {@link #oldParts}; true when it was removed now. */
    public static boolean deletePart(StorageVolume volume, Path part) throws IOException {
        Path root = root(volume);
        if (root == null) throw new IOException("The volume's folder is not there.");
        Path staging = root.resolve(".staging");
        Path normal = part.toAbsolutePath().normalize();
        if (!staging.equals(normal.getParent()) || !PART.matcher(normal.getFileName().toString()).matches()) {
            throw new IOException("Not a staging file of this volume.");
        }
        return Files.deleteIfExists(normal);
    }

    /** Object keys of stored files last changed before {@code cutoff}, as the provider names them. */
    public static List<String> oldObjectKeys(StorageVolume volume, Instant cutoff) throws IOException {
        Path root = root(volume);
        if (root == null) return List.of();
        Path objects = root.resolve("objects");
        if (!Files.isDirectory(objects, LinkOption.NOFOLLOW_LINKS)) return List.of();
        List<String> out = new ArrayList<>();
        try (Stream<Path> files = Files.walk(objects, 3)) {
            for (Path p : (Iterable<Path>) files::iterator) {
                String key = root.relativize(p).toString().replace('\\', '/');
                if (OBJECT.matcher(key).matches() && old(p, cutoff)) out.add(key);
            }
        }
        return out;
    }

    private static boolean old(Path p, Instant cutoff) throws IOException {
        return Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)
                && Files.getLastModifiedTime(p, LinkOption.NOFOLLOW_LINKS).toInstant().isBefore(cutoff);
    }

    private static Path root(StorageVolume volume) {
        if (!LocalFilesystemStorageProvider.PROVIDER_ID.equals(volume.providerId())) return null;
        Path root = Path.of(volume.rootPath()).toAbsolutePath().normalize();
        return Files.isDirectory(root) ? root : null;
    }
}
