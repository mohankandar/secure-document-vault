// Task 0115: the Quarantine page's pieces, drawn without a browser: tiles and groups, a row, the incident panel's body,
// the request-release and release dialogs, the exposure report and the filter count.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ExposureReport, QuarantineIncident, QuarantineIncidentSummary, QuarantinedDocument } from './liveApi'
import type { SummaryState } from './quarantineRules'
import { FilterCount, IncidentList, IncidentRow } from './Quarantine'
import { AskReleaseDialog, IncidentBody, ReleaseDialog, type IncidentActions } from './QuarantinePanel'
import { ExposureBody } from './QuarantineExposure'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()
const noop = () => undefined
const summary = (id: string, o: Partial<QuarantineIncidentSummary> = {}): QuarantineIncidentSummary => ({
  incidentId: id, name: 'Incident ' + id, scope: 'DOCUMENT', status: 'OPEN', createdByName: 'Sam Lee', createdAt: '2026-12-06T09:00:00Z', closedAt: null, documentsInForce: 14,
  releaseRequested: false, preparing: false, preparedCount: 0, expectedCount: null, releasing: false, documentCount: 14, releasedCount: 0, ...o,
})
const doc = (id: string, o: Partial<QuarantinedDocument> = {}): QuarantinedDocument => ({
  quarantineId: 'q-' + id, documentId: id, primaryIdentifierLabel: 'Contract number', primaryIdentifier: id, level: 'CONFIDENTIAL', receivedAt: '2026-12-04T10:00:00Z', pageCount: 3,
  quarantinedByName: 'Sam Lee', quarantinedAt: '2026-12-06T10:00:00Z', inForce: true, releasedByName: null, releasedAt: null, ...o,
})
const incident = (o: Partial<QuarantineIncident> = {}): QuarantineIncident => ({
  incidentId: 'i1', name: 'Wrong branch upload', reason: 'Branch upload mapped to the wrong customer list', scope: 'DOCUMENT', status: 'OPEN', createdByName: 'Sam Lee',
  createdAt: '2026-12-06T09:00:00Z', closedAt: null, documentsInForce: 2, documentCount: 2, hiddenCount: 0, pendingRequestId: null, pendingRequestedByName: null, pendingExpiresAt: null,
  preparing: false, preparedCount: 0, expectedCount: null, listLimit: 100, releasing: false, releasedCount: 0, next: null, singleReleases: null,
  documents: [doc('300000000112'), doc('300000000118', { level: 'STANDARD', pageCount: 1, inForce: false, releasedByName: 'Dana Ortiz', releasedAt: '2026-12-07T10:00:00Z' })], ...o,
})
const actions: IncidentActions = { onExposure: noop, onAsk: noop, onOpen: noop, onRelease: noop, onFirstPage: noop, onNextPage: noop }
const body = (i: QuarantineIncident, o: { canViewPdf?: boolean; first?: number; problem?: string | null } = {}) =>
  renderToStaticMarkup(<IncidentBody incident={i} first={o.first ?? 1} canViewPdf={o.canViewPdf ?? true} busy={false} problem={o.problem ?? null} actions={actions} />)
const SUMMARY: SummaryState = { documentsHeld: 214, openIncidents: 2, releaseRequested: 1, releasedLast30Days: 1 }
const list = (items: QuarantineIncidentSummary[], next: string | null = null, tile: Parameters<typeof IncidentList>[0]['tile'] = null, summary: SummaryState = SUMMARY) =>
  renderToStaticMarkup(<IncidentList list={{ items, next }} summary={summary} pages={[]} tile={tile} byFilter openId={null} onTile={noop} onPage={noop} onOpen={noop} now={NOW} />)

