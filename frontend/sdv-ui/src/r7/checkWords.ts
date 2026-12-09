import { PRODUCT_NAME } from './brand'

// Task 0074: the checks' names in words. A check Vero doesn't name here keeps the server's name.
const NAMES: Record<string, string> = {
  database: 'Database', 'vero-schema': 'Database version', busy: 'Free database connections', storage: 'Storage', 'intake-attempts': 'Unidentified intake attempts',
  'key-service': 'Key service', 'sign-in-keys': 'Sign-in keys', 'login-system': 'Login system', licence: 'Licence',
  'audit-integrity': 'Audit integrity',
}
export const checkName = (name: string) => NAMES[name] ?? name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const CHECK_STATE: Record<string, { word: string; dot: string }> = {
  WORKING: { word: 'Working', dot: 'g' }, HAVING_PROBLEMS: { word: 'Having problems', dot: 'y' }, DOWN: { word: 'Not working', dot: 'r' },
}

// Task 0126: why a check isn't working and what to do, picked here by the check's code. The server sends only the
// code and its values ({count}, {path}, ...), never a sentence. One code a line: a backend test
// (CodedWordsTest) reads this table and fails when a code of Vero's or platform-core's checks has no words here,
// or when the words name other values than the code's own.
export const CHECK_WORDS: Record<string, { cause: string; fix: string }> = {
  'SDV-SYS-001': { cause: `The database is older than this ${PRODUCT_NAME} version.`, fix: `Run the schema step of this version, then start ${PRODUCT_NAME} again.` },
  'SDV-SYS-002': { cause: `The database is newer than this ${PRODUCT_NAME} version.`, fix: `Start the ${PRODUCT_NAME} version the database was updated for.` },
  'SDV-SYS-014': { cause: `The database can’t be reached.`, fix: `Check that the database runs and can be reached from this server. ${PRODUCT_NAME} goes on by itself.` },
  'SDV-SYS-018': { cause: `Requests answered busy in the last hour: {count}.`, fix: `If it keeps happening, raise SDV_DB_POOL_MAX within the database’s own limit, or spread the load.` },
  'SDV-AUT-004': { cause: `The login system’s keys at {host} can’t be fetched ({reason}).`, fix: `Check that the login system runs and can be reached from this server. ${PRODUCT_NAME} goes on by itself.` },
  'SDV-STO-009': { cause: `Storage volumes nearly full: {warning}. Full or not usable: {stopped}. Active: {active}.`, fix: `IT frees space, adds a volume or makes the folder reachable (IT, Storage).` },
  'SDV-SYS-020': { cause: `Intake requests in the last hour that no sending system could be found for: {count}.`, fix: `See Problems, Unidentified intake attempts: check the sending system’s sign-in, or who is calling.` },
  'SDV-ERS-001': { cause: `The erase log stops all work ({code}).`, fix: `Runbook, Restore and Erase log. After a restore: run the erase replay.` },
  'SDV-ERS-003': { cause: `Entry {seq} of the erase log can’t be finished ({code}): {kind}, {record}. Nothing after it is erased.`, fix: `Fix what the code says (a folder or share, or its rights). The next erasure or cleanup goes on by itself.` },
  'SDV-AUD-018': { cause: `The audit check found {count} problem(s): {kinds}.`, fix: `Change nothing in the database. If a database backup was restored, acknowledge the finding below with the reason; otherwise treat it as a security incident.` },
  'SDV-AUD-022': { cause: `The audit is only partly guarded: anchors {anchors}, key service {keyed}.`, fix: `Set SDV_AUDIT_ANCHOR_FOLDER (install guide) and run with the key service, then start ${PRODUCT_NAME} again.` },
  'SDV-KEY-001': { cause: `The key service does not work or isn’t set up ({state}).`, fix: `Check the key service: reachable, unsealed, and ${PRODUCT_NAME}’s login accepted.` },
  MON_WORKING: { cause: `The check got the answer it expects.`, fix: `Nothing to do.` },
  MON_CHECK_FAILED: { cause: `The check {check} could not run: {error}.`, fix: `Look up the check in the monitoring install guide; the log line with the same time has more.` },
  MON_CHECK_TIMEOUT: { cause: `The check {check} did not answer within {timeout}.`, fix: `Check that what it checks can be reached from this server and isn’t overloaded; a check that hangs counts as not working.` },
  MON_DB_UNREACHABLE: { cause: `The database {database} can’t be reached (SQL state {sqlState}).`, fix: `Check that the database runs, its address and port in ${PRODUCT_NAME}’s database settings, and the firewall between them.` },
  MON_DB_LOGIN_REFUSED: { cause: `The database {database} refused ${PRODUCT_NAME}’s login (SQL state {sqlState}).`, fix: `Check ${PRODUCT_NAME}’s database user and its password (in the secret store), and that the user may connect.` },
  MON_DB_USER_TOO_POWERFUL: { cause: `${PRODUCT_NAME}’s database user on {database} owns the tables or may create objects in their schema ({reason}); ${PRODUCT_NAME} needs data rights only.`, fix: `Run the schema steps as the schema owner and give ${PRODUCT_NAME} a login with SELECT, INSERT, UPDATE and DELETE only, as the install guide says; then the warning goes.` },
  MON_KEY_SERVICE_DOWN: { cause: `The key service {keyService} doesn’t answer as expected.`, fix: `Check that the key service (Vault) can be reached, is unsealed, and that ${PRODUCT_NAME}’s login is valid.` },
  MON_SECRET_MISSING: { cause: `The secret {secretRef} is not in the secret store.`, fix: `Create the secret under that name in the secret store, or correct the name in ${PRODUCT_NAME}’s settings.` },
  MON_SECRET_UNAVAILABLE: { cause: `The secret store could not be read for {secretRef}.`, fix: `Check that the secret store can be reached and that ${PRODUCT_NAME}’s account may read the secret.` },
  MON_LOGIN_NO_CONNECTION: { cause: `There is no active login connection for {product}: nobody can sign in through it.`, fix: `Run the setup command, or activate a checked login connection on the IT Admin’s screen.` },
  MON_LICENCE_NOT_STARTED: { cause: `The licence starts on {startsOn}; it isn’t valid yet.`, fix: `Wait for the start date, or store a licence that has started (licence command).` },
  MON_LICENCE_EXPIRING: { cause: `The licence ends on {expiresOn}, in {days} days.`, fix: `Ask your account manager for the renewed licence and store it with the licence command before that date.` },
  MON_LICENCE_IN_GRACE: { cause: `The licence ended on {expiresOn}; {days} days of grace are left.`, fix: `Store the renewed licence now with the licence command; after the grace period no new work is taken in.` },
  MON_LICENCE_EXPIRED: { cause: `The licence ended on {expiresOn} and its grace period is over.`, fix: `Store a renewed licence with the licence command; ask your account manager for one.` },
  MON_CHANNEL_SETTINGS_INCOMPLETE: { cause: `The {channel} channel is missing the setting {setting}.`, fix: `Complete the channel’s settings in the install config or the notification settings.` },
  MON_CHANNEL_ADDRESS_INVALID: { cause: `The {channel} channel’s address {address} is not a usable https address.`, fix: `Copy the channel’s webhook address again from Teams or Slack.` },
  MON_CHANNEL_UNREACHABLE: { cause: `The {channel} channel’s server {address} can’t be reached from this server.`, fix: `Check the server’s address and port, and the firewall and proxy between them. Nothing was sent.` },
  MON_PATH_MISSING: { cause: `The folder {path} ({location}) does not exist.`, fix: `Create the folder, or correct its path in ${PRODUCT_NAME}’s settings; check that a share is mounted.` },
  MON_PATH_NOT_READABLE: { cause: `${PRODUCT_NAME}’s service account may not read the folder {path} ({location}).`, fix: `Give ${PRODUCT_NAME}’s service account read rights on the folder.` },
  MON_PATH_NOT_WRITABLE: { cause: `${PRODUCT_NAME}’s service account may not write to the folder {path} ({location}).`, fix: `Give ${PRODUCT_NAME}’s service account write rights on the folder.` },
  MON_DISK_ALMOST_FULL: { cause: `The disk of {path} ({location}) is {used}% full (warning at {warnAt}%).`, fix: `Free space on the disk, or move the folder to a larger one, before it is full.` },
  MON_DISK_FULL: { cause: `The disk of {path} ({location}) is {used}% full (not working at {downAt}%).`, fix: `Free space on the disk now, or move the folder to a larger one.` },
  MON_HTTP_ADDRESS_INVALID: { cause: `The address of {service} is not a full http(s) address: {address}.`, fix: `Correct the service’s address in ${PRODUCT_NAME}’s settings.` },
  MON_HTTP_UNREACHABLE: { cause: `The service {service} at {address} can’t be reached.`, fix: `Check that the service runs, its address, and the firewall between this server and it.` },
  MON_HTTP_TIMEOUT: { cause: `The service {service} at {address} did not answer within {timeout}.`, fix: `Check that the service isn’t overloaded; restart it if it hangs.` },
  MON_HTTP_UNEXPECTED_ANSWER: { cause: `The service {service} answered {status} at {address}; {expected} was expected.`, fix: `Check the service’s health path and its own log; restart it if it reports a fault.` },
  MON_BUNDLE_TOO_LARGE: { cause: `The diagnostic bundle would be larger than {limit}; the last entries were left out.`, fix: `Send the bundle as it is; ask support whether a larger one is needed.` },
}

/** A value the server didn't give (its sentence didn't follow the code's words): said, never guessed. */
export const MISSING_VALUE = '(not known)'

/** Fills {name} with the server's value for it. */
export const fillValues = (words: string, values: Record<string, string> | null | undefined) =>
  words.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_, name: string) => {
    const v = values?.[name]
    return typeof v === 'string' && v.trim() !== '' ? v : MISSING_VALUE
  })

/** Why a check isn't working and what to do, in this screen's words; a code without words says so. */
export function checkSentences(code: string, values: Record<string, string> | null | undefined): { cause: string; fix: string } {
  const words = CHECK_WORDS[code]
  if (!words) return { cause: `${PRODUCT_NAME} has no words for this code yet.`, fix: 'Look the code up in the install guide.' }
  return { cause: fillValues(words.cause, values), fix: fillValues(words.fix, values) }
}
