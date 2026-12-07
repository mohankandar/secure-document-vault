package com.sdv.platform.application.retention;

import com.sdv.platform.domain.error.SdvErrorCode;
import com.sdv.platform.domain.error.CodedRefusal;
import com.sdv.platform.application.json.VeroJson;
import com.sdv.platform.application.access.ActiveTenant;

import com.sdv.platform.domain.error.InternalCheckFailed;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.sdv.platform.application.port.AuditEventPort;
import com.sdv.platform.application.port.RetentionRepository;
import com.sdv.platform.application.port.TenantRepository;
import com.sdv.platform.domain.audit.AuditEvent;
import com.sdv.platform.domain.audit.AuditOutcome;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
public class RetentionPolicyService {
    private final TenantRepository tenants;
    private final RetentionRepository retention;
    private final AuditEventPort audit;
    private final TransactionTemplate transactions;
    private final ObjectMapper json = VeroJson.mapper();
    private final Clock clock = Clock.systemUTC();

    public RetentionPolicyService(
            TenantRepository tenants,
            RetentionRepository retention,
            AuditEventPort audit,
            PlatformTransactionManager transactionManager) {
        this.tenants = tenants;
        this.retention = retention;
        this.audit = audit;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    public RetentionPolicyOverview current(UUID tenantId) {
        ActiveTenant.require(tenants, tenantId);
        return overview(tenantId);
    }

    public RetentionPolicyOverview update(
            UUID tenantId,
            String policyName,
            String description,
            Integer defaultRetentionDays,
            Integer expectedVersion,
            String actorId,
            String actorDisplayName,
            String correlationId) {
        String normalizedName = policyName == null || policyName.isBlank() ? "Retention policy update" : policyName.trim();
        String normalizedDescription = description == null || description.isBlank() ? null : description.trim();
        // Task 0107: coded refusals (SDV-RET-001) and the same maximum as the screen and the guide.
        if (normalizedName.length() > 200) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.RET_001, "The rule's name must be 200 characters or fewer.");
        }
        if (normalizedDescription != null && normalizedDescription.length() > 1000) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.RET_001, "The rule's description must be 1000 characters or fewer.");
        }
        if (defaultRetentionDays != null && (defaultRetentionDays <= 0 || defaultRetentionDays > MAX_RETENTION_DAYS)) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.RET_001,
                    "Keep documents for 1 to " + String.format(java.util.Locale.ROOT, "%,d", MAX_RETENTION_DAYS) + " days, or forever.");
        }
        if (expectedVersion == null) {
            throw new CodedRefusal.BadRequest(SdvErrorCode.RET_001, "Say which version of the rule you are changing (expectedVersion).");
        }

        var beforeTenant = ActiveTenant.require(tenants, tenantId);
        Integer previousDays = beforeTenant.guardrails().defaultRetentionDays();
        Instant now = clock.instant();

        try {
        transactions.executeWithoutResult(status -> {
            // Task 0107 (#26): no silent overwrite. The rule must still be the one the person read; two at once can't
            // both pass, because (tenant, version) is unique and the second insert fails (answered as SDV-RET-004).
            int inUse = retention.findCurrentPolicy(tenantId).map(RetentionRepository.PolicyVersion::version).orElse(0);
            if (inUse != expectedVersion) throw changedMeanwhile();
            int nextVersion = retention.nextPolicyVersion(tenantId);
            retention.closeCurrentPolicy(tenantId, now);
            retention.insertPolicyVersion(new RetentionRepository.PolicyVersion(
                    UUID.randomUUID(), tenantId, nextVersion, normalizedName, normalizedDescription,
                    defaultRetentionDays, now, null, actorId, displayName(actorDisplayName), now));
            retention.updateDefaultRetentionDays(tenantId, defaultRetentionDays, now);
            audit.append(new AuditEvent(
                    UUID.randomUUID(), tenantId, "USER", actorId,
                    "RETENTION_POLICY_UPDATED", "TENANT", tenantId.toString(),
                    now, correlationId, AuditOutcome.SUCCESS,
                    details(previousDays, defaultRetentionDays, normalizedName, nextVersion)));
        });
        } catch (org.springframework.dao.DuplicateKeyException ex) {
            throw changedMeanwhile();
        }
        return overview(tenantId);
    }

    /** Task 0107: the same maximum as Keeping documents and the business admin guide. */
    public static final int MAX_RETENTION_DAYS = 36_500;

    private static CodedRefusal.Conflict changedMeanwhile() {
        return new CodedRefusal.Conflict(SdvErrorCode.RET_004,
                "Someone started another keeping rule while you were editing. Reload, then make your change again.");
    }

    private RetentionPolicyOverview overview(UUID tenantId) {
        RetentionRepository.PolicyVersion current = retention.findCurrentPolicy(tenantId)
                .orElseThrow(() -> new InternalCheckFailed("Current retention policy history is unavailable."));
        List<PolicyVersion> history = retention.findPolicyHistory(tenantId, 50).stream()
                .map(RetentionPolicyService::toView)
                .toList();
        return new RetentionPolicyOverview(
                current.retentionDays(), current.retentionDays() == null,
                current.policyVersionId(), current.version(), current.policyName(), current.description(),
                current.effectiveFrom(), current.createdBy(), current.createdByDisplayName(), history);
    }

    private static PolicyVersion toView(RetentionRepository.PolicyVersion policy) {
        return new PolicyVersion(
                policy.policyVersionId(), policy.version(), policy.policyName(), policy.description(),
                policy.retentionDays(), policy.retentionDays() == null,
                policy.effectiveFrom(), policy.effectiveUntil(), policy.createdBy(), policy.createdByDisplayName(), policy.createdAt());
    }

    /**
     * The name shown as "Set by" (task 0019 follow-up, migration 022), from the signed-in session. A blank or
     * over-long name is not stored; the screen then says "a Business admin", as it does for older rules.
     */
    static String displayName(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() || trimmed.length() > 300 ? null : trimmed;
    }

    private String details(Integer previous, Integer current, String policyName, int version) {
        try {
            Map<String, Object> safe = new LinkedHashMap<>();
            safe.put("previousDefaultRetentionDays", previous);
            safe.put("defaultRetentionDays", current);
            safe.put("indefinite", current == null);
            safe.put("policyName", policyName);
            safe.put("policyVersion", version);
            return json.writeValueAsString(safe);
        } catch (JacksonException ex) {
            throw InternalCheckFailed.auditNotWritten("Could not serialize retention-policy audit details.", ex);
        }
    }

    public record RetentionPolicyOverview(
            Integer defaultRetentionDays,
            boolean indefinite,
            UUID policyVersionId,
            int version,
            String policyName,
            String description,
            Instant effectiveFrom,
            String createdBy,
            String createdByDisplayName,
            List<PolicyVersion> history) { }

    public record PolicyVersion(
            UUID policyVersionId,
            int version,
            String policyName,
            String description,
            Integer defaultRetentionDays,
            boolean indefinite,
            Instant effectiveFrom,
            Instant effectiveUntil,
            String createdBy,
            String createdByDisplayName,
            Instant createdAt) { }
}