describe('the list', () => {
  it('shows the four tiles, the Open group and the Released group folded', () => {
    const html = list([summary('a', { releaseRequested: true }), summary('b'), summary('c', { status: 'RELEASED', documentsInForce: 0, closedAt: '2026-12-07T10:00:00Z' })])
    expect(html).toContain('aria-label="Quarantine at a glance"')
    for (const t of ['Documents held now', 'Open incidents', 'Release requested', 'Released, last 30 days']) expect(html).toContain(t)
    expect(html).toContain('<b>214</b><span>Documents held now</span>') // the server's summary, not the rows loaded (28)
    expect(html).toContain('aria-label="Open incidents"')
    expect(html).toContain('Incident a')
    expect(html).toMatch(/aria-expanded="false"[^>]*>.*Released/)
    expect(html).not.toContain('Incident c') // folded: the history isn't drawn until opened
  })

  it('shows the server’s exact counts even when more pages follow (task 0118, Q-13)', () => {
    const html = list(Array.from({ length: 50 }, (_, n) => summary('o' + n)), 'cursor', null,
      { documentsHeld: 2100, openIncidents: 150, releaseRequested: 4, releasedLast30Days: 9 })
    expect(html).toContain('<b>150</b><span>Open incidents</span>')
    expect(html).toContain('<b>2,100</b><span>Documents held now</span>')
    expect(html).not.toContain('<b>50+</b>') // the tiles; the Open group still counts this page's rows ("50+")
    expect(html).toContain('>Next page<')
  })

  it('says the tiles are loading, or didn’t load, and never guesses a number from the rows', () => {
    const rows = [summary('a'), summary('b')]
    const loading = list(rows, null, null, 'loading')
    expect(loading).toContain('title="Counting…"')
    expect(loading).toContain('<b>…</b><span>Open incidents</span>')
    expect(loading).not.toContain('<b>2</b><span>Open incidents</span>')
    const failed = list(rows, null, null, 'failed')
    expect(failed).toContain('<b>—</b><span>Documents held now</span>')
    expect(failed).not.toContain('<b>28</b>')
    expect(failed).toContain('Incident a') // the list itself still shows
  })

  it('the Released tile opens the history', () => {
    const html = list([summary('a'), summary('c', { status: 'RELEASED', documentsInForce: 0, closedAt: '2026-12-07T10:00:00Z' })], null, 'released')
    expect(html).toContain('aria-label="Released incidents"')
    expect(html).toContain('Incident c')
    expect(html).not.toContain('aria-label="Open incidents"')
  })

  it('says when nothing is open', () => {
    expect(list([])).toContain('No open incident you can review.')
  })
})

describe('a row', () => {
  it('is one plain button: name, documents · how · who, date, status, ›', () => {
    const html = renderToStaticMarkup(<IncidentRow i={summary('a', { name: 'Wrong branch upload', releaseRequested: true })} current onOpen={noop} now={NOW} />)
    expect(html).toContain('<b class="qa-name">Wrong branch upload</b>')
    expect(html).toContain('14 documents · chosen documents · Sam Lee')
    expect(html).toContain('6 Dec')
    expect(html).toContain('Release requested')
    expect(html).toContain('aria-current="true"')
    expect(html.match(/<button/g)?.length).toBe(1)
  })
})

describe('the incident panel', () => {
  it('shows the summary, the facts, Exposure report and Request release of whole incident', () => {
    const html = body(incident())
    expect(html).toContain('aria-label="Incident Wrong branch upload"')
    expect(html).toContain('>Exposure report<')
    expect(html).toContain('>Request release of whole incident<')
    expect(html).toContain('Chosen documents')
    expect(html).toContain('2 documents of 2')
    expect(html).toContain('Branch upload mapped to the wrong customer list')
  })

  it('lists the documents to review with Open and Release…, and today’s one-by-one count from the server (task 0118)', () => {
    const html = body(incident({ singleReleasesToday: 3 }))
    expect(html).toContain('aria-label="Quarantined documents"')
    expect(html).toContain('aria-label="Open 300000000112"')
    expect(html).toContain('aria-label="Release 300000000112"')
    expect(html).not.toContain('aria-label="Release 300000000118"') // already released
    expect(html).toContain('Released by Dana Ortiz')
    expect(html).toContain('Releases one by one today: 3 of 25')
    // Without the server's count (an older answer), only the limit: never a guessed n.
    const without = body(incident())
    expect(without).toContain('Releases one by one: up to 25 a day')
    expect(without).not.toMatch(/\d+ of 25/)
  })

  it('opens nothing without VIEW_PDF', () => {
    expect(body(incident(), { canViewPdf: false })).not.toContain('aria-label="Open 300000000112"')
  })

  it('keeps the banners: declined (to the asker), requested (under For you), not shown, preparing, releasing', () => {
    const html = body(incident({
      declinedRelease: { declinedByName: 'Priya Shah', declinedAt: null, reason: 'Exposure not reviewed yet' },
      pendingRequestId: 'r1', pendingRequestedByName: 'Dana Ortiz', hiddenCount: 1,
    }))
    expect(html).toContain('Release declined:')
    expect(html).toContain('Priya Shah declined your request to release the whole incident: “Exposure not reviewed yet”')
    expect(html).toContain('A Business admin decides it under For you')
    expect(html).toContain('1 document not shown:')
    expect(html).not.toContain('>Request release of whole incident<') // a request waits, and a document is hidden
    const working = body(incident({ scope: 'FILTER', preparing: true, expectedCount: 1000, preparedCount: 400 }))
    expect(working).toContain('Being prepared:')
    expect(working).toContain('400 of 1,000 done')
    expect(body(incident({ releasing: true, releasedCount: 1 }))).toContain('Being released:')
  })

  it('pages the documents, and shows the creator what was released one by one', () => {
    const html = body(incident({ next: 'n1', singleReleases: [{ releasedByName: 'Dana Ortiz', releasedAt: '2026-12-07T10:00:00Z', primaryIdentifier: '300000000118' }] }), { first: 101 })
    expect(html).toContain('>First page<')
    expect(html).toContain('>Next 100<')
    expect(html).toContain('aria-label="Released one by one"')
    expect(html).toContain('Shown to you because you started this incident')
  })

  it('shows a refusal in Vero’s words', () => {
    expect(body(incident(), { problem: 'You released 25 documents of this incident in the last day. Ask for the release of the whole incident.' })).toContain('Not done')
  })
})

