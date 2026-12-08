import { AlertTriangle, ArrowRight } from 'lucide-react'
import type { RecordSummary } from '../api'
import type { Source } from './model'
import type { RecentRecord } from './liveApi'
import { Callout, SkeletonRows, fmtRel } from './ui'
import { extraField } from './recordColumns'
import { RestrictedLock, UnavailableMark } from './recordMarks'
import { canOpenDocuments } from './liveMatchRules'

// Task 0112 (SPEC §4, board RecordsC "Before search"; was Home.tsx): before a search, Recently viewed and Needs
// attention side by side under the filter row. A Recently viewed row opens the record; its "Open documents →" opens
// the first document in the viewer. The Ask card of Home is gone (SPEC §5).

export type Attention = { sourceId: string; record: RecordSummary }
/** Needs attention: at most this many records (records with missing documents received in the last 30 days). */
export const ATTENTION_LIMIT = 5

export function RecentlyViewed({ recent, error, sources, onOpen, onOpenDocs }: { recent: RecentRecord[] | null; error: string; sources: Source[]; onOpen: (r: RecentRecord) => void; onOpenDocs: (r: RecentRecord) => void }) {
  return (
    <section className="rc-card" aria-labelledby="rc-recent">
      <header className="rc-card-head"><h2 id="rc-recent">Recently viewed</h2><span className="faint">Only you see this list</span></header>
      {error ? <div className="rc-card-pad"><Callout tone="warn" title="Recently viewed is unavailable">{error}</Callout></div> : recent === null ? <SkeletonRows rows={4} columns={4} label="Loading recently viewed" /> : recent.length === 0 ? (
        <p className="rc-empty">Records you open will show here.</p>
      ) : (
        <ul className="rc-list">
          {recent.map((r) => {
            const preview = r.record.metadataPreview.map((f) => ({ fieldKey: f.fieldKey, label: f.displayLabel, value: f.value }))
            const extra = extraField(r.record.title, preview, sources.find((s) => s.id === r.sourceId))
            const number = r.record.identifiers[0]?.value ?? '—'
            return (
              <li key={r.record.recordRef} className="rc-recent">
                <button type="button" className="rc-recent-row" onClick={() => onOpen(r)}>
                  <span className="mono rc-recent-num">{number}<RestrictedLock level={r.record.restrictedLevel} /><UnavailableMark count={r.record.unavailableDocumentCount} /></span>
                  <span className="rc-recent-name">{r.record.title || number}</span>
                  <span className="faint rc-recent-type">{extra?.value ?? ''}</span>
                  <span className="faint rc-recent-when">{fmtRel(r.lastOpenedAt)}</span>
                </button>
                {canOpenDocuments(r.record)
                  ? <button type="button" className="v-btn quiet sm rc-open-docs" onClick={() => onOpenDocs(r)} aria-label={`Open documents of ${number}`}>Open documents<ArrowRight size={14} aria-hidden /></button>
                  : <span className="rc-open-docs" aria-hidden />}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function NeedsAttention({ attention, error, sourceName, onOpen, onShowAll }: { attention: Attention[] | null; error: string; sourceName: (id: string) => string; onOpen: (a: Attention) => void; onShowAll: (a: Attention) => void }) {
  return (
    <section className="rc-card" aria-labelledby="rc-attention">
      <header className="rc-card-head"><h2 id="rc-attention">Needs attention</h2>
        {/* Task 0005's "Show all": every record with missing documents, received in the last 30 days. */}
        {attention && attention.length > 0 && !error && (
          <button type="button" className="v-btn quiet sm" onClick={() => onShowAll(attention[0])}>Show all<ArrowRight size={14} aria-hidden /></button>
        )}
      </header>
      {error ? <div className="rc-card-pad"><Callout tone="warn" title="Needs attention is unavailable">{error}</Callout></div> : attention === null ? <SkeletonRows rows={2} columns={2} label="Loading needs attention" /> : attention.length === 0 ? (
        <p className="rc-empty">Nothing needs attention.</p>
      ) : (
        <ul className="rc-list">
          {attention.map((a) => (
            <li key={a.record.recordRef}>
              <button type="button" className="rc-attention" onClick={() => onOpen(a)}>
                <AlertTriangle size={16} aria-hidden className="rc-attention-icon" />
                <span className="grow"><strong>{a.record.identifiers[0]?.value ?? '—'}{a.record.title && <> · {a.record.title}</>}</strong><br />
                  <span className="faint">{a.record.incompleteExpectedCount
                    ? `Only ${a.record.incompleteReceivedCount ?? 0} of ${a.record.incompleteExpectedCount} documents have arrived. The rest are still coming from ${sourceName(a.sourceId)}.`
                    : 'Some documents have not arrived yet.'}</span></span>
                {a.record.incompleteExpectedCount ? <span className="v-badge warn">{a.record.incompleteReceivedCount ?? 0} of {a.record.incompleteExpectedCount}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
