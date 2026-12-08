import { isoDay } from './searchRouting'

// Task 0112 (SPEC §4, board RecordsC "Typing a date"): dates typed in the Records search box. Vero reads a phrase such
// as "closing date 11/01 to 11/30", "last 30 days", "November" or "since 11/01" as a date filter on one of the
// source's DATE fields, or on Received / Last updated, and shows how it read it before Enter. Anything it can't read
// is searched as the words typed.
//
// Days are typed month/day (US order, as the boards show "11/01"): the code base has no customer date-format setting.
// They are shown as fmtDate shows them ("1 Nov 2026"). A year left out is the current year. Nothing here guesses:
// an impossible day (02/31), a range that runs backwards, or "since" a day still to come is not a date.

export type DateFieldRef = { key: string; label: string }
/** Where the date applies: one of the source's DATE fields, or Vero's own Received / Last updated. */
export type DateTarget = { kind: 'field'; key: string; label: string } | { kind: 'received'; label: 'Received' } | { kind: 'updated'; label: 'Last updated' }
export type DateReading = {
  target: DateTarget
  /** yyyy-mm-dd, both ends (a single day has from === to). */
  from: string
  to: string
  /** "Closing date 1 Nov 2026 – 30 Nov 2026". */
  words: string
  /** A month name alone, with no field and no year ("May"): it may as well be a name, so Enter searches the words. */
  ambiguous: boolean
}

const RECEIVED: DateTarget = { kind: 'received', label: 'Received' }
const UPDATED: DateTarget = { kind: 'updated', label: 'Last updated' }

const MONTH_NAMES: string[][] = [
  ['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'], ['may'], ['june', 'jun'],
  ['july', 'jul'], ['august', 'aug'], ['september', 'sept', 'sep'], ['october', 'oct'], ['november', 'nov'], ['december', 'dec'],
]
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The longest "last N days" Vero reads (a year and a day). */
export const LAST_DAYS_MAX = 366

/** "1 Nov 2026": the same words as fmtDate (ui.tsx). */
export const dayWords = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${SHORT[m - 1]} ${y}`
}

/** A real calendar day as yyyy-mm-dd, or null (31/02 is not a day). */
function validDay(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d) || y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1) return null
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return isoDay(date)
}

/** "11/01", "11/1/2026", "11/01/26" (month first). */
function typedDay(token: string, today: Date): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(token)
  if (!m) return null
  const year = m[3] === undefined ? today.getFullYear() : m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
  return validDay(year, Number(m[1]), Number(m[2]))
}

function monthIndex(word: string): number {
  return MONTH_NAMES.findIndex((names) => names.includes(word))
}

const lastDayOfMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate()

type Phrase = { from: string; to: string; monthOnly: boolean }

/** The date phrase alone (the field already taken off), or null. */
function phrase(text: string, today: Date): Phrase | null {
  const t = text.replace(/^(on|from|in|:)\s*/, '').trim()
  if (!t) return null
  const todayIso = isoDay(today)
  if (t === 'today') return { from: todayIso, to: todayIso, monthOnly: false }
  if (t === 'yesterday') { const d = new Date(today); d.setDate(d.getDate() - 1); const y = isoDay(d); return { from: y, to: y, monthOnly: false } }
  if (t === 'this month') return { from: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: todayIso, monthOnly: false }
  const last = /^(?:the )?last (\d{1,3}) days?$/.exec(t)
  if (last) {
    const n = Number(last[1])
    if (n < 1 || n > LAST_DAYS_MAX) return null
    const d = new Date(today); d.setDate(d.getDate() - (n - 1))
    return { from: isoDay(d), to: todayIso, monthOnly: false }
  }
  const since = /^since (\S+)$/.exec(t)
  if (since) {
    const from = typedDay(since[1], today)
    // "Since" a day still to come would run backwards.
    return from && from <= todayIso ? { from, to: todayIso, monthOnly: false } : null
  }
  const range = /^(\S+)\s*(?:to|until|through|–|-)\s*(\S+)$/.exec(t)
  if (range) {
    const from = typedDay(range[1], today)
    const to = typedDay(range[2], today)
    return from && to && from <= to ? { from, to, monthOnly: false } : null
  }
  const month = /^([a-z]+)(?:\s+(\d{4}))?$/.exec(t)
  if (month) {
    const m0 = monthIndex(month[1])
    if (m0 < 0) return null
    const y = month[2] ? Number(month[2]) : today.getFullYear()
    const from = validDay(y, m0 + 1, 1)
    const to = validDay(y, m0 + 1, lastDayOfMonth(y, m0))
    return from && to ? { from, to, monthOnly: !month[2] } : null
  }
  const one = typedDay(t, today)
  return one ? { from: one, to: one, monthOnly: false } : null
}

/** The field the text starts with (the longest label that fits), and the rest of the text. */
function namedTarget(text: string, dateFields: DateFieldRef[]): { target: DateTarget; rest: string } | null {
  const names: { name: string; target: DateTarget }[] = [
    ...dateFields.map((f) => ({ name: f.label.trim().toLocaleLowerCase(), target: { kind: 'field', key: f.key, label: f.label } as DateTarget })),
    { name: 'received', target: RECEIVED },
    { name: 'last updated', target: UPDATED },
    { name: 'updated', target: UPDATED },
  ].filter((n) => n.name.length > 0).sort((a, b) => b.name.length - a.name.length)
  for (const n of names) {
    if (text === n.name) return { target: n.target, rest: '' }
    if (text.startsWith(n.name) && /^[\s:]/.test(text.slice(n.name.length))) return { target: n.target, rest: text.slice(n.name.length).replace(/^[\s:]+/, '') }
  }
  return null
}

/**
 * How Vero reads the typed text as a date filter, or null when it isn't one. With no field named, the date is
 * Received (when the submission arrived), as Needs attention uses it.
 */
export function readTypedDate(text: string, dateFields: DateFieldRef[], today: Date = new Date()): DateReading | null {
  const t = text.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  if (!t || t.length > 100) return null
  const named = namedTarget(t, dateFields)
  const target = named?.target ?? RECEIVED
  const p = phrase(named ? named.rest : t, today)
  if (!p) return null
  const span = p.from === p.to ? dayWords(p.from) : `${dayWords(p.from)} – ${dayWords(p.to)}`
  return { target, from: p.from, to: p.to, words: `${target.label} ${span}`, ambiguous: !named && p.monthOnly }
}

/**
 * Whether the reading can be applied. The server matches a source's DATE field one day at a time (exact), so a range
 * on such a field can't be searched; Received and Last updated take any range.
 */
export const readingApplies = (r: DateReading) => r.target.kind !== 'field' || r.from === r.to
