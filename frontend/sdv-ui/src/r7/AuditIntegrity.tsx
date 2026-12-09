import { useCallback, useEffect, useState } from 'react'
import { ApiRequestError } from '../api'
import { useStore } from './store'
import { failureText } from './CardError'
import { Callout, Dialog, ErrorCard, SkeletonRows, fmtDateTime } from './ui'
import { acknowledgeAuditFinding, auditIntegrity, checkAuditIntegrity } from './liveApi'
import { ACK_REASON_MAX, ackProblem, findingWords, integrityHeadline, isRestoreLike, whereWords, type AuditIntegrity, type IntegrityFinding } from './auditIntegrityRules'

// Task 0133 (VSEC-14): IT › Status, "Audit integrity". The last check's result for this entity, Check now, and for
// each finding Acknowledge with a reason (an IT admin with CONFIGURE_TENANT_AUTH). Acknowledging makes the chain's
// current end the base; the finding and the reason stay in the audit.

type Failure = { text: string; reference?: string; code?: string }
const failure = (what: string, e: unknown): Failure => ({ text: failureText(what, e), code: e instanceof ApiRequestError ? e.code : undefined, reference: e instanceof ApiRequestError ? e.correlationId : undefined })

/** The block's body; drawn from data only, so it can be tested without a browser. */
export function IntegrityBody({ status, canAcknowledge, busy, onCheck, onAcknowledge }: {
  status: AuditIntegrity; canAcknowledge: boolean; busy: boolean; onCheck: () => void; onAcknowledge: (f: IntegrityFinding) => void
}) {
  const head = integrityHeadline(status)
  return (
    <>
      <p className="it-integrity-head"><span className={`it-dot ${head.tone}`} aria-hidden /><b>{head.title}</b></p>
      <p className="muted">{head.text}</p>
      {status.findings.length > 0 && (
        <ul className="it-access" aria-label="Audit integrity findings">
          {status.findings.map((f) => (
            <li key={f.finding} className="it-access-row">
              <span className="grow"><b>{findingWords(f.kind)}</b><span className="muted">{whereWords(f, fmtDateTime)}{isRestoreLike(f.kind) ? ' · usually a restore of the database alone' : ''}</span></span>
              {canAcknowledge && <button type="button" className="v-btn" onClick={() => onAcknowledge(f)}>Acknowledge…</button>}
            </li>
          ))}
        </ul>
      )}
      <p className="faint">
        {status.checkedAt ? `Last checked ${fmtDateTime(status.checkedAt)}${status.full ? ' (every row)' : ' (new rows)'}.` : 'Not checked yet.'}{' '}
        <button type="button" className="v-link" disabled={busy} onClick={onCheck}>{busy ? 'Checking…' : 'Check now'}</button>
      </p>
    </>
  )
}

/** Acknowledge one finding with a reason (1–500 characters, SDV-AUD-020). */
export function AcknowledgeDialog({ finding, onClose, onDone }: { finding: IntegrityFinding; onClose: () => void; onDone: (s: AuditIntegrity) => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const missing = ackProblem(reason)
  const send = async () => {
    if (missing || busy) return
    setBusy(true); setProblem('')
    try { onDone(await acknowledgeAuditFinding(finding.finding, reason.trim())) }
    catch (e) { setProblem(failureText('The finding was not acknowledged', e)) }
    finally { setBusy(false) }
  }
  return (
    <Dialog title="Acknowledge this finding" onClose={() => { if (!busy) onClose() }}
      footer={<><button type="button" className="v-btn" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="v-btn primary" disabled={!!missing || busy} onClick={() => void send()}>{busy ? 'Acknowledging…' : 'Acknowledge'}</button></>}>
      <p><b>{findingWords(finding.kind)}</b>, {whereWords(finding, fmtDateTime)}.</p>
      <p>Acknowledge only what you can explain, such as a restore of the database from a backup. The chain’s current end becomes the base; the finding and your reason stay in the audit. Anything you can’t explain is a security incident: don’t acknowledge it.</p>
      <label className="v-field"><span>Reason</span>
        <textarea className="v-input" rows={3} value={reason} maxLength={ACK_REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="For example: database restored from the 02:00 backup, CHG-1182" />
        <small>{missing ?? `${reason.trim().length} of ${ACK_REASON_MAX}`}</small>
      </label>
      {problem && <Callout tone="warn" title="The finding wasn't acknowledged">{problem}</Callout>}
    </Dialog>
  )
}

/** IT › Status: the section, with its own loading and errors. */
export function AuditIntegrityCard() {
  const { liveSession, toast } = useStore()
  const canAcknowledge = !!liveSession?.capabilities.includes('CONFIGURE_TENANT_AUTH')
  const [status, setStatus] = useState<AuditIntegrity | null>(null)
  const [problem, setProblem] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [acking, setAcking] = useState<IntegrityFinding | null>(null)
  useEffect(() => {
    let active = true
    auditIntegrity().then((s) => { if (active) { setStatus(s); setProblem(null) } })
      .catch((e) => { if (active) { setStatus(null); setProblem(failure('The audit check did not load', e)) } })
    return () => { active = false }
  }, [reload])
  const again = useCallback(() => setReload((n) => n + 1), [])
  const check = async () => {
    setBusy(true)
    try { setStatus(await checkAuditIntegrity()); setProblem(null) }
    catch (e) { setProblem(failure('The audit check did not run', e)) }
    finally { setBusy(false) }
  }
  return (
    <section className="v-panel it-integrity-card" aria-label="Audit integrity">
      <div className="v-panel-body stack">
        <h2 className="card-title">Audit integrity</h2>
        {problem && <ErrorCard title="The audit check didn't load." sentence={problem.text} reference={problem.reference} code={problem.code} onRetry={again} />}
        {status === null && !problem ? <SkeletonRows rows={1} columns={2} label="Loading the audit check" />
          : status && <IntegrityBody status={status} canAcknowledge={canAcknowledge} busy={busy} onCheck={() => void check()} onAcknowledge={setAcking} />}
      </div>
      {acking && <AcknowledgeDialog finding={acking} onClose={() => setAcking(null)}
        onDone={(s) => { setAcking(null); setStatus(s); toast({ title: 'Finding acknowledged', detail: 'The finding and your reason are in the audit.' }) }} />}
    </section>
  )
}
