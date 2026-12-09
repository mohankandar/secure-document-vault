import type { Field } from './model'
import type { RecordSummary } from '../api'
import { anywhereProblem, fieldsFor, type MatchedField } from './quickSearchRules'

// Task 0112 (SPEC §4 "Typing (live matches)"): the rules of the list under the Records search box while the person
// types. The server (POST /api/v1/business/live-matches) does the matching with the same rules as a search everywhere;
// these only decide when to ask and what each row says.

/** At most this many records in the list (the server sends no more). */
export const LIVE_LIMIT = 5
/** The pause, after the last key, before the list asks the server (never one call per key). */
export const LIVE_PAUSE_MS = 250

/** The fields the text is tried in when searching everywhere, without the sensitive ones (never matched partly). */
export const openFieldsFor = (text: string, fields: Field[]) => fieldsFor(text, fields).filter((f) => !f.sensitive)
/** The sensitive fields that could hold the text: they find it only by the whole value. */
export const protectedFieldsFor = (text: string, fields: Field[]) => fieldsFor(text, fields).filter((f) => f.sensitive)

/** Whether to ask the server for live matches: 2–100 characters and at least one field that can match a part. */
export const shouldLookUp = (text: string, fields: Field[]) => anywhereProblem(text) === null && openFieldsFor(text.trim(), fields).length > 0

/**
 * A label inside a sentence: each capitalised word in lower case ("Contract Number" → "contract number"; task 0119:
 * only the first letter was lowered, which read "contract Number"). Abbreviations stay as written ("SSN", "ID").
 */
export const labelInSentence = (label: string) => label.split(' ').map((w) => (/^[A-Z][^A-Z]*$/.test(w) ? w.toLowerCase() : w)).join(' ')

/** "contract number, co-borrower": where Search everywhere looks, in the source's own labels. */
export const everywhereWords = (text: string, fields: Field[]) => openFieldsFor(text.trim(), fields).map((f) => labelInSentence(f.label)).join(', ')

/**
 * The hint when the text can only be found in a protected field: the lookup found no record, and a sensitive field
 * could hold the text. Null otherwise (also while the lookup is still on its way: liveCount null).
 */
export function protectedHint(text: string, fields: Field[], liveCount: number | null): string | null {
  if (liveCount === null || liveCount > 0 || anywhereProblem(text) !== null) return null
  const labels = protectedFieldsFor(text.trim(), fields).map((f) => f.label)
  if (labels.length === 0) return null
  if (labels.length === 1) return `${labels[0]} is protected: it matches the whole name only. Type the full name and press Enter.`
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]} are protected: they match the whole value only. Type the full value and press Enter.`
}

/**
 * Which matched field a live row names: the first one (best match first, as the server sends them) whose value
 * holds the typed text, else the first one; null without any.
 */
export function liveMatchedField(record: Pick<RecordSummary, 'matchedFields'>, text: string): MatchedField | null {
  const list = record.matchedFields ?? []
  const needle = text.trim().toLocaleLowerCase()
  return list.find((m) => needle && m.value.toLocaleLowerCase().includes(needle)) ?? list[0] ?? null
}

/** "Open documents →" only for a record with a document this person can open (today's lock behaviour). */
export const canOpenDocuments = (record: Pick<RecordSummary, 'availableDocumentCount'>) => record.availableDocumentCount > 0

/** "3 documents", "1 document". */
export const documentWords = (n: number) => `${n} document${n === 1 ? '' : 's'}`
