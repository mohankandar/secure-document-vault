import type { SensitivityLevel } from '../api'
import type { AccessRequestKind, BulkItem, DecidedRequest, IncidentReleaseRequest, IncidentReleaseRequestPage, MyRequest, PendingList, PendingRequest, RequesterHistory } from './liveApi'
import { PRODUCT_NAME } from './brand'

// Task 0114 (SPEC §6, boards ForYouV2, ForYouDark, IpadV2 "For you · decision sheet"): the rules and words of For you,
// kept apart from the screen so they can be tested. They replace the old Approvals screen's (task 0030 and later) and
// keep every one of its rules: whole-record, held-redaction and hold-release requests and quarantine releases are
// decided one at a time, never in bulk; at most BULK_MAX at once; nobody decides their own request (the server refuses
// with SDV-APR-006 or SDV-QUA-010). The server decides every rule again.

// ---- Words that may change (open owner question Q-11) ----

/** A decline reason: 3 to 500 characters, as every other reason in Vero. */
export const DECLINE_REASON_MIN = 3
export const DECLINE_REASON_MAX = 500
/**
 * The help line under the decline reason. Today's server takes no decline reason and stores none (open question Q-11),
 * so it never promises that the requester is told why.
 */
export const DECLINE_HELP = 'The requester sees your reason.'
/**
 * The end of the "Needs you" line. Nobody is told when a request expires (the server only audits it; APPROVALS-MAP
 * open point at SensitiveAccessGrantStore.java:105), so it never says "and the requester is told".
 */
export const EXPIRY_NOTE = (days: number) => `requests nobody decides expire after ${plural(days, 'day')}`

