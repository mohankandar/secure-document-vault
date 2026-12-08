import type { QuarantineIncident, QuarantineIncidentSummary } from './liveApi'
import { countWords, inQuarantineCount, plural, progressWords, releaseWords } from './quarantineWords'

// Task 0115 (SPEC §7, board QuarantineV2, IpadV2 "Quarantine"): the rules and words of the v2 Quarantine page, kept
// apart from the screen so they can be tested: the tiles, the list's groups and rows, the incident panel's banners and
// who may ask for a whole release. quarantineWords.ts keeps the older words (counts, filter checks, export note) that
// the record panel and the viewer share. The server decides every rule again.

// ---- The tiles (open question Q-13) ----

export type QuarantineTileId = 'held' | 'open' | 'requested' | 'released'
export type QuarantineTileColour = 'red' | 'orange' | 'blue' | 'green'
/** SPEC §7: the four tiles, each with its kind colour (board QuarantineV2). */
export const QUARANTINE_TILES: { id: QuarantineTileId; label: string; colour: QuarantineTileColour }[] = [
  { id: 'held', label: 'Documents held now', colour: 'red' },
  { id: 'open', label: 'Open incidents', colour: 'orange' },
  { id: 'requested', label: 'Release requested', colour: 'blue' },
  { id: 'released', label: 'Released, last 30 days', colour: 'green' },
]
/** "Released, last 30 days": incidents closed (released) within this many days, from closedAt. */
export const RELEASED_WINDOW_DAYS = 30

/** A tile's count, and whether more incidents may hold more (then it reads "50+"). */
export type TileCount = { n: number; partial: boolean }
export type QuarantineTileCounts = Record<QuarantineTileId, TileCount>

const DAY_MS = 86_400_000
/** Released, and closed within the last RELEASED_WINDOW_DAYS days (a release without a date counts as not recent). */
export function releasedRecently(i: Pick<QuarantineIncidentSummary, 'status' | 'closedAt'>, now = Date.now()): boolean {
  if (i.status === 'OPEN' || !i.closedAt) return false
  const t = new Date(i.closedAt).getTime()
  return !Number.isNaN(t) && now - t <= RELEASED_WINDOW_DAYS * DAY_MS
}
export const isOpen = (i: Pick<QuarantineIncidentSummary, 'status'>) => i.status === 'OPEN'

/**
 * The four tile counts, from the incident summaries loaded (the list's first page). There is no server summary yet
 * (open question Q-13): when one comes, replace this function's caller with it and keep the tiles.
 * next: the list's next page (null on the last). The list comes open first, so the open counts are whole once a
 * released incident is loaded; the released count may always miss some on later pages while there is a next page.
 */
export function quarantineTileCounts(items: QuarantineIncidentSummary[], next: string | null, now = Date.now()): QuarantineTileCounts {
  const open = items.filter(isOpen)
  const more = next != null
  const openPartial = more && open.length === items.length
  return {
    held: { n: open.reduce((sum, i) => sum + inQuarantineCount(i), 0), partial: openPartial },
    open: { n: open.length, partial: openPartial },
    requested: { n: open.filter((i) => i.releaseRequested).length, partial: openPartial },
    released: { n: items.filter((i) => releasedRecently(i, now)).length, partial: more },
  }
}
/** "214", "50+" (with thousands separators). */
export const tileCountWords = (c: TileCount) => `${countWords(c.n)}${c.partial ? '+' : ''}`
/** The tile's title when it counts only what is loaded. */
export const TILE_PARTIAL_NOTE = 'Counts only the incidents loaded so far; more follow on the next pages.'
export const tileTitle = (c: TileCount) => (c.partial ? TILE_PARTIAL_NOTE : undefined)

/** A tile filters the list: held and open show the open incidents (held: those still holding a document). */
export function tileMatches(i: QuarantineIncidentSummary, tile: QuarantineTileId | null, now = Date.now()): boolean {
  switch (tile) {
    case null: return true
    case 'held': return isOpen(i) && inQuarantineCount(i) > 0
    case 'open': return isOpen(i)
    case 'requested': return isOpen(i) && i.releaseRequested
    case 'released': return releasedRecently(i, now)
  }
}

// ---- The rows ----

/** How an incident started, short, for a row ("chosen documents", "by filter"). */
export const howShort = (scope: 'DOCUMENT' | 'FILTER') => (scope === 'FILTER' ? 'by filter' : 'chosen documents')
const who = (name: string | null | undefined, fallback = 'A Steward') => name?.trim() || fallback

/**
 * A row's middle: "14 documents · chosen documents · Sam Lee". An open incident counts what it holds (while prepared,
 * every document the filter caught) and how far preparing or releasing has come; a released one counts all it held.
 */
