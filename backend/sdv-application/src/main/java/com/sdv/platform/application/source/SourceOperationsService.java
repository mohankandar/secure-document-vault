package com.sdv.platform.application.source;

import com.sdv.platform.application.access.ActiveTenant;
import com.sdv.platform.application.port.IngestionSourceRepository;
import com.sdv.platform.application.port.SourceOperationalQueryPort;
import com.sdv.platform.application.port.TenantRepository;
import org.springframework.stereotype.Service;

import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class SourceOperationsService {
    private final IngestionSourceRepository sources;
    private final SourceOperationalQueryPort query;
    private final TenantRepository tenants;

    public SourceOperationsService(IngestionSourceRepository sources, SourceOperationalQueryPort query, TenantRepository tenants) {
        this.sources = sources;
        this.query = query;
        this.tenants = tenants;
    }

    /** Task 0131 (#3): like every other sending-system read, only for an active entity (SDV-AUT-009 otherwise). */
    public SourceOperationalQueryPort.SourceOperationalSummary summarize(UUID tenantId, UUID sourceId) {
        ActiveTenant.require(tenants, tenantId);
        sources.findById(tenantId, sourceId)
                .orElseThrow(() -> new NoSuchElementException("Ingestion source not found."));
        return query.summarize(tenantId, sourceId);
    }
}
