// Task 0116: IT › Status and Operations pieces, drawn without a browser: tiles, problems by kind (with and without
// codes), a problem's panel body, access granted (looks and support session), the grant dialog and the session bar.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { OpsDetail } from './liveApi'
import type { ItLook } from './itLookRules'
import { toProblems } from './opsProblemRules'
import type { SupportSession } from './opsSessionRules'
import { KindChips, ProblemBody, ProblemList, ProblemNotes, UnidentifiedAttempts } from './Problems'
import { AccessRows, EndedAccess, GrantSessionDialog } from './ItAccess'
import { ItTiles } from './ItStatus'
import { EndSessionDialog, SessionBarView } from './OpsSession'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()
const iso = (minutesFromNow: number) => new Date(NOW + minutesFromNow * 60000).toISOString()
const noop = () => undefined
const fmt = { when: (x: string) => x, level: () => '—' }
const detail = (o: Partial<OpsDetail> = {}): OpsDetail => ({
  overallStatus: 'ATTENTION', observedAt: iso(0), application: {} as never, database: {} as never, keyService: {} as never, storage: {} as never,
  processingFailureCount: 1, stuckDocumentCount: 1, attentionSubmissionCount: 1, dataObservations: [], storageVolumes: [],
  processingFailures: [{ documentId: 'd1', submissionId: 's1', sourceId: 'src', errorCode: 'DOCUMENT_FINALIZATION_FAILED', processingAttemptCount: 3, ingestedAt: iso(-60) }],
  stuckDocuments: [{ documentId: 'd2', submissionId: 's2', status: 'PROCESSING', stateSince: iso(-120), processingErrorCode: null }],
  attentionSubmissions: [{ submissionId: 's3', sourceSubmissionId: 'ext', status: 'INCOMPLETE', expectedDocumentCount: 2, receivedDocumentCount: 1, lastActivityAt: iso(-600), attentionHours: 24 }],
  problemRecords: { s1: { recordNumber: '300000000006', recordNumberLabel: 'Contract number', sourceName: 'Loan Origination' } },
  ...o,
})
const problems = toProblems(detail(), fmt)
const look = (o: Partial<ItLook> = {}): ItLook => ({
  grantId: 'g1', documentId: 'doc1', grantedBy: 'dcole', grantedByName: 'Dana Cole', grantedTo: 'jlee', reason: 'INC-20431', minutes: 30,
  grantedAt: iso(-8), expiresAt: iso(22), firstOpenedAt: null, endedAt: null, endReason: null, open: true, ...o,
})
const session = (o: Partial<SupportSession> = {}): SupportSession => ({
  sessionId: 's1', grantedBy: 'jlee', grantedByName: 'Jordan Lee', reason: 'Deliveries stuck', startedAt: iso(-48), expiresAt: iso(192),
  endedAt: null, endedBy: null, endedByName: null, endReason: null, open: true, ...o,
})

describe('IT › Status tiles', () => {
  it('draws each tile with its dot, words and link', () => {
    const html = renderToStaticMarkup(<ItTiles onOpen={noop} tiles={[
      { id: 'storage', label: 'Storage', tone: 'warn', text: 'primary-a is 82% full. It warns at 80%.', link: { tab: 'storage', label: 'Add a volume →' } },
      { id: 'problems', label: 'Problems', tone: 'ok', text: 'None right now.' },
    ]} />)
    expect(html).toContain('aria-label="Status at a glance"')
    expect(html).toContain('it-dot warn')
    expect(html).toContain('Add a volume →')
    expect(html).toContain('aria-label="Problems: None right now."')
  })
})

