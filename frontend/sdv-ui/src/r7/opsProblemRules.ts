import type { OpsDetail } from './liveApi'
import { PROCESSING_ERROR_WORDS, problemSentences, type ProblemFacts, type ProblemKind } from './problemWords'
import { PRODUCT_NAME } from './brand'

// Task 0116 (SPEC §9, boards ItAdmin "Status" and PlatformOps "Problems"): the problems by kind, for IT › Status and
// Operations › Problems. The server lists three kinds of problem (OPERATIONS-MAP "Problems list"); each item carries the
// state the server found it in. This module maps those states onto the kinds shown on screen, and names any state or
// code that fits no kind, so nothing is hidden: such an item shows under All as "Other", with its state.

/** The kinds on screen, in the order of the chips. "other" is never a chip: it shows under All only. */
export type ShownKind = ProblemKind | 'other'
export const KIND_FILTERS: { id: 'all' | ProblemKind; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'store', label: 'Could not store' }, { id: 'stuck', label: 'Stuck' }, { id: 'missing', label: 'Missing documents' },
]
export const KIND_WORDS: Record<ShownKind, { label: string; tone: 'bad' | 'warn' | '' }> = {
  store: { label: 'Could not store', tone: 'bad' },
  stuck: { label: 'Stuck', tone: 'warn' },
  missing: { label: 'Missing documents', tone: 'warn' },
  other: { label: 'Other', tone: '' },
}

/**
 * The server's states and the kind each one is (OPERATIONS-MAP "Problems list", "Stuck", "Missing documents"):
 * a document in PROCESSING_FAILED could not be stored; one PROCESSING over 15 minutes, or REDACTION_PROCESSING or
 * RETENTION_DELETING over 10, is stuck; a delivery INCOMPLETE, or OPEN or RECEIVING past its attention hours, is
 * missing documents.
 */
export const STATE_KIND: Record<string, ProblemKind> = {
  PROCESSING_FAILED: 'store',
  PROCESSING: 'stuck', REDACTION_PROCESSING: 'stuck', RETENTION_DELETING: 'stuck',
  INCOMPLETE: 'missing', OPEN: 'missing', RECEIVING: 'missing',
}
/** The processing error codes Vero has words for (DocumentFinalizationService.classify). */
export const STORE_CODES = Object.keys(PROCESSING_ERROR_WORDS)

/** A state's kind; "other" for a state Vero doesn't know (it is still listed, never dropped). */
export const kindOfState = (state: string | null | undefined): ShownKind => (state && STATE_KIND[state]) || 'other'

export type Problem = Omit<ProblemFacts, 'kind'> & {
  id: string
  kind: ShownKind
  /** The server's state for this item (PROCESSING_FAILED for a document that could not be stored). */
  state: string
  submissionId?: string
  /** For a delivery missing documents: after how many hours the server counts it. */
  attentionHours?: number
  tech: [string, string][]
}

type Fmt = { when: (iso: string) => string; level: (l: ProblemFacts['level']) => string }

