import type { Capability, SearchMode } from './model'
import type { AreaGroup } from './ui'
import type { DecidedRequest, HoldDocument, LegalHold, RestrictionsOverview } from './liveApi'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0116 (SPEC §9, boards AdminRules, AdminOversight, IpadV2): the Business admin's Admin area, its rules in words,
 * kept apart from the screens so they can be tested. The page addresses (#/governance/<tab>) stay as they were.
 */

// ---- The area: three groups, each with its pages ----

/** Group tabs above the page tabs (AreaFrame). Every page tab of the area is in exactly one group, in this order. */
export const ADMIN_GROUPS: AreaGroup[] = [
  { id: 'access', label: 'Access', tabs: ['roles', 'notifications'] },
  { id: 'rules', label: 'Records rules', tabs: ['metadata', 'retention'] },
  { id: 'oversight', label: 'Oversight', tabs: ['holds', 'restrictions', 'decisions', 'reports', 'audit-report', 'licence'] },
]

/** The one line under each page's title. */
export const ADMIN_LEDE: Record<string, string> = {
  roles: 'Changes apply the next time each person does something. Every change is recorded in the audit.',
  notifications: 'Messages say the event, counts, times and a link. An e-mail may name the record’s identifier, never for a Highly Confidential record; Teams and Slack never name it.',
  metadata: 'IT adds the fields a sending system sends. They appear here once it has.',
  retention: 'A new rule applies to documents that arrive after it starts. Documents already stored keep the rule they arrived with.',
  holds: 'Held documents are never deleted by the keeping rule and can’t be quarantined or changed until released.',
  restrictions: 'Everything restricted, in one place. Read only: each part links to the page where it is changed.',
  decisions: 'Decisions by every Business admin in the last 30 days, newest first (at most 50). Waiting requests are in For you.',
  reports: 'Counts only. No document contents, titles or names.',
  'audit-report': `A sealed copy of the audit for a period, to hand to an auditor. Nobody can change what ${PRODUCT_NAME} recorded.`,
  licence: 'What your licence allows and how much of it this entity uses.',
}

// ---- Roles and permissions ----

/** The roles a customer manages. Platform operations is the service provider's role and is not listed. */
export const PEOPLE_ROLES: { name: string; purpose: string; claim: string; changeable: boolean }[] = [
  { name: 'Business user', purpose: 'Find records and read their documents', claim: 'BUSINESS_USER', changeable: true },
  { name: 'Document steward', purpose: 'Everything a business user does, plus download and permanent redaction', claim: 'DOCUMENT_STEWARD', changeable: true },
  { name: 'Restricted steward', purpose: 'Everything a document steward does, plus highly confidential documents. Never also an admin', claim: 'RESTRICTED_STEWARD', changeable: false },
  { name: 'Business admin', purpose: 'Rules for roles, keeping documents and search fields', claim: 'BUSINESS_ADMIN', changeable: false },
  { name: 'IT', purpose: 'Storage, sign-in and the systems that send documents', claim: 'IT_ADMIN', changeable: false },
]

/** Document actions in words. "Search records and open documents" is always on (search and view). */
export const ROLE_ACTIONS: { label: string; capability?: Capability; permanent?: boolean }[] = [
  { label: 'Search records and open documents' },
  { label: 'Download the PDF', capability: 'DOWNLOAD_CURRENT_PDF' },
  { label: 'Print', capability: 'PRINT_DOCUMENT' },
  { label: 'Add tags', capability: 'ADD_DOCUMENT_TAG' },
  { label: 'Add comments', capability: 'ADD_DOCUMENT_COMMENT' },
  { label: 'Permanently redact', capability: 'PERMANENT_REDACTION', permanent: true },
]

/** The roles whose actions a Business admin may change, in the board's order. */
export const ROLE_COLUMNS = [{ code: 'BUSINESS_USER', name: 'Business user' }, { code: 'DOCUMENT_STEWARD', name: 'Document steward' }]

export type RoleMatrix = Record<string, Record<string, boolean>>
/** True when the switches differ from what is stored (a switch missing on one side counts as off). */
export function policyChanged(draft: RoleMatrix, saved: RoleMatrix): boolean {
  for (const col of ROLE_COLUMNS) for (const a of ROLE_ACTIONS) {
    if (!a.capability) continue
    if (!!draft[col.code]?.[a.capability] !== !!saved[col.code]?.[a.capability]) return true
  }
  return false
}

// ---- Search fields ----

/** How a field matches, in words. Starts with and Contains ignore case on the server; Exact follows the stored form. */
export const MATCH_WORDS: Record<SearchMode, string> = { EXACT: 'Exact, any case', PREFIX: 'Starts with, any case', PARTIAL: 'Contains, any case' }
export const MATCH_CHOICES: { mode: SearchMode; label: string; example: string }[] = [
  { mode: 'EXACT', label: 'Exact', example: 'Must match all of it' },
  { mode: 'PREFIX', label: 'Starts with', example: '“Pat” finds Patel' },
  { mode: 'PARTIAL', label: 'Contains', example: '“tel” finds Patel' },
]
/** A sensitive field is matched on its whole value only (task 0079). */
export const SENSITIVE_MATCH = 'Whole value only, any case'
/** The server's largest page of search results: BusinessExperienceService.MAX_LIMIT; change both together. */
export const MAX_PAGE_SIZE = 50
export const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
/** The order with the field at index moved one place up (-1) or down (+1); null when it can't move that way. */
export function moveKey(keys: string[], index: number, by: -1 | 1): string[] | null {
  const to = index + by
  if (index < 0 || index >= keys.length || to < 0 || to >= keys.length) return null
  const next = [...keys]
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}
/** How a field matches, as the table says it: a dash when nobody searches by it. */
export function matchWords(f: { searchable: boolean; searchMode: SearchMode }, sensitive: boolean): string {
  if (!f.searchable) return '—'
  return sensitive ? SENSITIVE_MATCH : MATCH_WORDS[f.searchMode]
}

// ---- Keeping documents (task 0009 Part A) ----
// The API keeps days. A year is 365 days and a month 30 days, both ways: "7 years" is 2,555 days, and 2,555 days reads
// back as "7 years". A number of days that is not whole years or months reads as days.

export type PeriodUnit = 'years' | 'months' | 'days' | 'forever'
const DAYS_PER: Record<Exclude<PeriodUnit, 'forever'>, number> = { years: 365, months: 30, days: 1 }
/** The API's upper limit for a rule, in days. */
export const MAX_KEEP_DAYS = 36500
/** The longest "Why this changed" the server takes. */
export const KEEP_WHY_MAX = 1000

export const toDays = (amount: number, unit: Exclude<PeriodUnit, 'forever'>) => amount * DAYS_PER[unit]
const plural = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`
/** Days as the largest whole unit: 2555 → { 7, years }. */
export function fromDays(days: number): { amount: number; unit: Exclude<PeriodUnit, 'forever'> } {
  if (days % 365 === 0) return { amount: days / 365, unit: 'years' }
  if (days % 30 === 0) return { amount: days / 30, unit: 'months' }
  return { amount: days, unit: 'days' }
}
export function ruleWords(days: number | null, indefinite: boolean): string {
  if (indefinite || days == null) return 'Keep forever'
  const { amount, unit } = fromDays(days)
  return `Keep for ${plural(amount, unit.slice(0, -1))}`
}
/** The days a typed rule means: null for Forever, NaN when the amount isn't a whole number from 1. */
export function keepDays(amount: string, unit: PeriodUnit): number | null {
  if (unit === 'forever') return null
  const n = Number(amount)
  return amount.trim() !== '' && Number.isInteger(n) && n >= 1 ? toDays(n, unit) : NaN
}
export function keepPeriodValid(amount: string, unit: PeriodUnit): boolean {
  if (unit === 'forever') return true
  const days = keepDays(amount, unit)
  return days != null && Number.isFinite(days) && days >= 1 && days <= MAX_KEEP_DAYS
}
/** The line under the period: what it means, or what is wrong. */
export function keepPeriodHint(amount: string, unit: PeriodUnit): string {
  if (unit === 'forever') return 'Documents are never deleted.'
  if (keepPeriodValid(amount, unit)) return `${(keepDays(amount, unit) as number).toLocaleString('en-GB')} days. Or choose “Forever”.`
  return `Enter a whole number, at most ${MAX_KEEP_DAYS.toLocaleString('en-GB')} days in all.`
}
/** A new rule needs a valid period, a reason and the approval tick. */
export const keepReady = (amount: string, unit: PeriodUnit, why: string, approved: boolean) => keepPeriodValid(amount, unit) && why.trim().length > 0 && approved
/** Rules written by the installation itself, not by a person. */
export const byInstallation = (createdBy: string) => createdBy === 'SYSTEM_MIGRATION'
/**
 * Who set a rule. The person's name is kept with each rule from task 0019's follow-up (migration 022); older rules have
 * none and say "A Business admin". The technical sign-in ID is never shown.
 */
export const setByWords = (r: { createdBy: string; createdByDisplayName?: string | null }) =>
  byInstallation(r.createdBy) ? 'Set at installation' : r.createdByDisplayName?.trim() || 'A Business admin'

// ---- Legal holds ----

/**
 * Task 0118 (0116b): which holds this page shows, when there is more than one page: "Showing 51–100 of 230". `page`
 * counts from 0; the server sends 50 a page and the real total.
 */
export const HOLD_PAGE = 50
export function holdRangeWords(total: number, page: number, shown: number): string {
  if (shown === 0 || (page === 0 && shown >= total)) return ''
  const first = page * HOLD_PAGE + 1
  return `Showing ${first}–${first + shown - 1} of ${total}`
}
/**
 * The name of the record's identifier for the hold form: the one the found documents or the holds in place carry
 * (task 0116: the open point "fixed as Contract number"), else today's "Contract number".
 */
export function holdLabel(found: Pick<HoldDocument, 'primaryIdentifierLabel'>[] | null, holds: Pick<LegalHold, 'primaryIdentifierLabel'>[] | null): string {
  return found?.find((d) => d.primaryIdentifierLabel)?.primaryIdentifierLabel ?? holds?.find((h) => h.primaryIdentifierLabel)?.primaryIdentifierLabel ?? 'Contract number'
}
/** The documents that will be held: not on hold yet and not unticked. */
export function documentsToHold(found: HoldDocument[], unticked: ReadonlySet<string>): HoldDocument[] {
  return found.filter((d) => !d.onHold && !unticked.has(d.documentId))
}
/** The hold button: "Hold 2 documents". */
export const holdButtonWords = (n: number) => (n === 0 ? 'Hold documents' : `Hold ${n} document${n === 1 ? '' : 's'}`)
/** A hold reason: 3 to 500 characters (the server's limits). */
export const HOLD_REASON_MIN = 3
export const HOLD_REASON_MAX = 500
export const holdReady = (toHold: number, reason: string, busy: boolean) => toHold > 0 && reason.trim().length >= HOLD_REASON_MIN && !busy

// ---- Restrictions ----

/** The six tiles: counts only, never a document or a reason. */
/**
 * Task 0120 item 1: neutral tiles. Only "Lowering requests waiting" waits for this Business admin (they decide it in
 * For you), so only it carries the yellow "needs you" mark, and only when it is above zero.
 */
export function restrictionTiles(o: RestrictionsOverview): { label: string; count: number; needs: boolean }[] {
  return [
    { label: 'Restricted documents', count: o.confidential + o.highlyConfidential, needs: false },
    { label: 'Records with a record level', count: o.restrictedRecords, needs: false },
    { label: 'Level changes, 30 days', count: o.levelChanges, needs: false },
    { label: 'Lowering requests waiting', count: o.lowerings.waiting, needs: o.lowerings.waiting > 0 },
    { label: 'Legal holds', count: o.legalHolds.holds, needs: false },
    { label: 'Open quarantine incidents', count: o.quarantine.incidents, needs: false },
  ]
}
/** The levels by sending system, all of them or the one chosen. */
export function levelsShown(o: Pick<RestrictionsOverview, 'levels'>, system: string): RestrictionsOverview['levels'] {
  return system ? o.levels.filter((l) => l.sendingSystem === system) : o.levels
}

// ---- Decisions made ----

export const decisionWords = (d: Pick<DecidedRequest, 'decision'>) => (d.decision === 'APPROVE' ? 'Approved' : 'Declined')
/** The record a decision was about: its identifier, or a dash when Vero can't name it. */
export const decidedRecord = (d: Pick<DecidedRequest, 'primaryIdentifier'>) => d.primaryIdentifier ?? '—'
