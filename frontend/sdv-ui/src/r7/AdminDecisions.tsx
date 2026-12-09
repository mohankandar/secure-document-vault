import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { useStore } from './store'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Badge, Callout, EmptyCard, SkeletonRows } from './ui'
import { decidedRecently, type DecidedRequest } from './liveApi'
import { decidedWhat, whenAt } from './forYouRules'
import { decidedRecord, decisionWords } from './adminRules'

/**
 * Task 0116 (SPEC §9, board AdminOversight "Decisions made"): every Business admin's decisions of the last 30 days,
 * newest first, at most 50 (GET /api/v1/admin/access-requests/decided, the same list as For you's Decided recently).
 * The server sends neither the reason nor who asked (DecidedRequest), so the board's "Requested by" column isn't shown.
 */
export function AdminDecisions() {
  const { can, navigate } = useStore()
  const allowed = can('APPROVE_SENSITIVE_ACCESS')
  const [list, setList] = useState<DecidedRequest[] | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!allowed) return
    let active = true
    setError(null)
    decidedRecently().then((l) => { if (active) setList(l) }).catch((e) => { if (active) setError(loadFailed('Recent decisions did not load', e)) })
    return () => { active = false }
  }, [allowed, reload])
  if (!allowed) return <Callout tone="warn" title="Only a Business admin who decides requests sees the decisions made" />
  const toForYou = <button type="button" className="v-btn sm" onClick={() => navigate('foryou', 'inbox')}>Waiting requests in For you<ArrowRight size={14} aria-hidden /></button>
  if (error && !list) return <FailureNotice failure={error} loadTitle="Recent decisions didn't load" onRetry={() => setReload((n) => n + 1)} />
  if (!list) return <section className="v-panel flush"><SkeletonRows rows={5} columns={5} label="Loading the decisions made" /></section>
  return <DecisionsTable list={list} action={toForYou} />
}

export function DecisionsTable({ list, action, now = Date.now() }: { list: DecidedRequest[]; action?: ReactNode; now?: number }) {
  if (list.length === 0) return <EmptyCard title="Nothing was decided in the last 30 days" action={action}>Waiting requests are in For you.</EmptyCard>
  return <section className="v-panel flush" aria-labelledby="adm-decided">
    <header className="adm-head"><h2 id="adm-decided">Decisions made · {list.length}</h2><span className="faint">Last 30 days · newest first · at most 50</span>{action}</header>
    <table className="v-table" aria-label="Decisions made"><thead><tr><th>Decided</th><th>Record</th><th>Request</th><th>Decision</th><th>By</th></tr></thead>
      <tbody>{list.map((d) => <tr key={d.requestId}>
        <td className="lead" data-label="Decided">{whenAt(d.decidedAt, now)}</td>
        <td data-label={d.primaryIdentifierLabel ?? 'Record'}><span className="mono">{decidedRecord(d)}</span></td>
        <td data-label="Request">{decidedWhat(d)}</td>
        <td data-label="Decision"><Badge tone={d.decision === 'APPROVE' ? 'ok' : ''}>{decisionWords(d)}</Badge></td>
        <td data-label="By">{d.decidedBy}</td>
      </tr>)}</tbody>
    </table>
  </section>
}
