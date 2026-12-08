package com.sdv.platform.web.grants;

import com.sdv.platform.application.itlook.ItLookService;
import com.sdv.platform.application.port.RoleHolderRepository;
import com.sdv.platform.application.viewer.DocumentViewerService;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.persistence.identity.PlatformIdentityReads;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.SdvRole;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static com.sdv.platform.web.business.SecurePdfViewerController.parseViewingId;
import static com.sdv.platform.web.business.SecurePdfViewerController.viewerHeaders;

/**
 * Task 0110b: "Let IT look" (docs/product/ROLES-AND-ACCESS.md section 6). The granter's side needs VIEW_PDF and the
 * document's own access (checked by {@link ItLookService}); the IT Admin's side needs the IT Admin role and a grant to
 * this person. The IT Admin's view is read-only: the document's details and its pages, nothing else (no download, print,
 * search, tags, comments, redaction or level).
 */
@RestController
public class ItLookController {
    static final Duration IT_ADMINS_SEEN = Duration.ofDays(30);

    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final ItLookService looks;
    private final DocumentViewerService viewer;
    private final RoleHolderRepository roleHolders;
    private final PlatformIdentityReads identity;

    public ItLookController(SecurityContextFacade security, AuthorizationService authorization, ItLookService looks,
                            DocumentViewerService viewer, RoleHolderRepository roleHolders, PlatformIdentityReads identity) {
        this.security = security;
        this.authorization = authorization;
        this.looks = looks;
        this.viewer = viewer;
        this.roleHolders = roleHolders;
        this.identity = identity;
    }

    public record GrantRequest(String itAdminId, Integer minutes, String reason) { }

    // ------------------------------------------------------------------ the granter (someone who can open the document)

    @PostMapping("/api/v1/business/documents/{documentId}/it-look")
    public ResponseEntity<ItLookService.GrantView> grant(@PathVariable String documentId, @RequestBody(required = false) GrantRequest body) {
        SdvPrincipal p = requireGranter();
        GrantRequest r = body == null ? new GrantRequest(null, null, null) : body;
        ItLookService.Granter granter = new ItLookService.Granter(p.subject(), p.displayName(), authorization.clearance(p),
                p.roles().contains(SdvRole.IT_ADMIN));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(looks.grant(p.tenantId(), granter, documentId, r.itAdminId(), r.minutes(), r.reason(), correlationId()));
    }

    @GetMapping("/api/v1/business/it-look")
    public List<ItLookService.GrantView> mine() {
        SdvPrincipal p = requireGranter();
        return looks.grantedBy(p.tenantId(), p.subject());
    }

    @PostMapping("/api/v1/business/it-look/{grantId}/end")
    public ItLookService.GrantView end(@PathVariable String grantId) {
        SdvPrincipal p = requireGranter();
        return looks.end(p.tenantId(), grantId, p.subject(), correlationId());
    }

    /** The IT Admins seen signing in to this entity in the last 30 days (user IDs only), for choosing one. */
    @GetMapping("/api/v1/business/it-look/it-admins")
    public List<String> itAdmins() {
        SdvPrincipal p = requireGranter();
        String customer = identity.slotOf(p.tenantId()).map(PlatformIdentityReads.EntitySlot::tenantId).orElse(null);
        if (customer == null) return List.of();
        Set<String> ids = roleHolders.holders(customer, p.tenantId(), ItLookService.IT_ADMIN, Instant.now().minus(IT_ADMINS_SEEN));
        return ids.stream().filter(id -> !id.equals(p.subject())).sorted().toList();
    }

    // ------------------------------------------------------------------ the IT Admin who received it

    @GetMapping("/api/v1/it/it-look")
    public List<ItLookService.GrantView> grantedToMe() {
        SdvPrincipal p = requireItAdmin();
        return looks.grantedTo(p.tenantId(), p.subject());
    }

    @GetMapping("/api/v1/it/it-look/{grantId}/viewer")
    public ResponseEntity<DocumentViewerService.ViewerMetadata> open(@PathVariable String grantId) {
        SdvPrincipal p = requireItAdmin();
        ItLookService.Opening opening = looks.open(p.tenantId(), grantId, p.subject(), true, correlationId());
        return ResponseEntity.ok().headers(viewerHeaders()).body(viewer.metadata(p.tenantId(), opening.grant().documentId(),
                opening.clearance(), p.subject(), correlationId()));
    }

    @GetMapping(value = "/api/v1/it/it-look/{grantId}/viewer/pages/{pageNumber}", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> page(@PathVariable String grantId, @PathVariable int pageNumber,
                                       @RequestParam(defaultValue = "1.0") double scale,
                                       @RequestParam(required = false) String viewingId) {
        SdvPrincipal p = requireItAdmin();
        ItLookService.Opening opening = looks.open(p.tenantId(), grantId, p.subject(), false, correlationId());
        DocumentViewerService.PageImage page = viewer.renderPage(p.tenantId(), opening.grant().documentId(), opening.clearance(),
                pageNumber, scale, parseViewingId(viewingId), p.subject(), correlationId());
        HttpHeaders headers = viewerHeaders();
        headers.setContentType(MediaType.IMAGE_PNG);
        headers.setContentLength(page.pngBytes().length);
        headers.setContentDisposition(ContentDisposition.inline().filename("sdv-viewer-page-" + pageNumber + ".png").build());
        headers.set("X-SDV-Viewer-Page", Integer.toString(page.pageNumber()));
        headers.set("X-SDV-Viewer-Page-Count", Integer.toString(page.pageCount()));
        return ResponseEntity.ok().headers(headers).body(page.pngBytes());
    }

    private SdvPrincipal requireGranter() {
        SdvPrincipal p = security.requirePrincipal();
        authorization.require(p, Capability.VIEW_PDF);
        return p;
    }

    /** The IT Admin role, by name: "Let IT look" is the one document access an IT Admin has, and it is no capability. */
    private SdvPrincipal requireItAdmin() {
        SdvPrincipal p = security.requirePrincipal();
        if (!p.roles().contains(SdvRole.IT_ADMIN)) {
            throw new CodedRefusal.NotFound(SdvErrorCode.ITL_004, "This look has ended or isn't yours. Ask for it again.");
        }
        return p;
    }

    private static String correlationId() {
        return MDC.get("correlationId");
    }
}
