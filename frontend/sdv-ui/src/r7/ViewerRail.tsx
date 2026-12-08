import { useEffect, useRef, useState, type RefObject } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, PanelLeftClose } from 'lucide-react'
import type { Doc, RecordItem, Redaction } from './model'
import { SensitiveMark, fmtShortDate } from './ui'
import { LONG_RECORD, THUMB_ROW, docKind, filterDocs, scrollToThumb, thumbColumns, thumbMarks, thumbWindow } from './viewerRules'

// Task 0113 (SPEC §5, board ViewerV2): the viewer's left rail: record N of M ‹ ›, the identifiers, the documents
// (60 or more: the current one and "All N documents" with a filter box) and the page thumbnails, real page pictures
// from the viewing's previews (asked for in chunks, only for thumbnails on screen). It scrolls on its own; the pages
// scroll on their own too, and a long PDF draws only the thumbnails near what shows.

export type RailProps = {
  record: RecordItem
  /** Position in the results: "Record N of M"; -1 when the record isn't in them. */
  recIndex: number
  recCount: number
  recordLoading: boolean
  onRecord: (dir: 1 | -1) => void
  doc: Doc
  onDoc: (id: string) => void
  pageTotal: number
  page: number
  onOpenPage: (n: number) => void
  previews: Record<number, string>
  previewsFailed: boolean
  ready: boolean
  needPreview: (p: number) => void
  /** Changes when the document's pages change (another document, a redaction): thumbnails load again. */
  thumbKey: string
  found?: { pageNumber: number; matchCount: number }[]
  drafts: Redaction[]
  /** Inline on a wide screen: the ⇤ that folds the rail. In a sheet: none (the sheet's × closes it). */
  onFold?: () => void
}

const pagesWords = (n: number) => `${n} page${n === 1 ? '' : 's'}`

export function ViewerRail(p: RailProps) {
  const { record, doc } = p
  const long = record.docs.length >= LONG_RECORD
  const [allOpen, setAllOpen] = useState(false)
  const [filter, setFilter] = useState('')
  useEffect(() => { setAllOpen(false); setFilter('') }, [record.ref])
  const shown = long ? filterDocs(record.docs, filter) : record.docs
  const docButton = (d: Doc) => (
    <button key={d.id} type="button" className="vw-thumb" aria-current={d.id === doc.id} onClick={() => { p.onDoc(d.id); setAllOpen(false) }}>
      <span className="grow" style={{ minWidth: 0 }}>
        <strong className="truncate">{docKind(d.id === doc.id ? doc.filename : d.filename)}</strong>
        {(() => { const pages = d.id === doc.id && p.pageTotal ? p.pageTotal : d.pages; return [pages > 0 ? pagesWords(pages) : `received ${fmtShortDate(d.ingestedAt)}`, d.redacted ? 'redacted' : ''].filter(Boolean).join(' · ') })()}
      </span>
    </button>
  )
  const docIndex = record.docs.findIndex((d) => d.id === doc.id)
  const matchedPages = p.found?.filter((f) => f.matchCount > 0).length ?? 0
  return (
    <>
      <div className="vw-rail-top">
        <div className="row between">
          <span className="eyebrow">Record {p.recIndex >= 0 ? `${p.recIndex + 1} of ${p.recCount}` : ''}</span>
          <span className="row" style={{ gap: 2 }}>
            <button type="button" className="v-btn quiet icon sm" disabled={p.recordLoading || p.recIndex <= 0} onClick={() => p.onRecord(-1)} aria-label="Previous record"><ChevronLeft size={16} /></button>
            <button type="button" className="v-btn quiet icon sm" disabled={p.recordLoading || p.recIndex < 0 || p.recIndex >= p.recCount - 1} onClick={() => p.onRecord(1)} aria-label="Next record"><ChevronRight size={16} /></button>
            {p.onFold && <button type="button" className="v-btn quiet icon sm" onClick={p.onFold} aria-label="Hide document list" title="Hide document list (⇤)"><PanelLeftClose size={16} /></button>}
          </span>
        </div>
        <div className="ws-ids stacked">{record.identifiers.map((i) => <div key={i.label}><span>{i.label}<SensitiveMark on={i.sensitive} /></span><strong title={i.value}>{i.value}</strong></div>)}</div>
        <span className="eyebrow">Documents · {record.docs.length}</span>
        {!long && <div className="vw-doclist">{record.docs.map(docButton)}</div>}
        {long && (
          <div className="vw-doclist">
            {docButton(doc)}
            <span className="faint vw-small">Document {docIndex + 1} of {record.docs.length}</span>
            <button type="button" className="v-btn sm vw-alldocs" aria-expanded={allOpen} onClick={() => setAllOpen((o) => !o)}>All {record.docs.length} documents<ChevronDown size={14} aria-hidden /></button>
            {allOpen && (
              <div className="vw-alldocs-list">
                <input className="v-input" autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Type a name, a date or a page count" aria-label="Filter documents" />
                <span className="faint vw-small" aria-live="polite">{shown.length} of {record.docs.length}</span>
                <div className="vw-alldocs-scroll">{shown.map(docButton)}</div>
              </div>
            )}
          </div>
        )}
      </div>
      {p.pageTotal > 1 && (
        <div className="vw-rail-pages">
          <div className="row between"><span className="eyebrow">Pages · {p.pageTotal}</span>{matchedPages > 0 && <span className="vw-small faint">Matches on {pagesWords(matchedPages)}</span>}</div>
          <ThumbGrid {...p} />
        </div>
      )}
    </>
  )
}

