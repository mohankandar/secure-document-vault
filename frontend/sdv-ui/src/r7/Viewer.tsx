import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, Download, Eraser, Eye, MoreHorizontal, PanelLeftOpen, PanelRight, PanelRightOpen, Printer, Search, ShieldAlert, ShieldOff, X } from 'lucide-react'
import { useStore } from './store'
import type { Doc, RecordItem, Redaction } from './model'
import { ApiRequestError } from '../api'
import { Callout, Dialog, Drawer, ErrorCard, useFocusInside, useMediaQuery } from './ui'
import { Loading } from './Mark'
import { SealedOriginalBar } from './SealedOriginal'
import { viewerMetadata, viewerPage, viewerSearch, record as fetchRecord, toRecord, type ViewerSearch, secureDownload, recordPrintEvent, permanentRedaction, viewerPreviews, myRequests, LEVEL_NAMES, type MyRequest } from './liveApi'
import { LOCKED_MESSAGE, LevelBadge, LevelDialog, RequestPopover, pendingOf, validGrant, whenWords } from './Sensitivity'
import { QuarantineDialog } from './Quarantine'
import { UNAVAILABLE_SENTENCE } from './quarantineWords'
import { GreyedAction } from './recordMarks'
import { actionState, readsOnly } from './readOnlyActions'
import { DocInfo, REFUSED, docFailure, errorText, isRefused, type InfoTab } from './ViewerInfo'
import { ViewerRail } from './ViewerRail'
import { PageStage, type PageControls } from './ViewerPages'
import { ItLookDialog, ItLooksHere } from './ItLook'
import { NEVER_HIGHLY_CONFIDENTIAL, lookOffer } from './itLookRules'
import { DETAILS_INLINE_QUERY, docKind, keepZoom, readZoom, typingIn, type Zoom } from './viewerRules'

// Task 0113 (SPEC §5, boards ViewerV2, ViewerDark, IpadV2): the document viewer. The app's top bar stays; under it the
// document toolbar (by role, as before), then three panels, all open each time the viewer opens: the left rail
// (ViewerRail), the pages (ViewerPages, with the floating page and zoom bar) and the details (ViewerInfo). The rail ⇤
// and the details ⇥ fold, for as long as the person stays in this record; Reading view (F) hides both. Narrower
// screens show the rail and the details as sheets, and keep the less used actions under More.

const PREVIEW_CHUNK = 12

