import { useCallback, useEffect, useMemo, useState } from 'react'
import { useStore } from './store'
import type { RecordItem } from './model'
import { FailureNotice, exportFailureText, failureText, loadFailed, type Failure } from './CardError'
import { Callout, Dialog, EmptyCard, FoldGroup, PageHead, Pager, SkeletonRows, Tile, Tiles } from './ui'
import { refusalText } from './Sensitivity'
import { itemWords } from './problemWords'
import { loadReadState, markViewed, noticeLine, decisionTime, isDecision, unreadOwnUpdates, unseenDecisions, useSeenRevision } from './Notices'
import { Viewer } from './Viewer'
import { DecisionPanel } from './ForYouPanel'
import { OwnForYou } from './ForYouOwn'
import {
  approvalLinkDecide, approvalLinkOpen, decideIncidentRelease, decideMany, decideRequest, decidedRecently, incidentReleaseRequests,
  intakeNotices, markIntakeNoticesRead, myRequests, pendingRequests,
  type BulkItem, type DecidedRequest, type IncidentReleaseRequestPage, type IntakeNotices, type MyRequest, type PendingList, type PendingRequest,
} from './liveApi'
import {
  BULK_MAX, DECLINE_HELP, FOR_YOU_REQUESTER_LEDE, hasOwnRequests, DECLINE_REASON_MAX, LINK_TOKEN_KEY, TILES, arrange, askedAt, bulkProblemLine, decidedMeta, decidedTitle, decidedWhat,
  declineCount, declineReasonProblem, declineTitle, forYouBadge, groupHead, isTyping, itemExpiresToday, kindLabel, levelCell, levelChipClass, linkRefusalWords,
  linkWords, matches, needsLine, nextAfter, panelKey, plural, releaseWhat, requestKey, requestWhat, requesters, sentAgainLine, shownOrder, step,
  tick, tickable, tickedSummary, tileCounts, tileNeedsYou, untickableWhy, waitedFor, waitingItems, waitingOwnLine, waitingWithReleases, whenAt,
  type ListGroup, type Order, type TileId, type Waiting,
} from './forYouRules'
import { PRODUCT_NAME } from './brand'

// Task 0114 (SPEC §6, boards ForYouV2, ForYouDark, IpadV2): For you. The Business admin's
// approvals (they replace Admin › Approvals, tasks 0030 to 0108) and a Steward's updates. Tiles by kind filter the
// list; one yellow "Needs you" line, or green "All clear"; Requested by, Group by contract, Oldest/Newest first. The
// folding groups are Needs you, Updates and Decided recently. Rows are plain sentences without buttons; a row opens
// the decision panel. Every Business admin of the tenant sees the same list and any of them may decide; the server
// refuses a decision on something already decided (SDV-APR-008) and on one's own request (SDV-APR-006, SDV-QUA-010).
// Only the primary identifier, received date, page count, level, requester, reason and time are shown: never the
// document ID, a title, a name from the record or its content.

/** Contracts shown before "Show all contracts". */
const GROUPS_SHOWN = 20

/**
 * The top bar's count for For you: what waits for an approver, a Steward's unread updates (task 0108: releases by
 * total), and (task 0118) a Business user's unread notices on their own requests.
 */
export function useForYouCount() {
  const { can, liveSession, route, forYouRevision } = useStore()
  const approver = can('APPROVE_SENSITIVE_ACCESS')
  const steward = can('CHANGE_SENSITIVITY_LEVEL')
  const asker = !approver && !steward && hasOwnRequests(can)
  const subject = liveSession?.subject ?? ''
  const seen = useSeenRevision()
  const [badge, setBadge] = useState<ReturnType<typeof forYouBadge>>(null)
  useEffect(() => {
    if (!approver && !steward && !asker) return
    let live = true
    const needs = approver ? Promise.all([pendingRequests(), incidentReleaseRequests().catch(() => null)]).then(([l, r]) => waitingWithReleases(l, r).count).catch(() => 0) : Promise.resolve(0)
    const updates = steward && subject
      // Task 0125: the read state comes from the server (fresh: another device may have marked some read).
      ? Promise.all([Promise.all([myRequests(), loadReadState(subject, true)]).then(([rs]) => unseenDecisions(subject, rs).length).catch(() => 0), intakeNotices().then((n) => n.unread).catch(() => 0)]).then(([a, b]) => a + b)
      : asker && subject ? Promise.all([myRequests(), loadReadState(subject, true)]).then(([rs]) => unreadOwnUpdates(subject, rs).length).catch(() => 0)
      : Promise.resolve(0)
    void Promise.all([needs, updates]).then(([n, u]) => { if (live) setBadge(forYouBadge(n, u)) })
    return () => { live = false }
  }, [approver, steward, asker, subject, route.area, forYouRevision, seen])
  return badge
}

