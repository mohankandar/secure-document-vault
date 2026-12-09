import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { Badge, Callout, Drawer, SkeletonRows, TechDetails, fmtDateTime, fmtRel, levelWords } from './ui'
import { opsDetail, type OpsDetail, type UnidentifiedIntakeAttempt } from './liveApi'
import { problemNote, type ProblemKind } from './problemWords'
import {
  KIND_FILTERS, KIND_WORDS, codesWithoutWords, kindCounts, ofKind, problemCode, problemWordsFor, statesWithoutKind, toProblems, type Problem,
} from './opsProblemRules'
import { PRODUCT_NAME } from './brand'

// Task 0011 Part A, rebuilt by task 0116 (SPEC §9, boards ItAdmin "Status", PlatformOps "Problems", IpadV2): one
// read-only list of problems by kind for IT › Status and Operations › Problems. Nothing can be fixed here: recovery is
// the sending system sending again, so each problem says who to ask. Platform operations also sees each problem's code
// (technical depth); IT sees it under Technical details. The kinds come from opsProblemRules.

type Role = 'platform' | 'tenantIt'

/** The operations summary as the problems need it: read once, again on Check again. */
export function useProblems(role: Role) {
  const [data, setData] = useState<OpsDetail | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    opsDetail(role).then((d) => { if (live) { setData(d); setError(null) } }).catch((e) => { if (live) setError(loadFailed('Problems did not load', e)) })
    return () => { live = false }
  }, [role, round])
  const problems = useMemo(() => (data ? toProblems(data, { when: fmtDateTime, level: levelWords }) : []), [data])
  const checkAgain = useCallback(() => setRound((x) => x + 1), [])
  return { data, error, problems, round, checkAgain }
}
export type ProblemsState = ReturnType<typeof useProblems>

/** The chips (All · Could not store · Stuck · Missing documents) and Check again, in one card (board ItAdmin). */
export function KindChips({ problems, filter, onFilter, onCheckAgain, checking }: { problems: Problem[]; filter: 'all' | ProblemKind; onFilter: (k: 'all' | ProblemKind) => void; onCheckAgain: () => void; checking?: boolean }) {
  const counts = kindCounts(problems)
  return (
    <section className="v-panel ops-kinds" aria-label="Problems by kind">
      <b className="ops-kinds-title">Problems</b>
      <div className="pr-chips" role="group" aria-label="Show">
        {KIND_FILTERS.map((f) => <button key={f.id} type="button" className="pr-chip" aria-pressed={filter === f.id} onClick={() => onFilter(f.id)}>{f.label} · {counts[f.id]}</button>)}
      </div>
      <span className="faint ops-kinds-note">Documents that could not be stored, documents stuck on the way, and deliveries still missing documents. Read only.</span>
      <button type="button" className="v-btn sm" disabled={checking} onClick={onCheckAgain}>Check again</button>
    </section>
  )
}

