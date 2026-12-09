import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { useStore } from './store'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Callout, Pager, SkeletonRows, Tile, Tiles, fmtDate, fmtDateTime } from './ui'
import { LevelBadge } from './Sensitivity'
import { restrictions, restrictionChanges, restrictedRecords, type RestrictionChange, type RestrictedRecord, type RestrictionsOverview } from './liveApi'
import { changeScopeWords, levelWords, oldestWords, recordWords } from './restrictionWords'
import { levelsShown, restrictionTiles } from './adminRules'

/**
 * Task 0055; task 0116 (SPEC §9, board AdminOversight "Restrictions"): the Business admin's read-only Restrictions page:
 * six counts, then each part, linked to the page where a Business admin changes it (lowering requests: For you; legal
 * holds: Legal holds). Levels and quarantine are the Stewards' (in Records and Quarantine), so they have no link.
 * Records by their primary identifier only: never a document ID, title, file name, content or reason.
 */
const n = (v: number) => v.toLocaleString('en-GB')

export function Restrictions() {
  const { can, navigate } = useStore()
  const [overview, setOverview] = useState<RestrictionsOverview | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [records, setRecords] = useState<{ items: RestrictedRecord[]; next: string | null; pages: string[] } | null>(null)
  const [changes, setChanges] = useState<{ items: RestrictionChange[]; next: string | null; pages: string[] } | null>(null)
  const [system, setSystem] = useState('')
  const allowed = can('VIEW_RESTRICTIONS')

  useEffect(() => {
    if (!allowed) return
    let active = true
    restrictions().then((o) => {
      if (!active) return
      setOverview(o); setError(null)
      setRecords({ ...o.records, pages: [] }); setChanges({ ...o.changes, pages: [] })
    }).catch((e) => { if (active) setError(loadFailed('The restrictions did not load', e)) })
    return () => { active = false }
  }, [allowed, reload])

  const pageRecords = async (after: string | null, pages: string[]) => {
    try { const p = after ? await restrictedRecords(after) : overview!.records; setRecords({ ...p, pages }) } catch (e) { setError(loadFailed('The restricted records did not load', e)) }
  }
  const pageChanges = async (after: string | null, pages: string[]) => {
    try { const p = after ? await restrictionChanges(after) : overview!.changes; setChanges({ ...p, pages }) } catch (e) { setError(loadFailed('The level changes did not load', e)) }
  }

  if (!allowed) return <Callout tone="warn" title="Only a Business admin sees the restrictions" />
  if (error && !overview) return <FailureNotice failure={error} loadTitle="The restrictions didn't load" onRetry={() => setReload((x) => x + 1)} />
  if (!overview || !records || !changes) return <section className="v-panel flush"><SkeletonRows rows={5} columns={4} label="Reading the restrictions" /></section>
  const link = (label: string, go: () => void) => <button type="button" className="v-btn sm" onClick={go}>{label}<ArrowRight size={14} aria-hidden /></button>
  return <RestrictionsView o={overview} records={records} changes={changes} system={system} onSystem={setSystem}
    lowerLink={link('For you', () => navigate('foryou', 'inbox'))} holdLink={link('Legal holds', () => navigate('governance', 'holds'))}
    onRecords={(after, pages) => void pageRecords(after, pages)} onChanges={(after, pages) => void pageChanges(after, pages)} />
}

type Paged<T> = { items: T[]; next: string | null; pages: string[] }

