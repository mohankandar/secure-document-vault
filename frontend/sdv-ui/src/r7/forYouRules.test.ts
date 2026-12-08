import { describe, expect, it } from 'vitest'
import type { IncidentReleaseRequest, PendingList, PendingRequest } from './liveApi'
import {
  BULK_MAX, DECLINE_HELP, EXPIRY_NOTE, alsoWaiting, approveEffect, arrange, declineCount, declineReasonProblem, declineTitle, decidedMeta, decidedWhat,
  forYouBadge, groupHead, historyWords, isTyping, itemExpiresToday, kindLabel, levelCell, linkRefusalWords, linkTokenFromPath, linkWords, mayPicture,
  needsLine, nextAfter, panelKey, panelKind, panelTitle, requestWhat, sentAgainLine, shownOrder, step, tick, tickable, tickedSummary, tileCounts, tileOf,
  untickableWhy, waitingItems, waitingWithReleases, type Waiting,
} from './forYouRules'

// Task 0114: For you's rules (they replace the old Approvals screen's, tasks 0030 to 0108, and approval links, task 0082).
const NOW = new Date('2026-12-08T12:00:00').getTime()
const req = (id: string, o: Partial<PendingRequest> = {}): PendingRequest => ({
  requestId: id, kind: 'DOWNLOAD', scope: 'DOCUMENT', primaryIdentifier: '300000000006', primaryIdentifierLabel: 'Contract number', receivedAt: '2026-12-03T10:00:00Z',
  pageCount: 12, documentCount: null, position: null, requester: 'Dana Ortiz', reason: 'Requested by the auditor', requestedAt: '2026-12-07T09:00:00Z', documentId: 'doc-' + id,
  level: 'CONFIDENTIAL', requestedLevel: null, ownLevel: 'CONFIDENTIAL', recordLevel: null, levelAfter: null, accessUnchanged: null, ...o,
})
const release = (id: string, o: Partial<IncidentReleaseRequest> = {}): IncidentReleaseRequest => ({
  requestId: id, incidentId: 'inc-' + id, incidentName: 'Wrong branch upload', documentCount: 14, standard: 9, confidential: 5, highlyConfidential: 0,
  incidentCreatedAt: '2026-12-04T08:00:00Z', firstReceivedAt: '2026-12-02T08:00:00Z', lastReceivedAt: '2026-12-04T08:00:00Z', requestedByName: 'Sam Lee',
  requestedAt: '2026-12-05T10:12:00Z', expiresAt: '2026-12-12T10:12:00Z', status: 'PENDING', decidedByName: null, decidedAt: null, ...o,
})
const list = (requests: PendingRequest[], o: Partial<PendingList> = {}): PendingList => {
  const groups = new Map<string, PendingRequest[]>()
  for (const r of requests) groups.set(r.primaryIdentifier ?? '', [...(groups.get(r.primaryIdentifier ?? '') ?? []), r])
  return { groups: [...groups.entries()].map(([k, rs]) => ({ primaryIdentifier: k || null, primaryIdentifierLabel: 'Contract number', requests: rs })), requestCount: requests.length, pendingExpiryDays: 7, grantHours: 24, ...o }
}
const item = (r: PendingRequest): Waiting => waitingItems(list([r]), null)[0]

describe('tiles and filters', () => {
  it('has the five kinds of SPEC §6, each with its colour', () => {
    expect(tileOf('DOWNLOAD')).toBe('DOWNLOAD')
    expect(tileOf('LOWER_RECORD_LEVEL')).toBe('LOWER')
    expect(tileOf('REDACT_HELD')).toBe('HOLD')
    expect(tileOf('RELEASE_HOLD')).toBe('HOLD')
  })
  it('counts by kind for the person chosen; quarantine releases by the server total (task 0108)', () => {
    const items = waitingItems(list([req('a'), req('b', { kind: 'PRINT', requester: 'Sam Lee' })]), [release('q')])
    expect(tileCounts(items, '', 120)).toEqual({ DOWNLOAD: 1, PRINT: 1, LOWER: 0, HOLD: 0, RELEASE: 120 })
    expect(tileCounts(items, 'Sam Lee', 120)).toEqual({ DOWNLOAD: 0, PRINT: 1, LOWER: 0, HOLD: 0, RELEASE: 1 })
  })
})

