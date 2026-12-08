import { useEffect, useState, type ReactNode } from 'react'
import { Files } from 'lucide-react'
import { Callout, Drawer } from './ui'
import { failureText } from './CardError'
import { DocPicture } from './RecordsResults'
import { releaseDocuments, type ReleaseDocument, type ReleaseDocuments } from './liveApi'
import {
  LEVEL, alsoWaiting, approveEffect, firstName, historyWords, levelCell, levelChipClass, levelsShort, mayOpen, mayPicture, panelKind, panelTitle,
  plural, shortDay, waitedFor, whenAt, type Waiting,
} from './forYouRules'
import { PRODUCT_NAME } from './brand'

// Task 0114 (SPEC §6, boards ForYouV2, ForYouDark, IpadV2 "For you · decision sheet"): the decision panel. It opens on
// top of the list from the right (a sheet from the bottom on iPad and phone): the kind, title and contract; the e-mail
// note; Asked by, When, Reason, Level; the document card (first-page picture, never for Highly Confidential, and Open
// in the viewer); a quarantine release's documents; "If you approve: …" from the request's real terms; the requester's
// last 30 days; what else waits on the contract. Approve is the only filled button. Never a title, file name or content.

export type PanelFacts = {
  w: Waiting
  /** Every waiting item, for "Also waiting on this contract". */
  all: Waiting[]
  grantHours: number | null
  canViewPdf: boolean
  fromEmail: { action: 'APPROVE' | 'DECLINE' | null } | null
  now?: number
}

/** Everything the panel says about one request (drawn without the panel, so it can be tested). */
export function DecisionFacts({ w, all, grantHours, canViewPdf, fromEmail, now = Date.now(), onOpenViewer, releaseList }: PanelFacts & { onOpenViewer?: () => void; releaseList?: ReactNode }) {
  const level = levelCell(w)
  const who = w.type === 'release' ? w.q.requestedByName : w.r.requester
  const asked = w.type === 'release' ? w.q.requestedAt : w.r.requestedAt
  const history = w.type === 'request' ? historyWords(w.r.requesterLast30Days) : null
  return (
    <div className="fy-facts">
      <div className="fy-sub">{w.type === 'release'
        ? <>{plural(w.q.documentCount, 'document')} · quarantined since {shortDay(w.q.incidentCreatedAt, now)}</>
        : <><span className="faint">{w.r.primaryIdentifierLabel ?? 'Record'}</span> <span className="mono">{w.r.primaryIdentifier ?? '—'}</span>{w.r.position ? ` · document ${w.r.position.index} of ${w.r.position.of}` : ''}</>}</div>
      {fromEmail && <p className="fy-mailnote">Opened from the link in your e-mail{fromEmail.action ? `, which asks to ${fromEmail.action === 'DECLINE' ? 'decline' : 'approve'} it` : ''}.</p>}
      <dl className="fy-kv">
        <dt>Asked by</dt><dd><b>{who}</b></dd>
        <dt>When</dt><dd>{whenAt(asked, now)} · {waitedFor(asked, now)} ago{w.type === 'release' ? ` · expires ${whenAt(w.q.expiresAt, now)}, if nobody decides` : ''}</dd>
        {w.type === 'request' && <><dt>Reason</dt><dd>“{w.r.reason}”</dd></>}
        <dt>Level</dt><dd><span className={levelChipClass(level.tone)}>{level.text}</span></dd>
      </dl>
      <DocumentCard w={w} canViewPdf={canViewPdf} now={now} onOpenViewer={onOpenViewer} />
      {releaseList}
      <div className="fy-effect"><b>If you approve:</b> {approveEffect(w, grantHours, now)}</div>
      {history && <div className="fy-fact"><b>{firstName(who)}’s requests, last 30 days</b><span className="muted">{history}</span></div>}
      <div className="fy-fact"><b>Also waiting on this {w.type === 'release' ? 'incident' : 'contract'}</b><span className="muted">{alsoWaiting(w, all)}</span></div>
      <p className="faint fy-own">You can’t decide your own request: {PRODUCT_NAME} refuses it.</p>
    </div>
  )
}

/** The document card: first-page picture (or the sheet), what it is, and Open in the viewer when the person may open it. */
function DocumentCard({ w, canViewPdf, now, onOpenViewer }: { w: Waiting; canViewPdf: boolean; now: number; onOpenViewer?: () => void }) {
  if (w.type === 'release') {
    const q = w.q
    const received = q.firstReceivedAt ? `received ${shortDay(q.firstReceivedAt, now)}${q.lastReceivedAt && shortDay(q.lastReceivedAt, now) !== shortDay(q.firstReceivedAt, now) ? ` – ${shortDay(q.lastReceivedAt, now)}` : ''}` : ''
    return <div className="fy-doc"><span className="rc-doc-pic empty" aria-hidden><Files size={18} /></span>
      <div className="fy-doc-text"><b>{q.incidentName}</b><span className="muted">{[plural(q.documentCount, 'document'), received, levelsShort(q.standard, q.confidential, q.highlyConfidential)].filter(Boolean).join(' · ')}</span></div></div>
  }
  const r = w.r
  if (r.scope === 'RECORD') {
    return <div className="fy-doc"><span className="rc-doc-pic empty" aria-hidden><Files size={18} /></span>
      <div className="fy-doc-text"><b>Whole contract</b><span className="muted">{r.documentCount != null ? plural(r.documentCount, 'document') : 'Every document'} of <span className="mono">{r.primaryIdentifier ?? '—'}</span>{r.recordLevel ? ` · contract level ${LEVEL[r.recordLevel]}` : ''}</span></div></div>
  }
  const open = mayOpen(r, canViewPdf)
  const facts = [r.pageCount != null ? plural(r.pageCount, 'page') : '', r.receivedAt ? `received ${shortDay(r.receivedAt, now)}` : '', r.level ? LEVEL[r.level] : ''].filter(Boolean).join(' · ')
  return (
    <div className="fy-doc">
      {r.documentId ? <DocPicture docId={r.documentId} allowed={mayPicture(r, canViewPdf)} /> : <span className="rc-doc-pic" aria-hidden><span className="sheet" /></span>}
      <div className="fy-doc-text">
        <b>One document</b>
        <span className="muted">{facts || '—'}</span>
        {open && onOpenViewer ? <button type="button" className="v-link" onClick={onOpenViewer}>Open in the viewer</button>
          : r.level === 'HIGHLY_CONFIDENTIAL' ? <span className="faint">Highly Confidential: only a Restricted steward opens it.</span> : null}
      </div>
    </div>
  )
}