export function RestrictionsView({ o, records, changes, system, onSystem, lowerLink, holdLink, onRecords, onChanges }: { o: RestrictionsOverview; records: Paged<RestrictedRecord>; changes: Paged<RestrictionChange>; system: string; onSystem: (s: string) => void; lowerLink: ReactNode; holdLink: ReactNode; onRecords: (after: string | null, pages: string[]) => void; onChanges: (after: string | null, pages: string[]) => void }) {
  const levels = levelsShown(o, system)
  return <>
    <Tiles label="Restrictions at a glance">{restrictionTiles(o).map((t) => <Tile key={t.label} label={t.label} count={n(t.count)} needs={t.needs} />)}</Tiles>

    <section className="v-panel flush" aria-labelledby="adm-levels">
      <header className="adm-head"><h2 id="adm-levels">Restricted documents by sending system</h2><span className="faint">Counted {fmtDateTime(o.levelsCountedAt)} · Stewards change levels in Records</span>
        {o.levels.length > 1 && <select className="v-select adm-auto" aria-label="Sending system" value={system} onChange={(e) => onSystem(e.target.value)}>
          <option value="">Every sending system</option>{o.levels.map((l) => <option key={l.sendingSystem} value={l.sendingSystem}>{l.sendingSystem}</option>)}</select>}</header>
      <table className="v-table" aria-label="Restricted documents by sending system">
        <thead><tr><th>Sending system</th><th className="num">Confidential</th><th className="num">Highly Confidential</th></tr></thead>
        <tbody>
          {o.levels.length === 0 && <tr><td colSpan={3} className="faint">No document is above Standard.</td></tr>}
          {levels.map((l) => <tr key={l.sendingSystem}><td className="lead" data-label="Sending system">{l.sendingSystem}</td><td className="num" data-label="Confidential">{n(l.confidential)}</td><td className="num" data-label="Highly Confidential">{n(l.highlyConfidential)}</td></tr>)}
          {o.levels.length > 0 && !system && <tr><td className="lead" data-label="Sending system"><b>Every sending system</b></td><td className="num" data-label="Confidential"><b>{n(o.confidential)}</b></td><td className="num" data-label="Highly Confidential"><b>{n(o.highlyConfidential)}</b></td></tr>}
        </tbody>
      </table>
    </section>

    <div className="adm-three">
      <section className="v-panel adm-card" aria-label="Lowering requests waiting">
        <header className="adm-card-row"><h2 className="adm-card-h">Lowering requests waiting · {n(o.lowerings.waiting)}</h2>{lowerLink}</header>
        <p className="muted">{o.lowerings.waiting === 0 ? 'Nothing is waiting.' : oldestWords(o.lowerings.oldest)}</p>
      </section>
      <section className="v-panel adm-card" aria-label="Legal holds">
        <header className="adm-card-row"><h2 className="adm-card-h">Legal holds · {n(o.legalHolds.holds)}</h2>{holdLink}</header>
        <p className="muted">{o.legalHolds.documents === 0 ? 'No document is held.' : `${n(o.legalHolds.documents)} document${o.legalHolds.documents === 1 ? '' : 's'} held: never deleted by the daily cleanup.`}</p>
      </section>
      <section className="v-panel adm-card" aria-label="Quarantine">
        <header className="adm-card-row"><h2 className="adm-card-h">Open quarantine incidents · {n(o.quarantine.incidents)}</h2></header>
        <p className="muted">{o.quarantine.incidents === 0 ? 'No document is quarantined.'
          : `${n(o.quarantine.documents)} document${o.quarantine.documents === 1 ? '' : 's'} quarantined${o.quarantine.preparing ? `; ${n(o.quarantine.preparing)} incident${o.quarantine.preparing === 1 ? '' : 's'} still being prepared` : ''}. The Stewards review them under Quarantine.`}</p>
      </section>
    </div>

    <section className="v-panel flush" aria-labelledby="adm-reclevels">
      <header className="adm-head"><h2 id="adm-reclevels">Records with a record level · {n(o.restrictedRecords)}</h2><span className="faint">Every document of the record counts at this level · newest first</span></header>
      {records.items.length === 0 ? <p className="muted adm-pad">No record has a record level above Standard.</p>
        : <table className="v-table" aria-label="Restricted records"><thead><tr><th>Record</th><th>Level</th><th>Set</th></tr></thead>
          <tbody>{records.items.map((r, i) => <tr key={i + (r.identifier ?? '')}>
            <td className="lead mono" data-label={r.identifierLabel ?? 'Record'}>{recordWords(r)}</td>
            <td data-label="Level"><LevelBadge level={r.level} /></td>
            <td data-label="Set" className="faint">{fmtDate(r.setAt)}</td></tr>)}</tbody></table>}
      <Pager next={records.next} pages={records.pages} onPage={onRecords} />
    </section>

    <section className="v-panel flush" aria-labelledby="adm-changes">
      <header className="adm-head"><h2 id="adm-changes">Level changes, last 30 days · {n(o.levelChanges)}</h2><span className="faint">Newest first · each reason is kept with its change, not in the audit</span></header>
      {changes.items.length === 0 ? <p className="muted adm-pad">No level was changed in the last 30 days.</p>
        : <table className="v-table" aria-label="Level changes"><thead><tr><th>When</th><th>Record</th><th>What</th><th>From</th><th>To</th><th>Who</th></tr></thead>
          <tbody>{changes.items.map((c, i) => <tr key={i + c.changedAt}>
            <td className="lead faint" data-label="When">{fmtDateTime(c.changedAt)}</td>
            <td data-label="Record" className="mono">{recordWords(c)}</td>
            <td data-label="What">{changeScopeWords(c.scope)}</td>
            <td data-label="From">{levelWords(c.fromLevel)}</td>
            <td data-label="To">{levelWords(c.toLevel)}</td>
            <td data-label="Who">{c.changedBy}</td></tr>)}</tbody></table>}
      <Pager next={changes.next} pages={changes.pages} onPage={onChanges} />
    </section>
  </>
}