/** The list (board PlatformOps: kind, sending system, record, code, attempts, last activity); rows below 900 px. */
export function ProblemList({ problems, filter, showCodes, openId, onOpen }: { problems: Problem[]; filter: 'all' | ProblemKind; showCodes: boolean; openId?: string | null; onOpen: (p: Problem) => void }) {
  const shown = ofKind(problems, filter)
  if (shown.length === 0) return <p className="muted ops-empty">{filter === 'all' ? 'No problems right now.' : 'None of this kind right now.'}</p>
  return (
    <table className="v-table pr-table ops-rows" aria-label="Problems list">
      <thead><tr><th>Kind</th><th>What happened</th><th>Record</th><th>Sending system</th>{showCodes && <th>Code</th>}<th>Attempts</th><th>Last activity</th><th className="act"><span className="sr-only">Open</span></th></tr></thead>
      <tbody>{shown.map((p) => {
        const k = KIND_WORDS[p.kind]
        return (
          <tr key={p.id} className="clickable" tabIndex={0} aria-selected={openId === p.id} onClick={() => onOpen(p)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(p) } }}>
            <td data-label="Kind"><Badge tone={k.tone}>{k.label}</Badge></td>
            <td className="lead" data-label="What happened">{problemWordsFor(p).what}</td>
            <td data-label="Record"><span className="mono">{p.recordNumber ?? '—'}</span></td>
            <td data-label="Sending system">{p.source ?? '—'}</td>
            {showCodes && <td data-label="Code" className="mono">{problemCode(p)}</td>}
            <td data-label="Attempts">{p.kind === 'store' ? p.attempts ?? '—' : '—'}</td>
            <td data-label="Last activity" className="faint" title={fmtDateTime(p.at)}>{fmtRel(p.at)}</td>
            <td className="act faint"><ChevronRight size={16} aria-hidden /></td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

/** The panel's body: what happened, what it means, what you can do, the note to copy, Technical details. */
export function ProblemBody({ problem, copied, onCopy }: { problem: Problem; copied: boolean; onCopy: () => void }) {
  const s = problemWordsFor(problem)
  return <>
    {problem.recordNumber && <p className="mono faint pr-sub">{problem.recordNumber}</p>}
    <section className="pr-block"><h3 className="v-sec">What happened</h3><p>{s.happened}</p></section>
    <section className="pr-block"><h3 className="v-sec">What it means</h3><p>{s.means}</p></section>
    <section className="pr-block"><h3 className="v-sec">What you can do</h3><p>{s.todo}</p>
      {problem.kind !== 'other' && <>
        <pre className="pr-note sr-only" aria-label="Note to copy">{problemNote({ ...problem, kind: problem.kind })}</pre>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <button type="button" className="v-btn sm" onClick={onCopy}>Copy a note for the {problem.source ?? 'sending system'} team</button>
          {copied && <span className="faint" role="status">Copied</span>}
        </div>
      </>}
    </section>
    <TechDetails flat hint="error code, document and submission IDs, attempts"><dl className="v-kv">{problem.tech.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl></TechDetails>
  </>
}

/**
 * Task 0039: intake attempts Vero couldn't link to a sending system (no sign-in, a refused sign-in, a person's sign-in,
 * a sending system this tenant doesn't have), the last 7 days. Time, address called, where from, code and reference:
 * never anything from a token. Not counted as problems above: nothing was received.
 * Task 0039 part 2: one line per caller address, address and code per minute, with how many requests and the last
 * time; the count in the heading is every request.
 */
export function UnidentifiedAttempts({ count, attempts }: { count: number; attempts: UnidentifiedIntakeAttempt[] }) {
  const shown = attempts.reduce((sum, a) => sum + (a.count ?? 1), 0)
  return <section className="v-panel flush" aria-label="Unidentified intake attempts">
    <div className="ops-card-head">
      <h3 className="v-sec" style={{ margin: 0 }}>Unidentified intake attempts · {count}</h3>
      <p className="faint">Requests to the intake addresses that {PRODUCT_NAME} couldn&apos;t link to a sending system, for example a failed sign-in, in the last 7 days. Nothing was received. Give the reference to support, or check the sending system&apos;s sign-in setup.</p>
    </div>
    {attempts.length === 0 ? <p className="muted ops-empty">None in the last 7 days.</p> :
    <table className="v-table ops-rows" aria-label="Unidentified intake attempts list"><thead><tr><th>When</th><th>Times</th><th>Address</th><th>From</th><th>Code</th><th>Reference</th></tr></thead>
      <tbody>{attempts.map((a) => <tr key={a.attemptId}>
        <td className="lead" data-label="When" title={(a.count ?? 1) > 1 ? `${fmtDateTime(a.occurredAt)} to ${fmtDateTime(a.lastSeenAt)}` : fmtDateTime(a.occurredAt)}>{fmtRel(a.lastSeenAt ?? a.occurredAt)}</td>
        <td data-label="Times">{(a.count ?? 1) > 1 ? <>{(a.count ?? 1).toLocaleString()} <span className="faint">in a minute</span></> : '1'}</td>
        <td data-label="Address" className="mono">{a.method} {a.address}</td>
        <td data-label="From" className="mono">{a.callerAddress ?? '—'}</td>
        <td data-label="Code"><span className="mono">{a.code}</span> <span className="faint">({a.status})</span></td>
        <td data-label="Reference" className="mono faint">{a.reference}</td>
      </tr>)}</tbody></table>}
    {attempts.length > 0 && count > shown && <p className="faint ops-foot">Showing the newest {attempts.length} lines ({shown.toLocaleString()} of {count.toLocaleString()} attempts).</p>}
  </section>
}

/** The notes above the list: part not loaded, busy answers (task 0040 part 2), states and codes of no kind or words. */
export function ProblemNotes({ data, problems }: { data: OpsDetail; problems: Problem[] }) {
  const partial = data.dataObservations?.some((x) => x.status === 'DEGRADED')
  const states = statesWithoutKind(problems)
  const codes = codesWithoutWords(problems)
  return <>
    {partial && <Callout tone="warn" title="Some problems couldn't be read">Part of this list didn't load. Missing rows don't mean there are no problems.</Callout>}
    {/* Task 0040 part 2 (owner answer 4): sustained busy is visible here. Shown only when Vero was busy in the last hour. */}
    {data.busyAnswers && data.busyAnswers.lastHour > 0 && <Callout tone="warn" title={`${PRODUCT_NAME} was too busy for ${data.busyAnswers.lastHour.toLocaleString()} ${data.busyAnswers.lastHour === 1 ? 'request' : 'requests'} in the last hour`}>
      No database connection was free, so {PRODUCT_NAME} answered “busy” (<span className="mono">SDV-SYS-018</span>) and asked the caller to try again in {data.busyAnswers.retryAfterSeconds} seconds. Nothing was lost; sending systems send again by themselves. If this keeps happening, {PRODUCT_NAME} needs more database connections or less load. {data.busyAnswers.sinceStart.toLocaleString()} since {PRODUCT_NAME} started{data.busyAnswers.lastAt ? `; the last one ${fmtRel(data.busyAnswers.lastAt).toLowerCase()}` : ''}.
    </Callout>}
    {states.length > 0 && <Callout tone="warn" title="Some problems fit no kind">They show under All as “Other”. States: <span className="mono">{states.join(', ')}</span>. Give these to support.</Callout>}
    {codes.length > 0 && <Callout title="Some codes have no words yet">These read “code …” in the list: <span className="mono">{codes.join(', ')}</span>.</Callout>}
  </>
}

/** Chips, notes, the list, the unidentified attempts and the panel, from one read of the summary. */
export function ProblemsBlock({ role, state }: { role: Role; state: ProblemsState }) {
  const { data, error, problems, checkAgain } = state
  const [filter, setFilter] = useState<'all' | ProblemKind>('all')
  const [open, setOpen] = useState<Problem | null>(null)
  const [copied, setCopied] = useState(false)
  const copy = async (p: Problem) => {
    if (p.kind === 'other') return
    try { await navigator.clipboard.writeText(problemNote({ ...p, kind: p.kind })); setCopied(true); window.setTimeout(() => setCopied(false), 2500) }
    catch { setCopied(false) }
  }
  return <>
    <KindChips problems={problems} filter={filter} onFilter={setFilter} onCheckAgain={checkAgain} />
    {error && <FailureNotice failure={error} loadTitle="Problems didn't load" onRetry={checkAgain} />}
    {data && <ProblemNotes data={data} problems={problems} />}
    {(data || !error) && <section className="v-panel flush" aria-label="Problems">
      {!data ? <SkeletonRows rows={3} columns={role === 'platform' ? 6 : 5} label="Loading problems" />
        : <ProblemList problems={problems} filter={filter} showCodes={role === 'platform'} openId={open?.id} onOpen={setOpen} />}
    </section>}
    {data && <UnidentifiedAttempts count={data.unidentifiedIntakeAttemptCount ?? 0} attempts={data.unidentifiedIntakeAttempts ?? []} />}
    {open && (
      <Drawer eyebrow={KIND_WORDS[open.kind].label} title={problemWordsFor(open).what} onClose={() => { setOpen(null); setCopied(false) }}>
        <ProblemBody problem={open} copied={copied} onCopy={() => void copy(open)} />
      </Drawer>
    )}
  </>
}

/** Operations › Problems. */
export function Problems({ role }: { role: Role }) {
  const state = useProblems(role)
  return <ProblemsBlock role={role} state={state} />
}
