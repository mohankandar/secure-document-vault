// Task 0011 Part A (findings 12 and 18): every problem in plain words. The one place for these sentences.
// The server's processing error codes come from DocumentFinalizationService.classify; a code not listed here
// falls back to "Vero couldn't store this file (code X)."

import { ApiRequestError, type SensitivityLevel } from '../api'
import { PRODUCT_NAME } from './brand'

export type ProblemKind = 'store' | 'stuck' | 'missing'

/**
 * Task 0043: what the viewer, print and download show for each SDV-DOC code, in the catalog's words
 * (docs/api/error-codes.md, "Viewing, print and download (DOC)"). They replace VIEWER_UNAVAILABLE and
 * DOWNLOAD_UNAVAILABLE. `fault` marks Vero's own failures: the screen adds the reference for IT. The server's own
 * text is never shown.
 */
export const DOCUMENT_PROBLEM_WORDS: Record<string, { text: string; fault?: true }> = {
  'SDV-DOC-001': { text: 'This document isn’t there any more, or the link is wrong. Open the record again from search.' },
  'SDV-DOC-002': { text: 'This document can’t be opened yet. It may still be being stored or corrected. Try again in a few minutes.' },
  'SDV-DOC-003': { text: `${PRODUCT_NAME} couldn’t read this document from storage. Try again later.`, fault: true },
  'SDV-DOC-004': { text: `This document’s stored copy didn’t pass ${PRODUCT_NAME}’s check, so it isn’t shown.`, fault: true },
  'SDV-DOC-005': { text: `${PRODUCT_NAME} can’t draw this page. Download it if your role allows, or tell your IT team.`, fault: true },
  'SDV-DOC-006': { text: `${PRODUCT_NAME} couldn’t show that part of the document. Reload it and try again.` },
  'SDV-DOC-007': { text: `${PRODUCT_NAME} couldn’t verify this document, so it wasn’t downloaded.`, fault: true },
  'SDV-DOC-008': { text: 'This document was just changed. Open it again and download the new version.' },
  'SDV-DOC-009': { text: 'The download didn’t finish.', fault: true },
  'SDV-DOC-011': { text: 'Open the document again to go on reading it.' },
  'SDV-DOC-012': { text: 'This document takes too long to show. Download it if your role allows, or tell your IT team.', fault: true },
  'SDV-DOC-014': { text: 'Print the document again to get its pages.' },
  'SDV-DOC-015': { text: 'Highly Confidential documents show no picture here. Open the document to see it.' },
  'SDV-DOC-013': { text: 'This document is too large to view here.' },
  'SDV-DOC-010': { text: 'A tag can be up to 80 characters and a comment up to 2,000. Neither can be empty.' },
}

/**
 * Task 0044: one sentence per code a screen can get, from the catalog (docs/api/error-codes.md, "What the user should
 * do"). Written for a person, never the server's own message. For a 401 or 403 it follows "You don’t have access to
 * this."; for a 5xx it follows "Something went wrong in Vero." and the screen adds when to try again and the reference.
 * A code not listed gets its kind's general sentence, with the code. The DOC codes are DOCUMENT_PROBLEM_WORDS above.
 */
