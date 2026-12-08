import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Plus } from 'lucide-react'
import { useStore } from './store'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Badge, Callout, Dialog, EmptyCard, FoldGroup, PageHead, Pager, SkeletonRows, Tile, Tiles, fmtShortDate } from './ui'
import { FIELD_VALUE_MAX, wholeHint } from './searchRouting'
import { refusalText } from './Sensitivity'
import { IncidentPanel } from './QuarantinePanel'
import type { Source } from './model'
import {
  countQuarantineFilter, openQuarantineIncidents, quarantineByFilter, quarantineDocument, quarantineIncidents, quarantineSummary, schema, toSource,
  type QuarantineCount, type QuarantineFilter, type QuarantineIncidentPage, type QuarantineIncidentSummary,
} from './liveApi'
import { NAME_MAX, REASON_MAX, countWords, filterProblem, inQuarantineCount, nameReady, plural, reasonReady } from './quarantineWords'
import {
  QUARANTINE_TILES, RELEASED_HINT, incidentChips, incidentLine, isOpen, quarantineTileCounts, quarantineTileNeedsYou, startHint, tileMatches,
  type QuarantineTileId, type SummaryState,
} from './quarantineRules'

// Task 0115 (SPEC §7, boards QuarantineV2 and IpadV2 "Quarantine"): the Stewards' Quarantine page. It replaces the
// task 0049 screens (list, incident page, exposure drawer). Tiles (Documents held now, Open incidents, Release
// requested, Released last 30 days) show the server's summary (task 0118, Q-13: exact, "…" while it loads, never a
// number guessed from the pages) and filter the list; the folding groups are Open and
// Released (folded, the history); rows are plain (name, "documents · how · who", date, status, ›). A row opens the
// incident panel on top of the list from the right (QuarantinePanel.tsx), a sheet on iPad and phone. A Restricted
// steward starts an incident by filter (NewIncident). QuarantineDialog quarantines one document from the record panel
// and the viewer. Every refusal is said in the catalog's words for its code (task 0044).

