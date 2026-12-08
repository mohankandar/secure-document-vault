import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MyRequest } from './liveApi'

// Task 0118 (0117c): a Business user's For you, drawn without a browser: their own requests (waiting first, then the
// last 30 days), the notices on them (decided with the reason, about to expire, expired) and Mark as read, which is kept
// per person. A minimal window stands in for the browser's storage.
const store = new Map<string, string>()
vi.stubGlobal('window', {
  location: { hash: '#/foryou/inbox', pathname: '/' }, history: { replaceState: () => undefined },
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } },
  matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true,
})
vi.stubGlobal('Event', class { constructor(public type: string) {} })

const { OwnForYouView, OwnRequestRow } = await import('./ForYouOwn')
const { expiringSoon, markOwnUpdatesRead, ownUpdates, unreadOf, unreadOwnUpdates, updateLine } = await import('./Notices')
const { FOR_YOU_REQUESTER_LEDE, mayUseForYou, ownRequestList, ownStatus } = await import('./forYouRules')

const NOW = new Date('2026-12-08T12:00:00').getTime()
const hoursFromNow = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
const mine = (id: string, o: Partial<MyRequest> = {}): MyRequest => ({
  requestId: id, kind: 'REDACT_HELD', scope: 'DOCUMENT', status: 'PENDING', documentId: 'd-' + id, requestedLevel: null,
  reason: 'Account number visible', requestedAt: hoursFromNow(-48), decidedAt: null, expiresAt: hoursFromNow(120), usedAt: null,
  primaryIdentifier: '300000000001', primaryIdentifierLabel: 'Contract number', declineReason: null, ...o,
})
const waiting = mine('w1')
const soon = mine('w2', { expiresAt: hoursFromNow(5), primaryIdentifier: '300000000002' })
const declined = mine('d1', { status: 'DECLINED', decidedAt: hoursFromNow(-2), declineReason: 'Not needed on this contract', primaryIdentifier: '300000000003' })
const approved = mine('a1', { status: 'APPROVED', decidedAt: hoursFromNow(-30), primaryIdentifier: '300000000004' })
const expired = mine('e1', { status: 'EXPIRED', expiresAt: hoursFromNow(-3), primaryIdentifier: '300000000005' })
const old = mine('o1', { status: 'DECLINED', decidedAt: hoursFromNow(-24 * 31), declineReason: 'Old one', primaryIdentifier: '300000000006' })
const all = [declined, old, waiting, approved, soon, expired]

describe('who has a For you', () => {
  it('a Business user only once they may redact (that is how they ask); the other roles as before', () => {
    expect(mayUseForYou(['SEARCH_RECORDS', 'VIEW_PDF', 'VIEW_CONFIDENTIAL'])).toBe(false)
    expect(mayUseForYou(['SEARCH_RECORDS', 'VIEW_PDF', 'VIEW_CONFIDENTIAL', 'PERMANENT_REDACTION'])).toBe(true)
    expect(mayUseForYou(['SEARCH_RECORDS', 'CHANGE_SENSITIVITY_LEVEL'])).toBe(true)
    expect(mayUseForYou(['SEARCH_RECORDS', 'APPROVE_SENSITIVE_ACCESS'])).toBe(true)
    expect(mayUseForYou(['CONFIGURE_INGESTION_SOURCES', 'GENERATE_AUDIT_REPORT'])).toBe(false)
  })
  it('keeps the sentence that only a Business admin decides', () => {
    expect(FOR_YOU_REQUESTER_LEDE).toContain('Only a Business admin decides requests')
  })
})