export function incidentLine(i: QuarantineIncidentSummary): string {
  const n = isOpen(i) ? inQuarantineCount(i) : i.documentCount
  const parts = [`${countWords(n)} document${n === 1 ? '' : 's'}`]
  if (i.preparing && i.expectedCount != null) parts.push(progressWords(i.preparedCount, i.expectedCount))
  if (i.releasing) parts.push(releaseWords(i.releasedCount, i.documentCount))
  parts.push(howShort(i.scope), who(i.createdByName))
  return parts.join(' · ')
}

export type Chip = { text: string; tone: 'warn' | 'outline' | '' }
/** The status chips of a row: Release requested, Being prepared, Being released, Released <date>; else Open. */
export function incidentChips(i: Pick<QuarantineIncidentSummary, 'status' | 'releaseRequested' | 'preparing' | 'releasing' | 'closedAt'>, day: (iso: string) => string): Chip[] {
  if (i.status !== 'OPEN') return [{ text: `Released${i.closedAt ? ` ${day(i.closedAt)}` : ''}`, tone: '' }]
  const chips: Chip[] = []
  if (i.releaseRequested) chips.push({ text: 'Release requested', tone: 'warn' })
  if (i.preparing) chips.push({ text: 'Being prepared', tone: 'outline' })
  if (i.releasing) chips.push({ text: 'Being released', tone: 'outline' })
  return chips.length ? chips : [{ text: 'Open', tone: 'outline' }]
}

/** The open group's hint: how an incident starts, for this steward. */
export const startHint = (byFilter: boolean) => (byFilter ? 'Start one with New incident by filter, or from a document' : 'Start one from a document, in its record or the viewer')
export const RELEASED_HINT = 'Kept as history, with who released each document'

// ---- The incident panel ----

/**
 * Who may ask for the whole release (task 0051, 0052): an open incident, prepared, not being released, with no request
 * waiting, something still in force, and every document of a level this person can open (hiddenCount 0). The server
 * refuses the rest (SDV-QUA-010, SDV-QUA-002).
 */
export const mayAskRelease = (i: QuarantineIncident) =>
  i.status === 'OPEN' && !i.preparing && !i.releasing && !i.pendingRequestId && i.documentsInForce > 0 && i.hiddenCount === 0

/**
 * The one-by-one limit: the server allows SINGLE_RELEASES_A_DAY single releases a day per person and incident
 * (SDV-QUA-012). The incident view does not carry today's count yet (open question Q-13): with a count, the line says
 * "n of 25"; without, only the limit. The one place this line is made.
 */
export const SINGLE_RELEASES_A_DAY = 25
export const oneByOneLine = (today?: number | null) =>
  today == null ? `Releases one by one: up to ${SINGLE_RELEASES_A_DAY} a day` : `Releases one by one today: ${today} of ${SINGLE_RELEASES_A_DAY}`

/** "In quarantine": while prepared, every document caught; else "3 documents of 14". */
export function inQuarantineWords(i: QuarantineIncident): string {
  if (i.preparing) { const n = inQuarantineCount(i); return `${countWords(n)} document${n === 1 ? '' : 's'}` }
  return `${countWords(i.documentsInForce)} document${i.documentsInForce === 1 ? '' : 's'} of ${countWords(i.documentCount)}`
}

/** Task 0114b: the declined banner's sentence, for the person who asked (the server sends it to them only). */
export function declinedWords(d: NonNullable<QuarantineIncident['declinedRelease']>, when: (iso: string) => string): string {
  return `${who(d.declinedByName, 'A Business admin')} declined your request to release the whole incident${d.declinedAt ? ` ${when(d.declinedAt)}` : ''}${d.reason ? `: “${d.reason}”` : '.'}`
}
/** The waiting request's sentence: a Business admin decides it under For you. */
export function pendingWords(i: Pick<QuarantineIncident, 'pendingRequestedByName' | 'pendingExpiresAt'>, when: (iso: string) => string): string {
  return `${who(i.pendingRequestedByName)} asked to release the whole incident. A Business admin decides it under For you${i.pendingExpiresAt ? `; it expires ${when(i.pendingExpiresAt)} if nobody does` : ''}.`
}
/** Documents at levels this person can't open: counted, never listed. */
export const hiddenLead = (n: number) => `${plural(n, 'document')} not shown:`
export const hiddenWords = (n: number) =>
  `${n === 1 ? 'it is' : 'they are'} at a level you can't open. A Restricted steward reviews ${n === 1 ? 'it' : 'them'}, and only they can ask to release the whole incident.`
