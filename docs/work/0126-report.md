# 0126 report: words chosen by code for server sentences (backlog 5, Q-14)

Branch `feat/v2-coded-words` from `release/vero-v2`. Run 2026-12-09, 00:30 to 01:10 New York. Vault was not touched.

## 1. Codes and values from the server, words on the screen: done
- **Checks** (`GET /api/v1/operations/checks`, IT › Status and Operations › Checks):
  - Each check that isn't working sends its `code` and its `values` (for example `{"count":"4"}`), never a cause or fix sentence. A working check sends `values: null`.
  - platform-core keeps only the filled sentence of a check, so the server reads the values back from it with the code's own template (`SentenceValues`, new). A sentence that doesn't follow its template gives no values at all, never half of them.
  - A value that platform-core hides in its own sentence stays hidden (the key service's address reads `[removed]`).
  - The screen picks the words by code (`checkWords.ts`: `CHECK_WORDS`, `checkSentences`, `fillValues`). A value it wasn't given reads "(not known)", and a code without words says "Vero has no words for this code yet."
- **Notification destinations** (`GET /api/v1/admin/notifications/it`): a destination's last failure is its `code` only, and the module's `reason` sentence is no longer in the answer. Notifications (IT) says why in its own words, by code and channel (`notificationWords.ts`: `DESTINATION_FAILURE_WORDS`, `destinationFailureWords`), followed by the code.
- **CSV and exports:** no CSV or export of Vero shows these sentences. The diagnostic bundle's `checks.txt` is written by platform-core, for support, and still has its sentences. Asked as **Q-24**, recommending to leave it as it is; I carried on with that, so the bundle is unchanged.

## 2. Tests that fail on a sentence or a missing word: done
- **`CodedWordsTest`** (new, backend, 6 tests):
  - The checks answer, built from a real `DependencyStatus`, has no `cause` or `fix` field. It holds no filled sentence, and not even a template's fixed words between the values.
  - Neither answer has a field for a sentence: `Check` is `name, group, state, code, values, checkedAt`; `Destination` is `id, channel, secretPath, state, code, lastAttempt`.
  - Every code of `VeroCheckCode` and platform-core's `MonitoringCode` has words in `checkWords.ts` that name the same values as the code's own template. The test also fails on words for a code that nothing sends.
  - Every notification `FailureCode` has words in `notificationWords.ts`, naming no value but `{channel}`.
  - For every check code, the library's filled sentence gives back the values it was filled with.
  - A sentence that doesn't follow its template gives no values.
- **Proof that the test catches a gap:** I removed the words of `MON_DISK_FULL` and renamed `{sqlState}` in another code's words. The test failed ("MON_DB_UNREACHABLE: the words name other values than the code's"). Then I put the file back.
- **Frontend:**
  - `checkWords.test.ts`: values filled, "(not known)", an unknown code, and one entry a line, as the backend test reads them.
  - `notificationWords.test.ts`: words by code and channel ("The e-mail secret…" inside a sentence, "Teams did not answer…" at its start), an unknown code, and no placeholder left but `{channel}`.
- **Tour:** `checksChecks` asserts that every check in the answer has exactly the fields `checkedAt, code, group, name, state, values`.

## 3. Old sentence → code → words
The meaning is kept. The words now say "Vero" where the library said "the app", and point to "the install guide" where the library named its own docs file.

### Checks
| Code (sent with its values) | Old cause sentence (server) | Screen words now | Old fix | Screen fix now |
|---|---|---|---|---|
| `SDV-SYS-001` | The database is older than this Vero version. | same | Run the schema step of this version, then start Vero again. | same |
| `SDV-SYS-002` | The database is newer than this Vero version. | same | Start the Vero version the database was updated for. | same |
| `SDV-SYS-014` | The database can't be reached. | same | Check that the database runs and can be reached from this server. Vero goes on by itself. | same |
| `SDV-SYS-018` | Requests answered busy in the last hour: {count}. | same | If it keeps happening, raise SDV_DB_POOL_MAX within the database's own limit, or spread the load. | same |
| `SDV-AUT-004` | The login system's keys at {host} can't be fetched ({reason}). | same | Check that the login system runs and can be reached from this server. Vero goes on by itself. | same |
| `SDV-STO-009` | Storage volumes nearly full: {warning}. Full or not usable: {stopped}. Active: {active}. | same | IT frees space, adds a volume or makes the folder reachable (IT, Storage). | same |
| `SDV-SYS-020` | Intake requests in the last hour that no sending system could be found for: {count}. | same | See Problems, Unidentified intake attempts: check the sending system's sign-in, or who is calling. | same |
| `SDV-ERS-001` | The erase log stops all work ({code}). | same | Runbook, Restore and Erase log. After a restore: run the erase replay. | same |
| `SDV-ERS-003` | Entry {seq} of the erase log can't be finished ({code}): {kind}, {record}. Nothing after it is erased. | same | Fix what the code says (a folder or share, or its rights). The next erasure or cleanup goes on by itself. | same |
| `SDV-KEY-001` | The key service does not work or isn't set up ({state}). | same | Check the key service: reachable, unsealed, and Vero's login accepted. | same |
| `MON_WORKING` | The check got the answer it expects. | same | Nothing to do. | same |
| `MON_CHECK_FAILED` | The check {check} could not run: {error}. | same | Look up the check in docs/install/monitoring.md; the log line with the same time has more. If the check is the app's own, its owner fixes it. | Look up the check in the monitoring install guide; the log line with the same time has more. |
| `MON_CHECK_TIMEOUT` | The check {check} did not answer within {timeout}. | same | Check the dependency is reachable from this server and not overloaded; a check that hangs counts as down. | Check that what it checks can be reached from this server and isn't overloaded; a check that hangs counts as not working. |
| `MON_DB_UNREACHABLE` | The database {database} cannot be reached (SQL state {sqlState}). | The database {database} can't be reached (SQL state {sqlState}). | Check the database is running, its address and port in the app's DataSource settings, and the firewall between them. | Check that the database runs, its address and port in Vero's database settings, and the firewall between them. |
| `MON_DB_LOGIN_REFUSED` | The database {database} refused the app's login (SQL state {sqlState}). | The database {database} refused Vero's login (SQL state {sqlState}). | Check the app's database user and its password (in the secret store) and that the user may connect. | Check Vero's database user and its password (in the secret store), and that the user may connect. |
| `MON_DB_USER_TOO_POWERFUL` | The app's database user on {database} owns the platform tables or may create objects in their schema ({reason}); the app needs data rights only. | Vero's database user on {database} owns the tables or may create objects in their schema ({reason}); Vero needs data rights only. | Run the schema steps as the schema owner and give the app a login with SELECT, INSERT, UPDATE and DELETE only, as each install guide says; then the warning goes. | Run the schema steps as the schema owner and give Vero a login with SELECT, INSERT, UPDATE and DELETE only, as the install guide says; then the warning goes. |
| `MON_KEY_SERVICE_DOWN` | The key service {keyService} does not answer as expected. | The key service {keyService} doesn't answer as expected. | Check the key service (Vault) is reachable, unsealed and the app's login valid (docs/install/crypto.md). | Check that the key service (Vault) can be reached, is unsealed, and that Vero's login is valid. |
| `MON_SECRET_MISSING` | The secret {secretRef} is not in the secret store. | same | Create the secret under that name in the secret store, or correct the name in the app's settings. | Create the secret under that name in the secret store, or correct the name in Vero's settings. |
| `MON_SECRET_UNAVAILABLE` | The secret store could not be read for {secretRef}. | same | Check the secret store is reachable and the app's account may read the secret. | Check that the secret store can be reached and that Vero's account may read the secret. |
| `MON_LOGIN_NO_CONNECTION` | There is no active login connection for {product}: nobody can sign in through it. | same | Run the setup command, or activate a validated login connection on the IT Admin's screen. | Run the setup command, or activate a checked login connection on the IT Admin's screen. |
| `MON_LICENCE_NOT_STARTED` | The licence starts on {startsOn}; it is not valid yet. | The licence starts on {startsOn}; it isn't valid yet. | Wait for the start date, or store a licence that has started (licence command). | same |
| `MON_LICENCE_EXPIRING` | The licence ends on {expiresOn}, in {days} days. | same | Ask your account manager for the renewed licence and store it with the licence command before that date. | same |
| `MON_LICENCE_IN_GRACE` | The licence ended on {expiresOn}; {days} days of grace are left. | same | Store the renewed licence now with the licence command; after the grace period new work is no longer taken in. | Store the renewed licence now with the licence command; after the grace period no new work is taken in. |
| `MON_LICENCE_EXPIRED` | The licence ended on {expiresOn} and its grace period is over. | same | Store a renewed licence with the licence command; ask your account manager for one. | same |
| `MON_CHANNEL_SETTINGS_INCOMPLETE` | The {channel} channel is missing the setting {setting}. | same | Complete the channel's settings in the install config or the notification settings. | same |
| `MON_CHANNEL_ADDRESS_INVALID` | The {channel} channel's address {address} is not a usable https address. | same | Copy the channel's webhook address again from Teams or Slack. | same |
| `MON_CHANNEL_UNREACHABLE` | The {channel} channel's server {address} cannot be reached from this server. | The {channel} channel's server {address} can't be reached from this server. | Check the server's address and port, and the firewall and proxy between them. Nothing was sent. | same |
| `MON_PATH_MISSING` | The folder {path} ({location}) does not exist. | same | Create the folder, or correct its path in the app's settings; check a share is mounted. | Create the folder, or correct its path in Vero's settings; check that a share is mounted. |
| `MON_PATH_NOT_READABLE` | The app's service account may not read the folder {path} ({location}). | Vero's service account may not read the folder {path} ({location}). | Give the app's service account read rights on the folder. | Give Vero's service account read rights on the folder. |
| `MON_PATH_NOT_WRITABLE` | The app's service account may not write to the folder {path} ({location}). | Vero's service account may not write to the folder {path} ({location}). | Give the app's service account write rights on the folder. | Give Vero's service account write rights on the folder. |
| `MON_DISK_ALMOST_FULL` | The disk of {path} ({location}) is {used}% full (warning at {warnAt}%). | same | Free space on the disk, or move the folder to a larger one, before it is full. | same |
| `MON_DISK_FULL` | The disk of {path} ({location}) is {used}% full (down at {downAt}%). | The disk of {path} ({location}) is {used}% full (not working at {downAt}%). | Free space on the disk now, or move the folder to a larger one. | same |
| `MON_HTTP_ADDRESS_INVALID` | The address of {service} is not an absolute http(s) address: {address}. | The address of {service} is not a full http(s) address: {address}. | Correct the service's address in the app's settings. | Correct the service's address in Vero's settings. |
| `MON_HTTP_UNREACHABLE` | The service {service} at {address} cannot be reached. | The service {service} at {address} can't be reached. | Check the service is running, its address, and the firewall between this server and it. | Check that the service runs, its address, and the firewall between this server and it. |
| `MON_HTTP_TIMEOUT` | The service {service} at {address} did not answer within {timeout}. | same | Check the service is not overloaded; restart it if it hangs. | Check that the service isn't overloaded; restart it if it hangs. |
| `MON_HTTP_UNEXPECTED_ANSWER` | The service {service} answered {status} at {address}; {expected} was expected. | same | Check the service's health path and its own log; restart it if it reports a fault. | same |
| `MON_BUNDLE_TOO_LARGE` | The diagnostic bundle would be larger than {limit}; the last entries were left out. | same | Send the bundle as it is; ask support whether a larger one is needed. | same |

### Notification destinations
| Code (sent alone) | Old reason (server) | Screen words now |
|---|---|---|
| `MAIL_SERVER_UNREACHABLE` | Mail server could not be reached | The mail server could not be reached. |
| `MAIL_TIMEOUT` | Mail server did not answer in time | The mail server did not answer in time. |
| `MAIL_TLS_FAILED` | Secure connection (TLS) to the mail server failed | The secure connection (TLS) to the mail server failed. |
| `MAIL_LOGIN_REFUSED` | Mail server refused the login | The mail server refused the login. |
| `MAIL_RECIPIENT_REFUSED` | Mail server refused a recipient address | The mail server refused a recipient address. |
| `MAIL_TEMPORARILY_REFUSED` | Mail server refused the message for now | The mail server refused the message for now. |
| `MAIL_MESSAGE_REJECTED` | Mail server rejected the message | The mail server rejected the message. |
| `MAIL_OAUTH_TOKEN_UNREACHABLE` | Microsoft sign-in (token endpoint) could not be reached or had a temporary fault | Microsoft sign-in (the token endpoint) could not be reached or had a temporary fault. |
| `MAIL_OAUTH_CREDENTIAL_REFUSED` | Microsoft refused the app credential (wrong or expired client secret or certificate) | Microsoft refused the app credential (a wrong or expired client secret or certificate). |
| `MAIL_OAUTH_APP_UNKNOWN` | Microsoft does not know the directory (tenant) ID or the application (client) ID | Microsoft doesn't know the directory (tenant) ID or the application (client) ID. |
| `MAIL_OAUTH_CREDENTIAL_INVALID` | The app credential in the secret store is not a usable certificate with its private key | The app credential in the secret store is not a usable certificate with its private key. |
| `MAIL_OAUTH_TOKEN_REFUSED` | Microsoft refused to issue a token for sending mail | Microsoft refused to issue a token for sending mail. |
| `MAIL_OAUTH_UNEXPECTED_REPLY` | Microsoft sign-in replied in an unexpected way | Microsoft sign-in replied in an unexpected way. |
| `MAIL_OUTBOUND_REFUSED` | The outbound settings refused the call to Microsoft sign-in (address blocked, proxy sign-in refused or TLS failed) | The outbound settings refused the call to Microsoft sign-in (address blocked, proxy sign-in refused or TLS failed). |
| `MAIL_OAUTH_SEND_AS_NOT_ALLOWED` | The app is not allowed to send as the sender mailbox (Exchange permission missing) | The app may not send as the sender mailbox (the Exchange permission is missing). |
| `MAIL_SMTP_AUTH_DISABLED` | SMTP AUTH is disabled for the sender mailbox | SMTP AUTH is switched off for the sender mailbox. |
| `WEBHOOK_ADDRESS_INVALID` | {channel} webhook address no longer valid | The {channel} webhook address is no longer valid. |
| `WEBHOOK_REJECTED` | {channel} refused the webhook request (not authorised) | {channel} refused the webhook request (not authorised). |
| `WEBHOOK_PAYLOAD_REJECTED` | {channel} rejected the message format | {channel} rejected the message format. |
| `WEBHOOK_RATE_LIMITED` | {channel} asked to slow down (rate limit) | {channel} asked to slow down (rate limit). |
| `WEBHOOK_TIMEOUT` | {channel} did not answer in time | {channel} did not answer in time. |
| `WEBHOOK_UNREACHABLE` | {channel} could not be reached | {channel} could not be reached. |
| `WEBHOOK_SERVER_ERROR` | {channel} had a temporary fault | {channel} had a temporary fault. |
| `WEBHOOK_UNEXPECTED_REPLY` | {channel} replied in an unexpected way | {channel} replied in an unexpected way. |
| `WEBHOOK_CONNECTOR_RETIRED` | The address is a retired Office 365 connector; use a Teams Workflows webhook | The address is a retired Office 365 connector; use a Teams Workflows webhook. |
| `WEBHOOK_ADDRESS_NOT_SECURE` | {channel} webhook address must use https | The {channel} webhook address must use https. |
| `WEBHOOK_OUTBOUND_REFUSED` | The outbound settings refused the call to {channel} (address blocked, proxy sign-in refused or TLS failed) | The outbound settings refused the call to {channel} (address blocked, proxy sign-in refused or TLS failed). |
| `DESTINATION_NOT_CONFIGURED` | No {channel} server or webhook is configured for the destination | No {channel} server or webhook is set up for the destination. |
| `SECRET_NOT_FOUND` | The {channel} secret is not in the secret store | The {channel} secret is not in the secret store. |
| `SECRET_UNAVAILABLE` | The secret store could not be reached | The secret store could not be reached. |
| `DESTINATION_NOT_CONNECTED` | The destination is no longer connected for the tenant | The destination is no longer connected for this entity. |
| `CHANNEL_NOT_AVAILABLE` | No sender is installed for {channel} | No sender is installed for {channel}. |
| `NO_RECIPIENTS` | No one holds the recipient roles | No one holds the recipient roles. |
| `RECIPIENTS_UNAVAILABLE` | The holders of the recipient roles could not be looked up | The holders of the recipient roles could not be looked up. |
| `SENDER_FAILED` | The {channel} sender stopped with an unexpected fault | The {channel} sender stopped with an unexpected fault. |
| `ACTION_REQUEST_CLOSED` | The request was decided or expired before the message went out | The request was decided or expired before the message went out. |
| `ACTION_LINKS_NOT_AVAILABLE` | No maker of approval links is installed | No maker of approval links is installed. |
| `ACTION_KEY_NOT_FOUND` | The approval link key is not in the secret store | The approval link key is not in the secret store. |
| `ACTION_KEY_INVALID` | The approval link key in the secret store is too short (at least 32 characters) | The approval link key in the secret store is too short (at least 32 characters). |

## Shots
2 shots are in `~/dev/sdv/queue/design/vero-v2/review/0126/`:
- `desktop-it-status-checks.png`: the live Database check ("Having problems", `MON_DB_USER_TOO_POWERFUL`), in the screen's words with the server's values;
- `desktop-it-notifications.png`.

## Tests
- `pwsh ./Build-SDV-All.ps1`: BUILD SUCCESS, with 1056 backend tests run, 0 failures, 0 errors and 72 skipped.
- `CodedWordsTest` 6 and `VeroMonitoringTest` 8: passed.
- `npm test`: 44 files and 412 tests passed.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`: 489 files mapped, 0 left out.
- Tour: desktop, one worker, under `nice -n 10`, 60 s apart. Both passed:
  - "Platform Operations Administrator screens";
  - "IT Administrator screens".
- No changeset, so no schema upgrade check.

## Maps
- `OPERATIONS-MAP.md`: the checks row, a new rule, `CodedWordsTest`, `SentenceValues.java`.
- `NOTIFICATIONS-MAP.md`: the channels row, a new rule, the test.
- `API-MAP.md`: the checks row and the IT notifications row.
- `SCREENS-MAP.md`: Checks and Notifications (IT). The open point "NotificationsIt.tsx shows the server's `reason` text" is gone, now fixed.

## Commands run (from the repository root)
- `cd backend; mvn -q -pl sdv-web -am test -Dtest=CodedWordsTest,VeroMonitoringTest -Dsurefire.failIfNoSpecifiedTests=false`
- `pwsh ./Build-SDV-All.ps1`
- `pwsh ./Start-SDV-Local.ps1 '-WithVault:$false'`, then `pwsh ./Stop-SDV-Local.ps1`
- In `frontend/sdv-ui`:
  - `npm test`, `npm run typecheck`, `npm run build`;
  - `nice -n 10 npx playwright test e2e/sdv-screen-tour.spec.ts --project=desktop-chromium --workers=1 -g "Platform Operations Administrator screens"`;
  - `… -g "IT Administrator screens"`.
- `pwsh ./scripts/Test-SDV-MapCoverage.ps1`

0126 done
