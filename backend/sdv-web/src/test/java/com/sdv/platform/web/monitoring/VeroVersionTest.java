package com.sdv.platform.web.monitoring;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.info.BuildProperties;

/** Task 0103: the version the monitoring shows comes from the jar's manifest when no build-info file is shipped. */
class VeroVersionTest {
    @Test
    void theManifestVersionWhenThereIsNoBuildInfo() {
        assertEquals("1.0.0-rc.1", VeroMonitoringConfiguration.veroVersion(null, "1.0.0-rc.1"));
    }

    @Test
    void unknownWhenNeither() {
        assertEquals("unknown", VeroMonitoringConfiguration.veroVersion(null, null));
    }

    @Test
    void buildInfoFirstWhenThereIsOne() {
        Properties p = new Properties();
        p.setProperty("version", "2.0.0");
        assertEquals("2.0.0", VeroMonitoringConfiguration.veroVersion(new BuildProperties(p), "1.0.0-rc.1"));
    }
}
