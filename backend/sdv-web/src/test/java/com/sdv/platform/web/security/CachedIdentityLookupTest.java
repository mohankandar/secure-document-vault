package com.sdv.platform.web.security;

import com.documentplatform.identity.admission.ConnectionKey;
import com.documentplatform.identity.admission.EntityId;
import com.sdv.platform.web.security.PlatformIdentityConfiguration.CachedIdentityLookup;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Task 0097: the install proof found the IT Admin refused (SDV-AUT-007) right after activating the first entity, because "no
 * ACTIVE entity" was kept for 30 seconds. An empty answer is read again; a full one is kept as before.
 */
class CachedIdentityLookupTest {
    private static final ConnectionKey KEY = new ConnectionKey("customer-oidc", URI.create("https://login.example/realms/acme"), "vero-api");
    private static final EntityId ENTITY = EntityId.of(UUID.fromString("d8c6ba55-9522-5e66-89ad-a22672977757"));
    private final Clock clock = Clock.fixed(Instant.parse("2026-12-06T20:00:00Z"), ZoneOffset.UTC);

    @Test
    void noActiveEntityIsReadAgainSoTheFirstActivationCountsAtOnce() {
        AtomicReference<Set<EntityId>> active = new AtomicReference<>(Set.of());
        AtomicReference<Map<EntityId, Map<String, Set<String>>>> grants = new AtomicReference<>(Map.of());
        AtomicInteger reads = new AtomicInteger();
        CachedIdentityLookup lookup = new CachedIdentityLookup(key -> { reads.incrementAndGet(); return grants.get(); },
                key -> { reads.incrementAndGet(); return active.get(); }, key -> Map.of(), Duration.ofSeconds(30), clock);

        assertEquals(Set.of(), lookup.find(KEY));
        assertEquals(Map.of(), lookup.activeGrants(KEY));

        // The first entity is activated: the very next sign-in sees it, within the same 30 seconds.
        active.set(Set.of(ENTITY));
        grants.set(Map.of(ENTITY, Map.of("Vero IT", Set.of("IT_ADMIN"))));
        assertEquals(Set.of(ENTITY), lookup.find(KEY));
        assertEquals(Set.of("IT_ADMIN"), lookup.activeGrants(KEY).get(ENTITY).get("Vero IT"));
        assertEquals(4, reads.get());
    }

    @Test
    void aFullAnswerIsKeptForTheCacheTime() {
        AtomicInteger reads = new AtomicInteger();
        CachedIdentityLookup lookup = new CachedIdentityLookup(key -> Map.of(ENTITY, Map.of("Vero IT", Set.of("IT_ADMIN"))),
                key -> { reads.incrementAndGet(); return Set.of(ENTITY); }, key -> Map.of(), Duration.ofSeconds(30), clock);

        lookup.find(KEY);
        lookup.find(KEY);
        lookup.find(KEY);
        assertEquals(1, reads.get());
    }

    @Test
    void noPlatformGrantsIsNormalAndStaysKept() {
        AtomicInteger reads = new AtomicInteger();
        CachedIdentityLookup lookup = new CachedIdentityLookup(key -> Map.of(), key -> Set.of(),
                key -> { reads.incrementAndGet(); return Map.of(); }, Duration.ofSeconds(30), clock);

        lookup.activePlatformGrants(KEY);
        lookup.activePlatformGrants(KEY);
        assertEquals(1, reads.get());
    }
}
