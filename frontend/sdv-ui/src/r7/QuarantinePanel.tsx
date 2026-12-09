import { useEffect, useState } from 'react'
import { useStore } from './store'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Badge, Banner, Callout, Dialog, Drawer, SkeletonRows, fmtDate } from './ui'
import { LevelBadge, refusalText, whenWords } from './Sensitivity'
import { Viewer } from './Viewer'
import { ExposureView } from './QuarantineExposure'
import type { RecordItem } from './model'
import { quarantineIncident, releaseQuarantinedDocument, requestIncidentRelease, type QuarantineIncident, type QuarantinedDocument } from './liveApi'
import { REASON_MAX, countWords, pageNote, plural, progressWords, reasonReady, releaseWords, scopeWords } from './quarantineWords'
import { declinedWords, hiddenLead, hiddenWords, inQuarantineWords, mayAskRelease, oneByOneLine, pendingWords } from './quarantineRules'
import { PRODUCT_NAME } from './brand'

// Task 0115 (SPEC §7, board QuarantineV2 view "Incident detail", IpadV2 "Quarantine"): the incident panel. It opens on
// top of the list from the right (a sheet from the bottom on iPad and phone; × and Esc close it): the summary with
// Exposure report and Request release of whole incident (the only filled button), the facts, the banners (being
// prepared, being released, release declined, release requested, documents not shown), the documents to review with
// Open and Release… and the one-by-one limit, paging, and "Released one by one" for who started the incident. Its
// rules are today's (task 0049 to 0114b): the server leaves out documents at levels the person can't open and only
// counts them; every refusal is said in the catalog's words for its code, never the server's message.

const pagesWords = (n: number | null) => (n == null ? '—' : plural(n, 'page'))

/** A minimal record for the viewer: the document's number and what the review list knows; never a title or file name. */
export function reviewRecord(d: QuarantinedDocument): RecordItem {
  const number = d.primaryIdentifier ?? '—'
  return {
    ref: 'quarantine:' + d.documentId, sourceId: '', identifiers: [{ label: d.primaryIdentifierLabel ?? 'Number', value: number }], metadata: [],
    title: number, updatedAt: d.quarantinedAt, incomplete: null,
    docs: [{ id: d.documentId, filename: 'Document', kind: 'Document', pages: d.pageCount ?? 0, ingestedAt: d.receivedAt ?? d.quarantinedAt, expiresAt: '', submissionId: '', level: d.level ?? undefined, quarantined: d.inForce }],
  }
}

export type IncidentActions = {
  onExposure: () => void
  onAsk: () => void
  onOpen: (d: QuarantinedDocument) => void
  onRelease: (d: QuarantinedDocument) => void
  onFirstPage: () => void
  onNextPage: () => void
}

