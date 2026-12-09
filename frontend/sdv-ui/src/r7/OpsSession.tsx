import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useStore } from './store'
import { endOwnSupportSession, supportSessionStatus } from './liveApi'
import { canEndOwnSession, sessionBar, type SupportSessionStatus } from './opsSessionRules'
import { Callout, Dialog } from './ui'
import { refusalText } from './Sensitivity'
import { PRODUCT_NAME } from './brand'

// Task 0116 items 4 and 5 (SPEC §9, boards PlatformOps and IpadV2 "Platform operations"; server task 0110b). Platform
// operations reaches an entity only inside a support session the entity's IT admin granted. The quiet bar under the
// header says whose session it is, who granted it, why and how long it has left. Task 0118 (0116b, Q-14 B): the server
// now sends the reason, and Platform operations may end the session it works in early (End session, after a
// confirmation; then the page reloads and Shell shows the no-session page). It never starts or extends one.

/** The status of this entity's session, read again every minute; null when it couldn't be read (fail closed). */
export function useSupportSession() {
  const [status, setStatus] = useState<SupportSessionStatus | null | undefined>(undefined)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    supportSessionStatus().then((s) => { if (live) setStatus(s) }).catch(() => { if (live) setStatus(null) })
    return () => { live = false }
  }, [round])
  useEffect(() => { const t = window.setInterval(() => setRound((n) => n + 1), 60000); return () => window.clearInterval(t) }, [])
  return status
}

/** Re-renders every 30 seconds so the time left stays true. */
function useNow(every = 30000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), every); return () => window.clearInterval(t) }, [every])
  return now
}

/** The bar's look, from data only (tested without a browser). `onEnd` offers End session (Platform operations' own). */
export function SessionBarView({ status, customer, now, onEnd }: { status: SupportSessionStatus | null | undefined; customer: string | null; now: number; onEnd?: () => void }) {
  if (status === undefined) return null
  const bar = sessionBar(status, customer, now)
  if (bar.state === 'none') return (
    <div className="ops-session ended" role="status">
      <span className="ops-session-pill">Support session</span>
      <span className="grow">{status === null
        ? `${PRODUCT_NAME} couldn’t say whether the support session is still open. Reload to check.`
        : 'The support session has ended. What this page shows stays until you reload; new requests are refused.'}</span>
      <button type="button" className="v-btn sm" onClick={() => window.location.reload()}><RefreshCw size={14} aria-hidden />Reload</button>
    </div>
  )
  return (
    <div className="ops-session" role="status" aria-label="Support session">
      <span className="ops-session-pill">Support session</span>
      <span className="grow">{bar.customer} · granted by {bar.grantedBy} (IT){bar.reason ? <> · <span className="ops-session-reason">“{bar.reason}”</span></> : null} · technical only, no document content</span>
      <span className="ops-session-left mono">{bar.left}</span>
      {onEnd && canEndOwnSession(bar)
        ? <button type="button" className="v-btn sm" onClick={onEnd}>End session</button>
        : <span className="faint ops-session-end">The customer’s IT ends it</span>}
    </div>
  )
}

/** Operations' session bar, under the header, with End session (task 0118) after a confirmation. */
export function OpsSessionBar() {
  const { liveSession } = useStore()
  const status = useSupportSession()
  const now = useNow()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const customer = liveSession?.tenantDisplayName ?? null
  const end = async () => {
    if (!status?.sessionId) return
    setBusy(true); setProblem(null)
    try {
      await endOwnSupportSession(status.sessionId)
      // The access ended with the session: reloading shows the no-session page (Shell, OpsNoSession).
      window.location.reload()
    } catch (e) { setProblem(refusalText(e)); setBusy(false) }
  }
  return <>
    <SessionBarView status={status} customer={customer} now={now} onEnd={() => { setProblem(null); setConfirming(true) }} />
    {confirming && <EndSessionDialog customer={customer} busy={busy} problem={problem} onCancel={() => { if (!busy) setConfirming(false) }} onEnd={() => void end()} />}
  </>
}

/** "End the support session now?": what ending means; Keep it / End session. */
export function EndSessionDialog({ customer, busy, problem, onCancel, onEnd }: { customer: string | null; busy: boolean; problem: string | null; onCancel: () => void; onEnd: () => void }) {
  return <Dialog title="End the support session now?" onClose={onCancel} footer={<>
    <button type="button" className="v-btn" disabled={busy} onClick={onCancel}>Keep it</button>
    <button type="button" className="v-btn danger" disabled={busy} onClick={onEnd}>{busy ? 'Ending…' : 'End session'}</button>
  </>}>
    <p>You leave {customer?.trim() || 'this customer'} now. Operations shows nothing here until their IT admin grants a new session; you can’t open or extend one yourself.</p>
    <p className="muted">The end is recorded in the customer’s audit with your name.</p>
    {problem && <Callout tone="warn" title="The session didn’t end">{problem}</Callout>}
  </Dialog>
}

/**
 * Platform operations without an open session in this entity: the server gives it nothing here (not even health), so
 * the area says why instead of "This page isn't part of your role". Check again reloads once a session is open.
 */
export function OpsNoSession() {
  const status = useSupportSession()
  const { liveSession } = useStore()
  const customer = liveSession?.tenantDisplayName?.trim() || 'this entity'
  const opened = !!status?.open
  return (
    <div className="v-body access-page">
      <div className="v-panel access-card"><div className="v-panel-body stack">
        <h1 className="card-title">No support session is open for {customer}</h1>
        <p className="muted">Operations shows an entity only while its IT admin has granted a support session. Ask the customer’s IT admin to grant one under IT › Status, “Access granted to you and to support”. It lasts at most 4 hours and is recorded in their audit.</p>
        {opened && <p role="status">A session is open now. Reload to start.</p>}
        <div className="row wrap" style={{ gap: 10 }}>
          <button type="button" className="v-btn primary" onClick={() => window.location.reload()}><RefreshCw size={14} aria-hidden />{opened ? 'Reload' : 'Check again'}</button>
        </div>
      </div></div>
    </div>
  )
}
