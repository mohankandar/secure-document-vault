-- Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md): every audit row is sealed and chained per entity, so a change,
-- deletion, added row or re-ordering made outside Vero shows. No existing row is changed: rows written before this
-- changeset get no seal; a sealed AUDIT_CHAIN_STARTED row (chain number 1) carries their count and digest.

-- Each entity's audit key, only as the key service wrapped it. One per entity.
create table audit_seal_keys (
    key_id uuid primary key,
    tenant_id uuid not null unique references tenants(tenant_id),
    wrapped_key text null,
    created_at timestamptz not null default now(),
    -- null: no key service (a local start); the chain is then sealed with plain SHA-256.
    constraint ck_audit_seal_keys_wrapped check (wrapped_key is null or length(wrapped_key) between 1 and 4000)
);

-- One seal per audit row: its number in the entity's chain and HMAC-SHA256 over the row, that number and the seal before.
create table audit_seals (
    audit_event_id uuid primary key references audit_events(audit_event_id),
    tenant_id uuid not null references tenants(tenant_id),
    chain_seq bigint not null,
    key_id uuid not null references audit_seal_keys(key_id),
    seal bytea not null,
    constraint uq_audit_seals_chain unique (tenant_id, chain_seq),
    constraint ck_audit_seals_seq check (chain_seq >= 1),
    constraint ck_audit_seals_seal check (octet_length(seal) = 32)
);

-- The end of each entity's chain. The one audit table Vero updates; it must equal the last seal and the anchors.
create table audit_chain_heads (
    tenant_id uuid primary key references tenants(tenant_id),
    last_seq bigint not null,
    last_seal bytea not null,
    key_id uuid not null references audit_seal_keys(key_id),
    updated_at timestamptz not null default now(),
    constraint ck_audit_chain_heads_seq check (last_seq >= 1),
    constraint ck_audit_chain_heads_seal check (octet_length(last_seal) = 32)
);
