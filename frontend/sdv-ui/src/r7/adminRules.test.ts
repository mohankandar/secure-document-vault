// Task 0116: the Admin area's rules (adminRules.ts): groups, roles, search fields, keeping documents, legal holds,
// restrictions and decisions.
import { describe, expect, it } from 'vitest'
import { AREA_TABS } from './store'
import { groupFor } from './ui'
import type { HoldDocument, RestrictionsOverview } from './liveApi'
import {
  ADMIN_GROUPS, ADMIN_LEDE, MAX_KEEP_DAYS, PEOPLE_ROLES, ROLE_ACTIONS, decidedRecord, decisionWords, documentsToHold, fromDays, holdButtonWords, holdLabel, holdRangeWords, holdReady,
  keepDays, keepPeriodHint, keepPeriodValid, keepReady, levelsShown, matchWords, moveKey, policyChanged, restrictionTiles, ruleWords, setByWords, toDays,
} from './adminRules'

describe('the Admin area (SPEC §9)', () => {
  it('has three groups, Access · Records rules · Oversight, with the board’s pages', () => {
    expect(ADMIN_GROUPS.map((g) => g.label)).toEqual(['Access', 'Records rules', 'Oversight'])
    const label = (id: string) => AREA_TABS.governance.find((t) => t.id === id)?.label
    expect(ADMIN_GROUPS[0].tabs.map(label)).toEqual(['Roles and permissions', 'Notifications'])
    expect(ADMIN_GROUPS[1].tabs.map(label)).toEqual(['Search fields', 'Keeping documents'])
    expect(ADMIN_GROUPS[2].tabs.map(label)).toEqual(['Legal holds', 'Restrictions', 'Decisions made', 'Reports', 'Audit reports', 'Licence'])
  })
  it('puts every page in exactly one group, in the order of the tabs; no Approvals and no People & roles page', () => {
    const inGroups = ADMIN_GROUPS.flatMap((g) => g.tabs)
    expect(inGroups).toEqual(AREA_TABS.governance.map((t) => t.id))
    expect(new Set(inGroups).size).toBe(inGroups.length)
    expect(inGroups).not.toContain('approvals')
    expect(inGroups).not.toContain('access')
    for (const id of inGroups) expect(ADMIN_LEDE[id]).toBeTruthy()
    expect(groupFor(ADMIN_GROUPS, 'decisions')?.label).toBe('Oversight')
    expect(groupFor(ADMIN_GROUPS, 'metadata')?.label).toBe('Records rules')
  })
  it('keeps the Reports sentence', () => {
    expect(ADMIN_LEDE.reports).toBe('Counts only. No document contents, titles or names.')
  })
})

describe('roles and permissions', () => {
  it('lists the customer’s roles, never Platform operations', () => {
    expect(PEOPLE_ROLES.map((r) => r.claim)).toEqual(['BUSINESS_USER', 'DOCUMENT_STEWARD', 'RESTRICTED_STEWARD', 'BUSINESS_ADMIN', 'IT_ADMIN'])
    expect(PEOPLE_ROLES.filter((r) => r.changeable).map((r) => r.claim)).toEqual(['BUSINESS_USER', 'DOCUMENT_STEWARD'])
    expect(ROLE_ACTIONS.find((a) => a.permanent)?.capability).toBe('PERMANENT_REDACTION')
  })
  it('sees a change only in the switches shown', () => {
    const saved = { BUSINESS_USER: { PRINT_DOCUMENT: false }, DOCUMENT_STEWARD: { PRINT_DOCUMENT: true } }
    expect(policyChanged(saved, saved)).toBe(false)
    expect(policyChanged({ ...saved, BUSINESS_USER: { PRINT_DOCUMENT: true } }, saved)).toBe(true)
    // A switch missing on one side counts as off.
    expect(policyChanged({ BUSINESS_USER: {}, DOCUMENT_STEWARD: { PRINT_DOCUMENT: true } }, saved)).toBe(false)
  })
})