export function Viewer({ record, results, docId, onClose, recordTitle, backLabel = 'Results' }: { record: RecordItem; results: RecordItem[]; docId: string; onClose: () => void; /** Same title as the record panel. */ recordTitle?: string; backLabel?: string }) {
  const { can, setOpenDocId, setSelectedRef, setRecords, toast, heldRoles } = useStore()
  // Task 0127: focus stays in the viewer while it is open and goes back where it was when it closes.
  const trapRef = useRef<HTMLDivElement>(null)
  const trapKey = useFocusInside(trapRef)
  // Task 0112 item 6: the Business admin reads only; Download, Print and Quarantine show greyed ("Ask a Document steward").
  const reader = readsOnly(heldRoles.map((r) => r.id))
  const listed = record.docs.find((d) => d.id === docId) ?? record.docs[0]
  // Task 0049: the file name as the server names it when the document opens (the quarantine review list has none).
  const [openedName, setOpenedName] = useState('')
  const doc = openedName && openedName !== listed.filename ? { ...listed, filename: openedName } : listed
  const [pageCount, setPageCount] = useState(0)
  // This opening's ID from the server; page requests send it so each page is recorded once per viewing (task 0007).
  const [viewingId, setViewingId] = useState('')
  const [viewerFailure, setViewerFailure] = useState<{ text: string; retry: boolean } | null>(null)
  const [viewerLoading, setViewerLoading] = useState(true)
  const [openRevision, setOpenRevision] = useState(0)
  const [searchResults, setSearchResults] = useState<ViewerSearch | null>(null)
  const [searchError, setSearchError] = useState('')
  const docIndex = record.docs.findIndex((d) => d.id === doc.id)
  const recIndex = results.findIndex((r) => r.ref === record.ref)

  // Task 0113: opens at Fit width (capped at a reading width), or at the zoom the person used last.
  const [zoom, setZoomState] = useState<Zoom>(readZoom)
  const setZoom = useCallback((z: Zoom) => { setZoomState(z); keepZoom(z) }, [])
  const [page, setPage] = useState(1)
  const controls = useRef<PageControls | null>(null)
  const goPage = (n: number) => controls.current?.goPage(n)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [infoTab, setInfoTab] = useState<InfoTab>('details')
  const [redacting, setRedacting] = useState(false)
  const [marks, setMarks] = useState<Redaction[]>([])
  const [review, setReview] = useState(false)
  const pageTotal = pageCount || doc.pages
  const drawRef = useRef<{ page: number; x0: number; y0: number; el: HTMLDivElement } | null>(null)
  const [drawing, setDrawing] = useState<Redaction | null>(null)

  // Panels (task 0113): three panels from 1024 px (task 0120 item 5; was 1200 px); from 900 px the details open over
  // the pages from their Details button; below, both are sheets.
  const wide = useMediaQuery(DETAILS_INLINE_QUERY)
  const mid = useMediaQuery('(min-width: 900px)')
  const compact = !wide
  // Task 0119: on iPad landscape (1180 px) a steward's eight actions squeezed the document's name to one letter.
  const roomy = useMediaQuery('(min-width: 1400px)')
  const [railFolded, setRailFolded] = useState(false)
  const [infoFolded, setInfoFolded] = useState(false)
  const [reading, setReading] = useState(false)
  // Folding lasts while the person moves through this record; another record opens with every panel open.
  useEffect(() => { setRailFolded(false); setInfoFolded(false) }, [record.ref])
  const [infoOpen, setInfoOpen] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const railInline = mid && !reading
  const infoInline = wide && !reading

  useEffect(() => {
    let active = true
    setPage(1); setPageCount(0); setSearchResults(null); setQuery(''); setViewerFailure(null); setViewerLoading(true)
    setViewingId(''); setOpenedName('')
    viewerMetadata(doc.id).then((m) => { if (active) { setViewingId(m.viewingId ?? ''); setPageCount(m.pageCount); setOpenedName(m.originalFilename ?? '') } })
      // Task 0029, item 5: a document this person can't open says only that (SDV-SEN-008), nothing about the document.
      // Task 0049: a quarantined one says only that it is temporarily unavailable (SDV-QUA-001), never its level or why.
      .catch((e) => {
        if (!active) return
        if (e instanceof ApiRequestError && e.code === 'SDV-SEN-008') setViewerFailure({ text: LOCKED_MESSAGE + '.', retry: false })
        else if (e instanceof ApiRequestError && e.code === 'SDV-QUA-001') setViewerFailure({ text: UNAVAILABLE_SENTENCE, retry: false })
        else setViewerFailure({ text: docFailure('Viewer: document did not open', e), retry: true })
      })
      .finally(() => { if (active) setViewerLoading(false) })
    return () => { active = false }
  }, [doc.id, openRevision])
  useEffect(() => {
    const term = query.trim()
    if (!term) { setSearchResults(null); setSearchError(''); return }
    if (term.length > 100) { setSearchError('Search is limited to 100 characters'); return }
    if (!viewingId) return
    let active = true
    viewerSearch(doc.id, term, viewingId).then((r) => { if (active) { setSearchResults(r); setSearchError('') } })
      .catch((e) => { if (active) { setSearchResults(null); setSearchError(docFailure('Viewer: find in document failed', e)) } })
    return () => { active = false }
  }, [doc.id, query, viewingId])

  const matchCount = searchResults?.totalMatches ?? 0
  useEffect(() => { const first = searchResults?.pages[0]?.pageNumber; if (first) goPage(first) }, [searchResults]) // eslint-disable-line react-hooks/exhaustive-deps

  // Actions are only shown to roles that have them; the server still decides. A refusal reads in plain words.
  const failed = (title: string, e: unknown) => toast(isRefused(e) ? { tone: 'bad', ...REFUSED } : { tone: 'bad', title, detail: errorText(e) })

  // Task 0029: the Steward's own requests (this document's show in Details and Requests), and the dialogs.
  const stewardView = can('CHANGE_SENSITIVITY_LEVEL')
  const [requests, setRequests] = useState<MyRequest[]>([])
  const [requestsRevision, setRequestsRevision] = useState(0)
  const refreshRequests = () => setRequestsRevision((n) => n + 1)
  useEffect(() => {
    if (!stewardView) { setRequests([]); return }
    let active = true
    myRequests().then((r) => { if (active) setRequests(r) }).catch(() => { if (active) setRequests([]) })
    return () => { active = false }
  }, [stewardView, doc.id, requestsRevision])
  const [asking, setAsking] = useState<'PRINT' | 'DOWNLOAD' | null>(null)
  const [levelOpen, setLevelOpen] = useState(false)
  const [quarantining, setQuarantining] = useState(false)
  const [itLookOpen, setItLookOpen] = useState(false)
  const [looksRevision, setLooksRevision] = useState(0)
  useEffect(() => { setAsking(null); setLevelOpen(false); setItLookOpen(false) }, [doc.id])

  // Esc closes what is on top first (a dialog, a sheet, More, Reading view, redaction mode), then the viewer.
  // F turns Reading view on and off (not while typing in a field, not with a dialog open). Task 0029 and 0113.
  const overlayOpen = review || infoOpen || docsOpen || moreOpen || !!asking || levelOpen || quarantining || itLookOpen
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (overlayOpen) { if (e.key === 'Escape' && moreOpen) setMoreOpen(false); return }
      if (e.key === 'Escape') { if (reading) setReading(false); else if (redacting) setRedacting(false); else onClose(); return }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !typingIn(document.activeElement)) { e.preventDefault(); setReading((r) => !r) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose, redacting, reading, overlayOpen, moreOpen])

  const [actionBusy, setActionBusy] = useState(false)
  const [redactionFailure, setRedactionFailure] = useState('')
  // Task 0071: an approved print whose pages didn't all arrive: the next try uses it again instead of another approval.
  const unfinishedPrint = useRef<{ doc: string; id: string } | null>(null)
  const [renderRevision, setRenderRevision] = useState(0)
  const download = async () => {
    if (actionBusy) return
    setActionBusy(true)
    try {
      const blob = await secureDownload(doc.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = doc.filename; a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 30000)
      toast({ title: 'Document downloaded' })
    } catch (e) { failed('Download failed', e) }
    finally { setActionBusy(false); if (highlyConfidential) refreshRequests() }
  }
  const print = async () => {
    if (actionBusy || !viewingId) return
    setActionBusy(true)
    try {
      // Print the authorized rendered pages, without requesting the raw PDF download.
      // Task 0063: two pages at a time, so printing a long document leaves room for others.
      // Task 0071: a Highly Confidential print is recorded first (it uses the approval); its ID gets the pages in print quality.
      let printId: string | undefined
      if (highlyConfidential) {
        printId = unfinishedPrint.current?.doc === doc.id ? unfinishedPrint.current.id : (await recordPrintEvent(doc.id)).printId
        unfinishedPrint.current = { doc: doc.id, id: printId }
      }
      const images: Blob[] = []
      for (let first = 1; first <= pageTotal; first += 2) images.push(...await Promise.all(Array.from({ length: Math.min(2, pageTotal - first + 1) }, (_, i) => viewerPage(doc.id, first + i, printId ? 2 : 1, viewingId, printId))))
      const urls = images.map((b) => URL.createObjectURL(b))
      const frame = document.createElement('iframe')
      frame.setAttribute('title', 'Print document')
      frame.style.position = 'fixed'; frame.style.width = '0'; frame.style.height = '0'; frame.style.border = '0'
      document.body.appendChild(frame)
      const win = frame.contentWindow
      if (!win) throw new Error('Print view unavailable')
      win.document.open()
      win.document.write('<!doctype html><html><head><title>Print document</title><style>body{margin:0}img{display:block;width:100%;page-break-after:always;break-after:page}@page{margin:0}</style></head><body>' + urls.map((u) => '<img src="' + u + '"/>').join('') + '</body></html>')
      win.document.close()
      await Promise.all(Array.from(win.document.images).map((image) => image.decode()))
      if (!printId) await recordPrintEvent(doc.id)
      unfinishedPrint.current = null
      win.focus(); win.print()
      window.setTimeout(() => { frame.remove(); urls.forEach((u) => URL.revokeObjectURL(u)) }, 60000)
    } catch (e) { if (e instanceof ApiRequestError && e.code === 'SDV-DOC-014') unfinishedPrint.current = null; failed('Print failed', e) }
    finally { setActionBusy(false); if (highlyConfidential) refreshRequests() }
  }
  const startRedact = () => {
    if (actionBusy) return
    setMarks([]); setRedactionFailure(''); setRedacting(true); setInfoOpen(false); setReading(false)
  }

  const toPct = (e: RPointerEvent, el: HTMLDivElement) => { const r = el.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 } }
  const onDown = (p: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (!redacting || (e.target as HTMLElement).closest('button')) return
    if (e.button !== 0) return
    const { x, y } = toPct(e, e.currentTarget)
    if (x < 0 || y < 0 || x > 100 || y > 100) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drawRef.current = { page: p, x0: x, y0: y, el: e.currentTarget }
    setDrawing({ page: p, x, y, w: 0, h: 0 })
  }
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drawRef.current
    if (!d) return
    const { x, y } = toPct(e, d.el)
    setDrawing({ page: d.page, x: Math.max(0, Math.min(x, d.x0)), y: Math.max(0, Math.min(y, d.y0)), w: Math.min(100, Math.abs(x - d.x0)), h: Math.min(100, Math.abs(y - d.y0)) })
  }
  const onUp = () => {
    if (drawing && drawing.w > 1.5 && drawing.h > 0.8) setMarks((m) => [...m, drawing])
    drawRef.current = null
    setDrawing(null)
  }

  const applyRedaction = async (reason: string) => {
    if (actionBusy || !can('PERMANENT_REDACTION')) return
    setActionBusy(true); setRedactionFailure('')
    try {
      const done = await permanentRedaction(doc.id, reason, marks.map((m) => ({ pageNumber: m.page, x: m.x / 100, y: m.y / 100, width: m.w / 100, height: m.h / 100 })))
      setMarks([]); setRedacting(false); setReview(false); setQuery(''); setSearchResults(null)
      if (done.status === 'APPROVAL_REQUESTED') { refreshRequests(); toast({ title: 'Sent for approval', detail: 'This document is on legal hold. A Business admin approves the redaction first; nothing was changed yet.' }); return }
      setRenderRevision((n) => n + 1)
      setPageCount(0)
      viewerMetadata(doc.id).then((m) => { setViewingId(m.viewingId ?? ''); setPageCount(m.pageCount) }).catch((e) => setViewerFailure({ text: docFailure('Viewer: document did not reopen', e), retry: true }))
      toast({ title: 'Permanent corrective redaction completed' })
    } catch (e) { setRedactionFailure(errorText(e)); if (isRefused(e)) failed('Redaction failed', e) }
    finally { setActionBusy(false) }
  }

  const [recordLoading, setRecordLoading] = useState(false)
  const switchRecord = async (dir: 1 | -1) => {
    const next = results[recIndex + dir]
    if (!next || recordLoading) return
    setRecordLoading(true)
    try {
      const loaded = next.docs.length ? next : toRecord(await fetchRecord(next.ref))
      if (!loaded.docs.length) { toast({ tone: 'bad', title: 'This record has no viewable documents' }); return }
      setRecords((prev) => prev.map((r) => (r.ref === loaded.ref ? loaded : r)))
      setSelectedRef(loaded.ref)
      setOpenDocId(loaded.docs[0].id)
    } catch (e) { toast({ tone: 'bad', title: "The next record didn't open", detail: docFailure('Viewer: next record did not open', e) }) }
    finally { setRecordLoading(false) }
  }
  const switchDoc = (id: string) => { setOpenDocId(id); setDocsOpen(false) }
  // A swipe past the first or last page moves to the previous or next document of the record.
  const swipeDoc = (dir: 1 | -1) => { const next = record.docs[docIndex + dir]; if (next) switchDoc(next.id) }

  // Real page previews, loaded in chunks of PREVIEW_CHUNK only for pages whose thumbnail is on screen
  // (so only while the rail or its sheet is open). On failure the list falls back to plain boxes.
  const [previews, setPreviews] = useState<Record<number, string>>({})
  const [previewsFailed, setPreviewsFailed] = useState(false)
  const requestedChunks = useRef(new Set<number>())
  useEffect(() => { setPreviews({}); setPreviewsFailed(false); requestedChunks.current = new Set() }, [doc.id, renderRevision])
  const needPreview = (p: number) => {
    if (previewsFailed || !pageTotal || !viewingId) return
    const first = Math.floor((p - 1) / PREVIEW_CHUNK) * PREVIEW_CHUNK + 1
    if (requestedChunks.current.has(first)) return
    requestedChunks.current.add(first)
    const forDoc = doc.id
    viewerPreviews(forDoc, first, Math.min(PREVIEW_CHUNK, pageTotal - first + 1), viewingId)
      .then((r) => { if (forDoc === doc.id) setPreviews((prev) => ({ ...prev, ...Object.fromEntries(r.previews.map((x) => [x.pageNumber, x.dataUrl])) })) })
      .catch(() => setPreviewsFailed(true))
  }

  const title = recordTitle || record.title
  const kind = docKind(doc.filename)
  // Task 0026: a Highly Confidential document is printed or downloaded only with an approval (SDV-SEN-009 otherwise), so
  // Download and Print are not offered for it. A missing level is treated the same way (fail closed).
  // Task 0049: while quarantined, a reviewer reads and corrects only: no print, download, level change, tag or comment.
  const quarantined = !!doc.quarantined
  const reviewing = record.ref.startsWith('quarantine:')
  const mayTakeOut = !quarantined && (doc.level === 'STANDARD' || doc.level === 'CONFIDENTIAL')
  // Task 0029 (board Sens-Viewer): a Restricted Steward sees "Request download" and "Request print" instead; once one is
  // approved the button reads "Download (approved, use by …)" and works once (the server uses the approval up).
  const highlyConfidential = doc.level === 'HIGHLY_CONFIDENTIAL'
  const mayAsk = !quarantined && highlyConfidential && can('REQUEST_SENSITIVE_ACCESS')
  const grant = (k: 'PRINT' | 'DOWNLOAD') => (mayAsk ? validGrant(requests, doc.id, k) : null)
  const waiting = (k: 'PRINT' | 'DOWNLOAD') => (mayAsk ? pendingOf(requests, doc.id, k) : null)
  const takeOutButton = (k: 'PRINT' | 'DOWNLOAD', extra = '') => {
    const word = k === 'DOWNLOAD' ? 'Download' : 'Print'
    const Icon = k === 'DOWNLOAD' ? Download : Printer
    const g = grant(k)
    if (g) return <button key={k} type="button" className={`v-btn sm ${extra}`} disabled={actionBusy} onClick={k === 'DOWNLOAD' ? download : print}><Icon size={16} aria-hidden />{word} (approved, use by {whenWords(g.expiresAt)})</button>
    if (waiting(k)) return <button key={k} type="button" className={`v-btn sm ${extra}`} disabled title="Waiting for a Business admin">{word} requested</button>
    return <button key={k} type="button" className={`v-btn sm v-req-open ${extra}`} aria-expanded={asking === k} aria-pressed={asking === k} onClick={() => { setMoreOpen(false); setAsking(asking === k ? null : k) }}>Request {word.toLowerCase()}</button>
  }
  const levelChanged = (scope: 'document' | 'record', r: { outcome: string; level: NonNullable<Doc['level']>; canStillOpen: boolean }) => {
    setLevelOpen(false)
    if (r.outcome !== 'APPLIED') {
      toast({ title: 'Request sent', detail: 'A Business admin approves it before the level changes.' })
      refreshRequests(); setInfoTab('requests')
      return
    }
    const stillOpen = scope === 'document' ? r.canStillOpen : (r.level !== 'HIGHLY_CONFIDENTIAL' || can('VIEW_HIGHLY_CONFIDENTIAL'))
    toast({ title: `${scope === 'document' ? 'Document' : 'Record'} raised to ${LEVEL_NAMES[r.level]}`, detail: stillOpen ? undefined : 'You can no longer open this document.' })
    void fetchRecord(record.ref).then((x) => setRecords((prev) => prev.map((y) => (y.ref === x.recordRef ? toRecord(x) : y)))).catch(() => { /* the list keeps what it showed */ })
    if (!stillOpen) onClose()
  }

  // Task 0113 item 8: "Let IT look", for someone who opened the document; greyed for Highly Confidential; never to IT.
  const offer = lookOffer({ canView: can('VIEW_PDF'), opened: !!viewingId && !viewerFailure, itAdmin: heldRoles.some((r) => r.id === 'tenantIt'), quarantined, reviewing, level: doc.level })

  // The actions after Find and Reading view, by role (today's rules). On a narrower screen all but Download sit under More.
  const closeMore = (run: () => void) => () => { setMoreOpen(false); run() }
  const downloadBtn = mayTakeOut && can('DOWNLOAD_CURRENT_PDF') && <button key="dl" type="button" className={`v-btn sm${compact ? ' vw-hide-sm' : ''}`} disabled={actionBusy} onClick={closeMore(() => void download())}><Download size={16} aria-hidden />Download</button>
  const rest: ReactNode[] = [
    mayTakeOut && can('PRINT_DOCUMENT') && <button key="pr" type="button" className="v-btn sm" disabled={actionBusy} onClick={closeMore(() => void print())}><Printer size={16} aria-hidden />Print</button>,
    mayTakeOut && actionState(can('DOWNLOAD_CURRENT_PDF'), reader) === 'greyed' && <GreyedAction key="dl-g" icon={<Download size={16} aria-hidden />} label="Download" />,
    mayTakeOut && actionState(can('PRINT_DOCUMENT'), reader) === 'greyed' && <GreyedAction key="pr-g" icon={<Printer size={16} aria-hidden />} label="Print" />,
    mayAsk && takeOutButton('DOWNLOAD'),
    mayAsk && takeOutButton('PRINT'),
    offer === 'enabled' && <button key="itl" type="button" className="v-btn sm" aria-haspopup="dialog" onClick={closeMore(() => setItLookOpen(true))}><Eye size={16} aria-hidden />Let IT look</button>,
    offer === 'greyed' && <button key="itl-g" type="button" className="v-btn sm rc-greyed" aria-disabled="true" title={NEVER_HIGHLY_CONFIDENTIAL} aria-label={`Let IT look. ${NEVER_HIGHLY_CONFIDENTIAL}`} onClick={(e) => e.preventDefault()}><Eye size={16} aria-hidden />Let IT look</button>,
    can('QUARANTINE_DOCUMENTS') && !quarantined && !reviewing && <button key="q" type="button" className="v-btn sm" onClick={closeMore(() => setQuarantining(true))}><ShieldOff size={16} aria-hidden />Quarantine</button>,
    actionState(can('QUARANTINE_DOCUMENTS'), reader) === 'greyed' && !quarantined && !reviewing && <GreyedAction key="q-g" icon={<ShieldOff size={16} aria-hidden />} label="Quarantine" />,
    stewardView && !quarantined && <button key="lv" type="button" className="v-btn sm" aria-haspopup="dialog" onClick={closeMore(() => { setAsking(null); setLevelOpen(true) })}>Level<ChevronDown size={14} aria-hidden /></button>,
    can('PERMANENT_REDACTION') && <button key="rd" type="button" className="v-btn sm vw-redact" disabled={actionBusy} aria-pressed={redacting} onClick={closeMore(startRedact)} aria-label="Redact"><Eraser size={16} aria-hidden /><span>Redact</span></button>,
  ].filter(Boolean)
  // Under More: on a narrow screen, or below 1400 px when more than three actions follow Download.
  const crowded = compact || (!roomy && rest.length > 3)
  const moreRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!moreOpen) return
    const away = (e: MouseEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [moreOpen])

  const rail = (onFold?: () => void) => (
    <ViewerRail record={record} recIndex={recIndex} recCount={results.length} recordLoading={recordLoading} onRecord={(d) => void switchRecord(d)}
      doc={doc} onDoc={switchDoc} pageTotal={pageTotal} page={page} onOpenPage={(n) => { goPage(n); setDocsOpen(false) }}
      previews={previews} previewsFailed={previewsFailed} ready={!!viewingId} needPreview={needPreview} thumbKey={doc.id + ':' + renderRevision}
      found={searchResults?.pages} drafts={marks} onFold={onFold} />
  )
  const info = (embedded: boolean, onFold?: () => void) => (
    <DocInfo doc={{ ...doc, pages: pageTotal }} tab={infoTab} setTab={setInfoTab} requests={requests} record={record} embedded={embedded} onFold={onFold}
      activityTop={offer !== 'hidden' ? <ItLooksHere documentId={doc.id} revision={looksRevision} /> : undefined} />
  )
  const loadPage = useCallback((p: number, scale: number) => viewerPage(doc.id, p, scale, viewingId), [doc.id, viewingId])
  const overlay = (p: number) => {
    const highlights = searchResults?.highlights?.filter((h) => h.pageNumber === p) ?? []
    const matches = searchResults?.pages.find((x) => x.pageNumber === p)?.matchCount ?? 0
    const own = marks.filter((m) => m.page === p)
    return (
      <>
        {own.map((m, i) => <div key={'mark-' + i} className="vw-mark" style={{ left: m.x + '%', top: m.y + '%', width: m.w + '%', height: m.h + '%' }} />)}
        {drawing?.page === p && <div className="vw-mark" style={{ left: drawing.x + '%', top: drawing.y + '%', width: drawing.w + '%', height: drawing.h + '%' }} />}
        {highlights.map((h, i) => <div key={i} aria-hidden className="vw-hit" style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%`, width: `${h.width * 100}%`, height: `${h.height * 100}%` }} />)}
        {matches > 0 && <span className="sr-only">{matches} text matches on page {p}</span>}
      </>
    )
  }

  return (
    <div ref={trapRef} className={`vw${reading ? ' reading' : ''}`} role="dialog" aria-modal="true" aria-label={`${kind}, ${record.identifiers[0].value}`} onKeyDown={trapKey}>
      <div className="vw-bar">
        <button type="button" className="v-btn quiet sm vw-back" onClick={onClose} aria-label={`Back to ${backLabel.toLowerCase()}`}><ArrowLeft size={18} aria-hidden /><span className="vw-label">{backLabel}</span></button>
        <span className="vw-sep vw-hide-sm" aria-hidden />
        <button type="button" className="vw-title" onClick={() => { if (!railInline) setDocsOpen(true); else if (railFolded) setRailFolded(false) }}>
          {/* Task 0127 (WCAG 2.5.3): the name is the visible text, then what the button does. */}
          <strong className="truncate">{kind} · {title}</strong>
          <span className="truncate mono">{record.identifiers[0].value} · {doc.filename} · {docIndex + 1} of {record.docs.length} document{record.docs.length === 1 ? '' : 's'}</span>
          <span className="sr-only">. Switch document</span>
        </button>
        {/* Task 0029: the document's level next to its title (the effective level). */}
        {doc.level && <span className="vw-level"><LevelBadge level={doc.level} lock={doc.level === 'HIGHLY_CONFIDENTIAL'} /></span>}
        <span className="grow" aria-hidden />
        <div className="vw-group">
          <button type="button" className="v-btn sm" aria-pressed={findOpen} onClick={() => setFindOpen((f) => !f)} aria-label="Find in document"><Search size={16} aria-hidden /><span className="vw-label">Find</span></button>
          <button type="button" className="v-btn sm" aria-pressed={reading} onClick={() => setReading((r) => !r)} aria-keyshortcuts="F" title="Reading view (F)" aria-label={reading ? 'Exit reading view' : 'Reading view'}><BookOpen size={16} aria-hidden /><span className="vw-label">{reading ? 'Exit reading view' : 'Reading view'}</span></button>
          {!crowded && <>{downloadBtn}{rest}</>}
          {crowded && <>{downloadBtn}
            {rest.length > 0 && <div className="vw-more" ref={moreRef}>
              <button type="button" className="v-btn sm" aria-haspopup="true" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} aria-label="More actions"><MoreHorizontal size={16} aria-hidden /><span className="vw-label">More</span></button>
              {moreOpen && <div className="v-menu vw-more-menu" role="group" aria-label="More actions">{rest}</div>}
            </div>}
          </>}
          {!infoInline && <button type="button" className="v-btn sm quiet vw-panel-toggle" aria-pressed={infoOpen} onClick={() => setInfoOpen(true)} aria-label="Details (document information)"><PanelRight size={18} aria-hidden /><span className="vw-label">Details</span></button>}
        </div>
      </div>
      {findOpen && (
        <div className="vw-bar vw-findbar">
          <Search size={16} aria-hidden className="faint" />
          <input className="v-input grow" autoFocus placeholder="Find text in this document" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100} aria-label="Find in document" />
          <span className="faint vw-small" aria-live="polite">{searchError || (query ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : '')}</span>
          <button type="button" className="v-btn quiet icon sm" onClick={() => { setFindOpen(false); setQuery('') }} aria-label="Close find"><X size={16} /></button>
        </div>
      )}
      {quarantined && !redacting && (
        <div className="vw-bar vw-quarantined" role="status">
          <ShieldOff size={18} aria-hidden />
          <span className="grow vw-small"><strong>Quarantined.</strong> Everyone else sees it as temporarily unavailable. You can read and correct it; print, download, tags, comments and level changes wait until it is released.</span>
        </div>
      )}
      {!redacting && can('REQUEST_SENSITIVE_ACCESS') && <SealedOriginalBar documentId={doc.id} revision={renderRevision} />}
      {redacting && (
        <div className="vw-bar vw-redacting">
          <ShieldAlert size={18} aria-hidden />
          <span className="grow vw-small"><strong>Redaction mode.</strong> Drag to mark regions. Marks are drafts until confirmed.</span>
        </div>
      )}

      <div className="vw-body">
        {railInline && (railFolded
          ? <div className="vw-fold-rail"><button type="button" className="v-btn quiet icon sm" onClick={() => setRailFolded(false)} aria-label="Show document list" title="Show document list"><PanelLeftOpen size={16} /></button></div>
          : <nav className="vw-docs" aria-label="Record documents">{rail(() => setRailFolded(true))}</nav>)}
        <PageStage docKey={doc.id + ':' + renderRevision} scrollKey={doc.id} pageTotal={pageTotal} ready={!!viewingId}
          loadPage={loadPage}
          zoom={zoom} onZoom={setZoom} page={page} onPage={setPage} controls={controls} keys={!overlayOpen}
          overlay={overlay} drawing={redacting} onSwipe={swipeDoc}
          pointer={(p) => ({ onPointerDown: onDown(p), onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp })}
          before={<>
            {asking && <RequestPopover kind={asking} doc={doc} onClose={() => setAsking(null)} onSent={() => { setAsking(null); refreshRequests(); setInfoTab('requests'); toast({ title: 'Request sent', detail: 'A Business admin approves it. You will see it under Requests.' }) }} />}
            {levelOpen && <LevelDialog record={record} doc={doc} initialScope="document" inline onClose={() => setLevelOpen(false)} onChanged={levelChanged} />}
            {viewerFailure && <div className="vw-note">{viewerFailure.retry
              ? <ErrorCard title="This document didn't open." sentence={viewerFailure.text} onRetry={() => setOpenRevision((n) => n + 1)} />
              : <div className="v-callout" role="alert">{viewerFailure.text}</div>}</div>}
            {viewerLoading && <div className="vw-note"><Loading label="Opening secure document…" /></div>}
          </>}>
          {redacting && (
            <div className="vw-redact-bar">
              <span className="grow"><strong>{marks.length}</strong> region{marks.length === 1 ? '' : 's'} marked</span>
              <button type="button" className="v-btn sm" onClick={() => { setRedacting(false); setMarks([]) }}>Cancel</button>
              <button type="button" className="v-btn danger sm" disabled={marks.length === 0} onClick={() => setReview(true)}>Review</button>
            </div>
          )}
        </PageStage>
        {infoInline && (infoFolded
          ? <div className="vw-fold-rail right"><button type="button" className="v-btn quiet icon sm" onClick={() => setInfoFolded(false)} aria-label="Show details" title="Show details"><PanelRightOpen size={16} /></button></div>
          : <aside className="vw-panel" aria-label="Document information">{info(false, () => setInfoFolded(true))}</aside>)}
      </div>

      {infoOpen && (
        <Drawer eyebrow={doc.kind} title="Document information" sheet={!mid} onClose={() => setInfoOpen(false)}>
          {mayTakeOut && (can('DOWNLOAD_CURRENT_PDF') || can('PRINT_DOCUMENT')) && (
            <div className="row wrap vw-actions-sm" style={{ gap: 8 }}>
              {mayTakeOut && can('DOWNLOAD_CURRENT_PDF') && <button type="button" className="v-btn sm" disabled={actionBusy} onClick={download}><Download size={16} aria-hidden />Download</button>}
              {mayTakeOut && can('PRINT_DOCUMENT') && <button type="button" className="v-btn sm" disabled={actionBusy} onClick={print}><Printer size={16} aria-hidden />Print</button>}
            </div>
          )}
          {mayAsk && <div className="row wrap vw-actions-sm" style={{ gap: 8 }}>{takeOutButton('DOWNLOAD')}{takeOutButton('PRINT')}</div>}
          {info(true)}
        </Drawer>
      )}
      {docsOpen && <Drawer eyebrow="Record documents" title={record.identifiers[0].value} sheet onClose={() => setDocsOpen(false)}><div className="vw-rail-sheet">{rail()}</div></Drawer>}
      {quarantining && <QuarantineDialog documents={[{ id: doc.id, label: kind }]} initialId={doc.id} onClose={() => setQuarantining(false)} onDone={() => {
        setQuarantining(false)
        void fetchRecord(record.ref).then((x) => setRecords((prev) => prev.map((y) => (y.ref === x.recordRef ? toRecord(x) : y)))).catch(() => { /* the viewer keeps what it showed */ })
      }} />}
      {itLookOpen && <ItLookDialog doc={doc} record={record} onClose={() => setItLookOpen(false)} onGranted={(l) => {
        setItLookOpen(false); setLooksRevision((n) => n + 1)
        toast({ title: 'IT can look now', detail: `${l.grantedTo} can read this document for ${l.minutes} minutes. End it any time under Activity.` })
      }} />}
      {review && <RedactionReview doc={doc} marks={marks} onCancel={() => setReview(false)} onApply={applyRedaction} busy={actionBusy} failure={redactionFailure} />}
    </div>
  )
}

function RedactionReview({ doc, marks, onCancel, onApply, busy, failure }: { doc: Doc; marks: Redaction[]; onCancel: () => void; onApply: (reason: string) => void; busy: boolean; failure: string }) {
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const pages = [...new Set(marks.map((m) => m.page))].sort((a, b) => a - b)
  const ready = reason.trim().length >= 10 && confirmed
  return (
    <Dialog title="Apply permanent redaction" onClose={onCancel}
      footer={<><button type="button" className="v-btn" onClick={onCancel}>Back to marking</button><button type="button" className="v-btn danger" disabled={!ready || busy} onClick={() => onApply(reason.trim())}>{busy ? 'Applying…' : 'Apply permanent redaction'}</button></>}>
      <Callout tone="bad" title="This permanently replaces the current PDF">
        Marked areas are removed for every user and the original is not kept. Use this only to remove content that should never have been stored. If the document is on legal hold, a Business admin must approve first, and the original stays sealed until the hold is released.
      </Callout>
      <dl className="v-kv">
        <div><dt>Document</dt><dd>{doc.kind} · <span className="mono">{doc.id}</span></dd></div>
        <div><dt>Regions</dt><dd>{marks.length} on page{pages.length === 1 ? '' : 's'} {pages.join(', ')}</dd></div>
      </dl>
      <label className="v-field">
        <span>Corrective reason<span className="v-hint">Required</span></span>
        <textarea className="v-textarea" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Member SSN captured in error on page 1, section 4." />
        <small>{reason.trim().length < 10 ? 'At least 10 characters. Kept with the redaction, not in the audit.' : `${reason.trim().length}/500`}</small>
      </label>
      <label className="v-check">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        <span>I understand this cannot be undone and will be attributed to me in the audit trail.</span>
      </label>
      {failure && <Callout tone="warn" title="Redaction failed">{failure}</Callout>}
    </Dialog>
  )
}
