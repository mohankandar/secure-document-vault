# Business Admin guide

For the person who sets the rules for documents in Vero. You can search records and read Standard and Confidential
documents, and add tags and notes, but never print, download, redact, change a level or quarantine. You never see a Highly
Confidential document. Your approval and governance pages show the record's identifier, the received date, the page count
and the level.

## Who may do what

People get their roles in your company's sign-in system; Vero only reads them. **Business administration › People &
roles** explains each role.

| | Business User | Document Steward | Restricted Steward | Business Admin | IT Admin | Platform Operations |
|---|---|---|---|---|---|---|
| Open Standard documents | yes | yes | yes | yes (read only) | no | no |
| Open Confidential | yes | yes | yes | yes (read only) | no | no |
| Open Highly Confidential | no (locked) | no (locked) | yes | no (locked) | no | no |
| Print, download | Standard and Confidential, when you allow it | Standard, Confidential | and Highly Confidential with your approval | no | no | no |
| Tag, comment | when you allow it | what they can open | what they can open | yes | no | no |
| Redact | when you allow it | what they can open | what they can open | no | no | no |
| Approve requests, legal holds, reports | no | no | no | yes | no | no |

**Roles & permissions** turns print, download, tags, comments and permanent redaction on or off for Business Users and
Document Stewards. Everything else is fixed, and Restricted Steward is fixed completely.

**Roles never held together.** If a person's groups give both, Vero withholds the conflicting roles and reports it:
Restricted Steward with any admin role; Business Admin with Document Steward or Business User; IT Admin with any role
that opens documents.

## Entities

An entity is a part of your organization with its own records, rules and reports. Your installer sets up the places
(slots). IT activates the first one on the first-start screen; a Business Admin of a slot activates and names each later
one (SETUP.md section 4). A person who works in several entities chooses one after signing in and switches in the account
menu (audited).
Nothing is shared between entities.

## Search fields

IT adds the fields a sending system sends. Under **Search fields** you choose which can be searched, how they match
(exact, starts with, contains) and what a record is called.

**The first identifier field in the order shown is the record's identifier on all admin pages. Put the contract, member,
loan or patient number first.** Otherwise approvals, holds and reports name records by something else.

A record has one set of values: the latest delivery's replace earlier ones; a field a delivery leaves out keeps its value.

**Sensitive fields** (names and addresses by default) are stored encrypted. People find them by the whole value only, in their own field;
searching everywhere and "contains" leave them out, and Vero marks them "Sensitive". In a list or a record they are shown to people who may open the record's documents;
others see the identifier, and the value isn't there at all (nothing is masked). A sensitive identifier is not shown on admin pages. Switch "Sensitive" off before the first document with a
value arrives; afterwards it is locked.

## Keeping documents

The rule under **Keeping documents** says how long Vero keeps documents: forever, or a number of days, months or years
(at most 36,500 days). Where no rule was set, Vero keeps documents forever.

- A new rule applies only to documents received after it starts. Documents already stored keep the rule they came with.
- A daily cleanup deletes documents whose time is over, for good, and records each in the audit. Legal holds and
  quarantine stop it. Each daily run deletes at most 100 documents, so a larger backlog is worked off over several days.

- When the last document of a record is erased, its search field values are erased with it. A legal hold or quarantine keeps both.
- Erased stays erased: after a restored backup Vero erases again, before anyone works, what had been erased since.

## Sensitivity levels

Standard, Confidential, Highly Confidential. A record can have a level too; **the higher of the two counts**. Stewards
raise a level at once with a reason; lowering needs your approval. A locked document shows only its level; trying to open
it is refused and audited.

**Restrictions** shows everything restricted on one page: documents and records above Standard and the level changes of
the last 30 days. It is read only and links to the pages where things change.

## Approvals

Requests wait under **Approvals**, grouped by record, oldest first. Every Business Admin sees the same list.

