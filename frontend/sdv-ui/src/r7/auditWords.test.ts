import { describe, expect, it } from 'vitest'
import { AUDIT_SENTENCES } from './auditWords'
import type { OpsAuditEvent } from './liveApi'

const e = {} as OpsAuditEvent

// Task 0112: the screen says the same as the export (AuditSentences.java) for the two new details.
describe('audit sentences for task 0112', () => {
  it('a live match says it was while typing', () => {
    expect(AUDIT_SENTENCES.BUSINESS_SEARCH('Ari', 'x', { anywhere: true, resultCount: 2 }, e)).toBe('Ari searched all fields and found 2')
    expect(AUDIT_SENTENCES.BUSINESS_SEARCH('Ari', 'x', { anywhere: true, resultCount: 2, live: true }, e)).toBe('Ari searched all fields and found 2 while typing')
  })
  it('a first-page picture in place is not an opening', () => {
    expect(AUDIT_SENTENCES.DOCUMENT_PREVIEWED('Ari', 'a.pdf', { inPlace: true }, e)).toBe('Ari saw the first page of a.pdf in Records')
    expect(AUDIT_SENTENCES.DOCUMENT_PREVIEWED('Ari', 'a.pdf', { viewingId: 'v' }, e)).toBe('Ari looked at the page previews of a.pdf')
  })
})
