import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Clock, Lock } from 'lucide-react'
import { useStore } from './store'
import type { Doc, RecordItem, Source } from './model'
import { SEARCH_PAGE_SIZE, firstPagePicture } from './liveApi'
import { LOCKED_MESSAGE, LevelBadge } from './Sensitivity'
import { Badge, fmtDate, fmtRel } from './ui'
import { orderedPreview, titleLabel } from './recordColumns'
import { LEVEL_WORDS, MatchMark, RestrictedLock, UnavailableMark } from './recordMarks'
import type { Summary } from './RecordPanel'
import { UNAVAILABLE, UNAVAILABLE_SENTENCE } from './quarantineWords'
import { andList, matchedIn, mayShowPicture, recordCount, type SortKey } from './recordSearchRules'

// Task 0112 (SPEC §4 "Results", board RecordsC "Results" / "One record found", IpadV2): the results of a Records
// search. A count line with where the text matched, Sort, Expand all documents; a table (rows at iPad width) with ▸,
// the record's number, its title and the source's own fields, Matched, Documents ("N of M received"), Last updated
// and Record details; the pager. ▸ opens the record's documents in place, as cards; one click on a card opens the
// viewer.

/** How a row's documents stand: not asked yet, on their way, or failed (then Try again). */
export type DocsState = 'loading' | 'error' | undefined

/** The most preview columns the table shows besides the number and the title (the rest are in the record panel). */
const EXTRA_COLUMNS = 3

/** A record has been loaded in full (GET records/{ref}): its record level is known (null when it has none). */
export const isLoaded = (r: RecordItem) => r.recordLevel !== undefined

/** Board RecordsC: the "N of M received" badge; without counts, a plain "Missing documents". */
const missingBadge = (s?: Summary) => <Badge tone="warn">{s && s.expected > 0 ? `${s.received} of ${s.expected} received` : 'Missing documents'}</Badge>

const pagesWords = (n: number) => (n > 0 ? `${n} page${n === 1 ? '' : 's'}` : '')

/**
 * The card's picture slot (Q-9, owner: option B): the first page, asked for only once the card is on screen
 * (IntersectionObserver; "Expand all" never loads rows off screen) and only when mayShowPicture allows it. Until it
 * arrives, and when it fails, the slot keeps the sheet icon (no error for a picture). The object URL is revoked when
 * the card goes away. Seeing the picture is not an opening: nothing else on the page changes. Task 0114: For you's
 * decision panel uses it too.
 */
export function DocPicture({ docId, allowed }: { docId: string; allowed: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [onScreen, setOnScreen] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!allowed || onScreen || !el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setOnScreen(true); io.disconnect() } })
    io.observe(el)
    return () => io.disconnect()
  }, [allowed, onScreen])
  useEffect(() => {
    if (!allowed || !onScreen) return
    let alive = true
    let made: string | null = null
    firstPagePicture(docId).then((blob) => {
      if (!alive || !blob.type.startsWith('image/')) return
      made = URL.createObjectURL(blob)
      setUrl(made)
    }).catch(() => undefined)
    return () => { alive = false; if (made) URL.revokeObjectURL(made); setUrl(null) }
  }, [docId, allowed, onScreen])
  return (
    <span ref={ref} className={`rc-doc-pic${url ? ' has-pic' : ''}`} aria-hidden>
      {url ? <img src={url} alt="" draggable={false} /> : <span className="sheet" />}
    </span>
  )
}

/** One document of a record, as a card in place: its first-page picture (or the sheet icon), kind, pages and level. */
function DocCard({ d, onOpen, disabled }: { d: Doc; onOpen: () => void; disabled: boolean }) {
  const sub = [pagesWords(d.pages), d.level ? LEVEL_WORDS[d.level] : '', d.redacted ? 'redacted' : ''].filter(Boolean).join(' · ')
  return (
    <button type="button" className="rc-doc" onClick={onOpen} disabled={disabled} title={disabled ? "Your role can find this record but not open its documents." : undefined}>
      <DocPicture docId={d.id} allowed={mayShowPicture(d, !disabled)} />
      <span className="rc-doc-text"><b className="truncate">{d.kind}</b><span>{sub}</span></span>
      {d.quarantined && <Badge tone="warn">Quarantined</Badge>}
    </button>
  )
}

