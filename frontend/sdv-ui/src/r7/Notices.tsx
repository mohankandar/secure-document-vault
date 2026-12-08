import { useEffect, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { useStore } from './store'
import { whenWords } from './Sensitivity'
import { failureText } from './CardError'
import { LEVEL_NAMES, intakeNotices, markIntakeNoticesRead, myRequests, type IntakeNotices as IntakeNoticeList, type MyRequest } from './liveApi'
import { OWN_DAYS, hasOwnRequests, whenAt } from './forYouRules'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0030 (item 7): in-app notices for requesters. When a request is approved, declined or expires, the requester
 * sees a short notice the next time they open Vero, and a count on the viewer's Requests tab until they look at it.
 * Email, Teams and Slack come later through the shared notification module.
 *
 * What the person has already been told is kept in this browser, per person (localStorage), and compared with the
 * server's own times only (never this computer's clock). The first time Vero opens in a browser it starts from what
 * is there, so old decisions aren't announced as new.
 */

/** A decision the requester is told about: approved, declined, or expired with nobody deciding. */
export const isDecision = (r: MyRequest) => r.status === 'APPROVED' || r.status === 'DECLINED' || r.status === 'EXPIRED'
/** When it happened, by the server's clock: the decision, or the end of the waiting time. */
export const decisionTime = (r: MyRequest) => (r.status === 'EXPIRED' && !r.decidedAt ? r.expiresAt : r.decidedAt ?? r.expiresAt)

type Seen = { noticedUpTo: string; viewed: Record<string, string> }
const KEY = (subject: string) => 'vero.requests.seen.' + subject
const read = (subject: string): Seen | null => {
  try { const v = JSON.parse(window.localStorage.getItem(KEY(subject)) ?? 'null') as Seen | null; return v && typeof v.noticedUpTo === 'string' && v.viewed ? v : null } catch { return null }
}
const write = (subject: string, s: Seen) => { try { window.localStorage.setItem(KEY(subject), JSON.stringify(s)) } catch { /* storage unavailable: notices show again next time */ } }
const latest = (rs: MyRequest[], from: string) => rs.filter(isDecision).map(decisionTime).reduce((m, t) => (t > m ? t : m), from)
const SEEN_EVENT = 'vero-requests-seen'

/** First run in this browser: everything there now counts as seen. */
function seenOf(subject: string, requests: MyRequest[]): Seen {
  const s = read(subject)
  if (s) return s
  const start: Seen = { noticedUpTo: latest(requests, ''), viewed: Object.fromEntries(requests.filter(isDecision).map((r) => [r.requestId, r.status])) }
  write(subject, start)
  return start
}

/** Decisions the person hasn't looked at under Requests yet (each counts once per state it reaches). */
export function unseenDecisions(subject: string, requests: MyRequest[]): MyRequest[] {
  const s = seenOf(subject, requests)
  return requests.filter((r) => isDecision(r) && s.viewed[r.requestId] !== r.status)
}
/** The person looked at these under Requests: they no longer count. */
export function markViewed(subject: string, requests: MyRequest[]) {
  const s = seenOf(subject, requests)
  const fresh = requests.filter((r) => isDecision(r) && s.viewed[r.requestId] !== r.status)
  if (!fresh.length) return
  write(subject, { ...s, viewed: { ...s.viewed, ...Object.fromEntries(fresh.map((r) => [r.requestId, r.status])) } })
  window.dispatchEvent(new Event(SEEN_EVENT))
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
// expire, and expired. What they marked read is kept in this browser per person, in the same place as a Steward's
// (vero.requests.seen.<subject>), so marking read changes nothing for anyone else. "About to expire" counts once; the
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
  return unreadOf(seenOf(subject, requests).viewed, ownUpdates(requests, now))
}
/** Marks these notices read for this person only. */
export function markOwnUpdatesRead(subject: string, requests: MyRequest[], items: OwnUpdate[]) {
  if (!subject || !items.length) return
  const s = seenOf(subject, requests)
  write(subject, { ...s, viewed: { ...s.viewed, ...Object.fromEntries(items.map((u) => [u.r.requestId, u.state])) } })
  window.dispatchEvent(new Event(SEEN_EVENT))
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
    myRequests().then((rs) => {
      if (!active) return
      const s = seenOf(subject, rs)
      const fresh = rs.filter((r) => isDecision(r) && decisionTime(r) > s.noticedUpTo)
      if (fresh.length) { setNews(fresh); write(subject, { ...s, noticedUpTo: latest(fresh, s.noticedUpTo) }) }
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