// ---- Small words ----

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const and = (parts: string[]) => parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
export const LEVEL: Record<SensitivityLevel, string> = { STANDARD: 'Standard', CONFIDENTIAL: 'Confidential', HIGHLY_CONFIDENTIAL: 'Highly Confidential' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "3 Dec" this year, "3 Dec 2025" another year. */
export function shortDay(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date(now).getFullYear() ? '' : ' ' + d.getFullYear()}`
}
const dayOf = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }
const hhmm = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(t))
/** "today 09:40", "yesterday 16:02", "tomorrow 10:12", else "14 Dec 10:12". */
export function whenAt(iso: string | number, now = Date.now()): string {
  const t = typeof iso === 'number' ? iso : new Date(iso).getTime()
  if (Number.isNaN(t)) return '—'
  const diff = Math.round((dayOf(t) - dayOf(now)) / 86_400_000)
  const name = diff === 0 ? 'today' : diff === -1 ? 'yesterday' : diff === 1 ? 'tomorrow' : shortDay(new Date(t).toISOString(), now)
  return `${name} ${hhmm(t)}`
}

/** "10 min", "2 h", "2 days": how long a request has waited. */
export function waitedFor(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
  if (m < 60) return `${Math.max(1, m)} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h`
  const d = Math.floor(h / 24)
  return `${d} day${d === 1 ? '' : 's'}`
}

// ---- The tiles: kinds with counts ----

export type TileId = 'DOWNLOAD' | 'PRINT' | 'LOWER' | 'HOLD' | 'RELEASE'
/** SPEC §6: Downloads, Prints, Lower level, Legal holds, Quarantine releases. Task 0120 item 1: neutral tiles, no kind colour. */
export const TILES: { id: TileId; label: string }[] = [
  { id: 'DOWNLOAD', label: 'Downloads' },
  { id: 'PRINT', label: 'Prints' },
  { id: 'LOWER', label: 'Lower level' },
  { id: 'HOLD', label: 'Legal holds' },
  { id: 'RELEASE', label: 'Quarantine releases' },
]
/**
 * Task 0120 item 1 (SPEC rule: yellow only for "needs you"): every request on these tiles waits for this approver's
 * decision, so a tile with one or more carries the mark; a zero never does.
 */
export const tileNeedsYou = (count: number) => Number.isInteger(count) && count > 0
/** Lowering a document or a whole contract is "Lower level"; a redaction on hold and a hold release are "Legal holds". */
export function tileOf(kind: AccessRequestKind): TileId {
  switch (kind) {
    case 'DOWNLOAD': return 'DOWNLOAD'
    case 'PRINT': return 'PRINT'
    case 'LOWER_LEVEL': case 'LOWER_RECORD_LEVEL': return 'LOWER'
    default: return 'HOLD'
  }
}

// ---- What waits: access requests and whole-incident release requests in one list ----

export type Waiting =
  | { key: string; type: 'request'; r: PendingRequest; group: string }
  | { key: string; type: 'release'; q: IncidentReleaseRequest; group: string }
export const requestKey = (requestId: string) => 'r:' + requestId
export const releaseKey = (requestId: string) => 'q:' + requestId
/** The contract a request is on (its primary identifier), or "—" when it can't be found. */
const contractOf = (r: { primaryIdentifier: string | null }) => r.primaryIdentifier ?? '—'

/** Every waiting item, in the server's order (oldest first, grouped by contract), the release requests of this page after them. */
export function waitingItems(list: PendingList | null, releases: IncidentReleaseRequest[] | null): Waiting[] {
  const requests: Waiting[] = (list?.groups ?? []).flatMap((g) => g.requests.map((r) => ({ key: requestKey(r.requestId), type: 'request' as const, r, group: contractOf(g) })))
  const rel: Waiting[] = (releases ?? []).map((q) => ({ key: releaseKey(q.requestId), type: 'release' as const, q, group: 'incident:' + q.incidentId }))
  return [...requests, ...rel]
}
export const tileOfItem = (w: Waiting): TileId => (w.type === 'release' ? 'RELEASE' : tileOf(w.r.kind))
export const askedAt = (w: Waiting) => (w.type === 'release' ? w.q.requestedAt : w.r.requestedAt)
export const askedBy = (w: Waiting) => (w.type === 'release' ? w.q.requestedByName : w.r.requester)

/** The people who asked, for "Requested by", in alphabetical order. */
export const requesters = (items: Waiting[]) => [...new Set(items.map(askedBy))].sort((a, b) => a.localeCompare(b))

export type Filter = { tile: TileId | null; requester: string }
export const matches = (w: Waiting, f: Filter) => (!f.tile || tileOfItem(w) === f.tile) && (!f.requester || askedBy(w) === f.requester)

/**
 * The count on each tile, for the person chosen under Requested by. Quarantine releases come a page at a time: with
 * nobody chosen their tile counts the server's total, never the rows of one page.
 */
export function tileCounts(items: Waiting[], requester: string, releasesTotal: number): Record<TileId, number> {
  const counts: Record<TileId, number> = { DOWNLOAD: 0, PRINT: 0, LOWER: 0, HOLD: 0, RELEASE: 0 }
  for (const w of items) if (!requester || askedBy(w) === requester) counts[tileOfItem(w)] += 1
  if (!requester) counts.RELEASE = Math.max(counts.RELEASE, releasesTotal)
  return counts
}

export type Order = 'oldest' | 'newest'
export type ListGroup = { key: string; items: Waiting[] }
/**
 * The list as shown: by contract (each incident on its own) or one list, oldest or newest first. Groups follow their
 * first item in that order. Release requests come a page at a time, so the order is the one of the page loaded.
 */
export function arrange(items: Waiting[], order: Order, grouped: boolean): ListGroup[] {
  const sorted = [...items].sort((a, b) => (order === 'oldest' ? askedAt(a).localeCompare(askedAt(b)) : askedAt(b).localeCompare(askedAt(a))))
  if (!grouped) return sorted.length ? [{ key: '', items: sorted }] : []
  const groups = new Map<string, Waiting[]>()
  for (const w of sorted) groups.set(w.group, [...(groups.get(w.group) ?? []), w])
  return [...groups.entries()].map(([key, its]) => ({ key, items: its }))
}
/** The keys in the order they are shown, for J / K and the next request after a decision. */
export const shownOrder = (groups: ListGroup[]) => groups.flatMap((g) => g.items.map((w) => w.key))

/** After a decision: the next one shown, else the one before, else none (the panel closes). */
export function nextAfter(order: string[], key: string): string | null {
  const i = order.indexOf(key)
  if (i < 0) return order[0] ?? null
  return order[i + 1] ?? order[i - 1] ?? null
}
/** J / K: the next or previous one shown, staying at the ends. */
export function step(order: string[], key: string | null, dir: 1 | -1): string | null {
  if (!order.length) return null
  const i = key ? order.indexOf(key) : -1
  if (i < 0) return dir === 1 ? order[0] : order[order.length - 1]
  return order[Math.min(order.length - 1, Math.max(0, i + dir))]
}

// ---- The "Needs you" line and the counts ----

/** When a waiting access request expires undecided: the tenant's waiting time after it was asked. */
export const expiresAt = (requestedAt: string, pendingExpiryDays: number) => new Date(requestedAt).getTime() + pendingExpiryDays * 86_400_000
/** True when it expires during today (this computer's calendar day). */
export const expiresToday = (expires: number, now = Date.now()) => !Number.isNaN(expires) && dayOf(expires) === dayOf(now)
export function itemExpiresToday(w: Waiting, pendingExpiryDays: number | null, now = Date.now()): boolean {
  if (w.type === 'release') return expiresToday(new Date(w.q.expiresAt).getTime(), now)
  return pendingExpiryDays != null && expiresToday(expiresAt(w.r.requestedAt, pendingExpiryDays), now)
}

export type WaitingSummary = { count: number; oldest: string | null }
/** Task 0049, 0108: the waiting count with the release requests' total from the server, never the rows of one page. */
export function waitingWithReleases(list: PendingList, releases: IncidentReleaseRequestPage | null, now = Date.now()): WaitingSummary {
  const all = [...list.groups.flatMap((g) => g.requests.map((r) => r.requestedAt)), ...(releases?.items ?? []).map((r) => r.requestedAt)]
  const oldest = all.reduce<string | null>((o, at) => (!o || at < o ? at : o), null)
  return { count: list.requestCount + (releases?.total ?? 0), oldest: oldest ? waitedFor(oldest, now) : null }
}

/** SPEC §6: one yellow line "Needs you: N" with the oldest, how many expire today and the expiry rule; or green "All clear". */
export function needsLine(count: number, oldest: string | null, expiringToday: number, pendingExpiryDays: number | null): { tone: 'needs' | 'ok'; head: string; meta: string } {
  if (count <= 0) return { tone: 'ok', head: 'All clear', meta: 'nothing is waiting for your decision' }
  const meta = [oldest ? `oldest ${oldest}` : '', expiringToday > 0 ? `${expiringToday} expire${expiringToday === 1 ? 's' : ''} today` : '', pendingExpiryDays != null ? EXPIRY_NOTE(pendingExpiryDays) : '']
  return { tone: 'needs', head: `Needs you: ${count}`, meta: meta.filter(Boolean).join(' · ') }
}

// ---- One row: a plain sentence ----

/** The kind, in the row's small capitals and the panel's first line. */
export function kindLabel(kind: AccessRequestKind | 'RELEASE'): string {
  switch (kind) {
    case 'DOWNLOAD': return 'Download'
    case 'PRINT': return 'Print'
    case 'LOWER_LEVEL': case 'LOWER_RECORD_LEVEL': return 'Lower level'
    case 'REDACT_HELD': return 'Redact on hold'
    case 'RELEASE_HOLD': return 'Legal hold'
    default: return 'Release'
  }
}
const pagesWords = (n: number | null) => (n == null ? '' : plural(n, 'page'))
/** "one document of 300000000006 (12 pages, received 3 Dec, document 2 of 6)". */
export function documentWords(r: PendingRequest, withContract: boolean, now = Date.now()): string {
  const facts = [pagesWords(r.pageCount), r.receivedAt ? `received ${shortDay(r.receivedAt, now)}` : '', r.position ? `document ${r.position.index} of ${r.position.of}` : ''].filter(Boolean)
  return `one document${withContract && r.primaryIdentifier ? ` of ${r.primaryIdentifier}` : ''}${facts.length ? ` (${facts.join(', ')})` : ''}`
}
const toLevel = (l: SensitivityLevel | null) => (l ? LEVEL[l] : 'a lower level')
/** "wants to download one document (12 pages, received 3 Dec)": what is asked, after the person's name. */
export function requestWhat(r: PendingRequest, withContract: boolean, now = Date.now()): string {
  switch (r.kind) {
    case 'DOWNLOAD': return `wants to download ${documentWords(r, withContract, now)}`
    case 'PRINT': return `wants to print ${documentWords(r, withContract, now)}`
    case 'LOWER_LEVEL': return `asks to lower ${documentWords(r, withContract, now)} to ${toLevel(r.requestedLevel)}`
    case 'LOWER_RECORD_LEVEL': return `asks to lower the whole contract${withContract && r.primaryIdentifier ? ` ${r.primaryIdentifier}` : ''}${r.documentCount != null ? ` (${plural(r.documentCount, 'document')})` : ''} to ${toLevel(r.requestedLevel)}`
    case 'REDACT_HELD': return `asks to permanently redact ${documentWords(r, withContract, now)}, which is on legal hold`
    case 'RELEASE_HOLD': return `asks to release the legal hold on ${documentWords(r, withContract, now)}`
  }
}
export const releaseWhat = (q: IncidentReleaseRequest) => `asks to release ${plural(q.documentCount, 'document')} from quarantine`

/** The level cell: the level, "Confidential → Standard" for a lowering, "Held · …" on legal hold. hc: Highly Confidential is involved. */
/**
 * The level as the row and the panel show it. tone (task 0120 item 3) picks the chip's quiet tint: the level's own
 * (Standard s, Confidential c, Highly Confidential hc, one step stronger), or none when the level isn't known. A change
 * of level takes the tint of the level it starts from; an incident takes its highest level.
 */
export type LevelTone = 's' | 'c' | 'hc' | ''
const TONE: Record<SensitivityLevel, LevelTone> = { STANDARD: 's', CONFIDENTIAL: 'c', HIGHLY_CONFIDENTIAL: 'hc' }
export function levelCell(w: Waiting): { text: string; hc: boolean; tone: LevelTone } {
  if (w.type === 'release') {
    const q = w.q
    const tone: LevelTone = q.highlyConfidential > 0 ? 'hc' : q.confidential > 0 ? 'c' : q.standard > 0 ? 's' : ''
    return { text: levelsShort(q.standard, q.confidential, q.highlyConfidential), hc: tone === 'hc', tone }
  }
  const r = w.r
  if (r.kind === 'LOWER_LEVEL' || r.kind === 'LOWER_RECORD_LEVEL') {
    const from = r.kind === 'LOWER_LEVEL' ? r.ownLevel ?? r.level : r.recordLevel ?? r.level
    return { text: `${from ? LEVEL[from] : '—'} → ${r.requestedLevel ? LEVEL[r.requestedLevel] : '—'}`, hc: from === 'HIGHLY_CONFIDENTIAL', tone: from ? TONE[from] : '' }
  }
  const level = r.level ? LEVEL[r.level] : '—'
  return { text: r.kind === 'REDACT_HELD' || r.kind === 'RELEASE_HOLD' ? `Held · ${level}` : level, hc: r.level === 'HIGHLY_CONFIDENTIAL', tone: r.level ? TONE[r.level] : '' }
}
/** The chip's class: fy-lv and the tone. */
export const levelChipClass = (tone: LevelTone) => `fy-lv${tone ? ` ${tone}` : ''}`
/** "Standard 9 · Confidential 5" (levels with none are left out). */
export function levelsShort(standard: number, confidential: number, highlyConfidential: number): string {
  const parts: [number, string][] = [[standard, 'Standard'], [confidential, 'Confidential'], [highlyConfidential, 'Highly Confidential']]
  const shown = parts.filter(([n]) => n > 0).map(([n, l]) => `${l} ${n}`)
  return shown.length ? shown.join(' · ') : 'No documents'
}

/** The light group header: the contract and who asked, or the incident with its documents. */
export function groupHead(g: ListGroup, now = Date.now()): { head: string; meta: string; mono: boolean } {
  const first = g.items[0]
  if (first.type === 'release') {
    const q = first.q
    const received = q.firstReceivedAt ? ` · received ${shortDay(q.firstReceivedAt, now)}${q.lastReceivedAt && shortDay(q.lastReceivedAt, now) !== shortDay(q.firstReceivedAt, now) ? ` – ${shortDay(q.lastReceivedAt, now)}` : ''}` : ''
    return { head: 'Quarantine incident', meta: `${q.incidentName} · ${plural(q.documentCount, 'document')}${received} · decided on its own`, mono: false }
  }
  const requests = g.items.flatMap((w) => (w.type === 'request' ? [w.r] : []))
  const people = [...new Set(requests.map((r) => r.requester))].join(', ')
  const alone = requests.every(decidedAlone) ? ' · decided one by one' : requests.some((r) => r.scope === 'RECORD') ? ' · whole contract: decided on its own' : ''
  return { head: g.key, meta: `${first.r.primaryIdentifierLabel ? first.r.primaryIdentifierLabel + ' · ' : ''}${plural(g.items.length, 'request')} · ${people}${alone}`, mono: true }
}

// ---- Select several ----

/** At most this many at once (the server's limit, ApprovalsController; SDV-APR-010). */
export const BULK_MAX = 100
/** Decided one at a time, never ticked: a whole contract, a redaction of a document on legal hold (task 0066), the release of a hold (task 0071). */
export const decidedAlone = (r: PendingRequest) => r.scope === 'RECORD' || r.kind === 'REDACT_HELD' || r.kind === 'RELEASE_HOLD'
/** Quarantine releases are never decided in bulk either (there is no bulk call for them). */
export const tickable = (w: Waiting) => w.type === 'request' && !decidedAlone(w.r)
/** Why a row can't be ticked, for its checkbox; null when it can. */
export function untickableWhy(w: Waiting): string | null {
  if (w.type === 'release') return 'Cannot be selected: a quarantine release is decided on its own'
  if (w.r.scope === 'RECORD') return 'Cannot be selected: whole contract'
  if (w.r.kind === 'RELEASE_HOLD') return 'Cannot be selected: release of a legal hold'
  if (w.r.kind === 'REDACT_HELD') return 'Cannot be selected: document on legal hold'
  return null
}
/** Ticks one or more; never more than BULK_MAX in all, never one that can't be ticked. */
export function tick(selected: ReadonlySet<string>, items: Waiting[], on: boolean): Set<string> {
  const next = new Set(selected)
  for (const w of items) {
    if (!on) { next.delete(w.key); continue }
    if (!tickable(w) || next.has(w.key)) continue
    if (next.size >= BULK_MAX) break
    next.add(w.key)
  }
  return next
}

const kindCount = (n: number, r: PendingRequest) => r.kind === 'REDACT_HELD' ? `${n} redaction${n === 1 ? '' : 's'} on hold` : r.kind === 'RELEASE_HOLD' ? `${n} release${n === 1 ? '' : 's'} of holds` : r.kind === 'PRINT' ? `${n} print${n === 1 ? '' : 's'}` : r.kind === 'DOWNLOAD' ? `${n} download${n === 1 ? '' : 's'}` : `${n} lower to ${toLevel(r.requestedLevel)}`
/** "2 downloads, 1 print": the kinds of these requests, most first. */
export function kindsOf(requests: PendingRequest[]): string {
  const counts = new Map<string, { n: number; r: PendingRequest }>()
  for (const r of requests) { const k = r.kind + '|' + (r.requestedLevel ?? ''); const c = counts.get(k); counts.set(k, { n: (c?.n ?? 0) + 1, r }) }
  return [...counts.values()].sort((a, b) => b.n - a.n).map((c) => kindCount(c.n, c.r)).join(', ')
}
/** The bottom bar names exactly what is ticked: "both on 300000000006 · 1 download, 1 print", "3 on … (…) and 2 on … (…)". */
export function tickedSummary(ticked: PendingRequest[]): string {
  const byContract = new Map<string, PendingRequest[]>()
  for (const r of ticked) byContract.set(contractOf(r), [...(byContract.get(contractOf(r)) ?? []), r])
  if (byContract.size === 1) {
    const [[contract, rs]] = [...byContract.entries()]
    return `${rs.length === 1 ? 'on' : rs.length === 2 ? 'both on' : `all ${rs.length} on`} ${contract} · ${kindsOf(rs)}`
  }
  return and([...byContract.entries()].map(([contract, rs]) => `${rs.length} on ${contract} (${kindsOf(rs)})`))
}

// ---- The decision panel ----

/** The panel's first line: "Print · one document", "Lower level · whole contract", "Quarantine release · incident". */
export function panelKind(w: Waiting): string {
  if (w.type === 'release') return 'Quarantine release · incident'
  return `${kindLabel(w.r.kind)} · ${w.r.scope === 'RECORD' ? 'whole contract' : 'one document'}`
}
/** The panel's title: what approving does, in a few words. */
export function panelTitle(w: Waiting): string {
  if (w.type === 'release') return `Release “${w.q.incidentName}”`
  const r = w.r
  switch (r.kind) {
    case 'DOWNLOAD': return 'Download one document'
    case 'PRINT': return 'Print one document'
    case 'LOWER_LEVEL': return `Lower one document to ${toLevel(r.requestedLevel)}`
    case 'LOWER_RECORD_LEVEL': return `Lower ${r.primaryIdentifier ?? 'the whole contract'} to ${toLevel(r.requestedLevel)}`
    case 'REDACT_HELD': return 'Redact one document on legal hold'
    case 'RELEASE_HOLD': return 'Release the legal hold on one document'
  }
}
/** "Dana" from "Dana Ortiz"; a sign-in name without a space stays whole. */
export const firstName = (name: string) => (name.trim().includes(' ') ? name.trim().split(/\s+/)[0] : name.trim())

/**
 * "If you approve: …", from the request's real terms only. A print or download: one use within the tenant's grant
 * window (grantHours, from the server), counted from the approval. A lowering: the levels the server worked out
 * (ownLevel, levelAfter, accessUnchanged). A whole contract: the record's own level is lowered; each document counts at
 * the higher of its own level and its record's (AccessRequestService.lowerRecord sets the record's level, nothing
 * else), so documents the contract receives later count at the new level too unless their own is higher.
 */
export function approveEffect(w: Waiting, grantHours: number | null | undefined, now = Date.now()): string {
  if (w.type === 'release') {
    return `All ${plural(w.q.documentCount, 'document')} of “${w.q.incidentName}” leave quarantine at once and can be opened again by everyone their level allows. It is decided on its own, never with other requests.`
  }
  const r = w.r
  const who = firstName(r.requester)
  const within = grantHours != null && grantHours > 0
    ? `once, within ${plural(grantHours, 'hour')} of your approval (until ${whenAt(now + grantHours * 3_600_000, now)} if you approve now)`
    : `once, within the time ${PRODUCT_NAME} allows after your approval`
  switch (r.kind) {
    case 'PRINT': return `${who} can print this document ${within}. The print is recorded in the audit.`
    case 'DOWNLOAD': return `${who} can download this document ${within}. The download is recorded in the audit.`
    case 'LOWER_LEVEL': {
      const own = r.ownLevel ? `from ${LEVEL[r.ownLevel]} ` : ''
      const first = `The document’s own level goes ${own}to ${toLevel(r.requestedLevel)}.`
      if (r.accessUnchanged === true && r.recordLevel) return `${first} The contract stays at ${LEVEL[r.recordLevel]}, so who can open the document won’t change.`
      if (r.levelAfter) return `${first} It then counts as ${LEVEL[r.levelAfter]}.`
      return first
    }
    case 'LOWER_RECORD_LEVEL': {
      const from = r.recordLevel ? `from ${LEVEL[r.recordLevel]} ` : ''
      const to = toLevel(r.requestedLevel)
      return `The whole contract’s level goes ${from}to ${to}, now and for documents that arrive later on this contract. Each document counts at the higher of its own level and the contract’s, so a document with a higher level of its own keeps it. It is decided on its own, never with other requests.`
    }
    case 'REDACT_HELD': return 'The redaction replaces what everyone sees. The original is kept sealed, for Restricted stewards only, until no legal hold is in place any more, and is then destroyed. It is decided on its own.'
    case 'RELEASE_HOLD': return 'The legal hold is released: the daily cleanup can delete the document when its keeping rule says so, and a sealed original is destroyed. Who asked or who placed the hold can’t approve it. It is decided on its own.'
  }
}

/** "3 requests · 3 approved · none declined": counts only; asked includes the waiting one. Null when the server sent none. */
export function historyWords(h: RequesterHistory | null | undefined): string | null {
  if (!h) return null
  const waiting = Math.max(0, h.asked - h.approved - h.declined - h.expired)
  const parts = [plural(h.asked, 'request'), `${h.approved || 'none'} approved`, `${h.declined || 'none'} declined`]
  if (h.expired > 0) parts.push(`${h.expired} expired`)
  if (waiting > 0) parts.push(`${waiting} waiting`)
  return parts.join(' · ')
}

/** "Also waiting on this contract": the other requests of the same group, by who asked. Release requests have none. */
export function alsoWaiting(w: Waiting, all: Waiting[]): string {
  if (w.type === 'release') return 'Nothing else.'
  const others = all.flatMap((x) => (x.type === 'request' && x.key !== w.key && x.group === w.group ? [x.r] : []))
  if (!others.length) return 'Nothing else.'
  const byWho = new Map<string, PendingRequest[]>()
  for (const r of others) byWho.set(r.requester, [...(byWho.get(r.requester) ?? []), r])
  const lines = [...byWho.entries()].map(([who, rs]) => `${rs.length} from ${who}: ${kindsOf(rs)}`)
  return `${lines.join('; ')}.${others.some(decidedAlone) ? ' A whole-contract or legal-hold request is decided on its own.' : ''}`
}

/** The document card may show the first-page picture: Standard or Confidential, never Highly Confidential, and only to someone who may open it. */
export const mayPicture = (r: PendingRequest, canViewPdf: boolean) => canViewPdf && r.scope === 'DOCUMENT' && !!r.documentId && (r.level === 'STANDARD' || r.level === 'CONFIDENTIAL')
/** "Open in the viewer": the same rule (the server checks it again when the document opens). */
export const mayOpen = mayPicture

// ---- Decline ----

/** What is still missing in the reason, in words; null when it can be sent. */
export function declineReasonProblem(reason: string): string | null {
  const n = reason.trim().length
  if (n < DECLINE_REASON_MIN) return `Write why, at least ${DECLINE_REASON_MIN} characters.`
  if (n > DECLINE_REASON_MAX) return `The reason can be up to ${DECLINE_REASON_MAX} characters.`
  return null
}
export const declineCount = (reason: string) => `${reason.trim().length}/${DECLINE_REASON_MAX}`
/** "Decline Dana Ortiz's print?", "Decline 3 requests?". */
export function declineTitle(items: Waiting[]): string {
  if (items.length !== 1) return `Decline ${plural(items.length, 'request')}?`
  const w = items[0]
  if (w.type === 'release') return `Decline the release of “${w.q.incidentName}”?`
  return `Decline ${w.r.requester}’s ${KIND_NOUN[w.r.kind]}?`
}
const KIND_NOUN: Record<AccessRequestKind, string> = { DOWNLOAD: 'download', PRINT: 'print', LOWER_LEVEL: 'lowering', LOWER_RECORD_LEVEL: 'whole-contract lowering', REDACT_HELD: 'redaction on legal hold', RELEASE_HOLD: 'hold release' }

// ---- After a decision ----

/** The title of the message after deciding. */
export const decidedTitle = (approve: boolean, w: Waiting) => (w.type === 'release' ? (approve ? 'Release approved' : 'Release declined') : approve ? 'Approved' : 'Declined')
/** Task 0044: a bulk item that was not decided, in the catalog's words for its code (never the server's message). */
export function bulkProblemLine(item: BulkItem, r: PendingRequest | undefined, words: (outcome: 'REFUSED' | 'FAILED', code: string | null) => string): string {
  return `${r ? `${kindLabel(r.kind)} on ${r.primaryIdentifier ?? 'a record'} (${r.requester})` : 'A request'}: ${words(item.outcome === 'FAILED' ? 'FAILED' : 'REFUSED', item.code)}`
}

// ---- Keys: A approve, D decline, J / K next and previous; Esc is the panel's own ----

export type PanelKey = 'approve' | 'decline' | 'next' | 'previous'
const TYPING_INPUTS = new Set(['text', 'search', 'email', 'number', 'password', 'tel', 'url', 'date', 'datetime-local', 'month', 'time', 'week', ''])
/** True while the person types: a text box, a text area, a list box or editable text. */
export function isTyping(target: { tagName?: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!target) return false
  if (target.isContentEditable) return true
  const tag = (target.tagName ?? '').toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  return tag === 'INPUT' && TYPING_INPUTS.has((target.type ?? '').toLowerCase())
}
/** The panel's key, or null: never while typing, never with a modifier, never while a dialog is open. */
export function panelKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean }, typing: boolean, dialogOpen: boolean): PanelKey | null {
  if (typing || dialogOpen || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null
  switch (e.key.toLowerCase()) {
    case 'a': return 'approve'
    case 'd': return 'decline'
    case 'j': return 'next'
    case 'k': return 'previous'
    default: return null
  }
}

// ---- Decided recently ----

/** "Download", "Lower to Standard (whole contract)", "Redact on legal hold": a decided request in words. */
export function decidedWhat(d: Pick<DecidedRequest, 'kind' | 'scope' | 'requestedLevel'>): string {
  const what = d.kind === 'REDACT_HELD' ? 'Redact on legal hold' : d.kind === 'RELEASE_HOLD' ? 'Release legal hold' : d.kind === 'PRINT' ? 'Print' : d.kind === 'DOWNLOAD' ? 'Download' : `Lower to ${toLevel(d.requestedLevel)}`
  return d.scope === 'RECORD' ? `${what} (whole contract)` : what
}
/** The folded group's line: "last 30 days · newest: Approved · Download on 300000000006, today 08:40". */
export function decidedMeta(list: DecidedRequest[] | null, now = Date.now()): string {
  if (!list) return 'last 30 days'
  if (!list.length) return 'last 30 days · nothing decided'
  const d = list[0]
  return `last 30 days · newest: ${d.decision === 'APPROVE' ? 'approved' : 'declined'} by ${d.decidedBy} · ${decidedWhat(d)} on ${d.primaryIdentifier ?? '—'}, ${whenAt(d.decidedAt, now)}`
}

// ---- Approval links from e-mail (task 0082) ----
// An Approve or Decline link opens <app>/approvals/link/<token>. The token is kept in this tab's session storage only
// until it is used or put aside, and the address becomes For you without it, so it is in no address bar, history entry
// or log of Vero's. Opening the link decides nothing: its request opens in the decision panel.

export const LINK_TOKEN_KEY = 'vero.approvalLink'
/** Where a link's request opens: For you. */
export const FOR_YOU_HASH = '#/foryou/inbox'

/** The token of a link's path, or null. Tokens are base64url with one dot; nothing else is taken. */
export function linkTokenFromPath(pathname: string): string | null {
  const m = /^\/approvals\/link\/([A-Za-z0-9_-]{8,400}\.[A-Za-z0-9_-]{8,200})\/?$/.exec(pathname)
  return m ? m[1] : null
}

/** Before sign-in: a link's path becomes For you, and its token waits in session storage. True when it was a link. */
export function adoptLinkPath(storage: Pick<Storage, 'setItem'> = window.sessionStorage): boolean {
  const token = linkTokenFromPath(window.location.pathname)
  if (!token) return false
  storage.setItem(LINK_TOKEN_KEY, token)
  window.history.replaceState(null, '', '/' + FOR_YOU_HASH)
  return true
}

/** What the link page answers. message is the server's and is never shown (task 0044): the words come from the code. */
export type LinkView = {
  state: 'READY' | 'DECIDED' | 'ALREADY_DECIDED' | 'REFUSED'
  action: 'APPROVE' | 'DECLINE' | null
  code: string | null
  message: string | null
  decidedAction: string | null
  decidedByName: string | null
  decidedAt: string | null
}

/** The notice's title and tone for a link that can't open its request. */
export function linkWords(v: Pick<LinkView, 'state' | 'action' | 'decidedAction' | 'decidedByName'>): { title: string; tone: 'ok' | 'bad' | 'warn' | '' } {
  const verb = v.action === 'DECLINE' ? 'Decline' : 'Approve'
  switch (v.state) {
    case 'READY': return { title: `From your e-mail: ${verb.toLowerCase()} this request?`, tone: '' }
    case 'DECIDED': return { title: v.decidedAction === 'DECLINED' ? 'Declined.' : 'Approved.', tone: 'ok' }
    case 'ALREADY_DECIDED': {
      const done = v.decidedAction === 'DECLINE' || v.decidedAction === 'DECLINED' ? 'declined' : v.decidedAction === 'APPROVE' || v.decidedAction === 'APPROVED' ? 'approved' : 'decided'
      return { title: v.decidedByName ? `Already ${done} by ${v.decidedByName}.` : `Already ${done}.`, tone: 'warn' }
    }
    default: return { title: 'This link can’t be used.', tone: 'bad' }
  }
}

/** A refused link, in Vero's words for its code (platform-core's ApprovalRefusal names). */
const LINK_REFUSALS: Record<string, string> = {
  LINK_INVALID: 'The link is not valid any more. Decide the request in the list.',
  LINK_NOT_FOR_YOU: 'This link was sent to someone else. Decide the request in the list, if it is yours to decide.',
  REQUEST_UNKNOWN: 'This request isn’t there any more.',
  OWN_REQUEST: 'Nobody decides their own request. Ask another Business admin to decide it.',
  NOT_AN_APPROVER: 'This request isn’t yours to decide. Only a Business admin decides requests.',
  REQUEST_EXPIRED: 'Nobody decided this request in time, so it expired.',
  REASON_REQUIRED: 'This decision needs a reason. Decide the request in the list.',
  REASON_INVALID: 'This decision needs a reason. Decide the request in the list.',
  KEY_UNAVAILABLE: `${PRODUCT_NAME} can’t check links just now. Decide the request in the list, or try the link again later.`,
  APPROVER_CHECK_UNAVAILABLE: `${PRODUCT_NAME} can’t check who may decide just now. Try the link again later.`,
}
export const linkRefusalWords = (code: string | null) => (code && LINK_REFUSALS[code]) || 'Decide the request in the list, if it is still waiting.'

// ---- Updates (Stewards): their own requests and corrected documents sent again ----

/** "Download on 300000000006 is waiting for a Business admin · expires tomorrow 10:12". */
export function waitingOwnLine(r: Pick<MyRequest, 'kind' | 'requestedLevel' | 'primaryIdentifier' | 'expiresAt'>, now = Date.now()): string {
  const what = r.kind === 'REDACT_HELD' ? 'Redaction on legal hold' : r.kind === 'RELEASE_HOLD' ? 'Release of a legal hold' : r.kind === 'PRINT' ? 'Print' : r.kind === 'DOWNLOAD' ? 'Download'
    : r.kind === 'LOWER_LEVEL' ? `Lower to ${toLevel(r.requestedLevel)}` : `Lower the whole contract to ${toLevel(r.requestedLevel)}`
  return `${what}${r.primaryIdentifier ? ` on ${r.primaryIdentifier}` : ''} is waiting for a Business admin · expires ${whenAt(r.expiresAt, now)}`
}
/** A corrected document was sent again (an uncorrected copy; nothing was stored): the words, never the server's message. */
export function sentAgainLine(n: { primaryIdentifier: string | null; primaryIdentifierLabel: string | null; sendingSystem: string | null }): string {
  return `A corrected document was sent again for ${n.primaryIdentifier ? `${n.primaryIdentifierLabel ?? 'record'} ${n.primaryIdentifier}` : 'a record'}${n.sendingSystem ? ` by ${n.sendingSystem}` : ''}. Nothing was stored: only the corrected version is kept.`
}
/** The top bar's count: what needs the approver, plus a Steward's unread updates. tone: yellow only for "needs you". */
export function forYouBadge(needs: number, updates: number): { count: number; tone?: 'needs'; label: string } | null {
  const count = needs + updates
  if (count <= 0) return null
  const parts = [needs > 0 ? `${needs} need${needs === 1 ? 's' : ''} you` : '', updates > 0 ? plural(updates, 'update') : ''].filter(Boolean)
  return { count, tone: needs > 0 ? 'needs' : undefined, label: parts.join(', ') }
}

// ---- Task 0118 (0117c, Q-16 B): For you for a Business user ----
// A Business user asks for an approval by redacting a document on legal hold, which they may do only when a Business
// admin switched PERMANENT_REDACTION on for them. Then the server lists their own requests (and only theirs), and For
// you shows those requests and the notices on them. They decide nothing: only a Business admin decides requests.

/** The page's line for everyone but the Business admin (Stewards, and a Business user): nobody else decides. */
export const FOR_YOU_REQUESTER_LEDE = 'Only a Business admin decides requests. Your own requests and the updates for you are here.'
/** Whoever may have requests of their own: Stewards, and whoever may redact (a Business user once it is switched on). */
export const hasOwnRequests = (can: (c: 'CHANGE_SENSITIVITY_LEVEL' | 'PERMANENT_REDACTION') => boolean) =>
  can('CHANGE_SENSITIVITY_LEVEL') || can('PERMANENT_REDACTION')
/** Who has a For you at all: the Business admin (decisions) and anyone with requests of their own. */
export const mayUseForYou = (capabilities: readonly string[]) =>
  capabilities.includes('APPROVE_SENSITIVE_ACCESS') || hasOwnRequests((c) => capabilities.includes(c))
/** How far back For you lists a person's decided and expired requests. */
export const OWN_DAYS = 30
/** When a request stopped waiting: decided, or (expired with nobody deciding) the end of its wait. */
export const ownTime = (r: Pick<MyRequest, 'status' | 'decidedAt' | 'expiresAt'>) => (r.status === 'EXPIRED' && !r.decidedAt ? r.expiresAt : r.decidedAt ?? r.expiresAt)
/** The person's own requests: waiting ones first (the soonest to expire first), then those of the last OWN_DAYS days, newest first. */
export function ownRequestList(requests: MyRequest[], now = Date.now()): { waiting: MyRequest[]; done: MyRequest[] } {
  const waiting = requests.filter((r) => r.status === 'PENDING').sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))
  const done = requests.filter((r) => r.status !== 'PENDING' && now - new Date(ownTime(r)).getTime() <= OWN_DAYS * 86_400_000)
    .sort((a, b) => ownTime(b).localeCompare(ownTime(a)))
  return { waiting, done }
}
/** The status as the row shows it. */
export function ownStatus(status: MyRequest['status']): { text: string; tone: 'ok' | 'bad' | 'warn' | '' } {
  switch (status) {
    case 'PENDING': return { text: 'Waiting', tone: '' }
    case 'APPROVED': return { text: 'Approved', tone: 'ok' }
    case 'USED': return { text: 'Approved · used', tone: 'ok' }
    case 'DECLINED': return { text: 'Declined', tone: 'bad' }
    default: return { text: 'Expired', tone: 'warn' }
  }
}
/** The row's time: "asked today 09:40 · expires tomorrow 09:40", "declined today 10:00", "expired yesterday 09:40: nobody decided in time". */
export function ownWhen(r: MyRequest, now = Date.now()): string {
  switch (r.status) {
    case 'PENDING': return `asked ${whenAt(r.requestedAt, now)} · expires ${whenAt(r.expiresAt, now)}`
    case 'APPROVED': case 'USED': return `approved ${whenAt(ownTime(r), now)}`
    case 'DECLINED': return `declined ${whenAt(ownTime(r), now)}`
    default: return `expired ${whenAt(ownTime(r), now)}: nobody decided in time`
  }
}
/** "1 waiting for a Business admin · 2 decided or expired in the last 30 days". */
export function ownSummary(waiting: number, done: number): string {
  if (!waiting && !done) return `nothing waiting or decided in the last ${OWN_DAYS} days`
  return [waiting ? `${waiting} waiting for a Business admin` : '', done ? `${done} decided or expired in the last ${OWN_DAYS} days` : ''].filter(Boolean).join(' · ')
}
