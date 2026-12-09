// Task 0116: the Admin area's pieces, drawn without a browser: roles and permissions, the notifications list with one
// Save, decisions made, restrictions, licence and the legal hold form's choice of documents.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DecidedRequest, HoldDocument, LegalHold, RestrictionsOverview } from './liveApi'
import type { EventRow } from './notificationWords'
import type { LicenceView } from './licenceWords'
import { PermissionTable, RoleTable } from './AdminRoles'
import { EventsCard } from './NotificationsBusiness'
import { DecisionsTable } from './AdminDecisions'
import { RestrictionsView } from './Restrictions'
import { LicenceBody } from './Licence'
import { HoldChoice, HoldList } from './LegalHolds'
import { draftsOf, patchRow } from './adminNotificationRules'

const noop = () => undefined
const NOW = new Date('2026-12-08T12:00:00Z').getTime()

describe('Roles and permissions', () => {
  it('lists the roles with the guidance, and never an outside product or Platform operations as a role', () => {
    const html = renderToStaticMarkup(<RoleTable />)
    expect(html).toContain('<b>To give someone a role,</b> add them to the group with that name in your sign-in system.')
    expect(html).toContain('Platform operations is your service provider’s role and is not listed.')
    // Task 0120 item 8: the guidance names no sign-in product (it says "your sign-in system"); no outside name here either.
    expect(html).not.toMatch(/sign-in system \(|such as/i)
    expect(html).not.toContain('PLATFORM_OPERATIONS_ADMIN')
    expect(html).toContain('RESTRICTED_STEWARD')
  })
  it('shows the switches, Cannot be undone, Undo changes and Save changes (not until something changed)', () => {
    const draft = { BUSINESS_USER: { PRINT_DOCUMENT: true }, DOCUMENT_STEWARD: { PERMANENT_REDACTION: true } }
    const html = renderToStaticMarkup(<PermissionTable draft={draft} configurable={['PRINT_DOCUMENT', 'PERMANENT_REDACTION']} editable saving={false} dirty={false} onToggle={noop} onUndo={noop} onSave={noop} />)
    expect(html).toContain('Cannot be undone')
    expect(html).toContain('Always on')
    expect(html).toContain('aria-label="Business user: Print" class="v-switch"')
    expect(html).toMatch(/aria-checked="true" aria-label="Business user: Print"/)
    expect(html).toMatch(/<button type="button" class="v-btn primary" disabled="">Save changes<\/button>/)
    // A switch the server doesn't list as configurable can't be moved.
    expect(html).toMatch(/aria-label="Business user: Download the PDF" class="v-switch" disabled=""/)
  })
})

describe('Notifications: one Save for the list', () => {
  const events: EventRow[] = [
    { id: 'approval-waiting', name: 'Approval waiting', critical: false, continuous: false, enabled: true, frequency: 'EVERY_4_HOURS', dailyAt: null, email: true, channels: [], withIdentifier: true },
    { id: 'roles-withheld', name: 'Roles withheld at sign-in', critical: false, continuous: false, enabled: true, frequency: 'EVERY_HOUR', dailyAt: null, email: true, channels: [], withIdentifier: false },
  ]
  const card = (drafts = draftsOf(events), failures = {}) => renderToStaticMarkup(<EventsCard saved={events} drafts={drafts} chat={null} busy={false} failures={failures} onChange={noop} onSave={noop} onDiscard={noop} />)
  it('lists every event with On, the four frequencies, By e-mail and Teams and Slack', () => {
    const html = card()
    for (const e of events) expect(html).toContain(e.name)
    expect(html).toContain('<th>Teams and Slack</th>')
    expect(html).toContain('None set up')
    expect(html).toContain('E-mail names the record; Teams and Slack don’t.')
    const often = html.slice(html.indexOf('How often: Approval waiting'), html.indexOf('</select>', html.indexOf('How often: Approval waiting')))
    expect([...often.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((m) => m[1])).toEqual(['Immediately', 'Every hour', 'Every 4 hours', 'Once a day'])
  })
  it('has one Save and one Discard, off until something changed, and no Save per event', () => {
    const html = card()
    expect(html.match(/Save changes/g)).toHaveLength(1)
    expect(html).toMatch(/disabled="">Discard</)
    expect(html).toMatch(/disabled="">Save changes</)
    expect(html).toContain('Changes are kept until you save; one Save for the whole list.')
    const d = draftsOf(events); d['roles-withheld'] = patchRow(d['roles-withheld'], { email: false })
    const changed = card(d)
    expect(changed).toContain('1 event changed, not saved yet.')
    expect(changed).toMatch(/class="v-btn primary">Save changes</)
    expect(changed).toContain('class="adm-changed"')
  })
  it('says per event what wasn’t saved, in the catalog’s words', () => {
    const html = card(draftsOf(events), { 'approval-waiting': { words: { kind: 'refusal', text: 'Vero can’t use this setting. (SDV-NTF-005)', code: 'SDV-NTF-005' }, kind: 'action' } })
    expect(html).toContain('1 event not saved')
    expect(html).toContain('The setting wasn’t saved')
    expect(html).toContain('SDV-NTF-005')
  })
})

describe('Decisions made', () => {
  const d = (id: string, o: Partial<DecidedRequest> = {}): DecidedRequest => ({ requestId: id, kind: 'DOWNLOAD', scope: 'DOCUMENT', requestedLevel: null, primaryIdentifier: '300000000006', primaryIdentifierLabel: 'Contract number', decision: 'APPROVE', decidedBy: 'Priya Shah', decidedAt: '2026-12-08T09:30:00Z', ...o })
  it('lists each decision with what, on which record, the decision and who decided', () => {
    const html = renderToStaticMarkup(<DecisionsTable list={[d('1'), d('2', { kind: 'RELEASE_HOLD', decision: 'DECLINE' })]} now={NOW} />)
    expect(html).toContain('Decisions made · 2')
    expect(html).toContain('Download')
    expect(html).toContain('Release legal hold')
    expect(html).toContain('Approved')
    expect(html).toContain('Declined')
    expect(html).toContain('300000000006')
    expect(html).toContain('Priya Shah')
  })
  it('says when nothing was decided', () => {
    expect(renderToStaticMarkup(<DecisionsTable list={[]} />)).toContain('Nothing was decided in the last 30 days')
  })
})

describe('Restrictions', () => {
  const o: RestrictionsOverview = {
    levelsCountedAt: '2026-12-08T08:00:00Z', levels: [{ sendingSystem: 'LOS', confidential: 120, highlyConfidential: 8 }],
    confidential: 120, highlyConfidential: 8, restrictedRecords: 0, records: { items: [], next: null }, levelChanges: 0, changes: { items: [], next: null },
    lowerings: { waiting: 2, oldest: null }, legalHolds: { holds: 3, documents: 4 }, quarantine: { incidents: 0, documents: 0, preparing: 0 },
  }
  it('is read only: six counts, and links to where a part is changed', () => {
    const html = renderToStaticMarkup(<RestrictionsView o={o} records={{ ...o.records, pages: [] }} changes={{ ...o.changes, pages: [] }} system="" onSystem={noop}
      lowerLink={<a href="#/foryou/inbox">For you</a>} holdLink={<a href="#/governance/holds">Legal holds</a>} onRecords={noop} onChanges={noop} />)
    expect(html).toContain('aria-label="Restrictions at a glance"')
    expect(html).toContain('<b>128</b><span>Restricted documents</span>')
    expect(html).toContain('href="#/foryou/inbox"')
    expect(html).toContain('href="#/governance/holds"')
    expect(html).toContain('No record has a record level above Standard.')
    expect(html).not.toContain('<input')
  })
})

describe('Licence', () => {
  const l: LicenceView = {
    state: 'VALID', message: 'server words', intakeAllowed: true, productLicensed: true, testEnvironment: false, licenceId: 'L-1', version: 2, customer: 'Acme Lending', kind: 'SUBSCRIPTION',
    startsOn: '2026-01-01', expiresOn: '2027-12-31', updatesUntil: '2027-12-31', graceEndsOn: null, renewalStartsOn: null, clockBehind: true, clockMessage: 'SERVER CLOCK TEXT', entities: 2, entitySlot: 'e1', month: '2026-12',
    usage: [{ type: 'CONCURRENT_SEATS', unit: 'seats', used: 84, limit: 100, level: 'WITHIN' }, { type: 'STORAGE', unit: 'GB', used: 412, limit: 1000, level: 'NEAR_LIMIT' }],
  }
  it('shows the banner, the facts and this month’s use, never the server’s text', () => {
    const html = renderToStaticMarkup(<LicenceBody data={l} />)
    expect(html).toContain('The licence is valid')
    expect(html).toContain('Acme Lending')
    expect(html).toContain('People at the same time')
    expect(html).toContain('84 of 100')
    expect(html).toContain('Month’s highest')
    expect(html).toContain('Counted once a day · Near the allowance')
    expect(html).toContain('The server’s clock is behind')
    expect(html).not.toContain('SERVER CLOCK TEXT')
    expect(html).not.toContain('server words')
  })
})

describe('Legal holds', () => {
  const doc = (id: string, o: Partial<HoldDocument> = {}): HoldDocument => ({ documentId: id, primaryIdentifier: '300000000006', primaryIdentifierLabel: 'Contract number', sensitivityLevel: 'CONFIDENTIAL', receivedAt: '2026-12-03', pageCount: 2, onHold: false, activeHoldId: null, ...o })
  it('lets each document be left out, by date and level only; one on hold can’t be chosen', () => {
    const html = renderToStaticMarkup(<HoldChoice found={{ number: '300000000006', documents: [doc('a'), doc('b', { onHold: true })] }} unticked={new Set()} busy={false} onTick={noop} />)
    expect(html).toContain('2 documents of <span class="mono">300000000006</span> (1 already on hold)')
    expect(html).toContain('You won’t see their titles or contents')
    expect(html).toContain('Received 3 Dec 2026')
    expect(html).toMatch(/type="checkbox" disabled=""/)
    expect(html).toContain('On hold')
  })
  it('lists the holds with Request release, or Release requested', () => {
    const h = (id: string): LegalHold => ({ holdId: id, documentId: 'd' + id, primaryIdentifier: '30000000000' + id, primaryIdentifierLabel: 'Contract number', sensitivityLevel: 'STANDARD', receivedAt: '2026-09-02', pageCount: 1, reason: 'Regulator inquiry', placedBy: 'u', placedByName: 'Alex Kim', placedAt: '2026-10-18T10:00:00Z', releasedBy: null, releasedByName: null, releasedAt: null })
    const html = renderToStaticMarkup(<HoldList holds={[h('1'), h('2')]} waitingFor={(x) => (x.holdId === '2' ? { holdId: '2', requestId: 'r', requestedBy: 'Dana', requestedAt: '' } : undefined)} busy={false} onRelease={noop} />)
    expect(html).toContain('On hold now · 2')
    expect(html).toContain('Request release')
    expect(html).toContain('Release requested')
    expect(html).toContain('Alex Kim')
    expect(html).not.toContain('or more')
  })
  it('task 0118: counts every hold in place and pages 50 at a time with Next page and First page', () => {
    const h = (id: string): LegalHold => ({ holdId: id, documentId: 'd' + id, primaryIdentifier: '3000' + id, primaryIdentifierLabel: 'Contract number', sensitivityLevel: 'STANDARD', receivedAt: '2026-09-02', pageCount: 1, reason: 'Inquiry', placedBy: 'u', placedByName: 'Alex Kim', placedAt: '2026-10-18T10:00:00Z', releasedBy: null, releasedByName: null, releasedAt: null })
    const page = Array.from({ length: 50 }, (_, i) => h(String(i)))
    const first = renderToStaticMarkup(<HoldList holds={page} total={230} page={0} next="c1" pages={[]} onPage={noop} waitingFor={() => undefined} busy={false} onRelease={noop} />)
    expect(first).toContain('On hold now · 230')
    expect(first).toContain('Showing 1–50 of 230')
    expect(first).toContain('Next page')
    expect(first).not.toContain('First page')
    expect(first).not.toContain('200 or more')
    const last = renderToStaticMarkup(<HoldList holds={page.slice(0, 30)} total={230} page={4} next={null} pages={['c1', 'c2', 'c3', 'c4']} onPage={noop} waitingFor={() => undefined} busy={false} onRelease={noop} />)
    expect(last).toContain('Showing 201–230 of 230')
    expect(last).toContain('First page')
    expect(last).not.toContain('Next page')
    const one = renderToStaticMarkup(<HoldList holds={page.slice(0, 3)} total={3} page={0} next={null} pages={[]} onPage={noop} waitingFor={() => undefined} busy={false} onRelease={noop} />)
    expect(one).toContain('On hold now · 3')
    expect(one).not.toContain('Showing')
    expect(one).not.toContain('Next page')
  })
})
