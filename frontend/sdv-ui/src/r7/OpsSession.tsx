import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useStore } from './store'
import { supportSessionStatus } from './liveApi'
import { sessionBar, type SupportSessionStatus } from './opsSessionRules'

// Task 0116 items 4 and 5 (SPEC §9, boards PlatformOps and IpadV2 "Platform operations"; server task 0110b). Platform
// operations reaches an entity only inside a support session the entity's IT admin granted. The quiet bar under the
// header says whose session it is, who granted it and how long it has left. The server tells Platform operations
// neither the reason nor lets it end a session (only IT ends it), so the bar shows neither: see SCREENS-MAP.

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

/** The bar's look, from data only (tested without a browser). */
export function SessionBarView({ status, customer, now }: { status: SupportSessionStatus | null | undefined; customer: string | null; now: number }) {
  if (status === undefined) return null
  const bar = sessionBar(status, customer, now)
  if (bar.state === 'none') return (
    <div className="ops-session ended" role="status">
      <span className="ops-session-pill">Support session</span>
      <span className="grow">{status === null
        ? 'Vero couldn’t say whether the support session is still open. Reload to check.'
        : 'The support session has ended. What this page shows stays until you reload; new requests are refused.'}</span>
      <button type="button" className="v-btn sm" onClick={() => window.location.reload()}><RefreshCw size={14} aria-hidden />Reload</button>
    </div>
  )
  return (
    <div className="ops-session" role="status" aria-label="Support session">
      <span className="ops-session-pill">Support session</span>
      <span className="grow">{bar.customer} · granted by {bar.grantedBy} (IT) · technical only, no document content</span>
      <span className="ops-session-left mono">{bar.left}</span>
      <span className="faint ops-session-end">The customer’s IT ends it</span>
    </div>
  )
}

/** Operations' session bar, under the header. */
export function OpsSessionBar() {
  const { liveSession } = useStore()
  const status = useSupportSession()
  const now = useNow()
  return <SessionBarView status={status} customer={liveSession?.tenantDisplayName ?? null} now={now} />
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