export function ForYou() {
  const { can } = useStore()
  const approver = can('APPROVE_SENSITIVE_ACCESS')
  const steward = can('CHANGE_SENSITIVITY_LEVEL')
  // Task 0118 (0117c): a Business user who may redact asks for approvals too; their For you is their own requests.
  const asker = hasOwnRequests(can)
  return (
    <div className="v-page">
      <PageHead crumbs={['For you']} title="For you" lede={approver ? undefined : FOR_YOU_REQUESTER_LEDE} />
      <div className="v-body fy">
        {approver ? <Decisions updates={steward ? <Updates /> : null} />
          : steward ? <Updates open />
          : asker ? <OwnForYou />
          : <Callout tone="warn" title="Only a Business admin decides requests" />}
      </div>
    </div>
  )
}

type Problem = { key: string | null; title: string; lines: string[] }
type LinkAnswer = Awaited<ReturnType<typeof approvalLinkOpen>>
type LinkState = { token: string; answer: LinkAnswer | null; failure: string | null }

function Decisions({ updates }: { updates: React.ReactNode }) {
  const { can, toast, forYouChanged } = useStore()
  const [list, setList] = useState<PendingList | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  // Task 0049, 0108: whole-incident release requests, a page of 50 at a time; releasesFirst is the first page (the count's).
  const [releasesFirst, setReleasesFirst] = useState<IncidentReleaseRequestPage | null>(null)
  const [releasePage, setReleasePage] = useState<{ page: IncidentReleaseRequestPage; pages: string[] } | null>(null)
  const [releasesError, setReleasesError] = useState<Failure | null>(null)
  // Task 0031 (0.2): "Decided recently" comes from the server: every Business admin's decisions, not this tab's.
  const [decided, setDecided] = useState<DecidedRequest[] | null>(null)
  const [decidedError, setDecidedError] = useState<Failure | null>(null)
  const [tile, setTile] = useState<TileId | null>(null)
  const [requester, setRequester] = useState('')
  const [grouped, setGrouped] = useState(true)
  const [order, setOrder] = useState<Order>('oldest')
  const [showAll, setShowAll] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [declining, setDeclining] = useState<{ items: Waiting[]; bulk: boolean } | null>(null)
  const [viewing, setViewing] = useState<{ r: PendingRequest; key: string } | null>(null)
  // Task 0082: the request of an Approve or Decline link from an e-mail opens in the panel, marked "From your e-mail".
  const [link, setLink] = useState<LinkState | null>(() => {
    try { const t = window.sessionStorage.getItem(LINK_TOKEN_KEY); return t ? { token: t, answer: null, failure: null } : null } catch { return null }
  })

  useEffect(() => {
    let active = true
    pendingRequests().then((l) => {
      if (!active) return
      setList(l); setError(null)
      // Ticks of requests that are no longer waiting are dropped.
      const ids = new Set(l.groups.flatMap((g) => g.requests.map((r) => requestKey(r.requestId))))
      setSelected((s) => new Set([...s].filter((k) => ids.has(k))))
    }).catch((e) => { if (active) setError(loadFailed('For you: requests did not load', e)) })
    incidentReleaseRequests().then((r) => { if (active) { setReleasesFirst(r); setReleasePage({ page: r, pages: [] }); setReleasesError(null) } })
      .catch((e) => { if (active) { setReleasesFirst(null); setReleasePage(null); setReleasesError(loadFailed('For you: incident release requests did not load', e)) } })
    decidedRecently().then((d) => { if (active) { setDecided(d); setDecidedError(null) } }).catch((e) => { if (active) setDecidedError(loadFailed('For you: recent decisions did not load', e)) })
    return () => { active = false }
  }, [reload])
  const pageReleases = async (after: string | null, pages: string[]) => {
    try { const page = after ? await incidentReleaseRequests(after) : releasesFirst; if (page) setReleasePage({ page, pages }) }
    catch (e) { setReleasesError(loadFailed('For you: incident release requests did not load', e)) }
  }

  // The e-mail link: open it once; a waiting request opens in the panel, anything else is said above the list.
  useEffect(() => {
    if (!link || link.answer || link.failure) return
    let active = true
    approvalLinkOpen(link.token).then((a) => {
      if (!active) return
      setLink({ ...link, answer: a })
      if (a.state === 'READY' && a.request) setOpenKey(requestKey(a.request.requestId))
    }).catch((e) => { if (active) setLink({ ...link, failure: exportFailureText('The link could not be opened', e) }) })
    return () => { active = false }
  }, [link?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  const putLinkAside = useCallback(() => { try { window.sessionStorage.removeItem(LINK_TOKEN_KEY) } catch { /* storage unavailable */ } setLink(null) }, [])
  const linkRequest = link?.answer?.state === 'READY' ? link.answer.request : null
  const linkKey = linkRequest ? requestKey(linkRequest.requestId) : null

  const releases = releasePage?.page.items ?? null
  const releasesTotal = releasePage?.page.total ?? releasesFirst?.total ?? 0
  const all = useMemo(() => waitingItems(list, releases), [list, releases])
  const byKey = useMemo(() => {
    const m = new Map(all.map((w) => [w.key, w] as const))
    // The link's request opens even when this list doesn't hold it (for example on another page).
    if (linkRequest && linkKey && !m.has(linkKey)) m.set(linkKey, { key: linkKey, type: 'request', r: linkRequest, group: linkRequest.primaryIdentifier ?? '—' })
    return m
  }, [all, linkRequest, linkKey])
  const people = useMemo(() => requesters(all), [all])
  const filtered = all.filter((w) => matches(w, { tile, requester }))
  const groups = arrange(filtered, order, grouped)
  const shownGroups = grouped && !showAll ? groups.slice(0, GROUPS_SHOWN) : groups
  const keys = shownOrder(shownGroups)
  const open = openKey ? byKey.get(openKey) ?? null : null
  const now = Date.now()
  const days = list?.pendingExpiryDays ?? null
  const summary = list ? waitingWithReleases(list, releasesFirst) : null
  const expiring = all.filter((w) => itemExpiresToday(w, days, now)).length
  const counts = tileCounts(all, requester, releasesTotal)
  const ticked = [...selected].map((k) => byKey.get(k)).filter((w): w is Waiting & { type: 'request' } => !!w && w.type === 'request')

  // A request decided elsewhere (or gone) closes its panel when the list comes back without it.
  useEffect(() => { if (openKey && list && !byKey.has(openKey)) setOpenKey(null) }, [openKey, list, byKey])

  const approver = can('APPROVE_SENSITIVE_ACCESS')
  const done = () => { setReload((x) => x + 1); forYouChanged() }

  /** One decision, from the panel; the next request opens after it. A link's own request with the link's action is decided through the link. */
  const decide = async (w: Waiting, approve: boolean, reason?: string) => {
    if (busy) return
    setBusy(true); setProblem(null)
    const next = nextAfter(keys, w.key)
    const action = approve ? 'APPROVE' : 'DECLINE'
    try {
      if (link && w.key === linkKey && link.answer?.action === action) {
        const a = await approvalLinkDecide(link.token, approve ? undefined : reason)
        putLinkAside()
        if (a.state !== 'DECIDED') {
          setProblem({ key: w.key, title: approve ? 'Not approved' : 'Not declined', lines: [a.state === 'REFUSED' ? linkRefusalWords(a.code) : linkWords(a).title] })
          return
        }
      } else if (w.type === 'release') {
        await decideIncidentRelease(w.q.requestId, approve ? 'approve' : 'decline', reason)
      } else {
        await decideRequest(w.r.requestId, approve ? 'approve' : 'decline', reason)
      }
      if (w.key === linkKey) putLinkAside()
      toast({ tone: 'ok', title: decidedTitle(approve, w), detail: w.type === 'release'
        ? (approve ? `${plural(w.q.documentCount, 'document')} in “${w.q.incidentName}” leave quarantine and ${w.q.documentCount === 1 ? 'is' : 'are'} available again.` : `The documents in “${w.q.incidentName}” stay quarantined. ${w.q.requestedByName} sees it on the incident.`)
        : `${kindLabel(w.r.kind)} on ${w.r.primaryIdentifier ?? 'a record'} for ${w.r.requester}.` })
      setDeclining(null)
      setOpenKey(next)
    } catch (e) {
      setDeclining(null)
      setProblem({ key: w.key, title: approve ? 'Not approved' : 'Not declined', lines: [refusalText(e)] })
    } finally { setBusy(false); done() }
  }

  /** Many at once (never one decided on its own), at most BULK_MAX; each is decided and audited on its own. */
  const decideTicked = async (approve: boolean, reason?: string) => {
    const sendable = ticked.filter(tickable).slice(0, BULK_MAX)
    if (!sendable.length || busy) return
    setBusy(true); setProblem(null)
    const results: BulkItem[] = []
    const byId = new Map(sendable.map((w) => [w.r.requestId, w.r]))
    try {
      results.push(...(await decideMany(approve ? 'APPROVE' : 'DECLINE', sendable.map((w) => w.r.requestId), reason)).results)
    } catch (e) {
      setProblem({ key: null, title: approve ? 'Not approved' : 'Not declined', lines: [refusalText(e)] })
    } finally {
      const ok = results.filter((r) => r.outcome === 'APPROVED' || r.outcome === 'DECLINED')
      const refused = results.filter((r) => r.outcome === 'REFUSED' || r.outcome === 'FAILED')
      if (ok.length) toast({ tone: 'ok', title: `${plural(ok.length, 'request')} ${approve ? 'approved' : 'declined'}`, detail: `Each requester sees it the next time they open ${PRODUCT_NAME}, and by e-mail when they are on a notification list.` })
      if (refused.length) setProblem({ key: null, title: `${plural(refused.length, 'request')} ${refused.length === 1 ? 'was' : 'were'} not ${approve ? 'approved' : 'declined'}`, lines: refused.map((r) => bulkProblemLine(r, byId.get(r.requestId), itemWords)) })
      const decidedKeys = new Set(ok.map((r) => requestKey(r.requestId)))
      setSelected((s) => new Set([...s].filter((k) => !decidedKeys.has(k))))
      if (linkKey && decidedKeys.has(linkKey)) putLinkAside()
      setDeclining(null)
      setBusy(false); done()
    }
  }

  // Keys: A approve, D decline, J / K next and previous; never while typing or while a dialog is open. Esc is the panel's.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const modals = document.querySelectorAll('[aria-modal="true"]').length
      const k = panelKey(e, isTyping(e.target as HTMLElement | null), !!declining || !!viewing || modals > (open ? 1 : 0))
      if (!k) return
      if ((k === 'approve' || k === 'decline') && !open) return
      e.preventDefault()
      if (k === 'approve' && open) void decide(open, true)
      else if (k === 'decline' && open) { if (!busy) setDeclining({ items: [open], bulk: false }) }
      else { const to = step(keys, open?.key ?? null, k === 'next' ? 1 : -1); if (to) { setProblem(null); setOpenKey(to) } }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!approver) return <Callout tone="warn" title="Only a Business admin decides requests" />
  if (error && !list) return <FailureNotice failure={error} loadTitle="Requests didn't load" onRetry={() => setReload((x) => x + 1)} />
  if (!list) return <SkeletonRows rows={6} columns={4} label="Loading the requests that are waiting" />

  const total = summary?.count ?? 0
  const line = needsLine(total, summary?.oldest ?? null, expiring, days)
  const tickedRequests = ticked.map((w) => w.r)
  const showTicks = selecting || selected.size > 0
  const openRow = (w: Waiting) => { setProblem(null); setOpenKey(w.key) }

  return <>
    {link && <LinkNotice link={link} onClose={putLinkAside} />}
    <Tiles label="Requests by kind">
      {TILES.map((t) => <Tile key={t.id} label={t.label} count={counts[t.id]} needs={tileNeedsYou(counts[t.id])} on={tile === t.id} onClick={() => setTile(tile === t.id ? null : t.id)} />)}
    </Tiles>
    <div className="fy-bar">
      <span className={`fy-need ${line.tone}`}>{line.head}</span><span className="muted fy-need-meta">{line.meta}</span>
      <span className="fy-tools">
        <select className="v-select fy-select" aria-label="Requested by" value={requester} onChange={(e) => setRequester(e.target.value)}>
          <option value="">Requested by: anyone</option>{people.map((p) => <option key={p} value={p}>Requested by: {p}</option>)}
        </select>
        <label className="fy-check"><input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> Group by contract</label>
        <select className="v-select fy-select" aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
          <option value="oldest">Oldest first</option><option value="newest">Newest first</option>
        </select>
        <button type="button" className="v-btn" aria-pressed={showTicks} onClick={() => { if (showTicks) { setSelecting(false); setSelected(new Set()) } else setSelecting(true) }}>{showTicks ? 'Done selecting' : 'Select'}</button>
      </span>
    </div>

    {problem && problem.key === null && <Callout tone="bad" title={problem.title}>{problem.lines.map((l) => <span key={l} className="fy-problem">{l}</span>)}</Callout>}
    {releasesError && <FailureNotice failure={releasesError} loadTitle="Incident release requests didn't load" onRetry={() => setReload((x) => x + 1)} />}

    {total === 0 && all.length === 0
      ? <EmptyCard title="Nothing needs you right now">New requests show here and in your e-mail. Decided recently keeps the last 30 days.</EmptyCard>
      : <FoldGroup title="Needs you" count={total} tone="needs" meta={`waiting for your decision${summary?.oldest ? ` · oldest ${summary.oldest}` : ''}`}>
        <section className="v-panel fy-list" aria-label="Waiting requests">
          {shownGroups.length === 0 ? <p className="muted fy-none">No waiting request matches these filters.</p>
            : shownGroups.map((g) => <GroupRows key={g.key || 'all'} g={g} grouped={grouped} openKey={open?.key ?? null} linkKey={linkKey} selected={selected} showTicks={showTicks}
              days={days} now={now} onOpen={openRow} onTick={(items, on) => setSelected((s) => tick(s, items, on))} />)}
        </section>
        {grouped && groups.length > shownGroups.length && <p className="faint fy-more">Showing {shownGroups.length} of {plural(groups.length, 'contract')} · <button type="button" className="v-link" onClick={() => setShowAll(true)}>Show all contracts</button></p>}
        {releasePage && (releasePage.page.next || releasePage.pages.length > 0) && <div className="fy-pager"><span className="faint">Quarantine releases: {releasesTotal} in all, a page at a time</span>
          <Pager next={releasePage.page.next} pages={releasePage.pages} onPage={(after, pages) => void pageReleases(after, pages)} /></div>}
      </FoldGroup>}

    {updates}

    <FoldGroup title="Decided recently" count={decided?.length} defaultOpen={false} meta={decidedMeta(decided, now)}>
      <section className="v-panel fy-list" aria-label="Decided recently">
        <p className="faint fy-none">Decisions by every Business admin in the last 30 days, newest first (at most 50).</p>
        {decidedError ? <FailureNotice failure={decidedError} loadTitle="Recent decisions didn't load" onRetry={() => setReload((x) => x + 1)} />
          : !decided ? <SkeletonRows rows={3} columns={3} label="Loading recent decisions" />
          : decided.length === 0 ? <p className="muted fy-none">Nothing decided in the last 30 days.</p>
          : decided.map((d) => <div key={d.requestId} className="fy-line"><b>{d.decision === 'APPROVE' ? 'Approved' : 'Declined'}</b> · {decidedWhat(d)} on <span className="mono">{d.primaryIdentifier ?? '—'}</span><span className="faint"> · by {d.decidedBy} · {whenAt(d.decidedAt, now)}</span></div>)}
      </section>
    </FoldGroup>

    {ticked.length > 0 && <BulkBar count={ticked.length} summary={tickedSummary(tickedRequests)} busy={busy} full={selected.size >= BULK_MAX}
      onClear={() => setSelected(new Set())} onDecline={() => setDeclining({ items: ticked, bulk: true })} onApprove={() => void decideTicked(true)} />}

    {open && !viewing && <DecisionPanel facts={{ w: open, all, grantHours: list.grantHours ?? null, canViewPdf: can('VIEW_PDF'), fromEmail: open.key === linkKey ? { action: link?.answer?.action ?? null } : null, now }}
      busy={busy} problem={problem && problem.key === open.key ? problem : null} onClose={() => { setOpenKey(null); setProblem(null) }}
      onApprove={() => void decide(open, true)} onDecline={() => { if (!busy) setDeclining({ items: [open], bulk: false }) }}
      onOpenViewer={() => { if (open.type === 'request') setViewing({ r: open.r, key: open.key }) }} />}

    {declining && <DeclineDialog items={declining.items} busy={busy} onCancel={() => { if (!busy) setDeclining(null) }}
      onDecline={(reason) => { if (declining.bulk) void decideTicked(false, reason); else void decide(declining.items[0], false, reason) }} />}

    {viewing && viewing.r.documentId && <Viewer record={viewRecord(viewing.r)} results={[viewRecord(viewing.r)]} docId={viewing.r.documentId} backLabel="For you" recordTitle={viewing.r.primaryIdentifier ?? undefined}
      onClose={() => { setOpenKey(viewing.key); setViewing(null) }} />}
  </>
}

/** The document as the viewer needs it: its record is known only by its primary identifier (as in a quarantine review). */
function viewRecord(r: PendingRequest): RecordItem {
  const number = r.primaryIdentifier ?? '—'
  return {
    ref: 'approval:' + r.documentId, sourceId: '', identifiers: [{ label: r.primaryIdentifierLabel ?? 'Number', value: number }], metadata: [], title: number, updatedAt: r.requestedAt, incomplete: null,
    docs: [{ id: r.documentId ?? '', filename: 'Document', kind: 'Document', pages: r.pageCount ?? 0, ingestedAt: r.receivedAt ?? r.requestedAt, expiresAt: '', submissionId: '', level: r.level ?? undefined }],
  }
}

/** A contract (or incident) and its rows; without grouping, one list that names the contract in each row. */
export function GroupRows({ g, grouped, openKey, linkKey, selected, showTicks, days, now, onOpen, onTick }: { g: ListGroup; grouped: boolean; openKey: string | null; linkKey: string | null; selected: ReadonlySet<string>; showTicks: boolean; days: number | null; now: number; onOpen: (w: Waiting) => void; onTick: (items: Waiting[], on: boolean) => void }) {
  const head = grouped ? groupHead(g, now) : null
  const tickables = g.items.filter(tickable)
  const on = tickables.filter((w) => selected.has(w.key)).length
  return (
    <div role="group" aria-label={head ? `Requests on ${head.head}` : 'Waiting requests'} className={showTicks ? 'fy-ticking' : undefined}>
      {head && <div className="fy-sub">
        <label className="fy-hit"><input type="checkbox" className="fy-tick" aria-label={`Select all on ${head.head}`} disabled={tickables.length === 0} checked={tickables.length > 0 && on === tickables.length}
          ref={(el) => { if (el) el.indeterminate = on > 0 && on < tickables.length }} onChange={(e) => onTick(tickables, e.target.checked)} /></label>
        <b className={head.mono ? 'mono' : undefined}>{head.head}</b><span>{head.meta}</span>
      </div>}
      {g.items.map((w) => <RequestRow key={w.key} w={w} withContract={!grouped} current={w.key === openKey} fromEmail={w.key === linkKey} ticked={selected.has(w.key)}
        expiresToday={itemExpiresToday(w, days, now)} now={now} onOpen={() => onOpen(w)} onTick={(v) => onTick([w], v)} />)}
    </div>
  )
}

/** One request: a plain sentence, no buttons. Kind, "<who> wants to … · “reason”", level, age ("today" when it expires today), ›. */
export function RequestRow({ w, withContract, current, fromEmail, ticked, expiresToday, now, onOpen, onTick }: { w: Waiting; withContract: boolean; current: boolean; fromEmail: boolean; ticked: boolean; expiresToday: boolean; now: number; onOpen: () => void; onTick: (v: boolean) => void }) {
  const level = levelCell(w)
  const why = untickableWhy(w)
  const who = w.type === 'release' ? w.q.requestedByName : w.r.requester
  const what = w.type === 'release' ? `${releaseWhat(w.q)}${withContract ? ` (“${w.q.incidentName}”)` : ''}` : requestWhat(w.r, withContract, now)
  return (
    <div className={`fy-row${current ? ' current' : ''}${ticked ? ' ticked' : ''}`}>
      {/* Task 0117: the label around the tick gives it a target the full height of the row (44 px wide on touch). */}
      <label className="fy-hit"><input type="checkbox" className="fy-tick" checked={ticked} disabled={!!why} onChange={(e) => onTick(e.target.checked)}
        aria-label={why ?? `Select: ${who} ${what}`} title={why ?? undefined} /></label>
      <button type="button" className="fy-row-main" aria-current={current ? 'true' : undefined} onClick={onOpen}>
        <span className="fy-kind">{kindLabel(w.type === 'release' ? 'RELEASE' : w.r.kind)}</span>
        <span className="fy-what"><b>{who}</b> {what}{w.type === 'request' && <span className="muted"> · “{w.r.reason}”</span>}
          {fromEmail && <span className="fy-mailtag">From your e-mail</span>}</span>
        <span className="fy-lv-cell"><span className={levelChipClass(level.tone)} title={level.text}>{level.text}</span></span>
        <span className={`fy-age${expiresToday ? ' expiring' : ''}`} title={`Asked ${whenAt(askedAt(w), now)}`}>{expiresToday ? <>today<span className="sr-only"> (expires today)</span></> : waitedFor(askedAt(w), now)}</span>
        <span aria-hidden className="muted">›</span>
      </button>
    </div>
  )
}

/** The light bar at the bottom while requests are ticked: what is ticked, Clear, Decline N, Approve N (up to 100). */
export function BulkBar({ count, summary, busy, full, onClear, onDecline, onApprove }: { count: number; summary: string; busy: boolean; full: boolean; onClear: () => void; onDecline: () => void; onApprove: () => void }) {
  return (
    <div className="fy-bulk" role="region" aria-label="Selected requests">
      <b>{count} selected</b><span className="muted">{summary}{full ? ` · up to ${BULK_MAX} at once` : ''}</span>
      <span className="grow" />
      <button type="button" className="v-btn quiet" onClick={onClear}>Clear</button>
      <button type="button" className="v-btn" disabled={busy} onClick={onDecline}>Decline {count}</button>
      <button type="button" className="v-btn primary" disabled={busy} onClick={onApprove}>Approve {count}</button>
    </div>
  )
}

/** Decline asks why: 3 to 500 characters, with a counter. The help line promises nothing about who is told (Q-11). */
export function DeclineDialog({ items, busy, onCancel, onDecline }: { items: Waiting[]; busy: boolean; onCancel: () => void; onDecline: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const problem = declineReasonProblem(reason)
  const one = items.length === 1 ? items[0] : null
  const send = () => { setTried(true); if (!problem && !busy) onDecline(reason.trim()) }
  return (
    <Dialog title={declineTitle(items)} onClose={onCancel} footer={<>
      <button type="button" className="v-btn quiet" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="v-btn primary" disabled={busy || !!problem} onClick={send}>{busy ? 'Declining…' : items.length === 1 ? 'Decline' : `Decline ${items.length}`}</button>
    </>}>
      {one && <p className="muted">{one.type === 'release' ? `${plural(one.q.documentCount, 'document')} stay quarantined.` : `${kindLabel(one.r.kind)} on ${one.r.primaryIdentifier ?? 'a record'}.`}</p>}
      <label className="v-field"><span>Reason</span>
        <textarea className="v-input" rows={3} value={reason} maxLength={DECLINE_REASON_MAX + 50} data-autofocus onChange={(e) => setReason(e.target.value)} />
        <small className="fy-count"><span>{DECLINE_HELP}</span><span>{declineCount(reason)}</span></small>
      </label>
      {tried && problem && <p className="fy-problem" role="alert">{problem}</p>}
    </Dialog>
  )
}

/** A link from an e-mail that can't open its request: said in Vero's words for its code, never the server's message. */
function LinkNotice({ link, onClose }: { link: LinkState; onClose: () => void }) {
  if (link.failure) return <Callout tone="bad" title="This link can’t be used here.">{link.failure} <button type="button" className="v-btn sm" onClick={onClose}>Close</button></Callout>
  if (!link.answer) return <p className="muted">Opening the link from your e-mail…</p>
  if (link.answer.state === 'READY' && link.answer.request) return null
  const words = linkWords(link.answer)
  return <Callout tone={words.tone} title={words.title}>{link.answer.state === 'REFUSED' ? linkRefusalWords(link.answer.code) : ''} <button type="button" className="v-btn sm" onClick={onClose}>Close</button></Callout>
}

/**
 * Updates (Stewards; task 0030 item 7, task 0032, 0033): decisions on their own requests (approved, declined, expired),
 * their requests still waiting, and corrected documents sent again with Mark as read (recorded in the audit). What
 * has been seen of the decisions is kept in this browser (Notices.tsx), the notices on the server.
 */
export function Updates({ open = false }: { open?: boolean }) {
  const { liveSession, forYouChanged } = useStore()
  const subject = liveSession?.subject ?? ''
  const seenRevision = useSeenRevision()
  const [requests, setRequests] = useState<MyRequest[] | null>(null)
  const [notices, setNotices] = useState<IntakeNotices | null>(null)
  const [failure, setFailure] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    if (!subject) return
    let active = true
    myRequests().then((r) => { if (active) setRequests(r) }).catch((e) => { if (active) { setRequests([]); setFailure(failureText('For you: your requests did not load', e)) } })
    intakeNotices().then((n) => { if (active) setNotices(n) }).catch(() => { if (active) setNotices({ notices: [], unread: 0 }) })
    return () => { active = false }
  }, [subject, reload])
  const now = Date.now()
  void seenRevision
  const unseen = requests && subject ? unseenDecisions(subject, requests) : []
  const recent = (requests ?? []).filter((r) => isDecision(r) && now - new Date(decisionTime(r)).getTime() <= 30 * 86_400_000)
    .sort((a, b) => decisionTime(b).localeCompare(decisionTime(a)))
  const waiting = (requests ?? []).filter((r) => r.status === 'PENDING')
  const unread = notices?.unread ?? 0
  const count = unseen.length + unread
  const markRead = async (ids: string[]) => {
    setBusy(true); setProblem('')
    try { await markIntakeNoticesRead(ids); setReload((x) => x + 1); forYouChanged() }
    catch (e) { setProblem(`${PRODUCT_NAME} couldn’t mark it as read. ${failureText('Marking a notice as read failed', e)}`) }
    finally { setBusy(false) }
  }
  const first = notices?.notices[0]
  const meta = first ? sentAgainLine(first) : unseen[0] ? noticeLine(unseen[0]) : waiting.length ? `${plural(waiting.length, 'request')} waiting for a Business admin` : 'nothing new'
  return (
    <FoldGroup title="Updates" count={count} defaultOpen={open} meta={meta}>
      <section className="v-panel fy-list" aria-label="Updates">
        {requests === null || notices === null ? <SkeletonRows rows={3} columns={3} label="Loading your updates" /> : <>
          {failure && <div className="fy-none"><Callout tone="warn" title="Your requests didn't load">{failure}</Callout></div>}
          {notices.notices.map((n) => <div key={n.noticeId} className="fy-line fy-update">
            <span className="grow">{sentAgainLine(n)} <span className="faint">{whenAt(n.receivedAt, now)}</span></span>
            <button type="button" className="v-btn sm quiet" disabled={busy} onClick={() => void markRead([n.noticeId])}>Mark as read</button>
          </div>)}
          {notices.notices.length > 1 && <div className="fy-line"><button type="button" className="v-btn sm" disabled={busy} onClick={() => void markRead(notices.notices.map((n) => n.noticeId))}>
            Mark {notices.notices.length === unread ? 'all' : `these ${notices.notices.length}`} as read</button>{unread > notices.notices.length && <span className="faint"> and {unread - notices.notices.length} more.</span>}</div>}
          {notices.notices.length > 0 && <p className="faint fy-none">Each steward sees a notice until they mark it read.</p>}
          {recent.map((r) => { const isNew = unseen.some((u) => u.requestId === r.requestId); return <div key={r.requestId} className="fy-line fy-update">
            <span className="grow">{isNew && <span className="fy-new">New</span>}{noticeLine(r)} <span className="faint">{whenAt(decisionTime(r), now)}</span></span></div> })}
          {unseen.length > 0 && requests && <div className="fy-line"><button type="button" className="v-btn sm" onClick={() => { markViewed(subject, requests); forYouChanged() }}>Mark as read</button></div>}
          {waiting.map((r) => <div key={r.requestId} className="fy-line fy-update"><span className="grow">{waitingOwnLine(r, now)}</span></div>)}
          {!notices.notices.length && !recent.length && !waiting.length && !failure && <p className="muted fy-none">Nothing new. Decisions on your requests and notices for stewards show here.</p>}
          {problem && <p role="alert" className="fy-problem fy-none">{problem}</p>}
        </>}
      </section>
    </FoldGroup>
  )
}