export const CODE_WORDS: Record<string, string> = {
  'SDV-SEN-007': 'This change to the identifiers isn’t allowed while records of this sending system have a sensitivity level. Labels, search settings and the other field settings can still be changed.',
  'SDV-SEN-008': 'This document is restricted. If you need it for your work, ask someone who holds the right role.',
  'SDV-SEN-009': 'Printing or downloading a Highly Confidential document needs a Business admin’s approval, once. A Restricted steward can ask for it.',
  'SDV-SEN-010': 'Only a Steward can change a level.',
  'SDV-SEN-011': 'Choose one of the three levels and try again.',
  'SDV-SEN-012': 'Write why the level must change, in 3 to 500 characters.',
  'SDV-SEN-013': 'A raise must go to a higher level. To make it lower, ask for a lowering instead.',
  'SDV-SEN-014': 'A lowering must go to a lower level. If the document is restricted only through its record’s level, ask for the record’s level to be lowered instead.',
  'SDV-SEN-015': 'A Steward can lower a level only from Confidential. Ask a Restricted steward to request the lowering.',
  'SDV-SEN-016': 'This document or record isn’t there any more. Open the record again from search and try again.',
  'SDV-SEN-017': 'Only an available document’s level can be changed. Wait until it is available.',
  'SDV-SEN-018': 'Only a Steward or a Business admin can see the level history.',
  'SDV-SEN-019': 'Choose Any, Confidential or Highly Confidential in the Sensitivity filter.',
  'SDV-ROL-001': 'That permission can never be given to that role. Leave it off.',
  'SDV-ROL-002': 'This role’s permissions are fixed. Only Business User and Document Steward can be changed.',
  'SDV-ROL-003': 'That permission can’t be changed here.',
  'SDV-ROL-004': 'Your sign-in groups give you two roles that can’t be held together. Ask your IT team to take you out of one of them.',
  'SDV-ROL-005': `${PRODUCT_NAME} couldn’t record a role conflict at sign-in. Try again in a few minutes. If it keeps happening, ask your IT team.`,
  'SDV-ROL-006': 'Your role doesn’t include this action. Ask someone who has the role, or ask your IT team whether you should have it.',
  'SDV-AUT-001': 'Sign in again.',
  'SDV-AUT-002': 'This address is for sending systems, not for a person’s sign-in.',
  'SDV-AUT-003': 'Your sign-in wasn’t accepted. Sign in again.',
  'SDV-AUT-004': `${PRODUCT_NAME} can’t check sign-ins just now.`,
  'SDV-AUT-005': `${PRODUCT_NAME} can’t use your sign-in. Tell your IT team.`,
  'SDV-AUT-006': `${PRODUCT_NAME} doesn’t know this sign-in service. Tell your IT team.`,
  'SDV-AUT-007': `Your sign-in groups give you no ${PRODUCT_NAME} role. Ask your IT team to add you to a ${PRODUCT_NAME} group.`,
  'SDV-AUT-008': 'The local test sign-in isn’t valid. Choose a role from the local guide.',
  'SDV-AUT-009': `Your organisation isn’t set up or isn’t active in ${PRODUCT_NAME}. Contact your IT team.`,
  'SDV-AUT-010': 'Choose which entity to work in first.',
  'SDV-AUT-011': `This client isn’t set up to send documents to ${PRODUCT_NAME}. Your IT team can fix this.`,
  'SDV-AUT-012': 'The entity or sending system in this token doesn’t match how this client is set up. Your IT team can fix this.',
  'SDV-AUT-013': `The sending system this client is set up for doesn’t exist in ${PRODUCT_NAME}. Your IT team can fix this.`,
  'SDV-ENT-001': 'This entity can’t be activated. Check the licence and the name, then try again.',
  'SDV-ENT-002': 'Only a Business Admin of this entity can activate it.',
  'SDV-HLD-001': 'Only a Business admin places or releases legal holds.',
  'SDV-HLD-002': 'Write the reason in 3 to 500 characters and try again.',
  'SDV-HLD-003': 'Enter the record’s identifier and look again.',
  'SDV-HLD-004': 'This document isn’t there any more. Find it again by its record’s identifier and place the hold from there.',
  'SDV-HLD-005': 'This document is already on legal hold. To change the reason, release the hold and place a new one.',
  'SDV-HLD-006': 'This document was deleted or is being deleted, so it can’t be put on hold.',
  'SDV-HLD-007': 'This legal hold isn’t there any more. Open the list of holds again.',
  'SDV-HLD-008': 'This legal hold was already released. Reload the list of holds.',
  'SDV-HLD-009': 'The document was just put on legal hold, so it was not changed. Send the redaction again to ask for approval.',
  'SDV-HLD-010': 'This sealed original isn’t there any more. Open the document again.',
  'SDV-HLD-011': 'Only a Restricted Steward reads a sealed original.',
  'SDV-HLD-012': 'Who placed a hold doesn’t approve its release. Ask another Business admin.',
  'SDV-HLD-013': 'This page of the list of holds isn’t known any more. Go back to the first page.',
  'SDV-QUA-001': 'This document is temporarily unavailable.',
  'SDV-QUA-002': 'Only a Steward who can open this document’s level can quarantine, review or release it. Ask a Restricted steward.',
  'SDV-QUA-003': 'Only a Restricted steward can quarantine documents by filter. Quarantine them one at a time, or ask a Restricted steward.',
  'SDV-QUA-004': 'Something in the form isn’t right. Check the name, the reason (3 to 500 characters) and the filter, then try again.',
  'SDV-QUA-005': 'This document isn’t there any more. Open it again from its record.',
  'SDV-QUA-006': 'This document is already quarantined, or it was deleted. Look for it in the quarantine list.',
  'SDV-QUA-007': 'This incident isn’t there any more. Open the quarantine list again.',
  'SDV-QUA-008': 'This incident was released, or is being released, so nothing can be added to it. Start a new incident.',
  'SDV-QUA-009': 'The matching documents changed since they were counted. Count them again, then select them all.',
  'SDV-QUA-010': 'This release request can’t be made or decided: one is already waiting, it was decided or expired, or it is your own.',
  'SDV-AUD-010': 'Only a Business admin or your IT team can generate or verify an audit report. Ask one of them to hand it to you.',
  'SDV-AUD-011': 'Choose the first and last day of the report again. The first day can’t come after the last.',
  'SDV-AUD-012': 'A filter of the report isn’t valid. Change or clear it, then generate the report again.',
  'SDV-AUD-013': 'The report would hold more than 10,000 events. Choose fewer days or more filters.',
  'SDV-AUD-014': 'This audit report isn’t there. Choose it again from the list of audit reports.',
  'SDV-AUD-015': 'That isn’t a whole fingerprint. Choose the CSV file itself, or paste all 64 characters from the report’s PDF.',
  'SDV-AUD-016': 'The report couldn’t be recorded, so it wasn’t handed out. Try again in a few minutes.',
  'SDV-AUD-017': 'Audit records can’t be changed or removed.',
  'SDV-QUA-012': 'You released 25 documents of this incident in the last day. Ask for the release of the whole incident.',
  'SDV-QUA-011':'This document isn’t quarantined any more. Refresh the incident.',
  'SDV-APR-001': 'Only a Restricted steward can ask to print or download.',
  'SDV-APR-002': 'Write why the document must be printed or downloaded, in 3 to 500 characters, and ask again.',
  'SDV-APR-003': 'This document needs no approval. Print or download it directly, if your role allows.',
  'SDV-APR-004': 'The same request is already waiting. Wait for the Business admin’s decision.',
  'SDV-APR-005': 'Only a Business admin decides requests.',
  'SDV-APR-006': 'Nobody decides their own request. Ask another Business admin to decide it.',
  'SDV-APR-007': 'This request isn’t there any more. Reload For you.',
  'SDV-APR-008': 'This request is no longer waiting. Reload For you.',
  'SDV-APR-009': 'A whole-record request is decided on its own. Open it and decide it there.',
  'SDV-APR-010': 'Choose from 1 to 100 requests and decide them again.',
  'SDV-APR-011': 'The lowering no longer applies, because the level has changed. Decline the request; the Steward can ask again.',
  'SDV-APR-017': 'The document changed since this redaction was asked for. Decline it; the Steward can ask again.',
  'SDV-APR-012': 'Choose one of the kinds and ask again.',
  'SDV-APR-013': 'This document isn’t there any more. Open it again from its record and ask from there.',
  'SDV-APR-014': 'This document isn’t available, so nothing can be asked for it yet.',
  'SDV-APR-015': 'Only a Steward has a list of their own requests.',
  'SDV-INT-001': 'Only a Steward gets intake notices.',
  'SDV-INT-002': `This notice isn’t there any more. Reload ${PRODUCT_NAME}.`,
  'SDV-INT-003': `Mark the notices from the list in ${PRODUCT_NAME}.`,
  'SDV-RPT-001': 'Only a Business admin sees reports.',
  'SDV-RPT-002': 'Choose one day, or a range of up to 31 days (Daily intake) or 366 days (Sensitivity).',
  'SDV-RPT-003': 'Choose a sending system from the list, or All.',
  'SDV-RPT-004': 'The organisation’s time zone isn’t valid. Tell IT.',
  'SDV-RPT-005': 'That is too much for one report. Choose fewer days, or one sending system.',
  'SDV-RST-001': 'Only a Business admin sees the restrictions.',
  'SDV-RST-002': 'This page of the list isn’t known any more. Open the Restrictions page again.',
  'SDV-SYS-001': `The database is older than this ${PRODUCT_NAME} version.`,
  'SDV-SYS-002': `The database is newer than this ${PRODUCT_NAME} version.`,
  'SDV-SYS-006': 'Sign-in is switched off for this installation. Tell your IT team.',
  'SDV-SYS-014': `${PRODUCT_NAME} can’t reach its database just now.`,
  'SDV-SYS-015': `${PRODUCT_NAME} couldn’t read this request. Reload the page and try again.`,
  'SDV-SYS-016': `Something inside ${PRODUCT_NAME} didn’t add up, so nothing was changed.`,
  'SDV-SYS-017': `${PRODUCT_NAME} couldn’t record this action, so it wasn’t done.`,
  'SDV-ERS-001': `${PRODUCT_NAME} is paused until IT has checked the erase log.`,
  'SDV-SYS-018': `${PRODUCT_NAME} is too busy to take this request just now.`,
  'SDV-SYS-019': `This request is larger than ${PRODUCT_NAME} takes. Send less at once.`,
  'SDV-STO-008': 'This folder can’t be used for documents. Choose another, or ask your installer which folders are allowed.',
  'SDV-FLD-001': 'A setting of this field isn’t valid for it. Nothing was changed.',
  'SDV-FLD-002': 'The field has values, so this setting is locked. Add a new field instead.',
  'SDV-FLD-003': 'The key is another field’s, or somebody changed the field meanwhile. Load the page again.',
  'SDV-FLD-004': `This isn’t a field list ${PRODUCT_NAME} can read. Nothing was changed.`,
  'SDV-KEY-002': 'The key service can’t be used now. Nothing was stored. Try again in a few minutes.',
  'SDV-LIC-001': `${PRODUCT_NAME} takes no new documents: its licence doesn’t allow it now. Nothing was stored.`,
  'SDV-LIC-002': `${PRODUCT_NAME} can’t check its licence, so it takes no new documents. Nothing was stored.`,
  'SDV-LIC-003': 'The anchor kept for usage files isn’t the last export’s. Nothing was exported. Tell support first.',
  'SDV-LIC-004': 'There is no finished month to export yet. Try again on the first of the next month.',
  // Task 0081: notifications.
  'SDV-NTF-001': 'Notification settings belong to another role: IT keeps the channels and technical events, the Business admin this entity’s events.',
  'SDV-NTF-002': 'The role, user ID or e-mail address isn’t valid. Nothing was changed.',
  'SDV-NTF-003': 'This person is on that list already, or the list is full. Nothing was changed.',
  'SDV-NTF-004': 'That entry isn’t on the list any more. Reload the page.',
  'SDV-NTF-005': `${PRODUCT_NAME} can’t use this setting. Check the choices and try again. Nothing was changed.`,
  'SDV-NTF-006': `That isn’t a time zone ${PRODUCT_NAME} knows. Use a name such as America/New_York. Nothing was changed.`,
  'SDV-NTF-007': 'Notifications are switched off in this installation, or this entity isn’t set up for them yet.',
  'SDV-STO-001': `${PRODUCT_NAME} has no storage space for new documents right now. Nothing was stored.`,
  'SDV-STO-004': 'Storage for this organisation isn’t available, so nothing was stored.',
  'SDV-STO-005': 'A storage value is missing or out of range. Correct it and try again.',
  // Task 0131 (#13): an unknown volume ID (was a plain 404).
  'SDV-STO-006': 'No storage volume has this ID. Reload Storage.',
  'SDV-SCH-001': `${PRODUCT_NAME} can’t search with these criteria. Change the search and try again.`,
  'SDV-SCH-002': 'This record isn’t there, or the link is wrong. Search for the record again.',
  'SDV-SCH-003': `${PRODUCT_NAME} couldn’t load Recently viewed. Reload the page.`,
  // Task 0113: "Let IT look" (docs/api/error-codes.md, ITL).
  'SDV-ITL-001': 'Choose who in IT, write the ticket or reason (3 to 200 characters) and choose 15, 30 or 60 minutes. Nothing was changed.',
  'SDV-ITL-002': '“Let IT look” is never given for a Highly Confidential document. IT can work from the technical view of the document instead.',
  'SDV-ITL-003': 'Name an IT admin who has signed in to this entity; ask them to sign in once if needed. IT can’t give itself a look.',
  'SDV-ITL-004': 'This look has ended, or it was given to someone else. Ask the person who raised the ticket to grant it again.',
  'SDV-ITL-005': 'This IT admin can look at this document already. End that look first if it should be shorter or longer. Nothing was changed.',
  // Task 0116: the support session (docs/api/error-codes.md, SUP).
  'SDV-SUP-001': 'Write the reason (3 to 500 characters) and choose a length of at most 4 hours. Nothing was changed.',
  'SDV-SUP-002': 'Support has a session open for this entity already. End it first, then grant a new one. Nothing was changed.',
  'SDV-SUP-003': 'This support session isn’t open any more. It ended, or someone else ended it. Reload the page.',
}

