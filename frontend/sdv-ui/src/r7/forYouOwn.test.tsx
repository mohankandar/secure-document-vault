import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MyRequest } from './liveApi'

// Task 0118 (0117c): a Business user's For you, drawn without a browser: their own requests (waiting first, then the
// last 30 days), the notices on them (decided with the reason, about to expire, expired) and Mark as read, which is kept
// per person. Task 0125: on the server, so a fake server stands in (one state per caller, as the real one keeps per
// signed-in person); a minimal window stands in for the browser.
const fake = vi.hoisted(() => ({ server: new Map<string, { noticedUpTo: string | null; viewed: Record<string, string> }>(), caller: '', removed: [] as string[] }))
vi.mock('./liveApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./liveApi')>()),
  requestReadState: async () => {
    if (!fake.server.has(fake.caller)) fake.server.set(fake.caller, { noticedUpTo: null, viewed: {} })
    return structuredClone(fake.server.get(fake.caller)!)
  },
  markRequestReadState: async (c: { viewed?: { requestId: string; state: string }[]; noticedUpTo?: string }) => {
    const st = fake.server.get(fake.caller)!
    for (const v of c.viewed ?? []) st.viewed[v.requestId] = v.state
    if (c.noticedUpTo && (!st.noticedUpTo || c.noticedUpTo > st.noticedUpTo)) st.noticedUpTo = c.noticedUpTo
    return structuredClone(st)
  },
}))
vi.stubGlobal('window', {
  location: { hash: '#/foryou/inbox', pathname: '/' }, history: { replaceState: () => undefined },
  localStorage: { getItem: () => null, setItem: () => undefined, removeItem: (k: string) => { fake.removed.push(k) } },
  matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true,
})
vi.stubGlobal('Event', class { constructor(public type: string) {} })

const { OwnForYouView, OwnRequestRow } = await import('./ForYouOwn')
const { expiringSoon, loadReadState, markOwnUpdatesRead, markViewed, unseenDecisions, ownUpdates, unreadOf, unreadOwnUpdates, updateLine } = await import('./Notices')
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
  it('mark as read affects only the person who marked it, and shows on every device of theirs (task 0125)', async () => {
    fake.server.clear()
    const settle = () => new Promise((r) => setTimeout(r, 0))
    /** The person signs in on a device: this page reads their state from the server. */
    const on = async (who: string) => { fake.caller = who; await loadReadState(who, true) }
    // Before the state has loaded nothing counts as unread (nothing is announced twice), and reading starts.
    fake.caller = 'bu-0'
    expect(unreadOwnUpdates('bu-0', [declined], NOW)).toEqual([])
    await settle()
    expect(unreadOwnUpdates('bu-0', [declined], NOW).map((u) => u.r.requestId)).toEqual(['d1'])
    // Both people opened Vero before anything was decided.
    await on('bu-1')
    expect(unreadOwnUpdates('bu-1', [waiting], NOW)).toEqual([])
    await on('bu-2')
    expect(unreadOwnUpdates('bu-2', [waiting], NOW)).toEqual([])
    const now = [declined, soon]
    await on('bu-1')
    const first = unreadOwnUpdates('bu-1', now, NOW)
    expect(first.map((u) => u.r.requestId).sort()).toEqual(['d1', 'w2'])
    markOwnUpdatesRead('bu-1', now, first.filter((u) => u.r.requestId === 'd1'))
    expect(unreadOwnUpdates('bu-1', now, NOW).map((u) => u.r.requestId)).toEqual(['w2'])
    await settle()
    expect(fake.server.get('bu-1')!.viewed).toEqual({ d1: 'DECLINED' })
    // Another device of the same person reads it from the server.
    await on('bu-1')
    expect(unreadOwnUpdates('bu-1', now, NOW).map((u) => u.r.requestId)).toEqual(['w2'])
    // Nobody else's.
    await on('bu-2')
    expect(unreadOwnUpdates('bu-2', now, NOW).map((u) => u.r.requestId).sort()).toEqual(['d1', 'w2'])
    await on('bu-1')
    markOwnUpdatesRead('bu-1', now, unreadOwnUpdates('bu-1', now, NOW))
    await settle()
    expect(unreadOwnUpdates('bu-1', now, NOW)).toEqual([])
    await on('bu-2')
    expect(unreadOwnUpdates('bu-2', now, NOW)).toHaveLength(2)
    expect(fake.server.get('bu-2')!.viewed).toEqual({})
    // The browser copy of before goes.
    expect(fake.removed).toContain('vero.requests.seen.bu-1')
  })
  it('a Steward\'s decisions looked at under Requests are kept on the server too (task 0125)', async () => {
    fake.server.clear()
    fake.caller = 'steward-1'
    await loadReadState('steward-1', true)
    expect(unseenDecisions('steward-1', [declined, waiting]).map((r) => r.requestId)).toEqual(['d1'])
    markViewed('steward-1', [declined, waiting])
    expect(unseenDecisions('steward-1', [declined, waiting])).toEqual([])
    await new Promise((r) => setTimeout(r, 0))
    expect(fake.server.get('steward-1')!.viewed).toEqual({ d1: 'DECLINED' })
    await loadReadState('steward-1', true)
    expect(unseenDecisions('steward-1', [declined, waiting])).toEqual([])
  })
})
