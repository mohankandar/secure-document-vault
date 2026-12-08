import type { Field, RecordItem } from './model'
import { QUICK_RANGES, quickRange, rangeLabel, type Range } from './searchRouting'
import { dayWords } from './typedDates'

// Task 0112 (SPEC §4, board RecordsC): the Records search as a set of filters, and the words the filter row, the
// All filters panel and the count line use. Pure, so it can be tested without a browser.

export type Criteria = Record<string, string>
/**
 * One search of one sending system. received: when the submission arrived (server dateFrom/dateTo); updated: last
 * activity (lastUpdatedFrom/To); incompleteOnly: only records with missing documents; anywhere (task 0022): text
 * searched in every searchable field. A source DATE field is a criterion of one day (yyyy-mm-dd), as the server
 * matches it.
 */
export type Applied = { sourceId: string; c: Criteria; received: Range; updated: Range; incompleteOnly?: boolean; anywhere?: string }
export const NO_RANGE: Range = { from: '', to: '' }
export const emptyApplied = (sourceId: string): Applied => ({ sourceId, c: {}, received: NO_RANGE, updated: NO_RANGE })

/** A date range alone is enough: the server lists every record in it, page by page. */
export const hasCriteria = (a: Pick<Applied, 'c' | 'received' | 'updated' | 'incompleteOnly' | 'anywhere'>) =>
  Object.values(a.c).some((v) => v.trim()) || !!a.anywhere?.trim() || !!a.incompleteOnly || [a.received, a.updated].some((r) => !!r.from || !!r.to)

/** How many filters are in use (the N of "Filters · N" and "All filters · N"); the source itself is not one. */
export function filterCount(a: Applied | null): number {
  if (!a) return 0
  return Object.values(a.c).filter((v) => v.trim()).length + (a.anywhere?.trim() ? 1 : 0) + (a.incompleteOnly ? 1 : 0)
    + (a.received.from || a.received.to ? 1 : 0) + (a.updated.from || a.updated.to ? 1 : 0)
}

/** The filter row's short word for how a field matches: exact, contains, starts with; a sensitive one: whole name. */
export function matchWord(f: Field): string | undefined {
  if (f.type === 'DATE') return undefined
  if (f.sensitive) return 'whole name'
  if (f.partialAsPrefix || f.mode === 'PREFIX') return 'starts with'
  return f.mode === 'PARTIAL' ? 'contains' : 'exact'
}

/** The All filters panel's hint: "Exact · digits only", "Contains · any part", "Starts with · first letters", "Protected · whole value only". */
export function panelHint(f: Field): string {
  if (f.type === 'DATE') return 'One day'
  if (f.sensitive) return 'Protected · whole value only'
  const prefix = f.partialAsPrefix || f.mode === 'PREFIX'
  const word = prefix ? 'Starts with' : f.mode === 'PARTIAL' ? 'Contains' : 'Exact'
  const detail = f.normalizationRaw === 'DIGITS_ONLY' ? 'digits only' : prefix ? 'first letters' : f.mode === 'PARTIAL' ? 'any part' : ''
  // Contains asked, but the database can only search from the beginning (task 0078).
  const note = f.partialAsPrefix ? ' (Contains isn’t set up)' : ''
  return (detail ? `${word} · ${detail}` : word) + note
}

/** A field's value on its filter button and chip ("1 Nov 2026" for a date field). */
export const fieldValueWords = (f: Field | undefined, value: string) => (f?.type === 'DATE' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayWords(value) : value.trim())

/** A range on its filter button: a quick range by its name ("last 30 days"), else "1 Nov – 15 Nov". */
export function rangeWords(r: Range, name: string, today: Date = new Date()): string {
  const quick = QUICK_RANGES.find((q) => { const x = quickRange(q, today); return x.from === r.from && x.to === r.to })
  return quick ? quick.charAt(0).toLowerCase() + quick.slice(1) : (rangeLabel(name, r, today) ?? '').slice(name.length + 1)
}

/** The fields an "anywhere" search matched in, in the order they first appear on the page (the count line's "matched in …"). */
export function matchedIn(matched: { displayLabel: string }[][]): string[] {
  const out: string[] = []
  for (const list of matched) for (const m of list) if (!out.includes(m.displayLabel)) out.push(m.displayLabel)
  return out
}

/** "A", "A and B", "A, B and C". */
export function andList(words: string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** "3 records", "25+ records" (more on the next page), "1 record". */
export const recordCount = (n: number, more: boolean) => `${n}${more ? '+' : ''} record${n === 1 && !more ? '' : 's'}`

/**
 * Task 0112: Sort is of the page shown (the server sends best match first for "anywhere", else newest first).
 * Task 0117 (board RecordsC): also by the record's primary identifier (its first identifier), numbers in order; a
 * record without one goes last. Best match exists only for an "anywhere" search; otherwise it reads as newest first.
 */
export type SortKey = 'best' | 'updated' | 'identifier'
export const effectiveSort = (key: SortKey, anywhere: boolean): SortKey => (key === 'best' && !anywhere ? 'updated' : key)
export function sortPage<T extends Pick<RecordItem, 'updatedAt' | 'identifiers'>>(rows: T[], key: SortKey): T[] {
  if (key === 'best') return rows
  if (key === 'identifier') {
    const id = (r: T) => r.identifiers[0]?.value ?? ''
    return [...rows].sort((a, b) => (id(a) === '' ? 1 : 0) - (id(b) === '' ? 1 : 0) || id(a).localeCompare(id(b), undefined, { numeric: true, sensitivity: 'base' }))
  }
  return [...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/**
 * Task 0112 (Q-9, owner: option B): whether a document card may ask for its first-page picture. Only with VIEW_PDF,
 * only for a document of a known level below Highly Confidential, and never for a quarantined one (restricted and
 * temporarily unavailable documents are not cards at all). Fail closed: an unknown level gets no picture.
 */
export function mayShowPicture(d: { level?: string; quarantined?: boolean }, canViewPdf: boolean): boolean {
  return canViewPdf && !d.quarantined && (d.level === 'STANDARD' || d.level === 'CONFIDENTIAL')
}
