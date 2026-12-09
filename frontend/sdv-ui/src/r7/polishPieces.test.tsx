import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { GroupTabs, PageHead, Tile, Tiles, crumbsShown } from './ui'
import { TILES, levelCell, levelChipClass, tileNeedsYou, waitingItems } from './forYouRules'
import { restrictionTiles } from './adminRules'
import { RequestRow } from './ForYou'
import { ResultsHead } from './RecordsResults'
import { RecordsFilterRow } from './RecordsFilters'
import type { Source } from './model'
import type { PendingList, PendingRequest, RestrictionsOverview } from './liveApi'

// Task 0120 items 1–6: the UI polish from the 0119 screenshots, checked without a browser: the pieces as drawn and the
// style sheet's rules (read from disk, as in a11yPass.test.tsx).

type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
let css = ''
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
  css = fs.readFileSync(new URL('./r7.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
})
const noop = () => undefined
/** The body of the first rule whose selector list is exactly this (outside or inside a media block). */
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return css.slice(at, css.indexOf('}', at))
}
/** The text of the first @media block with this condition. */
const media = (condition: string) => {
  const at = css.indexOf(`@media ${condition} {`)
  expect(at, condition).toBeGreaterThanOrEqual(0)
  let depth = 0
  for (let i = css.indexOf('{', at); i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(at, i)
  }
  return css.slice(at)
}

describe('item 1: neutral tiles, yellow only for "needs you"', () => {
  it('a tile has no kind colour; only a tile that needs this person carries the mark, and says so to readers', () => {
    const html = renderToStaticMarkup(<Tiles label="Requests by kind">
      <Tile label="Downloads" count={4} needs onClick={noop} />
      <Tile label="Legal holds" count={0} needs={tileNeedsYou(0)} onClick={noop} />
    </Tiles>)
    expect(html).not.toMatch(/k-(blue|green|grey|red|orange)/)
    expect(html.match(/v-tile-needs/g)).toHaveLength(1)
    expect(html).toContain('<b>4</b><span>Downloads</span><i class="v-tile-needs" aria-hidden="true"></i><span class="sr-only"> · needs you</span>')
    expect(html).toContain('<button type="button" class="v-tile" aria-pressed="false"><b>0</b><span>Legal holds</span></button>')
  })
  it('the style sheet draws no coloured bottom edge on a tile, and the mark is the needs-you yellow', () => {
    expect(css).not.toMatch(/\.v-tile(\.k-\w+)?::after/)
    expect(css).not.toMatch(/\.v-tile\.k-/)
    expect(rule('.v-tile-needs')).toContain('background: var(--needs)')
  })
  it('For you: a kind tile is marked only with one or more requests waiting; a zero never is', () => {
    expect(TILES.every((t) => !('colour' in t))).toBe(true)
    expect([0, 1, 12, -1, 0.5].map(tileNeedsYou)).toEqual([false, true, true, false, false])
  })
  it('Restrictions: only "Lowering requests waiting" above zero is marked', () => {
    const o = { confidential: 4, highlyConfidential: 1, restrictedRecords: 2, levelChanges: 3, lowerings: { waiting: 2 }, legalHolds: { holds: 5 }, quarantine: { incidents: 1 } } as unknown as RestrictionsOverview
    expect(restrictionTiles(o).filter((t) => t.needs).map((t) => t.label)).toEqual(['Lowering requests waiting'])
    expect(restrictionTiles({ ...o, lowerings: { waiting: 0 } } as RestrictionsOverview).some((t) => t.needs)).toBe(false)
  })
})

