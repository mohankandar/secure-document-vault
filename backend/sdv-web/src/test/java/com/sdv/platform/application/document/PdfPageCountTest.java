package com.sdv.platform.application.document;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class PdfPageCountTest {
    private static byte[] pdfWithPages(int pages) throws Exception {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (int i = 0; i < pages; i++) document.addPage(new PDPage());
            document.save(out);
            return out.toByteArray();
        }
    }

    /** Task 0136: over working space, as intake counts them (the byte-array overload is gone). */
    private static Integer count(byte[] pdf) {
        return PdfPageCount.of(new org.apache.pdfbox.io.RandomAccessReadBuffer(pdf),
                new com.sdv.platform.application.pdf.EncryptedScratch(null, 1024, 1024 * 1024));
    }

    @Test
    void countsThePages() throws Exception {
        assertEquals(1, count(pdfWithPages(1)));
        assertEquals(12, count(pdfWithPages(12)));
    }

    @Test
    void aPdfThatCantBeReadHasNoCount() {
        assertNull(count("%PDF-1.7 not really a pdf".getBytes(StandardCharsets.US_ASCII)));
        assertNull(count(new byte[0]));
    }
}