/** Task 0044: the four kinds of error a screen shows. */
export type ErrorKind = 'refusal' | 'notAllowed' | 'fault' | 'network'
/** What a screen shows for an error: `text` is the whole line (sentence, reference, code). */
export type ErrorWords = { kind: ErrorKind; text: string; code?: string; reference?: string }

export const GENERAL_WORDS = {
  refusal: `${PRODUCT_NAME} can’t do this as asked. Check what you entered and try again.`,
  notAllowed: 'You don’t have access to this.',
  signInAgain: 'Sign in again.',
  askIt: 'If you need it for your work, ask your IT team.',
  fault: `Something went wrong in ${PRODUCT_NAME}.`,
  network: `${PRODUCT_NAME} can’t be reached. Check your connection.`,
} as const

const randomReference = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
const seconds = (n: number) => `${n} second${n === 1 ? '' : 's'}`

/**
 * Task 0044: the one way every screen turns an error into words (the viewer's DOC codes keep task 0043's words).
 * - refusal (a 4xx that isn't 401/403): the code's sentence, or the general one;
 * - notAllowed (401/403): "You don’t have access to this." and what to do (sign in again for a 401);
 * - fault (5xx, or anything else unexpected): "Something went wrong in Vero.", when to try again (503: in a few
 *   minutes, or the Retry-After seconds) and always a reference;
 * - network (no answer): "Vero can’t be reached. Check your connection."
 * The code is shown as "(SDV-XXX-NNN)" whenever there is one. The server's message is never used (ApiRequestError
 * doesn't keep it). The reference is the server's; when it sent none, a new one is made, which the caller logs to the
 * console with the raw error. `withReference` also adds the reference to a refusal or not-allowed line (exports).
 */
