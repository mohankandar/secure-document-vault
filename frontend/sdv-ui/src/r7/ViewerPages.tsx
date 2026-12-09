import { useCallback, useEffect, useRef, useState, type MutableRefObject, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Maximize2, Minus, Plus } from 'lucide-react'
import { failureText } from './CardError'
import { scrollBehavior } from './ui'
import { PAGE_BASE_WIDTH, PAGE_RATIO, ZOOM_LEVELS, clampPage, clampZoom, renderScale, sheetWidth, stepZoom, typingIn, zoomChoice, zoomPercent, type Zoom } from './viewerRules'

// Task 0113 (SPEC §5): the reading area of the viewer, shared by the document viewer and IT's read-only look. Pages
// scroll continuously, one under the next; each page is asked for only when it comes near the screen (as before task
// 0113), through the caller's loadPage, which sends the viewing's ID so the server records each page once per viewing.
// The page and zoom bar floats at the bottom of the reading area, always visible. On a touch screen a sideways swipe
// moves a page (past the ends, a document) and a pinch zooms.

export type PageControls = { goPage: (n: number) => void }
type PointerHandlers = { onPointerDown: (e: RPointerEvent<HTMLDivElement>) => void; onPointerMove: (e: RPointerEvent<HTMLDivElement>) => void; onPointerUp: () => void; onPointerCancel: () => void }

