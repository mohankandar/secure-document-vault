package com.sdv.platform.web.admin;

import com.sdv.platform.application.approvals.SensitiveAccessGrantStore;
import com.sdv.platform.application.approvals.AccessRequestService;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Task 0028 (S6): the Business Admin's approvals (APPROVE_SENSITIVE_ACCESS). Anyone else is refused with
 * SDV-APR-005 (and the refusal is audited as AUTHORIZATION_DENIED). For you (ForYou.tsx, ForYouPanel.tsx, task 0114) and
 * AdminDecisions.tsx use them; {@code POST /{requestId}/end-grant} has no screen yet.
 * <ul>
 *   <li>{@code GET ?kind=&requester=}: what is waiting, oldest first, grouped by the record's primary identifier;</li>
 *   <li>{@code GET /decided}: the decisions made recently;</li>
 *   <li>{@code POST /{requestId}/end-grant}: ends an approved grant before its time;</li>
 *   <li>{@code POST /{requestId}/approve} and {@code /decline}: one decision (whole-record requests only this way);</li>
 *   <li>{@code POST /decisions} with {@code {decision, requestIds}}: many at once; each is checked and audited on its
 *       own, and the answer says which were decided.</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/v1/admin/access-requests")
public class ApprovalsController {
    static final String REFUSED = "Only a Business Admin can see and decide requests.";

    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final AccessRequestService requests;
    private final SensitiveAccessGrantStore grants;

    public ApprovalsController(SecurityContextFacade security, AuthorizationService authorization,
                               AccessRequestService requests,
                               SensitiveAccessGrantStore grants) {
        this.security = security;
        this.authorization = authorization;
        this.requests = requests;
        this.grants = grants;
    }

    @GetMapping
    public ResponseEntity<AccessRequestService.PendingList> pending(@RequestParam(required = false) String kind,
                                                                    @RequestParam(required = false) String requester) {
        SdvPrincipal p = requireApprover();
        return noStore(requests.pending(p.tenantId(), kind, requester, MDC.get("correlationId")));
    }

    /** Task 0031 (0.2): recent decisions by every Business Admin of the tenant, newest first (no reasons). */
    @GetMapping("/decided")
    public ResponseEntity<List<AccessRequestService.DecidedView>> decided() {
        SdvPrincipal p = requireApprover();
        return noStore(requests.decidedRecently(p.tenantId()));
    }

    @PostMapping("/{requestId}/approve")
    public ResponseEntity<AccessRequestService.DecisionView> approve(@PathVariable String requestId) {
        SdvPrincipal p = requireApprover();
        return noStore(requests.decide(p.tenantId(), p.subject(), p.displayName(), requestId,
                AccessRequestService.Decision.APPROVE, null, MDC.get("correlationId")));
    }

    @PostMapping("/{requestId}/decline")
    public ResponseEntity<AccessRequestService.DecisionView> decline(@PathVariable String requestId,
                                                                     @RequestBody(required = false) DeclineRequest body) {
        SdvPrincipal p = requireApprover();
        return noStore(requests.decide(p.tenantId(), p.subject(), p.displayName(), requestId,
                AccessRequestService.Decision.DECLINE, body == null ? null : body.reason(), MDC.get("correlationId")));
    }

    /** Task 0110b: the approving Business Admin ends an unused print or download grant early (SDV-APR-018 otherwise). */
    @PostMapping("/{requestId}/end-grant")
    public ResponseEntity<SensitiveAccessGrantStore.EndedGrant> endGrant(@PathVariable String requestId) {
        SdvPrincipal p = requireApprover();
        return noStore(grants.endEarly(p.tenantId(), requestId, p.subject(), MDC.get("correlationId")));
    }

    @PostMapping("/decisions")
    public ResponseEntity<AccessRequestService.BulkResult> decideMany(@RequestBody(required = false) BulkDecision body) {
        SdvPrincipal p = requireApprover();
        BulkDecision b = body == null ? new BulkDecision(null, null, null) : body;
        return noStore(requests.decideMany(p.tenantId(), p.subject(), p.displayName(), b.decision(), b.requestIds(),
                b.reason(), MDC.get("correlationId")));
    }

    private SdvPrincipal requireApprover() {
        SdvPrincipal principal = security.requirePrincipal();
        try {
            authorization.require(principal, Capability.APPROVE_SENSITIVE_ACCESS);
        } catch (AccessDeniedException ex) {
            throw new CodedRefusal.Forbidden(SdvErrorCode.APR_005, REFUSED);
        }
        return principal;
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.status(HttpStatus.OK).cacheControl(CacheControl.noStore().cachePrivate().mustRevalidate()).body(body);
    }

    /** Task 0114b: reason is required to decline (one for all), 3 to 500 characters; ignored on approval. */
    public record BulkDecision(String decision, List<String> requestIds, String reason) { }

    /** Task 0114b: a decline's reason, 3 to 500 characters, kept for the requester. */
    public record DeclineRequest(String reason) { }
}
