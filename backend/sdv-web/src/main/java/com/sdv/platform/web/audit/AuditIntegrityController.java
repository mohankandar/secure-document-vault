package com.sdv.platform.web.audit;

import com.sdv.platform.application.audit.AuditIntegrityService;
import com.sdv.platform.persistence.audit.ChainLockWaits;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/**
 * Task 0133 (docs/design/AUDIT-INTEGRITY.md sections 6 and 9): the audit integrity check on IT › Status.
 *
 * <ul>
 *   <li>{@code GET /api/v1/operations/audit-integrity}: the last check's result for the person's entity
 *   ({@code VIEW_TECHNICAL_FAILURES}: IT Admin, Platform Operations).</li>
 *   <li>{@code POST /api/v1/operations/audit-integrity/check}: "Check now", a full check, audited as AUDIT_INTEGRITY_CHECKED
 *   (same capability).</li>
 *   <li>{@code GET /api/v1/operations/audit-integrity/chain-lock}: the chain lock's waits over the last hour (same
 *   capability as the check; Q-26 (a)).</li>
 *   <li>{@code POST /api/v1/operations/audit-integrity/acknowledge}: IT acknowledges one open finding with a reason
 *   ({@code CONFIGURE_TENANT_AUTH}: IT Admin only), audited as AUDIT_INTEGRITY_ACKNOWLEDGED; SDV-AUD-020 when there is no
 *   such finding or no reason.</li>
 * </ul>
 * Findings carry chain numbers, IDs and times only, never a row's contents.
 */
@RestController
@RequestMapping("/api/v1/operations/audit-integrity")
public class AuditIntegrityController {
    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final AuditIntegrityService integrity;
    private final ChainLockWaits waits;

    public AuditIntegrityController(SecurityContextFacade security, AuthorizationService authorization, AuditIntegrityService integrity,
                                    ChainLockWaits waits) {
        this.security = security;
        this.authorization = authorization;
        this.integrity = integrity;
        this.waits = waits;
    }

    /**
     * Q-26 (a): Operations › Health, "Audit chain": over the last hour on this Vero, the person's entity's sealings, the
     * wait for its chain lock (median, p95, longest, ms) and the busiest second. Numbers only.
     */
    @GetMapping("/chain-lock")
    public ChainLockWaits.Summary chainLock() {
        SdvPrincipal principal = security.requirePrincipal();
        authorization.require(principal, Capability.VIEW_TECHNICAL_FAILURES);
        return waits.summary(principal.tenantId());
    }

    public record FindingView(String finding, String kind, String where) { }

    public record IntegrityView(String state, Instant checkedAt, boolean full, boolean keyed, boolean anchorsOn, List<FindingView> findings) { }

    public record Acknowledgement(String finding, String reason) { }

    @GetMapping
    public IntegrityView status() {
        SdvPrincipal principal = security.requirePrincipal();
        authorization.require(principal, Capability.VIEW_TECHNICAL_FAILURES);
        return view(principal, integrity.status());
    }

    @PostMapping("/check")
    public IntegrityView checkNow() {
        SdvPrincipal principal = security.requirePrincipal();
        authorization.require(principal, Capability.VIEW_TECHNICAL_FAILURES);
        return view(principal, integrity.checkNow(principal.tenantId(), principal.subject(), null, MDC.get("correlationId")));
    }

    @PostMapping("/acknowledge")
    public IntegrityView acknowledge(@RequestBody Acknowledgement body) {
        SdvPrincipal principal = security.requirePrincipal();
        authorization.require(principal, Capability.CONFIGURE_TENANT_AUTH);
        integrity.acknowledge(principal.tenantId(), body == null ? null : body.finding(), body == null ? null : body.reason(),
                principal.subject(), null, MDC.get("correlationId"));
        return view(principal, integrity.status());
    }

    /** Only the person's own entity's findings. */
    static IntegrityView view(SdvPrincipal principal, AuditIntegrityService.Status s) {
        List<FindingView> mine = s.findings().stream().filter(f -> f.tenantId().equals(principal.tenantId()))
                .map(f -> new FindingView(f.key(), f.kind().name(), f.where())).toList();
        String state = s.state() == AuditIntegrityService.State.NOT_CHECKED ? "NOT_CHECKED" : mine.isEmpty() ? "OK" : "FAILED";
        return new IntegrityView(state, s.checkedAt(), s.full(), s.keyed(), s.anchorsOn(), mine);
    }
}
