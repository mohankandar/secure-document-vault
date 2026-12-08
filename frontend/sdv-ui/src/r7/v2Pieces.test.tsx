import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Loading, Mark } from './Mark'
import { CenterCard, EmptyCard, ErrorCard, GroupTabs, Tile, Tiles, groupFor } from './ui'

// Task 0111: the shared v2 pieces, drawn without a browser.
describe('v2 shared pieces', () => {
  it('the mark has no letters and is hidden from readers unless titled', () => {
    const plain = renderToStaticMarkup(<Mark size={26} />)
    expect(plain).toContain('aria-hidden="true"')
    expect(plain).not.toMatch(/<text/)
    const titled = renderToStaticMarkup(<Mark size={40} title="Vero" />)
    expect(titled).toContain('role="img"')
    expect(titled).toContain('aria-label="Vero"')
  })

  it('loading shows nothing for the first moment (readers hear the sentence at once), then the mark and the sentence', () => {
    const first = renderToStaticMarkup(<Loading />)
    expect(first).toContain('role="status"')
    expect(first).not.toContain('<svg')
    expect(first).toContain('<span class="sr-only">Connecting to Vero…</span>')
    const now = renderToStaticMarkup(<Loading delayMs={0} label="Looking for the first start…" />)
    expect(now).toContain('v-mark-draw')
    expect(now).toContain('Looking for the first start…')
  })

  it('the error card folds the reference and code under Details for support', () => {
    const html = renderToStaticMarkup(<ErrorCard title="Records didn't load." sentence="Try again in a moment." reference="R-123" code="SDV-SYS-018" onRetry={() => undefined} />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('Try again')
    expect(html).toMatch(/<details class="v-support"><summary>.*Details for support<\/summary>/)
    expect(html).toContain('R-123')
    expect(html).toContain('SDV-SYS-018')
    expect(html).not.toContain(' open')
  })

  it('an error card with nothing for support has no details and no Try again unless asked', () => {
    const html = renderToStaticMarkup(<ErrorCard title="Not found." sentence="It may have moved." />)
    expect(html).not.toContain('Details for support')
    expect(html).not.toContain('Try again')
  })

  it('tiles are buttons only when they filter, and say which is on', () => {
    const html = renderToStaticMarkup(
      <Tiles label="Queue">
        <Tile label="Needs you" count={3} kind="orange" on onClick={() => undefined} />
        <Tile label="Done" count={9} />
      </Tiles>,
    )
    expect(html).toContain('aria-label="Queue"')
    expect(html).toContain('class="v-tile k-orange" aria-pressed="true"')
    expect(html).toContain('<div class="v-tile k-grey">')
  })

  it('group tabs mark the chosen group', () => {
    const html = renderToStaticMarkup(<GroupTabs label="Admin" value="b" onChange={() => undefined} groups={[{ id: 'a', label: 'People' }, { id: 'b', label: 'Documents' }]} />)
    expect(html).toContain('role="tablist"')
    expect(html).toMatch(/aria-selected="false"[^>]*>People/)
    expect(html).toMatch(/aria-selected="true"[^>]*>Documents/)
  })

  it('the centre card carries the mark when asked; the empty card is a panel', () => {
    expect(renderToStaticMarkup(<CenterCard mark label="Signed out"><p>You signed out.</p></CenterCard>)).toContain('v-mark')
    expect(renderToStaticMarkup(<CenterCard><p>x</p></CenterCard>)).not.toContain('v-mark')
    expect(renderToStaticMarkup(<EmptyCard title="Nothing here yet." />)).toContain('v-panel v-empty-card')
  })

  it('a page tab finds its group; a tab in no group falls back to the first group', () => {
    const groups = [{ id: 'people', label: 'People', tabs: ['access', 'roles'] }, { id: 'docs', label: 'Documents', tabs: ['retention', 'holds'] }]
    expect(groupFor(groups, 'holds')?.id).toBe('docs')
    expect(groupFor(groups, 'roles')?.id).toBe('people')
    expect(groupFor(groups, 'unknown')?.id).toBe('people')
    expect(groupFor([], 'roles')).toBeUndefined()
  })
})
