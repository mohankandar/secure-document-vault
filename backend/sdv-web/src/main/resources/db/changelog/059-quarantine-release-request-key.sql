-- Task 0131 (#62): a document released through an approved request names that request. quarantine_incidents had this
-- key since 039; quarantined_documents did not, so its release_request_id could name a request that isn't there.
-- Nothing in Vero deletes a release request, so every existing value names one; no row changes.
alter table quarantined_documents add constraint fk_quarantined_documents_release_request
    foreign key (release_request_id) references quarantine_release_requests (request_id);
