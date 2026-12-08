// Task 0115: the v2 Quarantine page's rules: the tile counts (open question Q-13), the tile filter, the rows' words and
// chips, who may ask for a whole release, the one-by-one limit line and the panel's banners.
import { describe, expect, it } from 'vitest'
import type { QuarantineIncident, QuarantineIncidentSummary } from './liveApi'
import {
  QUARANTINE_TILES, SINGLE_RELEASES_A_DAY, TILE_PARTIAL_NOTE, declinedWords, hiddenLead, hiddenWords, howShort, inQuarantineWords, incidentChips, incidentLine,
  mayAskRelease, oneByOneLine, pendingWords, quarantineTileCounts, releasedRecently, startHint, tileCountWords, tileMatches, tileTitle,
} from './quarantineRules'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString()
const summary = (id: string, o: Partial<QuarantineIncidentSummary> = {}): QuarantineIncidentSummary => ({
  incidentId: id, name: 'Incident ' + id, scope: 'DOCUMENT', status: 'OPEN', createdByName: 'Sam Lee', createdAt: daysAgo(2), closedAt: null, documentsInForce: 3,
  releaseRequested: false, preparing: false, preparedCount: 0, expectedCount: null, releasing: false, documentCount: 3, releasedCount: 0, ...o,
})
const released = (id: string, closedDaysAgo: number | null, o: Partial<QuarantineIncidentSummary> = {}) =>
  summary(id, { status: 'RELEASED', documentsInForce: 0, closedAt: closedDaysAgo == null ? null : daysAgo(closedDaysAgo), releasedCount: 3, ...o })
const incident = (o: Partial<QuarantineIncident> = {}): QuarantineIncident => ({
  incidentId: 'i1', name: 'Wrong branch upload', reason: 'Branch upload mapped to the wrong customer list', scope: 'DOCUMENT', status: 'OPEN', createdByName: 'Sam Lee',
  createdAt: daysAgo(2), closedAt: null, documentsInForce: 14, documentCount: 14, hiddenCount: 0, documents: [], pendingRequestId: null, pendingRequestedByName: null,
  pendingExpiresAt: null, preparing: false, preparedCount: 0, expectedCount: null, listLimit: 100, releasing: false, releasedCount: 0, next: null, singleReleases: null, ...o,
})

describe('the tiles (SPEC §7)', () => {
  it('are the board’s four, in order, with their kind colours', () => {
    expect(QUARANTINE_TILES.map((t) => t.label)).toEqual(['Documents held now', 'Open incidents', 'Release requested', 'Released, last 30 days'])
    expect(QUARANTINE_TILES.map((t) => t.colour)).toEqual(['red', 'orange', 'blue', 'green'])
  })

  it('count documents held, open incidents, release requests and releases of the last 30 days', () => {
    const c = quarantineTileCounts([
      summary('a', { documentsInForce: 14, releaseRequested: true }),
      summary('b', { scope: 'FILTER', preparing: true, expectedCount: 200, documentsInForce: 40 }),
      released('c', 3), released('d', 29), released('e', 31), released('f', null),
    ], null, NOW)
    expect(c.held).toEqual({ n: 214, partial: false }) // a filter incident being prepared counts every document it caught
    expect(c.open).toEqual({ n: 2, partial: false })
    expect(c.requested).toEqual({ n: 1, partial: false })
    expect(c.released).toEqual({ n: 2, partial: false }) // closed 3 and 29 days ago; not 31, not without a date
  })

  it('say "+" when more pages may hold more: open counts only while the page holds no released incident', () => {
    const allOpen = quarantineTileCounts([summary('a'), summary('b')], 'cursor', NOW)
    expect(allOpen.open).toEqual({ n: 2, partial: true })
    expect(allOpen.held.partial && allOpen.requested.partial && allOpen.released.partial).toBe(true)
    // The list comes open first: once a released one is loaded, every open one is.
    const mixed = quarantineTileCounts([summary('a'), released('c', 1)], 'cursor', NOW)
    expect(mixed.open.partial).toBe(false)
    expect(mixed.released.partial).toBe(true)
  })

  it('read "50+" with a title that says only loaded incidents are counted', () => {
    expect(tileCountWords({ n: 50, partial: true })).toBe('50+')
    expect(tileCountWords({ n: 1214, partial: false })).toBe('1,214')
    expect(tileTitle({ n: 50, partial: true })).toBe(TILE_PARTIAL_NOTE)
    expect(TILE_PARTIAL_NOTE).toMatch(/loaded/)
    expect(tileTitle({ n: 3, partial: false })).toBeUndefined()
  })

  it('released in the last 30 days is counted from closedAt', () => {
    expect(releasedRecently(released('x', 30), NOW)).toBe(true)
    expect(releasedRecently(released('x', 30.5), NOW)).toBe(false)
    expect(releasedRecently(summary('open', { closedAt: daysAgo(1) }), NOW)).toBe(false)
  })

  it('filter the list', () => {
    const empty = summary('e', { documentsInForce: 0 })
    expect(tileMatches(empty, 'open', NOW)).toBe(true)
    expect(tileMatches(empty, 'held', NOW)).toBe(false)
    expect(tileMatches(summary('r', { releaseRequested: true }), 'requested', NOW)).toBe(true)
    expect(tileMatches(summary('n'), 'requested', NOW)).toBe(false)
    expect(tileMatches(released('old', 40), 'released', NOW)).toBe(false)
    expect(tileMatches(released('old', 40), null, NOW)).toBe(true)
  })
})

