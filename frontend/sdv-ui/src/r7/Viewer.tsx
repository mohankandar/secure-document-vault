import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Download, Eraser, Maximize2, Minus, PanelLeftClose, PanelLeftOpen, PanelRight, Plus, Printer, Search, ShieldAlert, ShieldOff, Sparkles, X } from 'lucide-react'
import { useStore } from './store'
import { BUSINESS_LIMITS, type Doc, type RecordItem, type Redaction } from './model'
import { ApiRequestError } from '../api'
import { failureText } from './CardError'
import { Badge, Callout, Dialog, Drawer, Tabs, TechDetails, actorWords, auditEventLabel, fmtDate, fmtDateTime, fmtRel, fmtShortDate, SensitiveMark } from './ui'
import { SealedOriginalBar } from './SealedOriginal'
import { viewerMetadata, viewerPage, viewerSearch, record as fetchRecord, toRecord, documentActivity, type LiveDocumentActivity, type ViewerSearch, documentTags, documentComments, createDocumentTag, createDocumentComment, type LiveTag, type LiveComment, secureDownload, recordPrintEvent, permanentRedaction, viewerPreviews, myRequests, documentLevelHistory, LEVEL_NAMES, type MyRequest, type LevelHistoryEntry } from './liveApi'
import { LOCKED_MESSAGE, LevelBadge, LevelDialog, RequestItem, RequestPopover, pendingOf, recordWord, validGrant, whenWords } from './Sensitivity'
import { markViewed, unseenDecisions, useSeenRevision } from './Notices'
import { QuarantineDialog } from './Quarantine'
import { UNAVAILABLE_SENTENCE } from './quarantineWords'
import { GreyedAction } from './recordMarks'
import { actionState, readsOnly } from './readOnlyActions'

type Zoom = 'width' | 'page' | number
type InfoTab = 'ask' | 'details' | 'requests' | 'comments' | 'tags' | 'activity'

const showDevelopmentUtilities = import.meta.env.DEV

/** The server refused an action (e.g. permissions changed mid-session). Plain words, no codes. */
export const REFUSED = { title: "You can't do this", detail: "Your role doesn't allow it. Ask your Business admin if you need it." }
export const isRefused = (e: unknown) => e instanceof ApiRequestError && e.status === 403
/**
 * Task 0043: a document action's failure in the catalog's words, with the code, and the reference when Vero itself
 * failed (SDV-DOC-003 and the others); the raw error goes to the console only. Task 0044: through the shared helper
 * (errorWords), which keeps these DOC words; other failures get its four kinds.
 */
const docFailure = (what: string, e: unknown) => failureText(what, e)
const errorText = (e: unknown) => (isRefused(e) ? `${REFUSED.title}. ${REFUSED.detail}` : docFailure('Viewer action failed', e))

/** Short words written in capitals in a document's kind ("borrower-id.pdf" -> "Borrower ID"). */
const ACRONYMS = new Set(['id', 'ssn', 'vin', 'kyc', 'w2', 'w9', 'irs', 'llc', 'usa', 'uk', 'eu'])
/** A readable document kind from its file name: "loan-agreement.pdf" -> "Loan agreement", "borrower-id.pdf" -> "Borrower ID". */
export const docKind = (filename: string) => {
  const base = filename.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!base) return filename
  const name = base.split(' ').map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w)).join(' ')
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const DOCS_FOLDED_KEY = 'sdv.r7.viewer.docsFolded'
const readFolded = () => { try { return window.localStorage.getItem(DOCS_FOLDED_KEY) === 'true' } catch { return false } }
const PREVIEW_CHUNK = 12

