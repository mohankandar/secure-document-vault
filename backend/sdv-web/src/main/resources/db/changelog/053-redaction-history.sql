-- Task 0107 item 1 (owner: a permanent table): the history of permanent redactions. The pending row in
-- document_redaction_operations is deleted when a redaction succeeds; this row, written in the same transaction, keeps
-- who redacted what, when and why. The audit event DOCUMENT_PERMANENTLY_REDACTED keeps no free text and points at
-- operation_id. Append-only like the audit trail: UPDATE and TRUNCATE are refused, and DELETE only once the document's
-- content is erased (status EXPIRED_DELETED), so an erase through the erase log removes it with the document.
create table document_redaction_history (
    operation_id uuid primary key,
    tenant_id uuid not null references tenants(tenant_id),
    document_id uuid not null,
    actor_id varchar(300) not null,
    reason varchar(1000) not null,
    regions_json jsonb not null,
    request_sha256 char(64) not null check (request_sha256 ~ '^[0-9a-f]{64}$'),
    access_request_id uuid null,
    completed_at timestamptz not null,
    foreign key (tenant_id, document_id) references documents(tenant_id, document_id)
);
create index idx_document_redaction_history_document
    on document_redaction_history (tenant_id, document_id, completed_at);

create trigger trg_document_redaction_history_append_only
    before update on document_redaction_history
    for each row execute function sdv_refuse_append_only_change();
create trigger trg_document_redaction_history_no_truncate
    before truncate on document_redaction_history
    for each statement execute function sdv_refuse_append_only_change();

create function sdv_redaction_history_kept() returns trigger
language plpgsql as $$
begin
    if not exists (select 1 from documents d
                    where d.tenant_id = old.tenant_id and d.document_id = old.document_id
                      and d.status = 'EXPIRED_DELETED') then
        raise exception 'SDV-AUD-017 % is kept until the document is erased: % is refused', tg_table_name, tg_op
            using errcode = 'insufficient_privilege';
    end if;
    return old;
end;
$$;
create trigger trg_document_redaction_history_kept
    before delete on document_redaction_history
    for each row execute function sdv_redaction_history_kept();

revoke update, delete, truncate on document_redaction_history from public;

-- Task 0107 item 6: the status a document had before retention claimed it for deletion, so a refused erase can put it
-- back. Null for claims made before this changeset.
alter table documents add column retention_previous_status varchar(40) null;
