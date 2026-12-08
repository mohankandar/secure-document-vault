import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CornerDownLeft, Lock, Search } from 'lucide-react'
import type { RecordSummary } from '../api'
import type { Field, Source } from './model'
import { liveMatches, type RecentRecord } from './liveApi'
import { MODE_WORD, notEverywhere } from './searchRouting'
import { ANYWHERE_MIN, fieldsFor, recentMatches } from './quickSearchRules'
import { LIVE_LIMIT, LIVE_PAUSE_MS, canOpenDocuments, documentWords, everywhereWords, liveMatchedField, protectedHint, shouldLookUp } from './liveMatchRules'
import { readTypedDate, readingApplies, type DateReading } from './typedDates'
import { MatchMark, RestrictedLock, UnavailableMark } from './recordMarks'
import { fmtRel } from './ui'
import { PRODUCT_NAME } from './brand'

// Task 0112 (SPEC §4 "Typing (live matches)", board RecordsC "Typing a name" and "Typing a date"); replaces
// QuickSearch.tsx (task 0022). After 2 characters a list opens under the Records search box with:
//  - how Vero reads a typed date ("Vero reads this as: Closing date 1 Nov 2026 – 30 Nov 2026"), first when there is one;
//  - up to 5 records of the current source from POST /api/v1/business/live-matches, asked once the typing pauses
//    (~250 ms; a newer lookup cancels the one before), each with the field that matched, its document count and
//    "Open documents →";
//  - the protected hint when only a sensitive field could hold the text (else today's "Only by the whole value" line);
//  - "Or only in one field" picks; "Search everywhere for …" (Enter); "Records you opened recently" (no server call).
// Arrow keys move, Enter picks, Escape closes; the box keeps the focus (combobox pattern).

export type LivePick =
  | { kind: 'date'; reading: DateReading }
  | { kind: 'record'; record: RecordSummary; /** "Open documents →": straight to the viewer */ docs: boolean }
  | { kind: 'field'; field: Field }
  | { kind: 'everywhere' }
  | { kind: 'recent'; recent: RecentRecord }

type Live = { key: string; records: RecordSummary[]; failed: boolean }
const NONE: RecordSummary[] = []

