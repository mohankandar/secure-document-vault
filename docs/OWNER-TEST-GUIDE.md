# Trying Vero yourself (v2)

For the owner. Everything runs on the MacBook, with made-up data. Nothing you do can harm real documents.

## Start and stop

In Terminal:

```
cd ~/dev/sdv/secure-document-vault
git checkout staging
git pull
pwsh ./Start-SDV-OwnerTest.ps1
```

- **What it starts.** It builds and starts what is checked out. `staging` has every finished task, waiting for your test; `main` has only what you approved (task 0135).
- **How long it takes.** The first start after new code takes a few minutes, because it builds first. After that it takes about half a minute.
- **What it doesn't do.** It deletes nothing and never makes or resets a container.
- **Sealed Vault.** If Vault is sealed, it stops and says so (see "After a restart").
- **When it is ready.** Open **http://localhost:5183/** when it says so. Running the same command again answers "already running".

**Stop:** `pwsh ./Stop-SDV-OwnerTest.ps1`. Your data stays.

**After a restart of the Mac:**
1. Start Docker Desktop.
2. Unseal Vault (it asks for your key): `docker exec -it -e VAULT_ADDR=http://127.0.0.1:8200 sdv-vault vault operator unseal`
3. Run `pwsh ./Start-SDV-OwnerTest.ps1`. It starts the other containers itself. More in `docs/development/MAC-SETUP.md`.

**The test people** were made once with `pwsh ./Set-SDV-DevKeycloak.ps1`. If the start script warns that a test person is missing, run that again; it asks for the Keycloak admin.

## Signing in

Names and passwords are in `~/dev/sdv/dev-test-users.properties` (only you can open it). To be two people at once, use a normal and a private browser window. Sign out from the account menu, top right. The account button names you, your organisation and your role.

| Test person | Role | What they see |
|---|---|---|
| `vero-test-business-user` | Business user | Records. For you only where Business users may redact (then it holds their own requests and their answers). |
| `vero-test-document-steward` | Document steward | For you, Records, Quarantine |
| `vero-test-restricted-steward` | Restricted steward | For you, Records, Quarantine; may open Highly Confidential documents |
| `vero-test-business-admin` | Business admin | For you (approvals), Admin. Never a document, title or file name |
| `vero-test-business-admin-2` | Business admin | The second opinion (releasing a hold someone else placed) |
| `vero-test-it-admin` | IT admin | IT: Status, Sending systems, Storage, Sign-in, Notifications, Audit reports, About |
| `vero-test-platform-operations` | Platform operations | Operations, only inside a support session that an IT admin grants |
| `vero-test-no-group` | none | Vero refuses the sign-in (`SDV-AUT-005`) |

## Writing down what you find

