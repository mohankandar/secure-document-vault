import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Download } from 'lucide-react'
import { FailureNotice, exportFailureText, loadFailed, type Failure } from './CardError'
import { Callout, SkeletonRows, fmtDate, fmtDateTime } from './ui'
import { LevelBadge } from './Sensitivity'
import { quarantineExposure, quarantineExposureCsv, type ExposureReport } from './liveApi'
import { exportNote, pageNote, plural } from './quarantineWords'

// Task 0115 (SPEC §7, board QuarantineV2 view "Exposure report"): the exposure report, shown in the incident panel in
// place of the incident (← Incident goes back). Who opened, printed or downloaded each document before its
// quarantine, from the audit; tiles by level; a page at a time (task 0052); Export CSV with the server's reference and
// SHA-256 fingerprint. Never a file name, title, content or reason. Today's words (task 0049) unchanged.

const pagesWords = (n: number | null) => (n == null ? '—' : plural(n, 'page'))

export type ExportNote = { ok: boolean; text: string }

/** The report itself (drawn without loading, so it can be tested). first: the number of the page's first document. */
export function ExposureBody({ report, first, note }: { report: ExposureReport; first: number; note: ExportNote | null }) {
  const where = pageNote(first, report.documents.length, report.documentCount)
  return <>
    {note && (note.ok ? <div className="qa-note" role="status"><Check size={16} strokeWidth={2.2} aria-hidden /><span>{note.text}</span></div>
      : <Callout tone="warn" title="Not exported">{note.text}</Callout>)}
    <div className="qa-levels" role="group" aria-label="Documents by level">
      <div><span>Standard</span><b>{report.standard}</b></div>
      <div><span>Confidential</span><b>{report.confidential}</b></div>
      <div><span>Highly Confidential</span><b>{report.highlyConfidential}</b></div>
    </div>
    {report.hiddenCount > 0 && <p className="faint qa-p">{plural(report.hiddenCount, 'document')} at a level you can&apos;t open {report.hiddenCount === 1 ? 'is' : 'are'} counted but not listed.</p>}
    {where && <p className="faint qa-p">{where} Export CSV has every one.</p>}
    {report.documents.length === 0 ? <p className="muted qa-p">No document to list.</p>
      : <ul className="qa-exposure" aria-label="Exposure by document">{report.documents.map((d) => <li key={d.documentId}>
        <div className="qa-exp-head">
          <b className="mono">{d.primaryIdentifier ?? '—'}</b>{d.level && <LevelBadge level={d.level} />}
          <span className="faint">received {fmtDate(d.receivedAt)} · {pagesWords(d.pageCount)} · quarantined {fmtDate(d.quarantinedAt)}{d.inForce ? '' : ' · released'}</span>
        </div>
        {d.exposure.length === 0 ? <p className="faint qa-p">Nobody opened, printed or downloaded it before.</p>
          : <ol className="qa-entries">{d.exposure.map((x, i) => <li key={i}><b>{x.what}</b> · {x.person} · <span className="faint">{fmtDateTime(x.at)}</span></li>)}</ol>}
      </li>)}</ul>}
  </>
}

/** The report in the panel: loads a page at a time, and exports the CSV. */
export function ExposureView({ incidentId, onBack }: { incidentId: string; onBack: () => void }) {
  const [report, setReport] = useState<ExposureReport | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [note, setNote] = useState<ExportNote | null>(null)
  const [page, setPage] = useState<{ after: string | null; first: number }>({ after: null, first: 1 })
  useEffect(() => {
    let active = true
    quarantineExposure(incidentId, page.after).then((r) => { if (active) { setReport(r); setError(null) } }).catch((e) => { if (active) setError(loadFailed('The exposure report did not load', e)) })
    return () => { active = false }
  }, [incidentId, reload, page])

  const exportCsv = async () => {
    setExporting(true); setNote(null)
    try {
      const file = await quarantineExposureCsv(incidentId)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      link.href = url; link.download = file.filename ?? `vero-quarantine-exposure-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNote({ ok: true, text: exportNote(file.reference, file.fingerprint) })
    } catch (e) {
      setNote({ ok: false, text: `The export didn’t work. ${exportFailureText('An exposure export failed', e)}` })
    } finally { setExporting(false) }
  }

  return <section className="qa-view" aria-label="Exposure report">
    <div className="qa-view-bar">
      <button type="button" className="v-btn quiet" onClick={onBack}><ArrowLeft size={16} aria-hidden />Incident</button>
      <button type="button" className="v-btn" disabled={!report || exporting} onClick={() => void exportCsv()}><Download size={15} aria-hidden />{exporting ? 'Exporting…' : 'Export CSV'}</button>
    </div>
    <p className="faint qa-p">Who opened, printed or downloaded each document before it was quarantined, from the audit. Never a file name, title, content or reason.</p>
    {error && !report ? <FailureNotice failure={error} loadTitle="The exposure report didn't load" onRetry={() => setReload((x) => x + 1)} />
      : !report ? <SkeletonRows rows={4} columns={3} label="Reading the audit" />
      : <>
        <ExposureBody report={report} first={page.first} note={note} />
        {(page.after || report.next) && <div className="qa-paging">
          {page.after && <button type="button" className="v-btn sm" onClick={() => setPage({ after: null, first: 1 })}>First page</button>}
          {report.next && <button type="button" className="v-btn sm" onClick={() => setPage({ after: report.next, first: page.first + report.documents.length })}>Next {report.listLimit}</button>}
        </div>}
      </>}
  </section>
}
