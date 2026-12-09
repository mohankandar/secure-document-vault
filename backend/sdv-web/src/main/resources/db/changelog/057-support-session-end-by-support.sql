-- Task 0118 (Q-17, answered A on 2026-12-08): Platform Operations may end its own support session early (Q-14 B), and
-- the stored record must say so. The check of changeset 055 allowed only ENDED_BY_IT and EXPIRED; this one also allows
-- ENDED_BY_SUPPORT. Additive: the allowed values only grow, no data changed. 055 wrote the check without a name, so
-- PostgreSQL named it support_sessions_end_reason_check; it is replaced by a named one.
alter table support_sessions drop constraint support_sessions_end_reason_check;
alter table support_sessions add constraint ck_support_session_end_reason check (
    end_reason in ('ENDED_BY_IT', 'ENDED_BY_SUPPORT', 'EXPIRED'));
