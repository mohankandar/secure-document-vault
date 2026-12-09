package com.sdv.platform.application.source;

import com.sdv.platform.domain.source.IngestionSourceAuthType;
import com.sdv.platform.domain.source.IngestionSourceStatus;
import com.sdv.platform.domain.source.SourceLimits;

public record CreateIngestionSourceCommand(
        String sourceKey,
        String displayName,
        IngestionSourceAuthType authType,
        String credentialReference,
        SourceLimits limits,
        /* Task 0107: the status it starts in; null: ACTIVE, as before. "Save as paused" sends DISABLED, so it is never ACTIVE. */
        IngestionSourceStatus initialStatus) {
    public CreateIngestionSourceCommand(String sourceKey, String displayName, IngestionSourceAuthType authType,
                                        String credentialReference, SourceLimits limits) {
        this(sourceKey, displayName, authType, credentialReference, limits, null);
    }
}