| Request | From | When you approve |
|---|---|---|
| Print or download a Highly Confidential document | Restricted Steward | One use within 24 hours (your installer can change it) |
| Lower a document's level | Steward | At once. A note says when the record keeps it at its level anyway |
| Lower a whole record's level | Steward | Every document of the record, at once. Decided on its own |
| Redact a document on legal hold | Whoever may redact it | Vero replaces what people see; the original is sealed (see Legal holds). Decided on its own |
| Release a whole quarantine incident | Steward | Its documents are available again. Decided on its own |
| Release a legal hold | Business Admin | The hold ends (see Legal holds). Decided on its own, by someone who neither asked nor placed the hold |

**Printing Highly Confidential.** The printed pages carry the person's name and the time, lightly across the page; so do
pages on screen when someone zooms in far. Vero can't stop a screenshot or a photo of the screen. Every opening, page and
print is in the audit.

Nobody decides their own request. A request nobody decides expires (7 days unless your installer changed it), and the
requester sees it as expired in Vero (no e-mail or message is sent for an expiry). **Decided recently** lists the last 30 days.

## Notifications

**Business administration › Notifications** chooses which of this entity's events people are told about, how often, by
e-mail and to which Teams or Slack channels (IT connects the channels first).

| Event | Who gets it | Usually |
|---|---|---|
| Approval waiting (any request in Approvals) | The entity's Business Admins | Every 4 hours, as one summary |
| Your request was approved, declined | The person who asked, by e-mail only | At once |
| Quarantine incident opened, released | Business Admins | At once |
| Legal hold placed, release asked, released | Business Admins | At once |
| Roles withheld at sign-in | Business Admins | Every hour |
| Retention cleanup could not delete everything | Business Admins | Once a day, 08:00 |
| The licence's events (expiring, grace, use near or over the allowance) | Business Admins | Once a day |

**What a message says:** the event, counts, times and a link into Vero. An e-mail may name the record's identifier (for
example the contract number), never for a Highly Confidential record. Teams and Slack messages never name a record: anyone in
the channel reads them. No message says a title, a name, a file name, a reason or a document's level, so nobody learns from
one that a Highly Confidential document exists.

**Who gets e-mail:** the people on this entity's lists, one list per role. Add a person by the user ID Vero shows for them
(for example in For you) and their address. A requester is told the outcome of a request when they are on one of the
lists. Each person gets their own e-mail; nobody sees another's address. Every change of a list is in the audit, never the
address.

**Only people who hold the role** (task 0100): a list takes a person only once they have signed in to this entity with that
role; ask them to sign in once first. When a sign-in shows the role gone (it was taken away in the login system), Vero takes
them off that role's list at once and the audit says so ("role gone"). An entry marked **Not confirmed** (from before, or
whose person hasn't signed in with the role for 30 days) gets no messages and no approval links: ask them to sign in.

**This entity's time zone:** leave it to follow the customer's, or give the entity its own. Daily summaries, the times in
messages and the reports' days follow it.

The bell in Vero (notices in the app) stays as it is.

### Approve or decline from the e-mail

When IT has switched approval links on, the "Approval waiting" e-mail for a print, a download or lowering one document's
level carries two links, **Approve** and **Decline**. Each Business Admin gets their own e-mail and links, which work only for
them, and only while they still hold the role. The person who asked never gets one.

- A link opens Vero. After sign-in, **Approvals** shows the request at the top, with what the list shows for it, and one
  button. Opening a link decides nothing; the button does, with every check of Approvals (never your own request).
- Someone decided first (in Approvals, or with their link): the page says so and nothing changes. A link that expired, was
  sent to someone else or names a request of another entity (choose that entity first, `SDV-NTF-008`) can't be used; the
  refusal is in the audit (`APPROVAL_LINK_USED`), never the link.
- Lowering a whole record, a redaction on legal hold, the release of a hold or of a quarantine incident are decided in their
  own review in Approvals: their e-mail links there, without Approve or Decline.
