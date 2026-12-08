import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Doc, RecordItem } from './model'
import { ViewerRail, type RailProps } from './ViewerRail'
import { ItLookDialog } from './ItLook'

// Task 0113: the viewer's rail (long record, long PDF, thumbnail marks) and the "Let IT look" dialog, drawn without a browser.
const doc = (i: number, o: Partial<Doc> = {}): Doc => ({ id: `d${i}`, filename: `document-${i}.pdf`, kind: `document-${i}.pdf`, pages: 3, ingestedAt: '2026-12-03T10:00:00Z', expiresAt: '', submissionId: 's', level: 'CONFIDENTIAL', ...o })
const record = (n: number): RecordItem => ({ ref: 'r1', sourceId: 'src', identifiers: [{ label: 'Contract number', value: '300000000006' }], metadata: [], title: 'Sam Turner', updatedAt: '', incomplete: null, docs: Array.from({ length: n }, (_, i) => doc(i + 1)) })
const rail = (o: Partial<RailProps> = {}): RailProps => {
  const r = o.record ?? record(3)
  return { record: r, recIndex: 0, recCount: 3, recordLoading: false, onRecord: () => undefined, doc: r.docs[0], onDoc: () => undefined, pageTotal: 12, page: 1,
    onOpenPage: () => undefined, previews: {}, previewsFailed: false, ready: true, needPreview: () => undefined, thumbKey: 'k', drafts: [], ...o }
}
const count = (html: string, needle: string) => html.split(needle).length - 1

describe('the viewer rail', () => {
  it('a short record lists every document, the current one marked', () => {
    const html = renderToStaticMarkup(<ViewerRail {...rail()} />)
    expect(html).toContain('Record 1 of 3')
    expect(html).toContain('Documents · 3')
    expect(count(html, 'class="vw-thumb"')).toBe(3)
    expect(html).toContain('aria-current="true"')
    expect(html).not.toContain('All 3 documents')
  })
  it('a long record (60+) shows the current document and "All N documents"', () => {
    const html = renderToStaticMarkup(<ViewerRail {...rail({ record: record(64) })} />)
    expect(html).toContain('All 64 documents')
    expect(html).toContain('Document 1 of 64')
    expect(count(html, 'class="vw-thumb"')).toBe(1)
  })
  it('a short PDF draws every page thumbnail, numbered, the current one outlined', () => {
    const html = renderToStaticMarkup(<ViewerRail {...rail({ page: 4 })} />)
    expect(count(html, 'class="vw-pagethumb"')).toBe(12)
    expect(html).toContain('aria-current="true" aria-label="Page 4"')
  })
  it('a long PDF (100+ pages) draws only the thumbnails near the top of the rail', () => {
    const html = renderToStaticMarkup(<ViewerRail {...rail({ pageTotal: 240 })} />)
    expect(html).toContain('Pages · 240')
    const drawn = count(html, 'class="vw-pagethumb"')
    expect(drawn).toBeGreaterThan(0)
    expect(drawn).toBeLessThan(30)
  })
  it('marks Find matches and drafted redactions on their thumbnails', () => {
    const html = renderToStaticMarkup(<ViewerRail {...rail({ found: [{ pageNumber: 2, matchCount: 3 }], drafts: [{ page: 5, x: 1, y: 1, w: 5, h: 5 }] })} />)
    expect(html).toContain('aria-label="Page 2, 3 matches"')
    expect(html).toContain('<b class="vw-tmark-find" aria-hidden="true">3</b>')
    expect(html).toContain('aria-label="Page 5, marked for redaction"')
    expect(html).toContain('Matches on 1 page')
  })
  it('has the ⇤ fold only when it sits beside the pages', () => {
    expect(renderToStaticMarkup(<ViewerRail {...rail()} />)).not.toContain('Hide document list')
    expect(renderToStaticMarkup(<ViewerRail {...rail({ onFold: () => undefined })} />)).toContain('Hide document list')
  })
})

describe('the "Let IT look" dialog', () => {
  it('asks who in IT, a ticket or reason (counted) and 15 / 30 / 60 minutes, 30 chosen; Let IT look waits for the form', () => {
    const r = record(1)
    const html = renderToStaticMarkup(<ItLookDialog doc={r.docs[0]} record={r} onClose={() => undefined} onGranted={() => undefined} />)
    expect(html).toContain('Let IT look at this document')
    expect(html).toContain('IT can open this one document for a short time to fix a problem.')
    expect(html).toContain('Who in IT')
    expect(html).toContain('Ticket or reason')
    expect(html).toContain('0/200')
    expect(html).toContain('<option value="30" selected="">30 minutes</option>')
    expect(html).toContain('15 minutes')
    expect(html).toContain('60 minutes')
    expect(html).toContain('Never for Highly Confidential documents.')
    expect(html).toMatch(/<button type="button" class="v-btn primary" disabled="">Let IT look<\/button>/)
  })
})