/** Every problem in the summary, newest first, each with its kind and the facts for its Technical details. */
export function toProblems(d: OpsDetail, fmt: Fmt): Problem[] {
  const rec = (submissionId: string) => d.problemRecords?.[submissionId]
  const facts = (submissionId: string) => ({ source: rec(submissionId)?.sourceName, recordNumber: rec(submissionId)?.recordNumber, recordLabel: rec(submissionId)?.recordNumberLabel, submissionId })
  const store: Problem[] = d.processingFailures.map((f) => ({
    id: `store-${f.documentId}`, kind: kindOfState('PROCESSING_FAILED'), state: 'PROCESSING_FAILED', documentId: f.documentId, receivedAt: f.ingestedAt, pages: f.pageCount, level: f.sensitivityLevel,
    at: f.ingestedAt, errorCode: f.errorCode, attempts: f.processingAttemptCount, ...facts(f.submissionId),
    tech: [['Error code', f.errorCode], ['Attempts', String(f.processingAttemptCount)], ['Document', f.documentId], ['Level', fmt.level(f.sensitivityLevel)], ['Pages', f.pageCount ? String(f.pageCount) : '—'], ['Submission', f.submissionId], ['Sending system', f.sourceId], ['Received', fmt.when(f.ingestedAt)]],
  }))
  const stuck: Problem[] = d.stuckDocuments.map((s) => ({
    id: `stuck-${s.documentId}`, kind: kindOfState(s.status), state: s.status, documentId: s.documentId, receivedAt: s.ingestedAt, pages: s.pageCount, level: s.sensitivityLevel,
    at: s.stateSince, status: s.status, errorCode: s.processingErrorCode, ...facts(s.submissionId),
    tech: [['State', s.status], ['Error code', s.processingErrorCode ?? '—'], ['Document', s.documentId], ['Level', fmt.level(s.sensitivityLevel)], ['Pages', s.pageCount ? String(s.pageCount) : '—'], ['Submission', s.submissionId], ['Received', s.ingestedAt ? fmt.when(s.ingestedAt) : '—'], ['Since', fmt.when(s.stateSince)]],
  }))
  const missing: Problem[] = d.attentionSubmissions.map((a) => ({
    id: `missing-${a.submissionId}`, kind: kindOfState(a.status), state: a.status, at: a.lastActivityAt, expected: a.expectedDocumentCount, received: a.receivedDocumentCount, attentionHours: a.attentionHours, ...facts(a.submissionId),
    tech: [['State', a.status], ['Submission', a.submissionId], ['Delivery ID from the sending system', a.sourceSubmissionId || '—'], ['Attention after', `${a.attentionHours} hours`], ['Last activity', fmt.when(a.lastActivityAt)]],
  }))
  return [...store, ...stuck, ...missing].sort((a, b) => b.at.localeCompare(a.at))
}

/** How many problems each chip has; "all" counts the "other" ones too. */
export function kindCounts(problems: Problem[]): Record<'all' | ProblemKind, number> {
  const n = (k: ProblemKind) => problems.filter((p) => p.kind === k).length
  return { all: problems.length, store: n('store'), stuck: n('stuck'), missing: n('missing') }
}

export const ofKind = (problems: Problem[], filter: 'all' | ProblemKind) => (filter === 'all' ? problems : problems.filter((p) => p.kind === filter))

/** The states that fit no kind, once each (shown in a note above the list, and listed under All as "Other"). */
export function statesWithoutKind(problems: Problem[]): string[] {
  return [...new Set(problems.filter((p) => p.kind === 'other').map((p) => p.state))].sort()
}

/** Error codes of documents that could not be stored that Vero has no words for (they read "code X" instead). */
export function codesWithoutWords(problems: Problem[]): string[] {
  return [...new Set(problems.filter((p) => p.state === 'PROCESSING_FAILED' && p.errorCode && !STORE_CODES.includes(p.errorCode)).map((p) => p.errorCode!))].sort()
}

/** The code column (Platform operations): the error code, or for a delivery how many arrived and when it counts. */
export function problemCode(p: Problem): string {
  if (p.kind === 'missing') return `${p.received ?? 0} of ${p.expected ?? 0} received${p.attentionHours != null ? ` · attention after ${p.attentionHours} h` : ''}`
  if (p.kind === 'other') return p.errorCode ? `${p.state} · ${p.errorCode}` : p.state
  return p.errorCode || p.state
}

/**
 * The list line and the panel's three blocks (what happened, what it means, what you can do). The three known kinds
 * keep problemWords' sentences; a state of no kind says so plainly and sends the reader to support.
 */
export function problemWordsFor(p: Problem): { what: string; happened: string; means: string; todo: string } {
  if (p.kind !== 'other') return problemSentences({ ...p, kind: p.kind })
  return {
    what: `${PRODUCT_NAME} reports a state it has no words for (${p.state})`,
    happened: `The server listed this ${p.documentId ? 'document' : 'delivery'} as a problem, in a state this screen doesn’t know.`,
    means: 'It may not be stored or complete. Nothing on this page changes it.',
    todo: 'Give the technical details below to support, with the time you saw it.',
  }
}
