import { useEffect, useState, type ReactNode } from 'react'
import { PanelRightClose, Sparkles } from 'lucide-react'
import { useStore } from './store'
import { BUSINESS_LIMITS, type Doc, type RecordItem } from './model'
import { ApiRequestError } from '../api'
import { failureText } from './CardError'
import { Badge, Callout, Tabs, TechDetails, actorWords, auditEventLabel, fmtDate, fmtDateTime, fmtRel } from './ui'
import { documentActivity, documentComments, documentLevelHistory, documentTags, createDocumentComment, createDocumentTag, type LevelHistoryEntry, type LiveComment, type LiveDocumentActivity, type LiveTag, type MyRequest } from './liveApi'
import { LevelBadge, RequestItem, recordWord } from './Sensitivity'
import { markViewed, unseenDecisions, useSeenRevision } from './Notices'
import { withNewComment } from './viewerRules'

// Task 0113 (SPEC §5): the viewer's right side, tabs Details, Requests (stewards), Comments, Tags, Activity and Ask
// (development builds only, a shell for a later release). Moved here from Viewer.tsx without change of behaviour.

export type InfoTab = 'ask' | 'details' | 'requests' | 'comments' | 'tags' | 'activity'

/** The Ask tab is a later release: development builds show its shell only (the flag Home's Ask card used). */
export const showAskShell = import.meta.env.DEV

/** The server refused an action (e.g. permissions changed mid-session). Plain words, no codes. */
export const REFUSED = { title: "You can't do this", detail: "Your role doesn't allow it. Ask your Business admin if you need it." }
export const isRefused = (e: unknown) => e instanceof ApiRequestError && e.status === 403
/**
 * Task 0043: a document action's failure in the catalog's words, with the code, and the reference when Vero itself
 * failed (SDV-DOC-003 and the others); the raw error goes to the console only. Task 0044: through the shared helper
 * (errorWords), which keeps these DOC words; other failures get its four kinds.
 */
export const docFailure = (what: string, e: unknown) => failureText(what, e)
export const errorText = (e: unknown) => (isRefused(e) ? `${REFUSED.title}. ${REFUSED.detail}` : docFailure('Viewer action failed', e))

