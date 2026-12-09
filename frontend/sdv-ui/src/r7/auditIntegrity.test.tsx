// Task 0133 (VSEC-14): the audit integrity block on IT › Status, drawn without a browser, and its words.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { IntegrityBody } from './AuditIntegrity'
import { ACK_REASON_MAX, MEASURED_RATE, ackProblem, chainLockWords, findingWords, integrityHeadline, whereWords, type AuditIntegrity } from './auditIntegrityRules'
import { ChainLockView } from './Operations'

const noop = () => undefined
const base: AuditIntegrity = { state: 'OK', checkedAt: '2026-12-09T03:30:00Z', full: true, keyed: true, anchorsOn: true, findings: [] }
const iso = (x: string) => x

describe('audit integrity words', () => {
  it('says fine only when keyed, anchored and without findings', () => {
    expect(integrityHeadline(base).tone).toBe('g')
    expect(integrityHeadline({ ...base, anchorsOn: false })).toMatchObject({ tone: 'y', title: 'Sealed, but only partly guarded' })
    expect(integrityHeadline({ ...base, anchorsOn: false }).text).toMatch(/^Anchors are off: .* would not show\. Set SDV_AUDIT_ANCHOR_FOLDER /)
    expect(integrityHeadline({ ...base, anchorsOn: false }).text).not.toContain('key service')
    expect(integrityHeadline({ ...base, anchorsOn: false, keyed: false }).text).toContain('no key service either')
    expect(integrityHeadline({ ...base, keyed: false }).text).toContain('no key service')
    expect(integrityHeadline({ ...base, state: 'NOT_CHECKED', checkedAt: null }).title).toBe('Not checked yet')
    expect(integrityHeadline({ ...base, state: 'FAILED', findings: [{ finding: 'k', kind: 'CHANGED_ROW', where: '7' }] })).toMatchObject({ tone: 'r' })
  })

  it('names every place the server sends', () => {
    expect(whereWords({ finding: '', kind: 'CHANGED_ROW', where: '7' }, iso)).toBe('chain no. 7')
    expect(whereWords({ finding: '', kind: 'MISSING_NUMBERS', where: '5-9' }, iso)).toBe('chain no. 5 to 9')
    expect(whereWords({ finding: '', kind: 'MISSING_NUMBERS', where: '5-5' }, iso)).toBe('chain no. 5')
    expect(whereWords({ finding: '', kind: 'CHAIN_SHORTER_THAN_ANCHOR', where: '13@0' }, iso)).toBe('chain no. 13, anchored 1970-01-01T00:00:00.000Z')
    expect(whereWords({ finding: '', kind: 'HEAD_MISMATCH', where: 'head' }, iso)).toBe('at the newest row')
    expect(whereWords({ finding: '', kind: 'EARLIER_ROWS_CHANGED', where: 'before-chain' }, iso)).toBe('rows before the chain')
    expect(whereWords({ finding: '', kind: 'ANCHOR_DAMAGED', where: 'line 4' }, iso)).toBe('anchor file, line 4')
  })

  it('has words for every kind of finding, and keeps an unknown code', () => {
    for (const k of ['CHANGED_ROW', 'MISSING_NUMBERS', 'ROW_GONE', 'UNKNOWN_KEY', 'MARKER_MISSING', 'HEAD_MISMATCH', 'HEAD_WENT_BACK',
      'CHAIN_SHORTER_THAN_ANCHOR', 'ANCHOR_MISMATCH', 'ANCHOR_DAMAGED', 'EARLIER_ROWS_CHANGED', 'UNKEYED_CHAIN']) expect(findingWords(k)).not.toBe(k)
    expect(findingWords('SOMETHING_NEW')).toBe('SOMETHING_NEW')
  })

  it('needs a reason of 1 to 500 characters', () => {
    expect(ackProblem('  ')).not.toBeNull()
    expect(ackProblem('x'.repeat(ACK_REASON_MAX + 1))).not.toBeNull()
    expect(ackProblem('Restored from the 02:00 backup')).toBeNull()
  })
})

describe('audit integrity block', () => {
  const failed: AuditIntegrity = { ...base, state: 'FAILED', findings: [
    { finding: 'CHAIN_SHORTER_THAN_ANCHOR:t:13@0', kind: 'CHAIN_SHORTER_THAN_ANCHOR', where: '13@0' },
    { finding: 'CHANGED_ROW:t:7', kind: 'CHANGED_ROW', where: '7' }] }

  it('lists the findings, says a cut-off end is usually a restore, and offers Acknowledge to an IT admin only', () => {
    const html = renderToStaticMarkup(<IntegrityBody status={failed} canAcknowledge busy={false} onCheck={noop} onAcknowledge={noop} />)
    expect(html).toContain('The newest audit rows are gone')
    expect(html).toContain('usually a restore of the database alone')
    expect(html).toContain('An audit row was changed')
    expect(html.match(/Acknowledge…/g)).toHaveLength(2)
    expect(html).toContain('Check now')
    const viewer = renderToStaticMarkup(<IntegrityBody status={failed} canAcknowledge={false} busy={false} onCheck={noop} onAcknowledge={noop} />)
    expect(viewer).not.toContain('Acknowledge…')
  })

  it('says when it was checked and whether every row was', () => {
    const html = renderToStaticMarkup(<IntegrityBody status={base} canAcknowledge busy={false} onCheck={noop} onAcknowledge={noop} />)
    expect(html).toContain('Every audit row is sealed and unchanged')
    expect(html).toContain('(every row)')
    expect(renderToStaticMarkup(<IntegrityBody status={{ ...base, full: false }} canAcknowledge busy onCheck={noop} onAcknowledge={noop} />)).toContain('Checking…')
  })
})

describe('audit chain on Operations › Health (Q-26 (a))', () => {
  const lock = { sealings: 1234, medianMs: 0.42, p95Ms: 1.5, longestMs: 12, busiestSecond: 40 }

  it('says the waits and the busiest second, and asks for support past half the measured rate', () => {
    const calm = chainLockWords(lock)
    expect(calm.tone).toBe('g')
    expect(calm.sentence).toBe('1,234 sealings in the last hour. Wait for the chain: median 0.42 ms, 95% within 1.5 ms, longest 12 ms. Busiest second: 40 (measured limit about 1,117 a second).')
    expect(calm.whatToDo).toBeNull()
    expect(chainLockWords({ ...lock, busiestSecond: Math.floor(MEASURED_RATE / 2) }).tone).toBe('g')
    const busy = chainLockWords({ ...lock, busiestSecond: Math.floor(MEASURED_RATE / 2) + 1 })
    expect(busy.tone).toBe('y')
    expect(busy.whatToDo).toContain('Tell support')
    expect(chainLockWords({ ...lock, sealings: 0 }).sentence).toContain('No audit row')
    expect(chainLockWords({ ...lock, medianMs: 0 }).sentence).toContain('median under 0.01 ms')
  })

  it('draws loading, failure and the figures', () => {
    expect(renderToStaticMarkup(<ChainLockView lock={undefined} />)).toContain('Checking…')
    expect(renderToStaticMarkup(<ChainLockView lock={null} />)).toContain('couldn’t say how long writing waits')
    const busy = renderToStaticMarkup(<ChainLockView lock={{ ...lock, busiestSecond: 900 }} />)
    expect(busy).toContain('ov-cleanup warn')
    expect(busy).toContain('What to do:')
  })
})
