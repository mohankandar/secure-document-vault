import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useStore } from './store'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Callout, Dialog, Pager, SkeletonRows, fmtDate } from './ui'
import { LevelBadge, refusalText } from './Sensitivity'
import { activeHolds, holdDocuments, holdReleaseRequests, placeHold, requestHoldRelease, type HoldDocument, type HoldReleaseWaiting, type LegalHold, type LegalHoldPage } from './liveApi'
import { HOLD_REASON_MAX, HOLD_REASON_MIN, documentsToHold, holdButtonWords, holdLabel, holdRangeWords, holdReady } from './adminRules'

/**
 * Task 0030 (S9a part 2), board Sens-LegalHold; task 0116 (SPEC §9, board AdminOversight "Legal holds"). A Business admin
 * puts the documents of a record on hold by its number, with a reason; the documents are listed by date and level only
 * (no title, file name or content: the server sends none) and each can be left out. Holds in place are listed with
 * Request release; released holds stay in the audit. Task 0071: a release is asked for with a reason and decided by
 * another Business admin in For you. The server holds one document at a time (task 0027), so the chosen documents are
 * held one by one; each refusal is shown in the catalog's words with its code. Task 0118 (0116b): the holds in place come
 * 50 a page with Next page and First page (as Quarantine's incidents), and the heading counts every hold in place.
 */

const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()
const pages = (n: number | null) => (n == null ? '' : ` · ${n} page${n === 1 ? '' : 's'}`)