export function errorWords(error: unknown, options: { withReference?: boolean; newReference?: () => string } = {}): ErrorWords {
  const newReference = options.newReference ?? randomReference
  if (!(error instanceof ApiRequestError)) {
    const reference = newReference()
    return { kind: 'fault', reference, text: `${GENERAL_WORDS.fault} Try again. If it keeps happening, give your IT team this reference: Ref ${reference}.` }
  }
  const { status, code } = error
  const tail = code ? ` (${code})` : ''
  if (status === 0) return { kind: 'network', text: GENERAL_WORDS.network }
  const doc = code ? DOCUMENT_PROBLEM_WORDS[code] : undefined
  if (doc) {
    const reference = doc.fault ? error.correlationId ?? newReference() : error.correlationId
    const ref = reference && (doc.fault || options.withReference) ? ` Ref ${reference}.` : ''
    return { kind: doc.fault ? 'fault' : status === 401 || status === 403 ? 'notAllowed' : 'refusal', code, reference, text: `${doc.text}${ref}${tail}` }
  }
  const words = code ? CODE_WORDS[code] : undefined
  if (status >= 400 && status < 500) {
    const notAllowed = status === 401 || status === 403
    const reference = error.correlationId
    const ref = options.withReference && reference ? ` Ref ${reference}.` : ''
    const text = notAllowed
      ? `${GENERAL_WORDS.notAllowed} ${words ?? (status === 401 ? GENERAL_WORDS.signInAgain : GENERAL_WORDS.askIt)}`
      : words ?? GENERAL_WORDS.refusal
    return { kind: notAllowed ? 'notAllowed' : 'refusal', code, reference, text: `${text}${ref}${tail}` }
  }
  const reference = error.correlationId ?? newReference()
  const when = status === 503
    ? `Try again in ${error.retryAfterSeconds != null ? seconds(error.retryAfterSeconds) : 'a few minutes'}. If it keeps happening, give your IT team this reference`
    : 'Try again. If it keeps happening, give your IT team this reference'
  return { kind: 'fault', code, reference, text: `${GENERAL_WORDS.fault}${words ? ` ${words}` : ''} ${when}: Ref ${reference}.${tail}` }
}