describe('the dialogs', () => {
  it('request release: reason, who decides, what the admin sees', () => {
    const html = renderToStaticMarkup(<AskReleaseDialog incident={{ name: 'Wrong branch upload', documentsInForce: 14 }} busy={false} onCancel={noop} onSend={noop} />)
    expect(html).toContain('Request release of the whole incident')
    expect(html).toContain('14 documents in “Wrong branch upload” would be released at once, after a Business admin approves.')
    expect(html).toContain('Why it can be released')
    expect(html).toContain('maxLength="500"')
    expect(html).toContain('not your reason. Someone else must decide it.')
    expect(html).toMatch(/disabled=""[^>]*>Send request</) // no reason yet
  })
  it('release one document', () => {
    const html = renderToStaticMarkup(<ReleaseDialog doc={doc('300000000112')} busy={false} onCancel={noop} onRelease={noop} />)
    expect(html).toContain('Release this document?')
    expect(html).toContain('300000000112</span>, 3 pages')
    expect(html).toContain('The release is recorded in the audit.')
  })
})

describe('the exposure report', () => {
  const report: ExposureReport = {
    incidentId: 'i1', name: 'Wrong branch upload', status: 'OPEN', createdAt: '2026-12-06T09:00:00Z', standard: 9, confidential: 5, highlyConfidential: 0, hiddenCount: 1, documentCount: 14, next: 'n', listLimit: 100,
    documents: [
      { documentId: 'd1', primaryIdentifierLabel: 'Contract number', primaryIdentifier: '300000000112', level: 'CONFIDENTIAL', receivedAt: '2026-12-04T10:00:00Z', pageCount: 3, quarantinedAt: '2026-12-06T10:00:00Z', inForce: true,
        exposure: [{ what: 'Opened', person: 'Maya Reyes', at: '2026-12-05T10:12:00Z' }] },
      { documentId: 'd2', primaryIdentifierLabel: 'Contract number', primaryIdentifier: '300000000118', level: 'STANDARD', receivedAt: null, pageCount: 1, quarantinedAt: '2026-12-06T10:00:00Z', inForce: false, exposure: [] },
    ],
  } as ExposureReport
  it('tiles by level, per document who opened it, the page note and the export note', () => {
    const html = renderToStaticMarkup(<ExposureBody report={report} first={1} note={{ ok: true, text: 'The file is saved. The export is recorded in the audit. Reference r1.' }} />)
    expect(html).toContain('aria-label="Documents by level"')
    expect(html).toContain('<span>Highly Confidential</span><b>0</b>')
    expect(html).toContain('<b>Opened</b> · Maya Reyes')
    expect(html).toContain('Nobody opened, printed or downloaded it before.')
    expect(html).toContain('1 document at a level you can&#x27;t open is counted but not listed.')
    expect(html).toContain('Documents 1 to 2 of 14. Export CSV has every one.')
    expect(html).toContain('role="status"')
  })
})

describe('the filter count comes first', () => {
  it('says why it can’t count yet, then the count with Select all', () => {
    expect(renderToStaticMarkup(<FilterCount notYet="Choose both received dates." counting={false} countProblem={null} count={null} all={false} onAll={noop} />)).toContain('Choose both received dates.')
    const html = renderToStaticMarkup(<FilterCount notYet={null} counting={false} countProblem={null} count={{ count: 212 }} all={false} onAll={noop} />)
    expect(html).toContain('212 documents match')
    expect(html).toContain('Select all 212 matching documents')
    expect(html).toContain('You won&#x27;t see their titles or contents here')
    expect(renderToStaticMarkup(<FilterCount notYet={null} counting={false} countProblem={null} count={{ count: 0 }} all={false} onAll={noop} />)).toContain('No document matches this filter')
  })
})

describe('task 0131 (#8): the incident panel keeps the server\'s order', () => {
  it('does not re-sort a page by received date', () => {
    const html = body(incident({ documents: [doc('300000000201', { receivedAt: '2026-12-05T10:00:00Z' }), doc('300000000202', { receivedAt: '2026-11-01T10:00:00Z' })] }))
    expect(html.indexOf('300000000201')).toBeLessThan(html.indexOf('300000000202'))
  })
})

