// Task 0116 item 5: the support session's rules and words (server limits from SupportSessionService, SDV-SUP-001).
import { describe, expect, it } from 'vitest'
import {
  SESSION_LENGTHS, SESSION_MAX_MINUTES, canEndOwnSession, endedSessions, grantedByWords, lengthWords, msLeft, openSession, sessionBar, sessionEndWords,
  sessionFormProblem, sessionReasonCount, timeLeftWords, type SupportSession,
} from './opsSessionRules'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()
const iso = (minutesFromNow: number) => new Date(NOW + minutesFromNow * 60000).toISOString()
const session = (o: Partial<SupportSession> = {}): SupportSession => ({
  sessionId: 's1', grantedBy: 'jlee', grantedByName: 'Jordan Lee', reason: 'INC-20431', startedAt: iso(-48), expiresAt: iso(192),
  endedAt: null, endedBy: null, endedByName: null, endReason: null, open: true, ...o,
})

describe('the grant form', () => {
  it('needs a reason of 3 to 500 characters and at most 4 hours (as the server)', () => {
    expect(sessionFormProblem({ reason: ' ab ', minutes: 60 })).toBe('Write the reason or ticket, at least 3 characters.')
    expect(sessionFormProblem({ reason: 'x'.repeat(501), minutes: 60 })).toBe('The reason can be up to 500 characters.')
    expect(sessionFormProblem({ reason: 'INC-1', minutes: 241 })).toBe('Choose a length of at most 4 hours.')
    expect(sessionFormProblem({ reason: 'INC-1', minutes: 0 })).toBe('Choose a length of at most 4 hours.')
    expect(sessionFormProblem({ reason: 'INC-1', minutes: 240 })).toBeNull()
    expect(sessionReasonCount('  INC-1 ')).toBe('5/500')
  })
  it('offers only lengths the server takes, up to 4 hours', () => {
    expect(SESSION_MAX_MINUTES).toBe(240)
    expect(SESSION_LENGTHS.map((l) => l.label)).toEqual(['30 minutes', '1 hour', '2 hours', '3 hours', '4 hours'])
    for (const l of SESSION_LENGTHS) expect(sessionFormProblem({ reason: 'INC-1', minutes: l.minutes })).toBeNull()
  })
})

describe('time left', () => {
  it('in words', () => {
    expect(timeLeftWords(192 * 60000)).toBe('3 h 12 min left')
    expect(timeLeftWords(120 * 60000)).toBe('2 h left')
    expect(timeLeftWords(45 * 60000)).toBe('45 min left')
    expect(timeLeftWords(30000)).toBe('Less than a minute left')
    expect(timeLeftWords(0)).toBe('Ended')
  })
  it('never below 0, and 0 when it can’t be read', () => {
    expect(msLeft(iso(-5), NOW)).toBe(0)
    expect(msLeft('not a date', NOW)).toBe(0)
    expect(msLeft(null, NOW)).toBe(0)
    expect(msLeft(iso(10), NOW)).toBe(600000)
  })
})

describe('the IT list', () => {
  const ended = session({ sessionId: 's0', open: false, startedAt: iso(-600), expiresAt: iso(-360), endedAt: iso(-400), endReason: 'ENDED_BY_IT', endedByName: 'Sam Ito' })
  const old = session({ sessionId: 'old', open: false, startedAt: iso(-60 * 24 * 40), expiresAt: iso(-60 * 24 * 40 + 60), endedAt: iso(-60 * 24 * 40 + 60), endReason: 'EXPIRED' })
  it('finds the open session, and what ended in the last 30 days', () => {
    expect(openSession([ended, session()], NOW)?.sessionId).toBe('s1')
    expect(openSession([session({ expiresAt: iso(-1) })], NOW)).toBeNull()
    expect(endedSessions([session(), ended, old], NOW).map((s) => s.sessionId)).toEqual(['s0'])
  })
  it('says how it ended and how long it was given for', () => {
    expect(sessionEndWords(ended)).toBe('Ended early by Sam Ito')
    expect(sessionEndWords({ ...ended, endReason: 'ENDED_BY_SUPPORT', endedByName: 'Max' })).toBe('Ended by support (Max)')
    expect(sessionEndWords({ ...ended, endReason: 'ENDED_BY_SUPPORT', endedByName: null })).toBe('Ended by support')
    expect(sessionEndWords(old)).toBe('Time ran out')
    expect(lengthWords(iso(0), iso(240))).toBe('4 hours')
    expect(lengthWords(iso(0), iso(60))).toBe('1 hour')
    expect(lengthWords(iso(0), iso(90))).toBe('90 minutes')
    expect(grantedByWords({ grantedByName: ' ', grantedBy: 'jlee' })).toBe('jlee')
  })
})

describe('Platform operations’ session bar', () => {
  it('shows the customer, who granted it, the time left and (task 0118) the reason', () => {
    expect(sessionBar({ open: true, sessionId: 's1', expiresAt: iso(192), grantedByName: 'Jordan Lee', reason: ' INC-20431 slow search ' }, 'Acme Lending', NOW))
      .toEqual({ state: 'open', customer: 'Acme Lending', grantedBy: 'Jordan Lee', left: '3 h 12 min left', reason: 'INC-20431 slow search', sessionId: 's1' })
    expect(sessionBar({ open: true, sessionId: 's1', expiresAt: iso(192), grantedByName: 'Jordan Lee' }, 'Acme', NOW))
      .toMatchObject({ state: 'open', reason: null })
  })
  it('task 0118: End session only for an open session whose reference is known', () => {
    expect(canEndOwnSession(sessionBar({ open: true, sessionId: 's1', expiresAt: iso(30), grantedByName: 'J' }, 'Acme', NOW))).toBe(true)
    expect(canEndOwnSession(sessionBar({ open: true, sessionId: null, expiresAt: iso(30), grantedByName: 'J' }, 'Acme', NOW))).toBe(false)
    expect(canEndOwnSession(sessionBar({ open: true, sessionId: 's1', expiresAt: iso(-1), grantedByName: 'J' }, 'Acme', NOW))).toBe(false)
    expect(canEndOwnSession(sessionBar(null, 'Acme', NOW))).toBe(false)
  })
  it('fails closed: no status, a closed one or one past its end is no session', () => {
    expect(sessionBar(null, 'Acme', NOW)).toEqual({ state: 'none' })
    expect(sessionBar({ open: false, sessionId: null, expiresAt: null, grantedByName: null }, 'Acme', NOW)).toEqual({ state: 'none' })
    expect(sessionBar({ open: true, sessionId: 's1', expiresAt: iso(-1), grantedByName: 'Jordan Lee' }, 'Acme', NOW)).toEqual({ state: 'none' })
  })
})
