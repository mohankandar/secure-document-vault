import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye } from 'lucide-react'
import { ApiRequestError } from '../api'
import { useStore } from './store'
import type { Doc, RecordItem } from './model'
import { failureText } from './CardError'
import { Callout, Dialog, EmptyCard, ErrorCard, FoldGroup, Panel, SkeletonRows, fmtDateTime, useMediaQuery } from './ui'
import { endItLook, grantItLook, itLookAdmins, itLookPage, itLooksForMe, myItLooks, openItLook, technicalDocument, type TechnicalDocument, type ViewerMetadata } from './liveApi'
import { DEFAULT_LOOK_MINUTES, LOOK_MINUTES, LOOK_REASON_MAX, countdownWords, granterWords, lookFormProblem, lookStateWords, openLooksAt, reasonCount, timeLeft, type ItLook } from './itLookRules'
import { PageStage, type PageControls } from './ViewerPages'
import { docKind, keepZoom, readZoom, type Zoom } from './viewerRules'
import { bytesWords } from './storageWords'

// Task 0113 item 8 (board RoleScreens views 3–4, IpadV2 "Let IT look"; server task 0110b). Someone who can open a
// document lets one named IT admin read it, read only, for 15, 30 or 60 minutes with a ticket or reason; never a Highly
// Confidential document. The IT admin opens it from IT › Access granted: a dark banner (who granted it, why, the time
// left, Done), the pages and a technical panel, nothing else. The server checks every rule again (SDV-ITL-001 to -005).

/** The words of a refusal, from the catalog (problemWords); never the server's own message. */
const refusal = (what: string, e: unknown) => failureText(what, e)
const ended = (e: unknown) => e instanceof ApiRequestError && e.code === 'SDV-ITL-004'

/** Board RoleScreens view 3: "Let IT look at this document". */
export function ItLookDialog({ doc, record, onClose, onGranted }: { doc: Doc; record: RecordItem; onClose: () => void; onGranted: (look: ItLook) => void }) {
  const [admins, setAdmins] = useState<string[] | null>(null)
  const [adminsFailure, setAdminsFailure] = useState('')
  const [itAdminId, setItAdminId] = useState('')
  const [reason, setReason] = useState('')
  const [minutes, setMinutes] = useState<number>(DEFAULT_LOOK_MINUTES)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    let active = true
    itLookAdmins().then((ids) => { if (!active) return; setAdmins(ids); if (ids.length === 1) setItAdminId(ids[0]) })
      .catch((e) => { if (active) { setAdmins([]); setAdminsFailure(refusal('Let IT look: IT admins did not load', e)) } })
    return () => { active = false }
  }, [])
  const problem = lookFormProblem({ itAdminId, reason, minutes })
  const send = async () => {
    if (problem || busy) return
    setBusy(true); setFailure('')
    try { onGranted(await grantItLook(doc.id, { itAdminId: itAdminId.trim(), minutes, reason: reason.trim() })) }
    catch (e) { setFailure(refusal('Let IT look was not given', e)) }
    finally { setBusy(false) }
  }
  return (
    <Dialog title="Let IT look at this document" onClose={() => { if (!busy) onClose() }}
      footer={<><button type="button" className="v-btn" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="v-btn primary" disabled={!!problem || busy} onClick={() => void send()}>{busy ? 'Letting IT look…' : 'Let IT look'}</button></>}>
      <p><strong>{docKind(doc.filename)}</strong>, <span className="mono">{record.identifiers[0]?.value}</span>. IT can open this one document for a short time to fix a problem. They can&apos;t download, print or change it. It&apos;s recorded in the audit.</p>
      <label className="v-field"><span>Who in IT</span>
        {admins === null ? <SkeletonRows rows={1} columns={1} label="Loading IT admins" />
          : <select className="v-select" value={itAdminId} onChange={(e) => setItAdminId(e.target.value)} disabled={admins.length === 0}>
            <option value="">{admins.length ? 'Choose an IT admin' : 'No IT admin to choose'}</option>
            {admins.map((id) => <option key={id} value={id}>{id}</option>)}
          </select>}
      </label>
      {admins !== null && admins.length === 0 && !adminsFailure && <p className="faint">No IT admin has signed in to this entity in the last 30 days. Ask one to sign in once, then try again.</p>}
      {adminsFailure && <Callout tone="warn" title="The IT admins didn't load">{adminsFailure}</Callout>}
      <label className="v-field"><span>Ticket or reason</span>
        <input className="v-input" value={reason} maxLength={LOOK_REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="For example: INC-20431" />
        <small>{reasonCount(reason)}</small>
      </label>
      <label className="v-field"><span>For how long</span>
        <select className="v-select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {LOOK_MINUTES.map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
      </label>
      <p className="muted">Never for Highly Confidential documents. You can end it any time under Activity.</p>
      {failure && <Callout tone="warn" title="IT can't look yet">{failure}</Callout>}
    </Dialog>
  )
}

