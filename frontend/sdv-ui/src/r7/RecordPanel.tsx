import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Download, Lock, Printer, ShieldOff } from 'lucide-react'
import type { SensitivityLevel } from '../api'
import { useStore } from './store'
import type { RecordItem, Source } from './model'
import { LOCKED_MESSAGE, LevelBadge, LevelDialog, RecordLevelBox } from './Sensitivity'
import { documentActivity, record as loadRecord, toRecord, type LiveDocumentActivity } from './liveApi'
import { failureText } from './CardError'
import { Badge, Callout, actorWords, auditEventLabel, fmtDate, fmtRel, fmtShortDate, SensitiveMark } from './ui'
import { orderedPreview } from './recordColumns'
import { QuarantineDialog } from './Quarantine'
import { UNAVAILABLE, UNAVAILABLE_SENTENCE } from './quarantineWords'
import { GreyedAction, LEVEL_WORDS, MatchMark } from './recordMarks'
import { ASK_STEWARD, actionState, readsOnly, type ActionState } from './readOnlyActions'
import type { MatchedField } from './quickSearchRules'

// Task 0112 (SPEC §4 "Record details", board RecordsResults): today's record panel, moved here from Workspace.tsx.
// It opens from the right over the results (a bottom sheet at iPad width): identifiers, the level box with Level,
// the missing callout, documents with their states, Quarantine a document, Details with match marks, Open documents,
// Recent activity with Include views.

/** What the search result said about a record; kept apart so loading the full record does not change the row. */
export type FieldValue = { label: string; value: string }
export type Summary = { /** the server's record title, null when it has none */ title: string | null; identifiers: FieldValue[]; preview: FieldValue[]; docs: number; incomplete: boolean; expected: number; received: number; /** an "anywhere" search only */ matched: MatchedField[]; /** task 0026: highest level this person can't open, or null */ restricted?: SensitivityLevel | null; /** task 0049: documents temporarily unavailable (quarantined) to this person */ unavailable?: number }

/** The read-only reader's row of greyed take-out actions (Download, Print, Quarantine) with the words under it. */
export function ReadOnlyActions({ states }: { states: { download: ActionState; print: ActionState; quarantine: ActionState } }) {
  const greyed = [
    states.download === 'greyed' && <GreyedAction key="d" icon={<Download size={15} aria-hidden />} label="Download" />,
    states.print === 'greyed' && <GreyedAction key="p" icon={<Printer size={15} aria-hidden />} label="Print" />,
    states.quarantine === 'greyed' && <GreyedAction key="q" icon={<ShieldOff size={15} aria-hidden />} label="Quarantine" />,
  ].filter(Boolean)
  if (!greyed.length) return null
  return (
    <div className="rc-readonly">
      <div className="row wrap" style={{ gap: 8 }}>{greyed}</div>
      <p className="faint">{ASK_STEWARD} to download, print or quarantine a document.</p>
    </div>
  )
}