export function DocInfo({ doc, tab, setTab, embedded, requests, record, onFold, activityTop }: {
  doc: Doc; tab: InfoTab; setTab: (t: InfoTab) => void; embedded?: boolean
  /** task 0029: the Steward's own requests */ requests: MyRequest[]; record: RecordItem
  /** Inline on a wide screen: the ⇥ that folds the details. */ onFold?: () => void
  /** Task 0113: the granter's open "Let IT look" for this document, above the activity. */ activityTop?: ReactNode
}) {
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
  // Task 0113: the record's word was missing here ("The 's level"); it reads "The contract's level" now.
  const setBy = doc.level && doc.ownLevel && doc.level !== doc.ownLevel ? `The ${word}’s level` : history === null ? null : history[0] ? history[0].changedBy : 'Sending system'
  const [comment, setComment] = useState('')
  const [tag, setTag] = useState('')
  const [liveEvents, setLiveEvents] = useState<LiveDocumentActivity[]>([])
  const [includeViews, setIncludeViews] = useState(false)
  const [activityError, setActivityError] = useState('')
  useEffect(() => { if (tab !== 'activity') return; let active = true; setActivityError(''); documentActivity(doc.id, includeViews).then((rows) => { if (active) setLiveEvents(rows) }).catch((e) => { if (active) { setLiveEvents([]); setActivityError(docFailure('Viewer: activity did not load', e)) } }); return () => { active = false } }, [tab, doc.id, includeViews])
  const [liveTags, setLiveTags] = useState<LiveTag[]>([])
  const [liveComments, setLiveComments] = useState<LiveComment[]>([])
  const [metadataLoading, setMetadataLoading] = useState(false)
  const [metadataError, setMetadataError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (tab !== 'comments' && tab !== 'tags') return
    let active = true
    setMetadataLoading(true); setMetadataError('')
    const task = tab === 'comments' ? documentComments(doc.id) : documentTags(doc.id)
    task.then((items) => { if (!active) return; if (tab === 'comments') setLiveComments(items as LiveComment[]); else setLiveTags(items as LiveTag[]) })
      .catch((e) => { if (active) setMetadataError(docFailure('Viewer: comments or tags did not load', e)) })
      .finally(() => { if (active) setMetadataLoading(false) })
    return () => { active = false }
  }, [tab, doc.id])
  // Load comments when a document opens so the Comments tab shows its count (reading comments is not audited).
  useEffect(() => {
    let active = true
    documentComments(doc.id).then((items) => { if (active) setLiveComments(items) }).catch(() => {})
    return () => { active = false }
  }, [doc.id])
  const submitLiveComment = async () => {
    const value = comment.trim()
    if (!value || saving) return
    setSaving(true); setMetadataError('')
    try {
      const saved = await createDocumentComment(doc.id, value)
      setLiveComments((items) => withNewComment(items, saved)); setComment('')
      toast({ title: 'Comment added' })
    } catch (e) { setMetadataError(errorText(e)) }
    finally { setSaving(false) }
  }
  const submitLiveTag = async () => {
    const value = tag.trim()
    if (!value || saving) return
    if (liveTags.some((item) => item.tag.toLowerCase() === value.toLowerCase())) { setMetadataError('Tag already applied'); return }
    setSaving(true); setMetadataError('')
    try {
      const saved = await createDocumentTag(doc.id, value)
      setLiveTags((items) => [...items, saved]); setTag('')
      toast({ title: 'Tag added' })
    } catch (e) { setMetadataError(errorText(e)) }
    finally { setSaving(false) }
  }
  const body = (
    <>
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
          {liveComments.map((c) => <article key={c.commentId} className="v-comment"><header><strong>{c.createdBy}</strong><span>{fmtRel(c.createdAt)}</span></header><p>{c.comment}</p></article>)}
          {can('ADD_DOCUMENT_COMMENT') && !doc.quarantined && <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); void submitLiveComment() }}>
            <textarea className="v-textarea" aria-label="New comment" value={comment} maxLength={BUSINESS_LIMITS.maxCommentLength} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment for other authorized users" />
            <button type="submit" className="v-btn sm" style={{ alignSelf: 'flex-end' }} disabled={!comment.trim() || saving}>Add comment</button>
          </form>}
        </>
      )}
      {tab === 'tags' && (
        <>
          {metadataLoading && <p className="faint">Loading tags…</p>}
          {metadataError && <Callout tone="warn" title={metadataError.startsWith(REFUSED.title) ? REFUSED.title : 'Tags unavailable'}>{metadataError.startsWith(REFUSED.title) ? REFUSED.detail : metadataError}</Callout>}
          <div className="v-tagrow">{liveTags.length === 0 ? <span className="faint">No tags yet.</span> : liveTags.map((t) => <Badge key={t.tagId} tone="outline">{t.tag}</Badge>)}</div>
          {can('ADD_DOCUMENT_TAG') && !doc.quarantined && <form className="row" onSubmit={(e) => { e.preventDefault(); void submitLiveTag() }}>
            <input className="v-input grow" aria-label="New tag" value={tag} maxLength={BUSINESS_LIMITS.maxTagLength} onChange={(e) => setTag(e.target.value)} placeholder="Add tag" />
            <button type="submit" className="v-btn" disabled={!tag.trim() || saving}>Add</button>
          </form>}
        </>
      )}
      {tab === 'activity' && (<>
        {activityTop}
        <label className="v-check"><input type="checkbox" checked={includeViews} onChange={(e) => setIncludeViews(e.target.checked)} />Include document view activity</label>
        {activityError && <Callout tone="warn" title="Activity unavailable">{activityError}</Callout>}
        {!activityError && liveEvents.length === 0 && <p className="faint">No matching activity.</p>}
        <ol className="v-timeline">
          {liveEvents.map((a) => <li key={a.auditEventId}><span className={`pt ${a.outcome === 'SUCCESS' ? 'ok' : 'bad'}`} aria-hidden /><div className="stack" style={{ gap: 0 }}><strong>{auditEventLabel(a.action, a.safeDetailsJson, doc.filename, true)}</strong><span>{actorWords(a.actorType)} · {fmtDateTime(a.occurredAt)}</span></div></li>)}
        </ol>
      </>)}
      {tab === 'ask' && showAskShell && <AskShell record={record} />}
    </>
  )
  const tabs = [
    { id: 'details', label: 'Details' },
    ...(stewardView ? [{ id: 'requests', label: `Requests${mine.some((r) => r.status === 'PENDING' || r.status === 'APPROVED') ? ` ${mine.filter((r) => r.status === 'PENDING' || r.status === 'APPROVED').length}` : ''}`, count: unseen, countLabel: `${unseen} new decision${unseen === 1 ? '' : 's'}` }] : []),
    { id: 'comments', label: `Comments${liveComments.length ? ` ${liveComments.length}` : ''}` },
    { id: 'tags', label: 'Tags' },
    { id: 'activity', label: 'Activity' },
    ...(showAskShell ? [{ id: 'ask', label: 'Ask' }] : []),
  ]
  return (
    <>
      <div className="vw-info-head">
        <Tabs label="Document information" value={tab} onChange={(t) => setTab(t as InfoTab)} tabs={tabs} />
        {onFold && <button type="button" className="v-btn quiet icon sm vw-fold" onClick={onFold} aria-label="Hide details" title="Hide details (⇥)"><PanelRightClose size={16} /></button>}
      </div>
      {embedded ? <div className="stack-lg">{body}</div> : <div className="vw-panel-body">{body}</div>}
    </>
  )
}

/**
 * Board ViewerV2, Ask tab (a later release; development builds only): the shell with its scope sentence. Nothing is
 * asked or sent: the box and the button are disabled.
 */
function AskShell({ record }: { record: RecordItem }) {
  const word = recordWord(record)
  const id = record.identifiers[0]?.value ?? ''
  const n = record.docs.length
  return (
    <section className="vw-ask" aria-label="Ask">
      <h2><Sparkles size={16} aria-hidden />Ask about this {word} <Badge tone="ok">Later release</Badge></h2>
      <p className="muted">Answers only from {word} {id} · {n} document{n === 1 ? '' : 's'} · only what you can see. Redacted text is never used.</p>
      <textarea className="v-textarea" disabled aria-label="Question" placeholder="Ask a question about this record" />
      <button type="button" className="v-btn sm" disabled style={{ alignSelf: 'flex-end' }}>Ask</button>
      <p className="faint vw-small">Doesn&apos;t search other records; for that, use Records.</p>
    </section>
  )
}
