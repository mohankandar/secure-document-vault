import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RecordSummary } from '../api'
import type { Source } from './model'
import { NeedsAttention, RecentlyViewed } from './RecordsStart'
import { ResultsHead, ResultsPager, resultColumns } from './RecordsResults'
import { GreyedAction, MatchMark } from './recordMarks'

// Task 0112: pieces of the Records page, drawn without a browser.
const summary = (over: Partial<RecordSummary>): RecordSummary => ({
  recordRef: 'r1', title: 'Sam Reyes', identifiers: [{ fieldKey: 'contract', displayLabel: 'Contract number', value: '300000000006', businessIdentifier: true }],
  metadataPreview: [], submissionCount: 1, availableDocumentCount: 3, latestSubmissionAt: '2026-12-01T10:00:00Z', incomplete: false, ...over,
})
const noop = () => undefined

describe('Records start state (task 0112)', () => {
  it('a Recently viewed row opens the record, and offers Open documents only when a document can be opened', () => {
    const html = renderToStaticMarkup(<RecentlyViewed recent={[
      { sourceId: 's', record: summary({}), lastOpenedAt: '2026-12-01T10:00:00Z' },
      { sourceId: 's', record: summary({ recordRef: 'r2', availableDocumentCount: 0, restrictedLevel: 'HIGHLY_CONFIDENTIAL' }), lastOpenedAt: '2026-12-01T10:00:00Z' },
    ]} error="" sources={[]} onOpen={noop} onOpenDocs={noop} />)
    expect(html).toContain('Recently viewed')
    expect(html).toContain('Only you see this list')
    expect(html.match(/>Open documents</g)).toHaveLength(1)
    expect(html).toContain('aria-label="Holds Highly Confidential documents you can&#x27;t open"')
  })

  it('Recently viewed: empty and unavailable', () => {
    expect(renderToStaticMarkup(<RecentlyViewed recent={[]} error="" sources={[]} onOpen={noop} onOpenDocs={noop} />)).toContain('Records you open will show here.')
    expect(renderToStaticMarkup(<RecentlyViewed recent={null} error="It failed." sources={[]} onOpen={noop} onOpenDocs={noop} />)).toContain('Recently viewed is unavailable')
  })

  it('Needs attention says how many documents arrived, with Show all; empty says so', () => {
    const html = renderToStaticMarkup(<NeedsAttention attention={[{ sourceId: 's', record: summary({ incomplete: true, incompleteExpectedCount: 2, incompleteReceivedCount: 1 }) }]} error="" sourceName={() => 'Loan Origination'} onOpen={noop} onShowAll={noop} />)
    expect(html).toContain('Only 1 of 2 documents have arrived. The rest are still coming from Loan Origination.')
    expect(html).toContain('Show all')
    expect(renderToStaticMarkup(<NeedsAttention attention={[]} error="" sourceName={() => ''} onOpen={noop} onShowAll={noop} />)).toContain('Nothing needs attention.')
  })

  it('no Ask card on the page any more', () => {
    const html = renderToStaticMarkup(<><RecentlyViewed recent={[]} error="" sources={[]} onOpen={noop} onOpenDocs={noop} /><NeedsAttention attention={[]} error="" sourceName={() => ''} onOpen={noop} onShowAll={noop} /></>)
    expect(html).not.toMatch(/Ask /)
  })
})

describe('Records results (task 0112)', () => {
  it('the count line names where the text matched; Sort offers best match only for a search everywhere', () => {
    const html = renderToStaticMarkup(<ResultsHead count={3} hasMore={false} sourceName="Loan Origination" matched={[[{ fieldKey: 'co', displayLabel: 'Co-borrower', value: 'Lena Turner' }], [{ fieldKey: 'agent', displayLabel: 'Closing agent', value: 'Turner &amp; Ross' }]]}
      sort="best" onSort={noop} anywhere onExpandAll={noop} allOpen={false} />)
    expect(html).toContain('<b>3 records</b>')
    expect(html).toContain('in Loan Origination · matched in Co-borrower and Closing agent')
    expect(html).toContain('Best match')
    expect(html).toContain('Expand all documents')
    const plain = renderToStaticMarkup(<ResultsHead count={25} hasMore sourceName="X" matched={[]} sort="updated" onSort={noop} anywhere={false} onExpandAll={noop} allOpen />)
    expect(plain).toContain('25+ records')
    expect(plain).not.toContain('Best match')
    expect(plain).toContain('Hide all documents')
  })

  it('the pager keeps the limit sentence and Previous / Next', () => {
    const one = renderToStaticMarkup(<ResultsPager page={1} shown={3} hasMore={false} onPage={noop} />)
    expect(one).toContain('Up to 25 records per page · you only see records your role allows')
    expect(one).toContain('1–3 of 3')
    expect(one).not.toContain('Next')
    const more = renderToStaticMarkup(<ResultsPager page={2} shown={25} hasMore onPage={noop} />)
    expect(more).toContain('26–50 · more on the next page')
    expect(more).toContain('Previous')
  })

  it('columns: the number, the title, then the source’s own fields in its order', () => {
    const source: Source = { id: 's', key: 's', name: 'S', status: 'ACTIVE', hasRecords: true, lastDeliveredAt: null, fields: [
      { key: 'contract', label: 'Contract number', type: 'STRING', identifier: true, searchable: true, mode: 'EXACT', normalization: 'DIGITS_ONLY' },
      { key: 'borrower', label: 'Borrower', type: 'STRING', identifier: false, searchable: true, mode: 'EXACT', normalization: 'NONE' },
      { key: 'type', label: 'Loan type', type: 'STRING', identifier: false, searchable: true, mode: 'EXACT', normalization: 'NONE' },
      { key: 'closing', label: 'Closing date', type: 'DATE', identifier: false, searchable: true, mode: 'EXACT', normalization: 'NONE' },
    ] }
    const row = { title: 'Sam Reyes', identifiers: [{ label: 'Contract number', value: '1' }], preview: [{ label: 'Closing date', value: '2026-11-14' }, { label: 'Borrower', value: 'Sam Reyes' }, { label: 'Loan type', value: 'Auto' }], docs: 1, incomplete: false, expected: 0, received: 0, matched: [] }
    const cols = resultColumns([row], source)
    expect(cols.numberLabel).toBe('Contract number')
    expect(cols.titleHead).toBe('Borrower')
    expect(cols.extra).toEqual([{ label: 'Loan type', date: false }, { label: 'Closing date', date: true }])
  })
})

describe('read-only actions and marks (task 0112)', () => {
  it('a greyed action stays focusable, says it is unavailable and why', () => {
    const html = renderToStaticMarkup(<GreyedAction icon={null} label="Download" />)
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('title="Ask a Document steward"')
    expect(html).toContain('aria-label="Download. Ask a Document steward"')
    expect(html).not.toContain(' disabled=""')
  })

  it('marks the typed part', () => {
    expect(renderToStaticMarkup(<MatchMark text="Lena Turner" needle="turn" />)).toBe('<span>Lena </span><mark class="qs-mark">Turn</mark><span>er</span>')
  })
})