export function Viewer({ record, results, docId, onClose, recordTitle, backLabel = 'Results' }: { record: RecordItem; results: RecordItem[]; docId: string; onClose: () => void; /** Same title as the record panel. */ recordTitle?: string; backLabel?: string }) {
  const { can, setOpenDocId, setSelectedRef, setRecords, toast, heldRoles } = useStore()
  // Task 0112 item 6: the Business admin reads only; Download, Print and Quarantine show greyed ("Ask a Document steward").
  const reader = readsOnly(heldRoles.map((r) => r.id))
  const listed = record.docs.find((d) => d.id === docId) ?? record.docs[0]
  // Task 0049: the file name as the server names it when the document opens (the quarantine review list has none).
  const [openedName, setOpenedName] = useState('')
  const doc = openedName && openedName !== listed.filename ? { ...listed, filename: openedName } : listed
  const [pageCount, setPageCount] = useState(0)
  // This opening's ID from the server; page requests send it so each page is recorded once per viewing (task 0007).
  const [viewingId, setViewingId] = useState('')
  const [viewerFailure, setViewerFailure] = useState('')
  const [viewerLoading, setViewerLoading] = useState(true)
  const [searchResults, setSearchResults] = useState<ViewerSearch | null>(null)
  const [searchError, setSearchError] = useState('')
  const docIndex = record.docs.findIndex((d) => d.id === doc.id)
  const recIndex = results.findIndex((r) => r.ref === record.ref)

  // Canvas board 4: the whole page height, about 600px wide at 1440 × 900.
  const [zoom, setZoom] = useState<Zoom>('page')
  const [page, setPage] = useState(1)
  const [findOpen, setFindOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [infoOpen, setInfoOpen] = useState(false)
  const [docsOpen, setDocsOpen] = useState(false)
  const [infoTab, setInfoTab] = useState<InfoTab>('details')
  const [redacting, setRedacting] = useState(false)
  const [marks, setMarks] = useState<Redaction[]>([])
  const [review, setReview] = useState(false)
  const [canvasSize, setCanvasSize] = useState({ w: 800, h: 700 })
  const pageTotal = pageCount || doc.pages
  const canvasRef = useRef<HTMLDivElement>(null)
  const sheetRefs = useRef<(HTMLDivElement | null)[]>([])
  const drawRef = useRef<{ page: number; x0: number; y0: number; el: HTMLDivElement } | null>(null)
  const [drawing, setDrawing] = useState<Redaction | null>(null)
  // Task 0029: Escape closes an open request or level dialog first, not the viewer.
  const askingRef = useRef(false)
  const levelOpenRef = useRef(false)

  useEffect(() => {
    let active = true
    setPage(1); setPageCount(0); setSearchResults(null); setQuery(''); setViewerFailure(''); setViewerLoading(true)
    canvasRef.current?.scrollTo({ top: 0 })
    setViewingId(''); setOpenedName('')
    viewerMetadata(doc.id).then(m => { if(active){setViewingId(m.viewingId ?? '');setPageCount(m.pageCount);setOpenedName(m.originalFilename ?? '')} })
      // Task 0029, item 5: a document this person can't open says only that (SDV-SEN-008), nothing about the document.
      // Task 0049: a quarantined one says only that it is temporarily unavailable (SDV-QUA-001), never its level or why.
      .catch(e => {if(active)setViewerFailure(e instanceof ApiRequestError && e.code === 'SDV-SEN-008' ? LOCKED_MESSAGE + '.' : e instanceof ApiRequestError && e.code === 'SDV-QUA-001' ? UNAVAILABLE_SENTENCE : docFailure('Viewer: document did not open', e))})
      .finally(() => {if(active)setViewerLoading(false)})
    return () => {active=false}
  }, [doc.id])
  useEffect(() => {
    const term=query.trim()
    if(!term){setSearchResults(null);setSearchError('');return}
    if(term.length>100){setSearchError('Search is limited to 100 characters');return}
    if(!viewingId)return
    let active=true
    viewerSearch(doc.id,term,viewingId).then(r=>{if(active){setSearchResults(r);setSearchError('')}})
      .catch(e=>{if(active){setSearchResults(null);setSearchError(docFailure('Viewer: find in document failed', e))}})
    return ()=>{active=false}
  },[doc.id,query,viewingId])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setCanvasSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const root = canvasRef.current
    if (!root) return
    let frame = 0
    const sync = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const top = root.getBoundingClientRect().top + root.clientHeight * .28
        let nearest = 1
        let distance = Number.POSITIVE_INFINITY
        sheetRefs.current.forEach((el, index) => {
          if (!el) return
          const r = el.getBoundingClientRect()
          const d = top < r.top ? r.top - top : top > r.bottom ? top - r.bottom : 0
          if (d < distance) { distance = d; nearest = index + 1 }
        })
        setPage(nearest)
      })
    }
    root.addEventListener('scroll', sync, { passive: true })
    sync()
    return () => { root.removeEventListener('scroll', sync); cancelAnimationFrame(frame) }
  }, [doc.id, pageTotal, zoom])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !review && !infoOpen && !docsOpen && !askingRef.current && !levelOpenRef.current) { if (redacting) setRedacting(false); else onClose() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose, redacting, review, infoOpen, docsOpen])

  const sheetWidth = zoom === 'width' ? Math.min(canvasSize.w - 24, 980) : zoom === 'page' ? Math.min((canvasSize.h + 120) * (8.5 / 11), canvasSize.w - 24) /* the stage's height less its 24px top margin; the page bar floats over the page's foot, as on the canvas */ : 816 * zoom
  const zoomPct = Math.round((sheetWidth / 816) * 100)
  const stepZoom = (dir: 1 | -1) => setZoom(Math.min(2.5, Math.max(0.5, Math.round((sheetWidth / 816 + dir * 0.25) * 4) / 4)))
  const goPage = (p: number) => { const n = Math.min(pageTotal, Math.max(1, p)); sheetRefs.current[n - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setPage(n) }

  const matchCount = searchResults?.totalMatches ?? 0
  useEffect(() => { const first=searchResults?.pages[0]?.pageNumber; if(first) goPage(first) }, [searchResults])
  useEffect(() => {
    const nav = document.querySelector('.vw-docs') as HTMLElement | null
    const active = nav?.querySelector('.vw-thumbs [aria-current="true"]') as HTMLElement | null
    if (!nav || !active) return
    const navBox = nav.getBoundingClientRect(), item = active.getBoundingClientRect()
    if (item.top < navBox.top || item.bottom > navBox.bottom) nav.scrollTop += item.top - navBox.top - nav.clientHeight / 2
  }, [page])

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
  useEffect(() => { setAsking(null); setLevelOpen(false) }, [doc.id])
  askingRef.current = !!asking
  levelOpenRef.current = levelOpen

  const [actionBusy,setActionBusy] = useState(false)
  const [redactionFailure,setRedactionFailure] = useState('')
  // Task 0071: an approved print whose pages didn't all arrive: the next try uses it again instead of another approval.
  const unfinishedPrint = useRef<{doc:string;id:string}|null>(null)
  const [renderRevision,setRenderRevision] = useState(0)
  const download = async () => {
    if(actionBusy)return
    setActionBusy(true)
    try {
      const blob=await secureDownload(doc.id)
      const url=URL.createObjectURL(blob)
      const a=document.createElement('a')
      a.href=url;a.download=doc.filename;a.click()
      window.setTimeout(()=>URL.revokeObjectURL(url),30000)
      toast({title:'Document downloaded'})
    } catch(e){failed('Download failed',e)}
    finally{setActionBusy(false);if(highlyConfidential)refreshRequests()}
  }
  const print = async () => {
    if(actionBusy||!viewingId)return
    setActionBusy(true)
    try {
      // Print the authorized rendered pages, without requesting the raw PDF download.
      // Task 0063: two pages at a time, so printing a long document leaves room for others.
      // Task 0071: a Highly Confidential print is recorded first (it uses the approval); its ID gets the pages in print quality.
      let printId:string|undefined
      if(highlyConfidential){
        printId=unfinishedPrint.current?.doc===doc.id?unfinishedPrint.current.id:(await recordPrintEvent(doc.id)).printId
        unfinishedPrint.current={doc:doc.id,id:printId}
      }
      const images:Blob[]=[]
      for(let first=1;first<=pageTotal;first+=2)images.push(...await Promise.all(Array.from({length:Math.min(2,pageTotal-first+1)},(_,i)=>viewerPage(doc.id,first+i,printId?2:1,viewingId,printId))))
      const urls=images.map(b=>URL.createObjectURL(b))
      const frame=document.createElement('iframe')
      frame.setAttribute('title','Print document')
      frame.style.position='fixed';frame.style.width='0';frame.style.height='0';frame.style.border='0'
      document.body.appendChild(frame)
      const win=frame.contentWindow
      if(!win)throw new Error('Print view unavailable')
      win.document.open()
      win.document.write('<!doctype html><html><head><title>Print document</title><style>body{margin:0}img{display:block;width:100%;page-break-after:always;break-after:page}@page{margin:0}</style></head><body>'+urls.map(u=>'<img src="'+u+'"/>').join('')+'</body></html>')
      win.document.close()
      await Promise.all(Array.from(win.document.images).map(image=>image.decode()))
      if(!printId)await recordPrintEvent(doc.id)
      unfinishedPrint.current=null
      win.focus();win.print()
      window.setTimeout(()=>{frame.remove();urls.forEach(u=>URL.revokeObjectURL(u))},60000)
    }catch(e){if(e instanceof ApiRequestError&&e.code==='SDV-DOC-014')unfinishedPrint.current=null;failed('Print failed',e)}
    finally{setActionBusy(false);if(highlyConfidential)refreshRequests()}
  }
  const startRedact = () => {
    if(actionBusy)return
    setMarks([]);setRedactionFailure('');setRedacting(true);setInfoOpen(false)
  }

  const toPct = (e: RPointerEvent, el: HTMLDivElement) => { const r = el.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 } }
  const onDown = (p: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (!redacting || (e.target as HTMLElement).closest('button')) return
    if (e.button !== 0) return
    const { x, y } = toPct(e, e.currentTarget)
    if(x < 0 || y < 0 || x > 100 || y > 100)return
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
    if(actionBusy || !can('PERMANENT_REDACTION'))return
    setActionBusy(true);setRedactionFailure('')
    try {
      const done = await permanentRedaction(doc.id,reason,marks.map(m=>({pageNumber:m.page,x:m.x/100,y:m.y/100,width:m.w/100,height:m.h/100})))
      setMarks([]);setRedacting(false);setReview(false);setQuery('');setSearchResults(null)
      if (done.status === 'APPROVAL_REQUESTED') { refreshRequests(); toast({ title: 'Sent for approval', detail: 'This document is on legal hold. A Business admin approves the redaction first; nothing was changed yet.' }); return }
      setRenderRevision(n=>n+1)
      setPageCount(0)
      viewerMetadata(doc.id).then(m=>{setViewingId(m.viewingId ?? '');setPageCount(m.pageCount)}).catch(e=>setViewerFailure(docFailure('Viewer: document did not reopen', e)))
      toast({title:'Permanent corrective redaction completed'})
    }catch(e){setRedactionFailure(errorText(e)); if(isRefused(e))failed('Redaction failed',e)}
    finally{setActionBusy(false)}
    return


  }

  const [recordLoading, setRecordLoading] = useState(false)
  const switchRecord = async (dir: 1 | -1) => {
    const next = results[recIndex + dir]
    if (!next || recordLoading) return
    setRecordLoading(true)
    try {
      const loaded = next.docs.length ? next : toRecord(await fetchRecord(next.ref))
      if (!loaded.docs.length) { toast({ tone: 'bad', title: 'This record has no viewable documents' }); return }
      setRecords(prev => prev.map(r => r.ref === loaded.ref ? loaded : r))
      setSelectedRef(loaded.ref)
      setOpenDocId(loaded.docs[0].id)
    } catch (e) { toast({ tone: 'bad', title: "The next record didn't open", detail: docFailure('Viewer: next record did not open', e) }) }
    finally { setRecordLoading(false) }
  }
  const switchDoc = (id: string) => { setOpenDocId(id); setDocsOpen(false) }

  // Real page previews, loaded in chunks of PREVIEW_CHUNK only for pages whose thumbnail is on screen
  // (so only while the column or the phone drawer is open). On failure the list falls back to plain boxes.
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

  // The left column folds away on wide screens; the choice is remembered in this browser.
  const [folded, setFolded] = useState(readFolded)
  const setFold = (next: boolean) => { setFolded(next); try { window.localStorage.setItem(DOCS_FOLDED_KEY, String(next)) } catch { /* storage unavailable */ } }

  const title = recordTitle || record.title
  const kind = docKind(doc.filename)
  // Task 0026: a Highly Confidential document is printed or downloaded only with an approval (SDV-SEN-009 otherwise), so
  // Download and Print are not offered for it. A missing level is treated the same way (fail closed).
  // Task 0049: while quarantined, a reviewer reads and corrects only: no print, download, level change, tag or comment.
  const quarantined = !!doc.quarantined
  const mayTakeOut = !quarantined && (doc.level === 'STANDARD' || doc.level === 'CONFIDENTIAL')
  // Task 0029 (board Sens-Viewer): a Restricted Steward sees "Request download" and "Request print" instead; once one is
  // approved the button reads "Download (approved, use by …)" and works once (the server uses the approval up).
  const highlyConfidential = doc.level === 'HIGHLY_CONFIDENTIAL'
  const mayAsk = !quarantined && highlyConfidential && can('REQUEST_SENSITIVE_ACCESS')
  const grant = (kind: 'PRINT' | 'DOWNLOAD') => (mayAsk ? validGrant(requests, doc.id, kind) : null)
  const waiting = (kind: 'PRINT' | 'DOWNLOAD') => (mayAsk ? pendingOf(requests, doc.id, kind) : null)
  const takeOutButton = (kind: 'PRINT' | 'DOWNLOAD', extra = '') => {
    const word = kind === 'DOWNLOAD' ? 'Download' : 'Print'
    const Icon = kind === 'DOWNLOAD' ? Download : Printer
    const g = grant(kind)
    if (g) return <button type="button" className={`v-btn sm ${extra}`} disabled={actionBusy} onClick={kind === 'DOWNLOAD' ? download : print}><Icon size={16} aria-hidden />{word} (approved, use by {whenWords(g.expiresAt)})</button>
    if (waiting(kind)) return <button type="button" className={`v-btn sm ${extra}`} disabled title="Waiting for a Business admin">{word} requested</button>
    return <button type="button" className={`v-btn sm v-req-open ${extra}`} aria-expanded={asking === kind} aria-pressed={asking === kind} onClick={() => setAsking(asking === kind ? null : kind)}>Request {word.toLowerCase()}</button>
  }
  const levelChanged = (scope: 'document' | 'record', r: { outcome: string; level: NonNullable<Doc['level']>; canStillOpen: boolean }) => {
    setLevelOpen(false)
    if (r.outcome !== 'APPLIED') {
      toast({ title: 'Request sent', detail: 'A Business admin approves it before the level changes.' })
      refreshRequests(); setInfoTab('requests')
      return
    }
    const stillOpen = scope === 'document' ? r.canStillOpen : (r.level !== 'HIGHLY_CONFIDENTIAL' || can('VIEW_HIGHLY_CONFIDENTIAL'))
    toast({ title: `${scope === 'document' ? 'Document' : 'Record'} raised to ${LEVEL_NAMES[r.level]}`, detail: stillOpen ? undefined : "You can no longer open this document." })
    void fetchRecord(record.ref).then((x) => setRecords((prev) => prev.map((y) => (y.ref === x.recordRef ? toRecord(x) : y)))).catch(() => { /* the list keeps what it showed */ })
    if (!stillOpen) onClose()
  }

  const docsNav = (inDrawer: boolean) => (
    <>
      <div className="stack" style={{ gap: 8 }}>
        <div className="row between">
          <span className="eyebrow">Record {recIndex >= 0 ? `${recIndex + 1} of ${results.length}` : ''}</span>
          <span className="row" style={{ gap: 2 }}>
            <button type="button" className="v-btn quiet icon sm" disabled={recordLoading || recIndex <= 0} onClick={() => switchRecord(-1)} aria-label="Previous record"><ChevronLeft size={16} /></button>
            <button type="button" className="v-btn quiet icon sm" disabled={recordLoading || recIndex < 0 || recIndex >= results.length - 1} onClick={() => switchRecord(1)} aria-label="Next record"><ChevronRight size={16} /></button>
            {!inDrawer && <button type="button" className="v-btn quiet icon sm" onClick={() => setFold(true)} aria-label="Hide document list" title="Hide document list"><PanelLeftClose size={16} /></button>}
          </span>
        </div>
        <div className="ws-ids stacked">{record.identifiers.map((i) => <div key={i.label}><span>{i.label}<SensitiveMark on={i.sensitive} /></span><strong title={i.value}>{i.value}</strong></div>)}</div>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <span className="eyebrow">Documents · {record.docs.length}</span>
        {record.docs.map((d) => (
          <button key={d.id} type="button" className="vw-thumb" aria-current={d.id === doc.id} onClick={() => switchDoc(d.id)}>
            <span className="grow" style={{ minWidth: 0 }}><strong className="truncate">{docKind(d.id === doc.id ? doc.filename : d.filename)}</strong>{(() => { const pages = d.id === doc.id && pageTotal ? pageTotal : d.pages; return [pages > 0 ? `${pages} page${pages === 1 ? '' : 's'}` : `received ${fmtShortDate(d.ingestedAt)}`, d.redacted ? 'redacted' : ''].filter(Boolean).join(' · ') })()}</span>
          </button>
        ))}
      </div>
      {pageTotal > 1 && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="eyebrow">Pages</span>
          <div className="vw-pages">
            {Array.from({ length: pageTotal }, (_, i) => (
              <PageThumb key={doc.id + ':' + renderRevision + ':' + (i + 1)} page={i + 1} current={page === i + 1} src={previews[i + 1]} failed={previewsFailed} ready={!!viewingId}
                onVisible={needPreview} onOpen={() => { goPage(i + 1); setDocsOpen(false) }} />
            ))}
          </div>
        </div>
      )}
    </>
  )

  return (
    <div className="vw" role="dialog" aria-modal="true" aria-label={`${kind}, ${record.identifiers[0].value}`}>
      <div className="vw-bar">
        <button type="button" className="v-btn quiet sm vw-back" onClick={onClose} aria-label={`Back to ${backLabel.toLowerCase()}`}><ArrowLeft size={18} aria-hidden /><span className="vw-label">{backLabel}</span></button>
        <span className="vw-sep vw-hide-sm" aria-hidden />
        <button type="button" className="vw-title" style={{ border: 0, background: 'none', textAlign: 'left', cursor: 'pointer', flex: '0 1 auto', minWidth: 0 }} onClick={() => setDocsOpen(true)} aria-label={`${kind} · ${title}. Switch document`}>
          <strong className="truncate">{kind} · {title}</strong>
          <span className="truncate mono">{record.identifiers[0].value} · {doc.filename} · {docIndex + 1} of {record.docs.length} document{record.docs.length === 1 ? '' : 's'}</span>
        </button>
        {/* Task 0029: the document's level next to its title (the effective level). */}
        {doc.level && <span className="vw-level"><LevelBadge level={doc.level} lock={doc.level === 'HIGHLY_CONFIDENTIAL'} /></span>}
        <span className="grow" aria-hidden />
        <div className="vw-group">
          <button type="button" className="v-btn sm" aria-pressed={findOpen} onClick={() => setFindOpen((f) => !f)} aria-label="Find in document"><Search size={16} aria-hidden /><span className="vw-label">Find</span></button>
          {mayTakeOut && can('DOWNLOAD_CURRENT_PDF') && <button type="button" className="v-btn sm vw-hide-sm" disabled={actionBusy} onClick={download}><Download size={16} aria-hidden />Download</button>}
          {mayTakeOut && can('PRINT_DOCUMENT') && <button type="button" className="v-btn sm vw-hide-sm" disabled={actionBusy} onClick={print}><Printer size={16} aria-hidden />Print</button>}
          {mayTakeOut && actionState(can('DOWNLOAD_CURRENT_PDF'), reader) === 'greyed' && <GreyedAction className="vw-hide-sm" icon={<Download size={16} aria-hidden />} label="Download" />}
          {mayTakeOut && actionState(can('PRINT_DOCUMENT'), reader) === 'greyed' && <GreyedAction className="vw-hide-sm" icon={<Printer size={16} aria-hidden />} label="Print" />}
          {mayAsk && takeOutButton('DOWNLOAD', 'vw-hide-sm')}
          {mayAsk && takeOutButton('PRINT', 'vw-hide-sm')}
          {can('QUARANTINE_DOCUMENTS') && !quarantined && !record.ref.startsWith('quarantine:') && <button type="button" className="v-btn sm vw-hide-sm" onClick={() => setQuarantining(true)}><ShieldOff size={16} aria-hidden />Quarantine</button>}
          {actionState(can('QUARANTINE_DOCUMENTS'), reader) === 'greyed' && !quarantined && !record.ref.startsWith('quarantine:') && <GreyedAction className="vw-hide-sm" icon={<ShieldOff size={16} aria-hidden />} label="Quarantine" />}
          {stewardView && !quarantined && <><span className="vw-sep vw-hide-sm" aria-hidden /><button type="button" className="v-btn sm" aria-haspopup="dialog" onClick={() => { setAsking(null); setLevelOpen(true) }}>Level<ChevronDown size={14} aria-hidden /></button></>}
          {can('PERMANENT_REDACTION') && <button type="button" className="v-btn sm vw-redact" disabled={actionBusy} aria-pressed={redacting} onClick={startRedact} aria-label="Redact"><Eraser size={16} aria-hidden /><span className="vw-label">Redact</span></button>}
          <button type="button" className="v-btn quiet icon vw-panel-toggle" aria-pressed={infoOpen} onClick={() => setInfoOpen(true)} aria-label="Document information"><PanelRight size={18} /></button>
        </div>
      </div>
      {findOpen && (
        <div className="vw-bar" style={{ minHeight: 52 }}>
          <Search size={16} aria-hidden className="faint" style={{ marginLeft: 8 }} />
          <input className="v-input grow" autoFocus placeholder="Find text in this document" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100} aria-label="Find in document" style={{ border: 0, boxShadow: 'none', background: 'transparent' }} />
          <span className="faint" style={{ fontSize: 13, whiteSpace: 'nowrap' }} aria-live="polite">{searchError || (query ? `${matchCount} match${matchCount === 1 ? '' : 'es'}` : '')}</span>
          <button type="button" className="v-btn quiet icon sm" onClick={() => { setFindOpen(false); setQuery('') }} aria-label="Close find"><X size={16} /></button>
        </div>
      )}
      {quarantined && !redacting && (
        <div className="vw-bar vw-quarantined" role="status">
          <ShieldOff size={18} aria-hidden />
          <span className="grow" style={{ fontSize: 13 }}><strong>Quarantined.</strong> Everyone else sees it as temporarily unavailable. You can read and correct it; print, download, tags, comments and level changes wait until it is released.</span>
        </div>
      )}
      {!redacting && can('REQUEST_SENSITIVE_ACCESS') && <SealedOriginalBar documentId={doc.id} revision={renderRevision} />}
      {redacting && (
        <div className="vw-bar" style={{ minHeight: 48, background: 'var(--danger-soft)', borderColor: 'color-mix(in oklab, var(--danger) 30%, transparent)' }}>
          <ShieldAlert size={18} aria-hidden style={{ color: 'var(--danger)', marginLeft: 8, flex: 'none' }} />
          <span className="grow" style={{ fontSize: 13 }}><strong>Redaction mode.</strong> Drag to mark regions. Marks are drafts until confirmed.</span>
        </div>
      )}

      <div className="vw-body">
        {folded
          ? <div className="vw-docs-rail"><button type="button" className="v-btn quiet icon sm" onClick={() => setFold(false)} aria-label="Show document list" title="Show document list"><PanelLeftOpen size={16} /></button></div>
          : <nav className="vw-docs" aria-label="Record documents">{docsNav(false)}</nav>}
        <div className="vw-stage">
          {asking && <RequestPopover kind={asking} doc={doc} onClose={() => setAsking(null)} onSent={() => { setAsking(null); refreshRequests(); setInfoTab('requests'); toast({ title: 'Request sent', detail: 'A Business admin approves it. You will see it under Requests.' }) }} />}
          {levelOpen && <LevelDialog record={record} doc={doc} initialScope="document" inline onClose={() => setLevelOpen(false)} onChanged={levelChanged} />}
        <div className="vw-canvas" ref={canvasRef} style={{ position: 'relative' }}>
          {viewerFailure && <div className="v-callout" role="alert">{viewerFailure}</div>}
          {viewerLoading && <div className="v-callout" role="status">Opening secure document…</div>}
          {Array.from({ length: pageTotal }, (_, i) => {
            const p=i+1
            return <div key={p} data-page={p} ref={el => {sheetRefs.current[i]=el}} className="vw-sheet"
              style={{width:sheetWidth,maxWidth:'none',position:'relative',minHeight:Math.round(sheetWidth*1.25)}}
              aria-label={`Page ${p} of ${pageTotal}`}>
              <SecurePage key={doc.id+':'+renderRevision+':'+p} documentId={doc.id} viewingId={viewingId} page={p} scale={Math.min(2.5,Math.max(.5,sheetWidth/816))}
                scrollRoot={canvasRef} matches={searchResults?.pages.find(x=>x.pageNumber===p)?.matchCount ?? 0}
                highlights={searchResults?.highlights?.filter(h=>h.pageNumber===p) ?? []}
                redacting={redacting} marks={marks.filter(m=>m.page===p)} drawing={drawing?.page===p?drawing:null}
                onPointerDown={onDown(p)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}/>

            </div>
          })}
        </div>
          {redacting ? (
            <div className="vw-redact-bar" style={{ width: 'min(620px, 100%)' }}>
              <span className="grow" style={{ fontSize: 14 }}><strong>{marks.length}</strong> region{marks.length === 1 ? '' : 's'} marked</span>
              <button type="button" className="v-btn sm" onClick={() => { setRedacting(false); setMarks([]) }}>Cancel</button>
              <button type="button" className="v-btn danger sm" disabled={marks.length === 0} onClick={() => setReview(true)}>Review</button>
            </div>
          ) : (
            <div className="vw-redact-bar" style={{ padding: 6, gap: 2, background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--line)' }} role="toolbar" aria-label="Page and zoom">
              <button type="button" className="v-btn quiet icon sm" onClick={() => goPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={16} /></button>
              <span className="vw-page"><input value={page} inputMode="numeric" aria-label="Page number" onChange={(e) => { const n = Number(e.target.value); if (n) goPage(n) }} />/ {pageTotal}</span>
              <button type="button" className="v-btn quiet icon sm" onClick={() => goPage(page + 1)} disabled={page >= pageTotal} aria-label="Next page"><ChevronRight size={16} /></button>
              <span className="vw-sep" aria-hidden />
              <button type="button" className="v-btn quiet icon sm" onClick={() => stepZoom(-1)} aria-label="Zoom out"><Minus size={16} /></button>
              <span style={{ fontSize: 13, minWidth: 44, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{zoomPct}%</span>
              <button type="button" className="v-btn quiet icon sm" onClick={() => stepZoom(1)} aria-label="Zoom in"><Plus size={16} /></button>
              <button type="button" className="v-btn quiet sm" aria-pressed={zoom === 'width'} onClick={() => setZoom(zoom === 'width' ? 'page' : 'width')} aria-label={zoom === 'width' ? 'Fit page' : 'Fit width'}><Maximize2 size={14} aria-hidden /><span className="vw-hide-sm">{zoom === 'width' ? 'Fit width' : zoom === 'page' ? 'Fit page' : 'Fit'}</span></button>
            </div>
          )}
        </div>
        <aside className="vw-panel" aria-label="Document information"><DocInfo doc={{...doc,pages:pageTotal}} tab={infoTab} setTab={setInfoTab} requests={requests} record={record} /></aside>
      </div>

      {infoOpen && (
        <Drawer eyebrow={doc.kind} title="Document information" onClose={() => setInfoOpen(false)}>
          {mayTakeOut && (can('DOWNLOAD_CURRENT_PDF') || can('PRINT_DOCUMENT')) && (
            <div className="row wrap vw-actions-sm" style={{ gap: 8 }}>
              {mayTakeOut && can('DOWNLOAD_CURRENT_PDF') && <button type="button" className="v-btn sm" disabled={actionBusy} onClick={download}><Download size={16} aria-hidden />Download</button>}
              {mayTakeOut && can('PRINT_DOCUMENT') && <button type="button" className="v-btn sm" disabled={actionBusy} onClick={print}><Printer size={16} aria-hidden />Print</button>}
            </div>
          )}
          {mayAsk && <div className="row wrap vw-actions-sm" style={{ gap: 8 }}>{takeOutButton('DOWNLOAD')}{takeOutButton('PRINT')}</div>}
          <DocInfo doc={{...doc,pages:pageTotal}} tab={infoTab} setTab={setInfoTab} requests={requests} record={record} embedded />
        </Drawer>
      )}
      {docsOpen && <Drawer eyebrow="Record documents" title={record.identifiers[0].value} onClose={() => setDocsOpen(false)}>{docsNav(true)}</Drawer>}
      {quarantining && <QuarantineDialog documents={[{ id: doc.id, label: kind }]} initialId={doc.id} onClose={() => setQuarantining(false)} onDone={() => {
        setQuarantining(false)
        void fetchRecord(record.ref).then((x) => setRecords((prev) => prev.map((y) => (y.ref === x.recordRef ? toRecord(x) : y)))).catch(() => { /* the viewer keeps what it showed */ })
      }} />}
      {review && <RedactionReview doc={doc} marks={marks} onCancel={() => setReview(false)} onApply={applyRedaction} busy={actionBusy} failure={redactionFailure} />}
    </div>
  )
}

function SecurePage({documentId,viewingId,page,scale,scrollRoot,matches,highlights,redacting,marks,drawing,onPointerDown,onPointerMove,onPointerUp,onPointerCancel}:{
  documentId:string;viewingId:string;page:number;scale:number;scrollRoot:React.RefObject<HTMLDivElement>;
  matches:number;highlights:{pageNumber:number;x:number;y:number;width:number;height:number}[];
  redacting:boolean;marks:Redaction[];drawing:Redaction|null;
  onPointerDown:(e:RPointerEvent<HTMLDivElement>)=>void;onPointerMove:(e:RPointerEvent<HTMLDivElement>)=>void;
  onPointerUp:()=>void;onPointerCancel:()=>void
}) {
  const container=useRef<HTMLDivElement>(null)
  const [visible,setVisible]=useState(false)
  const [url,setUrl]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    const el=container.current
    const root=scrollRoot.current
    if(!el||!root)return
    const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))setVisible(true)},{
      root,rootMargin:'900px 0px'
    })
    obs.observe(el)
    return ()=>obs.disconnect()
  },[scrollRoot,documentId,page])
  useEffect(()=>{
    if(!visible||!viewingId)return
    let active=true
    viewerPage(documentId,page,Number(scale.toFixed(2)),viewingId).then(blob=>{
      const objectUrl=URL.createObjectURL(blob)
      if(active)setUrl(objectUrl)
      else URL.revokeObjectURL(objectUrl)
    }).catch(e=>{if(active)setError(docFailure('Viewer: page did not load', e))})
    return ()=>{active=false}
  },[visible,documentId,page,scale,viewingId])
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url])
  return <div ref={container} style={{width:'100%',minHeight:'inherit'}}>
    {url ? <div style={{position:'relative',width:'100%',lineHeight:0,touchAction:redacting?'none':'auto',cursor:redacting?'crosshair':'auto'}}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
      <img src={url} alt={`Document page ${page}`} style={{width:'100%',height:'auto',display:'block'}}/>
      {marks.map((m,i)=><div key={'mark-'+i} className="vw-mark" style={{position:'absolute',left:m.x+'%',top:m.y+'%',width:m.w+'%',height:m.h+'%',pointerEvents:'none'}}/>)}
      {drawing && <div className="vw-mark" style={{position:'absolute',left:drawing.x+'%',top:drawing.y+'%',width:drawing.w+'%',height:drawing.h+'%',pointerEvents:'none'}}/>}
      {highlights.map((h,i)=><div key={i} aria-hidden style={{position:'absolute',pointerEvents:'none',left:`${h.x*100}%`,top:`${h.y*100}%`,
        width:`${h.width*100}%`,height:`${h.height*100}%`,background:'rgba(255,213,47,.45)'}}/>)}
    </div> : <div className="v-callout" role="status">{error || `Loading page ${page}…`}</div>}
    {matches>0 && <span className="sr-only">{matches} text matches on page {page}</span>}
  </div>
}

