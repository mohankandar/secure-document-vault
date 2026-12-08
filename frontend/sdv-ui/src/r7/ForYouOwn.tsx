import { useEffect, useState } from 'react'
import { useStore } from './store'
import { failureText } from './CardError'
import { Callout, FoldGroup, SkeletonRows } from './ui'
import { myRequests, type MyRequest } from './liveApi'
import { expiringSoon, markOwnUpdatesRead, unreadOwnUpdates, updateLine, useSeenRevision, type OwnUpdate } from './Notices'
import { kindLabel, ownRequestList, ownStatus, ownSummary, ownWhen, plural } from './forYouRules'

// Task 0118 (0117c, Q-16 B; SPEC §6, board ForYouV2 "Updates", Coverage "Business user · For you: own requests and
// updates"). A Business user's For you: the updates on their own requests (decided, with the reason when declined;
// about to expire; expired), each with Mark as read, and their own requests: waiting ones first, then those decided or
// expired in the last 30 days. Nothing here decides anything, and nothing about anyone else's request is read: the
// server's list holds only the caller's own requests in this entity.

/** Loads the person's own requests and shows them; what they marked read is kept per person in this browser. */
export function OwnForYou() {
  const { liveSession, forYouChanged } = useStore()
  const subject = liveSession?.subject ?? ''
  const seenRevision = useSeenRevision()
  const [requests, setRequests] = useState<MyRequest[] | null>(null)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    if (!subject) return
    let active = true
    myRequests().then((r) => { if (active) { setRequests(r); setFailure('') } })
      .catch((e) => { if (active) { setRequests([]); setFailure(failureText('For you: your requests did not load', e)) } })
    return () => { active = false }
  }, [subject])
  const now = Date.now()
  void seenRevision
  const unread = requests && subject ? unreadOwnUpdates(subject, requests, now) : []
  const markRead = (items: OwnUpdate[]) => { if (requests) { markOwnUpdatesRead(subject, requests, items); forYouChanged() } }
  return <OwnForYouView requests={requests} unread={unread} failure={failure} now={now} onMarkRead={markRead} />
}

/** The page itself, drawn from what was loaded (so it can be drawn without a browser in tests). */
export function OwnForYouView({ requests, unread, failure, now, onMarkRead }: { requests: MyRequest[] | null; unread: OwnUpdate[]; failure: string; now: number; onMarkRead: (items: OwnUpdate[]) => void }) {
  if (requests === null) return <SkeletonRows rows={4} columns={3} label="Loading your requests" />
  const { waiting, done } = ownRequestList(requests, now)
  return <>
    {failure && <Callout tone="warn" title="Your requests didn't load">{failure}</Callout>}
    <FoldGroup title="Updates" count={unread.length} meta={unread[0] ? updateLine(unread[0], now) : 'nothing new'}>
      <section className="v-panel fy-list" aria-label="Updates">
        {unread.length === 0 ? <p className="muted fy-none">Nothing new. When a Business admin decides one of your requests, or one is about to expire, it shows here.</p>
          : unread.map((u) => <div key={u.r.requestId + u.state} className="fy-line fy-update">
            <span className="grow"><span className="fy-new">New</span>{updateLine(u, now)}</span>
            <button type="button" className="v-btn sm quiet" onClick={() => onMarkRead([u])}>Mark as read</button>
          </div>)}
        {unread.length > 1 && <div className="fy-line"><button type="button" className="v-btn sm" onClick={() => onMarkRead(unread)}>Mark all as read</button></div>}
      </section>
    </FoldGroup>
    <FoldGroup title="Your requests" count={waiting.length + done.length} meta={ownSummary(waiting.length, done.length)}>
      <section className="v-panel fy-list" aria-label="Your requests">
        {waiting.length + done.length === 0 && !failure && <p className="muted fy-none">You have no requests waiting, and none decided in the last 30 days.</p>}
        {waiting.map((r) => <OwnRequestRow key={r.requestId} r={r} now={now} />)}
        {done.map((r) => <OwnRequestRow key={r.requestId} r={r} now={now} />)}
        {waiting.length > 0 && <p className="faint fy-none">{plural(waiting.length, 'request')} {waiting.length === 1 ? 'waits' : 'wait'} for a Business admin. A request nobody decides in time expires, and you are told here.</p>}
      </section>
    </FoldGroup>
  </>
}

/** One of the person's own requests: a plain line with its kind, contract, reason, status and time; no buttons. */
export function OwnRequestRow({ r, now }: { r: MyRequest; now: number }) {
  const status = ownStatus(r.status)
  const soon = expiringSoon(r, now)
  return (
    <div className="fy-line fy-own" role="group" aria-label={`${kindLabel(r.kind)} · ${status.text}`}>
      <span className="fy-kind">{kindLabel(r.kind)}</span>
      <span className="grow">on <span className="mono">{r.primaryIdentifier ?? 'a record'}</span><span className="muted"> · “{r.reason}”</span>
        {r.status === 'DECLINED' && r.declineReason && <span className="fy-own-why">Declined: “{r.declineReason}”</span>}</span>
      <span className={`fy-own-status${status.tone ? ' ' + status.tone : ''}`}>{status.text}</span>
      <span className={`faint${soon ? ' fy-own-soon' : ''}`}>{ownWhen(r, now)}{soon && <span className="sr-only"> (about to expire)</span>}</span>
    </div>
  )
}