export function PageStage({ docKey, scrollKey, pageTotal, ready, loadPage, zoom, onZoom, page, onPage, controls, overlay, pointer, drawing, onSwipe, onPageError, keys = true, children, before }: {
  /** Changes when another document (or a new version of it) shows: pages load again. */
  docKey: string
  /** Changes when another document shows: the reading area goes back to the top (default: docKey). */
  scrollKey?: string
  pageTotal: number
  /** The viewing is open (its ID is known): pages may be asked for. */
  ready: boolean
  loadPage: (page: number, scale: number) => Promise<Blob>
  zoom: Zoom
  onZoom: (z: Zoom) => void
  page: number
  onPage: (n: number) => void
  controls: MutableRefObject<PageControls | null>
  /** Marks drawn over a page (Find highlights, redaction marks). */
  overlay?: (page: number) => ReactNode
  /** Redaction mode: drawing on a page. */
  pointer?: (page: number) => PointerHandlers
  drawing?: boolean
  /** A sideways swipe past the first or last page: the previous or next document. */
  onSwipe?: (dir: 1 | -1) => void
  onPageError?: (e: unknown) => void
  /** Ctrl/⌘ + and − zoom while this is shown (not while a dialog is over it). */
  keys?: boolean
  /** Bars that float with the page bar (redaction). */
  children?: ReactNode
  /** Notes over the pages (opening, failed). */
  before?: ReactNode
}) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([])
  const [area, setArea] = useState({ w: 800, h: 700 })
  const width = sheetWidth(zoom, area)
  const scale = renderScale(width)

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    // The whole reading area (its padding included): sheetWidth leaves the room around the page itself.
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  useEffect(() => { canvasRef.current?.scrollTo({ top: 0 }) }, [scrollKey ?? docKey])

  // The page whose sheet is nearest a line a little below the top of the reading area is the current page.
  useEffect(() => {
    const root = canvasRef.current
    if (!root) return
    let frame = 0
    const sync = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const top = root.getBoundingClientRect().top + root.clientHeight * 0.28
        let nearest = 1
        let distance = Number.POSITIVE_INFINITY
        sheetRefs.current.slice(0, pageTotal).forEach((el, index) => {
          if (!el) return
          const r = el.getBoundingClientRect()
          const d = top < r.top ? r.top - top : top > r.bottom ? top - r.bottom : 0
          if (d < distance) { distance = d; nearest = index + 1 }
        })
        onPage(nearest)
      })
    }
    root.addEventListener('scroll', sync, { passive: true })
    sync()
    return () => { root.removeEventListener('scroll', sync); cancelAnimationFrame(frame) }
  }, [docKey, pageTotal, width, onPage])

  const goPage = useCallback((p: number) => {
    const n = clampPage(p, pageTotal)
    sheetRefs.current[n - 1]?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
    onPage(n)
  }, [pageTotal, onPage])
  controls.current = { goPage }

  // Ctrl/⌘ + and − step the zoom, as the browser's own zoom would; 0 goes back to Fit width.
  useEffect(() => {
    if (!keys) return
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || typingIn(document.activeElement)) return
      if (e.key === '+' || e.key === '=') { e.preventDefault(); onZoom(stepZoom(width, 1)) }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); onZoom(stepZoom(width, -1)) }
      else if (e.key === '0') { e.preventDefault(); onZoom('width') }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [keys, width, onZoom])

  // Touch: one finger sideways = a page; two fingers = pinch to zoom (shown at once, kept when the fingers lift).
  const touches = useRef(new Map<number, { x: number; y: number; x0: number; y0: number; t0: number }>())
  const pinch = useRef<{ d0: number; w0: number } | null>(null)
  const [pinchRatio, setPinchRatio] = useState(1)
  const distance = () => { const [a, b] = [...touches.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const onTouchDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch' || drawing) return
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: Date.now() })
    if (touches.current.size === 2) pinch.current = { d0: distance(), w0: width }
  }
  const onTouchMove = (e: RPointerEvent<HTMLDivElement>) => {
    const t = touches.current.get(e.pointerId)
    if (!t) return
    t.x = e.clientX; t.y = e.clientY
    if (pinch.current && touches.current.size === 2 && pinch.current.d0 > 0) setPinchRatio(distance() / pinch.current.d0)
  }
  const onTouchEnd = (e: RPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const t = touches.current.get(e.pointerId)
    if (!t) return
    touches.current.delete(e.pointerId)
    if (pinch.current) {
      if (touches.current.size < 2) {
        const next = clampZoom(Math.round(((pinch.current.w0 * pinchRatio) / PAGE_BASE_WIDTH) * 4) / 4)
        pinch.current = null
        setPinchRatio(1)
        if (Math.abs(pinchRatio - 1) > 0.05) onZoom(next)
      }
      return
    }
    if (cancelled) return
    const dx = t.x - t.x0, dy = t.y - t.y0
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - t.t0 < 700) {
      const dir: 1 | -1 = dx < 0 ? 1 : -1
      const next = page + dir
      if (next < 1 || next > pageTotal) onSwipe?.(dir)
      else goPage(next)
    }
  }

  return (
    <div className="vw-stage">
      {before}
      {/* The browser scrolls (sideways too once the page is wider than the area) but never zooms the app: a pinch is ours. */}
      {/* Task 0127: the pages scroll, so the area takes focus (arrow keys scroll it) and has a name. */}
      <div className="vw-canvas" ref={canvasRef} tabIndex={0} role="region" aria-label="Document pages" style={{ touchAction: drawing ? 'none' : width > area.w - 24 ? 'pan-x pan-y' : 'pan-y' }}
        onPointerDown={onTouchDown} onPointerMove={onTouchMove} onPointerUp={(e) => onTouchEnd(e, false)} onPointerCancel={(e) => onTouchEnd(e, true)}>
        <div className="vw-pages" style={pinchRatio !== 1 ? { transform: `scale(${pinchRatio})`, transformOrigin: 'top center' } : undefined}>
          {Array.from({ length: pageTotal }, (_, i) => {
            const p = i + 1
            return (
              <div key={p} data-page={p} ref={(el) => { sheetRefs.current[i] = el }} className="vw-sheet"
                style={{ width, minHeight: Math.round(width * PAGE_RATIO) }} aria-label={`Page ${p} of ${pageTotal}`}>
                <SecurePage key={docKey + ':' + p} page={p} scale={scale} ready={ready} scrollRoot={canvasRef} loadPage={loadPage} onError={onPageError}
                  drawing={!!drawing} pointer={pointer?.(p)} overlay={overlay?.(p)} />
              </div>
            )
          })}
        </div>
      </div>
      <div className="vw-float">
        {children}
        <ZoomBar page={page} pageTotal={pageTotal} goPage={goPage} zoom={zoom} width={width} onZoom={onZoom} />
      </div>
    </div>
  )
}