export function RecordPanelBody({ record, summary, onOpen, source, action, needle }: { record: RecordItem; summary?: Summary; onOpen: (id: string) => void; source?: Source; /** Shown after Details (Open documents) */ action?: ReactNode; /** "anywhere" text: marked in Details (task 0022) */ needle?: string }) {
  const { can, toast, setRecords, heldRoles } = useStore()
  // Task 0029: the Level dialog for the whole record (Stewards only), and the record reloaded after a change.
  const [levelOpen, setLevelOpen] = useState(false)
  const reloadRecord = () => loadRecord(record.ref).then((r) => setRecords((prev) => prev.map((x) => (x.ref === r.recordRef ? toRecord(r) : x)))).catch(() => { /* the panel keeps what it showed */ })
  // Details: the record's fields in the sending system's own order, without its identifiers; dates as "30 Sep 2026".
  const idLabels = new Set(record.identifiers.map((i) => i.label))
  const details = orderedPreview(record.metadata.filter((m) => !idLabels.has(m.label)), source)
    .map((m) => (source?.fields.find((f) => f.label === m.label)?.type === 'DATE' ? { ...m, value: fmtDate(m.value) } : m))
  const [more, setMore] = useState(false)
  const [includeViews, setIncludeViews] = useState(false)
  const [liveEvents, setLiveEvents] = useState<(LiveDocumentActivity & { filename: string })[]>([])
  const [activityFailure, setActivityFailure] = useState('')
  const docIds = record.docs.map((d) => d.id).join(',')
  useEffect(() => {
    if (!record.docs.length) { setLiveEvents([]); return }
    let active = true
    setActivityFailure('')
    Promise.all(record.docs.map((d) => documentActivity(d.id, includeViews, 100).then((rows) => rows.map((e) => ({ ...e, filename: d.filename })))))
      .then((groups) => { if (active) setLiveEvents(groups.flat().sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))) })
      .catch((e) => { if (active) { setLiveEvents([]); setActivityFailure(failureText('Record panel: activity did not load', e)) } })
    return () => { active = false }
  }, [record.ref, docIds, includeViews])
  const inc = record.incomplete
  const locked = record.locked ?? []
  const unavailable = record.unavailable ?? []
  const docCount = record.docs.length + locked.length + unavailable.length
  // Task 0049: a Steward quarantines one of the documents they can open, into a new or an open incident.
  const [quarantining, setQuarantining] = useState(false)
  const quarantinable = can('QUARANTINE_DOCUMENTS') ? record.docs.filter((d) => !d.quarantined) : []
  const loadingDocs = docCount === 0 && (summary?.docs ?? 0) > 0
  // Task 0112 item 6: the Business admin reads only; Download, Print and Quarantine show greyed.
  const reader = readsOnly(heldRoles.map((r) => r.id))
  const states = { download: actionState(can('DOWNLOAD_CURRENT_PDF'), reader), print: actionState(can('PRINT_DOCUMENT'), reader), quarantine: actionState(can('QUARANTINE_DOCUMENTS'), reader) }
  return (
    <>
      {reader && <span className="v-badge outline rc-readonly-pill">Read only</span>}
      <div className={`ws-ids${record.identifiers.length > 2 ? ' wrap' : ''}`}>{record.identifiers.map((i) => <div key={i.label}><span>{i.label}<SensitiveMark on={i.sensitive} /></span><strong title={i.value}>{i.value}</strong></div>)}</div>
      {/* Task 0029, board Sens-Results: the record's own level; Level for Document and Restricted stewards only (hidden for others). */}
      <RecordLevelBox record={record} action={can('CHANGE_SENSITIVITY_LEVEL') ? <button type="button" className="v-btn sm" onClick={() => setLevelOpen(true)} disabled={record.recordLevel === undefined}>Level</button> : undefined} />
      {(inc || summary?.incomplete) && (
        inc && inc.expected > 0 ? (
          <Callout tone="warn" title={`${inc.received} of ${inc.expected} documents received`}>
            {inc.missing && inc.missing.length > 0 ? `Still expected: ${inc.missing.join(', ')}. ` : ''}The ones below are ready to open.
          </Callout>
        ) : <Callout tone="warn" title="Missing documents">Some expected documents have not arrived yet.</Callout>
      )}
      <div className="stack" style={{ gap: 8 }}>
        <h3>Documents · {docCount || summary?.docs || 0}</h3>
        {loadingDocs ? <p className="faint">Loading documents…</p> : (
          <ul className="ws-docs">
            {record.docs.map((d) => (
              <li key={d.id}>
                <button type="button" className="ws-doc" onClick={() => onOpen(d.id)} disabled={!can('VIEW_PDF')}>
                  <span className="sheet" aria-hidden />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <strong className="truncate">{d.kind}</strong>
                    <span>{d.pages > 0 ? `${d.pages} page${d.pages === 1 ? '' : 's'} · ` : ''}received {fmtShortDate(d.ingestedAt)}{d.redacted && ' · redacted'}</span>
                  </span>
                  {d.quarantined && <Badge tone="warn">Quarantined</Badge>}
                </button>
              </li>
            ))}
            {/* Task 0049: a quarantined document this person can't open: only that it is temporarily unavailable. Task 0051: nothing else. */}
            {unavailable.map((id) => (
              <li key={id}>
                <button type="button" className="ws-doc locked" aria-label={`${UNAVAILABLE} document. ${UNAVAILABLE_SENTENCE}`}
                  onClick={() => toast({ tone: 'bad', title: UNAVAILABLE_SENTENCE })}>
                  <span className="lsheet" aria-hidden><Clock size={14} /></span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <strong>{UNAVAILABLE}</strong>
                  </span>
                </button>
              </li>
            ))}
            {/* Task 0026: a document this person can't open shows only that it is restricted and its level. */}
            {locked.map((d) => (
              <li key={d.id}>
                <button type="button" className="ws-doc locked" aria-label={`Restricted document, ${LEVEL_WORDS[d.level]}. ${LOCKED_MESSAGE}.`}
                  onClick={() => toast({ tone: 'bad', title: LOCKED_MESSAGE })}>
                  <span className="lsheet" aria-hidden><Lock size={14} /></span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <strong>Restricted</strong>
                    <span>You can't open this document</span>
                  </span>
                  <LevelBadge level={d.level} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {quarantinable.length > 0 && <button type="button" className="v-btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setQuarantining(true)}><ShieldOff size={15} aria-hidden />Quarantine a document</button>}
        <ReadOnlyActions states={states} />
      </div>
      {details.length > 0 && (
        <div className="stack" style={{ gap: 10 }}>
          <h3>Details</h3>
          {/* Canvas board 2: label beside value; the number is in the box above, so it isn't repeated. */}
          <dl className="ws-kv">{details.map((m) => <div key={m.label}><dt>{m.label}<SensitiveMark on={m.sensitive} /></dt><dd><MatchMark text={m.value} needle={needle} /></dd></div>)}</dl>
        </div>
      )}
      {action}
      <div className="stack" style={{ gap: 10 }}>
        <h3>Recent activity</h3>
        <label className="v-check"><input type="checkbox" checked={includeViews} onChange={(e) => setIncludeViews(e.target.checked)} />Include document view activity</label>
        {activityFailure && <Callout tone="warn" title="Activity unavailable">{activityFailure}</Callout>}
        <ol className="v-timeline">
          {liveEvents.slice(0, more ? 100 : 3).map((a) => <li key={a.auditEventId}><span className={`pt ${a.outcome === 'SUCCESS' ? 'ok' : 'bad'}`} aria-hidden /><div className="stack" style={{ gap: 0 }}><strong>{auditEventLabel(a.action, a.safeDetailsJson, a.filename, true)}</strong><span>{actorWords(a.actorType)} · {fmtRel(a.occurredAt)}</span></div></li>)}
        </ol>
        {!activityFailure && liveEvents.length === 0 && <p className="faint">No matching activity.</p>}
        {liveEvents.length > 3 && <button type="button" className="v-btn quiet sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMore((m) => !m)}>{more ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}{more ? 'Show less' : 'Show more'}</button>}
      </div>
      {!can('VIEW_PDF') && <Callout tone="warn" title="Viewing isn't assigned"><AlertTriangle size={0} aria-hidden />Your role can find this record but not open its documents.</Callout>}
      {quarantining && <QuarantineDialog documents={quarantinable.map((d) => ({ id: d.id, label: `${d.kind} · received ${fmtShortDate(d.ingestedAt)}${d.pages > 0 ? ` · ${d.pages} page${d.pages === 1 ? '' : 's'}` : ''}` }))}
        onClose={() => setQuarantining(false)} onDone={() => { setQuarantining(false); void reloadRecord() }} />}
      {levelOpen && <LevelDialog record={record} initialScope="record" onClose={() => setLevelOpen(false)}
        onChanged={(_, r) => {
          setLevelOpen(false)
          toast(r.outcome === 'APPLIED'
            ? { title: `Level raised to ${LEVEL_WORDS[r.level]}`, detail: r.canStillOpen ? undefined : "You can no longer open this record's documents." }
            : { title: 'Request sent', detail: 'A Business admin approves it before the level changes.' })
          void reloadRecord()
        }} />}
    </>
  )
}