One line per finding in **`~/dev/sdv/queue/OWNER-TEST-NOTES.md`** (make the file if it isn't there). For example:

```
- 2026-12-09 · Business user · Records, iPad portrait · "Clear" covers the last filter chip · expected: it sits beside it
```

Give the person, the screen and the size (Mac, or iPad portrait or landscape), what happened, and what you expected. If an error shows a reference (it starts with `R-`), add it. Please never write a password.

## On the iPad

The iPad **can't** open this test Vero over the network as it is set up:
- the screens answer only on the Mac itself (127.0.0.1);
- the sign-in page lives at `localhost:8181`, which on the iPad would mean the iPad.

Opening them to the network would be a security change, so it isn't done here; ask for it as a task if you want it.

To see the iPad layout, use Safari on the Mac:
1. In Safari's settings, switch on "Show features for web developers".
2. Choose Develop › Enter Responsive Design Mode.
3. Pick an iPad, or type 820 × 1180 (portrait) or 1180 × 820 (landscape).

What changes on iPad sizes:
- below 1024 px the Records list is rows instead of a table;
- below 900 px side panels become sheets from the bottom;
- on touch, controls are at least 44 px.

The screen tour also takes every v2 state at both iPad sizes, in light and dark (review folders under `~/dev/sdv/queue/design/vero-v2/review/`).

---

## Records (Business user, stewards)

| Try | What should happen |
|---|---|
| Type a contract number, such as `100000000001` | A live list opens under the box after two characters: the record, a "search in one field" row per field, and "Search everywhere". Enter or Search runs it |
| Search, then the filter chips under the box | Each field is a chip (exact, or "whole name" with a lock for private fields). Clear takes them all off |
| **All filters** | A wide panel (a full-height sheet on iPad) with every field, dates and Missing documents |
| Search part of a name, such as `Pat` | Names are private: they are found only by the **whole** name in their own field, never by a part |
| Click a row's **Record details** | The record panel opens on the right (a sheet on iPad), with its identifiers and documents |
| **Recently viewed** and **Needs attention** on the start page | Your own recent records; deliveries still missing documents |
| A record with a lock next to its number | Its Highly Confidential documents are locked for anyone who may not open them; no title or content shows |

## Viewer (open documents)

| Try | What should happen |
|---|---|
| Open documents from a record | The pages show. Back returns to Records; the title button switches document |
| Zoom in and out, page through, and use the arrow keys on the pages | The pages zoom and scroll; on iPad, pinch zooms the document, not the app |
| The side tabs: **Details, Comments, Tags, Activity** (stewards also have **Requests**) | Each one opens in the side panel. Tabs that don't fit scroll sideways and fade at the end |
| Comment and tag (stewards) | They stay after a reload |
| Print or Download | Only where the Business admin allows it, and never for Highly Confidential without an approval |
| **Redact** (steward): draw a box, write a reason, confirm | The text under the box is gone for good. Use a document you don't mind changing |
| **Let IT look** (from an open document) | You let an IT admin see this one document for 15, 30 or 60 minutes, read only |

## For you

| Try | What should happen |
|---|---|
| **Business admin:** approve one request, decline another with a reason | They leave the list; the asker sees the answer and the reason. Nobody can approve their own request |
| **Restricted steward:** Request print or download of a Highly Confidential document, with a reason | "Request sent". Once the admin approves it, it can be used once, within 24 hours |
| **Steward or Business user:** look at your requests after a decision | The answer shows as an update. Mark it as read: it is read on every device and browser of yours, and nobody else's changes |
| A level change ("Highly Confidential → Confidential") | The chip shows the whole change |

## Quarantine (stewards)

| Try | What should happen |
|---|---|
| Quarantine one document as delivered wrongly | Everybody else sees "temporarily unavailable" |
| Quarantine everything that matches a filter | The incident is listed with counts; people who can't see a document learn nothing about it |
| Release it again | It comes back. Incidents are never deleted; released ones stay under Released |

## Admin (Business admin)

The tabs come in three groups: Access, Records rules and Oversight. If asked, choose **Acme Lending**.

| Try | What should happen |
|---|---|
| **Roles and permissions:** allow Business users to print | After they sign in again, they have Print on Standard documents |
| **Notifications** | The entity's business events, the chat channels by name, and the per-role lists |
| **Search fields** | "Sensitive" is locked where values exist already |
| **Keeping documents**, **Restrictions** | The rules, in words |
| **Legal holds:** hold a record with a reason, then Request release | All its documents are held. Release waits for the second Business admin (`vero-test-business-admin-2`) |
| **Decisions made**, **Reports**, **Audit reports** | Counts and rules only. An export is in the audit, and an audit report can be checked again (Verify) |
| **Licence** | The demo licence, its state and its dates |

## IT (IT admin)

| Try | What should happen |
|---|---|
| **Status** | Tiles for Storage, Sending systems, Sign-in and Problems. Below them: Problems (could not store, stuck, missing documents), unidentified intake attempts, and **Checks** (each with its state; when one isn't working, why and what to do, in Vero's words with its code). Then Download diagnostic bundle, and the access granted to you and to support |
| **Sending systems** | The demo systems; one is paused. Pause and start one |
| **Storage** | The volumes with their free space. Adding one in a folder that isn't allowed is refused, and nothing is made |
| **Sign-in:** Test sign-in | It says what it checked and whether it works. Nothing changes |
| **Notifications** | Channels by where their secret is kept, never the secret. A failed delivery says why in words, with its code |
| **Grant support a session** (on Status) | Platform operations can see the technical side of this entity for the time you choose |

## Operations (Platform operations)

First, as the IT admin, grant support a session (IT › Status). Without one, Operations says that no support session is open.

| Try | What should happen |
|---|---|
| **Overview, Problems, Storage** | Counts that fit the demo data; read only |
| **Health** | Vero, the database, the key service and storage, each with its state, response time and when it was last checked. Below: automatic cleanup |
| **Checks** | The same checks as IT's Status, with the diagnostic bundle |
| **Audit log:** filter by person or kind, export | Who did what and when, never a document's content. Your export is listed too |
| **End session** (the bar on top) | Operations closes again |
| Seal nothing and stop nothing on purpose | To see a failure, ask first: sealing Vault stops every document until you unseal it |

## Not built yet: please don't test

- Notifications actually **sent** by e-mail, Teams or Slack (the settings are there, sending is not set up locally).
- **Approving from a message:** approving is done inside Vero only.
