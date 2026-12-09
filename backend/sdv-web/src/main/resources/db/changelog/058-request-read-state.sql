-- Task 0125 (backlog 7, Q-18): what a requester has been told about their own access requests is kept on the server,
-- so another device shows the same: a Steward's Updates and the viewer's Requests count, a Business user's Updates
-- in For you, and the pop-up told once per new decision. Before, each browser kept it (localStorage
-- vero.requests.seen.<subject>). IDs, state codes and times only, never text. No existing table or row changes.
--
-- * access_request_reads: one row per person and request: the state they marked read (APPROVED, DECLINED or EXPIRED,
--   or EXPIRING while it is about to expire), and when. The request must be in the same entity; a person marks only
--   requests they made (the service checks requested_by). Deleted with the request.
-- * access_request_notice_marks: one row per person: up to which decision time the pop-up has told them
--   (noticed_up_to, null when nothing was decided yet), and when the row was made (the first time Vero read their
--   state; everything decided by then counts as read).
create table access_request_reads (
    tenant_id uuid not null references tenants(tenant_id),
    subject varchar(300) not null,
    request_id uuid not null references access_requests(request_id) on delete cascade,
    read_state text not null,
    read_at timestamptz not null,
    constraint pk_access_request_reads primary key (tenant_id, subject, request_id),
    constraint ck_access_request_reads_state check (read_state in ('APPROVED', 'DECLINED', 'EXPIRED', 'EXPIRING')),
    constraint ck_access_request_reads_subject check (length(btrim(subject)) > 0)
);
-- The cascade from access_requests looks a row up by its request.
create index idx_access_request_reads_request on access_request_reads(request_id);

create table access_request_notice_marks (
    tenant_id uuid not null references tenants(tenant_id),
    subject varchar(300) not null,
    noticed_up_to timestamptz null,
    created_at timestamptz not null,
    constraint pk_access_request_notice_marks primary key (tenant_id, subject),
    constraint ck_access_request_notice_marks_subject check (length(btrim(subject)) > 0)
);
