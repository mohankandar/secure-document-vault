import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Search, SlidersHorizontal } from 'lucide-react'
import type { RecordSummary } from '../api'
import { useStore } from './store'
import type { RecordItem, Source } from './model'
import { LOCKED_MESSAGE } from './Sensitivity'
import { schema, search, record as loadRecord, toSource, toSummary, toRecord, recentRecords as loadRecentRecords, RECENT_LIMIT, type RecentRecord } from './liveApi'
import { LoadErrorCard, describeFailure, failureText, loadFailed, type Failure } from './CardError'
import { Drawer, EmptyCard, SkeletonRows, useMediaQuery } from './ui'
import { Viewer } from './Viewer'
import { boxLabel, quickRange } from './searchRouting'
import { NOTHING_TO_SEARCH, defaultSource, nothingToSearchIn, rememberSourceChoice, searchableSources } from './sourceChoice'
import { anywhereProblem, identifierCriteria } from './quickSearchRules'
import { NO_RANGE, effectiveSort, emptyApplied, filterCount, hasCriteria, recordCount, sortPage, type Applied, type SortKey } from './recordSearchRules'
import { readingApplies, type DateReading } from './typedDates'
import { useLiveMatches, type LivePick } from './LiveMatches'
import { labelInSentence } from './liveMatchRules'
import { AllFilters, RecordsFilterRow } from './RecordsFilters'
import { ResultsHead, ResultsList, ResultsPager, isLoaded, type DocsState } from './RecordsResults'
import { NeedsAttention, RecentlyViewed, ATTENTION_LIMIT, type Attention } from './RecordsStart'
import { RecordPanelBody, type Summary } from './RecordPanel'
import { readsOnly } from './readOnlyActions'

// Task 0112 (SPEC §4, boards RecordsC, RecordsCDark, RecordsResults, IpadV2, RoleScreens view 1): Home and Records are
// one page. Before a search: the greeting, the search box, the filter row, then Recently viewed and Needs attention.
// After a search the box stays in place and the results replace those two cards. Replaces Home.tsx and Workspace.tsx.
// The page stays mounted (hidden) on other pages, so a search survives a visit elsewhere (Shell).

const greetingFor = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')
const firstNameOf = (displayName?: string | null) => displayName?.trim().split(/\s+/)[0] || ''
// Task 0119: field labels in a sentence keep their acronyms ("contract number", "member SSN").
const lower = labelInSentence

/** What to do with a record once the search that finds it has come back. */
type Pending = { ref: string; then: 'panel' | 'docs'; /** the search count when it was asked; acts on a later search only */ after: number }

