import type { QuarantineIncident, QuarantineIncidentSummary, QuarantineSummary } from './liveApi'
import { countWords, inQuarantineCount, plural, progressWords, releaseWords } from './quarantineWords'

// Task 0115 (SPEC §7, board QuarantineV2, IpadV2 "Quarantine"): the rules and words of the v2 Quarantine page, kept
// apart from the screen so they can be tested: the tiles, the list's groups and rows, the incident panel's banners and
// who may ask for a whole release. quarantineWords.ts keeps the older words (counts, filter checks, export note) that
// the record panel and the viewer share. The server decides every rule again.

// ---- The tiles (task 0118, 0115b: the server's summary, Q-13) ----

export type QuarantineTileId = 'held' | 'open' | 'requested' | 'released'
/** SPEC §7: the four tiles (board QuarantineV2). Task 0120 item 1: neutral tiles, no kind colour. */
export const QUARANTINE_TILES: { id: QuarantineTileId; label: string }[] = [
  { id: 'held', label: 'Documents held now' },
  { id: 'open', label: 'Open incidents' },
  { id: 'requested', label: 'Release requested' },
  { id: 'released', label: 'Released, last 30 days' },
]
/** "Released, last 30 days": incidents closed (released) within this many days, from closedAt (the server counts the same). */
export const RELEASED_WINDOW_DAYS = 30

const DAY_MS = 86_400_000
/** Released, and closed within the last RELEASED_WINDOW_DAYS days (a release without a date counts as not recent). */
export function releasedRecently(i: Pick<QuarantineIncidentSummary, 'status' | 'closedAt'>, now = Date.now()): boolean {
  if (i.status === 'OPEN' || !i.closedAt) return false
  const t = new Date(i.closedAt).getTime()
  return !Number.isNaN(t) && now - t <= RELEASED_WINDOW_DAYS * DAY_MS
}
export const isOpen = (i: Pick<QuarantineIncidentSummary, 'status'>) => i.status === 'OPEN'

/** The summary as the page holds it: the server's counts, or still loading, or not loaded. */
export type SummaryState = QuarantineSummary | 'loading' | 'failed'
export const TILE_LOADING = '…'
export const TILE_LOADING_NOTE = 'Counting…'
export const TILE_FAILED = '—'
export const TILE_FAILED_NOTE = "The counts didn't load. They come back when the page reloads."
/** A tile's count as shown, and its hover note when there is no number. */
export type TileCount = { text: string; title?: string }

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0

/**
 * The four tile counts (SPEC §7), exact, from GET /api/v1/quarantine/summary (task 0118, Q-13): the server counts every
 * incident the person may know of, with the list's rule, and never a document of a level they can't open. While the
 * summary loads the tiles say so; when it didn't load, or a count is missing or not a whole number, the tile shows no
 * number (fail closed): never a number guessed from the loaded pages.
 */
/**
 * Task 0120 item 1: the yellow "needs you" mark. Only Open incidents waits for the person on this page (a steward
 * reviews and releases their documents); documents held are the same incidents counted by document, a release request
 * waits for a Business admin (in For you), and released ones are history. Only a known count above zero: while the
 * summary loads or when it didn't load, no tile is marked.
 */
export function quarantineTileNeedsYou(id: QuarantineTileId, s: SummaryState): boolean {
  return id === 'open' && typeof s === 'object' && whole(s.openIncidents) && s.openIncidents > 0
}

export function quarantineTileCounts(s: SummaryState): Record<QuarantineTileId, TileCount> {
  const pick = (n: unknown): TileCount =>
    s === 'loading' ? { text: TILE_LOADING, title: TILE_LOADING_NOTE }
      : s !== 'failed' && whole(n) ? { text: countWords(n) } : { text: TILE_FAILED, title: TILE_FAILED_NOTE }
  const v = typeof s === 'object' ? s : null
  return {
    held: pick(v?.documentsHeld),
    open: pick(v?.openIncidents),
    requested: pick(v?.releaseRequested),
    released: pick(v?.releasedLast30Days),
  }
}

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
 * (SDV-QUA-012). Task 0118 (0115b): the incident view carries this person's count of the last 24 hours
 * (singleReleasesToday, the limit check's own count), so the line says "today: n of 25". Without a whole number (an
 * older answer) it says only the limit, never a guessed n. The one place this line is made.
 */
export const SINGLE_RELEASES_A_DAY = 25
export const oneByOneLine = (today?: number | null) =>
  whole(today) ? `Releases one by one today: ${countWords(today)} of ${SINGLE_RELEASES_A_DAY}` : `Releases one by one: up to ${SINGLE_RELEASES_A_DAY} a day`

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
