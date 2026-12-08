import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { ApiRequestError } from '../api'
import { useStore } from './store'
import { failureText } from './CardError'
import { Callout, Dialog, ErrorCard, FoldGroup, SkeletonRows, fmtDateTime } from './ui'
import { endSupportSession, grantSupportSession, itLooksForMe, supportSessions } from './liveApi'
import { granterWords, lookStateWords, timeLeft, type ItLook } from './itLookRules'
import { ItLookViewer } from './ItLook'
import {
  DEFAULT_SESSION_MINUTES, SESSION_LENGTHS, SESSION_REASON_MAX, endedSessions, grantedByWords, lengthWords, msLeft, openSession,
  sessionEndWords, sessionFormProblem, sessionReasonCount, timeLeftWords, type SupportSession,
} from './opsSessionRules'

// Task 0116 items 3 and 5 (SPEC §9, boards ItAdmin "Status" and IpadV2 "IT admin"): IT › Status, "Access granted to
// you and to support". The looks someone let this IT admin have at a document (task 0113, before under the tab "Access
// granted"; the old address opens Status) and the support session this entity gives Platform operations (server task
// 0110b): Grant with a reason and a length of at most 4 hours, End now, and what ended in the last 30 days.

type Failure = { text: string; reference?: string; code?: string }
const failure = (what: string, e: unknown): Failure => ({ text: failureText(what, e), code: e instanceof ApiRequestError ? e.code : undefined, reference: e instanceof ApiRequestError ? e.correlationId : undefined })

/** The rows of the section; drawn from data only, so it can be tested without a browser. */
export function AccessRows({ looks, sessions, now, canSupport, onOpenLook, onGrant, onEnd }: {
  looks: ItLook[]; sessions: SupportSession[] | null; now: number; canSupport: boolean
  onOpenLook: (l: ItLook) => void; onGrant: () => void; onEnd: (s: SupportSession) => void
}) {
  const openLooks = looks.filter((l) => l.open && timeLeft(l.expiresAt, now) > 0)
  const session = sessions ? openSession(sessions, now) : null
  return (
    <ul className="it-access" aria-label="Access granted now">
      {openLooks.map((l) => (
        <li key={l.grantId} className="it-access-row">
          <span className="grow"><b>Let IT look</b> · a document<span className="muted">Granted by {granterWords(l)} · “{l.reason}” · {lookStateWords(l, now)}</span></span>
          <button type="button" className="v-btn primary" onClick={() => onOpenLook(l)}><Eye size={16} aria-hidden />Open read-only</button>
        </li>
      ))}
      {openLooks.length === 0 && <li className="it-access-row"><span className="grow"><b>Let IT look:</b> nobody has let you look at a document right now.<span className="muted">When someone lets you look, it shows here.</span></span></li>}
      {canSupport && sessions && (session
        ? <li className="it-access-row">
            <span className="grow"><b>Support session</b> · open<span className="muted">Granted by {grantedByWords(session)} · “{session.reason}” · {timeLeftWords(msLeft(session.expiresAt, now))}</span></span>
            <button type="button" className="v-btn" onClick={() => onEnd(session)}>End now</button>
          </li>
        : <li className="it-access-row">
            <span className="grow"><b>Support session:</b> none active<span className="muted">Platform operations support can see nothing of this entity until you grant a session.</span></span>
            <button type="button" className="v-btn" onClick={onGrant}>Grant support a session…</button>
          </li>)}
    </ul>
  )
}

/** What ended in the last 30 days: looks and support sessions, folded. */
export function EndedAccess({ looks, sessions, now }: { looks: ItLook[]; sessions: SupportSession[]; now: number }) {
  const pastLooks = looks.filter((l) => !(l.open && timeLeft(l.expiresAt, now) > 0))
  const pastSessions = endedSessions(sessions, now)
  const n = pastLooks.length + pastSessions.length
  if (n === 0) return null
  return (
    <FoldGroup title="Ended, last 30 days" count={n} defaultOpen={false}>
      <ul className="it-access">
        {pastSessions.map((s) => (
          <li key={s.sessionId} className="it-access-row">
            <span className="grow"><b>Support session · granted by {grantedByWords(s)}</b><span className="muted">“{s.reason}” · {lengthWords(s.startedAt, s.expiresAt)} from {fmtDateTime(s.startedAt)} · {sessionEndWords(s)}</span></span>
          </li>
        ))}
        {pastLooks.map((l) => (
          <li key={l.grantId} className="it-access-row">
            <span className="grow"><b>Let IT look · granted by {granterWords(l)}</b><span className="muted">“{l.reason}” · {l.minutes} minutes from {fmtDateTime(l.grantedAt)} · {lookStateWords(l, now)}</span></span>
          </li>
        ))}
      </ul>
    </FoldGroup>
  )
}

