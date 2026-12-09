import { beforeAll, describe, expect, it } from 'vitest'
import { AUDIT_SENTENCES, DOWNLOAD_FAILURE_WORDS, refusedWords } from './auditWords'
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

// Task 0124 (Q-23): the CSV export (AuditSentences.java) says why a download failed in the screen's words, code for code.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
const backend = '../../../../backend/'
let java = ''
let javaTest = ''
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
  java = fs.readFileSync(new URL(`${backend}sdv-application/src/main/java/com/sdv/platform/application/audit/AuditSentences.java`, import.meta.url), 'utf8')
  javaTest = fs.readFileSync(new URL(`${backend}sdv-web/src/test/java/com/sdv/platform/application/audit/AuditExportTest.java`, import.meta.url), 'utf8')
})
describe('download failure reasons: screen and CSV export', () => {
  it('the export has the same codes and the same words as the screen', () => {
    const table = java.match(/DOWNLOAD_FAILURE_WORDS = Map\.of\(([\s\S]*?)\);/)
    expect(table, 'DOWNLOAD_FAILURE_WORDS table in AuditSentences.java').not.toBeNull()
    const javaWords: Record<string, string> = {}
    for (const m of (table?.[1] ?? '').matchAll(/"(SDV-[A-Z]+-\d+)",\s*"([^"]*)"/g)) javaWords[m[1]] = m[2]
    expect(Object.keys(DOWNLOAD_FAILURE_WORDS)).toContain('SDV-DOC-007')
    expect(javaWords).toEqual(DOWNLOAD_FAILURE_WORDS)
  })
  it('each code makes the same sentence on the screen and in the export test', () => {
    for (const code of Object.keys(DOWNLOAD_FAILURE_WORDS)) {
      const said = AUDIT_SENTENCES.DOCUMENT_DOWNLOAD_FAILED('Ari Admin', 'a document', { code }, e)
      expect(said).toBe(`Ari Admin tried to download a document, but ${DOWNLOAD_FAILURE_WORDS[code]} (${code})`)
      expect(javaTest, `AuditExportTest.java asserts "${said}"`).toContain(`"${said}"`)
    }
    expect(AUDIT_SENTENCES.DOCUMENT_DOWNLOAD_FAILED('Ari Admin', 'a document', { code: 'SDV-DOC-999' }, e)).toBe('Ari Admin tried to download a document, but it failed')
  })
})

// Task 0131 (#40): a refusal where either of two capabilities would have done names both (as AuditSentences.java).
describe('refused permissions', () => {
  it('names every rule that would have done', () => {
    expect(AUDIT_SENTENCES.AUTHORIZATION_DENIED('Ari', 'x', { capability: 'CONFIGURE_TENANT_AUTH', anyOf: ['CONFIGURE_TENANT_AUTH', 'VIEW_RESTRICTIONS'] }, e))
      .toBe('Ari tried to change the sign-in settings or see the Restrictions page without permission')
    expect(refusedWords({ capability: 'VIEW_RESTRICTIONS' })).toBe('see the Restrictions page')
    expect(refusedWords({ capability: 'NOT_A_CAPABILITY' })).toBe('do something')
  })
})

// Task 0132: the screen and the CSV export (AuditSentences.java) word the same actions. A level, outcome or request
// kind in a helper switch is not an action.
describe('audit actions: screen and CSV export', () => {
  const NOT_ACTIONS = new Set(['STANDARD', 'CONFIDENTIAL', 'HIGHLY_CONFIDENTIAL', 'SUCCESS', 'DENIED', 'FAILED', 'PRINT', 'DOWNLOAD',
    'LOWER_LEVEL', 'LOWER_RECORD_LEVEL', 'REDACT_HELD', 'RELEASE_HOLD'])
  const javaActions = () => {
    const out = new Set<string>()
    for (const m of java.matchAll(/case ((?:"[A-Z_]+"(?:,\s*)?)+)\s*->/g)) {
      for (const c of m[1].matchAll(/"([A-Z_]+)"/g)) if (!NOT_ACTIONS.has(c[1])) out.add(c[1])
    }
    return out
  }
  it('every action the export words, the screen words too, and the other way round', () => {
    const screen = new Set(Object.keys(AUDIT_SENTENCES))
    expect([...javaActions()].filter((a) => !screen.has(a))).toEqual([])
    expect([...screen].filter((a) => !javaActions().has(a))).toEqual([])
  })
  it('the same words for a refused open, an expired request and a search across all fields', () => {
    expect(AUDIT_SENTENCES.DOCUMENT_ACCESS_REFUSED('Ari', 'a document', { attempt: 'OPEN', code: 'SDV-SEN-009' }, e))
      .toBe('Ari tried to open a document, but that needs an approval')
    expect(AUDIT_SENTENCES.ACCESS_REQUEST_EXPIRED('Ari', 'a document', { kind: 'LOWER_LEVEL' }, e)).toBe('A request to lower a document expired')
    expect(AUDIT_SENTENCES.ACCESS_REQUEST_CREATED('Ari', 'a document', { kind: 'LOWER_RECORD_LEVEL', requestedLevel: 'STANDARD' }, e))
      .toBe('Ari asked to lower a record to Standard')
    expect(java).toContain('" searched all fields"')
  })
})
