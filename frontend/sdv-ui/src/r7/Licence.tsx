import { useEffect, useState } from 'react'
import { licenceView, usageExport } from './liveApi'
import { exportFailureText, FailureNotice, loadFailed, type Failure } from './CardError'
import { CLOCK_BEHIND, licenceDay, licenceSentence, useAmount, useName, useNoteWords, type LicenceView } from './licenceWords'
import { ApiRequestError } from '../api'
import { Callout, Panel, SkeletonRows } from './ui'

// Task 0075: the licence's state and this entity's use of it: Admin › Licence and IT, About. IT also saves the usage file.
// Never a price.

export function Licence({ role }: { role: 'businessAdmin' | 'tenantIt' }) {
  const [data, setData] = useState<LicenceView | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let live = true
    licenceView(role).then((x) => { if (live) { setData(x); setError(null) } }).catch((e) => { if (live) setError(loadFailed('The licence did not load', e)) })
    return () => { live = false }
  }, [role, reload])
  if (error) return <FailureNotice failure={error} loadTitle="The licence didn't load" onRetry={() => setReload((n) => n + 1)} />
  if (!data) return <section className="v-panel flush"><SkeletonRows rows={4} columns={3} label="Loading the licence" /></section>
  return <section aria-label="Licence" className="stack">
    <LicenceBody data={data} />
    {role === 'tenantIt' && <UsageFile />}
  </section>
}

/**
 * Task 0116 (SPEC §9, board AdminOversight "Licence"): the banner (valid, ending, ended), the licence's facts and this
 * entity's use this month (storage, people at the same time, stewards and administrators). Never a price.
 */
export function LicenceBody({ data }: { data: LicenceView }) {
  const s = licenceSentence(data)
  return <>
    <Callout tone={s.tone} title={s.title}>{s.text}</Callout>
    {data.clockBehind && <Callout tone="warn" title={CLOCK_BEHIND.title}>{CLOCK_BEHIND.text}</Callout>}
    <section className="v-panel adm-facts" aria-label="Licence facts">
      <div><span className="faint">Customer</span><span>{data.customer}</span></div>
      <div><span className="faint">Licence</span><span>{data.licenceId}, version {data.version}{data.testEnvironment ? ' (test environment)' : ''}</span></div>
      <div><span className="faint">Starts</span><span>{licenceDay(data.startsOn)}</span></div>
      <div><span className="faint">Ends</span><span>{data.expiresOn ? licenceDay(data.expiresOn) : 'No end date'}</span></div>
      {data.updatesUntil && <div><span className="faint">Updates until</span><span>{licenceDay(data.updatesUntil)}</span></div>}
      {data.renewalStartsOn && <div><span className="faint">Renewal starts</span><span>{licenceDay(data.renewalStartsOn)}</span></div>}
      <div><span className="faint">Entities</span><span>{data.entities}</span></div>
    </section>
    <section className="v-panel flush" aria-labelledby="lic-use">
      <header className="adm-head"><h2 id="lic-use">This entity’s use this month</h2></header>
      {data.usage.length === 0 ? <p className="muted adm-pad">The licence doesn’t list this entity.</p> :
        <table className="v-table" aria-label="Use this month"><thead><tr><th>What</th><th>Used</th><th>Note</th></tr></thead>
          <tbody>{data.usage.map((u) => <tr key={u.type}><td className="lead" data-label="What">{useName(u.type)}</td><td data-label="Used">{useAmount(u)}</td><td data-label="Note" className={u.level === 'WITHIN' ? 'faint' : undefined}>{useNoteWords(u)}</td></tr>)}</tbody></table>}
      <p className="faint adm-note">Counted, never stopped: work goes on over an allowance. Storage is counted once a day; seats are the month’s highest count.</p>
    </section>
  </>
}

function UsageFile() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [askAgain, setAskAgain] = useState(false)
  const save = async (startAgain: boolean) => {
    setBusy(true); setNote(null)
    try {
      const file = await usageExport(startAgain)
      const url = URL.createObjectURL(file.blob)
      const link = document.createElement('a')
      // Task 0131 (#41): the server's name says which months the file holds; not today's month.
      link.href = url; link.download = file.filename ?? 'vero-usage.json'
      document.body.appendChild(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setAskAgain(false); setNote({ ok: true, text: 'The file is saved. The export is recorded in the audit.' })
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'SDV-LIC-003') setAskAgain(true)
      setNote({ ok: false, text: `The export didn’t work. ${exportFailureText('The usage export failed', e)}` })
    } finally { setBusy(false) }
  }
  return <Panel title="Usage file" actions={<button type="button" className="v-btn sm" disabled={busy} onClick={() => void save(false)}>{busy ? 'Saving…' : 'Export usage'}</button>}>
    <p className="muted">Numbers per entity and month for your account manager: no names and no documents. A file covers the finished months since the last one.</p>
    {note && <Callout tone={note.ok ? 'ok' : 'bad'} title={note.ok ? 'Saved' : 'Not saved'}>{note.text}</Callout>}
    {askAgain && <p><button type="button" className="v-btn sm" disabled={busy} onClick={() => void save(true)}>I told support: start a new series</button></p>}
  </Panel>
}
