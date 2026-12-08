package com.sdv.platform.web.grants;

import com.sdv.platform.application.itlook.ItLookService;
import com.sdv.platform.application.support.SupportSessionService;
import com.sdv.platform.web.erase.WorkGate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Task 0110b: ends "Let IT look" grants and support sessions past their end time, with their audit events. Access ends
 * at the end time whatever this sweep does (every check compares the end time with the clock); the sweep only records
 * the end.
 */
@Component
public class GrantExpiryScheduler {
    private static final Logger log = LoggerFactory.getLogger(GrantExpiryScheduler.class);

    private final ItLookService looks;
    private final SupportSessionService sessions;
    private final WorkGate gate;

    public GrantExpiryScheduler(ItLookService looks, SupportSessionService sessions, WorkGate gate) {
        this.looks = looks;
        this.sessions = sessions;
        this.gate = gate;
    }

    @Scheduled(initialDelayString = "${sdv.grants.expiry-initial-delay-ms:30000}",
            fixedDelayString = "${sdv.grants.expiry-sweep-delay-ms:30000}")
    public void endDue() {
        if (!gate.open()) return;
        try {
            int looked = looks.expireDue(null);
            int sessioned = sessions.expireDue(null);
            if (looked + sessioned > 0) log.info("Ended by time: IT looks={} support sessions={}", looked, sessioned);
        } catch (RuntimeException ex) {
            log.warn("Grants past their end time could not be recorded as ended; a later sweep will retry.", ex);
        }
    }
}