/** Everything the panel says about one incident (drawn without loading, so it can be tested). first: the page's first document's number. */
export function IncidentBody({ incident, first, canViewPdf, busy, problem, actions }: { incident: QuarantineIncident; first: number; canViewPdf: boolean; busy: boolean; problem: string | null; actions: IncidentActions }) {
  // Task 0131 (#8): the server's order (in force first, then released; each oldest quarantined first), across pages.
  // Re-sorting one page here by received date made "oldest first" true only inside that page.
  const rows = incident.documents
  const open = incident.status === 'OPEN'
  const reviewable = incident.documentCount - incident.hiddenCount
  const where = pageNote(first, rows.length, reviewable)
  const paged = first > 1 || !!incident.next
  return <>
    <section className="qa-summary" aria-label={`Incident ${incident.name}`}>
      <div className="qa-summary-head">
        {open ? <Badge tone="warn">Open</Badge> : <Badge>Released</Badge>}
        {incident.preparing && <Badge tone="outline">Being prepared</Badge>}
        {incident.releasing && <Badge tone="outline">Being released</Badge>}
        <span className="grow" />
        <button type="button" className="v-btn" onClick={actions.onExposure}>Exposure report</button>
        {mayAskRelease(incident) && <button type="button" className="v-btn primary" disabled={busy} onClick={actions.onAsk}>Request release of whole incident</button>}
      </div>
      <dl className="qa-facts">
        <div><dt>In quarantine</dt><dd>{inQuarantineWords(incident)}</dd></div>
        <div><dt>Started</dt><dd>{incident.createdByName?.trim() || 'A Steward'} · {whenWords(incident.createdAt)}</dd></div>
        <div><dt>How</dt><dd>{scopeWords(incident.scope)}</dd></div>
        <div><dt>Reason</dt><dd>{incident.reason}</dd></div>
        {incident.preparing && incident.expectedCount != null && <div><dt>Prepared</dt><dd>{progressWords(incident.preparedCount, incident.expectedCount)}</dd></div>}
        {incident.releasing && <div><dt>Released</dt><dd>{releaseWords(incident.releasedCount, incident.documentCount)}</dd></div>}
        {incident.closedAt && <div><dt>Released</dt><dd>{whenWords(incident.closedAt)}</dd></div>}
      </dl>
    </section>

    {incident.preparing && incident.expectedCount != null && <Banner tone="info" lead="Being prepared:">
      {progressWords(incident.preparedCount, incident.expectedCount)}. Every matching document is quarantined already; the list below fills as {PRODUCT_NAME} prepares it. You can review and release the documents listed. The whole incident can be released once it is ready.</Banner>}
    {incident.releasing && <Banner tone="info" lead="Being released:">
      {releaseWords(incident.releasedCount, incident.documentCount)}. A Business admin approved the release of the whole incident; {PRODUCT_NAME} releases the documents in batches. Each document is available again once it is released. The incident ends when every one is released.</Banner>}
    {incident.declinedRelease && <Banner tone="warn" lead="Release declined:">{declinedWords(incident.declinedRelease, (iso) => whenWords(iso))}</Banner>}
    {incident.pendingRequestId && <Banner tone="info" lead="Release requested:">{pendingWords(incident, (iso) => whenWords(iso))}</Banner>}
    {incident.hiddenCount > 0 && <Banner tone="info" lead={hiddenLead(incident.hiddenCount)}>{hiddenWords(incident.hiddenCount)}</Banner>}
    {problem && <Callout tone="warn" title="Not done">{problem}</Callout>}

    <section className="qa-docs-card" aria-label="Documents to review">
      <header className="qa-docs-head">
        <h3>Documents to review · {countWords(Math.max(rows.length, reviewable))}</h3>
        {open && <span className="qa-limit">{oneByOneLine(incident.singleReleasesToday)}</span>}
      </header>
      <p className="faint qa-docs-note">{where ? `${where} ` : ''}Oldest first · you can read and correct them; print and download wait until release</p>
      {rows.length === 0 ? <p className="muted qa-docs-note">No document here that you can open.</p>
        : <table className="qa-docs" aria-label="Quarantined documents"><thead><tr><th>Number</th><th>Level</th><th>Received</th><th>Quarantined</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{rows.map((d) => <tr key={d.quarantineId}>
            <td className="lead mono" data-label={d.primaryIdentifierLabel ?? 'Number'}>{d.primaryIdentifier ?? '—'}</td>
            <td data-label="Level">{d.level ? <LevelBadge level={d.level} /> : '—'}</td>
            <td data-label="Received">{fmtDate(d.receivedAt)} · {pagesWords(d.pageCount)}</td>
            <td data-label="Quarantined" className="faint">{d.quarantinedByName?.trim() || 'A Steward'}, {fmtDate(d.quarantinedAt)}</td>
            <td data-label="Status">{d.inForce ? <Badge tone="bad">Quarantined</Badge> : <span className="faint">Released{d.releasedByName ? ` by ${d.releasedByName}` : ''}{d.releasedAt ? `, ${fmtDate(d.releasedAt)}` : ''}</span>}</td>
            <td className="act"><span className="qa-acts">
              {canViewPdf && <button type="button" className="v-btn sm" onClick={() => actions.onOpen(d)} aria-label={`Open ${d.primaryIdentifier ?? 'document'}`}>Open</button>}
              {d.inForce && <button type="button" className="v-btn sm" disabled={busy} onClick={() => actions.onRelease(d)} aria-label={`Release ${d.primaryIdentifier ?? 'document'}`}>Release…</button>}
            </span></td>
          </tr>)}</tbody></table>}
      {paged && <div className="qa-paging">
        {first > 1 && <button type="button" className="v-btn sm" onClick={actions.onFirstPage}>First page</button>}
        {incident.next && <button type="button" className="v-btn sm" onClick={actions.onNextPage}>Next {incident.listLimit}</button>}
      </div>}
    </section>

    {incident.singleReleases && incident.singleReleases.length > 0 && <section className="qa-docs-card" aria-label="Released one by one">
      <header className="qa-docs-head"><h3>Released one by one · {incident.singleReleases.length}</h3><span className="faint">Shown to you because you started this incident</span></header>
      <table className="qa-docs" aria-label="Documents released one by one"><thead><tr><th>Number</th><th>Released by</th><th>When</th></tr></thead>
        <tbody>{incident.singleReleases.map((s, i) => <tr key={i}><td className="lead mono" data-label="Number">{s.primaryIdentifier ?? 'Not shown'}</td><td data-label="Released by">{s.releasedByName?.trim() || 'A Steward'}</td><td data-label="When" className="faint">{whenWords(s.releasedAt)}</td></tr>)}</tbody></table>
    </section>}
  </>
}