describe('the rows', () => {
  it('say documents · how · who', () => {
    expect(incidentLine(summary('a', { documentsInForce: 14 }))).toBe('14 documents · chosen documents · Sam Lee')
    expect(incidentLine(summary('b', { scope: 'FILTER', preparing: true, expectedCount: 1000, preparedCount: 412, documentsInForce: 412, createdByName: ' ' })))
      .toBe('1,000 documents · 412 of 1,000 done · by filter · A Steward')
    expect(incidentLine(summary('c', { releasing: true, documentCount: 10, releasedCount: 4, documentsInForce: 6 }))).toBe('6 documents · 4 of 10 released · chosen documents · Sam Lee')
    expect(incidentLine(released('d', 2, { documentCount: 1 }))).toBe('1 document · chosen documents · Sam Lee')
    expect(howShort('FILTER')).toBe('by filter')
  })

  it('carry today’s status words as chips', () => {
    const day = () => '3 Dec'
    expect(incidentChips(summary('a', { releaseRequested: true }), day)).toEqual([{ text: 'Release requested', tone: 'warn' }])
    expect(incidentChips(summary('b', { preparing: true }), day)).toEqual([{ text: 'Being prepared', tone: 'outline' }])
    expect(incidentChips(summary('c', { releasing: true }), day)).toEqual([{ text: 'Being released', tone: 'outline' }])
    expect(incidentChips(summary('d'), day)).toEqual([{ text: 'Open', tone: 'outline' }])
    expect(incidentChips(released('e', 5), day)).toEqual([{ text: 'Released 3 Dec', tone: '' }])
  })

  it('the open group says how to start one, by role', () => {
    expect(startHint(true)).toMatch(/New incident by filter/)
    expect(startHint(false)).toBe('Start one from a document, in its record or the viewer')
  })
})

describe('the incident panel', () => {
  it('offers the whole release only when today’s rules allow it', () => {
    expect(mayAskRelease(incident())).toBe(true)
    expect(mayAskRelease(incident({ preparing: true }))).toBe(false) // SDV-QUA-010 until prepared
    expect(mayAskRelease(incident({ releasing: true }))).toBe(false)
    expect(mayAskRelease(incident({ pendingRequestId: 'r1' }))).toBe(false)
    expect(mayAskRelease(incident({ documentsInForce: 0 }))).toBe(false)
    expect(mayAskRelease(incident({ hiddenCount: 1 }))).toBe(false) // only a Restricted steward asks
    expect(mayAskRelease(incident({ status: 'RELEASED' }))).toBe(false)
  })

  it('says the one-by-one limit, and the count once the server sends it (Q-13)', () => {
    expect(SINGLE_RELEASES_A_DAY).toBe(25)
    expect(oneByOneLine()).toBe('Releases one by one: up to 25 a day')
    expect(oneByOneLine(null)).toBe('Releases one by one: up to 25 a day')
    expect(oneByOneLine(2)).toBe('Releases one by one today: 2 of 25')
  })

  it('counts what is in quarantine', () => {
    expect(inQuarantineWords(incident({ documentsInForce: 3, documentCount: 14 }))).toBe('3 documents of 14')
    expect(inQuarantineWords(incident({ preparing: true, expectedCount: 20000, documentsInForce: 1000 }))).toBe('20,000 documents')
  })

  it('tells the asker a release was declined, with the reason (task 0114b)', () => {
    const when = () => 'yesterday 16:02'
    expect(declinedWords({ declinedByName: 'Priya Shah', declinedAt: daysAgo(1), reason: 'Exposure not reviewed yet' }, when))
      .toBe('Priya Shah declined your request to release the whole incident yesterday 16:02: “Exposure not reviewed yet”')
    expect(declinedWords({ declinedByName: null, declinedAt: null, reason: null }, when)).toBe('A Business admin declined your request to release the whole incident.')
  })

  it('says a waiting request is decided under For you', () => {
    expect(pendingWords({ pendingRequestedByName: 'Dana Ortiz', pendingExpiresAt: daysAgo(-7) }, () => '15 Dec 10:00'))
      .toBe('Dana Ortiz asked to release the whole incident. A Business admin decides it under For you; it expires 15 Dec 10:00 if nobody does.')
    expect(pendingWords({ pendingRequestedByName: null, pendingExpiresAt: null }, () => '')).toBe('A Steward asked to release the whole incident. A Business admin decides it under For you.')
  })

  it('counts documents it can’t show, never names them', () => {
    expect(hiddenLead(1)).toBe('1 document not shown:')
    expect(hiddenWords(2)).toBe('they are at a level you can\'t open. A Restricted steward reviews them, and only they can ask to release the whole incident.')
  })
})