export function Quarantine() {
  const { can } = useStore()
  const allowed = can('QUARANTINE_DOCUMENTS')
  const byFilter = can('QUARANTINE_BY_FILTER')
  const [list, setList] = useState<QuarantineIncidentPage | null>(null)
  const [summary, setSummary] = useState<SummaryState>('loading')
  const [pages, setPages] = useState<string[]>([])
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [tile, setTile] = useState<QuarantineTileId | null>(null)
  const [opened, setOpened] = useState<{ id: string; name: string } | null>(null)
  const [creating, setCreating] = useState(false)
  const after = pages[pages.length - 1] ?? null

  // Task 0108: a page of 50 at a time (open first, then newest).
  useEffect(() => {
    if (!allowed) return
    let active = true
    quarantineIncidents(after)
      .then((page) => { if (active) { setList(page); setError(null) } })
      .catch((e) => { if (active) setError(loadFailed('Quarantine incidents did not load', e)) })
    return () => { active = false }
  }, [allowed, reload, after])

  // Task 0118 (0115b): the tiles' counts, read again whenever the list is (after a release or a request too).
  useEffect(() => {
    if (!allowed) return
    let active = true
    setSummary('loading')
    quarantineSummary()
      .then((s) => { if (active) setSummary(s) })
      .catch(() => { if (active) setSummary('failed') })
    return () => { active = false }
  }, [allowed, reload])

  return (
    <div className="v-page">
      <PageHead crumbs={['Quarantine']} title="Quarantine"
        lede="Documents pulled from use while you review them. Everyone else sees them as temporarily unavailable. Nothing is deleted while a document is quarantined."
        actions={allowed && byFilter && !creating ? <button type="button" className="v-btn primary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden />New incident by filter</button> : undefined} />
      <div className="v-body qa">
        {!allowed ? <Callout tone="warn" title="Only a Document steward or a Restricted steward reviews quarantined documents" />
          : creating ? <NewIncident onCancel={() => setCreating(false)} onCreated={(i) => { setCreating(false); setPages([]); setReload((x) => x + 1); setOpened(i) }} />
          : error && !list ? <FailureNotice failure={error} loadTitle="Quarantine incidents didn't load" onRetry={() => setReload((x) => x + 1)} />
          : !list ? <SkeletonRows rows={5} columns={4} label="Loading the quarantine incidents" />
          : <IncidentList list={list} summary={summary} pages={pages} tile={tile} byFilter={byFilter} openId={opened?.id ?? null} onTile={(t) => setTile(tile === t ? null : t)}
            onPage={(_, p) => setPages(p)} onOpen={(i) => setOpened({ id: i.incidentId, name: i.name })} />}
      </div>
      {opened && <IncidentPanel incidentId={opened.id} name={opened.name} onClose={() => { setOpened(null); setReload((x) => x + 1) }} onChanged={() => setReload((x) => x + 1)} />}
    </div>
  )
}

/** The tiles, the Open and Released groups and the pager (drawn without loading, so it can be tested). */
export function IncidentList({ list, summary, pages, tile, byFilter, openId, onTile, onPage, onOpen, now = Date.now() }: {
  list: QuarantineIncidentPage; summary: SummaryState; pages: string[]; tile: QuarantineTileId | null; byFilter: boolean; openId: string | null
  onTile: (t: QuarantineTileId) => void; onPage: (after: string | null, pages: string[]) => void; onOpen: (i: QuarantineIncidentSummary) => void; now?: number
}) {
  const counts = quarantineTileCounts(summary)
  const items = list.items
  const shown = items.filter((i) => tileMatches(i, tile, now))
  const open = shown.filter(isOpen)
  const released = shown.filter((i) => !isOpen(i))
  // More on later pages: open ones while this page has no released one; released ones whenever there is a next page.
  const more = !!list.next
  const openMore = more && items.every(isOpen)
  return <>
    <Tiles label="Quarantine at a glance">
      {QUARANTINE_TILES.map((t) => <Tile key={t.id} label={t.label} count={counts[t.id].text} title={counts[t.id].title} needs={quarantineTileNeedsYou(t.id, summary)} on={tile === t.id} onClick={() => onTile(t.id)} />)}
    </Tiles>
    {tile !== 'released' && <FoldGroup title="Open" count={`${open.length}${openMore ? '+' : ''}`} meta={startHint(byFilter)}>
      <section className="v-panel qa-list" aria-label="Open incidents">
        {open.length === 0 ? <p className="muted qa-none">{tile ? 'No open incident matches this tile.' : 'No open incident you can review.'}</p>
          : open.map((i) => <IncidentRow key={i.incidentId} i={i} current={i.incidentId === openId} onOpen={() => onOpen(i)} now={now} />)}
      </section>
    </FoldGroup>}
    {released.length > 0 && <FoldGroup key={tile === 'released' ? 'released-on' : 'released'} title="Released" defaultOpen={tile === 'released'}
      count={`${released.length}${more ? '+' : ''}`} meta={RELEASED_HINT}>
      <section className="v-panel qa-list" aria-label="Released incidents">
        {released.map((i) => <IncidentRow key={i.incidentId} i={i} current={i.incidentId === openId} onOpen={() => onOpen(i)} now={now} />)}
      </section>
    </FoldGroup>}
    {tile === 'released' && released.length === 0 && <EmptyCard title="No incident released in the last 30 days">Released incidents stay as history, with who released each document.</EmptyCard>}
    <Pager next={list.next} pages={pages} onPage={onPage} />
  </>
}

/** One incident: a plain row, one button. Name; "documents · how · who"; the date it started; status; ›. */
export function IncidentRow({ i, current, onOpen, now = Date.now() }: { i: QuarantineIncidentSummary; current: boolean; onOpen: () => void; now?: number }) {
  return (
    <button type="button" className={`qa-row${current ? ' current' : ''}`} aria-current={current ? 'true' : undefined} onClick={onOpen}>
      <b className="qa-name">{i.name}</b>
      <span className="muted qa-line">{incidentLine(i)}</span>
      <span className="muted qa-date">{fmtShortDate(i.createdAt, now)}</span>
      <span className="qa-chips">{incidentChips(i, (iso) => fmtShortDate(iso, now)).map((c) => <Badge key={c.text} tone={c.tone}>{c.text}</Badge>)}</span>
      <span aria-hidden className="muted">›</span>
    </button>
  )
}

/** Restricted steward only: a filter, the server's live count first, "select all matching", a name and a reason. */
function NewIncident({ onCancel, onCreated }: { onCancel: () => void; onCreated: (incident: { id: string; name: string }) => void }) {
  const { toast } = useStore()
  const [sources, setSources] = useState<Source[]>([])
  const [filter, setFilter] = useState<QuarantineFilter>({ receivedFrom: '', receivedTo: '', sourceId: '', fields: {} })
  const [count, setCount] = useState<QuarantineCount | null>(null)
  const [counting, setCounting] = useState(false)
  const [countProblem, setCountProblem] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [recount, setRecount] = useState(0)

  useEffect(() => { let active = true; schema().then((s) => { if (active) setSources(s.sources.map(toSource)) }).catch(() => { if (active) setSources([]) }); return () => { active = false } }, [])
  const source = sources.find((s) => s.id === filter.sourceId)
  const notYet = filterProblem(filter)

  // The live count, a short pause after each change; a new count unticks "select all".
  useEffect(() => {
    setCount(null); setAll(false); setCountProblem(null)
    if (notYet) return
    let active = true
    const t = window.setTimeout(() => {
      setCounting(true)
      countQuarantineFilter(filter).then((c) => { if (active) setCount(c) }).catch((e) => { if (active) setCountProblem(refusalText(e)) }).finally(() => { if (active) setCounting(false) })
    }, 400)
    return () => { active = false; window.clearTimeout(t) }
  }, [JSON.stringify(filter), recount]) // eslint-disable-line react-hooks/exhaustive-deps

  // Task 0051: no limit; whatever matches is quarantined.
  const ready = !!count && count.count > 0 && all && nameReady(name) && reasonReady(reason) && !busy
  const set = (patch: Partial<QuarantineFilter>) => setFilter((f) => ({ ...f, ...patch }))

  const submit = async () => {
    if (!ready || !count) return
    setBusy(true); setProblem(null)
    try {
      const incident = await quarantineByFilter(filter, count.count, name.trim(), reason.trim())
      const n = inQuarantineCount(incident)
      toast({ tone: 'ok', title: `${countWords(n)} document${n === 1 ? '' : 's'} quarantined`, detail: `Incident “${incident.name}”. Everyone else sees ${n === 1 ? 'it' : 'them'} as temporarily unavailable.${incident.preparing ? ' The review list is being prepared.' : ''}` })
      onCreated({ id: incident.incidentId, name: incident.name })
    } catch (e) { setProblem(refusalText(e)); setRecount((x) => x + 1) }
    finally { setBusy(false) }
  }

  return <>
    <div><button type="button" className="v-btn quiet" onClick={onCancel} disabled={busy}><ArrowLeft size={16} aria-hidden />All incidents</button></div>
    <section className="v-panel qa-new" aria-label="New incident by filter">
      <h2>New incident by filter</h2>
      <div className="qa-fields">
        <label className="v-field qa-day"><span>Received from</span>
          <input className="v-input" type="date" value={filter.receivedFrom} max={filter.receivedTo || undefined} onChange={(e) => set({ receivedFrom: e.target.value })} /></label>
        <label className="v-field qa-day"><span>Received to</span>
          <input className="v-input" type="date" value={filter.receivedTo} min={filter.receivedFrom || undefined} onChange={(e) => set({ receivedTo: e.target.value })} /></label>
        <label className="v-field qa-wide"><span>Sending system</span>
          <select className="v-select" value={filter.sourceId} onChange={(e) => set({ sourceId: e.target.value, fields: {} })}>
            <option value="">Any sending system</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      </div>
      {source && source.fields.length > 0 && <div className="qa-fields">
        {source.fields.map((f) => <label key={f.key} className="v-field qa-wide"><span>{f.label}<span className="v-hint">{wholeHint(f)}</span></span>
          <input className="v-input" type={f.type === 'DATE' ? 'date' : 'text'} value={filter.fields?.[f.key] ?? ''} maxLength={FIELD_VALUE_MAX} autoComplete="off" spellCheck={false}
            onChange={(e) => set({ fields: { ...filter.fields, [f.key]: e.target.value } })} /></label>)}
      </div>}
      <p className="faint qa-p">Received dates are whole days in UTC. Field values must match in full; capitals don’t matter.</p>
      <FilterCount notYet={notYet} counting={counting} countProblem={countProblem} count={count} all={all} onAll={setAll} />
      <div className="qa-fields">
        <label className="v-field qa-name-field"><span>Incident name</span>
          <input className="v-input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="For example: Scanner fault, 12 November" /></label>
        <label className="v-field qa-grow"><span>Reason</span>
          <input className="v-input" value={reason} maxLength={REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="Why these documents must be reviewed" /></label>
      </div>
      {problem && <Callout tone="warn" title="Not quarantined">{problem}</Callout>}
      <div className="qa-actions">
        <button type="button" className="v-btn primary" disabled={!ready} onClick={() => void submit()}>{busy ? 'Quarantining…' : count && all ? `Quarantine ${countWords(count.count)} document${count.count === 1 ? '' : 's'}` : 'Quarantine'}</button>
        <button type="button" className="v-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </section>
  </>
}

/** The count first (task 0048, 0051): why it can't be counted yet, counting, a refusal, none, or "Select all N matching". */
export function FilterCount({ notYet, counting, countProblem, count, all, onAll }: { notYet: string | null; counting: boolean; countProblem: string | null; count: QuarantineCount | null; all: boolean; onAll: (on: boolean) => void }) {
  if (notYet) return <p className="faint qa-p" role="status">{notYet}</p>
  if (counting) return <p className="faint qa-p" role="status">Counting the matching documents…</p>
  if (countProblem) return <Callout tone="warn" title="Not counted">{countProblem}</Callout>
  if (!count) return null
  if (count.count === 0) return <div className="qa-count none" role="status"><AlertTriangle size={16} aria-hidden /><span>No document matches this filter</span></div>
  return (
    <div className="qa-count" role="status">
      <Check size={16} strokeWidth={2.2} aria-hidden />
      <b>{countWords(count.count)} document{count.count === 1 ? '' : 's'} match</b>
      <label className="v-check"><input type="checkbox" checked={all} onChange={(e) => onAll(e.target.checked)} />Select all {countWords(count.count)} matching document{count.count === 1 ? '' : 's'}</label>
      <span className="qa-count-note">You won&apos;t see their titles or contents here</span>
    </div>
  )
}

/**
 * Quarantine one document (record panel and viewer): into a new incident (name and reason) or an open one. Shown to
 * Stewards for documents they can open; the server checks the level again (SDV-QUA-002).
 */
export function QuarantineDialog({ documents, initialId, onClose, onDone }: { documents: { id: string; label: string }[]; initialId?: string; onClose: () => void; onDone: () => void }) {
  const { toast } = useStore()
  const [docId, setDocId] = useState(initialId ?? documents[0]?.id ?? '')
  const [incidents, setIncidents] = useState<QuarantineIncidentSummary[] | null>(null)
  const [into, setInto] = useState<'new' | 'open'>('new')
  const [incidentId, setIncidentId] = useState('')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    openQuarantineIncidents().then((open) => { if (!active) return; setIncidents(open); if (open[0]) setIncidentId(open[0].incidentId) })
      .catch(() => { if (active) setIncidents([]) })
    return () => { active = false }
  }, [])
  const ready = !!docId && !busy && (into === 'open' ? !!incidentId : nameReady(name) && reasonReady(reason))
  const submit = async () => {
    if (!ready) return
    setBusy(true); setProblem(null)
    try {
      const incident = await quarantineDocument(docId, into === 'open' ? { incidentId } : { name: name.trim(), reason: reason.trim() })
      toast({ tone: 'ok', title: 'Quarantined', detail: `In incident “${incident.name}”. Everyone else sees it as temporarily unavailable; you can still review it.` })
      onDone()
    } catch (e) { setProblem(refusalText(e)) }
    finally { setBusy(false) }
  }
  const open = incidents ?? []
  return (
    <Dialog title="Quarantine a document" onClose={() => { if (!busy) onClose() }} footer={<>
      <button type="button" className="v-btn" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className="v-btn primary" disabled={!ready} onClick={() => void submit()}>{busy ? 'Quarantining…' : 'Quarantine'}</button>
    </>}>
      {documents.length > 1 && <label className="v-field"><span>Document</span>
        <select className="v-select" value={docId} onChange={(e) => setDocId(e.target.value)}>{documents.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>}
      <fieldset className="q-into"><legend className="v-label">Into</legend>
        <label className="v-check"><input type="radio" name="q-into" checked={into === 'new'} onChange={() => setInto('new')} />A new incident</label>
        <label className="v-check"><input type="radio" name="q-into" checked={into === 'open'} disabled={open.length === 0} onChange={() => setInto('open')} />An open incident{incidents && open.length === 0 ? ' (none open)' : ''}</label>
      </fieldset>
      {into === 'new' ? <>
        <label className="v-field"><span>Incident name</span><input className="v-input" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="For example: Wrong customer's statement" /></label>
        <label className="v-field"><span>Reason</span><textarea className="v-input" rows={3} value={reason} maxLength={REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="Why it must be reviewed" /></label>
      </> : <label className="v-field"><span>Incident</span>
        <select className="v-select" value={incidentId} onChange={(e) => setIncidentId(e.target.value)}>{open.map((i) => <option key={i.incidentId} value={i.incidentId}>{i.name} · {plural(i.documentsInForce, 'document')}</option>)}</select></label>}
      <p className="muted">Until it is released, everyone else sees it as temporarily unavailable, without its level or why. Stewards who can open its level can still read and correct it. Nothing is deleted.</p>
      {problem && <Callout tone="warn" title="Not quarantined">{problem}</Callout>}
    </Dialog>
  )
}