/** The page thumbnails: a grid of fixed rows, scrolling on its own; a long PDF draws only the rows near what shows. */
function ThumbGrid(p: RailProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ top: 0, h: 400, w: 220 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let frame = 0
    const read = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setBox({ top: el.scrollTop, h: el.clientHeight, w: el.clientWidth })) }
    const ro = new ResizeObserver(read)
    ro.observe(el)
    el.addEventListener('scroll', read, { passive: true })
    read()
    return () => { ro.disconnect(); el.removeEventListener('scroll', read); cancelAnimationFrame(frame) }
  }, [])
  const columns = thumbColumns(box.w)
  const win = thumbWindow({ count: p.pageTotal, columns, rowHeight: THUMB_ROW, scrollTop: box.top, viewport: box.h })
  // Keep the current page's thumbnail in sight.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const to = scrollToThumb(p.page, { columns, rowHeight: THUMB_ROW, scrollTop: el.scrollTop, viewport: el.clientHeight })
    if (to !== null) el.scrollTop = to
  }, [p.page, columns])
  const pages = Array.from({ length: Math.max(0, win.last - win.first + 1) }, (_, i) => win.first + i)
  return (
    <div ref={ref} className="vw-thumbscroll">
      <div className="vw-thumbgrid" style={{ paddingTop: win.padTop, paddingBottom: win.padBottom, gridTemplateColumns: `repeat(${columns}, 1fr)`, gridAutoRows: THUMB_ROW }}>
        {pages.map((n) => {
          const marks = thumbMarks(n, p.found, p.drafts)
          return <PageThumb key={p.thumbKey + ':' + n} page={n} current={p.page === n} src={p.previews[n]} failed={p.previewsFailed} ready={p.ready}
            matches={marks.matches} redaction={marks.redaction} root={ref} onVisible={p.needPreview} onOpen={() => p.onOpenPage(n)} />
        })}
      </div>
    </div>
  )
}

function PageThumb({ page, current, src, failed, ready, matches, redaction, root, onVisible, onOpen }: {
  page: number; current: boolean; src?: string; failed: boolean; ready: boolean; matches: number; redaction: boolean
  root: RefObject<HTMLDivElement>; onVisible: (p: number) => void; onOpen: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || src || failed || !ready) return
    const obs = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) onVisible(page) }, { root: root.current, rootMargin: '160px 0px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [page, src, failed, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  const label = [`Page ${page}`, matches ? `${matches} match${matches === 1 ? '' : 'es'}` : '', redaction ? 'marked for redaction' : ''].filter(Boolean).join(', ')
  return (
    <button ref={ref} type="button" className="vw-pagethumb" aria-current={current} aria-label={label} onClick={onOpen}>
      <span className="vw-pagepic">
        {src ? <img src={src} alt="" /> : <span className="vw-pagebox" aria-hidden>{failed ? `Page ${page}` : ''}</span>}
        {redaction && <i className="vw-tmark-red" aria-hidden />}
        {matches > 0 && <b className="vw-tmark-find" aria-hidden>{matches}</b>}
      </span>
      <span className="vw-pagenum" aria-hidden>{page}</span>
    </button>
  )
}
