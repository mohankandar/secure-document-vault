// Task 0131 (#36): the Activity table's columns add up to All, also for events recorded without a level.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AccessTable } from './Reports'

const row = (o: { standard: number; confidential: number; highlyConfidential: number; levelNotRecorded: number }) =>
  ({ kind: 'OPENED' as const, roles: ['DOCUMENT_STEWARD'], ...o, total: o.standard + o.confidential + o.highlyConfidential + o.levelNotRecorded })

describe('AccessTable', () => {
  it('shows "Level not recorded" when some events have no level, so the row adds up', () => {
    const r = row({ standard: 3, confidential: 2, highlyConfidential: 1, levelNotRecorded: 4 })
    const html = renderToStaticMarkup(<AccessTable hint="this period" report={{ access: [r], accessTotals: [{ ...r }] }} />)
    expect(html).toContain('<th class="r">Level not recorded</th>')
    expect(html).toContain('<td class="r">4</td><td class="r">10</td>')
  })
  it('leaves the column out when every event has its level', () => {
    const r = row({ standard: 3, confidential: 2, highlyConfidential: 1, levelNotRecorded: 0 })
    const html = renderToStaticMarkup(<AccessTable hint="this period" report={{ access: [r], accessTotals: [{ ...r }] }} />)
    expect(html).not.toContain('Level not recorded')
  })
})