describe('their own requests', () => {
  it('waiting first (the soonest to expire first), then the last 30 days, newest first', () => {
    const { waiting: w, done } = ownRequestList(all, NOW)
    expect(w.map((r) => r.requestId)).toEqual(['w2', 'w1'])
    expect(done.map((r) => r.requestId)).toEqual(['d1', 'e1', 'a1'])
  })
  it('each row says the status, the time and, when declined, the reason; nothing to decide', () => {
    const row = (r: MyRequest) => renderToStaticMarkup(<OwnRequestRow r={r} now={NOW} />)
    expect(row(declined)).toContain('Declined: “Not needed on this contract”')
    expect(row(declined)).toContain('fy-own-status bad')
    expect(row(declined)).toMatch(/declined today \d\d:\d\d/)
    expect(row(approved)).toMatch(/approved yesterday \d\d:\d\d/)
    expect(row(expired)).toContain('nobody decided in time')
    expect(row(soon)).toContain('fy-own-soon')
    expect(row(soon)).toContain('(about to expire)')
    expect(row(waiting)).toContain('Waiting')
    expect(row(waiting)).not.toContain('fy-own-soon')
    expect(row(approved)).not.toContain('Not needed')
    expect(ownStatus('USED').text).toBe('Approved · used')
  })
  it('the page has Updates and Your requests, and no Approve or Decline anywhere', () => {
    const unread = ownUpdates(all, NOW)
    const html = renderToStaticMarkup(<OwnForYouView requests={all} unread={unread} failure="" now={NOW} onMarkRead={() => undefined} />)
    expect(html).toContain('Updates')
    expect(html).toContain('Your requests')
    expect(html).toContain('2 waiting for a Business admin · 3 decided or expired in the last 30 days')
    expect(html).not.toContain('300000000006')
    expect(html).toContain('Mark as read')
    expect(html).toContain('Mark all as read')
    expect(html).not.toMatch(/<button[^>]*>(Approve|Decline)/)
    expect(html.match(/<button[^>]*>[^<]*/g)?.map((b) => b.replace(/<button[^>]*>/, '')).filter((t) => t && t !== 'Mark as read' && t !== 'Mark all as read')).toEqual([])
    const list = html.slice(html.indexOf('aria-label="Your requests"'))
    expect(list.indexOf('300000000002')).toBeLessThan(list.indexOf('300000000001'))
    expect(list.indexOf('300000000001')).toBeLessThan(list.indexOf('300000000003'))
  })
  it('says so when there is nothing', () => {
    const html = renderToStaticMarkup(<OwnForYouView requests={[]} unread={[]} failure="" now={NOW} onMarkRead={() => undefined} />)
    expect(html).toContain('You have no requests waiting, and none decided in the last 30 days.')
    expect(html).toContain('Nothing new.')
  })
})

describe('the notices on their own requests', () => {
  it('decided (with the reason), about to expire, expired; nothing for a request that still has time', () => {
    const lines = ownUpdates(all, NOW).map((u) => updateLine(u, NOW))
    expect(lines).toContain('Redaction on legal hold on 300000000003 declined: “Not needed on this contract”')
    expect(lines).toContain('Redaction on legal hold on 300000000004 approved')
    expect(lines).toContain('Redaction on legal hold on 300000000005 expired: nobody decided in time')
    expect(lines.some((l) => /^Redaction on legal hold on 300000000002 expires today \d\d:\d\d: no Business admin has decided yet$/.test(l))).toBe(true)
    expect(lines.some((l) => l.includes('300000000001'))).toBe(false)
    expect(expiringSoon(soon, NOW)).toBe(true)
    expect(expiringSoon(waiting, NOW)).toBe(false)
    expect(expiringSoon({ ...soon, status: 'DECLINED' }, NOW)).toBe(false)
  })
  it('about to expire counts once; the expiry itself is a new notice', () => {
    const before = ownUpdates([soon], NOW)
    const viewed = Object.fromEntries(before.map((u) => [u.r.requestId, u.state]))
    expect(unreadOf(viewed, before)).toEqual([])
    expect(unreadOf(viewed, ownUpdates([{ ...soon, status: 'EXPIRED' }], NOW)).map((u) => u.state)).toEqual(['EXPIRED'])
  })
  it('mark as read affects only the person who marked it', () => {
    store.clear()
    // Both people opened Vero before anything was decided (the first visit counts what is there as seen).
    expect(unreadOwnUpdates('bu-1', [waiting], NOW)).toEqual([])
    expect(unreadOwnUpdates('bu-2', [waiting], NOW)).toEqual([])
    const now = [declined, soon]
    const first = unreadOwnUpdates('bu-1', now, NOW)
    expect(first.map((u) => u.r.requestId).sort()).toEqual(['d1', 'w2'])
    markOwnUpdatesRead('bu-1', now, first.filter((u) => u.r.requestId === 'd1'))
    expect(unreadOwnUpdates('bu-1', now, NOW).map((u) => u.r.requestId)).toEqual(['w2'])
    expect(unreadOwnUpdates('bu-2', now, NOW).map((u) => u.r.requestId).sort()).toEqual(['d1', 'w2'])
    markOwnUpdatesRead('bu-1', now, unreadOwnUpdates('bu-1', now, NOW))
    expect(unreadOwnUpdates('bu-1', now, NOW)).toEqual([])
    expect(unreadOwnUpdates('bu-2', now, NOW)).toHaveLength(2)
  })
})