/**
 * Task 0044: Health's sentence for the database check at start (SDV-SYS-001 to -003), in Vero's own words rather than
 * the server's message. The same sentences as the start-up log (SchemaVersion).
 */
export function schemaWords(state: string): string {
  if (state === 'OLDER') return `The database is older than this ${PRODUCT_NAME} version. Ask your database team to run the schema step (install guide, "Update the database").`
  if (state === 'NEWER') return `The database is newer than this ${PRODUCT_NAME} version. Start the ${PRODUCT_NAME} version the database was updated for, or ask your database team which version that is.`
  if (state === 'UNREACHABLE') return `${PRODUCT_NAME} can’t reach its database. It keeps trying and starts serving as soon as the database answers; check that PostgreSQL is running and that ${PRODUCT_NAME} can reach it.`
  return `${PRODUCT_NAME} couldn’t tell whether the database matches this version. Tell your IT team.`
}

/** The words for one item of a bulk answer (an outcome with a code, no HTTP status): a refusal, or Vero's fault. */
export function itemWords(outcome: 'REFUSED' | 'FAILED', code: string | null): string {
  const tail = code ? ` (${code})` : ''
  if (outcome === 'FAILED') return `${GENERAL_WORDS.fault}${code && CODE_WORDS[code] ? ` ${CODE_WORDS[code]}` : ''} Try again.${tail}`
  return `${(code && CODE_WORDS[code]) || GENERAL_WORDS.refusal}${tail}`
}