describe('the waiting count and the "Needs you" line', () => {
  it('adds the release requests’ total, not the page length (task 0108)', () => {
    const page = { items: [release('q', { requestedAt: '2026-12-01T09:00:00Z' })], next: 'x', total: 120 }
    expect(waitingWithReleases(list([req('a'), req('b'), req('c')]), page, NOW).count).toBe(123)
    expect(waitingWithReleases(list([req('a')]), null, NOW).count).toBe(1)
  })
  it('says how many need you, the oldest, how many expire today and the expiry rule, never "the requester is told"', () => {
    const l = needsLine(8, '2 days', 1, 7)
    expect(l.tone).toBe('needs')
    expect(l.head).toBe('Needs you: 8')
    expect(l.meta).toBe('oldest 2 days · 1 expires today · requests nobody decides expire after 7 days')
    expect(l.meta).not.toContain('told')
    expect(EXPIRY_NOTE(1)).toBe('requests nobody decides expire after 1 day')
  })
  it('is green "All clear" when nothing waits', () => {
    expect(needsLine(0, null, 0, 7)).toEqual({ tone: 'ok', head: 'All clear', meta: 'nothing is waiting for your decision' })
  })
  it('a request expires today when its waiting time ends today', () => {
    expect(itemExpiresToday(item(req('a', { requestedAt: '2026-12-01T15:00:00' })), 7, NOW)).toBe(true)
    expect(itemExpiresToday(item(req('a', { requestedAt: '2026-12-02T15:00:00' })), 7, NOW)).toBe(false)
    expect(itemExpiresToday(waitingItems(null, [release('q', { expiresAt: '2026-12-08T18:00:00' })])[0], 7, NOW)).toBe(true)
  })
})

