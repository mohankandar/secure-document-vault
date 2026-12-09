// Task 0116: the problems by kind (IT › Status, Operations › Problems). Pure rules, no browser.
import { describe, expect, it } from 'vitest'
import type { OpsDetail } from './liveApi'
import { KIND_FILTERS, STATE_KIND, codesWithoutWords, kindCounts, kindOfState, ofKind, problemCode, problemWordsFor, statesWithoutKind, toProblems } from './opsProblemRules'

const fmt = { when: (iso: string) => `at ${iso}`, level: (l: unknown) => String(l ?? '—') }
const detail = (o: Partial<OpsDetail> = {}): OpsDetail => ({
  overallStatus: 'ATTENTION', observedAt: '2026-12-08T08:00:00Z',
  application: { component: 'app', status: 'UP', observedAt: '2026-12-08T08:00:00Z' } as never, database: { component: 'db', status: 'UP', observedAt: '2026-12-08T08:00:00Z' } as never, keyService: { component: 'ks', status: 'UP', observedAt: '2026-12-08T08:00:00Z' } as never, storage: { component: 'storage', status: 'UP', observedAt: '2026-12-08T08:00:00Z' } as never,
  processingFailureCount: 1, stuckDocumentCount: 1, attentionSubmissionCount: 1, dataObservations: [], storageVolumes: [],
  processingFailures: [{ documentId: 'd1', submissionId: 's1', sourceId: 'src', errorCode: 'DOCUMENT_FINALIZATION_FAILED', processingAttemptCount: 3, ingestedAt: '2026-12-08T07:41:00Z', pageCount: 4, sensitivityLevel: 'STANDARD' }],
  stuckDocuments: [{ documentId: 'd2', submissionId: 's2', status: 'PROCESSING', stateSince: '2026-12-08T06:10:00Z', processingErrorCode: null }],
  attentionSubmissions: [{ submissionId: 's3', sourceSubmissionId: 'ext-3', status: 'INCOMPLETE', expectedDocumentCount: 2, receivedDocumentCount: 1, lastActivityAt: '2026-12-07T10:00:00Z', attentionHours: 24 }],
  problemRecords: { s1: { recordNumber: '300000000006', recordNumberLabel: 'Contract number', sourceName: 'Loan Origination' } },
  ...o,
})

describe('the server’s states map onto the kinds on screen', () => {
  it('names every state the server lists (OPERATIONS-MAP "Problems list")', () => {
    expect(STATE_KIND).toEqual({
      PROCESSING_FAILED: 'store', PROCESSING: 'stuck', REDACTION_PROCESSING: 'stuck', RETENTION_DELETING: 'stuck', INCOMPLETE: 'missing', OPEN: 'missing', RECEIVING: 'missing',
    })
  })
  it('a state it doesn’t know is "other", never dropped', () => {
    expect(kindOfState('PROCESSING')).toBe('stuck')
    expect(kindOfState('SOMETHING_NEW')).toBe('other')
    expect(kindOfState(null)).toBe('other')
  })
  it('offers the four chips in the board’s order', () => {
    expect(KIND_FILTERS.map((f) => f.label)).toEqual(['All', 'Could not store', 'Stuck', 'Missing documents'])
  })
})

describe('the list', () => {
  const list = toProblems(detail(), fmt)
  it('has one problem per item, newest first, with its kind, record and sending system', () => {
    expect(list.map((p) => [p.kind, p.state])).toEqual([['store', 'PROCESSING_FAILED'], ['stuck', 'PROCESSING'], ['missing', 'INCOMPLETE']])
    expect(list[0]).toMatchObject({ recordNumber: '300000000006', source: 'Loan Origination', attempts: 3, errorCode: 'DOCUMENT_FINALIZATION_FAILED' })
    expect(list[0].tech).toContainEqual(['Received', 'at 2026-12-08T07:41:00Z'])
  })
  it('counts each chip, and filters by kind', () => {
    expect(kindCounts(list)).toEqual({ all: 3, store: 1, stuck: 1, missing: 1 })
    expect(ofKind(list, 'stuck').map((p) => p.id)).toEqual(['stuck-d2'])
    expect(ofKind(list, 'all')).toHaveLength(3)
  })
  it('the code column: the error code, or how many arrived and when it counts', () => {
    expect(problemCode(list[0])).toBe('DOCUMENT_FINALIZATION_FAILED')
    expect(problemCode(list[1])).toBe('PROCESSING')
    expect(problemCode(list[2])).toBe('1 of 2 received · attention after 24 h')
  })
  it('keeps problemWords’ sentences for the three kinds', () => {
    expect(problemWordsFor(list[0]).what).toBe('Vero couldn’t finish storing the file')
    expect(problemWordsFor(list[2]).what).toBe('1 of 2 received')
  })
})

describe('what fits no kind, or has no words', () => {
  const list = toProblems(detail({
    stuckDocuments: [{ documentId: 'd9', submissionId: 's9', status: 'REPLICATING', stateSince: '2026-12-08T05:00:00Z', processingErrorCode: 'X1' }],
    processingFailures: [{ documentId: 'd8', submissionId: 's8', sourceId: 'src', errorCode: 'NEW_FAILURE', processingAttemptCount: 1, ingestedAt: '2026-12-08T04:00:00Z' }],
    attentionSubmissions: [],
  }), fmt)
  it('lists a state of no kind under All as "other", and names it', () => {
    const other = list.find((p) => p.id === 'stuck-d9')!
    expect(other.kind).toBe('other')
    expect(kindCounts(list)).toEqual({ all: 2, store: 1, stuck: 0, missing: 0 })
    expect(statesWithoutKind(list)).toEqual(['REPLICATING'])
    expect(problemCode(other)).toBe('REPLICATING · X1')
    expect(problemWordsFor(other).what).toBe('Vero reports a state it has no words for (REPLICATING)')
    expect(problemWordsFor(other).todo).toContain('support')
  })
  it('names a could-not-store code Vero has no words for', () => {
    expect(codesWithoutWords(list)).toEqual(['NEW_FAILURE'])
    expect(problemWordsFor(list.find((p) => p.id === 'store-d8')!).what).toBe('Vero couldn\'t store this file (code NEW_FAILURE).')
  })
})