/** Code → what happened (short, for the list) and the cause (for the detail). */
export const PROCESSING_ERROR_WORDS: Record<string, { short: string; cause: string }> = {
  DOCUMENT_FINALIZATION_FAILED: {
    short: `${PRODUCT_NAME} couldn’t finish storing the file`,
    cause: `${PRODUCT_NAME} could not finish storing and protecting the file.`,
  },
  DURABLE_OBJECT_VALIDATION_FAILED: {
    short: 'The stored copy couldn’t be read back',
    cause: `${PRODUCT_NAME} wrote the file, but could not read a complete copy back from storage, so it will not show it.`,
  },
  STORAGE_SECURITY_VALIDATION_FAILED: {
    short: 'The stored copy failed the security check',
    cause: `The stored copy did not pass ${PRODUCT_NAME}’s security check, so ${PRODUCT_NAME} will not show it.`,
  },
}
export function processingWords(code: string | null | undefined): { short: string; cause: string } {
  if (code && PROCESSING_ERROR_WORDS[code]) return PROCESSING_ERROR_WORDS[code]
  const text = `${PRODUCT_NAME} couldn't store this file (code ${code || 'unknown'}).`
  return { short: text, cause: text }
}

/** How long, in words: "2 days", "5 hours", "20 minutes". */
export function duration(fromIso: string, now = Date.now()): string {
  const ms = Math.max(0, now - new Date(fromIso).getTime())
  const minutes = Math.round(ms / 60000), hours = Math.round(ms / 3600000), days = Math.round(ms / 86400000)
  if (days >= 1 && hours >= 36) return `${days} day${days === 1 ? '' : 's'}`
  if (hours >= 1 && minutes >= 90) return `${hours} hour${hours === 1 ? '' : 's'}`
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

/** A stuck document's state, in words. */
export function stuckWords(status: string, since: string): string {
  const d = duration(since)
  if (status === 'REDACTION_PROCESSING') return `A permanent correction is still running after ${d}`
  if (status === 'RETENTION_DELETING') return `Still being deleted after ${d}`
  return `Still being stored after ${d}`
}

const dayWords = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(iso))
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