describe('problems by kind', () => {
  it('chips with counts and Check again', () => {
    const html = renderToStaticMarkup(<KindChips problems={problems} filter="stuck" onFilter={noop} onCheckAgain={noop} />)
    for (const chip of ['All · 3', 'Could not store · 1', 'Stuck · 1', 'Missing documents · 1']) expect(html).toContain(chip)
    expect(html).toMatch(/aria-pressed="true"[^>]*>Stuck · 1/)
    expect(html).toContain('Check again')
    expect(html).toContain('aria-label="Show"')
  })
  it('Platform operations sees the code column; IT doesn’t (codes stay under Technical details)', () => {
    const ops = renderToStaticMarkup(<ProblemList problems={problems} filter="all" showCodes onOpen={noop} />)
    expect(ops).toContain('<th>Code</th>')
    expect(ops).toContain('DOCUMENT_FINALIZATION_FAILED')
    expect(ops).toContain('1 of 2 received · attention after 24 h')
    expect(ops).toContain('Loan Origination')
    const it = renderToStaticMarkup(<ProblemList problems={problems} filter="all" showCodes={false} onOpen={noop} />)
    expect(it).not.toContain('<th>Code</th>')
    expect(it).not.toContain('DOCUMENT_FINALIZATION_FAILED')
    expect(it).toContain('Vero couldn’t finish storing the file')
    expect(it).toContain('class="v-table pr-table ops-rows"')
  })
  it('an empty kind says so', () => {
    expect(renderToStaticMarkup(<ProblemList problems={[]} filter="all" showCodes onOpen={noop} />)).toContain('No problems right now.')
    expect(renderToStaticMarkup(<ProblemList problems={problems.slice(0, 1)} filter="missing" showCodes onOpen={noop} />)).toContain('None of this kind right now.')
  })
  it('the panel: what happened, what it means, what you can do, the note, Technical details', () => {
    const html = renderToStaticMarkup(<ProblemBody problem={problems[0]} copied={false} onCopy={noop} />)
    for (const h of ['What happened', 'What it means', 'What you can do']) expect(html).toContain(h)
    expect(html).toContain('aria-label="Note to copy"')
    expect(html).toContain('Copy a note for the Loan Origination team')
    expect(html).toContain('Technical details')
  })
  it('notes a state of no kind and codes without words, and the busy answers', () => {
    const odd = detail({ stuckDocuments: [{ documentId: 'd9', submissionId: 's9', status: 'REPLICATING', stateSince: iso(-5), processingErrorCode: null }], busyAnswers: { lastHour: 2, sinceStart: 5, lastAt: iso(-3), retryAfterSeconds: 2 } })
    const html = renderToStaticMarkup(<ProblemNotes data={odd} problems={toProblems(odd, fmt)} />)
    expect(html).toContain('Some problems fit no kind')
    expect(html).toContain('REPLICATING')
    expect(html).toContain('Vero was too busy for 2 requests in the last hour')
    expect(renderToStaticMarkup(<ProblemBody problem={toProblems(odd, fmt).find((p) => p.kind === 'other')!} copied={false} onCopy={noop} />)).not.toContain('Note to copy')
  })
  it('unidentified intake attempts, with none', () => {
    expect(renderToStaticMarkup(<UnidentifiedAttempts count={0} attempts={[]} />)).toContain('None in the last 7 days.')
  })
})

