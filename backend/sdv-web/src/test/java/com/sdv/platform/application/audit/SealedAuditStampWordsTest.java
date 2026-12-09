package com.sdv.platform.application.audit;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Task 0131 (#34): the sealed report's stamp writes the level filter as the screen does ("Level: Confidential"). */
class SealedAuditStampWordsTest {
    @Test
    void theLevelFilterIsInWords() {
        assertEquals("Level: Highly Confidential", SealedAuditCsv.filterWords(Map.of("sensitivityLevel", "HIGHLY_CONFIDENTIAL")));
        assertEquals("Level: Confidential", SealedAuditCsv.filterWords(Map.of("sensitivityLevel", "CONFIDENTIAL")));
        assertEquals("Level: Standard", SealedAuditCsv.filterWords(Map.of("sensitivityLevel", "STANDARD")));
        assertEquals("Level: SOMETHING_NEW", SealedAuditCsv.filterWords(Map.of("sensitivityLevel", "SOMETHING_NEW")), "unknown: as it is, as the screen");
        assertEquals("None", SealedAuditCsv.filterWords(Map.of()));
    }
}
