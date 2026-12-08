package com.sdv.platform.web.system;

import com.sdv.platform.security.auth.SecurityContextFacade;
import com.sdv.platform.web.schema.DatabaseSchemaCheck;
import com.sdv.platform.web.schema.SchemaVersion;
import org.slf4j.MDC;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/v1/system")
public final class SystemInfoController {
    private final Environment environment;
    private final DatabaseSchemaCheck schemaCheck;
    private final SecurityContextFacade security;

    private final com.sdv.platform.security.auth.AuthorizationService authorization;

    public SystemInfoController(Environment environment, DatabaseSchemaCheck schemaCheck, SecurityContextFacade security,
                                com.sdv.platform.security.auth.AuthorizationService authorization) {
        this.security = security;
        this.authorization = authorization;
        this.environment = environment;
        this.schemaCheck = schemaCheck;
    }

    @GetMapping("/info")
    public SystemInfo systemInfo() {
        String version = Optional.ofNullable(getClass().getPackage().getImplementationVersion())
                .orElse("development");
        List<String> profiles = Arrays.asList(environment.getActiveProfiles());
        SchemaVersion.Status schema = schemaCheck.status();
        // Task 0071: signed in only; how it runs and the database's state only for who looks after it. Task 0110b: by the
        // technical capability, so Platform Operations sees them only inside a support session.
        boolean technical = authorization.has(security.requirePrincipal(),
                com.sdv.platform.security.Capability.VIEW_TECHNICAL_FAILURES);

        return new SystemInfo(
                "SDV",
                "Secure Document Vault",
                version,
                schema.current() ? "UP" : "DOWN",
                technical ? profiles : null,
                technical ? new DatabaseSchema(schema.state().name(), schema.message()) : null,
                MDC.get("correlationId"),
                Instant.now());
    }

    /** state: CURRENT, OLDER, NEWER or UNREACHABLE (checked at startup; task 0037: re-tried while unreachable); message: the plain sentence. */
    public record DatabaseSchema(String state, String message) {
    }

    public record SystemInfo(
            String productCode,
            String productName,
            String version,
            String status,
            List<String> activeProfiles,
            DatabaseSchema databaseSchema,
            String correlationId,
            Instant timestamp) {
    }
}
