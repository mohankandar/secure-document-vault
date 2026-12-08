// Task 0115: the v2 Quarantine page's rules: the tile counts (task 0118: the server's summary, Q-13), the tile filter, the rows' words and
// chips, who may ask for a whole release, the one-by-one limit line and the panel's banners.
import { describe, expect, it } from 'vitest'
import type { QuarantineIncident, QuarantineIncidentSummary } from './liveApi'
import {
  QUARANTINE_TILES, SINGLE_RELEASES_A_DAY, TILE_FAILED, TILE_FAILED_NOTE, TILE_LOADING, TILE_LOADING_NOTE, declinedWords, hiddenLead, hiddenWords, howShort,
  inQuarantineWords, incidentChips, incidentLine, mayAskRelease, oneByOneLine, pendingWords, quarantineTileCounts, quarantineTileNeedsYou, releasedRecently, startHint, tileMatches,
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
  it('are the board’s four, in order, neutral (task 0120 item 1: no kind colour)', () => {
    expect(QUARANTINE_TILES.map((t) => t.label)).toEqual(['Documents held now', 'Open incidents', 'Release requested', 'Released, last 30 days'])
    expect(QUARANTINE_TILES.every((t) => !('colour' in t))).toBe(true)
  })

  it('only Open incidents above zero carries the yellow "needs you" mark; never while loading or failed (task 0120 item 1)', () => {
    const s = { documentsHeld: 14, openIncidents: 3, releaseRequested: 1, releasedLast30Days: 5 }
    expect(QUARANTINE_TILES.filter((t) => quarantineTileNeedsYou(t.id, s)).map((t) => t.id)).toEqual(['open'])
    expect(QUARANTINE_TILES.some((t) => quarantineTileNeedsYou(t.id, { ...s, openIncidents: 0 }))).toBe(false)
    expect(quarantineTileNeedsYou('open', 'loading')).toBe(false)
    expect(quarantineTileNeedsYou('open', 'failed')).toBe(false)
    expect(quarantineTileNeedsYou('open', { ...s, openIncidents: -1 })).toBe(false)
    expect(quarantineTileNeedsYou('open', { ...s, openIncidents: 1.5 })).toBe(false)
  })

  it('show the server summary’s four counts, exactly (task 0118, Q-13)', () => {
    const c = quarantineTileCounts({ documentsHeld: 1214, openIncidents: 3, releaseRequested: 1, releasedLast30Days: 0 })
    expect(c.held).toEqual({ text: '1,214' })
    expect(c.open).toEqual({ text: '3' })
    expect(c.requested).toEqual({ text: '1' })
    expect(c.released).toEqual({ text: '0' })
    expect(Object.values(c).some((t) => t.text.includes('+'))).toBe(false) // no "N+" any more: the server counts every page
  })

  it('say loading while the summary loads, and never a guessed number when it didn’t load (fail closed)', () => {
    const loading = quarantineTileCounts('loading')
    for (const t of Object.values(loading)) expect(t).toEqual({ text: TILE_LOADING, title: TILE_LOADING_NOTE })
    const failed = quarantineTileCounts('failed')
    for (const t of Object.values(failed)) expect(t).toEqual({ text: TILE_FAILED, title: TILE_FAILED_NOTE })
    // A count missing, negative or not whole is not shown as a number.
    const odd = quarantineTileCounts({ documentsHeld: -1, openIncidents: 2.5, releaseRequested: undefined as unknown as number, releasedLast30Days: 4 })
    expect([odd.held.text, odd.open.text, odd.requested.text]).toEqual([TILE_FAILED, TILE_FAILED, TILE_FAILED])
    expect(odd.released).toEqual({ text: '4' })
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

  it('says today’s one-by-one count from the incident view, and only the limit without a whole number (task 0118)', () => {
    expect(SINGLE_RELEASES_A_DAY).toBe(25)
    expect(oneByOneLine(0)).toBe('Releases one by one today: 0 of 25')
    expect(oneByOneLine(2)).toBe('Releases one by one today: 2 of 25')
    expect(oneByOneLine(25)).toBe('Releases one by one today: 25 of 25')
    expect(oneByOneLine()).toBe('Releases one by one: up to 25 a day')
    expect(oneByOneLine(null)).toBe('Releases one by one: up to 25 a day')
    expect(oneByOneLine(-1)).toBe('Releases one by one: up to 25 a day')
    expect(oneByOneLine(1.5)).toBe('Releases one by one: up to 25 a day')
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