describe('access granted to you and to support', () => {
  it('an open look opens read-only; an open session ends now; never document content', () => {
    const html = renderToStaticMarkup(<AccessRows looks={[look()]} sessions={[session()]} now={NOW} canSupport onOpenLook={noop} onGrant={noop} onEnd={noop} />)
    expect(html).toContain('Let IT look')
    expect(html).toContain('Granted by Dana Cole · “INC-20431” · 22 min left')
    expect(html).toContain('Open read-only')
    expect(html).toContain('Support session')
    expect(html).toContain('Granted by Jordan Lee · “Deliveries stuck” · 3 h 12 min left')
    expect(html).toContain('End now')
    expect(html).not.toContain('Grant support a session')
  })
  it('none active: Grant support a session…; nobody let you look', () => {
    const html = renderToStaticMarkup(<AccessRows looks={[]} sessions={[session({ open: false, expiresAt: iso(-1), endReason: 'EXPIRED' })]} now={NOW} canSupport onOpenLook={noop} onGrant={noop} onEnd={noop} />)
    expect(html).toContain('none active')
    expect(html).toContain('Grant support a session…')
    expect(html).toContain('nobody has let you look at a document right now')
  })
  it('without the IT admin’s own capability the support part is left out', () => {
    const html = renderToStaticMarkup(<AccessRows looks={[]} sessions={null} now={NOW} canSupport={false} onOpenLook={noop} onGrant={noop} onEnd={noop} />)
    expect(html).not.toContain('Support session')
  })
  it('what ended in the last 30 days, folded', () => {
    const html = renderToStaticMarkup(<EndedAccess now={NOW} looks={[look({ open: false, endReason: 'ENDED_BY_GRANTER', expiresAt: iso(-10) })]}
      sessions={[session({ open: false, startedAt: iso(-300), expiresAt: iso(-60), endedAt: iso(-100), endReason: 'ENDED_BY_IT', endedByName: 'Sam Ito' })]} />)
    expect(html).toContain('Ended, last 30 days')
    expect(html).toContain('aria-expanded="false"')
    expect(renderToStaticMarkup(<EndedAccess now={NOW} looks={[]} sessions={[]} />)).toBe('')
  })
  it('the grant dialog: reason, length up to 4 hours, Grant session greyed until a reason is written', () => {
    const html = renderToStaticMarkup(<GrantSessionDialog onClose={noop} onGranted={noop} />)
    expect(html).toContain('Grant support a session')
    expect(html).toContain('Reason or ticket')
    for (const l of ['30 minutes', '1 hour', '2 hours', '3 hours', '4 hours']) expect(html).toContain(`>${l}</option>`)
    expect(html).toContain('Never a document’s content')
    expect(html).toMatch(/disabled=""[^>]*>Grant session/)
  })
})

describe('Operations’ session bar', () => {
  it('customer, granted by, the reason (task 0118), time left and End session', () => {
    const html = renderToStaticMarkup(<SessionBarView status={{ open: true, sessionId: 's1', expiresAt: iso(192), grantedByName: 'Jordan Lee', reason: 'INC-20431 slow search' }} customer="Acme Lending" now={NOW} onEnd={() => {}} />)
    expect(html).toContain('Support session')
    expect(html).toContain('Acme Lending · granted by Jordan Lee (IT) · <span class="ops-session-reason">“INC-20431 slow search”</span> · technical only, no document content')
    expect(html).toContain('3 h 12 min left')
    expect(html).toContain('>End session</button>')
    expect(html).not.toContain('The customer’s IT ends it')
  })
  it('without a way to end it (or a reference), the bar says IT ends it', () => {
    const html = renderToStaticMarkup(<SessionBarView status={{ open: true, sessionId: null, expiresAt: iso(30), grantedByName: 'Jordan Lee', reason: null }} customer="Acme" now={NOW} onEnd={() => {}} />)
    expect(html).not.toContain('End session')
    expect(html).not.toContain('“')
    expect(html).toContain('The customer’s IT ends it')
  })
  it('asks to confirm before ending; a refusal shows in the dialog', () => {
    const html = renderToStaticMarkup(<EndSessionDialog customer="Acme Lending" busy={false} problem={null} onCancel={() => {}} onEnd={() => {}} />)
    expect(html).toContain('End the support session now?')
    expect(html).toContain('You leave Acme Lending now')
    expect(html).toContain('Keep it')
    expect(html).toContain('>End session</button>')
    expect(renderToStaticMarkup(<EndSessionDialog customer="Acme" busy problem="This support session isn’t open any more." onCancel={() => {}} onEnd={() => {}} />))
      .toContain('The session didn’t end')
  })
  it('ended, unknown, or not read yet', () => {
    expect(renderToStaticMarkup(<SessionBarView status={{ open: false, sessionId: null, expiresAt: null, grantedByName: null }} customer="Acme" now={NOW} />)).toContain('The support session has ended.')
    expect(renderToStaticMarkup(<SessionBarView status={null} customer="Acme" now={NOW} />)).toContain('couldn’t say whether the support session is still open')
    expect(renderToStaticMarkup(<SessionBarView status={undefined} customer="Acme" now={NOW} />)).toBe('')
  })
})