export function LegalHolds() {
  const { can, toast } = useStore()
  const [list, setList] = useState<LegalHoldPage | null>(null)
  const [pageKeys, setPageKeys] = useState<string[]>([])
  const after = pageKeys[pageKeys.length - 1] ?? null
  const holds = list?.items ?? null
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [number, setNumber] = useState('')
  const [reason, setReason] = useState('')
  const [found, setFound] = useState<{ number: string; documents: HoldDocument[] } | null>(null)
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [looking, setLooking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [releasing, setReleasing] = useState<LegalHold | null>(null)
  const [why, setWhy] = useState('')
  const [waiting, setWaiting] = useState<HoldReleaseWaiting[]>([])

  useEffect(() => {
    let active = true
    activeHolds(after).then((h) => { if (active) { setList(h); setError(null) } }).catch((e) => { if (active) setError(loadFailed('Legal holds did not load', e)) })
    holdReleaseRequests().then((w) => { if (active) setWaiting(w) }).catch(() => { if (active) setWaiting([]) })
    return () => { active = false }
  }, [reload, after])

  // The documents of the record, looked up as the number is typed (a short pause first).
  useEffect(() => {
    const value = number.trim()
    setFound(null); setProblem(null); setUnticked(new Set())
    if (!value) return
    let active = true
    const t = window.setTimeout(() => {
      setLooking(true)
      holdDocuments(value).then((d) => { if (active) setFound({ number: value, documents: d }) })
        .catch((e) => { if (active) setProblem(refusalText(e)) })
        .finally(() => { if (active) setLooking(false) })
    }, 350)
    return () => { active = false; window.clearTimeout(t) }
  }, [number, reload])

  if (!can('MANAGE_LEGAL_HOLD')) return <Callout tone="warn" title="Only a Business admin manages legal holds" />

  const waitingFor = (h: LegalHold) => waiting.find((w) => w.holdId === h.holdId)
  const toHold = found ? documentsToHold(found.documents, unticked) : []
  const ready = holdReady(toHold.length, reason, busy)
  const label = holdLabel(found?.documents ?? null, holds)
  const tick = (id: string, on: boolean) => setUnticked((s) => { const next = new Set(s); if (on) next.delete(id); else next.add(id); return next })

  const place = async () => {
    if (!ready || !found) return
    setBusy(true); setProblem(null)
    let placed = 0
    const refused: string[] = []
    for (const d of toHold) {
      try { await placeHold(d.documentId, reason.trim()); placed += 1 } catch (e) { refused.push(refusalText(e)) }
    }
    setBusy(false)
    if (placed) toast({ tone: 'ok', title: `Hold placed on ${placed} document${placed === 1 ? '' : 's'}`, detail: `${label} ${found.number}. The daily cleanup won't delete ${placed === 1 ? 'it' : 'them'}.` })
    if (refused.length) setProblem(`${refused.length} document${refused.length === 1 ? ' was' : 's were'} not held: ${[...new Set(refused)].join(' ')}`)
    else { setNumber(''); setReason('') }
    if (placed) setPageKeys([]) // the new holds are the newest: back to the first page
    setReload((x) => x + 1)
  }
  const release = async (h: LegalHold) => {
    setBusy(true); setProblem(null)
    try {
      await requestHoldRelease(h.holdId, why.trim())
      toast({ tone: 'ok', title: 'Release requested', detail: `${h.primaryIdentifier ?? 'The document'}${pages(h.pageCount)} stays on hold until another Business admin approves it in For you.` })
      setReleasing(null)
    } catch (e) { setProblem(refusalText(e)); setReleasing(null) }
    finally { setBusy(false); setReload((x) => x + 1) }
  }

  return <>
    <section className="v-panel adm-form" aria-label="Put a document on hold">
      <h2 className="adm-card-h">Put a document on hold</h2>
      <form className="adm-fields" onSubmit={(e) => { e.preventDefault(); void place() }}>
        <label className="v-field adm-w-number"><span>{label}</span>
          <input className="v-input mono" value={number} maxLength={300} inputMode="numeric" onChange={(e) => setNumber(e.target.value)} /></label>
        <label className="v-field grow"><span>Reason</span>
          <input className="v-input" value={reason} maxLength={HOLD_REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="For example: Litigation, case 26-CV-0412" /></label>
      </form>
      {looking && <p className="faint adm-small" role="status">Looking for the record…</p>}
      {found && !looking && (found.documents.length === 0
        ? <div className="adm-found warn" role="status"><AlertTriangle size={16} aria-hidden /><span>No documents have {label.toLowerCase()} <span className="mono">{found.number}</span></span></div>
        : <HoldChoice found={found} unticked={unticked} busy={busy} onTick={tick} />)}
      {problem && <Callout tone="warn" title="Not done">{problem}</Callout>}
      <div className="adm-actions">
        {reason.trim().length > 0 && reason.trim().length < HOLD_REASON_MIN && <span className="faint grow">A reason of at least {HOLD_REASON_MIN} characters.</span>}
        <button type="button" className="v-btn primary" disabled={!ready} onClick={() => void place()}>{busy && !releasing ? 'Placing…' : holdButtonWords(toHold.length)}</button>
      </div>
    </section>

    {error && !holds ? <FailureNotice failure={error} loadTitle="Legal holds didn't load" onRetry={() => { setPageKeys([]); setReload((x) => x + 1) }} />
      : <HoldList holds={holds} total={list?.total ?? null} page={pageKeys.length} next={list?.next ?? null} pages={pageKeys} onPage={(_, p) => setPageKeys(p)}
        waitingFor={waitingFor} busy={busy} onRelease={(h) => { setWhy(''); setReleasing(h) }} />}
    <p className="faint adm-small">Release: another Business admin decides it in For you, not the one who placed the hold. Once released, the daily cleanup can delete the document when its keeping rule says so, and a sealed original is destroyed.</p>

    {releasing && <Dialog title="Ask to release this hold" onClose={() => { if (!busy) setReleasing(null) }} footer={<>
      <button type="button" className="v-btn" disabled={busy} onClick={() => setReleasing(null)}>Cancel</button>
      <button type="button" className="v-btn primary" disabled={busy || why.trim().length < HOLD_REASON_MIN} onClick={() => void release(releasing)}>{busy ? 'Sending…' : 'Send request'}</button>
    </>}>
      <p><span className="mono">{releasing.primaryIdentifier ?? '—'}</span>{pages(releasing.pageCount)}, on hold since {fmtDate(releasing.placedAt)}: “{releasing.reason}”.</p>
      <label className="v-field"><span>Why it can be released</span>
        <textarea className="v-input" rows={3} value={why} maxLength={HOLD_REASON_MAX} onChange={(e) => setWhy(e.target.value)} placeholder="For example: Case closed" /></label>
      <p className="muted">Another Business admin decides it in For you; not the one who placed the hold. Once released, the daily cleanup can delete the document when its keeping rule says so, and a sealed original is destroyed.</p>
    </Dialog>}
  </>
}

/** The record's documents by date and level, each ticked unless left out; those on hold already can't be chosen. */
export function HoldChoice({ found, unticked, busy, onTick }: { found: { number: string; documents: HoldDocument[] }; unticked: ReadonlySet<string>; busy: boolean; onTick: (id: string, on: boolean) => void }) {
  const already = found.documents.filter((d) => d.onHold).length
  return <div className="adm-choice" role="group" aria-label={`Documents of ${found.number}`}>
    <div className="adm-choice-head"><span>{found.documents.length} document{found.documents.length === 1 ? '' : 's'} of <span className="mono">{found.number}</span>{already ? ` (${already} already on hold)` : ''}</span><span className="faint">You won’t see their titles or contents</span></div>
    {found.documents.map((d) => <label key={d.documentId} className="v-check adm-choice-row">
      <input type="checkbox" checked={!d.onHold && !unticked.has(d.documentId)} disabled={d.onHold || busy} onChange={(e) => onTick(d.documentId, e.target.checked)} />
      <span>Received {d.receivedAt ? fmtDate(d.receivedAt) : '—'}{pages(d.pageCount)} · {d.sensitivityLevel ? <LevelBadge level={d.sensitivityLevel} /> : 'Level not known'}{d.onHold && <span className="faint"> · On hold</span>}</span>
    </label>)}
  </div>
}

/** On hold now: newest first, 50 a page (task 0118); the heading counts every hold in place (the server's total). */
export function HoldList({ holds, total = null, page = 0, next = null, pages: pageKeys = [], onPage, waitingFor, busy, onRelease }: {
  holds: LegalHold[] | null; total?: number | null; page?: number; next?: string | null; pages?: string[]; onPage?: (after: string | null, pages: string[]) => void
  waitingFor: (h: LegalHold) => HoldReleaseWaiting | undefined; busy: boolean; onRelease: (h: LegalHold) => void
}) {
  const count = total ?? holds?.length ?? null
  const range = holds && count != null ? holdRangeWords(count, page, holds.length) : ''
  return <section className="v-panel flush" aria-labelledby="adm-held">
    <header className="adm-head"><h2 id="adm-held">On hold now · {holds && count != null ? count : '…'}</h2><span className="faint">{range ? `${range}. ` : ''}Released holds stay in the audit</span></header>
    {!holds ? <SkeletonRows rows={4} columns={6} label="Loading the legal holds" />
      : holds.length === 0 ? <p className="muted adm-pad">No document is on hold.</p>
      : <table className="v-table" aria-label="Legal holds in place"><thead><tr><th>Record and document</th><th>Level</th><th>Received</th><th>Reason</th><th>Placed by</th><th>Since</th><th><span className="sr-only">Release</span></th></tr></thead>
        <tbody>{holds.map((h) => { const w = waitingFor(h); return <tr key={h.holdId}>
          <td className="lead" data-label="Record and document"><span className="mono">{h.primaryIdentifier ?? '—'}</span> <span className="faint">{pages(h.pageCount)}</span></td>
          <td data-label="Level">{h.sensitivityLevel ? <LevelBadge level={h.sensitivityLevel} /> : '—'}</td>
          <td data-label="Received">{fmtDate(h.receivedAt)}</td>
          <td data-label="Reason">{h.reason}</td>
          <td data-label="Placed by">{h.placedByName?.trim() || 'A Business admin'}</td>
          <td data-label="Since" className="faint">{sameDay(h.placedAt) ? 'Today' : fmtDate(h.placedAt)}</td>
          <td className="act">{w ? <span className="faint" title={`Asked by ${w.requestedBy}`}>Release requested</span>
            : <button type="button" className="v-btn sm" disabled={busy} onClick={() => onRelease(h)}>Request release</button>}</td>
        </tr> })}</tbody></table>}
    {holds && onPage && <Pager next={next} pages={pageKeys} onPage={onPage} />}
  </section>
}