export function Records() {
  const { liveSession, records, setRecords, selectedRef, setSelectedRef, openDocId, setOpenDocId, can, setResultsShown, searchRequest, requestSearch, recentRecords, setRecentRecords, route, heldRoles, toast } = useStore()
  const [sources, setSources] = useState<Source[]>([])
  const [schemaStatus, setSchemaStatus] = useState<'loading' | 'live' | 'error'>('loading')
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'live' | 'error'>('idle')
  // A failed load shows the shared card (plain words + reference); Try again re-runs the loads.
  const [failure, setFailure] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [summaries, setSummaries] = useState<Record<string, Summary>>({})
  const [sourceId, setSourceId] = useState('')
  const [applied, setApplied] = useState<Applied | null>(null)
  const [box, setBox] = useState('')
  const [boxMessage, setBoxMessage] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  // Task 0112: rows whose documents strip has been on screen; only those load their record (an audited opening).
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const markSeen = useCallback((ref: string) => setSeen((s) => (s.has(ref) ? s : new Set(s).add(ref))), [])
  const [docsState, setDocsState] = useState<Record<string, DocsState>>({})
  const [sort, setSort] = useState<SortKey>('best')
  const [doneSeq, setDoneSeq] = useState(0)
  const [pending, setPending] = useState<Pending | null>(null)
  const filtersButton = useRef<HTMLButtonElement>(null)
  // iPad width and below: rows instead of a table, the record panel as a bottom sheet (SPEC §4, §10).
  const wide = useMediaQuery('(min-width: 1024px)')
  const recordsRef = useRef(records)
  recordsRef.current = records

  // ---- Each visit: the person's own Recently viewed list (once per visit, as Home and Records did before; the ref
  // keeps it to one call even when React runs the effect twice), and Needs attention. The page stays mounted while
  // hidden, so the loads follow the route, not the mount. The list also feeds the search box's "Records you opened
  // recently" (no server call while typing).
  const onRecords = route.area === 'workspace'
  const loadedThisVisit = useRef(false)
  const [visit, setVisit] = useState(0)
  const [recentError, setRecentError] = useState('')
  const loadRecent = useCallback(() => {
    setRecentError('')
    loadRecentRecords(RECENT_LIMIT).then((r) => setRecentRecords(r.records))
      .catch((e) => setRecentError(failureText('Records: recently viewed did not load', e)))
  }, [setRecentRecords])
  useEffect(() => {
    // Leaving the page closes its panels (the page stays mounted, hidden); the viewer stays as it was.
    if (!onRecords) { loadedThisVisit.current = false; setPanelOpen(false); setFiltersOpen(false); return }
    if (loadedThisVisit.current) return
    loadedThisVisit.current = true
    setVisit((v) => v + 1)
    loadRecent()
  }, [onRecords, loadRecent])
  // Home and Records were two pages, so going back to Home reloaded the list. On one page, the start state coming
  // back after a search (Clear) reloads it once, so a record opened from the results is listed first.
  const searchedSinceLoad = useRef(false)
  useEffect(() => {
    if (applied) { searchedSinceLoad.current = true; return }
    if (!searchedSinceLoad.current || !onRecords) return
    searchedSinceLoad.current = false
    loadRecent()
  }, [applied, onRecords, loadRecent])

  useEffect(() => {
    let active = true
    setSchemaStatus('loading')
    schema().then((s) => { if (active) { setSources(s.sources.map(toSource)); setSchemaStatus('live') } })
      .catch((e) => { if (active) { setFailure(loadFailed('Search fields did not load', e)); setSchemaStatus('error') } })
    return () => { active = false }
  }, [reload])
  // One fixed rule for the default (sourceChoice.ts, task 0023).
  useEffect(() => { if (!sources.length || sourceId) return; const d = defaultSource(sources); if (d) setSourceId(d.id) }, [sources, sourceId])
  const candidates = useMemo(() => searchableSources(sources), [sources])
  const sourcesKnown = schemaStatus === 'live'
  const nothingToSearch = sourcesKnown && nothingToSearchIn(sources)
  // Task 0119: the default as soon as the sending systems are known. The effect above sets `sourceId` one render later;
  // an Enter in that render searched with an empty source, which the server refused (SDV-SYS-015).
  const activeSourceId = applied?.sourceId ?? (sourceId || defaultSource(sources)?.id || '')
  const source = sources.find((s) => s.id === activeSourceId) ?? defaultSource(sources)
  const fields = useMemo(() => source?.fields.filter((f) => f.searchable) ?? [], [source])
  const sourceName = (id: string) => sources.find((s) => s.id === id)?.name ?? 'the sending system'

  // Needs attention: records with missing documents received in the last 30 days, from each source (5 at most).
  const [attention, setAttention] = useState<Attention[] | null>(null)
  const [attentionError, setAttentionError] = useState('')
  useEffect(() => {
    if (!visit || !sourcesKnown) return
    if (!candidates.length) { setAttention([]); return }
    let active = true
    setAttention(null)
    setAttentionError('')
    const last30 = quickRange('Last 30 days')
    Promise.all(candidates.map((s) => search(s.id, {}, last30, NO_RANGE, 1, { incompleteOnly: true, pageSize: ATTENTION_LIMIT })
      .then((r) => r.records.map((record) => ({ sourceId: s.id, record })))))
      .then((lists) => { if (active) setAttention(lists.flat().sort((a, b) => b.record.latestSubmissionAt.localeCompare(a.record.latestSubmissionAt)).slice(0, ATTENTION_LIMIT)) })
      .catch((e) => { if (active) { setAttention([]); setAttentionError(failureText('Records: needs attention did not load', e)) } })
    return () => { active = false }
  }, [visit, sourcesKnown, candidates])

  // ---- The search
  useEffect(() => {
    setExpanded(new Set()); setSeen(new Set())
    setDocsState({})
    if (!applied) { setRecords([]); setSummaries({}); setHasMore(false); setSearchStatus('idle'); return }
    let active = true
    setSearchStatus('loading')
    search(applied.sourceId, applied.c, applied.received, applied.updated, page, { incompleteOnly: applied.incompleteOnly, anywhere: applied.anywhere }).then((r) => {
      if (!active) return
      setRecords(r.records.map((x) => toSummary(x, applied.sourceId)))
      setSummaries(Object.fromEntries(r.records.map((x) => [x.recordRef, {
        title: x.title ?? null,
        identifiers: x.identifiers.map((f) => ({ label: f.displayLabel, value: f.value })),
        preview: x.metadataPreview.map((f) => ({ label: f.displayLabel, value: f.value })),
        docs: x.availableDocumentCount, incomplete: x.incomplete,
        expected: x.incompleteExpectedCount ?? 0, received: x.incompleteReceivedCount ?? 0,
        matched: x.matchedFields ?? [],
        restricted: x.restrictedLevel ?? null,
        unavailable: x.unavailableDocumentCount ?? 0,
      }])))
      setHasMore(r.hasMore)
      setSearchStatus('live')
      setDoneSeq((n) => n + 1)
      // One result: its documents open at once (SPEC §4).
      if (page === 1 && !r.hasMore && r.records.length === 1) setExpanded(new Set([r.records[0].recordRef]))
    }).catch((e) => { if (active) { setFailure(loadFailed('The search did not load', e)); setRecords([]); setSummaries({}); setSearchStatus('error'); setDoneSeq((n) => n + 1) } })
    return () => { active = false }
  }, [applied, page, setRecords, reload])

  const shown = useMemo(() => sortPage(records, effectiveSort(sort, !!applied?.anywhere)), [records, sort, applied?.anywhere])
  useEffect(() => { setResultsShown(!!applied && searchStatus === 'live' && records.length > 0); return () => setResultsShown(false) }, [applied, searchStatus, records.length, setResultsShown])
  const selected = records.find((r) => r.ref === selectedRef) ?? null
  const showPanel = !!selected && panelOpen

  // ---- A record's documents, loaded once (GET records/{ref}, audited as the record opened) and shared by the row,
  // the record panel and the viewer. A second ask while one is on its way waits for it.
  const inflight = useRef(new Map<string, Promise<RecordItem>>())
  const ensureLoaded = useCallback((ref: string): Promise<RecordItem> => {
    const known = recordsRef.current.find((r) => r.ref === ref)
    if (known && isLoaded(known)) return Promise.resolve(known)
    const waiting = inflight.current.get(ref)
    if (waiting) return waiting
    setDocsState((s) => ({ ...s, [ref]: 'loading' }))
    const p = loadRecord(ref).then((x) => {
      const item = toRecord(x)
      setRecords((prev) => prev.map((r) => (r.ref === ref ? item : r)))
      setDocsState((s) => ({ ...s, [ref]: undefined }))
      return item
    }).catch((e) => {
      describeFailure('Records: the record did not load', e)
      setDocsState((s) => ({ ...s, [ref]: 'error' }))
      throw e
    }).finally(() => inflight.current.delete(ref))
    inflight.current.set(ref, p)
    return p
  }, [setRecords])

  // Each row whose documents are open loads its record once (▸, Expand all, one result) when its strip is on screen;
  // a failed one waits for Try again.
  useEffect(() => {
    expanded.forEach((ref) => {
      if (!seen.has(ref)) return
      const r = records.find((x) => x.ref === ref)
      if (r && !isLoaded(r) && !docsState[ref]) void ensureLoaded(ref).catch(() => undefined)
    })
  }, [expanded, seen, records, docsState, ensureLoaded])

  // A record chosen here or elsewhere ("Go to") loads in full; one chosen without a document opening opens its panel.
  useEffect(() => {
    if (!selectedRef) return
    if (!openDocId) setPanelOpen(true)
    ensureLoaded(selectedRef).catch((e) => {
      setPanelOpen(false)
      toast({ tone: 'bad', title: "The record didn't load", detail: failureText('Records: the record did not load', e) })
    })
    // Only when the choice changes.
  }, [selectedRef])

  const runSearch = (next: Applied | null) => {
    setPage(1)
    setSort('best')
    setApplied(next && hasCriteria(next) ? next : null)
    setSelectedRef(null)
    setPanelOpen(false)
    setPending(null)
  }
  const openRecord = (ref: string) => { setSelectedRef(ref); setPanelOpen(true) }
  const openDoc = (r: RecordItem, docId: string) => {
    if (!can('VIEW_PDF')) return
    setFailure(null)
    setOpenDocId(docId)
    setSelectedRef(r.ref)
  }
  /** Straight to the viewer at the record's first document; a record with none this person can open says why. */
  const openDocsOf = (ref: string) => {
    if (!can('VIEW_PDF')) { openRecord(ref); return }
    ensureLoaded(ref).then((item) => {
      if (!item.docs.length) { toast({ tone: 'bad', title: item.locked?.length ? LOCKED_MESSAGE : 'This record has no viewable documents' }); return }
      setExpanded((s) => new Set(s).add(ref))
      setOpenDocId(item.docs[0].id)
      setSelectedRef(ref)
    }).catch((e) => toast({ tone: 'bad', title: "The documents didn't open", detail: failureText('Records: open documents failed', e) }))
  }
  /** As Home did: Records finds exactly that record (by its searchable identifiers), then opens it or its documents. */
  const findRecord = (srcId: string, rec: RecordSummary, then: Pending['then']) => {
    setBox(''); setBoxMessage('')
    const c = identifierCriteria(rec, sources.find((s) => s.id === srcId))
    runSearch({ ...emptyApplied(srcId), c })
    // Without a searchable identifier there is no search to wait for (as before: nothing opens).
    if (Object.keys(c).length) setPending({ ref: rec.recordRef, then, after: doneSeq })
  }
  useEffect(() => {
    if (!pending || doneSeq <= pending.after) return
    setPending(null)
    if (searchStatus !== 'live' || !records.some((r) => r.ref === pending.ref)) return
    if (pending.then === 'docs') openDocsOf(pending.ref)
    else openRecord(pending.ref)
  }, [pending, doneSeq, searchStatus, records])

  // ---- The box. Enter (or Search) searches every searchable field ("anywhere", task 0022) with the filters in use;
  // the list under it offers a typed date, live matches, one field, or a record opened recently.
  const searchEverywhere = () => {
    const text = box.trim()
    if (!text) return
    // Enter before the sending systems have loaded: hand the text to the request below, which runs it once they are known.
    if (!sourcesKnown && schemaStatus !== 'error') { requestSearch({ anywhere: text }); return }
    if (nothingToSearch) { setBoxMessage(NOTHING_TO_SEARCH); return }
    const problem = anywhereProblem(text)
    if (problem) { setBoxMessage(problem); return }
    setBoxMessage('')
    runSearch({ ...(applied ?? emptyApplied(activeSourceId)), anywhere: text })
  }
  const applyDate = (reading: DateReading) => {
    if (!readingApplies(reading)) return searchEverywhere()
    const base = applied ?? emptyApplied(activeSourceId)
    const t = reading.target
    setBox(''); setBoxMessage('')
    if (t.kind === 'field') runSearch({ ...base, c: { ...base.c, [t.key]: reading.from } })
    else runSearch({ ...base, [t.kind]: { from: reading.from, to: reading.to } })
  }
  const onPick = (pick: LivePick) => {
    if (pick.kind === 'everywhere') return searchEverywhere()
    if (pick.kind === 'date') return applyDate(pick.reading)
    if (pick.kind === 'recent') return findRecord(pick.recent.sourceId, pick.recent.record, 'panel')
    if (pick.kind === 'record') return source && findRecord(source.id, pick.record, pick.docs ? 'docs' : 'panel')
    const base = applied ?? emptyApplied(activeSourceId)
    setBoxMessage('')
    runSearch({ ...base, c: { ...base.c, [pick.field.key]: box.trim() } })
    setBox('')
  }
  const live = useLiveMatches({ text: box, source, fields, recent: recentRecords, enabled: !nothingToSearch && !!source, onPick })
  // Task 0127: a search sent before the live list had loaded closes it too, or the list would open over the results later.
  const submitBox = (e?: FormEvent) => { e?.preventDefault(); live.close(); searchEverywhere() }
  const clearAll = () => { setBox(''); setBoxMessage(''); runSearch(null) }

  // ---- Searches started elsewhere (store.requestSearch): run them once the sources are known; optionally open a record.
  const handledRequest = useRef(0)
  useEffect(() => {
    if (!searchRequest || handledRequest.current === searchRequest.id || !sources.length) return
    handledRequest.current = searchRequest.id
    // A named system (a record opened from the list) is searched even if it can't be the default; otherwise the rule.
    const src = sources.find((s) => s.id === searchRequest.sourceId) ?? sources.find((s) => s.id === sourceId) ?? defaultSource(sources)
    if (!src) { if (searchRequest.anywhere !== undefined) { setBox(searchRequest.anywhere); setBoxMessage(NOTHING_TO_SEARCH) } return }
    const base: Applied = { ...emptyApplied(src.id), incompleteOnly: !!searchRequest.incompleteOnly, received: searchRequest.receivedLast30Days ? quickRange('Last 30 days') : NO_RANGE }
    setFiltersOpen(false)
    if (searchRequest.anywhere !== undefined) {
      const problem = anywhereProblem(searchRequest.anywhere)
      if (problem) { setBox(searchRequest.anywhere); setBoxMessage(problem) }
      else { setBox(searchRequest.anywhere.trim()); setBoxMessage(''); runSearch({ ...base, anywhere: searchRequest.anywhere.trim() }) }
    } else if (searchRequest.criteria || searchRequest.incompleteOnly || searchRequest.receivedLast30Days) {
      setBox(''); setBoxMessage(''); runSearch({ ...base, c: searchRequest.criteria ?? {} })
    }
    if (searchRequest.openFilters) setFiltersOpen(true)
    if (searchRequest.selectRef) setPending({ ref: searchRequest.selectRef, then: 'panel', after: doneSeq })
  }, [searchRequest, sources])

  const changeSource = (id: string) => {
    rememberSourceChoice(id)
    setSourceId(id)
    // The typed text and the dates go with the person to the other source; its own fields don't.
    if (applied && applied.sourceId !== id) runSearch({ ...applied, sourceId: id, c: {} })
  }

  // ---- Words
  const label = boxLabel(fields)
  const parts = label ? label.split(' or ') : []
  // "Contract number or co-borrower", from the system's own labels.
  const placeholder = nothingToSearch ? 'Nothing to search yet' : parts.length ? parts.map((p, i) => (i ? lower(p) : p)).join(' or ') : 'Use Filters to search'
  const reader = readsOnly(heldRoles.map((r) => r.id))
  const lede = reader
    ? 'You can read Standard and Confidential documents and add notes and tags. Downloads, prints and level changes go to a steward.'
    : parts.length ? `Find a ${parts.map(lower).join(', a ')} or a document.` : 'Find a record or a document.'
  const firstName = firstNameOf(liveSession?.displayName)
  const greeting = greetingFor(new Date().getHours())
  const appliedSource = (applied ? sources.find((s) => s.id === applied.sourceId) : source) ?? source
  const quotedText = applied?.anywhere ? ` for “${applied.anywhere}”` : ''
  const countLine = !applied ? '' : searchStatus === 'loading' ? `Searching${quotedText}…` : searchStatus === 'error' ? `Search${quotedText}`
    : records.length === 0 ? `No records${quotedText}`
      : records.length === 1 && !hasMore && page === 1 ? `1 record${quotedText} · its documents are open below`
        : `${recordCount(records.length, hasMore)}${quotedText} in ${appliedSource?.name ?? ''}`
  const n = filterCount(applied)
  const panelTitle = selected ? selected.title : ''
  const allOpen = shown.length > 0 && shown.every((r) => expanded.has(r.ref))
  const toggle = (ref: string) => {
    if (expanded.has(ref)) { setExpanded((s) => { const next = new Set(s); next.delete(ref); return next }); return }
    setExpanded((s) => new Set(s).add(ref))
  }
  const expandAll = () => {
    if (allOpen) { setExpanded(new Set()); return }
    setExpanded(new Set(shown.map((r) => r.ref)))
  }
  const sensitiveLabels = fields.filter((f) => f.sensitive && f.type !== 'DATE').map((f) => f.label)

  const filterRow = !nothingToSearch && sourcesKnown && (
    <RecordsFilterRow sources={candidates} source={appliedSource} defaultId={defaultSource(sources)?.id} applied={applied} disabled={nothingToSearch}
      onSource={changeSource} onApply={(next) => { setBoxMessage(''); if (!next.anywhere) setBox(''); runSearch(next) }} onOpenAll={() => setFiltersOpen(true)}
      onClear={clearAll} canClear={!!applied || !!box} />
  )

  const results = !applied ? null : searchStatus === 'loading' || searchStatus === 'idle' ? <section className="rc-card"><SkeletonRows rows={6} columns={6} label="Searching" /></section>
    : searchStatus === 'error' ? (failure ? <LoadErrorCard title={failure.title ?? 'The search didn’t load'} failure={failure} onRetry={() => { setFailure(null); setReload((x) => x + 1) }} /> : null)
      : records.length === 0 ? (
        <EmptyCard title="No records match" icon={<Search size={20} />} action={
          <div className="row wrap" style={{ gap: 8 }}>
            {(!applied.anywhere || n > 1) && <button type="button" className="v-btn sm" onClick={() => { if (!applied.anywhere) setBox(''); runSearch(applied.anywhere ? { ...emptyApplied(applied.sourceId), anywhere: applied.anywhere } : null) }}>Remove filters</button>}
            <button type="button" className="v-btn sm" onClick={() => setFiltersOpen(true)}>Open all filters</button>
          </div>}>
          {applied.anywhere
            ? `Nothing in ${appliedSource?.name ?? 'this source'} matches “${applied.anywhere}” with these filters. Check the spelling, remove a filter, or try another source.${sensitiveLabels.length ? ` ${sensitiveLabels.join(', ')} ${sensitiveLabels.length === 1 ? 'matches' : 'match'} the whole name only.` : ''}`
            : 'Check the number for typos, remove a filter, or search a shorter part of a name. Exact fields must match in full.'}
        </EmptyCard>
      ) : (
        <>
          <ResultsHead count={records.length} hasMore={hasMore} sourceName={appliedSource?.name ?? ''} matched={applied.anywhere ? shown.map((r) => summaries[r.ref]?.matched ?? []) : []}
            sort={effectiveSort(sort, !!applied.anywhere)} onSort={setSort} identifierLabel={shown.find((r) => r.identifiers[0])?.identifiers[0]?.label} anywhere={!!applied.anywhere} onExpandAll={expandAll} allOpen={allOpen} />
          <section className="rc-card rc-results">
            <ResultsList results={shown} summaries={summaries} source={appliedSource} needle={applied.anywhere} expanded={expanded} docsState={docsState} selectedRef={selectedRef}
              onToggle={toggle} onDetails={openRecord} onOpenDoc={openDoc} onRetryDocs={(ref) => { void ensureLoaded(ref).catch(() => undefined) }} onSeen={markSeen} narrow={!wide} />
          </section>
          <ResultsPager page={page} shown={records.length} hasMore={hasMore} onPage={(p) => { setPage(p); setSelectedRef(null); setPanelOpen(false) }} />
        </>
      )

  return (
    <div className="rc">
      <header className="rc-head">
        {applied ? <><h1>Records</h1><p className="muted" aria-live="polite">{countLine}</p></> : <><h1>{firstName ? `${greeting}, ${firstName}` : greeting}</h1><p className="muted">{lede}</p></>}
      </header>

      {/* One box with Filters and Search inside it (board RecordsC); the live list opens under it. */}
      <div className="qs-anchor">
        <form className="rc-search" role="search" aria-label="Record search" onSubmit={submitBox}>
          <Search size={20} aria-hidden />
          <input type="search" aria-label="Search records" value={box} autoComplete="off" spellCheck={false} {...live.inputProps}
            placeholder={placeholder} aria-describedby={boxMessage ? 'rc-box-message' : undefined}
            onChange={(e) => { setBox(e.target.value); setBoxMessage(''); live.typing(e.target.value) }}
            onKeyDown={(e) => { if (live.onKeyDown(e)) return; if (e.key === 'Escape') { e.preventDefault(); setBox(''); setBoxMessage('') } }} />
          <button ref={filtersButton} type="button" className="v-btn quiet" aria-expanded={filtersOpen} disabled={nothingToSearch || schemaStatus === 'error'} onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={16} aria-hidden /><span>Filters{n > 0 && <span aria-label={`${n} in use`}> · {n}</span>}</span>
          </button>
          <button type="submit" className="v-btn primary">Search</button>
        </form>
        {live.list}
      </div>
      {boxMessage && <p id="rc-box-message" className="rc-box-message" role="status">{boxMessage}</p>}

      {filterRow}

      {schemaStatus === 'error' ? (failure ? <LoadErrorCard title="Records didn’t load" failure={failure} onRetry={() => { setFailure(null); setReload((x) => x + 1) }} /> : null)
        : schemaStatus === 'loading' ? <section className="rc-card"><SkeletonRows rows={4} columns={4} label="Loading records" /></section>
          : !applied && nothingToSearch ? (
            <EmptyCard title="There’s nothing to search yet" icon={<Search size={20} />}>Records appear here once a sending system delivers documents. If you expected records, tell your IT team.</EmptyCard>
          ) : applied ? results : (
            <div className="rc-start">
              <RecentlyViewed recent={recentRecords} error={recentError} sources={sources}
                onOpen={(r: RecentRecord) => findRecord(r.sourceId, r.record, 'panel')} onOpenDocs={(r: RecentRecord) => findRecord(r.sourceId, r.record, 'docs')} />
              <NeedsAttention attention={attention} error={attentionError} sourceName={sourceName}
                onOpen={(a) => findRecord(a.sourceId, a.record, 'panel')}
                onShowAll={(a) => { setBox(''); runSearch({ ...emptyApplied(a.sourceId), incompleteOnly: true, received: quickRange('Last 30 days') }) }} />
            </div>
          )}

      {filtersOpen && candidates.length > 0 && (
        <AllFilters sources={candidates} initial={applied ?? emptyApplied(activeSourceId)}
          onApply={(next) => { setFiltersOpen(false); setBoxMessage(''); if (!next.anywhere) setBox(''); rememberSourceChoice(next.sourceId); setSourceId(next.sourceId); runSearch(next); filtersButton.current?.focus() }}
          onClose={() => setFiltersOpen(false)} />
      )}
      {showPanel && selected && !openDocId && (
        <Drawer eyebrow="Record" title={panelTitle} sheet={!wide} onClose={() => setPanelOpen(false)}
          footer={can('VIEW_PDF') && selected.docs[0] ? <button type="button" className="v-btn primary" onClick={() => openDoc(selected, selected.docs[0].id)}>Open documents<ArrowRight size={16} aria-hidden /></button> : undefined}>
          <RecordPanelBody record={selected} summary={summaries[selected.ref]} source={appliedSource} needle={applied?.anywhere} onOpen={(id) => openDoc(selected, id)} />
        </Drawer>
      )}
      {selected && openDocId && can('VIEW_PDF') && <Viewer record={selected} results={shown} docId={openDocId} onClose={() => setOpenDocId(null)} recordTitle={panelTitle} backLabel="Records" />}
    </div>
  )
}
