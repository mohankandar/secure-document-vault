-- Task 0110b (docs/product/ROLES-AND-ACCESS.md section 6, approved by the owner on 2026-12-07): two time-limited grants.
--
-- it_look_grants: "Let IT look". Someone who can open a document lets one named IT Admin read it, read-only, for 15, 30
-- or 60 minutes, with a ticket reference or reason. Never Highly Confidential (checked by the service at grant and at
-- every open, since a level can rise meanwhile). The granter can end it early; it ends by itself. No foreign key to the
-- document: an erased document leaves its grants (they can't be opened, the document is gone).
create table it_look_grants (
    grant_id uuid primary key,
    tenant_id uuid not null references tenants(tenant_id),
    document_id uuid not null,
    granted_by varchar(300) not null check (length(granted_by) > 0),
    granted_by_name varchar(300) null,
    granted_to varchar(128) not null check (granted_to ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'),
    reason varchar(200) not null check (char_length(btrim(reason)) between 3 and 200 and reason = btrim(reason)),
    minutes integer not null check (minutes in (15, 30, 60)),
    granted_at timestamptz not null,
    expires_at timestamptz not null,
    first_opened_at timestamptz null,
    ended_at timestamptz null,
    ended_by varchar(300) null,
    end_reason varchar(20) null check (end_reason in ('ENDED_BY_GRANTER', 'EXPIRED')),
    constraint ck_it_look_not_self check (granted_by <> granted_to),
    constraint ck_it_look_expires check (expires_at = granted_at + make_interval(mins => minutes)),
    constraint ck_it_look_ended check ((ended_at is null) = (end_reason is null) and (ended_by is null or ended_at is not null)),
    constraint ck_it_look_opened check (first_opened_at is null or first_opened_at >= granted_at)
);
create index ix_it_look_open on it_look_grants (tenant_id, granted_to, expires_at) where ended_at is null;
create index ix_it_look_granted_by on it_look_grants (tenant_id, granted_by, granted_at desc);
create index ix_it_look_due on it_look_grants (expires_at) where ended_at is null;

-- support_sessions: the customer's IT Admin lets the vendor's Platform Operations Admins in, for one entity, for at
-- most 4 hours, with a reason. Only while one is open does PLATFORM_OPERATIONS_ADMIN give anything in that entity
-- (technical view, problems, health, checks, audit list; never content). Any IT Admin of the entity can end it; it ends
-- by itself. At most one open session per entity.
create table support_sessions (
    session_id uuid primary key,
    tenant_id uuid not null references tenants(tenant_id),
    granted_by varchar(300) not null check (length(granted_by) > 0),
    granted_by_name varchar(300) null,
    reason varchar(500) not null check (char_length(btrim(reason)) between 3 and 500 and reason = btrim(reason)),
    started_at timestamptz not null,
    expires_at timestamptz not null,
    ended_at timestamptz null,
    ended_by varchar(300) null,
    ended_by_name varchar(300) null,
    end_reason varchar(20) null check (end_reason in ('ENDED_BY_IT', 'EXPIRED')),
    constraint ck_support_session_length check (expires_at > started_at and expires_at <= started_at + interval '4 hours'),
    constraint ck_support_session_ended check ((ended_at is null) = (end_reason is null) and (ended_by is null or ended_at is not null))
);
create unique index ux_support_session_open on support_sessions (tenant_id) where ended_at is null;
create index ix_support_session_recent on support_sessions (tenant_id, started_at desc);
create index ix_support_session_due on support_sessions (expires_at) where ended_at is null;
