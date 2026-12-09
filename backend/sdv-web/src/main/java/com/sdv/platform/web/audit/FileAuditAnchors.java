package com.sdv.platform.web.audit;

import com.sdv.platform.application.port.AuditAnchors;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.domain.error.StartupFailure;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * Task 0133 (design section 5): anchors in {@code vero-audit-anchors.log} in {@code sdv.audit.anchor-folder}
 * ({@code SDV_AUDIT_ANCHOR_FOLDER}), one line each: time, entity, last chain number, last seal, the line's own seal
 * (hex). The folder follows the erase log folder's rules: one for every Vero of an installation, never in a document
 * volume, not in the database's backup. It is never the erase log folder itself: that folder is platform-core's.
 * Lines are appended and flushed to disk; nothing is ever rewritten.
 */
public class FileAuditAnchors implements AuditAnchors {
    public static final String FILE = "vero-audit-anchors.log";
    static final String BAD_PLACE = "sdv.audit.anchor-folder (SDV_AUDIT_ANCHOR_FOLDER) is inside a document volume or the erase log folder, or one of them is inside it.";
    private static final HexFormat HEX = HexFormat.of();

    private final Path file;

    /** folder blank: anchors are off. Refuses to start when the folder is in a volume or the erase log folder, or can't be made. */
    public FileAuditAnchors(String folder, List<String> volumeRoots, String eraseLogFolder) {
        if (folder == null || folder.isBlank()) {
            this.file = null;
            return;
        }
        Path dir = Path.of(folder.trim()).toAbsolutePath().normalize();
        List<String> others = new ArrayList<>(volumeRoots);
        if (eraseLogFolder != null && !eraseLogFolder.isBlank()) others.add(eraseLogFolder.trim());
        for (String other : others) {
            Path o = Path.of(other).toAbsolutePath().normalize();
            if (dir.startsWith(o) || o.startsWith(dir)) throw new StartupFailure(SdvErrorCode.AUD_021, BAD_PLACE);
        }
        try {
            Files.createDirectories(dir);
        } catch (IOException | SecurityException e) {
            throw new StartupFailure(SdvErrorCode.AUD_021, "The audit anchor folder can't be made (" + e.getClass().getSimpleName() + ").");
        }
        this.file = dir.resolve(FILE);
    }

    @Override
    public boolean enabled() {
        return file != null;
    }

    @Override
    public synchronized void append(Anchor a) {
        if (file == null) return;
        String line = a.at().toString() + " " + a.tenantId() + " " + a.lastSeq() + " " + HEX.formatHex(a.lastSeal()) + " " + HEX.formatHex(a.mac()) + "\n";
        try (FileChannel out = FileChannel.open(file, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.APPEND)) {
            out.write(ByteBuffer.wrap(line.getBytes(StandardCharsets.US_ASCII)));
            out.force(true);
        } catch (IOException e) {
            throw new IllegalStateException("The audit anchor could not be written (" + e.getClass().getSimpleName() + ").", e);
        }
    }

    @Override
    public synchronized Read readAll() {
        if (file == null || !Files.exists(file)) return new Read(List.of(), List.of());
        List<Anchor> anchors = new ArrayList<>();
        List<Damaged> damaged = new ArrayList<>();
        List<String> lines;
        try {
            lines = Files.readAllLines(file, StandardCharsets.US_ASCII);
        } catch (IOException e) {
            return new Read(List.of(), List.of(new Damaged(0, "the file can't be read")));
        }
        long n = 0;
        for (String line : lines) {
            n++;
            if (line.isBlank()) continue;
            String[] p = line.trim().split(" ");
            try {
                if (p.length != 5) throw new IllegalArgumentException("parts");
                byte[] seal = HEX.parseHex(p[3]);
                byte[] mac = HEX.parseHex(p[4]);
                if (seal.length != 32 || mac.length != 32) throw new IllegalArgumentException("length");
                anchors.add(new Anchor(Instant.parse(p[0]), UUID.fromString(p[1]), Long.parseLong(p[2]), seal, mac));
            } catch (RuntimeException e) {
                damaged.add(new Damaged(n, "not an anchor line"));
            }
        }
        return new Read(anchors, damaged);
    }
}
