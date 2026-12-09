import { describe, expect, it } from 'vitest'
import {
  LONG_PDF, PAGE_BASE_WIDTH, READING_CAP, STAGE_END_ROOM, STAGE_SIDE_ROOM, ZOOM_KEY, clampPage, docKind, filterDocs, keepZoom, parseZoom, readZoom,
  renderScale, scrollToThumb, sheetWidth, stepZoom, thumbColumns, thumbMarks, thumbWindow, typingIn, withNewComment, zoomChoice, zoomPercent,
} from './viewerRules'

// Task 0113: the viewer's page size, zoom, remembered zoom, thumbnail window, document filter and thumbnail marks.
describe('page size', () => {
  it('Fit width fills the reading area but never passes the reading cap', () => {
    expect(sheetWidth('width', { w: 700, h: 900 })).toBe(700 - STAGE_SIDE_ROOM)
    expect(sheetWidth('width', { w: 2000, h: 900 })).toBe(READING_CAP)
  })
  it('Fit page shows the whole page height', () => {
    const w = sheetWidth('page', { w: 2000, h: 900 })
    expect(Math.round(w * 11 / 8.5)).toBeLessThanOrEqual(900 - STAGE_END_ROOM + 1)
    expect(sheetWidth('page', { w: 400, h: 2000 })).toBe(400 - STAGE_SIDE_ROOM)
  })
  it('a number is that share of a letter page, within 50–250 %', () => {
    expect(sheetWidth(1, { w: 300, h: 300 })).toBe(PAGE_BASE_WIDTH)
    expect(sheetWidth(9, { w: 300, h: 300 })).toBe(PAGE_BASE_WIDTH * 2.5)
    expect(sheetWidth(0.1, { w: 300, h: 300 })).toBe(PAGE_BASE_WIDTH * 0.5)
    expect(zoomPercent(PAGE_BASE_WIDTH * 1.25)).toBe(125)
  })
})

describe('zoom steps', () => {
  it('goes to the next 25 % step, from any width', () => {
    expect(stepZoom(PAGE_BASE_WIDTH, 1)).toBe(1.25)
    expect(stepZoom(PAGE_BASE_WIDTH, -1)).toBe(0.75)
    expect(stepZoom(PAGE_BASE_WIDTH * 1.1, 1)).toBe(1.25)
    expect(stepZoom(PAGE_BASE_WIDTH * 1.1, -1)).toBe(1)
  })
  it('stays within 50–250 %', () => {
    expect(stepZoom(PAGE_BASE_WIDTH * 2.5, 1)).toBe(2.5)
    expect(stepZoom(PAGE_BASE_WIDTH * 0.5, -1)).toBe(0.5)
  })
  it('the server draws at the next step up, never below 0.5 or above 2.5', () => {
    expect(renderScale(PAGE_BASE_WIDTH)).toBe(1)
    expect(renderScale(PAGE_BASE_WIDTH * 1.01)).toBe(1.25)
    expect(renderScale(100)).toBe(0.5)
    expect(renderScale(PAGE_BASE_WIDTH * 4)).toBe(2.5)
  })
  it('the select shows a step', () => {
    expect(zoomChoice('width')).toBe('width')
    expect(zoomChoice(1.1)).toBe('1')
    expect(zoomChoice(3)).toBe('2.5')
  })
})

describe('the remembered zoom', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, m } }
  it('keeps the last zoom under a vero. key and reads it back', () => {
    const s = memory()
    expect(ZOOM_KEY.startsWith('vero.')).toBe(true)
    expect(readZoom(s)).toBe('width')
    keepZoom(1.5, s); expect(readZoom(s)).toBe(1.5)
    keepZoom('page', s); expect(readZoom(s)).toBe('page')
  })
  it('anything unknown opens at Fit width', () => {
    for (const v of [null, '', 'huge', '3', '0.6', 'NaN']) expect(parseZoom(v)).toBe('width')
  })
  it('a storage that fails leaves the default', () => {
    expect(readZoom({ getItem: () => { throw new Error('blocked') }, setItem: () => undefined })).toBe('width')
    expect(() => keepZoom(1, { getItem: () => null, setItem: () => { throw new Error('full') } })).not.toThrow()
  })
  it('a page number stays within the document', () => {
    expect(clampPage(0, 12)).toBe(1)
    expect(clampPage(40, 12)).toBe(12)
    expect(clampPage(Number.NaN, 12)).toBe(1)
  })
})

