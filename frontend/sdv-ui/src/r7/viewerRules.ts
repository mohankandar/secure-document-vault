import type { Doc, Redaction } from './model'

// Task 0113 (SPEC §5): the viewer's pure rules: page size and zoom, the remembered zoom, the thumbnail window of a long
// PDF, the document filter of a long record and the marks on a page thumbnail. Kept apart from the screen so they can
// be tested without a browser.

/** 100 % is a letter page (8.5 in) at 96 px per inch. */
export const PAGE_BASE_WIDTH = 816
/** Height over width of a page box before its picture has loaded (letter). */
export const PAGE_RATIO = 11 / 8.5
/** The server draws pages at scale 0.5 to 2.5; the screen offers the same, in 25 % steps (today's steps). */
export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2.5
export const ZOOM_STEP = 0.25
export const ZOOM_LEVELS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5]
/** Fit width never makes a page wider than this: a comfortable reading width. It grows up to it when the sides fold. */
export const READING_CAP = 880
/** Room left and right of the page in the reading area, and above and below it (24 px above; the floating bar below). */
export const STAGE_SIDE_ROOM = 48
export const STAGE_END_ROOM = 128
/** 60 documents or more: the rail shows the current one and "All N documents" with a filter box. */
export const LONG_RECORD = 60
/** 100 pages or more: the rail draws only the thumbnails near what is on screen. */
export const LONG_PDF = 100

export type Zoom = 'width' | 'page' | number
export type Area = { w: number; h: number }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export const clampZoom = (z: number) => clamp(z, ZOOM_MIN, ZOOM_MAX)

/** The page's width on screen for a zoom in a reading area of this size. */
export function sheetWidth(zoom: Zoom, area: Area): number {
  const room = Math.max(160, area.w - STAGE_SIDE_ROOM)
  if (zoom === 'width') return Math.round(Math.min(room, READING_CAP))
  if (zoom === 'page') return Math.round(Math.max(160, Math.min((area.h - STAGE_END_ROOM) / PAGE_RATIO, room)))
  return Math.round(PAGE_BASE_WIDTH * clampZoom(zoom))
}

/** The zoom shown in the bar, in per cent of a letter page at 96 px per inch. */
export const zoomPercent = (width: number) => Math.round((width / PAGE_BASE_WIDTH) * 100)

/** One step in or out from the zoom shown now: the next 25 % step, within 50–250 %. */
export function stepZoom(width: number, dir: 1 | -1): number {
  const now = width / PAGE_BASE_WIDTH
  const eps = 0.005
  if (dir > 0) return ZOOM_LEVELS.find((z) => z > now + eps) ?? ZOOM_MAX
  return [...ZOOM_LEVELS].reverse().find((z) => z < now - eps) ?? ZOOM_MIN
}

/**
 * The scale the server draws a page at for this width: rounded up to the next 25 % step, so a small change of the
 * reading area (a side folding) doesn't ask for every page again, and the picture is never drawn smaller than shown.
 */
export const renderScale = (width: number) => clampZoom(Math.ceil((width / PAGE_BASE_WIDTH) * 4 - 1e-9) / 4)

/**
 * Task 0120 item 5 (owner review: all three panels open by default): the details panel sits open beside the pages from
 * DETAILS_INLINE_FROM px wide (it was 1200 px, so at iPad landscape, 1180 px, it started closed). Narrower, it starts
 * closed and its labelled Details button opens it as a panel over the pages (a sheet below 900 px). The person's own
 * fold (⇥ Hide details) is kept while they stay in the record, as before.
 */
export const DETAILS_INLINE_FROM = 1024
export const DETAILS_INLINE_QUERY = `(min-width: ${DETAILS_INLINE_FROM}px)`

/** Where the person's last zoom is kept in this browser. */
export const ZOOM_KEY = 'vero.viewer.zoom'
type KeyStore = Pick<Storage, 'getItem' | 'setItem'>
const browserStore = (): KeyStore | null => { try { return window.localStorage } catch { return null } }

/** A kept zoom as the screen uses it; anything unknown opens at Fit width (fail closed to the default). */
export function parseZoom(value: string | null | undefined): Zoom {
  if (value === 'width' || value === 'page') return value
  const n = Number(value)
  return value && Number.isFinite(n) && ZOOM_LEVELS.includes(n) ? n : 'width'
}
export function readZoom(store: KeyStore | null = browserStore()): Zoom {
  try { return parseZoom(store?.getItem(ZOOM_KEY)) } catch { return 'width' }
}
export function keepZoom(zoom: Zoom, store: KeyStore | null = browserStore()): void {
  try { store?.setItem(ZOOM_KEY, String(zoom)) } catch { /* storage unavailable: the zoom lasts for this viewing only */ }
}
/** The zoom select's value for a zoom; a number off the 25 % steps shows as its nearest step. */
export const zoomChoice = (zoom: Zoom) => (typeof zoom === 'number' ? String(clampZoom(Math.round(zoom * 4) / 4)) : zoom)

