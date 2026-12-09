import { describe, expect, it } from 'vitest'
import type { Field } from './model'
import { canOpenDocuments, documentWords, everywhereWords, labelInSentence, liveMatchedField, protectedHint, shouldLookUp } from './liveMatchRules'
import { markParts } from './quickSearchRules'

const field = (over: Partial<Field>): Field => ({ key: 'k', label: 'Field', type: 'STRING', identifier: false, searchable: true, mode: 'PARTIAL', normalization: 'NONE', ...over })
const contract = field({ key: 'contract', label: 'Contract number', identifier: true, mode: 'EXACT', normalization: 'DIGITS_ONLY', normalizationRaw: 'DIGITS_ONLY' })
const borrower = field({ key: 'borrower', label: 'Borrower', mode: 'EXACT', sensitive: true })
const coBorrower = field({ key: 'co', label: 'Co-borrower' })
const closing = field({ key: 'closing', label: 'Closing date', type: 'DATE', mode: 'EXACT' })
const fields = [contract, borrower, coBorrower, closing]

describe('live matches (task 0112)', () => {
  it('asks the server only for 2–100 characters and when a field can match a part', () => {
    expect(shouldLookUp('t', fields)).toBe(false)
    expect(shouldLookUp('tu', fields)).toBe(true)
    expect(shouldLookUp('x'.repeat(101), fields)).toBe(false)
    // Only a sensitive field (and a digits-only one without digits) could hold the text: nothing to ask.
    expect(shouldLookUp('turn', [contract, borrower])).toBe(false)
    expect(shouldLookUp('3000', [contract, borrower])).toBe(true)
  })

  it('Search everywhere names the fields it looks in, never a sensitive or date field', () => {
    expect(everywhereWords('turn', fields)).toBe('co-borrower')
    expect(everywhereWords('3000', fields)).toBe('contract number, co-borrower')
    // Task 0119: a source whose labels are in title case reads in lower case, abbreviations as written.
    expect(labelInSentence('Contract Number')).toBe('contract number')
    expect(labelInSentence('Member SSN')).toBe('member SSN')
    expect(labelInSentence('Co-borrower')).toBe('co-borrower')
  })

  it('the protected hint shows only when nothing matched and a sensitive field could hold the text', () => {
    expect(protectedHint('turn', fields, 0)).toBe('Borrower is protected: it matches the whole name only. Type the full name and press Enter.')
    expect(protectedHint('turn', fields, 2)).toBeNull()
    expect(protectedHint('turn', fields, null)).toBeNull()
    expect(protectedHint('t', fields, 0)).toBeNull()
    expect(protectedHint('turn', [contract, coBorrower], 0)).toBeNull()
    const ssn = field({ key: 'ssn', label: 'Customer ID', sensitive: true, mode: 'EXACT' })
    expect(protectedHint('turn', [borrower, ssn], 0)).toBe('Borrower and Customer ID are protected: they match the whole value only. Type the full value and press Enter.')
  })

  it('a row names the matched field that holds the typed text, and marks the typed part', () => {
    const r = { matchedFields: [{ fieldKey: 'agent', displayLabel: 'Closing agent', value: 'Ross Title' }, { fieldKey: 'co', displayLabel: 'Co-borrower', value: 'Lena Turner' }] }
    expect(liveMatchedField(r, 'turn')?.displayLabel).toBe('Co-borrower')
    expect(liveMatchedField(r, 'zzz')?.displayLabel).toBe('Closing agent')
    expect(liveMatchedField({ matchedFields: [] }, 'turn')).toBeNull()
    expect(liveMatchedField({}, 'turn')).toBeNull()
    expect(markParts('Lena Turner', 'turn')).toEqual([{ text: 'Lena ', mark: false }, { text: 'Turn', mark: true }, { text: 'er', mark: false }])
  })

  it('Open documents only for a record with a document this person can open', () => {
    expect(canOpenDocuments({ availableDocumentCount: 3 })).toBe(true)
    expect(canOpenDocuments({ availableDocumentCount: 0 })).toBe(false)
    expect(documentWords(1)).toBe('1 document')
    expect(documentWords(3)).toBe('3 documents')
  })
})
