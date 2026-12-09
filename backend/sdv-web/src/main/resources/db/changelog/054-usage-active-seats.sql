-- Task 0108 (owner: count across instances): who was active in an entity lately, shared by every Vero of the database,
-- so the concurrent-seat count takes all instances together and counts a person once. A person is a keyed hash only (as
-- usage_named_seats; the key never leaves the key service). Rows older than an hour are removed by the usage job.
create table usage_active_seats (
    tenant_id uuid not null references tenants(tenant_id),
    person_hash varchar(100) not null,
    last_seen_at timestamptz not null,
    primary key (tenant_id, person_hash)
);
create index idx_usage_active_seats_seen on usage_active_seats(last_seen_at);