/** Grant support a session: a reason (3–500) and a length of at most 4 hours (SDV-SUP-001, -002). */
export function GrantSessionDialog({ onClose, onGranted }: { onClose: () => void; onGranted: (s: SupportSession) => void }) {
  const [reason, setReason] = useState('')
  const [minutes, setMinutes] = useState(DEFAULT_SESSION_MINUTES)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const missing = sessionFormProblem({ reason, minutes })
  const send = async () => {
    if (missing || busy) return
    setBusy(true); setProblem('')
    try { onGranted(await grantSupportSession(minutes, reason.trim())) }
    catch (e) { setProblem(failureText('Support session was not granted', e)) }
    finally { setBusy(false) }
  }
  return (
    <Dialog title="Grant support a session" onClose={() => { if (!busy) onClose() }}
      footer={<><button type="button" className="v-btn" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="v-btn primary" disabled={!!missing || busy} onClick={() => void send()}>{busy ? 'Granting…' : 'Grant session'}</button></>}>
      <p>Platform operations support can then see this entity’s technical side: problems, health, checks, the audit list and the technical view of documents. Never a document’s content. Every use is in the audit. Any IT admin can end it; it ends by itself.</p>
      <label className="v-field"><span>Reason or ticket</span>
        <textarea className="v-input" rows={3} value={reason} maxLength={SESSION_REASON_MAX} onChange={(e) => setReason(e.target.value)} placeholder="For example: INC-20431, deliveries stuck since 07:40" />
        <small>{sessionReasonCount(reason)}</small>
      </label>
      <label className="v-field"><span>For how long</span>
        <select className="v-select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {SESSION_LENGTHS.map((o) => <option key={o.minutes} value={o.minutes}>{o.label}</option>)}
        </select>
        <small>At most 4 hours. For longer work, grant a new session when this one ends.</small>
      </label>
      {problem && <Callout tone="warn" title="The session wasn't granted">{problem}</Callout>}
    </Dialog>
  )
}

/** End the open session now (SDV-SUP-003 when it ended meanwhile). */
function EndSessionDialog({ session, onClose, onEnded }: { session: SupportSession; onClose: () => void; onEnded: () => void }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const end = async () => {
    setBusy(true); setProblem('')
    try { await endSupportSession(session.sessionId); onEnded() }
    catch (e) { setProblem(failureText('Support session was not ended', e)) }
    finally { setBusy(false) }
  }
  return (
    <Dialog title="End the support session now?" onClose={() => { if (!busy) onClose() }}
      footer={<><button type="button" className="v-btn" disabled={busy} onClick={onClose}>Keep it</button><button type="button" className="v-btn primary" disabled={busy} onClick={() => void end()}>{busy ? 'Ending…' : 'End now'}</button></>}>
      <p>Support loses access to this entity at once. Granted by {grantedByWords(session)} for “{session.reason}”.</p>
      {problem && <Callout tone="warn" title="The session didn't end">{problem}</Callout>}
    </Dialog>
  )
}

/** IT › Status: the section, with its own loading, errors and the read-only look when one is opened. */
export function ItAccess() {
  const { liveSession, toast } = useStore()
  // The support session endpoints need the IT admin's own capability (CONFIGURE_TENANT_AUTH); without it the part is left out.
  const canSupport = !!liveSession?.capabilities.includes('CONFIGURE_TENANT_AUTH')
  const [looks, setLooks] = useState<ItLook[] | null>(null)
  const [looksFailure, setLooksFailure] = useState<Failure | null>(null)
  const [sessions, setSessions] = useState<SupportSession[] | null>(null)
  const [sessionsFailure, setSessionsFailure] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [opened, setOpened] = useState<ItLook | null>(null)
  const [granting, setGranting] = useState(false)
  const [ending, setEnding] = useState<SupportSession | null>(null)
  useEffect(() => {
    let active = true
    itLooksForMe().then((l) => { if (active) { setLooks(l); setLooksFailure(null) } })
      .catch((e) => { if (active) { setLooks(null); setLooksFailure(failure('IT looks did not load', e)) } })
    if (canSupport) supportSessions().then((s) => { if (active) { setSessions(s); setSessionsFailure(null) } })
      .catch((e) => { if (active) { setSessions(null); setSessionsFailure(failure('Support sessions did not load', e)) } })
    return () => { active = false }
  }, [reload, canSupport])
  // Time left changes on screen; the lists are asked for again every 30 seconds while no look is open (a new look shows by itself).
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t) }, [])
  useEffect(() => { if (opened) return; const t = window.setInterval(() => setReload((n) => n + 1), 30000); return () => window.clearInterval(t) }, [opened])
  const again = useCallback(() => setReload((n) => n + 1), [])
  const close = useCallback(() => { setOpened(null); again() }, [again])
  const loading = looks === null && !looksFailure
  return (
    <section className="v-panel it-access-card" aria-label="Access granted to you and to support">
      <div className="v-panel-body stack">
        <h2 className="card-title">Access granted to you and to support</h2>
        {looksFailure && <ErrorCard title="Your looks didn't load." sentence={looksFailure.text} reference={looksFailure.reference} code={looksFailure.code} onRetry={again} />}
        {sessionsFailure && <ErrorCard title="Support sessions didn't load." sentence={sessionsFailure.text} reference={sessionsFailure.reference} code={sessionsFailure.code} onRetry={again} />}
        {loading ? <SkeletonRows rows={2} columns={2} label="Loading access granted" />
          : <AccessRows looks={looks ?? []} sessions={sessions} now={now} canSupport={canSupport} onOpenLook={setOpened} onGrant={() => setGranting(true)} onEnd={setEnding} />}
        <p className="faint it-access-note">Both are time-limited, logged and end by themselves. Let IT look is read-only and never for a Highly Confidential document. Support sees technical details only, never document content.</p>
        {!loading && <EndedAccess looks={looks ?? []} sessions={sessions ?? []} now={now} />}
      </div>
      {opened && <ItLookViewer look={opened} onClose={close} />}
      {granting && <GrantSessionDialog onClose={() => setGranting(false)} onGranted={(s) => { setGranting(false); toast({ title: 'Support session granted', detail: `It ends by itself in ${timeLeftWords(msLeft(s.expiresAt, Date.now())).replace(/ left$/, '')}.` }); again() }} />}
      {ending && <EndSessionDialog session={ending} onClose={() => setEnding(null)} onEnded={() => { setEnding(null); toast({ title: 'Support session ended', detail: 'Support no longer has access to this entity.' }); again() }} />}
    </section>
  )
}