export type ProblemFacts = {
  kind: ProblemKind
  /** Task 0027 (0.4): never a file name. The document is described by these instead. */
  documentId?: string
  receivedAt?: string
  pages?: number | null
  level?: SensitivityLevel | null
  source?: string | null
  recordNumber?: string | null
  recordLabel?: string | null
  at: string
  errorCode?: string | null
  attempts?: number
  status?: string
  expected?: number
  received?: number
}

/** The three blocks of the detail panel and the line for the list. */
export function problemSentences(p: ProblemFacts): { what: string; happened: string; means: string; todo: string } {
  const file = p.pages ? `a ${p.pages}-page document` : 'a document'
  const from = p.source ? p.source : 'the sending system'
  const team = p.source ? `the team that runs ${p.source}` : 'the team that runs the sending system'
  if (p.kind === 'store') {
    const w = processingWords(p.errorCode)
    return {
      what: w.short,
      happened: `${PRODUCT_NAME} received ${file} from ${from} on ${dayWords(p.at)} and tried ${times(p.attempts ?? 1)}. ${w.cause}`,
      means: `This document is not stored, and nobody can open it in ${PRODUCT_NAME}. The record’s other documents are not affected.`,
      todo: `Ask ${team} to send this document again. It arrives as a new delivery; there is nothing to retry here.`,
    }
  }
  if (p.kind === 'stuck') {
    const what = stuckWords(p.status ?? 'PROCESSING', p.at)
    return {
      what,
      happened: `${PRODUCT_NAME} received ${file} from ${from} and has been working on it since ${dayWords(p.at)}. ${what}.`,
      means: `Nobody can open this document in ${PRODUCT_NAME} until ${PRODUCT_NAME} finishes.`,
      todo: `If it doesn’t finish, ask ${team} to send this document again as a new delivery, and give your IT team the technical details below.`,
    }
  }
  const received = p.received ?? 0, expected = p.expected ?? 0
  return {
    what: `${received} of ${expected} received`,
    happened: `${p.source ?? 'The sending system'} said it would send ${expected} document${expected === 1 ? '' : 's'} for this delivery; ${received} arrived. The last one came on ${dayWords(p.at)}.`,
    means: `People can open the ${received} that arrived. The record shows that documents are missing.`,
    todo: `Ask ${team} to send the missing documents. They arrive as new deliveries; there is nothing to retry here.`,
  }
}

/**
 * The note to copy for the sending system's team: record number, the document (received date, pages, Vero's document
 * ID), what happened and what to send. Never document content, file names (task 0027) or record titles.
 */
export function problemNote(p: ProblemFacts): string {
  const s = problemSentences(p)
  const record = p.recordNumber ? `${p.recordLabel ?? 'Record'} ${p.recordNumber}` : 'not known'
  const ask = p.kind === 'missing'
    ? `Please send the missing documents for this record (${s.what}).`
    : `Please send this document again for this record.`
  return [
    `${PRODUCT_NAME}: a document needs to be sent again`,
    `Record: ${record}`,
    ...(p.kind !== 'missing' ? [`Document: ${documentWords(p)}`] : []),
    `What happened: ${s.what}.`,
    ask,
  ].join('\n')
}

/** Task 0027 (0.4): a document without its file name: received date, pages and Vero's document ID. */
export function documentWords(p: ProblemFacts): string {
  const parts = [p.receivedAt ? `received ${dayWords(p.receivedAt)}` : null, p.pages ? `${p.pages} pages` : null,
    p.documentId ? `${PRODUCT_NAME} document ID ${p.documentId}` : null].filter(Boolean)
  return parts.length ? parts.join(', ') : 'not known'
}