describe('item 2: the breadcrumb only when it differs from the title', () => {
  it('a crumb that repeats the title is left out', () => {
    expect(crumbsShown(['For you'], 'For you')).toEqual([])
    expect(crumbsShown(['Quarantine'], 'quarantine ')).toEqual([])
    expect(crumbsShown(['Admin'], 'Roles and permissions')).toEqual(['Admin'])
    expect(crumbsShown(['Development only', 'Design system'], 'Design system')).toEqual(['Development only'])
    expect(crumbsShown([], 'For you')).toEqual([])
  })
  it('the page head draws no breadcrumb when nothing is left, and keeps one that differs', () => {
    expect(renderToStaticMarkup(<PageHead crumbs={['For you']} title="For you" />)).not.toContain('crumbs')
    const admin = renderToStaticMarkup(<PageHead crumbs={['Admin']} title="Licence" />)
    expect(admin).toContain('<div class="crumbs"><span class="row" style="gap:6px">Admin</span></div>')
    expect(admin).toContain('<h1>Licence</h1>')
  })
})

describe('item 3: quiet level chips, and Admin\'s group switch as a segmented control', () => {
  const req = (over: Partial<PendingRequest>): PendingRequest => ({
    requestId: 'p1', kind: 'PRINT', scope: 'DOCUMENT', primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', receivedAt: '2026-12-03T10:00:00Z',
    pageCount: 2, documentCount: null, position: null, requester: 'Dana Ortiz', reason: 'Signed copy', requestedAt: '2026-12-08T09:12:00', documentId: 'doc-p1',
    level: 'HIGHLY_CONFIDENTIAL', requestedLevel: null, ownLevel: 'HIGHLY_CONFIDENTIAL', recordLevel: null, levelAfter: null, accessUnchanged: null,
    requesterLast30Days: { asked: 1, approved: 0, declined: 0, expired: 0 }, ...over,
  })
  const one = (r: PendingRequest) => waitingItems({ groups: [{ primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', requests: [r] }], requestCount: 1, pendingExpiryDays: 7, grantHours: 24 } as PendingList, null)[0]
  it('each chip takes its level\'s tone; a change of level the one it starts from; an unknown level none', () => {
    expect(levelCell(one(req({}))).tone).toBe('hc')
    expect(levelCell(one(req({ level: 'CONFIDENTIAL' }))).tone).toBe('c')
    expect(levelCell(one(req({ level: 'STANDARD' }))).tone).toBe('s')
    expect(levelCell(one(req({ level: null }))).tone).toBe('')
    expect(levelCell(one(req({ kind: 'LOWER_LEVEL', ownLevel: 'CONFIDENTIAL', requestedLevel: 'STANDARD' }))).tone).toBe('c')
    expect(levelChipClass('hc')).toBe('fy-lv hc')
    expect(levelChipClass('')).toBe('fy-lv')
  })
  it('a For you row draws its level as a chip with the tone', () => {
    const html = renderToStaticMarkup(<RequestRow w={one(req({ level: 'CONFIDENTIAL', ownLevel: 'CONFIDENTIAL' }))} withContract={false} current={false} fromEmail={false} ticked={false} expiresToday={false} now={Date.now()} onOpen={noop} onTick={noop} />)
    expect(html).toContain('<span class="fy-lv-cell"><span class="fy-lv c" title="Confidential">Confidential</span></span>')
  })
  it('task 0123: a lowering chip fits its 240 px cell; a longer chip ends in … inside the cell, never over the age', () => {
    const html = renderToStaticMarkup(<RequestRow w={one(req({ kind: 'LOWER_LEVEL', ownLevel: 'HIGHLY_CONFIDENTIAL', requestedLevel: 'CONFIDENTIAL' }))} withContract={false} current={false} fromEmail={false} ticked={false} expiresToday={false} now={Date.now()} onOpen={noop} onTick={noop} />)
    expect(html).toContain('<span class="fy-lv-cell"><span class="fy-lv hc" title="Highly Confidential → Confidential">Highly Confidential → Confidential</span></span>')
    expect(rule('.fy-row-main')).toContain('grid-template-columns: 110px minmax(0, 1fr) 240px 70px 12px')
    expect(rule('.fy-lv-cell')).toContain('min-width: 0')
    const chip = rule('.fy-row-main .fy-lv')
    expect(chip).toContain('max-width: 100%')
    expect(chip).toContain('overflow: hidden')
    expect(chip).toContain('text-overflow: ellipsis')
  })
  it('chips are outlined in their tint; Highly Confidential one step stronger and never solid black', () => {
    expect(rule('.v-lvl, .fy-lv')).toMatch(/border: 1px solid [^;]*var\(--lvl-s-ink\)/)
    expect(rule('.v-lvl.c, .fy-lv.c')).toContain('color: var(--lvl-c-ink)')
    const hc = rule('.v-lvl.hc, .fy-lv.hc')
    expect(hc).toContain('border-color: var(--ink)')
    expect(hc).toContain('background: var(--surface-2)')
    // No level chip or lock mark is filled with the solid Highly Confidential ink (the Reports bar chart may be).
    expect(css.match(/^[^{}]*(fy-lv|v-lvl|ws-lock)[^{}]*\{[^}]*--lvl-hc-bg[^}]*\}/gm) ?? []).toEqual([])
    expect(rule('.ws-lock.hc')).toContain('border: 1px solid var(--ink)')
  })
  it('the group switch is one track (the tab list) with the chosen group on a light fill, not solid ink', () => {
    const html = renderToStaticMarkup(<GroupTabs label="Admin groups" value="b" onChange={noop} groups={[{ id: 'a', label: 'Access' }, { id: 'b', label: 'Oversight' }]} />)
    expect(html).toMatch(/^<div class="v-group-tabs"><div class="v-group-track" role="tablist" aria-label="Admin groups">/)
    const on = rule(".v-group-tab[aria-selected='true']")
    expect(on).toContain('background: var(--surface-2)')
    expect(on).not.toContain('var(--on-ink)')
    expect(on).not.toMatch(/background: var\(--ink\)/)
  })
})

describe('task 0124: the viewer at 1180', () => {
  it('the details tabs sit closer, scroll sideways and fade out at the end, with room for the last tab', () => {
    const tabs = rule('.vw-info-head .v-tabs')
    expect(tabs).toContain('gap: 0')
    expect(tabs).toContain('overflow-x: auto')
    expect(tabs).toContain('padding: 0 24px 0 4px')
    expect(tabs).toMatch(/mask-image: linear-gradient\(to right, var\(--ink\) calc\(100% - 24px\), transparent\)/)
    expect(rule('.vw-info-head .v-tab')).toContain('padding: 0 6px')
  })
  it('from 1024 px the header keeps a 24 px gutter on the right', () => {
    expect(css).toMatch(/@media \(min-width: 1024px\) \{[^@]*\.vw-bar \{ gap: 14px; padding: 0 24px 0 16px; \}/)
  })
})

describe('item 4: Records at iPad portrait', () => {
  const field = (key: string, label: string) => ({ key, label, type: 'STRING' as const, identifier: false, searchable: true, mode: 'EXACT' as never, normalization: 'NONE' as const })
  const source: Source = { id: 'los', key: 'los', name: 'Loan Origination', status: 'ACTIVE', hasRecords: true, lastDeliveredAt: null, fields: [field('contract', 'Contract number'), field('borrower', 'Borrower')] }
  it('the search box\'s clear (×) is centred: auto margins above and below', () => {
    const cancel = rule('.rc-search input::-webkit-search-cancel-button')
    expect(cancel).toContain('margin: auto 4px')
    expect(cancel).toContain('align-self: center')
  })
  it('below 900 px the chips stay on one line that scrolls sideways, chip panels open as a sheet', () => {
    // The class pair outweighs .v-fb-row's own wrap, which comes later in the sheet (a lone .rc-fb-row lost to it).
    expect(css).toMatch(/\.v-fb-row\.rc-fb-row \{ flex-wrap: nowrap; \}/)
    expect(css).toMatch(/\.rc-fb-row \.rc-fb-scroll \{ display: flex; flex: 1 1 auto; min-width: 0;[^}]*overflow-x: auto;/)
    expect(css).toMatch(/\.rc-fb-row \.rc-pop, \.rc-fb-row \.rc-pop\.wide \{ position: fixed;/)
  })
  it('task 0122: Clear sits beside the scroll area, never over a chip, with a fade under its left edge', () => {
    const html = renderToStaticMarkup(<RecordsFilterRow sources={[source]} source={source} applied={null} onSource={noop} onApply={noop} onOpenAll={noop} onClear={noop} canClear />)
    expect(html).toMatch(/^<div class="v-fb-row rc-fb-row" role="group" aria-label="Filters"><div class="rc-fb-scroll">/)
    // The chips (All filters last) close the scroll area; Clear comes after it, outside it.
    expect(html).toMatch(/All filters<\/span><\/button><\/div><button type="button" class="v-fb rc-fb-plain rc-fb-clearall"><span class="v-fb-main"[^>]*>Clear<\/span><\/button><\/div>$/)
    // From 900 px the scroll area takes no box, so the chips wrap as before.
    expect(css).toMatch(/^\.rc-fb-scroll \{ display: contents; \}/m)
    // Clear is not sticky (sticky put it over the chips), and the scroll area ends with room for the fade.
    expect(css).not.toMatch(/rc-fb-clearall \{[^}]*sticky/)
    expect(rule('.rc-fb-row .rc-fb-clearall')).toContain('flex: none')
    expect(rule('.rc-fb-row .rc-fb-scroll')).toContain('padding: 3px 24px 3px 2px')
    const fade = rule('.rc-fb-row .rc-fb-clearall::before')
    expect(fade).toContain('right: 100%')
    expect(fade).toContain('pointer-events: none')
    expect(fade).toMatch(/linear-gradient\(to right, transparent, var\(--bg\)/)
  })
  it('task 0122: without Clear the scroll area is the whole row', () => {
    const html = renderToStaticMarkup(<RecordsFilterRow sources={[source]} source={source} applied={null} onSource={noop} onApply={noop} onOpenAll={noop} onClear={noop} canClear={false} />)
    expect(html).not.toContain('rc-fb-clearall')
    expect(html).toMatch(/<\/div><\/div>$/)
  })
  it('"Hide all documents" sits with Sort at the end of the results line', () => {
    const html = renderToStaticMarkup(<ResultsHead count={1} hasMore={false} sourceName="Loan Origination" matched={[]} sort="best" onSort={noop} anywhere onExpandAll={noop} allOpen />)
    expect(html).toMatch(/<span class="rc-results-tools"><label class="rc-sort">[\s\S]*<\/label><button type="button" class="v-btn sm">Hide all documents<\/button><\/span><\/div>$/)
    expect(rule('.rc-results-head h2')).toContain('min-width: 0')
  })
})

describe('item 6: 44 px touch targets that keep their look', () => {
  it('on touch (also a touch screen with a trackpad) the switch, tabs, home link, tile link and chips are 44 px themselves', () => {
    const touch = media('(pointer: coarse), (any-pointer: coarse)')
    expect(touch).toContain('.r7 .v-switch { width: 44px; height: 44px; padding: 10px 2px; background-clip: content-box; }')
    expect(touch).toContain('.r7 .v-switch::after { top: 13px; left: 5px; }')
    for (const piece of ['.r7 .tb-brand { min-height: 44px; }', '.r7 .v-tab, .r7 .v-page > .v-tabs .v-tab, .r7 .v-group-tab { min-height: 44px; }', '.r7 .it-tile .v-link {', '.r7 .pr-chip, .r7 .rc-live-chip, .r7 .v-fb, .r7 .v-fb-main { min-height: 44px; }']) {
      expect(touch, piece).toContain(piece)
    }
  })
  it('the switch keeps its 40 × 24 track and draws its focus ring round the track, not the larger box', () => {
    expect(rule('.v-switch')).toContain('width: 40px; height: 24px;')
    expect(media('(pointer: coarse), (any-pointer: coarse)')).toMatch(/\.r7 \.v-switch:focus-visible::before[^{]*\{ content: ''; position: absolute; inset: 10px 2px;/)
  })
})