/** A quarantine release's documents, 50 at a time; documents of levels the approver can't open are only counted. */
export function ReleaseDocumentList({ incidentId, documentCount, levels }: { incidentId: string; documentCount: number; levels: string }) {
  const [docs, setDocs] = useState<ReleaseDocument[] | null>(null)
  const [page, setPage] = useState<ReleaseDocuments | null>(null)
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setDocs(null); setPage(null); setFailure('')
    releaseDocuments(incidentId).then((p) => { if (live) { setDocs(p.documents); setPage(p) } })
      .catch((e) => { if (live) setFailure(failureText('For you: the incident’s documents did not load', e)) })
    return () => { live = false }
  }, [incidentId])
  const more = async () => {
    if (!page?.next || busy) return
    setBusy(true)
    try { const p = await releaseDocuments(incidentId, page.next); setDocs((d) => [...(d ?? []), ...p.documents]); setPage(p) }
    catch (e) { setFailure(failureText('For you: more of the incident’s documents did not load', e)) }
    finally { setBusy(false) }
  }
  return <ReleaseDocumentRows documentCount={documentCount} levels={levels} docs={docs} hiddenCount={page?.hiddenCount ?? 0} hasMore={!!page?.next} busy={busy} failure={failure} onMore={() => void more()} />
}

/** The list itself (drawn without loading, so it can be tested). */
export function ReleaseDocumentRows({ documentCount, levels, docs, hiddenCount, hasMore, busy, failure, onMore, now = Date.now() }: { documentCount: number; levels: string; docs: ReleaseDocument[] | null; hiddenCount: number; hasMore: boolean; busy: boolean; failure: string; onMore: () => void; now?: number }) {
  return (
    <section className="fy-rel" aria-label="Documents in this incident">
      <header><b>{plural(documentCount, 'document')} in this incident</b><span className="muted">{levels}</span></header>
      {failure ? <div className="fy-rel-note"><Callout tone="warn" title="The documents didn't load">{failure}</Callout></div>
        : docs === null ? <div className="fy-rel-note faint">Reading the documents…</div>
        : <>
          {docs.map((d, i) => <div key={i} className="fy-rel-row">
            <span className="mono">{d.primaryIdentifier ?? '—'}</span>
            <span className="muted">{[d.pageCount != null ? plural(d.pageCount, 'page') : '', d.receivedAt ? `received ${shortDay(d.receivedAt, now)}` : ''].filter(Boolean).join(' · ')}</span>
            <span className="muted">{d.level ? LEVEL[d.level] : '—'}</span>
            <span className="faint">{d.inForce ? '' : 'released'}</span>
          </div>)}
          {hiddenCount > 0 && <div className="fy-rel-note faint">and {hiddenCount} more you can’t open</div>}
          {hasMore && <div className="fy-rel-note"><button type="button" className="v-btn sm" disabled={busy} onClick={onMore}>{busy ? 'Loading…' : 'Show more'}</button></div>}
        </>}
    </section>
  )
}

/** The panel: from the right (a sheet below 900 px), the keys hint, Decline… and Approve (the only filled button). */
export function DecisionPanel({ facts, busy, problem, onClose, onApprove, onDecline, onOpenViewer }: { facts: PanelFacts; busy: boolean; problem: { title: string; lines: string[] } | null; onClose: () => void; onApprove: () => void; onDecline: () => void; onOpenViewer: () => void }) {
  const w = facts.w
  return (
    <Drawer eyebrow={panelKind(w)} title={panelTitle(w)} onClose={onClose} footer={<div className="fy-foot">
      <span className="fy-keys faint" aria-hidden>A approve · D decline · J / K next</span>
      <button type="button" className="v-btn" disabled={busy} onClick={onDecline}>Decline…</button>
      <button type="button" className="v-btn primary fy-approve" disabled={busy} onClick={onApprove}>{busy ? 'Deciding…' : 'Approve'}</button>
    </div>}>
      {problem && <Callout tone="bad" title={problem.title}>{problem.lines.map((l) => <span key={l} className="fy-problem">{l}</span>)}</Callout>}
      <DecisionFacts {...facts} onOpenViewer={onOpenViewer}
        releaseList={w.type === 'release' ? <ReleaseDocumentList incidentId={w.q.incidentId} documentCount={w.q.documentCount} levels={levelsShort(w.q.standard, w.q.confidential, w.q.highlyConfidential)} /> : undefined} />
    </Drawer>
  )
}