- A link e-mail never names the record; Approvals shows it after sign-in.

## Legal holds

Under **Legal holds**, enter the record's identifier and write why. Vero says how many documents the record has and holds
all of them; you don't see which. A held document is never deleted by the daily cleanup. People still open and use it as
before.

**Releasing a hold takes two Business Admins.** **Request release** sends a request with your reason to Approvals; another
Business Admin approves it, and never the one who placed the hold. Holds are released one document at a time. An entity
needs at least two Business Admins for it.

**Redacting a held document needs your approval.** The redacted version then becomes the one people see. The original is
kept sealed: only a Restricted Steward can read it, it can't be printed or downloaded, and you never see it. When the
hold is released, and the document is not also quarantined, the sealed original is destroyed for good and the audit says so. Releasing a hold also lets the cleanup
delete the document if its time is over.

## Quarantine

When documents may have been delivered wrongly or leaked, a Steward quarantines them: one document, or (a Restricted
Steward) everything that matches a filter. Everyone else is told only "temporarily unavailable". Stewards review, correct
and release; one person releases at most 25 documents of an incident one by one in a day, and who started the incident sees
each of them. A Steward who can open none of an incident's documents doesn't see the incident. The exposure list says who opened, read, printed or downloaded before. You decide only the release of a whole
incident, when a Steward asks for it, and see its name, counts, levels and dates, not the reason.

## Reports

Mostly counts: never contents or titles. Daily intake shows each delivery's request ID and its record's primary
identifier; Activity lists its 20 busiest people. Each has a CSV; its export is audited. The first look at an older
Activity period can take a while: Vero counts the days it has not counted yet (up to 92) before it answers.

| Report | What it counts | Longest period |
|---|---|---|
| Daily intake | Deliveries, documents, refusals by sending system | 31 days |
| Sensitivity | Documents by level, attempts to open restricted documents, requests and decisions | 366 days |
| Storage and retention | Space, documents by level, what the cleanup will delete | now |
| Activity | Openings, prints, downloads by role and level, busiest people, approvals | 92 days |

Redactions of held documents are not in the Sensitivity report; find them in For you › Decided recently and in the
sealed audit report.

## The sealed audit report

**Audit report** makes a sealed copy of the audit for a period (whole days in UTC, at most 10,000 events) to hand to an
auditor: a CSV for machines and a PDF for people. It has document IDs and record numbers only. Nobody can change or remove
a generated report in Vero. The page lists the newest 200 reports; older ones are kept but not listed.

**To verify one:** on the same page, choose the CSV file you were given, or enter the fingerprint printed on the PDF. The
fingerprint is worked out on your computer; the file is not sent. Any change to the file makes it fail. "Sealed" means
the file equals what Vero recorded.

## When something is refused

The screen says what happened and ends with a code. The usual ones:

| Code | What to do |
|---|---|
| SDV-APR-006 | Your own request: ask another Business Admin |
| SDV-APR-008 | Already decided or expired: reload |
| SDV-APR-011, SDV-APR-017 | It no longer applies because something changed: decline it |
| SDV-HLD-005 | The document is on hold already |
| SDV-HLD-012 | You placed this hold: another Business Admin approves its release |
| SDV-HLD-008 | The hold was released already: reload |
| SDV-HLD-013 | That page of the list of holds isn't known any more: go back to the first page |
| SDV-AUT-010 | Choose an entity |
| SDV-SYS-018 | Vero is busy: wait a few seconds and try again |

Anything else: give the code and the reference to support. All codes: [error-codes.md](../api/error-codes.md).

## Licence

**Business administration, Licence** shows what your licence allows until when, and how much of it this entity uses this month.
Going over an allowance stops nothing. 30 days after the licence ended, Vero takes no new documents; viewing, printing, redaction,
holds and reports go on. Ask your account manager for the renewal; IT stores it, without a restart.