/** Release one document: why it can be released (3 to 500 characters). */
export function ReleaseDialog({ doc, busy, onCancel, onRelease }: { doc: QuarantinedDocument; busy: boolean; onCancel: () => void; onRelease: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Dialog title="Release this document?" onClose={() => { if (!busy) onCancel() }} footer={<>
      <button type="button" className="v-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="v-btn primary" disabled={busy || !reasonReady(reason)} onClick={() => onRelease(reason.trim())}>{busy ? 'Releasing…' : 'Release document'}</button>
    </>}>
      <p><span className="mono">{doc.primaryIdentifier ?? '—'}</span>, {pagesWords(doc.pageCount)}, received {fmtDate(doc.receivedAt)}.</p>
      <label className="v-field"><span>Why it can be released</span>
        <textarea className="v-input" rows={3} value={reason} maxLength={REASON_MAX} data-autofocus onChange={(e) => setReason(e.target.value)} placeholder="For example: Reviewed, nothing exposed" /></label>
      <p className="muted">Once released, everyone who could open it before can open, print and download it again. The release is recorded in the audit.</p>
    </Dialog>
  )
}

/** Ask for the whole release: someone else decides it; the Business admin doesn't see the reason. */
export function AskReleaseDialog({ incident, busy, onCancel, onSend }: { incident: Pick<QuarantineIncident, 'name' | 'documentsInForce'>; busy: boolean; onCancel: () => void; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const n = incident.documentsInForce
  return (
    <Dialog title="Request release of the whole incident" onClose={() => { if (!busy) onCancel() }} footer={<>
      <button type="button" className="v-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="v-btn primary" disabled={busy || !reasonReady(reason)} onClick={() => onSend(reason.trim())}>{busy ? 'Sending…' : 'Send request'}</button>
    </>}>
      <p>{countWords(n)} document{n === 1 ? '' : 's'} in “{incident.name}” would be released at once, after a Business admin approves.</p>
      <label className="v-field"><span>Why it can be released</span>
        <textarea className="v-input" rows={3} value={reason} maxLength={REASON_MAX} data-autofocus onChange={(e) => setReason(e.target.value)} placeholder="For example: Review finished, nothing exposed" /></label>
      <p className="muted">The Business admin sees the incident&apos;s name, counts, levels and dates, not your reason. Someone else must decide it.</p>
    </Dialog>
  )
}

/**
 * The panel: loads the incident a page at a time (task 0052), reads it again every 3 seconds while it is prepared or
 * released (task 0051, 0052), and opens a document in the viewer (the panel steps aside, and comes back after).
 * onChanged: something changed that the list shows (a release, a request).
 */
export function IncidentPanel({ incidentId, name, onClose, onChanged }: { incidentId: string; name: string; onClose: () => void; onChanged: () => void }) {
  const { can, toast } = useStore()
  const [incident, setIncident] = useState<QuarantineIncident | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [releasing, setReleasing] = useState<QuarantinedDocument | null>(null)
  const [asking, setAsking] = useState(false)
  const [view, setView] = useState<'incident' | 'exposure'>('incident')
  const [viewing, setViewing] = useState<QuarantinedDocument | null>(null)
  // Task 0052: after: where this page starts (null: the first); first: its first document's number.
  const [page, setPage] = useState<{ after: string | null; first: number }>({ after: null, first: 1 })

  useEffect(() => {
    let active = true
    quarantineIncident(incidentId, page.after).then((i) => { if (active) { setIncident(i); setError(null) } }).catch((e) => { if (active) setError(loadFailed('The quarantine incident did not load', e)) })
    return () => { active = false }
  }, [incidentId, reload, page])
  const working = !!incident?.preparing || !!incident?.releasing
  useEffect(() => {
    if (!working) return
    const t = window.setInterval(() => setReload((x) => x + 1), 3000)
    return () => window.clearInterval(t)
  }, [working])

  const release = async (d: QuarantinedDocument, reason: string) => {
    if (!reasonReady(reason) || busy) return
    setBusy(true); setProblem(null)
    try {
      await releaseQuarantinedDocument(d.documentId, reason)
      toast({ tone: 'ok', title: 'Released', detail: `${d.primaryIdentifier ?? 'The document'} is available again. The release is in the audit.` })
      setReleasing(null)
    } catch (e) { setProblem(refusalText(e)); setReleasing(null) }
    finally { setBusy(false); setReload((x) => x + 1); onChanged() }
  }
  const askRelease = async (reason: string) => {
    if (!incident || !reasonReady(reason) || busy) return
    setBusy(true); setProblem(null)
    try {
      await requestIncidentRelease(incident.incidentId, reason)
      toast({ tone: 'ok', title: 'Release requested', detail: 'A Business admin decides it under For you. Until then the documents stay quarantined.' })
      setAsking(false)
    } catch (e) { setProblem(refusalText(e)); setAsking(false) }
    finally { setBusy(false); setReload((x) => x + 1); onChanged() }
  }

  if (viewing) {
    return <Viewer record={reviewRecord(viewing)} results={[reviewRecord(viewing)]} docId={viewing.documentId} backLabel="Incident" recordTitle={viewing.primaryIdentifier ?? undefined}
      onClose={() => { setViewing(null); setReload((x) => x + 1) }} />
  }
  const title = incident?.name ?? name
  return <>
    <Drawer eyebrow="Quarantine incident" title={view === 'exposure' ? `Exposure: ${title}` : title} onClose={onClose} wide className="qa-panel">
      {view === 'exposure' ? <ExposureView incidentId={incidentId} onBack={() => setView('incident')} />
        : error && !incident ? <FailureNotice failure={error} loadTitle="The incident didn't load" onRetry={() => setReload((x) => x + 1)} />
        : !incident ? <SkeletonRows rows={5} columns={4} label="Reading the incident" />
        : <IncidentBody incident={incident} first={page.first} canViewPdf={can('VIEW_PDF')} busy={busy} problem={problem} actions={{
          onExposure: () => setView('exposure'),
          onAsk: () => setAsking(true),
          onOpen: (d) => setViewing(d),
          onRelease: (d) => setReleasing(d),
          onFirstPage: () => setPage({ after: null, first: 1 }),
          onNextPage: () => { if (incident.next) setPage({ after: incident.next, first: page.first + incident.documents.length }) },
        }} />}
    </Drawer>
    {releasing && <ReleaseDialog doc={releasing} busy={busy} onCancel={() => setReleasing(null)} onRelease={(reason) => void release(releasing, reason)} />}
    {asking && incident && <AskReleaseDialog incident={incident} busy={busy} onCancel={() => setAsking(false)} onSend={(reason) => void askRelease(reason)} />}
  </>
}
