import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { IncidentReleaseRequest, MyRequest, PendingList, PendingRequest } from './liveApi'
import { noticeLine } from './Notices'
import { RequestItem } from './Sensitivity'
import { BulkBar, DeclineDialog, GroupRows, RequestRow } from './ForYou'
import { DecisionFacts, ReleaseDocumentRows } from './ForYouPanel'
import { arrange, waitingItems, type Waiting } from './forYouRules'

// Task 0114: For you's pieces, drawn without a browser: rows, the decision panel's facts, the release documents, the
// bottom bar and the decline dialog.
const NOW = new Date('2026-12-08T12:00:00').getTime()
const req = (id: string, o: Partial<PendingRequest> = {}): PendingRequest => ({
  requestId: id, kind: 'PRINT', scope: 'DOCUMENT', primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', receivedAt: '2026-12-03T10:00:00Z',
  pageCount: 2, documentCount: null, position: null, requester: 'Dana Ortiz', reason: 'Signed copy for the borrower meeting', requestedAt: '2026-12-08T09:12:00', documentId: 'doc-' + id,
  level: 'HIGHLY_CONFIDENTIAL', requestedLevel: null, ownLevel: 'HIGHLY_CONFIDENTIAL', recordLevel: null, levelAfter: null, accessUnchanged: null,
  requesterLast30Days: { asked: 3, approved: 2, declined: 0, expired: 0 }, ...o,
})
const release: IncidentReleaseRequest = {
  requestId: 'q1', incidentId: 'inc-1', incidentName: 'Wrong branch upload', documentCount: 14, standard: 9, confidential: 5, highlyConfidential: 0,
  incidentCreatedAt: '2026-12-04T08:00:00Z', firstReceivedAt: '2026-12-02T08:00:00Z', lastReceivedAt: '2026-12-04T08:00:00Z', requestedByName: 'Sam Lee',
  requestedAt: '2026-12-05T10:12:00Z', expiresAt: '2026-12-12T10:12:00Z', status: 'PENDING', decidedByName: null, decidedAt: null,
}
const list = (requests: PendingRequest[]): PendingList => ({ groups: [{ primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', requests }], requestCount: requests.length, pendingExpiryDays: 7, grantHours: 24 })
const noop = () => undefined
const row = (w: Waiting, o: Partial<Parameters<typeof RequestRow>[0]> = {}) => renderToStaticMarkup(
  <RequestRow w={w} withContract={false} current={false} fromEmail={false} ticked={false} expiresToday={false} now={NOW} onOpen={noop} onTick={noop} {...o} />)

describe('a request row', () => {
  const [w] = waitingItems(list([req('p52')]), null)
  it('is a plain sentence with no decide buttons', () => {
    const html = row(w)
    expect(html).toContain('<b>Dana Ortiz</b> wants to print one document (2 pages, received 3 Dec)')
    expect(html).toContain('“Signed copy for the borrower meeting”')
    expect(html).toContain('fy-lv hc')
    expect(html).toContain('2 h')
    expect(html).not.toMatch(/>Approve</)
    expect(html).not.toMatch(/>Decline</)
  })
  it('marks the request the e-mail link opened, and "today" when it expires today', () => {
    const html = row(w, { fromEmail: true, expiresToday: true, current: true })
    expect(html).toContain('From your e-mail')
    expect(html).toContain('fy-age expiring')
    expect(html).toContain('>today<')
    expect(html).toContain('aria-current="true"')
  })
  it('a whole-contract request can’t be ticked', () => {
    const [whole] = waitingItems(list([req('l06', { kind: 'LOWER_RECORD_LEVEL', scope: 'RECORD', documentCount: 4, requestedLevel: 'STANDARD', recordLevel: 'CONFIDENTIAL', documentId: null })]), null)
    const html = row(whole)
    expect(html).toContain('disabled=""')
    expect(html).toContain('Cannot be selected: whole contract')
    expect(html).toContain('Confidential → Standard')
  })
  it('a group has a light contract header with Select all', () => {
    const [g] = arrange(waitingItems(list([req('a'), req('b', { kind: 'DOWNLOAD' })]), null), 'oldest', true)
    const html = renderToStaticMarkup(<GroupRows g={g} grouped openKey={null} linkKey={null} selected={new Set()} showTicks={false} days={7} now={NOW} onOpen={noop} onTick={noop} />)
    expect(html).toContain('Select all on 300000000052')
    expect(html).toContain('Contract number · 2 requests · Dana Ortiz')
  })
})

describe('the decision panel', () => {
  it('a print: asked by, reason, level, what approving allows, the last 30 days, also waiting', () => {
    const items = waitingItems(list([req('p52'), req('d52', { kind: 'DOWNLOAD', requester: 'Sam Lee' })]), null)
    const html = renderToStaticMarkup(<DecisionFacts w={items[0]} all={items} grantHours={24} canViewPdf fromEmail={{ action: 'APPROVE' }} now={NOW} onOpenViewer={noop} />)
    expect(html).toContain('Opened from the link in your e-mail, which asks to approve it.')
    expect(html).toContain('<dt>Asked by</dt><dd><b>Dana Ortiz</b></dd>')
    expect(html).toContain('“Signed copy for the borrower meeting”')
    expect(html).toContain('If you approve:')
    expect(html).toContain('Dana can print this document once, within 24 hours of your approval')
    expect(html).toContain('Dana’s requests, last 30 days')
    expect(html).toContain('3 requests · 2 approved · none declined · 1 waiting')
    expect(html).toContain('1 from Sam Lee: 1 download.')
    // Highly Confidential: a card without a picture, and no "Open in the viewer".
    expect(html).not.toContain('<img')
    expect(html).not.toContain('Open in the viewer')
    expect(html).toContain('only a Restricted steward opens it')
  })
  it('a Confidential document the person may open offers the viewer', () => {
    const [w] = waitingItems(list([req('c', { level: 'CONFIDENTIAL' })]), null)
    expect(renderToStaticMarkup(<DecisionFacts w={w} all={[w]} grantHours={24} canViewPdf fromEmail={null} now={NOW} onOpenViewer={noop} />)).toContain('Open in the viewer')
    expect(renderToStaticMarkup(<DecisionFacts w={w} all={[w]} grantHours={24} canViewPdf={false} fromEmail={null} now={NOW} onOpenViewer={noop} />)).not.toContain('Open in the viewer')
  })
  it('a quarantine release lists its documents; ones the approver can’t open are only counted', () => {
    const [w] = waitingItems(null, [release])
    const facts = renderToStaticMarkup(<DecisionFacts w={w} all={[w]} grantHours={24} canViewPdf fromEmail={null} now={NOW} />)
    expect(facts).toContain('leave quarantine')
    expect(facts).not.toContain('<dt>Reason</dt>')
    const docs = renderToStaticMarkup(<ReleaseDocumentRows documentCount={14} levels="Standard 9 · Confidential 5" docs={[
      { primaryIdentifierLabel: 'Contract number', primaryIdentifier: '300000000112', level: 'CONFIDENTIAL', receivedAt: '2026-12-02T08:00:00Z', pageCount: 3, inForce: true },
      { primaryIdentifierLabel: 'Contract number', primaryIdentifier: '300000000118', level: 'STANDARD', receivedAt: '2026-12-03T08:00:00Z', pageCount: 1, inForce: false },
    ]} hiddenCount={2} hasMore busy={false} failure="" onMore={noop} now={NOW} />)
    expect(docs).toContain('14 documents in this incident')
    expect(docs).toContain('300000000112')
    expect(docs).toContain('released')
    expect(docs).toContain('and 2 more you can’t open')
    expect(docs).toContain('Show more')
  })
})

describe('select several and decline', () => {
  it('the light bar names what is ticked, with Clear, Decline N and Approve N', () => {
    const html = renderToStaticMarkup(<BulkBar count={2} summary="both on 300000000006 · 1 download, 1 print" busy={false} full={false} onClear={noop} onDecline={noop} onApprove={noop} />)
    expect(html).toContain('2 selected')
    expect(html).toContain('both on 300000000006 · 1 download, 1 print')
    expect(html).toContain('>Decline 2<')
    expect(html).toContain('>Approve 2<')
    expect(html.match(/v-btn primary/g)?.length).toBe(1)
  })
  it('decline asks a reason with a counter and the help line that the requester sees it', () => {
    const [w] = waitingItems(list([req('p52')]), null)
    const html = renderToStaticMarkup(<DeclineDialog items={[w]} busy={false} onCancel={noop} onDecline={noop} />)
    expect(html).toContain('Decline Dana Ortiz’s print?')
    expect(html).toContain('The requester sees your reason.')
    expect(html).toContain('0/500')
  })
})

describe('task 0114b: the requester reads why it was declined', () => {
  const mine = (over: Partial<MyRequest>): MyRequest => ({ requestId: 'r1', kind: 'PRINT', scope: 'DOCUMENT', status: 'DECLINED', documentId: 'd1',
    requestedLevel: null, reason: 'Court bundle', requestedAt: '2026-12-07T10:00:00Z', decidedAt: '2026-12-08T09:00:00Z',
    expiresAt: '2026-12-14T10:00:00Z', usedAt: null, primaryIdentifier: '300000000003', ...over })
  it('in the notice line, with the reason when one was kept', () => {
    expect(noticeLine(mine({ declineReason: 'Court date moved' }))).toBe('Print on 300000000003 declined: “Court date moved”')
    expect(noticeLine(mine({ declineReason: null }))).toBe('Print on 300000000003 declined')
  })
  it('on their own request in the viewer, only when declined', () => {
    expect(renderToStaticMarkup(<ul><RequestItem r={mine({ declineReason: 'Court date moved' })} word="contract" /></ul>)).toContain('Declined: “Court date moved”')
    expect(renderToStaticMarkup(<ul><RequestItem r={mine({ status: 'APPROVED', declineReason: 'Court date moved' })} word="contract" /></ul>)).not.toContain('Court date moved')
  })
})