export const clampPage = (p: number, total: number) => clamp(Math.round(p) || 1, 1, Math.max(1, total))

// ---------------------------------------------------------------- thumbnails

/** Thumbnail size in the rail: a small page picture, its number under it. */
export const THUMB_W = 96
export const THUMB_GAP = 12
export const THUMB_ROW = Math.round(THUMB_W * PAGE_RATIO) + 22 + THUMB_GAP

/** How many thumbnails fit side by side in a rail this wide. */
export const thumbColumns = (width: number) => Math.max(1, Math.floor((width + THUMB_GAP) / (THUMB_W + THUMB_GAP)))

export type ThumbWindow = { first: number; last: number; padTop: number; padBottom: number }

/**
 * The thumbnails to draw: all of them for a short document; for a long one (LONG_PDF pages or more) only the rows near
 * the visible part of the rail (overscan rows above and below), with the space of the others kept as padding.
 */
export function thumbWindow(o: { count: number; columns: number; rowHeight: number; scrollTop: number; viewport: number; overscan?: number }): ThumbWindow {
  const columns = Math.max(1, o.columns)
  const rows = Math.ceil(o.count / columns)
  if (o.count <= 0) return { first: 1, last: 0, padTop: 0, padBottom: 0 }
  if (o.count < LONG_PDF) return { first: 1, last: o.count, padTop: 0, padBottom: 0 }
  const overscan = o.overscan ?? 2
  const firstRow = clamp(Math.floor(o.scrollTop / o.rowHeight) - overscan, 0, rows - 1)
  const lastRow = clamp(Math.ceil((o.scrollTop + Math.max(o.viewport, o.rowHeight)) / o.rowHeight) + overscan - 1, firstRow, rows - 1)
  return { first: firstRow * columns + 1, last: Math.min(o.count, (lastRow + 1) * columns), padTop: firstRow * o.rowHeight, padBottom: (rows - lastRow - 1) * o.rowHeight }
}

/** The rail's scroll position that shows this page's thumbnail; null when it shows already. */
export function scrollToThumb(page: number, o: { columns: number; rowHeight: number; scrollTop: number; viewport: number }): number | null {
  const row = Math.floor((page - 1) / Math.max(1, o.columns))
  const top = row * o.rowHeight
  if (top >= o.scrollTop && top + o.rowHeight <= o.scrollTop + o.viewport) return null
  return Math.max(0, top - Math.max(0, (o.viewport - o.rowHeight) / 2))
}

/** What a thumbnail marks: Find matches on that page, and redaction marks drawn on it (drafts, until confirmed). */
export function thumbMarks(page: number, found: { pageNumber: number; matchCount: number }[] | undefined, drafts: Redaction[]) {
  return { matches: found?.find((x) => x.pageNumber === page)?.matchCount ?? 0, redaction: drafts.some((m) => m.page === page) }
}

// ---------------------------------------------------------------- documents of a record

/** Short words written in capitals in a document's kind ("borrower-id.pdf" -> "Borrower ID"). */
const ACRONYMS = new Set(['id', 'ssn', 'vin', 'kyc', 'w2', 'w9', 'irs', 'llc', 'usa', 'uk', 'eu'])
/** A readable document kind from its file name: "loan-agreement.pdf" -> "Loan agreement", "borrower-id.pdf" -> "Borrower ID". */
export const docKind = (filename: string) => {
  const base = filename.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!base) return filename
  const name = base.split(' ').map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w)).join(' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const dayWords = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d) + ' ' + iso.slice(0, 10)
}

/** "All N documents": the documents whose name, received date or page count hold every typed word. */
export function filterDocs<D extends Pick<Doc, 'filename' | 'pages' | 'ingestedAt'>>(docs: D[], text: string): D[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return docs
  return docs.filter((d) => {
    const hay = `${docKind(d.filename)} ${d.filename} ${d.pages > 0 ? `${d.pages} page${d.pages === 1 ? '' : 's'}` : ''} ${dayWords(d.ingestedAt)}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

/** A key the viewer reacts to only when no field has the typing focus (Reading view's F). */
export const typingIn = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable === true)

/** Task 0131 (#12): the server lists comments newest first, so a comment just added goes at the top, where a reload shows it. */
export function withNewComment<T>(comments: T[], added: T): T[] {
  return [added, ...comments]
}
