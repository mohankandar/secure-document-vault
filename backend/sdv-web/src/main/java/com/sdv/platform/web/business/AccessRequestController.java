package com.sdv.platform.web.business;

import com.sdv.platform.application.approvals.AccessRequestService;
import com.sdv.platform.application.approvals.RequestReadStateService;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

/**
 * Task 0028 (S6):
 * <ul>
 *   <li>{@code POST /documents/{documentId}/access-requests} with {@code {kind, reason}} (kind PRINT or DOWNLOAD): a
 *       Restricted Steward (REQUEST_SENSITIVE_ACCESS) asks to print or download one Highly Confidential document
 *       once (201). Anyone else is refused with SDV-APR-001.</li>
 *   <li>{@code GET /access-requests}: the caller's own requests (requested_by = the caller, this entity) and what
 *       became of them, expired ones included. Task 0118 (0117c): besides Stewards (CHANGE_SENSITIVITY_LEVEL), whoever
 *       may redact (PERMANENT_REDACTION) lists their own, because that is how a Business user asks (a redaction of a
 *       document on legal hold). It gives no right over anyone else's request. Anyone with neither is refused with
 *       SDV-APR-015 (audited as a refused CHANGE_SENSITIVITY_LEVEL).</li>
 *   <li>Task 0125: {@code GET} and {@code POST /access-requests/read-state}: the same people’s own read state
 *       (RequestReadStateService).</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/v1/business")
public class AccessRequestController {
    static final String REFUSED = "Only a Restricted Steward can ask to print or download a Highly Confidential document.";
    static final String MINE_REFUSED = "Only someone who can ask for an approval has requests to look at.";

    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final AccessRequestService requests;
    private final RequestReadStateService readStates;

    public AccessRequestController(SecurityContextFacade security, AuthorizationService authorization,
                                   AccessRequestService requests, RequestReadStateService readStates) {
        this.security = security;
        this.authorization = authorization;
        this.requests = requests;
        this.readStates = readStates;
    }

    @PostMapping("/documents/{documentId}/access-requests")
    public ResponseEntity<AccessRequestService.RequestView> request(@PathVariable String documentId,
                                                                   @RequestBody(required = false) NewRequest body) {
        SdvPrincipal p = require(Capability.REQUEST_SENSITIVE_ACCESS, SdvErrorCode.APR_001, REFUSED);
        NewRequest r = body == null ? new NewRequest(null, null) : body;
        return SensitivityLevelController.noStore(HttpStatus.CREATED, requests.requestPrintOrDownload(p.tenantId(),
                p.subject(), p.displayName(), authorization.clearance(p), documentId, r.kind(), r.reason(),
                MDC.get("correlationId")));
    }

    @GetMapping("/access-requests")
    public ResponseEntity<List<AccessRequestService.RequestView>> mine() {
        SdvPrincipal p = requireAsker();
        return SensitivityLevelController.noStore(HttpStatus.OK,
                requests.mine(p.tenantId(), p.subject(), MDC.get("correlationId")));
    }

    /**
     * Task 0125: the caller's own read state for their requests (made on the first call). The same people as the
     * request list; nobody reads another person's.
     */
    @GetMapping("/access-requests/read-state")
    public ResponseEntity<RequestReadStateService.ReadState> readState() {
        SdvPrincipal p = requireAsker();
        return SensitivityLevelController.noStore(HttpStatus.OK, readStates.state(p.tenantId(), p.subject()));
    }

    /**
     * Task 0125: marks the caller's own requests read ({@code viewed}: request and state) and/or moves the pop-up's
     * {@code noticedUpTo}; answers the new state. SDV-APR-019 for a bad change or a request that isn't theirs.
     */
    @PostMapping("/access-requests/read-state")
    public ResponseEntity<RequestReadStateService.ReadState> markRead(@RequestBody(required = false) ReadStateChange body) {
        SdvPrincipal p = requireAsker();
        ReadStateChange c = body == null ? new ReadStateChange(null, null) : body;
        return SensitivityLevelController.noStore(HttpStatus.OK,
                readStates.mark(p.tenantId(), p.subject(), items(c.viewed()), instant(c.noticedUpTo())));
    }

    /** Who has a request list: Stewards, and whoever may redact (task 0118); else SDV-APR-015. */
    private SdvPrincipal requireAsker() {
        SdvPrincipal p = security.requirePrincipal();
        if (authorization.has(p, Capability.PERMANENT_REDACTION)) return p;
        return require(Capability.CHANGE_SENSITIVITY_LEVEL, SdvErrorCode.APR_015, MINE_REFUSED);
    }

    /** A reference that is not a UUID is refused like any bad change (SDV-APR-019). */
    private static List<RequestReadStateService.Item> items(List<ReadItem> viewed) {
        if (viewed == null) return null;
        try {
            return viewed.stream().map(v -> v == null ? null : new RequestReadStateService.Item(
                    v.requestId() == null ? null : UUID.fromString(v.requestId().trim()), v.state())).toList();
        } catch (IllegalArgumentException ex) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.APR_019, RequestReadStateService.REFUSED);
        }
    }

    private static Instant instant(String value) {
        if (value == null) return null;
        try {
            return Instant.parse(value.trim());
        } catch (DateTimeParseException ex) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.APR_019, RequestReadStateService.REFUSED);
        }
    }

    public record ReadItem(String requestId, String state) { }

    public record ReadStateChange(List<ReadItem> viewed, String noticedUpTo) { }

    private SdvPrincipal require(Capability capability, SdvErrorCode code, String message) {
        SdvPrincipal principal = security.requirePrincipal();
        try {
            authorization.require(principal, capability);
        } catch (AccessDeniedException ex) {
            throw new CodedRefusal.Forbidden(code, message);
        }
        return principal;
    }

    public record NewRequest(String kind, String reason) { }
}
