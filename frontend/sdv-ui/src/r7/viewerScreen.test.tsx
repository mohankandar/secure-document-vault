import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RecordItem } from './model'

// Task 0113: the whole viewer drawn once without a browser (no session: the fewest actions), to prove the three panels,
// the toolbar's Reading view and the floating page and zoom bar are there when it opens. A minimal window stands in for
// the browser (the store reads the address, the theme and the screen width).
// Task 0120 item 5: the stand-in screen has a width (1440 unless a test sets it); min-width queries answer from it.
let width = 1440
const mm = (q: string) => {
  const min = /min-width:\s*(\d+)px/.exec(q)
  return { matches: min ? width >= Number(min[1]) : true, addEventListener: () => undefined, removeEventListener: () => undefined }
}
vi.stubGlobal('window', { location: { hash: '#/workspace/search', pathname: '/' }, history: { replaceState: () => undefined }, localStorage: { getItem: () => null, setItem: () => undefined }, matchMedia: mm, addEventListener: () => undefined, removeEventListener: () => undefined })

const record: RecordItem = { ref: 'r1', sourceId: 'src', identifiers: [{ label: 'Contract number', value: '300000000006' }], metadata: [], title: 'Sam Turner', updatedAt: '', incomplete: null,
  docs: [{ id: 'd1', filename: 'loan-agreement.pdf', kind: 'loan-agreement.pdf', pages: 12, ingestedAt: '2026-12-03T10:00:00Z', expiresAt: '', submissionId: 's', level: 'CONFIDENTIAL' }] }

describe('the viewer as it opens', () => {
  it('shows the toolbar, the rail, the pages with the floating bar and the details', async () => {
    const { StoreProvider } = await import('./store')
    const { Viewer } = await import('./Viewer')
    const html = renderToStaticMarkup(<StoreProvider><Viewer record={record} results={[record]} docId="d1" onClose={() => undefined} backLabel="Records" /></StoreProvider>)
    expect(html).toContain('aria-label="Back to records"')
    expect(html).toContain('Loan agreement · Sam Turner')
    expect(html).toContain('aria-label="Reading view"')
    expect(html).toContain('aria-label="Record documents"')
    expect(html).toContain('Hide document list')
    expect(html).toContain('aria-label="Page and zoom"')
    expect(html).toContain('<option value="width" selected="">Fit width')
    expect(html).toContain('class="vw-panel"')
    expect(html).toContain('Hide details')
    expect(html).toContain('aria-label="Page 1 of 12"')
    expect(html).not.toContain('Let IT look') // not opened yet (no viewing): never offered before the document opens
  })

  it('task 0120 item 5: from 1024 px wide the details panel opens beside the pages (iPad landscape, 1180 px, included)', async () => {
    const { StoreProvider } = await import('./store')
    const { Viewer } = await import('./Viewer')
    const draw = () => renderToStaticMarkup(<StoreProvider><Viewer record={record} results={[record]} docId="d1" onClose={() => undefined} backLabel="Records" /></StoreProvider>)
    try {
      for (const w of [1024, 1180]) {
        width = w
        const html = draw()
        expect(html, `${w}`).toContain('class="vw-panel"')
        expect(html, `${w}`).toContain('Hide details')
        expect(html, `${w}`).not.toContain('vw-panel-toggle')
      }
      // Below 1024 px: closed, with its labelled Details button (named for readers as well).
      for (const w of [1023, 820]) {
        width = w
        const html = draw()
        expect(html, `${w}`).not.toContain('class="vw-panel"')
        expect(html, `${w}`).toMatch(/class="v-btn sm quiet vw-panel-toggle" aria-pressed="false" aria-label="Details \(document information\)">[\s\S]*?<span class="vw-label">Details<\/span><\/button>/)
      }
    } finally { width = 1440 }
  })

  it('IT\'s look shows the banner (who, why, time left, Done) and pages only: no download, print, redact, level, comments or tags', async () => {
    const { StoreProvider } = await import('./store')
    const { ItLookViewer } = await import('./ItLook')
    const soon = new Date(Date.now() + 22 * 60_000 + 14_500).toISOString()
    const look = { grantId: 'g1', documentId: 'd1', grantedBy: 'dana', grantedByName: 'Dana Cole', grantedTo: 'jordan', reason: 'INC-20431', minutes: 30, grantedAt: new Date().toISOString(), expiresAt: soon, firstOpenedAt: null, endedAt: null, endReason: null, open: true }
    const html = renderToStaticMarkup(<StoreProvider><ItLookViewer look={look} onClose={() => undefined} /></StoreProvider>)
    expect(html).toContain('Looking')
    expect(html).toContain('Dana Cole let you look at a document for INC-20431. View only.')
    expect(html).toMatch(/22:1[45] left/)
    expect(html).toContain('>Done<')
    expect(html).toContain('Technical view')
    expect(html).toContain('aria-label="Page and zoom"')
    for (const word of ['Download', 'Print', 'Redact', 'Level', 'Comments', 'Tags', 'Find']) expect(html).not.toContain(`>${word}<`)
  })
})
