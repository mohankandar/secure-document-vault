package com.sdv.platform.web.business;

import com.sdv.platform.application.business.BusinessExperienceService;
import com.sdv.platform.application.business.BusinessExperienceView;
import com.sdv.platform.security.Capability;
import com.sdv.platform.security.auth.AuthorizationService;
import com.sdv.platform.security.auth.SdvPrincipal;
import com.sdv.platform.security.auth.SecurityContextFacade;
import org.slf4j.MDC;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/business")
public class BusinessExperienceController {
    private final SecurityContextFacade security;
    private final AuthorizationService authorization;
    private final BusinessExperienceService business;

    public BusinessExperienceController(
            SecurityContextFacade security,
            AuthorizationService authorization,
            BusinessExperienceService business) {
        this.security = security;
        this.authorization = authorization;
        this.business = business;
    }

    @GetMapping("/search-schema")
    public BusinessExperienceView.SearchSchema searchSchema() {
        SdvPrincipal principal = requireSearch();
        return business.searchSchema(principal.tenantId());
    }

    @PostMapping("/search")
    public BusinessExperienceView.SearchResponse search(@RequestBody SearchRequest request) {
        SdvPrincipal principal = requireSearch();
        return business.search(
                principal.tenantId(),
                request.sourceId(),
                request.criteria() == null ? Map.of() : new LinkedHashMap<>(request.criteria()),
                request.anywhere(),
                request.dateFrom(),
                request.dateTo(),
                request.lastUpdatedFrom(),
                request.lastUpdatedTo(),
                Boolean.TRUE.equals(request.incompleteOnly()),
                request.page(),
                request.pageSize() == null ? request.limit() : request.pageSize(),
                principal.subject(),
                correlationId(),
                authorization.clearance(principal));
    }

    /**
     * Task 0112: up to 5 records for typed text in one source, as a search everywhere (same rules, same audit, marked
     * live). POST so the typed text never appears in an address or an access log.
     */
    @PostMapping("/live-matches")
    public BusinessExperienceView.SearchResponse liveMatches(@RequestBody LiveMatchRequest request) {
        SdvPrincipal principal = requireSearch();
        return business.liveMatches(principal.tenantId(), request.sourceId(), request.text(), principal.subject(),
                correlationId(), authorization.clearance(principal));
    }

    /** The signed-in person's own recently opened records (never another person's activity). */
    @GetMapping("/me/recent-records")
    public BusinessExperienceView.RecentRecords recentRecords(@RequestParam(required = false) Integer limit) {
        SdvPrincipal principal = requireSearch();
        return business.recentRecords(principal.tenantId(), principal.subject(), limit, correlationId(),
                authorization.clearance(principal));
    }

    @GetMapping("/records/{recordRef}")
    public BusinessExperienceView.RecordView record(@PathVariable String recordRef) {
        SdvPrincipal principal = requireSearch();
        return business.record(
                principal.tenantId(),
                recordRef,
                principal.subject(),
                correlationId(),
                authorization.clearance(principal));
    }

    private SdvPrincipal requireSearch() {
        SdvPrincipal principal = security.requirePrincipal();
        authorization.require(principal, Capability.SEARCH_RECORDS);
        return principal;
    }

    private static String correlationId() {
        return MDC.get("correlationId");
    }

    /** Task 0112: the typed text (2 to 100 characters after trimming) in one source. */
    public record LiveMatchRequest(UUID sourceId, String text) { }

    public record SearchRequest(
            UUID sourceId,
            Map<String, String> criteria,
            /** Task 0022: text searched in every searchable field (2 to 100 characters after trimming). */
            String anywhere,
            Instant dateFrom,
            Instant dateTo,
            Instant lastUpdatedFrom,
            Instant lastUpdatedTo,
            Boolean incompleteOnly,
            Integer page,
            Integer pageSize,
            Integer limit) {
        public SearchRequest {
            if (sourceId == null) throw new com.sdv.platform.domain.error.CodedRefusal.BadRequest(com.sdv.platform.domain.error.SdvErrorCode.SCH_001, "sourceId is required.");
        }
    }
}
