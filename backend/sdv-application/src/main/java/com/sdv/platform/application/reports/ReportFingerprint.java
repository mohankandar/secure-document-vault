package com.sdv.platform.application.reports;

import com.sdv.platform.domain.error.InternalCheckFailed;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** Task 0132: the SHA-256 of an exported report file, as the Activity and Storage exports record it (one copy). */
final class ReportFingerprint {
    private ReportFingerprint() { }

    static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new InternalCheckFailed("SHA-256 is not available.");
        }
    }
}
