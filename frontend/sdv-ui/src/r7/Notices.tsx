import { useEffect, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { useStore } from './store'
import { whenWords } from './Sensitivity'
import { failureText } from './CardError'
import { LEVEL_NAMES, intakeNotices, markIntakeNoticesRead, markRequestReadState, myRequests, requestReadState, type IntakeNotices as IntakeNoticeList, type MyRequest, type RequestReadState } from './liveApi'
import { OWN_DAYS, hasOwnRequests, whenAt } from './forYouRules'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0030 (item 7): in-app notices for requesters. When a request is approved, declined or expires, the requester
 * sees a short notice the next time they open Vero, and a count on the viewer's Requests tab until they look at it.
 * An e-mail also goes out for approved and declined requests (task 0081); Teams and Slack come later.
 *
 * What the person has already been told is kept on the server, per person (task 0125, backlog 7: before, each browser
 * kept it, so another device announced it again), and compared with the server's own times only (never this
 * computer's clock). The server's first read counts what is there as told, so old decisions aren't announced as new.
 */

/** A decision the requester is told about: approved, declined, or expired with nobody deciding. */
export const isDecision = (r: MyRequest) => r.status === 'APPROVED' || r.status === 'DECLINED' || r.status === 'EXPIRED'
/** When it happened, by the server's clock: the decision, or the end of the waiting time. */
export const decisionTime = (r: MyRequest) => (r.status === 'EXPIRED' && !r.decidedAt ? r.expiresAt : r.decidedAt ?? r.expiresAt)

type Seen = { noticedUpTo: string; viewed: Record<string, string> }
const SEEN_EVENT = 'vero-requests-seen'
const latest = (rs: MyRequest[], from: string) => rs.filter(isDecision).map(decisionTime).reduce((m, t) => (t > m ? t : m), from)
const changed = () => window.dispatchEvent(new Event(SEEN_EVENT))
const fromServer = (s: RequestReadState): Seen => ({ noticedUpTo: s.noticedUpTo ?? '', viewed: { ...(s.viewed ?? {}) } })
const sameSeen = (a: Seen, b: Seen) => a.noticedUpTo === b.noticedUpTo && Object.keys(a.viewed).length === Object.keys(b.viewed).length
  && Object.entries(a.viewed).every(([k, v]) => b.viewed[k] === v)

// Task 0125: this page's copy of the person's state on the server. Until it has loaded nothing counts as unread
// (nothing is announced twice); a failed read is not retried on every render, only by loadReadState.
let held: { subject: string; seen: Seen } | null = null
let loading: { subject: string; p: Promise<Seen | null> } | null = null
let failedFor = ''

/** Reads the person's state from the server (again when fresh), for every screen on the page. */
export function loadReadState(subject: string, fresh = false): Promise<Seen | null> {
  if (!subject) return Promise.resolve(null)
  if (!fresh && held?.subject === subject) return Promise.resolve(held.seen)
  if (loading?.subject === subject) return loading.p
  const p = requestReadState().then((s) => {
    const seen = fromServer(s)
    // Screens are told only when something changed (they read it again on being told, so this ends).
    const same = held?.subject === subject && sameSeen(held.seen, seen)
    held = { subject, seen }
    failedFor = ''
    // The browser copy of before task 0125 goes.
    try { window.localStorage.removeItem('vero.requests.seen.' + subject) } catch { /* nothing kept */ }
    if (!same) changed()
    return seen
  }).catch(() => { failedFor = subject; return null }).finally(() => { if (loading?.p === p) loading = null })
  loading = { subject, p }
  return p
}

/** The person's state if this page has it; else starts reading it and counts nothing as unread meanwhile. */
function seenOf(subject: string): Seen | null {
  if (held?.subject === subject) return held.seen
  if (subject && failedFor !== subject && loading?.subject !== subject) void loadReadState(subject)
  return null
}

/** Records on the server; shows it at once, then the server's answer. If the server refuses, reads its state again. */
function record(subject: string, viewed: { requestId: string; state: string }[], noticedUpTo?: string) {
  if (held?.subject === subject) {
    held = { subject, seen: { noticedUpTo: noticedUpTo && noticedUpTo > held.seen.noticedUpTo ? noticedUpTo : held.seen.noticedUpTo,
      viewed: { ...held.seen.viewed, ...Object.fromEntries(viewed.map((v) => [v.requestId, v.state])) } } }
    changed()
  }
  const chunks = viewed.length ? Array.from({ length: Math.ceil(viewed.length / 100) }, (_, i) => viewed.slice(i * 100, i * 100 + 100)) : [[]]
  chunks.reduce<Promise<unknown>>((before, part, i) => before.then(() => markRequestReadState({ ...(part.length ? { viewed: part } : {}), ...(i === 0 && noticedUpTo ? { noticedUpTo } : {}) })
    .then((s) => { if (held?.subject === subject) { held = { subject, seen: fromServer(s) }; changed() } })), Promise.resolve())
    .catch(() => { void loadReadState(subject, true) })
}

/** Decisions the person hasn't looked at under Requests yet (each counts once per state it reaches). */
export function unseenDecisions(subject: string, requests: MyRequest[]): MyRequest[] {
  const s = seenOf(subject)
  return s ? requests.filter((r) => isDecision(r) && s.viewed[r.requestId] !== r.status) : []
}
/** The person looked at these under Requests: they no longer count. */
export function markViewed(subject: string, requests: MyRequest[]) {
  const fresh = unseenDecisions(subject, requests)
  if (!fresh.length) return
  record(subject, fresh.map((r) => ({ requestId: r.requestId, state: r.status })))
}
/** Re-renders when the person looks at their requests somewhere else on the page. */
export function useSeenRevision(): number {
  const [n, setN] = useState(0)
  useEffect(() => { const on = () => setN((x) => x + 1); window.addEventListener(SEEN_EVENT, on); return () => window.removeEventListener(SEEN_EVENT, on) }, [])
  return n
}

/** What was asked, in a notice: "Print", "Redaction on legal hold", "Lower to Standard", ... */
export function requestNoun(r: Pick<MyRequest, 'kind' | 'requestedLevel'>): string {
  return r.kind === 'REDACT_HELD' ? 'Redaction on legal hold' : r.kind === 'RELEASE_HOLD' ? 'Release of a legal hold' : r.kind === 'PRINT' ? 'Print' : r.kind === 'DOWNLOAD' ? 'Download'
    : r.kind === 'LOWER_LEVEL' ? `Lower to ${r.requestedLevel ? LEVEL_NAMES[r.requestedLevel] : 'a lower level'}`
      : `Lower the whole contract to ${r.requestedLevel ? LEVEL_NAMES[r.requestedLevel] : 'a lower level'}`
}

/** "Download on 300000000003 approved · use by tomorrow 18:54". */
export function noticeLine(r: MyRequest): string {
  const what = requestNoun(r)
  const where = r.primaryIdentifier ? ` on ${r.primaryIdentifier}` : ''
  if (r.status === 'APPROVED') return `${what}${where} approved${r.kind === 'PRINT' || r.kind === 'DOWNLOAD' ? ` · use by ${whenWords(r.expiresAt)}` : ''}`
  if (r.status === 'DECLINED') return `${what}${where} declined${r.declineReason ? `: “${r.declineReason}”` : ''}`
  return `${what}${where} expired: nobody decided in time`
}

// ---- Task 0118 (0117c, Q-16 B): a Business user's notices on their own requests ----
// Built from their own request list (nothing else is read): decided (approved, or declined with the reason), about to
// expire, and expired. What they marked read is kept on the server per person (task 0125), in the same place as a
// Steward's, so marking read changes nothing for anyone else and shows on every device. "About to expire" counts once; the
// expiry itself is a new notice.

/** A waiting request whose wait ends within this many hours is "about to expire". */
export const EXPIRING_SOON_HOURS = 24
/** Still waiting, and its wait ends within EXPIRING_SOON_HOURS (by the server's expiry time). */
export function expiringSoon(r: Pick<MyRequest, 'status' | 'expiresAt'>, now = Date.now()): boolean {
  if (r.status !== 'PENDING') return false
  const left = new Date(r.expiresAt).getTime() - now
  return left > 0 && left <= EXPIRING_SOON_HOURS * 3_600_000
}
/** One notice: the request and the state it is about (its status, or EXPIRING while it is about to expire). */
export type OwnUpdate = { r: MyRequest; state: MyRequest['status'] | 'EXPIRING' }
/** Every notice the person's own requests give now (decisions of the last OWN_DAYS days), newest first. */
export function ownUpdates(requests: MyRequest[], now = Date.now()): OwnUpdate[] {
  const recent = (r: MyRequest) => now - new Date(decisionTime(r)).getTime() <= OWN_DAYS * 86_400_000
  return requests.flatMap((r): OwnUpdate[] => (isDecision(r) && recent(r) ? [{ r, state: r.status }] : expiringSoon(r, now) ? [{ r, state: 'EXPIRING' }] : []))
    .sort((a, b) => updateTime(b).localeCompare(updateTime(a)))
}
const updateTime = (u: OwnUpdate) => (u.state === 'EXPIRING' ? u.r.requestedAt : decisionTime(u.r))
/** The notices not marked read yet, against what was marked (request id → state). */
export const unreadOf = (viewed: Readonly<Record<string, string>>, items: OwnUpdate[]) => items.filter((u) => viewed[u.r.requestId] !== u.state)
/** This person's unread notices, from this browser's record of what they marked read. */
export function unreadOwnUpdates(subject: string, requests: MyRequest[], now = Date.now()): OwnUpdate[] {
  const s = seenOf(subject)
  return s ? unreadOf(s.viewed, ownUpdates(requests, now)) : []
}
/** Marks these notices read for this person only. */
export function markOwnUpdatesRead(subject: string, _requests: MyRequest[], items: OwnUpdate[]) {
  if (!subject || !items.length) return
  record(subject, items.map((u) => ({ requestId: u.r.requestId, state: u.state })))
}
/** "Redaction on legal hold on 300000000001 expires today 18:00: no Business admin has decided yet". */
export function updateLine(u: OwnUpdate, now = Date.now()): string {
  if (u.state !== 'EXPIRING') return noticeLine(u.r)
  return `${requestNoun(u.r)}${u.r.primaryIdentifier ? ` on ${u.r.primaryIdentifier}` : ''} expires ${whenAt(u.r.expiresAt, now)}: no Business admin has decided yet`
}

/**
 * The notice a requester sees when they open Vero, once per new decision. Stewards and (task 0118) whoever else may
 * ask: a Business user who may redact.
 */
export function RequestNotices() {
  const { can, liveSession } = useStore()
  const subject = liveSession?.subject ?? ''
  const requester = hasOwnRequests(can)
  const steward = can('CHANGE_SENSITIVITY_LEVEL')
  const [news, setNews] = useState<MyRequest[]>([])
  useEffect(() => {
    if (!requester || !subject) return
    let active = true
    Promise.all([myRequests(), loadReadState(subject, true)]).then(([rs, s]) => {
      if (!active || !s) return
      const fresh = rs.filter((r) => isDecision(r) && decisionTime(r) > s.noticedUpTo)
      if (fresh.length) { setNews(fresh); record(subject, [], latest(fresh, s.noticedUpTo)) }
    }).catch(() => { /* no notice: the Requests tab still shows every state */ })
    return () => { active = false }
  }, [requester, subject])
  if (!news.length) return null
  const shown = news.slice(0, 4)
  return (
    <section className="v-notice" role="status" aria-label="Your requests">
      <div className="v-notice-head"><Bell size={16} aria-hidden /><strong className="grow">{news.length === 1 ? 'One of your requests was decided' : `${news.length} of your requests were decided`}</strong>
        <button type="button" className="v-btn quiet icon sm" aria-label="Dismiss" onClick={() => setNews([])}><X size={16} /></button></div>
      <ul>{shown.map((r) => <li key={r.requestId}><b>{noticeLine(r)}</b></li>)}</ul>
      {news.length > shown.length && <span className="faint">and {news.length - shown.length} more.</span>}
      <span className="faint">{steward ? 'Open the document to see it under Requests.' : 'See them under For you.'}</span>
    </section>
  )
}


/**
 * Task 0032 (0): Document stewards are told when a sending system sent an uncorrected copy of a corrected document
 * (nothing was stored; only the corrected version is kept). Task 0033 (0.1): a security event, so the notices are
 * stored on the server, not in this browser. Each steward sees every notice they haven't marked read, wherever they
 * sign in, until they mark it read ("Mark as read", recorded in the audit). Dismissing only hides the box until Vero is
 * opened again.
 */
export function IntakeNotices() {
  const { can, liveSession } = useStore()
  const subject = liveSession?.subject ?? ''
  const steward = can('CHANGE_SENSITIVITY_LEVEL')
  const [data, setData] = useState<IntakeNoticeList | null>(null)
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!steward || !subject) return
    let active = true
    intakeNotices().then((ns) => { if (active) setData(ns) }).catch(() => { /* no notice now; it stays unread on the server */ })
    return () => { active = false }
  }, [steward, subject, reload])
  if (hidden || !data || !data.notices.length) return null
  const shown = data.notices.slice(0, 4)
  const more = data.unread - shown.length
  const markRead = async (ids: string[]) => {
    setBusy(true); setProblem(null)
    try { await markIntakeNoticesRead(ids); setReload((x) => x + 1) }
    catch (e) { setProblem(`${PRODUCT_NAME} couldn’t mark it as read. ${failureText('Marking a notice as read failed', e)}`) }
    finally { setBusy(false) }
  }
  return (
    <section className="v-notice" role="status" aria-label="Sent again">
      <div className="v-notice-head"><Bell size={16} aria-hidden /><strong className="grow">{data.unread === 1 ? 'A corrected document was sent again' : `${n(data.unread)} corrected documents were sent again`}</strong>
        <button type="button" className="v-btn quiet icon sm" aria-label="Dismiss" title={`Hide until ${PRODUCT_NAME} is opened again`} onClick={() => setHidden(true)}><X size={16} /></button></div>
      <ul>{shown.map((x) => <li key={x.noticeId} className="v-notice-row">
        <span className="grow"><b>{x.primaryIdentifier ? `${x.primaryIdentifierLabel ?? 'Record'} ${x.primaryIdentifier}` : 'A record'}</b>{x.sendingSystem ? ` · ${x.sendingSystem}` : ''} · {whenWords(x.receivedAt)}</span>
        <button type="button" className="v-btn xs quiet" disabled={busy} onClick={() => void markRead([x.noticeId])}>Mark as read</button>
      </li>)}</ul>
      {more > 0 && <span className="faint">and {n(more)} more.</span>}
      <span className="faint">{shown[0].message}. Each steward sees this until they mark it read.</span>
      {problem && <span role="alert" className="rpt-bad">{problem}</span>}
      {shown.length > 1 && <div><button type="button" className="v-btn sm" disabled={busy} onClick={() => void markRead(shown.map((x) => x.noticeId))}>Mark {shown.length === data.unread ? 'all' : `these ${shown.length}`} as read</button></div>}
    </section>
  )
}
const n = (v: number) => v.toLocaleString('en-US')