/** Board ViewerV2: ‹ page n / N ›, −, zoom select (Fit width, Fit page, 50–250 %), +, Fit page. */
function ZoomBar({ page, pageTotal, goPage, zoom, width, onZoom }: { page: number; pageTotal: number; goPage: (n: number) => void; zoom: Zoom; width: number; onZoom: (z: Zoom) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const choice = zoomChoice(zoom)
  return (
    <div className="vw-zoombar" role="toolbar" aria-label="Page and zoom">
      <button type="button" className="v-btn quiet icon sm" onClick={() => goPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <span className="vw-page">
        <input value={typed ?? String(page)} inputMode="numeric" aria-label="Page number"
          onFocus={(e) => { setTyped(String(page)); e.currentTarget.select() }}
          onChange={(e) => { setTyped(e.target.value); const n = Number(e.target.value); if (n) goPage(n) }}
          onBlur={() => setTyped(null)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        / {pageTotal}
      </span>
      <button type="button" className="v-btn quiet icon sm" onClick={() => goPage(page + 1)} disabled={page >= pageTotal} aria-label="Next page"><ChevronRight size={16} /></button>
      <span className="vw-sep" aria-hidden />
      <button type="button" className="v-btn quiet icon sm" onClick={() => onZoom(stepZoom(width, -1))} disabled={width <= PAGE_BASE_WIDTH * 0.5 + 0.5} aria-label="Zoom out"><Minus size={16} /></button>
      <select className="vw-zoom" aria-label="Zoom" value={choice}
        onChange={(e) => onZoom(e.target.value === 'width' || e.target.value === 'page' ? e.target.value : Number(e.target.value))}>
        <option value="width">Fit width{zoom === 'width' ? ` · ${zoomPercent(width)}%` : ''}</option>
        <option value="page">Fit page{zoom === 'page' ? ` · ${zoomPercent(width)}%` : ''}</option>
        {ZOOM_LEVELS.map((z) => <option key={z} value={String(z)}>{Math.round(z * 100)}%</option>)}
      </select>
      <button type="button" className="v-btn quiet icon sm" onClick={() => onZoom(stepZoom(width, 1))} disabled={width >= PAGE_BASE_WIDTH * 2.5 - 0.5} aria-label="Zoom in"><Plus size={16} /></button>
      <button type="button" className="v-btn quiet sm" onClick={() => onZoom(zoom === 'page' ? 'width' : 'page')}><Maximize2 size={14} aria-hidden />{zoom === 'page' ? 'Fit width' : 'Fit page'}</button>
    </div>
  )
}

/** One page: asked for once it comes within 900 px of the reading area; "Loading page N…" until then; the failure in words. */
function SecurePage({ page, scale, ready, scrollRoot, loadPage, onError, drawing, pointer, overlay }: {
  page: number; scale: number; ready: boolean; scrollRoot: React.RefObject<HTMLDivElement>
  loadPage: (page: number, scale: number) => Promise<Blob>; onError?: (e: unknown) => void
  drawing: boolean; pointer?: PointerHandlers; overlay?: ReactNode
}) {
  const container = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const el = container.current
    const root = scrollRoot.current
    if (!el || !root) return
    const obs = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) setVisible(true) }, { root, rootMargin: '900px 0px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [scrollRoot, page])
  useEffect(() => {
    if (!visible || !ready) return
    let active = true
    loadPage(page, scale).then((blob) => {
      const objectUrl = URL.createObjectURL(blob)
      if (active) { setUrl(objectUrl); setError('') } else URL.revokeObjectURL(objectUrl)
    }).catch((e) => { if (active) { setError(failureText('Viewer: page did not load', e)); onError?.(e) } })
    return () => { active = false }
  }, [visible, ready, page, scale, loadPage]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return (
    <div ref={container} className="vw-sheet-body">
      {url ? (
        <div className={`vw-sheet-img${drawing ? ' drawing' : ''}`} {...pointer}>
          <img src={url} alt={`Document page ${page}`} draggable={false} />
          {overlay}
        </div>
      ) : <div className="v-callout" role="status">{error || `Loading page ${page}…`}</div>}
    </div>
  )
}
