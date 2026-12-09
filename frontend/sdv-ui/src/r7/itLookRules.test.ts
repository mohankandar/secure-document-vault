import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK_MINUTES, LOOK_MINUTES, countdownWords, granterWords, lookFormProblem, lookOffer, lookStateWords, openLooksAt, reasonCount, timeLeft, type ItLook } from './itLookRules'

// Task 0113 item 8: "Let IT look": the form's checks, who is offered it, the countdown and the list words.
describe('the grant form', () => {
  const ok = { itAdminId: 'jordan.lee', reason: 'INC-20431', minutes: 30 }
  it('offers 15, 30 or 60 minutes, 30 first', () => {
    expect([...LOOK_MINUTES]).toEqual([15, 30, 60])
    expect(DEFAULT_LOOK_MINUTES).toBe(30)
  })
  it('can be sent with an IT admin, a reason of 3–200 characters and one of the lengths', () => {
    expect(lookFormProblem(ok)).toBeNull()
    expect(lookFormProblem({ ...ok, reason: '  abc  ' })).toBeNull()
    expect(lookFormProblem({ ...ok, reason: 'x'.repeat(200) })).toBeNull()
  })
  it('says what is missing', () => {
    expect(lookFormProblem({ ...ok, itAdminId: '' })).toBe('Choose who in IT.')
    expect(lookFormProblem({ ...ok, itAdminId: 'has space' })).toBe('Choose who in IT.')
    expect(lookFormProblem({ ...ok, reason: 'ab' })).toMatch(/at least 3/)
    expect(lookFormProblem({ ...ok, reason: 'x'.repeat(201) })).toMatch(/up to 200/)
    expect(lookFormProblem({ ...ok, minutes: 45 })).toBe('Choose 15, 30 or 60 minutes.')
  })
  it('counts the reason as the server does (trimmed)', () => {
    expect(reasonCount('  INC-1 ')).toBe('5/200')
  })
})

describe('who is offered "Let IT look"', () => {
  const base = { canView: true, opened: true, itAdmin: false, quarantined: false, reviewing: false, level: 'CONFIDENTIAL' as const }
  it('someone who opened a Standard or Confidential document', () => {
    expect(lookOffer(base)).toBe('enabled')
    expect(lookOffer({ ...base, level: 'STANDARD' })).toBe('enabled')
  })
  it('greyed for Highly Confidential, and for an unknown level', () => {
    expect(lookOffer({ ...base, level: 'HIGHLY_CONFIDENTIAL' })).toBe('greyed')
    expect(lookOffer({ ...base, level: undefined })).toBe('greyed')
  })
  it('never to IT, in a quarantine review, for a quarantined or unopened document, or without VIEW_PDF', () => {
    expect(lookOffer({ ...base, itAdmin: true })).toBe('hidden')
    expect(lookOffer({ ...base, reviewing: true })).toBe('hidden')
    expect(lookOffer({ ...base, quarantined: true })).toBe('hidden')
    expect(lookOffer({ ...base, opened: false })).toBe('hidden')
    expect(lookOffer({ ...base, canView: false })).toBe('hidden')
  })
})

describe('time left', () => {
  const now = Date.parse('2026-12-08T10:00:00Z')
  it('counts down in minutes and seconds', () => {
    expect(countdownWords(22 * 60_000 + 14_000)).toBe('22:14 left')
    expect(countdownWords(9_000)).toBe('0:09 left')
    expect(countdownWords(-5)).toBe('0:00 left')
    expect(countdownWords(60 * 60_000)).toBe('1:00:00 left')
  })
  it('never below zero', () => {
    expect(timeLeft('2026-12-08T09:59:00Z', now)).toBe(0)
    expect(timeLeft('2026-12-08T10:01:00Z', now)).toBe(60_000)
  })
  const look = (o: Partial<ItLook>): ItLook => ({ grantId: 'g', documentId: 'd', grantedBy: 'dana', grantedByName: 'Dana Cole', grantedTo: 'jordan', reason: 'INC-1', minutes: 30, grantedAt: '2026-12-08T09:50:00Z', expiresAt: '2026-12-08T10:20:00Z', firstOpenedAt: null, endedAt: null, endReason: null, open: true, ...o })
  it('lists a look by its time left or how it ended', () => {
    expect(lookStateWords(look({}), now)).toBe('20 min left')
    expect(lookStateWords(look({ expiresAt: '2026-12-08T10:00:30Z' }), now)).toBe('Less than a minute left')
    expect(lookStateWords(look({ open: false, endReason: 'ENDED_BY_GRANTER' }), now)).toBe('Ended early')
    expect(lookStateWords(look({ open: false, endReason: 'EXPIRED' }), now)).toBe('Time ran out')
  })
  it('the viewer lists only the open looks at its document', () => {
    const looks = [look({ grantId: 'a' }), look({ grantId: 'b', documentId: 'other' }), look({ grantId: 'c', open: false }), look({ grantId: 'd', expiresAt: '2026-12-08T09:00:00Z' })]
    expect(openLooksAt(looks, 'd', now).map((l) => l.grantId)).toEqual(['a'])
  })
  it('names the granter, or their user ID', () => {
    expect(granterWords(look({}))).toBe('Dana Cole')
    expect(granterWords(look({ grantedByName: ' ' }))).toBe('dana')
  })
})