/** The record's documents in place: cards, then temporarily unavailable, restricted (no picture), and still expected. */
/**
 * Task 0112: the record behind a row's documents loads (one audited record opening) only once its strip is on screen,
 * so "Expand all" never opens the records of rows nobody scrolled to (the rule the owner set for pictures, Q-9).
 * Without IntersectionObserver (tests, old browsers) it counts as seen at once.
 */
function useSeen(onSeen?: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!onSeen) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') { onSeen(); return }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { io.disconnect(); onSeen() } })
    io.observe(el)
    return () => io.disconnect()
  }, [onSeen])
  return ref
}

export function DocumentStrip({ record, summary, state, onOpen, onRetry, onSeen }: { record: RecordItem; summary?: Summary; state: DocsState; onOpen: (docId: string) => void; onRetry: () => void; /** called once the strip is on screen (loads the record) */ onSeen?: () => void }) {
  const { can, toast } = useStore()
  const seenRef = useSeen(isLoaded(record) ? undefined : onSeen)
  if (state === 'error') {
    return (
      <div className="rc-strip-msg" role="alert">
        <span>The documents didn’t load.</span>
        <button type="button" className="v-btn sm" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  if (!isLoaded(record)) {
    return <div ref={seenRef} className="rc-strip" aria-busy="true" aria-label="Loading documents">{Array.from({ length: Math.min(Math.max(summary?.docs ?? 2, 1), 4) }, (_, i) => <span key={i} className="rc-doc rc-doc-skel"><span className="v-skel" /></span>)}</div>
  }
  const locked = record.locked ?? []
  const unavailable = record.unavailable ?? []
  const missing = record.incomplete?.missing ?? []
  const stillMissing = record.incomplete ? Math.max(record.incomplete.expected - record.incomplete.received, 0) : 0
  const nothing = !record.docs.length && !locked.length && !unavailable.length && !record.incomplete
  return (
    <div className="rc-strip" role="list" aria-label={`Documents of ${record.identifiers[0]?.value ?? record.title}`}>
      {record.docs.map((d) => <span role="listitem" key={d.id}><DocCard d={d} disabled={!can('VIEW_PDF')} onOpen={() => onOpen(d.id)} /></span>)}
      {/* Task 0049: a quarantined document this person can't open: only that it is temporarily unavailable. */}
      {unavailable.map((id) => (
        <span role="listitem" key={id}>
          <button type="button" className="rc-doc locked" aria-label={`${UNAVAILABLE} document. ${UNAVAILABLE_SENTENCE}`} onClick={() => toast({ tone: 'bad', title: UNAVAILABLE_SENTENCE })}>
            <span className="rc-doc-pic empty" aria-hidden><Clock size={14} /></span>
            <span className="rc-doc-text"><b>{UNAVAILABLE}</b><span>It can’t be opened right now</span></span>
          </button>
        </span>
      ))}
      {/* Task 0026: restricted: no picture and no content, only that it is restricted and its level. */}
      {locked.map((d) => (
        <span role="listitem" key={d.id}>
          <button type="button" className="rc-doc locked" aria-label={`Restricted document, ${LEVEL_WORDS[d.level]}. ${LOCKED_MESSAGE}.`} onClick={() => toast({ tone: 'bad', title: LOCKED_MESSAGE })}>
            <span className="rc-doc-pic empty" aria-hidden><Lock size={14} /></span>
            <span className="rc-doc-text"><b>Restricted</b><LevelBadge level={d.level} /></span>
          </button>
        </span>
      ))}
      {record.incomplete && (missing.length > 0 || stillMissing > 0) && (
        <span role="listitem" className="rc-doc expected">
          <span className="rc-doc-text"><b>Still expected</b><span>{missing.length > 0 ? missing.join(', ') : `${stillMissing} more document${stillMissing === 1 ? '' : 's'}`}</span></span>
        </span>
      )}
      {nothing && <span className="faint rc-strip-empty">No documents to show.</span>}
    </div>
  )
}

type Column = { label: string; date: boolean }

/** The table's columns: the number, the title, then up to EXTRA_COLUMNS of the source's own fields, in its order. */
export function resultColumns(rows: (Summary | undefined)[], source?: Source): { numberLabel: string; titleHead: string; extra: Column[] } {
  const numberLabel = rows.find((s) => s?.identifiers[0])?.identifiers[0].label ?? 'Number'
  const titleHead = titleLabel(rows.map((s) => ({ title: s?.title ?? null, preview: s?.preview ?? [] })))
  const labels: string[] = []
  for (const s of rows) for (const v of orderedPreview(s?.preview ?? [], source)) {
    if (v.label !== numberLabel && v.label !== titleHead && !labels.includes(v.label)) labels.push(v.label)
  }
  const ordered = orderedPreview(labels.map((label) => ({ label, value: label })), source).map((v) => v.label)
  return { numberLabel, titleHead, extra: ordered.slice(0, EXTRA_COLUMNS).map((label) => ({ label, date: source?.fields.find((f) => f.label === label)?.type === 'DATE' })) }
}

const valueOf = (s: Summary | undefined, label: string) => s?.preview.find((f) => f.label === label)?.value ?? ''

export function ResultsHead({ count, hasMore, sourceName, matched, sort, onSort, anywhere, onExpandAll, allOpen, identifierLabel }: { identifierLabel?: string; count: number; hasMore: boolean; sourceName: string; matched: Summary['matched'][]; sort: SortKey; onSort: (k: SortKey) => void; anywhere: boolean; onExpandAll: () => void; allOpen: boolean }) {
  const where = matchedIn(matched)
  return (
    <div className="rc-results-head">
      <h2><b>{recordCount(count, hasMore)}</b> <span className="faint">in {sourceName}{where.length > 0 && <> · matched in {andList(where)}</>}</span></h2>
      {/* Task 0120 item 4: Sort and Expand / Hide all documents stay together on the results line (they wrapped apart at 820 px). */}
      <span className="rc-results-tools">
        <label className="rc-sort"><span className="faint">Sort</span>
          <select className="v-select" value={sort} onChange={(e) => onSort(e.target.value as SortKey)} aria-label="Sort this page">
            {anywhere && <option value="best">Best match</option>}
            <option value="updated">Last updated, newest first</option>
            {identifierLabel && <option value="identifier">{identifierLabel}</option>}
          </select>
        </label>
        <button type="button" className="v-btn sm" onClick={onExpandAll}>{allOpen ? 'Hide all documents' : 'Expand all documents'}</button>
      </span>
    </div>
  )
}

export function ResultsPager({ page, shown, hasMore, onPage }: { page: number; shown: number; hasMore: boolean; onPage: (p: number) => void }) {
  return (
    <div className="rc-pager">
      <span>Up to {SEARCH_PAGE_SIZE} records per page · you only see records your role allows</span>
      <span className="row" style={{ gap: 10 }}>
        <span>{page === 1 && !hasMore ? `${shown ? 1 : 0}–${shown} of ${shown}` : `${(page - 1) * SEARCH_PAGE_SIZE + 1}–${(page - 1) * SEARCH_PAGE_SIZE + shown}${hasMore ? ' · more on the next page' : ''}`}</span>
        {(page > 1 || hasMore) && <>
          <button className="v-btn sm" type="button" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
          <button className="v-btn sm" type="button" disabled={!hasMore} onClick={() => onPage(page + 1)}>Next</button>
        </>}
      </span>
    </div>
  )
}

type RowsProps = {
  results: RecordItem[]
  summaries: Record<string, Summary>
  source?: Source
  needle?: string
  expanded: Set<string>
  docsState: Record<string, DocsState>
  selectedRef: string | null
  onToggle: (ref: string) => void
  onDetails: (ref: string) => void
  onOpenDoc: (record: RecordItem, docId: string) => void
  onRetryDocs: (ref: string) => void
  /** Task 0112: a row's documents strip is on screen: its record may load now. */
  onSeen: (ref: string) => void
  /** iPad width and below: rows instead of a table. */
  narrow: boolean
}

export function ResultsList(props: RowsProps) {
  const { results, summaries, source, needle, expanded, docsState, selectedRef, onToggle, onDetails, onOpenDoc, onRetryDocs, onSeen, narrow } = props
  // One stable callback per row, so a strip's observer is not set up again on each render.
  const seenCallbacks = useRef(new Map<string, () => void>())
  const seenCallback = (ref: string) => {
    let f = seenCallbacks.current.get(ref)
    if (!f) { f = () => onSeen(ref); seenCallbacks.current.set(ref, f) }
    return f
  }
  const rows = useRef<(HTMLElement | null)[]>([])
  const rowSummaries = results.map((r) => summaries[r.ref])
  const { numberLabel, titleHead, extra } = resultColumns(rowSummaries, source)
  const showMatched = !!needle
  const selectedIdx = results.findIndex((r) => r.ref === selectedRef)
  const focusIdx = selectedIdx >= 0 ? selectedIdx : 0
  const move = (to: number) => rows.current[Math.max(0, Math.min(results.length - 1, to))]?.focus()
  // Today's keys (↑ ↓ Home End, Enter opens the record), and → ← Space to show or hide the documents in place.
  const onKey = (e: KeyboardEvent, idx: number, ref: string) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'ArrowDown') { e.preventDefault(); move(idx + 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(idx - 1) }
    else if (e.key === 'Home') { e.preventDefault(); move(0) }
    else if (e.key === 'End') { e.preventDefault(); move(results.length - 1) }
    else if (e.key === 'Enter') { e.preventDefault(); onDetails(ref) }
    else if (e.key === ' ') { e.preventDefault(); onToggle(ref) }
    else if (e.key === 'ArrowRight' && !expanded.has(ref)) { e.preventDefault(); onToggle(ref) }
    else if (e.key === 'ArrowLeft' && expanded.has(ref)) { e.preventDefault(); onToggle(ref) }
  }
  const matchedCell = (s?: Summary): ReactNode => {
    const m = s?.matched[0]
    if (!m) return <span className="faint">—</span>
    const visible = m.displayLabel === numberLabel || m.displayLabel === titleHead || extra.some((c) => c.label === m.displayLabel)
    return visible ? <span className="faint">{m.displayLabel}</span> : <span className="faint">{m.displayLabel}: <MatchMark text={m.value} needle={needle} /></span>
  }
  const toggleButton = (r: RecordItem) => {
    const open = expanded.has(r.ref)
    const number = summaries[r.ref]?.identifiers[0]?.value || r.ref
    return (
      <button type="button" className="v-btn quiet icon sm rc-toggle" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} documents of ${number}`} tabIndex={-1}
        onClick={(e) => { e.stopPropagation(); onToggle(r.ref) }}>
        {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
      </button>
    )
  }
  const detailsButton = (r: RecordItem) => <button type="button" className="v-btn sm quiet rc-details" onClick={(e) => { e.stopPropagation(); onDetails(r.ref) }}>Record details</button>
  const numberCell = (r: RecordItem, s?: Summary) => <span className="ws-num"><MatchMark text={s?.identifiers[0]?.value || r.ref} needle={needle} /><RestrictedLock level={s?.restricted} /><UnavailableMark count={s?.unavailable} /></span>
  // Task 0119: a row (no column heading) says what the number counts.
  const docsCell = (r: RecordItem, s?: Summary, words = false) => { const n = s?.docs ?? r.docs.length; return <span className="rc-docs-cell">{words ? `${n} document${n === 1 ? '' : 's'}` : n}{s?.incomplete && missingBadge(s)}</span> }
  const strip = (r: RecordItem) => <DocumentStrip record={r} summary={summaries[r.ref]} state={docsState[r.ref]} onOpen={(id) => onOpenDoc(r, id)} onRetry={() => onRetryDocs(r.ref)} onSeen={seenCallback(r.ref)} />

  if (narrow) {
    // IpadV2: rows instead of a table; the documents scroll sideways.
    return (
      <ul className="rc-rows" aria-label="Records">
        {results.map((r, idx) => {
          const s = rowSummaries[idx]
          const values = extra.map((c) => ({ c, v: valueOf(s, c.label) })).filter((x) => x.v)
          return (
            <li key={r.ref} className="rc-row-item" aria-current={r.ref === selectedRef ? 'true' : undefined}>{/* task 0127: a list item may not be "selected"; the open one is "current" */}
              <div ref={(el) => { rows.current[idx] = el }} className="rc-row" tabIndex={idx === focusIdx ? 0 : -1} onClick={() => onToggle(r.ref)} onKeyDown={(e) => onKey(e, idx, r.ref)}>
                {toggleButton(r)}
                <div className="grow rc-row-main">
                  <div className="rc-row-line"><b className="mono">{numberCell(r, s)}</b><span className="rc-row-title truncate">{s?.title ? <MatchMark text={s.title} needle={needle} /> : '—'}</span></div>
                  {values.length > 0 && <div className="faint rc-row-sub truncate">{values.map(({ c, v }) => (c.date ? fmtDate(v) : v)).join(' · ')}</div>}
                  <div className="faint rc-row-sub">{docsCell(r, s, true)} · {fmtRel(r.updatedAt)}{showMatched && s?.matched[0] && <> · matched {matchedCell(s)}</>}</div>
                </div>
                {detailsButton(r)}
              </div>
              {expanded.has(r.ref) && strip(r)}
            </li>
          )
        })}
      </ul>
    )
  }
  const colCount = 4 + extra.length + (showMatched ? 1 : 0) + 2
  return (
    <table className="v-table rc-table" role="grid" aria-label="Records">
      <thead><tr>
        <th className="rc-col-toggle"><span className="sr-only">Documents in place</span></th>
        <th className="rc-col-num">{numberLabel}</th>
        <th>{titleHead}</th>
        {extra.map((c) => <th key={c.label}>{c.label}</th>)}
        {showMatched && <th>Matched</th>}
        <th className="rc-col-docs">Documents</th>
        <th className="rc-col-when">Last updated</th>
        <th className="rc-col-act"><span className="sr-only">Record details</span></th>
      </tr></thead>
      <tbody>
        {results.map((r, idx) => {
          const s = rowSummaries[idx]
          const open = expanded.has(r.ref)
          return [
            <tr key={r.ref} ref={(el) => { rows.current[idx] = el }} className="clickable" tabIndex={idx === focusIdx ? 0 : -1} aria-selected={r.ref === selectedRef}
              onClick={() => onToggle(r.ref)} onKeyDown={(e) => onKey(e, idx, r.ref)}>
              <td className="rc-col-toggle">{toggleButton(r)}</td>
              <td className="mono lead" data-label={numberLabel}>{numberCell(r, s)}</td>
              <td className="rc-name" data-label={titleHead}>{s?.title ? <MatchMark text={s.title} needle={needle} /> : '—'}</td>
              {extra.map((c) => { const v = valueOf(s, c.label); return <td key={c.label} data-label={c.label}>{v ? (c.date ? fmtDate(v) : <MatchMark text={v} needle={needle} />) : <span className="faint">—</span>}</td> })}
              {showMatched && <td data-label="Matched">{matchedCell(s)}</td>}
              <td data-label="Documents">{docsCell(r, s)}</td>
              <td className="faint" data-label="Last updated">{fmtRel(r.updatedAt)}</td>
              <td className="act">{detailsButton(r)}</td>
            </tr>,
            open && <tr key={`${r.ref}-docs`} className="rc-docs-row"><td colSpan={colCount}>{strip(r)}</td></tr>,
          ]
        })}
      </tbody>
    </table>
  )
}