describe('rows are plain sentences', () => {
  it('names what is asked from the request, never a title', () => {
    expect(requestWhat(req('a'), false, NOW)).toBe('wants to download one document (12 pages, received 3 Dec)')
    expect(requestWhat(req('a', { kind: 'PRINT', position: { index: 2, of: 6 } }), true, NOW)).toBe('wants to print one document of 300000000006 (12 pages, received 3 Dec, document 2 of 6)')
    expect(requestWhat(req('a', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', documentCount: 4, requestedLevel: 'STANDARD' }), false, NOW)).toBe('asks to lower the whole contract (4 documents) to Standard')
  })
  it('each kind reads as itself (the old "Lower the level of one document" for every other kind is gone)', () => {
    expect(requestWhat(req('a', { kind: 'REDACT_HELD' }), false, NOW)).toContain('permanently redact')
    expect(requestWhat(req('a', { kind: 'RELEASE_HOLD' }), false, NOW)).toContain('release the legal hold')
    expect(requestWhat(req('a', { kind: 'LOWER_LEVEL', requestedLevel: 'STANDARD' }), false, NOW)).toMatch(/^asks to lower one document .* to Standard$/)
    expect(kindLabel('REDACT_HELD')).toBe('Redact on hold')
    expect(kindLabel('RELEASE')).toBe('Release')
  })
  it('the level cell shows a lowering as from → to and a held document as held', () => {
    expect(levelCell(item(req('a', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', recordLevel: 'CONFIDENTIAL', requestedLevel: 'STANDARD' }))).text).toBe('Confidential → Standard')
    expect(levelCell(item(req('a', { kind: 'RELEASE_HOLD' }))).text).toBe('Held · Confidential')
    expect(levelCell(item(req('a', { level: 'HIGHLY_CONFIDENTIAL' }))).hc).toBe(true)
  })
  it('groups by contract (each incident on its own), oldest or newest first', () => {
    const items = waitingItems(list([req('a', { requestedAt: '2026-12-07T09:00:00Z' }), req('b', { primaryIdentifier: '300000000052', requestedAt: '2026-12-06T09:00:00Z' }), req('c', { requestedAt: '2026-12-05T09:00:00Z' })]), [release('q', { requestedAt: '2026-12-07T10:00:00Z' })])
    const oldest = arrange(items, 'oldest', true)
    expect(oldest.map((g) => g.key)).toEqual(['300000000006', '300000000052', 'incident:inc-q'])
    expect(shownOrder(oldest)).toEqual(['r:c', 'r:a', 'r:b', 'q:q'])
    expect(shownOrder(arrange(items, 'newest', false))).toEqual(['q:q', 'r:a', 'r:b', 'r:c'])
    expect(groupHead(oldest[2], NOW).head).toBe('Quarantine incident')
    expect(groupHead(oldest[0], NOW).meta).toBe('Contract number · 2 requests · Dana Ortiz')
  })
})

describe('select several', () => {
  it('never ticks a whole contract, a held redaction, a hold release or a quarantine release', () => {
    expect(tickable(item(req('a')))).toBe(true)
    expect(tickable(item(req('a', { scope: 'RECORD', kind: 'LOWER_RECORD_LEVEL' })))).toBe(false)
    expect(tickable(item(req('a', { kind: 'REDACT_HELD' })))).toBe(false)
    expect(untickableWhy(item(req('a', { kind: 'RELEASE_HOLD' })))).toContain('legal hold')
    expect(untickableWhy(waitingItems(null, [release('q')])[0])).toContain('quarantine release')
  })
  it('ticks at most 100', () => {
    const many = waitingItems(list(Array.from({ length: 130 }, (_, i) => req('r' + i))), null)
    expect(tick(new Set(), many, true).size).toBe(BULK_MAX)
    expect(tick(new Set(['r:r1']), many.slice(0, 3), false).size).toBe(0)
  })
  it('names exactly what is ticked', () => {
    expect(tickedSummary([req('a'), req('b', { kind: 'PRINT' })])).toBe('both on 300000000006 · 1 download, 1 print')
    expect(tickedSummary([req('a'), req('b', { primaryIdentifier: '300000000052' })])).toBe('1 on 300000000006 (1 download) and 1 on 300000000052 (1 download)')
  })
})

describe('the decision panel', () => {
  it('says what approving a print allows and until when, from the grant hours', () => {
    const e = approveEffect(item(req('a', { kind: 'PRINT' })), 24, NOW)
    expect(e).toContain('Dana can print this document once, within 24 hours of your approval')
    expect(e).toContain('until tomorrow 12:00 if you approve now')
    expect(approveEffect(item(req('a')), null, NOW)).toContain('once, within the time Vero allows')
  })
  it('a lowering uses the server’s levels', () => {
    expect(approveEffect(item(req('a', { kind: 'LOWER_LEVEL', ownLevel: 'CONFIDENTIAL', requestedLevel: 'STANDARD', recordLevel: 'CONFIDENTIAL', accessUnchanged: true })), 24)).toContain('stays at Confidential, so who can open the document won’t change')
    expect(approveEffect(item(req('a', { kind: 'LOWER_LEVEL', ownLevel: 'CONFIDENTIAL', requestedLevel: 'STANDARD', levelAfter: 'STANDARD', accessUnchanged: false })), 24)).toContain('It then counts as Standard.')
  })
  it('a whole-contract lowering says what changes for documents that arrive later', () => {
    const e = approveEffect(item(req('a', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', recordLevel: 'CONFIDENTIAL', requestedLevel: 'STANDARD' })), 24)
    expect(e).toContain('from Confidential to Standard')
    expect(e).toContain('documents that arrive later on this contract')
    expect(e).toContain('keeps it')
  })
  it('a quarantine release says its documents leave quarantine', () => {
    expect(approveEffect(waitingItems(null, [release('q')])[0], 24)).toContain('All 14 documents of “Wrong branch upload” leave quarantine')
    expect(panelKind(waitingItems(null, [release('q')])[0])).toBe('Quarantine release · incident')
    expect(panelTitle(item(req('a', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', requestedLevel: 'STANDARD' })))).toBe('Lower 300000000006 to Standard')
  })
  it('the requester’s last 30 days, counts only', () => {
    expect(historyWords({ asked: 3, approved: 2, declined: 0, expired: 0 })).toBe('3 requests · 2 approved · none declined · 1 waiting')
    expect(historyWords({ asked: 6, approved: 4, declined: 1, expired: 1 })).toBe('6 requests · 4 approved · 1 declined · 1 expired')
    expect(historyWords(undefined)).toBeNull()
  })
  it('also waiting on this contract: the others of the same group', () => {
    const items = waitingItems(list([req('a', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', requester: 'Sam Lee' }), req('b'), req('c', { kind: 'PRINT' }), req('d', { primaryIdentifier: '300000000052' })]), null)
    expect(alsoWaiting(items[0], items)).toBe('2 from Dana Ortiz: 1 download, 1 print.')
    expect(alsoWaiting(items[3], items)).toBe('Nothing else.')
  })
  it('shows the first page only for a document the person may open, never Highly Confidential', () => {
    expect(mayPicture(req('a'), true)).toBe(true)
    expect(mayPicture(req('a'), false)).toBe(false)
    expect(mayPicture(req('a', { level: 'HIGHLY_CONFIDENTIAL' }), true)).toBe(false)
    expect(mayPicture(req('a', { scope: 'RECORD', documentId: null }), true)).toBe(false)
  })
  it('after a decision the next opens, else the one before, else none', () => {
    expect(nextAfter(['a', 'b', 'c'], 'b')).toBe('c')
    expect(nextAfter(['a', 'b', 'c'], 'c')).toBe('b')
    expect(nextAfter(['a'], 'a')).toBeNull()
    expect(step(['a', 'b'], null, 1)).toBe('a')
    expect(step(['a', 'b'], 'b', 1)).toBe('b')
    expect(step(['a', 'b'], 'b', -1)).toBe('a')
  })
})

describe('keys', () => {
  it('A, D, J, K; never while typing, with a modifier or while a dialog is open', () => {
    expect(panelKey({ key: 'a' }, false, false)).toBe('approve')
    expect(panelKey({ key: 'D' }, false, false)).toBe('decline')
    expect(panelKey({ key: 'j' }, false, false)).toBe('next')
    expect(panelKey({ key: 'k' }, false, false)).toBe('previous')
    expect(panelKey({ key: 'a' }, true, false)).toBeNull()
    expect(panelKey({ key: 'a' }, false, true)).toBeNull()
    expect(panelKey({ key: 'a', metaKey: true }, false, false)).toBeNull()
    expect(panelKey({ key: 'x' }, false, false)).toBeNull()
  })
  it('typing is a text box, a text area, a list box or editable text; a checkbox is not', () => {
    expect(isTyping({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTyping({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTyping({ tagName: 'SELECT' })).toBe(true)
    expect(isTyping({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTyping({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isTyping({ tagName: 'BUTTON' })).toBe(false)
  })
})

describe('decline', () => {
  it('asks a reason of 3 to 500 characters, with a counter', () => {
    expect(declineReasonProblem('ab')).toMatch(/at least 3/)
    expect(declineReasonProblem('  abc ')).toBeNull()
    expect(declineReasonProblem('x'.repeat(500))).toBeNull()
    expect(declineReasonProblem('x'.repeat(501))).toMatch(/up to 500/)
    expect(declineCount(' abc ')).toBe('3/500')
  })
  it('never promises that the requester is told (open question Q-11)', () => {
    expect(DECLINE_HELP).toBe('Say why, in a sentence.')
    expect(DECLINE_HELP).not.toMatch(/told/)
  })
  it('names whose request it is', () => {
    expect(declineTitle([item(req('a', { kind: 'PRINT' }))])).toBe('Decline Dana Ortiz’s print?')
    expect(declineTitle([item(req('a')), item(req('b'))])).toBe('Decline 2 requests?')
  })
})

describe('decided recently, updates and the count', () => {
  it('a decided request in words', () => {
    expect(decidedWhat({ kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', requestedLevel: 'STANDARD' })).toBe('Lower to Standard (whole contract)')
    expect(decidedWhat({ kind: 'RELEASE_HOLD', scope: 'DOCUMENT', requestedLevel: null })).toBe('Release legal hold')
    expect(decidedMeta([], NOW)).toBe('last 30 days · nothing decided')
  })
  it('a corrected document sent again, in Vero’s words', () => {
    expect(sentAgainLine({ primaryIdentifier: '300000000006', primaryIdentifierLabel: 'Contract number', sendingSystem: 'Loan Origination' })).toBe('A corrected document was sent again for Contract number 300000000006 by Loan Origination. Nothing was stored: only the corrected version is kept.')
  })
  it('the top bar count is yellow only while something needs you', () => {
    expect(forYouBadge(0, 0)).toBeNull()
    expect(forYouBadge(8, 0)).toEqual({ count: 8, tone: 'needs', label: '8 need you' })
    expect(forYouBadge(0, 2)).toEqual({ count: 2, tone: undefined, label: '2 updates' })
  })
})

describe('approval links from e-mail (task 0082)', () => {
  it('takes a token only from the link page path', () => {
    expect(linkTokenFromPath('/approvals/link/AQEBAAAAAAAA.c2lnbmF0dXJl')).toBe('AQEBAAAAAAAA.c2lnbmF0dXJl')
    expect(linkTokenFromPath('/approvals/link/AQEBAAAAAAAA.c2lnbmF0dXJl/')).toBe('AQEBAAAAAAAA.c2lnbmF0dXJl')
    expect(linkTokenFromPath('/approvals/link/')).toBeNull()
    expect(linkTokenFromPath('/approvals/link/no-dot-here-at-all')).toBeNull()
    expect(linkTokenFromPath('/approvals/link/AQEB<script>.x')).toBeNull()
    expect(linkTokenFromPath('/governance/approvals')).toBeNull()
  })
  it('says what the link does and what happened', () => {
    expect(linkWords({ state: 'READY', action: 'APPROVE', decidedAction: null, decidedByName: null }).title).toContain('approve')
    expect(linkWords({ state: 'READY', action: 'DECLINE', decidedAction: null, decidedByName: null }).title).toContain('decline')
    expect(linkWords({ state: 'DECIDED', action: 'DECLINE', decidedAction: 'DECLINED', decidedByName: 'Bea' }).title).toBe('Declined.')
    expect(linkWords({ state: 'ALREADY_DECIDED', action: null, decidedAction: 'APPROVE', decidedByName: 'Bea' }).title).toBe('Already approved by Bea.')
    expect(linkWords({ state: 'REFUSED', action: null, decidedAction: null, decidedByName: null }).tone).toBe('bad')
  })
  it('a refused link reads in Vero’s words for its code, never the server’s message', () => {
    expect(linkRefusalWords('OWN_REQUEST')).toContain('Nobody decides their own request')
    expect(linkRefusalWords('NOT_AN_APPROVER')).toContain('Only a Business admin decides requests')
    expect(linkRefusalWords('SOMETHING_NEW')).toBe('Decide the request in the list, if it is still waiting.')
    expect(linkRefusalWords(null)).toBe('Decide the request in the list, if it is still waiting.')
  })
})
