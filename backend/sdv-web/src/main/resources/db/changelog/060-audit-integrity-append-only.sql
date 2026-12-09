-- Task 0133: the seals and the keys are append-only like the audit itself (037's function): UPDATE, DELETE and
-- TRUNCATE are refused for everyone, and every role but the tables' owner keeps SELECT and INSERT only.
do $$
declare
    r record;
begin
    create trigger trg_audit_seals_append_only before update or delete on audit_seals
        for each row execute function sdv_refuse_append_only_change();
    create trigger trg_audit_seals_no_truncate before truncate on audit_seals
        for each statement execute function sdv_refuse_append_only_change();
    create trigger trg_audit_seal_keys_append_only before update or delete on audit_seal_keys
        for each row execute function sdv_refuse_append_only_change();
    create trigger trg_audit_seal_keys_no_truncate before truncate on audit_seal_keys
        for each statement execute function sdv_refuse_append_only_change();
    revoke update, delete, truncate on audit_seals, audit_seal_keys from public;
    for r in
        select distinct g.grantee, g.table_name
        from information_schema.role_table_grants g
        join pg_tables t on t.tablename = g.table_name and t.schemaname = g.table_schema
        where g.table_schema = current_schema()
          and g.table_name in ('audit_seals', 'audit_seal_keys')
          and g.privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
          and g.grantee <> t.tableowner
          and g.grantee <> 'PUBLIC'
    loop
        execute format('revoke update, delete, truncate on %I from %I', r.table_name, r.grantee);
    end loop;
end;
$$;
