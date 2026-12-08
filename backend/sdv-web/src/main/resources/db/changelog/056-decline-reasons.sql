-- Task 0114b (Q-11, answered A on 2026-12-08; SPEC §6 "Decline asks a reason (3-500 characters, the requester is
-- told)"): a Business Admin's decline keeps its reason, for the requester to read on their own request (and, for a
-- whole-incident release, in the incident). Additive: nullable columns, no data changed. Declines made before this
-- changeset have none. The audit records only that a reason was given, never its text.
alter table access_requests add column decline_reason varchar(500) null;
alter table access_requests add constraint ck_access_requests_decline_reason check (
    decline_reason is null
    or (status = 'DECLINED' and char_length(btrim(decline_reason)) between 3 and 500 and decline_reason = btrim(decline_reason)));

alter table quarantine_release_requests add column decline_reason varchar(500) null;
alter table quarantine_release_requests add constraint ck_quarantine_release_requests_decline_reason check (
    decline_reason is null
    or (status = 'DECLINED' and char_length(btrim(decline_reason)) between 3 and 500 and decline_reason = btrim(decline_reason)));