describe('search fields', () => {
  it('moves a field one place up or down, never past the ends', () => {
    expect(moveKey(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveKey(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
    expect(moveKey(['a', 'b', 'c'], 0, -1)).toBeNull()
    expect(moveKey(['a', 'b', 'c'], 2, 1)).toBeNull()
  })
  it('says how a field matches; a sensitive one only by its whole value', () => {
    expect(matchWords({ searchable: true, searchMode: 'PREFIX' }, false)).toBe('Starts with, any case')
    expect(matchWords({ searchable: true, searchMode: 'PARTIAL' }, true)).toBe('Whole value only, any case')
    expect(matchWords({ searchable: false, searchMode: 'EXACT' }, false)).toBe('—')
  })
})

describe('keeping documents', () => {
  it('turns days into words and back (a year is 365 days, a month 30)', () => {
    expect(toDays(7, 'years')).toBe(2555)
    expect(fromDays(2555)).toEqual({ amount: 7, unit: 'years' })
    expect(fromDays(90)).toEqual({ amount: 3, unit: 'months' })
    expect(ruleWords(2555, false)).toBe('Keep for 7 years')
    expect(ruleWords(1, false)).toBe('Keep for 1 day')
    expect(ruleWords(null, true)).toBe('Keep forever')
  })
  it('takes whole numbers up to 36,500 days, or Forever', () => {
    expect(keepDays('10', 'years')).toBe(3650)
    expect(keepDays('', 'forever')).toBeNull()
    expect(Number.isNaN(keepDays('0', 'days'))).toBe(true)
    expect(keepPeriodValid('100', 'years')).toBe(true)
    expect(keepPeriodValid(String(MAX_KEEP_DAYS + 1), 'days')).toBe(false)
    expect(keepPeriodValid('101', 'years')).toBe(false)
    expect(keepPeriodValid('', 'forever')).toBe(true)
    expect(keepPeriodHint('101', 'years')).toBe('Enter a whole number, at most 36,500 days in all.')
    expect(keepPeriodHint('2', 'years')).toBe('730 days. Or choose “Forever”.')
  })
  it('needs a reason and the approval tick', () => {
    expect(keepReady('7', 'years', 'Schedule', true)).toBe(true)
    expect(keepReady('7', 'years', ' ', true)).toBe(false)
    expect(keepReady('7', 'years', 'Schedule', false)).toBe(false)
  })
  it('never shows the technical sign-in ID of who set a rule', () => {
    expect(setByWords({ createdBy: 'SYSTEM_MIGRATION' })).toBe('Set at installation')
    expect(setByWords({ createdBy: 'u-123', createdByDisplayName: 'Priya Shah' })).toBe('Priya Shah')
    expect(setByWords({ createdBy: 'u-123', createdByDisplayName: null })).toBe('A Business admin')
  })
})

describe('legal holds', () => {
  const doc = (id: string, o: Partial<HoldDocument> = {}): HoldDocument => ({ documentId: id, primaryIdentifier: '300000000006', primaryIdentifierLabel: 'Loan number', sensitivityLevel: 'STANDARD', receivedAt: '2026-12-03T10:00:00Z', pageCount: 2, onHold: false, activeHoldId: null, ...o })
  it('names the record by its own identifier, else Contract number', () => {
    expect(holdLabel([doc('a')], null)).toBe('Loan number')
    expect(holdLabel(null, [{ primaryIdentifierLabel: 'Member number' }])).toBe('Member number')
    expect(holdLabel(null, null)).toBe('Contract number')
  })
  it('holds the ticked documents not on hold yet', () => {
    const found = [doc('a'), doc('b', { onHold: true }), doc('c')]
    expect(documentsToHold(found, new Set()).map((d) => d.documentId)).toEqual(['a', 'c'])
    expect(documentsToHold(found, new Set(['c'])).map((d) => d.documentId)).toEqual(['a'])
    expect(holdButtonWords(2)).toBe('Hold 2 documents')
    expect(holdButtonWords(1)).toBe('Hold 1 document')
    expect(holdButtonWords(0)).toBe('Hold documents')
  })
  it('needs a document and a reason of at least 3 characters', () => {
    expect(holdReady(1, 'abc', false)).toBe(true)
    expect(holdReady(1, 'ab ', false)).toBe(false)
    expect(holdReady(0, 'Litigation', false)).toBe(false)
    expect(holdReady(1, 'Litigation', true)).toBe(false)
  })
  it('says which holds a page shows only when there is more than one page (task 0118: no "200 or more")', () => {
    expect(holdRangeWords(38, 0, 38)).toBe('')
    expect(holdRangeWords(0, 0, 0)).toBe('')
    expect(holdRangeWords(230, 0, 50)).toBe('Showing 1–50 of 230')
    expect(holdRangeWords(230, 4, 30)).toBe('Showing 201–230 of 230')
  })
})

describe('restrictions and decisions', () => {
  const o: RestrictionsOverview = {
    levelsCountedAt: '2026-12-08T08:00:00Z', levels: [{ sendingSystem: 'LOS', confidential: 120, highlyConfidential: 8 }, { sendingSystem: 'Redaction', confidential: 36, highlyConfidential: 0 }],
    confidential: 156, highlyConfidential: 8, restrictedRecords: 21, records: { items: [], next: null }, levelChanges: 9, changes: { items: [], next: null },
    lowerings: { waiting: 2, oldest: null }, legalHolds: { holds: 38, documents: 40 }, quarantine: { incidents: 2, documents: 14, preparing: 0 },
  }
  it('counts the six parts', () => {
    expect(restrictionTiles(o).map((t) => [t.label, t.count])).toEqual([
      ['Restricted documents', 164], ['Records with a record level', 21], ['Level changes, 30 days', 9], ['Lowering requests waiting', 2], ['Legal holds', 38], ['Open quarantine incidents', 2],
    ])
  })
  it('shows every sending system or the one chosen', () => {
    expect(levelsShown(o, '')).toHaveLength(2)
    expect(levelsShown(o, 'LOS').map((l) => l.sendingSystem)).toEqual(['LOS'])
  })
  it('says a decision in words', () => {
    expect(decisionWords({ decision: 'APPROVE' })).toBe('Approved')
    expect(decisionWords({ decision: 'DECLINE' })).toBe('Declined')
    expect(decidedRecord({ primaryIdentifier: null })).toBe('—')
  })
})