describe('thumbnails of a long PDF', () => {
  it('a short document draws every thumbnail', () => {
    expect(thumbWindow({ count: 12, columns: 2, rowHeight: 100, scrollTop: 500, viewport: 300 })).toEqual({ first: 1, last: 12, padTop: 0, padBottom: 0 })
  })
  it('a long one draws only the rows near what shows, and keeps the rest as space', () => {
    const w = thumbWindow({ count: 120, columns: 2, rowHeight: 100, scrollTop: 1000, viewport: 300, overscan: 1 })
    expect(w.first).toBe(19) // row 9 (one above row 10)
    expect(w.last).toBe(28) // rows 9 to 13
    expect(w.padTop).toBe(900)
    expect(w.padTop + (w.last - w.first + 1) / 2 * 100 + w.padBottom).toBe(60 * 100)
  })
  it('at the top and at the end it stays inside the document', () => {
    expect(thumbWindow({ count: LONG_PDF, columns: 2, rowHeight: 100, scrollTop: 0, viewport: 300 }).first).toBe(1)
    const end = thumbWindow({ count: 101, columns: 2, rowHeight: 100, scrollTop: 99999, viewport: 300 })
    expect(end.last).toBe(101)
    expect(end.padBottom).toBe(0)
  })
  it('columns fit the rail, at least one', () => {
    expect(thumbColumns(232)).toBe(2)
    expect(thumbColumns(40)).toBe(1)
  })
  it('scrolls the rail only when the current page is out of sight', () => {
    expect(scrollToThumb(1, { columns: 2, rowHeight: 100, scrollTop: 0, viewport: 300 })).toBeNull()
    expect(scrollToThumb(21, { columns: 2, rowHeight: 100, scrollTop: 0, viewport: 300 })).toBe(900)
  })
  it('marks Find matches and drafted redactions on their page', () => {
    const found = [{ pageNumber: 2, matchCount: 3 }]
    expect(thumbMarks(2, found, [])).toEqual({ matches: 3, redaction: false })
    expect(thumbMarks(1, found, [{ page: 1, x: 0, y: 0, w: 5, h: 5 }])).toEqual({ matches: 0, redaction: true })
    expect(thumbMarks(1, undefined, [])).toEqual({ matches: 0, redaction: false })
  })
})

describe('documents of a long record', () => {
  const docs = [
    { filename: 'loan-agreement.pdf', pages: 12, ingestedAt: '2026-12-03T10:00:00Z' },
    { filename: 'payslip-oct.pdf', pages: 2, ingestedAt: '2026-11-20T10:00:00Z' },
    { filename: 'borrower-id.pdf', pages: 1, ingestedAt: '2026-11-20T10:00:00Z' },
  ]
  it('names a document from its file', () => {
    expect(docKind('borrower-id.pdf')).toBe('Borrower ID')
    expect(docKind('loan_agreement.PDF')).toBe('Loan agreement')
  })
  it('filters by name, date or page count; every word must match', () => {
    expect(filterDocs(docs, '').length).toBe(3)
    expect(filterDocs(docs, 'loan').map((d) => d.filename)).toEqual(['loan-agreement.pdf'])
    expect(filterDocs(docs, '20 Nov').length).toBe(2)
    expect(filterDocs(docs, '12 pages').length).toBe(1)
    expect(filterDocs(docs, 'ID nov').map((d) => d.filename)).toEqual(['borrower-id.pdf'])
    expect(filterDocs(docs, 'nothing-like-this')).toEqual([])
  })
})

describe('keys while typing', () => {
  it('F does nothing while a field has the focus', () => {
    expect(typingIn({ tagName: 'INPUT' } as unknown as Element)).toBe(true)
    expect(typingIn({ tagName: 'TEXTAREA' } as unknown as Element)).toBe(true)
    expect(typingIn({ tagName: 'DIV', isContentEditable: true } as unknown as Element)).toBe(true)
    expect(typingIn({ tagName: 'BUTTON' } as unknown as Element)).toBe(false)
    expect(typingIn(null)).toBe(false)
  })
})

describe('withNewComment (task 0131, #12)', () => {
  it('puts the new comment first, as the server lists them (newest first)', () => {
    expect(withNewComment(['yesterday', 'last week'], 'now')).toEqual(['now', 'yesterday', 'last week'])
  })
})
