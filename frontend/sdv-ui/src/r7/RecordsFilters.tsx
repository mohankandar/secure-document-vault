import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Lock } from 'lucide-react'
import type { Field, Source } from './model'
import { Callout, Drawer, FilterButton, FilterRow } from './ui'
import { SEARCH_PAGE_SIZE } from './liveApi'
import { FIELD_VALUE_MAX, QUICK_RANGES, filterHint, quickRange, type Range } from './searchRouting'
import { NO_RANGE, emptyApplied, fieldValueWords, filterCount, hasCriteria, matchWord, panelHint, rangeWords, type Applied, type Criteria } from './recordSearchRules'

// Task 0112 (SPEC §4, board RecordsC): the filter row under the Records search box, always visible, and the All
// filters panel from the right. Source first; the typed text ("Anywhere: …"); the source's own searchable fields in
// search-field order, each with how it matches (a lock and "· whole name" for a sensitive field); Received; Last
// updated; Missing documents; All filters · N; Clear. A used filter is dark with its value and ×. Each button opens a
// small panel to set it.

type Open = { kind: 'source' } | { kind: 'field'; key: string } | { kind: 'range'; which: 'received' | 'updated' } | null

/** A small panel under a filter button; Escape or a click elsewhere closes it. */
function Popover({ label, onClose, children, wide }: { label: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) closeRef.current() }
    document.addEventListener('mousedown', away)
    ref.current?.querySelector<HTMLElement>('[data-autofocus], input, select, button')?.focus()
    return () => document.removeEventListener('mousedown', away)
  }, [])
  return (
    <div ref={ref} className={`rc-pop${wide ? ' wide' : ''}`} role="dialog" aria-label={label}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      {children}
    </div>
  )
}

/** Received or Last updated: Today / Last 7 days / Last 30 days / This month, or From–To (today's ranges). */
export function DateRangeField({ legend, hint, value, onChange }: { legend: string; hint: string; value: Range; onChange: (r: Range) => void }) {
  return (
    <fieldset className="rc-dates">
      <legend className="v-label">{legend}<span className="faint rc-dates-hint">{hint}</span></legend>
      <div className="rc-quick" role="group" aria-label={`${legend} quick ranges`}>
        {QUICK_RANGES.map((q) => {
          const r = quickRange(q)
          const on = r.from === value.from && r.to === value.to
          return <button key={q} type="button" className="v-btn sm" aria-pressed={on} onClick={() => onChange(on ? NO_RANGE : r)}>{q}</button>
        })}
      </div>
      <label className="v-field"><span>From</span><input className="v-input" type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
      <label className="v-field"><span>To</span><input className="v-input" type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
    </fieldset>
  )
}

const RANGE_WORDS = { received: { legend: 'Received', hint: 'When the submission arrived' }, updated: { legend: 'Last updated', hint: 'Latest activity on the submission' } } as const

/** One field's input, as in All filters: its placeholder, its match and the server's limits. */
function FieldInput({ f, value, onChange, autoFocus }: { f: Field; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="v-field">
      <span><span className="rc-field-name">{f.sensitive && <Lock size={12} aria-hidden className="rc-lock" />}{f.label}</span><span className="v-hint">{panelHint(f)}</span></span>
      <input className="v-input" type={f.type === 'DATE' ? 'date' : 'text'} value={value} autoComplete="off" spellCheck={false} data-autofocus={autoFocus ? '' : undefined}
        inputMode={f.normalizationRaw === 'DIGITS_ONLY' ? 'numeric' : undefined} placeholder={filterHint(f)} maxLength={FIELD_VALUE_MAX}
        onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function FieldEditor({ f, initial, onApply }: { f: Field; initial: string; onApply: (v: string) => void }) {
  const [v, setV] = useState(initial)
  return (
    <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); onApply(v) }}>
      <FieldInput f={f} value={v} onChange={setV} autoFocus />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {initial && <button type="button" className="v-btn sm" onClick={() => onApply('')}>Remove</button>}
        <button type="submit" className="v-btn sm primary" disabled={!v.trim() && !initial}>Apply</button>
      </div>
    </form>
  )
}

