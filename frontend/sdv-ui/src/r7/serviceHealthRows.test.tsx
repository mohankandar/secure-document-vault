// Task 0125 (Q-16): Operations › Health shows, per service, the server's response time and when it last checked it.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { OpSummary } from './liveApi'
import { ServiceRows } from './Operations'
import { PRODUCT_NAME } from './brand'
import { SERVICE_KEYS, lastCheckedWords, responseTimeWords, serviceState, servicesDown } from './opsWords'

const NOW = new Date('2026-12-08T12:00:00Z')
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60000).toISOString()
const part = (component: string, status: string, responseTimeMs: number | null, lastCheckedAt: string | null) =>
  ({ component, status, message: '', observedAt: lastCheckedAt, responseTimeMs, lastCheckedAt })
const summary = (o: Partial<OpSummary> = {}): OpSummary => ({
  overallStatus: 'UP', observedAt: at(0),
  application: part('application', 'UP', 31, at(0)),
  database: part('database', 'UP', 12, at(0)),
  keyService: part('key-service', 'UP', 0, at(0)),
  storage: part('storage', 'UP', 4, at(0)),
  processingFailureCount: 0, stuckDocumentCount: 0, attentionSubmissionCount: 0, dataObservations: [], ...o,
})
const rows = (html: string) => html.split('<tr>').slice(2)

describe('time words', () => {
  it('says the measured time, and never makes one up', () => {
    expect(responseTimeWords(12)).toBe('12 ms')
    expect(responseTimeWords(0)).toBe('Under 1 ms')
    expect(responseTimeWords(null)).toBe('Not measured')
    expect(responseTimeWords(undefined)).toBe('Not measured')
    expect(responseTimeWords(-3)).toBe('Not measured')
  })
  it('says when it was checked with the usual time words', () => {
    expect(lastCheckedWords(null, NOW)).toBe('Not checked')
    expect(lastCheckedWords('not a time', NOW)).toBe('Not checked')
    expect(lastCheckedWords(at(5), NOW)).toMatch(/^Today \d\d:\d\d$/)
  })
})

describe('Health › services', () => {
  it('has a row for Vero, database, key service and storage, each with its own time and check', () => {
    expect(SERVICE_KEYS).toEqual(['application', 'database', 'keyService', 'storage'])
    const html = renderToStaticMarkup(<ServiceRows data={summary()} now={NOW} />)
    expect(html).toContain('<th>Response time</th>')
    expect(html).toContain('<th>Last checked</th>')
    const r = rows(html)
    expect(r).toHaveLength(4)
    expect(r[0]).toContain(PRODUCT_NAME)
    expect(r[0]).toContain('31 ms')
    expect(r[1]).toContain('Database')
    expect(r[1]).toContain('12 ms')
    expect(r[2]).toContain('Key service')
    expect(r[2]).toContain('Under 1 ms')
    expect(r[3]).toContain('Storage')
    expect(r[3]).toContain('4 ms')
    for (const row of r) {
      expect(row).toContain('data-label="Response time"')
      expect(row).toMatch(/data-label="Last checked">Today \d\d:\d\d</)
    }
  })
  it('a service the server couldn’t time says so', () => {
    const html = renderToStaticMarkup(<ServiceRows now={NOW} data={summary({ database: part('database', 'DOWN', null, at(1)), storage: part('storage', 'UP', null, null) })} />)
    const r = rows(html)
    expect(r[1]).toContain('Not answering')
    expect(r[1]).toContain('Not measured')
    expect(r[3]).toContain('Not measured')
    expect(r[3]).toContain('Not checked')
  })
  it('storage that needs attention is yellow with its sentence, and is not counted as down', () => {
    const data = summary({ storage: part('storage', 'WARNING', 6, at(0)) })
    expect(serviceState('WARNING')).toBe('attention')
    expect(servicesDown(data)).toEqual([])
    const r = rows(renderToStaticMarkup(<ServiceRows data={data} now={NOW} />))
    expect(r[3]).toContain('v-dot y')
    expect(r[3]).toContain('Needs attention')
    expect(r[3]).toContain('Look at the volumes under Storage.')
    expect(servicesDown(summary({ storage: part('storage', 'DOWN', 6, at(0)) }))).toEqual(['storage'])
  })
})