export function useLiveMatches({ text, source, fields, recent, enabled, onPick }: { text: string; source?: Source; fields: Field[]; recent: RecentRecord[] | null; enabled: boolean; onPick: (pick: LivePick) => void }) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<number | null>(null)
  const typed = enabled ? text.trim() : ''
  const ready = typed.length >= ANYWHERE_MIN
  const dateFields = useMemo(() => fields.filter((f) => f.type === 'DATE').map((f) => ({ key: f.key, label: f.label })), [fields])
  const reading = ready ? readTypedDate(typed, dateFields) : null
  const dateApplies = !!reading && readingApplies(reading)
  // A clear date phrase is not looked up as words; a month name alone (it may be a name) is.
  const lookUp = open && ready && !!source && shouldLookUp(typed, fields) && !(reading && !reading.ambiguous)
  const key = `${source?.id ?? ''}\n${typed}`
  const [live, setLive] = useState<Live | null>(null)

  // Asked once the typing settles; never per key. Each settled lookup is audited by the server as a search.
  useEffect(() => {
    if (!lookUp || !source || live?.key === key) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      liveMatches(source.id, typed, controller.signal)
        .then((r) => { if (!controller.signal.aborted) setLive({ key, records: r.records.slice(0, LIVE_LIMIT), failed: false }) })
        .catch(() => { if (!controller.signal.aborted) setLive({ key, records: [], failed: true }) })
    }, LIVE_PAUSE_MS)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [lookUp, key, source, typed, live?.key])

  const liveNow = lookUp && live?.key === key ? live : null
  const pending = lookUp && !liveNow
  const liveRecords = liveNow?.records ?? NONE

  const items = useMemo<LivePick[]>(() => ready ? [
    ...(reading && dateApplies ? [{ kind: 'date' as const, reading }] : []),
    ...liveRecords.map((record) => ({ kind: 'record' as const, record, docs: false })),
    ...fieldsFor(typed, fields).map((field) => ({ kind: 'field' as const, field })),
    { kind: 'everywhere' as const },
    ...recentMatches(typed, recent).map((r) => ({ kind: 'recent' as const, recent: r })),
  ] : [], [ready, reading, dateApplies, liveRecords, typed, fields, recent])
  const everywhereAt = items.findIndex((i) => i.kind === 'everywhere')
  // Enter searches everywhere unless a date was read (then Enter applies it); arrows reach every row.
  const defaultAt = items[0]?.kind === 'date' && !reading?.ambiguous ? 0 : Math.max(everywhereAt, 0)
  const shown = open && ready && items.length > 0
  const at = Math.min(active ?? defaultAt, Math.max(items.length - 1, 0))
  const optionId = (i: number) => `${listId}-o${i}`

  const pick = (i: number, docs = false) => {
    const item = items[i]
    if (!item) return
    setOpen(false)
    onPick(item.kind === 'record' ? { ...item, docs } : item)
  }
  /** Call from the box's onChange: the list opens (again) with its default row highlighted. */
  const typing = (next: string) => { setOpen(next.trim().length >= ANYWHERE_MIN); setActive(null) }
  /** Returns true when the key was used by the list (the caller then does nothing else with it). */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): boolean => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!ready) return false
      e.preventDefault()
      if (!shown) { setOpen(true); setActive(e.key === 'ArrowDown' ? defaultAt : items.length - 1); return true }
      setActive((e.key === 'ArrowDown' ? at + 1 : at + items.length - 1) % items.length)
      return true
    }
    if (e.key === 'Enter' && shown) { e.preventDefault(); pick(at); return true }
    if (e.key === 'Escape' && shown) { e.preventDefault(); setOpen(false); return true }
    if (e.key === 'Tab') setOpen(false)
    return false
  }

  const inputProps = {
    role: 'combobox' as const,
    'aria-expanded': shown,
    'aria-controls': listId,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant': shown ? optionId(at) : undefined,
    onBlur: () => setOpen(false),
    onFocus: () => { if (ready) setOpen(true) },
  }

  const indexed = items.map((item, i) => ({ item, i }))
  // Task 0119: the pointer highlights a row only when it really moves. A list opening under a still pointer made the
  // browser report it as entering the row, which took the highlight off "Search everywhere", so Enter opened a record.
  const row = (i: number, body: ReactNode, className = '') => (
    <li key={i} id={optionId(i)} role="option" aria-selected={i === at} className={`qs-item ${className}`}
      // Keep the focus in the box: a click must not blur it before the pick.
      onMouseDown={(e) => e.preventDefault()} onMouseMove={(e) => { if ((e.movementX || e.movementY) && i !== at) setActive(i) }} onClick={() => pick(i)}>
      {body}
      {i === at && <span className="qs-enter" aria-hidden><CornerDownLeft size={13} />Enter</span>}
    </li>
  )
  const quoted = `“${typed}”`
  const hint = protectedHint(typed, fields, liveNow ? liveRecords.length : null)
  const wholeOnly = notEverywhere(fields)
  const fieldRows = indexed.filter((x) => x.item.kind === 'field')
  const recentRows = indexed.filter((x) => x.item.kind === 'recent')
  const where = everywhereWords(typed, fields)

  const list = shown ? (
    <div className="qs-list rc-live">
      <ul id={listId} role="listbox" aria-label="Search suggestions">
        {indexed.filter((x) => x.item.kind === 'date').map(({ item, i }) => item.kind === 'date' && row(i, <>
          <span className="rc-live-reads"><b>{PRODUCT_NAME} reads this as</b> <span className="rc-live-chip">{item.reading.words}</span></span>
          <span className="faint rc-live-note">days typed month/day</span>
        </>, 'rc-live-date'))}
        {reading && !dateApplies && (
          <li role="presentation" className="rc-live-info">
            <b>{PRODUCT_NAME} reads this as</b> <span className="rc-live-chip">{reading.words}</span>
            <span className="faint"> · {reading.target.label} is searched one day at a time. Type one day, or press Enter to search the words.</span>
          </li>
        )}
        {lookUp && <li role="presentation" className="qs-head">Records in {source?.name}</li>}
        {pending && <li role="presentation" className="rc-live-info faint" aria-live="polite">Looking for records…</li>}
        {liveNow?.failed && <li role="presentation" className="rc-live-info faint">Live matches didn’t load. Press Enter to search everywhere.</li>}
        {liveNow && !liveNow.failed && liveRecords.length === 0 && !hint && <li role="presentation" className="rc-live-info faint">No record matches {quoted} as you type. Press Enter to search everywhere.</li>}
        {indexed.filter((x) => x.item.kind === 'record').map(({ item, i }) => {
          if (item.kind !== 'record') return null
          const r = item.record
          const matched = liveMatchedField(r, typed)
          const number = r.identifiers[0]?.value ?? '—'
          return row(i, <>
            <span className="mono qs-num rc-live-num"><MatchMark text={number} needle={typed} /><RestrictedLock level={r.restrictedLevel} /><UnavailableMark count={r.unavailableDocumentCount} /></span>
            <span className="qs-title truncate rc-live-name"><MatchMark text={r.title || number} needle={typed} /></span>
            {matched && <span className="faint truncate rc-live-matched">{matched.displayLabel}: <MatchMark text={matched.value} needle={typed} /></span>}
            <span className="faint rc-live-count">{documentWords(r.availableDocumentCount)}</span>
            {canOpenDocuments(r) && (
              <button type="button" className="rc-live-open" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); pick(i, true) }}>Open documents →</button>
            )}
          </>, 'rc-live-record')
        })}
        {hint ? <li role="presentation" className="rc-live-hint"><Lock size={12} aria-hidden /><span>{hint}</span></li>
          : wholeOnly && <li role="presentation" className="qs-head">{wholeOnly}</li>}
        {fieldRows.length > 0 && <li role="presentation" className="qs-head">Or only in one field</li>}
        {fieldRows.map(({ item, i }) => item.kind === 'field' && row(i, <span>{item.field.label} <span className="qs-word">{MODE_WORD[item.field.mode]}</span> {quoted}</span>))}
        {row(everywhereAt, <><Search size={16} aria-hidden className="qs-icon" /><span><strong>Search everywhere</strong> for {reading ? <>the words {quoted}</> : quoted}{where && <span className="faint"> · {where}</span>}</span></>, 'qs-everywhere')}
        {recentRows.length > 0 && <li role="presentation" className="qs-head">Records you opened recently</li>}
        {recentRows.map(({ item, i }) => item.kind === 'recent' && row(i, <>
          <span className="mono qs-num"><MatchMark text={item.recent.record.identifiers[0]?.value ?? '—'} needle={typed} /></span>
          <span className="qs-title truncate"><MatchMark text={item.recent.record.title || ''} needle={typed} /></span>
          <span className="faint qs-when">{fmtRel(item.recent.lastOpenedAt)}</span>
        </>, 'qs-recent'))}
      </ul>
    </div>
  ) : null

  return { inputProps, onKeyDown, typing, list, open: shown, close: () => setOpen(false) }
}
