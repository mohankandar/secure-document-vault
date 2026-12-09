import { describe, expect, it } from 'vitest'
import type { Field } from './model'
import { andList, emptyApplied, fieldValueWords, filterCount, hasCriteria, matchWord, matchedIn, mayShowPicture, panelHint, rangeWords, recordCount, sortPage, effectiveSort } from './recordSearchRules'
import { quickRange } from './searchRouting'
import { actionState, readsOnly } from './readOnlyActions'

const field = (over: Partial<Field>): Field => ({ key: 'k', label: 'Field', type: 'STRING', identifier: false, searchable: true, mode: 'PARTIAL', normalization: 'NONE', ...over })
const today = new Date(2026, 11, 8)

describe('Records filters (task 0112)', () => {
  it('each field says how it matches, on the filter row and in All filters', () => {
    const digits = field({ mode: 'EXACT', normalization: 'DIGITS_ONLY', normalizationRaw: 'DIGITS_ONLY' })
    expect(matchWord(digits)).toBe('exact')
    expect(panelHint(digits)).toBe('Exact · digits only')
    expect(matchWord(field({}))).toBe('contains')
    expect(panelHint(field({}))).toBe('Contains · any part')
    expect(matchWord(field({ mode: 'PREFIX' }))).toBe('starts with')
    expect(panelHint(field({ mode: 'PREFIX' }))).toBe('Starts with · first letters')
    expect(matchWord(field({ mode: 'EXACT' }))).toBe('exact')
    expect(panelHint(field({ mode: 'EXACT' }))).toBe('Exact')
    // A sensitive field: the lock and the whole value only (task 0078).
    expect(matchWord(field({ sensitive: true }))).toBe('whole name')
    expect(panelHint(field({ sensitive: true }))).toBe('Protected · whole value only')
    // Contains without its index searches from the beginning.
    expect(matchWord(field({ partialAsPrefix: true }))).toBe('starts with')
    expect(panelHint(field({ partialAsPrefix: true }))).toBe('Starts with · first letters (Contains isn’t set up)')
    expect(matchWord(field({ type: 'DATE' }))).toBeUndefined()
    expect(panelHint(field({ type: 'DATE' }))).toBe('One day')
  })

  it('counts the filters in use; a date range alone is a search', () => {
    expect(filterCount(null)).toBe(0)
    const a = { ...emptyApplied('s'), c: { co: 'turn', empty: ' ' }, anywhere: 'x', incompleteOnly: true, received: quickRange('Last 30 days', today) }
    expect(filterCount(a)).toBe(4)
    expect(hasCriteria(emptyApplied('s'))).toBe(false)
    expect(hasCriteria({ ...emptyApplied('s'), updated: { from: '2026-11-01', to: '' } })).toBe(true)
  })

  it('values in plain words', () => {
    expect(fieldValueWords(field({ type: 'DATE' }), '2026-11-14')).toBe('14 Nov 2026')
    expect(fieldValueWords(field({}), ' Turner ')).toBe('Turner')
    expect(rangeWords(quickRange('Last 30 days', today), 'Received', today)).toBe('last 30 days')
    expect(rangeWords({ from: '2026-11-01', to: '2026-11-15' }, 'Received', today)).toBe('1 Nov – 15 Nov')
  })

  it('the count line', () => {
    expect(recordCount(1, false)).toBe('1 record')
    expect(recordCount(3, false)).toBe('3 records')
    expect(recordCount(25, true)).toBe('25+ records')
    expect(matchedIn([[{ displayLabel: 'Co-borrower' }], [{ displayLabel: 'Closing agent' }, { displayLabel: 'Co-borrower' }]])).toEqual(['Co-borrower', 'Closing agent'])
    expect(andList(['A'])).toBe('A')
    expect(andList(['A', 'B'])).toBe('A and B')
    expect(andList(['A', 'B', 'C'])).toBe('A, B and C')
  })

  it('sorts the page shown: best match keeps the server order, last updated is newest first', () => {
    const rows = [{ updatedAt: '2026-11-01T00:00:00Z', identifiers: [] }, { updatedAt: '2026-12-01T00:00:00Z', identifiers: [] }]
    expect(sortPage(rows, 'best')).toBe(rows)
    expect(sortPage(rows, 'updated').map((r) => r.updatedAt)).toEqual(['2026-12-01T00:00:00Z', '2026-11-01T00:00:00Z'])
  })

  it('task 0117: sorts the page by the primary identifier, numbers in order, a record without one last', () => {
    const row = (value?: string) => ({ updatedAt: '2026-12-01T00:00:00Z', identifiers: value ? [{ label: 'Contract number', value }] : [] })
    const rows = [row('LN-10'), row(), row('LN-9'), row('ln-2')]
    expect(sortPage(rows, 'identifier').map((r) => r.identifiers[0]?.value ?? '-')).toEqual(['ln-2', 'LN-9', 'LN-10', '-'])
    expect(effectiveSort('best', false)).toBe('updated')
    expect(effectiveSort('best', true)).toBe('best')
    expect(effectiveSort('identifier', false)).toBe('identifier')
  })
})

describe('read-only actions for the Business admin (task 0112 item 6)', () => {
  it('a capability makes an action work; a read-only reader sees it greyed; others do not see it', () => {
    expect(readsOnly(['businessAdmin'])).toBe(true)
    expect(readsOnly(['business'])).toBe(false)
    expect(actionState(true, true)).toBe('enabled')
    expect(actionState(false, true)).toBe('greyed')
    expect(actionState(false, false)).toBe('hidden')
    expect(actionState(true, false)).toBe('enabled')
  })
})

describe('first-page pictures on document cards (Q-9, owner: option B)', () => {
  it('asks only with VIEW_PDF, for Standard and Confidential documents that are not quarantined', () => {
    expect(mayShowPicture({ level: 'STANDARD' }, true)).toBe(true)
    expect(mayShowPicture({ level: 'CONFIDENTIAL' }, true)).toBe(true)
    expect(mayShowPicture({ level: 'STANDARD' }, false)).toBe(false)
  })
  it('never for Highly Confidential, quarantined, or a document of unknown level', () => {
    expect(mayShowPicture({ level: 'HIGHLY_CONFIDENTIAL' }, true)).toBe(false)
    expect(mayShowPicture({ level: 'STANDARD', quarantined: true }, true)).toBe(false)
    expect(mayShowPicture({}, true)).toBe(false)
  })
})