/** The granter's open looks at this document, with End now (the viewer's Activity tab). */
export function ItLooksHere({ documentId, revision }: { documentId: string; revision: number }) {
  const { toast } = useStore()
  const [looks, setLooks] = useState<ItLook[]>([])
  const [failure, setFailure] = useState('')
  const [ending, setEnding] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    myItLooks().then((l) => { if (active) { setLooks(l); setFailure('') } }).catch((e) => { if (active) { setLooks([]); setFailure(refusal('Let IT look: looks did not load', e)) } })
    return () => { active = false }
  }, [documentId, revision, reload])
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t) }, [])
  const open = openLooksAt(looks, documentId, now)
  const end = async (l: ItLook) => {
    if (ending) return
    setEnding(l.grantId)
    try { await endItLook(l.grantId); toast({ title: 'IT can no longer look', detail: `${l.grantedTo}'s look has ended.` }) }
    catch (e) { toast({ tone: 'bad', title: "The look didn't end", detail: refusal('Let IT look: end failed', e) }) }
    finally { setEnding(''); setReload((n) => n + 1) }
  }
  if (failure) return <Callout tone="warn" title="Let IT look">{failure}</Callout>
  if (!open.length) return null
  return (
    <section className="vw-looks" aria-label="IT can look">
      <h3 className="vw-h3">IT can look</h3>
      <ul className="v-reqs">
        {open.map((l) => (
          <li key={l.grantId} className="v-req">
            <b>{l.grantedTo}</b>
            <span>“{l.reason}” · {lookStateWords(l, now)}</span>
            <button type="button" className="v-btn sm" style={{ alignSelf: 'flex-start' }} disabled={!!ending} onClick={() => void end(l)}>{ending === l.grantId ? 'Ending…' : 'End now'}</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** IT › Access granted: the looks given to this IT admin (last 30 days); an open one opens read only. */
export function ItLooks() {
  const [looks, setLooks] = useState<ItLook[] | null>(null)
  const [failure, setFailure] = useState<{ text: string; reference?: string; code?: string } | null>(null)
  const [reload, setReload] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [opened, setOpened] = useState<ItLook | null>(null)
  useEffect(() => {
    let active = true
    itLooksForMe().then((l) => { if (active) { setLooks(l); setFailure(null) } })
      .catch((e) => { if (active) { setLooks(null); setFailure({ text: refusal('IT looks did not load', e), code: e instanceof ApiRequestError ? e.code : undefined, reference: e instanceof ApiRequestError ? e.correlationId : undefined }) } })
    return () => { active = false }
  }, [reload])
  // Time left changes on screen; the list itself is asked for again every 30 seconds (a new look shows by itself).
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t) }, [])
  useEffect(() => { if (opened) return; const t = window.setInterval(() => setReload((n) => n + 1), 30000); return () => window.clearInterval(t) }, [opened])
  const close = useCallback(() => { setOpened(null); setReload((n) => n + 1) }, [])
  if (failure) return <ErrorCard title="Your looks didn't load." sentence={failure.text} reference={failure.reference} code={failure.code} onRetry={() => setReload((n) => n + 1)} />
  if (looks === null) return <SkeletonRows rows={3} columns={3} label="Loading your looks" />
  const open = looks.filter((l) => l.open && timeLeft(l.expiresAt, now) > 0)
  const past = looks.filter((l) => !open.includes(l))
  return (
    <div className="stack-lg">
      <Panel id="it-looks-open" title="Let IT look" description="Documents someone let you read to fix a problem. View only; each look ends by itself. It's recorded in the audit.">
        {open.length === 0 ? <EmptyCard title="Nobody has let you look at a document right now.">When someone lets you look, it shows here.</EmptyCard> : (
          <ul className="it-looks">
            {open.map((l) => (
              <li key={l.grantId} className="it-look">
                <span className="grow"><strong>Let IT look · a document</strong><span className="muted">Granted by {granterWords(l)} · “{l.reason}” · {lookStateWords(l, now)}</span></span>
                <button type="button" className="v-btn" onClick={() => setOpened(l)}><Eye size={16} aria-hidden />Open</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {past.length > 0 && (
        <FoldGroup title="Ended, last 30 days" count={past.length} defaultOpen={false}>
          <ul className="it-looks">
            {past.map((l) => (
              <li key={l.grantId} className="it-look">
                <span className="grow"><strong>Granted by {granterWords(l)}</strong><span className="muted">“{l.reason}” · {l.minutes} minutes from {fmtDateTime(l.grantedAt)} · {lookStateWords(l, now)}</span></span>
              </li>
            ))}
          </ul>
        </FoldGroup>
      )}
      {opened && <ItLookViewer look={opened} onClose={close} />}
    </div>
  )
}

/** Board RoleScreens view 4: IT's read-only view. Pages and a technical panel; no download, print, redact, level, comments or tags. */
export function ItLookViewer({ look, onClose }: { look: ItLook; onClose: () => void }) {
  const { toast } = useStore()
  const [meta, setMeta] = useState<ViewerMetadata | null>(null)
  const [failure, setFailure] = useState('')
  const [tech, setTech] = useState<TechnicalDocument | null>(null)
  const [techFailure, setTechFailure] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [zoom, setZoomState] = useState<Zoom>(readZoom)
  const setZoom = useCallback((z: Zoom) => { setZoomState(z); keepZoom(z) }, [])
  const [page, setPage] = useState(1)
  const controls = useRef<PageControls | null>(null)
  const narrow = useMediaQuery('(max-width: 899px)')
  const [techOpen, setTechOpen] = useState(!narrow)
  const done = useRef(false)
  const finish = useCallback((why?: 'ended') => {
    if (done.current) return
    done.current = true
    if (why === 'ended') toast({ title: 'This look has ended', detail: 'The document closed. Ask for it again if you still need it.' })
    onClose()
  }, [onClose, toast])
  useEffect(() => {
    let active = true
    openItLook(look.grantId).then((m) => { if (active) setMeta(m) })
      .catch((e) => { if (!active) return; if (ended(e)) finish('ended'); else setFailure(refusal('Let IT look: document did not open', e)) })
    technicalDocument(look.documentId).then((t) => { if (active) setTech(t) }).catch((e) => { if (active) setTechFailure(refusal('Let IT look: technical view did not load', e)) })
    return () => { active = false }
  }, [look.grantId, look.documentId, finish])
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [])
  const left = timeLeft(look.expiresAt, now)
  useEffect(() => { if (left <= 0) finish('ended') }, [left, finish])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') finish() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [finish])
  const viewingId = meta?.viewingId ?? ''
  const loadPage = useCallback((p: number, scale: number) => itLookPage(look.grantId, p, scale, viewingId), [look.grantId, viewingId])
  const name = meta?.originalFilename ? docKind(meta.originalFilename) : 'a document'
  const technical = (
    <dl className="v-kv">
      {meta && <div><dt>File name</dt><dd className="mono">{meta.originalFilename}</dd></div>}
      {tech?.volumeName && <div><dt>Stored in</dt><dd>{tech.volumeName}{tech.volumeState && tech.volumeState !== 'ACTIVE' ? ` · ${tech.volumeState.toLowerCase().replace(/_/g, ' ')}` : ''}</dd></div>}
      <div><dt>Size and pages</dt><dd>{[tech?.sizeBytes != null ? bytesWords(tech.sizeBytes) : '', `${meta?.pageCount ?? tech?.pageCount ?? '—'} pages`].filter(Boolean).join(' · ')}</dd></div>
      {tech?.mediaType && <div><dt>Type</dt><dd className="mono">{tech.mediaType}</dd></div>}
      {tech && <div><dt>Received</dt><dd>{[tech.sourceName, tech.receivedAt ? fmtDateTime(tech.receivedAt) : ''].filter(Boolean).join(' · ') || '—'}</dd></div>}
      {tech && <div><dt>Status</dt><dd>{tech.status.toLowerCase().replace(/_/g, ' ')}{tech.quarantined ? ' · quarantined' : ''}</dd></div>}
      {tech && tech.processingAttempts > 0 && <div><dt>Attempts</dt><dd>{tech.processingAttempts}{tech.processingErrorCode ? ` · ${tech.processingErrorCode}` : ''}</dd></div>}
      <div><dt>Document ID</dt><dd className="mono">{look.documentId}</dd></div>
      {viewingId && <div><dt>Viewing</dt><dd className="mono">{viewingId}</dd></div>}
    </dl>
  )
  return (
    <div className="vw vw-itlook" role="dialog" aria-modal="true" aria-label={`Let IT look: ${name}`}>
      <div className="vw-itbanner" role="status">
        <span className="vw-itpill">Looking</span>
        <span className="grow">{granterWords(look)} let you look at {name} for {look.reason}. View only.</span>
        <span className="vw-itclock" aria-live="off">{countdownWords(left)}</span>
        <button type="button" className="v-btn sm" onClick={() => finish()}>Done</button>
      </div>
      <div className="vw-body">
        <PageStage docKey={look.grantId} pageTotal={meta?.pageCount ?? 0} ready={!!viewingId} loadPage={loadPage} zoom={zoom} onZoom={setZoom}
          page={page} onPage={setPage} controls={controls} onPageError={(e) => { if (ended(e)) finish('ended') }}
          before={<>{!meta && !failure && <div className="vw-note"><SkeletonRows rows={2} columns={1} label="Opening secure document…" /></div>}
            {failure && <div className="vw-note"><Callout tone="warn" title="The document didn't open">{failure}</Callout></div>}</>} />
        {!narrow && techOpen && <aside className="vw-panel" aria-label="Technical view"><div className="vw-panel-body"><div className="row between"><h3 className="vw-h3">Technical view</h3><button type="button" className="v-btn quiet sm" onClick={() => setTechOpen(false)}>Hide</button></div>{technical}{techFailure && <p className="faint">{techFailure}</p>}<p className="faint vw-small">When time runs out the page closes and says so.</p></div></aside>}
        {!narrow && !techOpen && <div className="vw-fold-rail right"><button type="button" className="v-btn quiet sm" onClick={() => setTechOpen(true)}>Technical view</button></div>}
      </div>
      {narrow && <details className="vw-itsheet"><summary>Technical view</summary>{technical}{techFailure && <p className="faint">{techFailure}</p>}</details>}
    </div>
  )
}
