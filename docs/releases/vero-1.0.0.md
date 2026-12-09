# Vero 1.0.0 (release candidate 1.0.0-rc.2)

Since 1.0.0-rc.1: the v2 screens and the approved roles (`docs/product/ROLES-AND-ACCESS.md`; tasks 0110 to 0128).

Vero keeps the redacted documents that your other systems send it, and lets the people you choose find, open and, where
allowed, correct them. Every action is recorded. This is the first release: there is nothing to upgrade from.

## What each role can do

| Role | What they do |
|---|---|
| **Business User** | Searches and opens Standard documents. Prints, downloads, redacts, tags or comments only where a Business Admin allows it. |
| **Document Steward** | Opens Standard and Confidential documents; prints and downloads them; redacts (a document on legal hold needs a Business Admin's approval); tags and comments; quarantines; asks for a document's level to be lowered. |
| **Restricted Steward** | Everything a Document Steward does, and opens Highly Confidential documents. Printing or downloading one needs an approval: once, within 24 hours, with a watermark. Quarantines by filter and sees the sealed originals. |
| **Business Admin** | Never sees documents. Decides approvals; places and releases legal holds (a release needs a second Business Admin); sets roles and permissions, search fields, how long documents are kept, reports, the sealed audit report, the licence and notifications. |
| **IT Admin** | Never sees documents. Tests the sign-in, connects sending systems, manages storage, sees problems and checks, makes the diagnostic bundle for support, connects notification channels, and exports licence use. |
| **Platform Operations** | Never sees documents. Health, the audit filter and export, the overview, storage and problems. |

Guides: `docs/guides/business-admin-guide.md`, `docs/guides/it-admin-guide.md`.

## What you need

- Java 21, on Windows or Linux.
- PostgreSQL 16 (what Vero is tested with).
- HashiCorp Vault 1.17 with Transit and AppRole, over https.
- A login system that speaks OpenID Connect over https, with RS256 tokens. The guides cover Keycloak, Okta and Microsoft Entra ID.
- A web server with TLS in front of Vero, and the server's clock kept right (NTP).
- platform-core 1.3.0 (included in Vero).

How to install: `docs/operations/SDV_V1_GA_CLEAN_INSTALL_RUNBOOK.md` and `docs/install/SETUP.md`. Backups and restore:
`docs/operations/SDV_BACKUP_RESTORE_HA_RUNBOOK.md`.

## New since the owner's test (25 to 27 November 2026)

- **Notifications** by e-mail, Teams and Slack. IT connects the channels; each Business Admin chooses the entity's messages
  and who gets them.
- **Approve or decline from the e-mail** (print, download, lowering a document's level): one click opens Vero, one more decides.
- **Sensitive fields** (names, addresses) are stored encrypted, found only by their whole value, and marked "Sensitive".
- **Time zones** are set in Vero: the customer's by IT, an entity's own by its Business Admin.
- **First-entity activation** in the browser: the IT Admin names the first entity and gives the licence file on the first sign-in.
- **The erase log**: after a backup is restored, Vero erases again what was erased since the backup, before it takes work.
- Changing the sign-in and going back to the previous one with the setup command.
- Security fixes from the second independent review.
- Install tested from the package on Linux, as a service, from start to finish.

## Known limits

- **Seats are counted, not limited.** Going over the licence's allowance stops nothing and is reported to Business Admins.
  30 days after the licence ends, Vero takes no new documents; everything else keeps working.
- **Roles are seen at sign-in.** A person goes on a notification list only after signing in with the role, and a removed role
  is noticed at their next sign-in. Someone who hasn't signed in with the role for 30 days (IT can set 7 to 90) shows as
  "Not confirmed" and gets no messages or approval links.
- **E-mail goes to the mail server directly**, not through the outbound settings (proxy, allowed addresses) that Teams and
  Slack use. That comes with platform-core 1.4.0.
- **The sealed audit report proves less than its name suggests** (finding VSEC-14). It shows the report matches the database,
  but someone with the database's owner account could change the audit trail. Keep the database's owner account to a few
  named people, and take its backups off the server. A signed, chained audit trail is planned.

## Upgrading

None: this is the first release.