function PageThumb({ page, current, src, failed, ready, onVisible, onOpen }: { page: number; current: boolean; src?: string; failed: boolean; ready: boolean; onVisible: (p: number) => void; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || src || failed || !ready) return
    const obs = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) onVisible(page) }, { rootMargin: '120px 0px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [page, src, failed, ready])
  return (
    <button ref={ref} type="button" className="vw-pagethumb" aria-current={current} aria-label={`Page ${page}`} onClick={onOpen}>
      {src ? <img src={src} alt="" /> : <span className="vw-pagebox" aria-hidden>{failed ? `Page ${page}` : ''}</span>}
      <span className="vw-pagenum" aria-hidden>{page}</span>
    </button>
  )
}

function RedactionReview({ doc, marks, onCancel, onApply, busy, failure }: { doc: Doc; marks: Redaction[]; onCancel: () => void; onApply: (reason: string) => void; busy:boolean; failure:string }) {
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const pages = [...new Set(marks.map((m) => m.page))].sort((a, b) => a - b)
  const ready = reason.trim().length >= 10 && confirmed
  return (
    <Dialog title="Apply permanent redaction" onClose={onCancel}
      footer={<><button type="button" className="v-btn" onClick={onCancel}>Back to marking</button><button type="button" className="v-btn danger" disabled={!ready || busy} onClick={() => onApply(reason.trim())}>{busy?'Applying…':'Apply permanent redaction'}</button></>}>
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

function DocInfo({ doc, tab, setTab, embedded, requests, record }: { doc: Doc; tab: InfoTab; setTab: (t: InfoTab) => void; embedded?: boolean; /** task 0029: the Steward's own requests */ requests: MyRequest[]; record: RecordItem }) {
  const { can, toast } = useStore()
  // Task 0029: who set the level. A higher record level sets it; otherwise the last change in the history (Stewards
  // read it), or the sending system when nobody has changed it.
  const stewardView = can('CHANGE_SENSITIVITY_LEVEL')
  const word = recordWord(record)
  // Task 0030 (0.3): this document's requests, and whole-contract requests for its record (marked "Whole contract").
  const primary = record.identifiers[0]?.value
  const mine = requests.filter((r) => r.documentId === doc.id
    || (r.scope === 'RECORD' && !!primary && r.sourceId === record.sourceId && r.primaryIdentifier === primary))
  // Task 0030 (item 7): decisions not looked at yet count on the Requests tab until the tab is opened.
  const subject = useStore().liveSession?.subject ?? ''
  useSeenRevision()
  const unseen = stewardView && subject ? unseenDecisions(subject, mine).length : 0
  useEffect(() => { if (tab === 'requests' && stewardView && subject) markViewed(subject, mine) }, [tab, stewardView, subject, mine.map((r) => r.requestId + r.status).join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const [history, setHistory] = useState<LevelHistoryEntry[] | null>(null)
  useEffect(() => {
    setHistory(null)
    if (!stewardView) return
    let active = true
    documentLevelHistory(doc.id).then((h) => { if (active) setHistory(h) }).catch(() => { if (active) setHistory(null) })
    return () => { active = false }
  }, [stewardView, doc.id, doc.level])
  const setBy = doc.level && doc.ownLevel && doc.level !== doc.ownLevel ? `The 's level` : history === null ? null : history[0] ? history[0].changedBy : 'Sending system'
  const [comment, setComment] = useState('')
  const [tag, setTag] = useState('')
  const [liveEvents,setLiveEvents] = useState<LiveDocumentActivity[]>([])
  const [includeViews,setIncludeViews] = useState(false)
  const [activityError,setActivityError] = useState('')
  useEffect(()=>{if(tab!=='activity')return;let active=true;setActivityError('');documentActivity(doc.id,includeViews).then(rows=>{if(active)setLiveEvents(rows)}).catch(e=>{if(active){setLiveEvents([]);setActivityError(docFailure('Viewer: activity did not load', e))}});return()=>{active=false}},[tab,doc.id,includeViews])
  const [liveTags,setLiveTags] = useState<LiveTag[]>([])
  const [liveComments,setLiveComments] = useState<LiveComment[]>([])
  const [metadataLoading,setMetadataLoading] = useState(false)
  const [metadataError,setMetadataError] = useState('')
  const [saving,setSaving] = useState(false)
  useEffect(()=>{
    if(tab!=='comments' && tab!=='tags') return
    let active=true
    setMetadataLoading(true);setMetadataError('')
    const task=tab==='comments'?documentComments(doc.id):documentTags(doc.id)
    task.then(items=>{if(!active)return;if(tab==='comments')setLiveComments(items as LiveComment[]);else setLiveTags(items as LiveTag[])})
      .catch(e=>{if(active)setMetadataError(docFailure('Viewer: comments or tags did not load', e))})
      .finally(()=>{if(active)setMetadataLoading(false)})
    return()=>{active=false}
  },[tab,doc.id])
  // Load comments when a document opens so the Comments tab shows its count (reading comments is not audited).
  useEffect(()=>{
    let active=true
    documentComments(doc.id).then(items=>{if(active)setLiveComments(items)}).catch(()=>{})
    return()=>{active=false}
  },[doc.id])
  const submitLiveComment=async()=>{
    const value=comment.trim()
    if(!value || saving)return
    setSaving(true);setMetadataError('')
    try{
      const saved=await createDocumentComment(doc.id,value)
      setLiveComments(items=>[...items,saved]);setComment('')
      toast({title:'Comment added'})
    }catch(e){setMetadataError(errorText(e))}
    finally{setSaving(false)}
  }
  const submitLiveTag=async()=>{
    const value=tag.trim()
    if(!value || saving)return
    if(liveTags.some(item=>item.tag.toLowerCase()===value.toLowerCase())){setMetadataError('Tag already applied');return}
    setSaving(true);setMetadataError('')
    try{
      const saved=await createDocumentTag(doc.id,value)
      setLiveTags(items=>[...items,saved]);setTag('')
      toast({title:'Tag added'})
    }catch(e){setMetadataError(errorText(e))}
    finally{setSaving(false)}
  }
  const body = (
    <>
      {tab === 'ask' && showDevelopmentUtilities && (
        <section className="vw-ask">
          <h2><Sparkles size={16} aria-hidden />Ask and Key terms <Badge tone="ok">Later release</Badge></h2>
          <p className="muted">Development marker: questions about this document and its key terms will sit here.</p>
        </section>
      )}
      {tab === 'details' && (
        <>
          <dl className="v-kv">
            <div><dt>File name</dt><dd className="mono">{doc.filename}</dd></div>
            <div><dt>Pages</dt><dd>{doc.pages || 'Not available'}</dd></div>
            <div><dt>Received</dt><dd>{fmtDateTime(doc.ingestedAt)}</dd></div>
            {doc.level && <div><dt>Sensitivity</dt><dd><LevelBadge level={doc.level} /></dd></div>}
            {setBy && <div><dt>Set by</dt><dd>{setBy}</dd></div>}
            {/* Keeping documents' own words: no end date means the rule keeps it forever. */}
            <div><dt>Keeping</dt><dd>{doc.expiresAt ? `Kept until ${fmtDate(doc.expiresAt)}` : 'Kept forever'}</dd></div>
            <div><dt>Protection</dt><dd>Encrypted at rest · served page-by-page to authorized sessions</dd></div>
            {doc.redacted && <div><dt>Corrections</dt><dd>Redacted (permanent)</dd></div>}
          </dl>
          {stewardView && mine.length > 0 && (
            <div className="stack" style={{ gap: 8 }}><h3 className="vw-h3">Your requests</h3>
              <ul className="v-reqs">{mine.slice(0, 3).map((r) => <RequestItem key={r.requestId} r={r} word={word} />)}</ul>
            </div>
          )}
          <TechDetails flat hint="document and submission IDs">
            <dl className="v-kv">
              <div><dt>Document ID</dt><dd className="mono">{doc.id}</dd></div>
              <div><dt>Submission</dt><dd className="mono">{doc.submissionId}</dd></div>
            </dl>
          </TechDetails>
        </>
      )}
      {tab === 'requests' && stewardView && (
        <>
          {mine.length === 0 ? <p className="faint">You have no requests for this document.</p>
            : <ul className="v-reqs">{mine.map((r) => <RequestItem key={r.requestId} r={r} word={word} />)}</ul>}
        </>
      )}
      {tab === 'comments' && (
        <>
          {metadataLoading && <p className="faint">Loading comments…</p>}
          {metadataError && <Callout tone="warn" title={metadataError.startsWith(REFUSED.title) ? REFUSED.title : 'Comments unavailable'}>{metadataError.startsWith(REFUSED.title) ? REFUSED.detail : metadataError}</Callout>}
          {!metadataLoading && !metadataError && liveComments.length === 0 && <p className="faint">No comments yet.</p>}
          {liveComments.map(c=><article key={c.commentId} className="v-comment"><header><strong>{c.createdBy}</strong><span>{fmtRel(c.createdAt)}</span></header><p>{c.comment}</p></article>)}
          {can('ADD_DOCUMENT_COMMENT') && !doc.quarantined && <form className="stack" style={{gap:8}} onSubmit={e=>{e.preventDefault();void submitLiveComment()}}>
            <textarea className="v-textarea" aria-label="New comment" value={comment} maxLength={BUSINESS_LIMITS.maxCommentLength} onChange={e=>setComment(e.target.value)} placeholder="Add a comment for other authorized users"/>
            <button type="submit" className="v-btn sm" style={{alignSelf:'flex-end'}} disabled={!comment.trim() || saving}>Add comment</button>
          </form>}
        </>
      )}
      {tab === 'tags' && (
        <>
          {metadataLoading && <p className="faint">Loading tags…</p>}
          {metadataError && <Callout tone="warn" title={metadataError.startsWith(REFUSED.title) ? REFUSED.title : 'Tags unavailable'}>{metadataError.startsWith(REFUSED.title) ? REFUSED.detail : metadataError}</Callout>}
          <div className="v-tagrow">{liveTags.length===0 ? <span className="faint">No tags yet.</span> : liveTags.map(t=><Badge key={t.tagId} tone="outline">{t.tag}</Badge>)}</div>
          {can('ADD_DOCUMENT_TAG') && !doc.quarantined && <form className="row" onSubmit={e=>{e.preventDefault();void submitLiveTag()}}>
            <input className="v-input grow" aria-label="New tag" value={tag} maxLength={BUSINESS_LIMITS.maxTagLength} onChange={e=>setTag(e.target.value)} placeholder="Add tag"/>
            <button type="submit" className="v-btn" disabled={!tag.trim() || saving}>Add</button>
          </form>}
        </>
      )}
      {tab === 'activity' && (<>
        <label className="v-check"><input type="checkbox" checked={includeViews} onChange={e=>setIncludeViews(e.target.checked)}/>Include document view activity</label>
        {activityError && <Callout tone="warn" title="Activity unavailable">{activityError}</Callout>}
        {!activityError && liveEvents.length===0 && <p className="faint">No matching activity.</p>}
        <ol className="v-timeline">
          {liveEvents.map(a=><li key={a.auditEventId}><span className={`pt ${a.outcome==='SUCCESS'?'ok':'bad'}`} aria-hidden/><div className="stack" style={{gap:0}}><strong>{auditEventLabel(a.action,a.safeDetailsJson,doc.filename,true)}</strong><span>{actorWords(a.actorType)} · {fmtDateTime(a.occurredAt)}</span></div></li>)}
        </ol>
      </>)}
    </>
  )
  return (
    <>
      <Tabs label="Document information" value={tab} onChange={(t) => setTab(t as InfoTab)} tabs={[...(showDevelopmentUtilities ? [{ id: 'ask', label: 'Ask' }] : []), { id: 'details', label: 'Details' }, ...(stewardView ? [{ id: 'requests', label: `Requests${mine.some((r) => r.status === 'PENDING' || r.status === 'APPROVED') ? ` ${mine.filter((r) => r.status === 'PENDING' || r.status === 'APPROVED').length}` : ''}`, count: unseen, countLabel: `${unseen} new decision${unseen === 1 ? '' : 's'}` }] : []), { id: 'comments', label: `Comments${liveComments.length ? ` ${liveComments.length}` : ''}` }, { id: 'tags', label: 'Tags' }, { id: 'activity', label: 'Activity' }]} />
      {embedded ? <div className="stack-lg">{body}</div> : <div className="vw-panel-body">{body}</div>}
    </>
  )
}