function RangeEditor({ which, initial, onApply }: { which: 'received' | 'updated'; initial: Range; onApply: (r: Range) => void }) {
  const [r, setR] = useState(initial)
  return (
    <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); onApply(r) }}>
      <DateRangeField legend={RANGE_WORDS[which].legend} hint={RANGE_WORDS[which].hint} value={r} onChange={setR} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {(initial.from || initial.to) && <button type="button" className="v-btn sm" onClick={() => onApply(NO_RANGE)}>Remove</button>}
        <button type="submit" className="v-btn sm primary">Apply</button>
      </div>
    </form>
  )
}

/** "Contract number, Borrower, Co-borrower": what a source can be searched by. */
const fieldList = (s: Source) => s.fields.filter((f) => f.searchable).map((f) => f.label).join(', ')

export function RecordsFilterRow({ sources, source, defaultId, applied, disabled, onSource, onApply, onOpenAll, onClear, canClear }: {
  /** The sources that can be searched (sourceChoice.ts). */ sources: Source[]
  source?: Source
  /** The default rule's choice (sourceChoice.ts), named "Your default" in the list. */ defaultId?: string
  applied: Applied | null
  disabled?: boolean
  onSource: (id: string) => void
  /** The next search; null when nothing is left to search. */ onApply: (next: Applied) => void
  onOpenAll: () => void
  onClear: () => void
  canClear: boolean
}) {
  const [open, setOpen] = useState<Open>(null)
  const close = () => setOpen(null)
  if (!source) return null
  const base = applied ?? emptyApplied(source.id)
  const fields = source.fields.filter((f) => f.searchable)
  const apply = (next: Applied) => { setOpen(null); onApply(next) }
  const setField = (key: string, v: string) => { const c: Criteria = { ...base.c }; if (v.trim()) c[key] = v; else delete c[key]; apply({ ...base, c }) }
  const n = filterCount(applied)
  const isOpen = (o: NonNullable<Open>) => JSON.stringify(open) === JSON.stringify(o)
  const toggle = (o: NonNullable<Open>) => setOpen(isOpen(o) ? null : o)
  return (
    <FilterRow label="Filters" className="rc-fb-row">
      <div className="rc-fb-scroll">
      <span className="rc-fb-anchor">
        <button type="button" className="v-fb rc-fb-source" aria-haspopup="listbox" aria-expanded={isOpen({ kind: 'source' })} disabled={disabled} onClick={() => toggle({ kind: 'source' })}>
          <span className="v-fb-main" style={{ pointerEvents: 'none' }}><i>Source</i> {source.name}<ChevronDown size={14} aria-hidden /></span>
        </button>
        {isOpen({ kind: 'source' }) && (
          <Popover label="Source" onClose={close} wide>
            <ul className="rc-sources" role="listbox" aria-label="Source">
              {sources.map((s) => (
                <li key={s.id} role="option" aria-selected={s.id === source.id}>
                  <button type="button" onClick={() => { setOpen(null); onSource(s.id) }}>
                    <span className="grow"><b>{s.name}</b><span className="faint">{s.id === defaultId ? 'Your default · ' : ''}{fieldList(s)}</span></span>
                    {s.id === source.id && <Check size={16} aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
            <p className="faint rc-pop-note">Search runs in one source; the filter row shows that source’s own fields.</p>
          </Popover>
        )}
      </span>
      {base.anywhere && <FilterButton label="Anywhere" value={base.anywhere} onClick={onOpenAll} onClear={() => apply({ ...base, anywhere: undefined })} />}
      {fields.map((f) => {
        const value = base.c[f.key]?.trim() ? fieldValueWords(f, base.c[f.key]) : undefined
        return (
          <span key={f.key} className="rc-fb-anchor">
            <FilterButton label={f.label} value={value} hint={matchWord(f)} icon={f.sensitive ? <Lock size={12} aria-hidden /> : undefined}
              expanded={isOpen({ kind: 'field', key: f.key })} onClick={() => toggle({ kind: 'field', key: f.key })} onClear={() => setField(f.key, '')} />
            {isOpen({ kind: 'field', key: f.key }) && <Popover label={f.label} onClose={close}><FieldEditor f={f} initial={base.c[f.key] ?? ''} onApply={(v) => setField(f.key, v)} /></Popover>}
          </span>
        )
      })}
      {(['received', 'updated'] as const).map((which) => {
        const r = base[which]
        const name = RANGE_WORDS[which].legend
        return (
          <span key={which} className="rc-fb-anchor">
            <FilterButton label={name} value={r.from || r.to ? rangeWords(r, which === 'received' ? 'Received' : 'Updated') : undefined}
              expanded={isOpen({ kind: 'range', which })} onClick={() => toggle({ kind: 'range', which })} onClear={() => apply({ ...base, [which]: NO_RANGE })} />
            {isOpen({ kind: 'range', which }) && <Popover label={name} onClose={close} wide><RangeEditor which={which} initial={r} onApply={(next) => apply({ ...base, [which]: next })} /></Popover>}
          </span>
        )
      })}
      <label className={`v-fb rc-fb-check${base.incompleteOnly ? ' on' : ''}`}>
        <input type="checkbox" checked={!!base.incompleteOnly} disabled={disabled} onChange={(e) => apply({ ...base, incompleteOnly: e.target.checked })} />Missing documents
      </label>
      <button type="button" className="v-fb rc-fb-plain" disabled={disabled} onClick={onOpenAll}><span className="v-fb-main" style={{ pointerEvents: 'none' }}>All filters{n > 0 ? ` · ${n}` : ''}</span></button>
      </div>
      {canClear && <button type="button" className="v-fb rc-fb-plain rc-fb-clearall" onClick={onClear}><span className="v-fb-main" style={{ pointerEvents: 'none' }}>Clear</span></button>}
    </FilterRow>
  )
}

/**
 * All filters (SPEC §4): the panel from the right (a full-height sheet at iPad width). Source; each field with its
 * placeholder and match; Received and Last updated; Only records with missing documents; Clear; Show results.
 * The number of results isn't known before the search runs, so the button reads "Show results".
 */
export function AllFilters({ sources, initial, onApply, onClose }: { sources: Source[]; initial: Applied; onApply: (a: Applied) => void; onClose: () => void }) {
  const [srcId, setSrcId] = useState(initial.sourceId || sources[0].id)
  const [draft, setDraft] = useState<Criteria>(initial.c)
  const [received, setReceived] = useState<Range>(initial.received)
  const [updated, setUpdated] = useState<Range>(initial.updated)
  const [incompleteOnly, setIncompleteOnly] = useState(!!initial.incompleteOnly)
  const [touched, setTouched] = useState(false)
  const src = sources.find((s) => s.id === srcId) ?? sources[0]
  const fields = src.fields.filter((f) => f.searchable)
  // An "anywhere" text stays when the same source is searched (task 0022).
  const anywhere = src.id === initial.sourceId ? initial.anywhere : undefined
  const next: Applied = { sourceId: src.id, c: draft, received, updated, incompleteOnly, anywhere }
  const filled = hasCriteria(next)
  const apply = () => { setTouched(true); if (filled) onApply(next) }
  const clear = () => { setDraft({}); setReceived(NO_RANGE); setUpdated(NO_RANGE); setIncompleteOnly(false); setTouched(false) }
  return (
    <Drawer title="All filters" onClose={onClose} wide full
      footer={<>
        <span className="faint rc-filters-note">Up to {SEARCH_PAGE_SIZE} records per page. You only see records your role allows.</span>
        <button type="button" className="v-btn" onClick={clear}>Clear</button>
        <button type="submit" form="rc-all-filters" className="v-btn primary">Show results</button>
      </>}>
      <form id="rc-all-filters" className="rc-filters" onSubmit={(e) => { e.preventDefault(); apply() }} noValidate>
        <label className="v-field"><span>Source</span>
          {/* Task 0119: named "Source" only; a wrapping label would also read the chosen option and the hint. */}
          <select className="v-select" value={src.id} data-autofocus="" aria-label="Source" aria-describedby="rc-all-filters-source-hint" onChange={(e) => { setSrcId(e.target.value); setDraft({}); setTouched(false) }}>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span id="rc-all-filters-source-hint" className="faint rc-filters-hint">The fields below come from this source.</span>
        </label>
        <div className="rc-filter-fields">
          {fields.map((f) => <FieldInput key={f.key} f={f} value={draft[f.key] ?? ''} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />)}
        </div>
        <DateRangeField legend="Received" hint="When the submission arrived" value={received} onChange={setReceived} />
        <DateRangeField legend="Last updated" hint="Latest activity on the submission" value={updated} onChange={setUpdated} />
        <label className="v-check"><input type="checkbox" checked={incompleteOnly} onChange={(e) => setIncompleteOnly(e.target.checked)} />Only records with missing documents</label>
        {touched && !filled && <Callout tone="warn" title="Enter at least one filter">Fill in a field, or choose a Received or Last updated date range.</Callout>}
      </form>
    </Drawer>
  )
}
