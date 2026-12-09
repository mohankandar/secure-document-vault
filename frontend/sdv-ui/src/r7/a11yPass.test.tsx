import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Callout, Dialog, Drawer } from './ui'
import { GroupRows, RequestRow } from './ForYou'
import { waitingItems, arrange } from './forYouRules'
import type { PendingList, PendingRequest } from './liveApi'

// Task 0117: the iPad, dark and accessibility pass, checked without a browser: the style sheets' rules and the
// labels of the shared pieces.

// The sheets are read from disk (Vitest hands a test an empty string for an imported .css file). The project has no
// Node types, so the file module is loaded by name and typed here.
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string }
let css = ''
let topbarCss = ''
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
  css = fs.readFileSync(new URL('./r7.css', import.meta.url), 'utf8')
  topbarCss = fs.readFileSync(new URL('./topbar/topbar.css', import.meta.url), 'utf8')
})

/** The style sheet without its comments, so a word like "red" in a comment does not count. */
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')
/** Everything after the token blocks (:root and :root[data-theme='dark']), which are the only place for colour values. */
const afterTokens = (text: string) => {
  const start = text.indexOf('/* ---------- Base')
  expect(start, 'the Base section follows the tokens').toBeGreaterThan(0)
  return bare(text.slice(start))
}
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![-\w])(white|black|red|green|blue|yellow|orange|gray|grey|silver)(?![-\w])/g

/** Rules at the top level of a sheet (outside any @media), as [selector, body]. */
function topLevelRules(text: string): [string, string][] {
  const out: [string, string][] = []
  let depth = 0
  let start = 0
  let selector = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') {
      if (depth === 0) { selector = text.slice(start, i).trim(); start = i + 1 }
      depth++
    } else if (c === '}') {
      depth--
      if (depth === 0) { out.push([selector, text.slice(start, i)]); start = i + 1 }
    }
  }
  return out
}

describe('dark pass: every colour comes from a token', () => {
  it('r7.css has no colour value outside the token blocks', () => {
    expect(afterTokens(css).match(COLOUR) ?? []).toEqual([])
  })
  it('the top bar has no colour value of its own', () => {
    expect(bare(topbarCss).match(COLOUR) ?? []).toEqual([])
  })
  it('the tokens added by this pass have a dark value too', () => {
    const [light, dark] = [css.slice(0, css.indexOf(":root[data-theme='dark']")), css.slice(css.indexOf(":root[data-theme='dark']"), css.indexOf('/* ---------- Base'))]
    for (const token of ['--dim-soft', '--knob', '--info-bg', '--info-line', '--info-ink', '--mark-bg', '--shadow-paper']) {
      expect(light, token).toContain(`${token}:`)
      expect(dark, token).toContain(`${token}:`)
    }
  })
})

describe('iPad pass: touch, hover and tab rows', () => {
  it('no hover effect outside (hover: hover) and (pointer: fine), so nothing sticks or hides behind a hover on touch', () => {
    const hovers = topLevelRules(bare(css)).filter(([sel, body]) => sel.includes(':hover') && !sel.startsWith('@media') && !/opacity: \.5; cursor: not-allowed/.test(body))
    expect(hovers.map(([sel]) => sel)).toEqual([])
  })
  it('small controls grow to 44 px on touch', () => {
    const coarse = bare(css).split('@media (pointer: coarse)').slice(1).join('\n')
    for (const piece of ['.v-btn.xs', '.v-input', '.v-select', '.vw-zoom', '.rpt-chip', '.v-seg button', '.am-seg button', '.v-switch::before', ".r7 label:has(> input[type='checkbox'])", '.fy-row']) {
      expect(coarse, piece).toContain(piece)
    }
    expect(bare(topbarCss)).toMatch(/\.tb-tab \{[^}]*min-height: 44px/)
  })
  it('tab rows scroll sideways and never wrap', () => {
    expect(css).toMatch(/\.v-tabs \{[^}]*overflow-x: auto/)
    expect(css).toMatch(/\.v-group-tabs \{[^}]*overflow-x: auto/)
    expect(css).toMatch(/\.r7 \.adm \.rpt-subtabs \{ flex-wrap: nowrap; overflow-x: auto/)
    expect(bare(topbarCss)).toMatch(/\.tb-tabs \{[^}]*overflow-x: auto/)
  })
  it('side panels are sheets below 900 px', () => {
    expect(css).toMatch(/@media \(min-width: 900px\) \{\s*\.v-drawer:not\(\.sheet\) \{ left: auto;/)
  })
})

describe('accessibility pass', () => {
  it('reduced motion turns transitions and animations off', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.r7 \*, \.r7 \*::before, \.r7 \*::after \{ animation: none !important; transition: none !important; \} \}/)
    expect(css).toContain('.r7 .rc-doc:active, .r7 button.v-tile:active')
  })
  it('every control shows a focus ring, drawn inside where a sideways row would cut it off', () => {
    expect(css).toContain('.r7 :focus-visible { outline: none; box-shadow: var(--focus);')
    expect(css).toMatch(/\.r7 \.v-tab:focus-visible, \.r7 \.v-group-tab:focus-visible[^{]*\{ box-shadow: inset 0 0 0 2px var\(--ink\); \}/)
    expect(css).toContain('.r7 .v-table tbody tr.clickable:focus-visible { outline: 2px solid var(--ink);')
  })
  it('a panel is a labelled modal dialog with a named close button', () => {
    const html = renderToStaticMarkup(<Drawer title="Record details" onClose={() => undefined}><p>Body</p></Drawer>)
    expect(html).toMatch(/<aside[^>]*role="dialog" aria-modal="true" aria-labelledby="([^"]+)"[\s\S]*<h2 id="\1">Record details<\/h2>/)
    expect(html).toContain('aria-label="Close"')
  })
  it('a dialog is a labelled modal dialog with a named close button', () => {
    const html = renderToStaticMarkup(<Dialog title="Release this document?" onClose={() => undefined}><p>Body</p></Dialog>)
    expect(html).toMatch(/role="alertdialog" aria-modal="true" aria-labelledby="([^"]+)"[\s\S]*<h2 id="\1" class="grow">Release this document\?<\/h2>/)
    expect(html).toContain('aria-label="Close"')
  })
})

describe('For you ticks (task 0117): a large target, a label for readers', () => {
  const NOW = new Date('2026-12-08T12:00:00').getTime()
  const req: PendingRequest = {
    requestId: 'p1', kind: 'PRINT', scope: 'DOCUMENT', primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', receivedAt: '2026-12-03T10:00:00Z',
    pageCount: 2, documentCount: null, position: null, requester: 'Dana Ortiz', reason: 'Signed copy', requestedAt: '2026-12-08T09:12:00', documentId: 'doc-p1',
    level: 'HIGHLY_CONFIDENTIAL', requestedLevel: null, ownLevel: 'HIGHLY_CONFIDENTIAL', recordLevel: null, levelAfter: null, accessUnchanged: null,
    requesterLast30Days: { asked: 1, approved: 0, declined: 0, expired: 0 },
  }
  const list: PendingList = { groups: [{ primaryIdentifier: '300000000052', primaryIdentifierLabel: 'Contract number', requests: [req] }], requestCount: 1, pendingExpiryDays: 7, grantHours: 24 }
  const noop = () => undefined
  it('a row\'s tick sits in its own label and is named', () => {
    const [w] = waitingItems(list, null)
    const html = renderToStaticMarkup(<RequestRow w={w} withContract={false} current={false} fromEmail={false} ticked={false} expiresToday={false} now={NOW} onOpen={noop} onTick={noop} />)
    expect(html).toMatch(/<label class="fy-hit"><input type="checkbox" class="fy-tick"[^>]*aria-label="Select: Dana Ortiz [^"]+"[^>]*\/><\/label>/)
  })
  it('a contract header\'s tick sits in its own label and is named', () => {
    const groups = arrange(waitingItems(list, null), 'oldest', true)
    const html = renderToStaticMarkup(<GroupRows g={groups[0]} grouped openKey={null} linkKey={null} selected={new Set()} showTicks={false} days={7} now={NOW} onOpen={noop} onTick={noop} />)
    expect(html).toMatch(/<label class="fy-hit"><input type="checkbox" class="fy-tick" aria-label="Select all on [^"]+"/)
  })
})

// Task 0127 (WCAG 2.2 AA review): what axe found in the v2 states, and the manual pass, kept fixed.
describe('accessibility review (task 0127)', () => {
  const sources: Record<string, string> = {}
  const FILES = ['topbar/TopBar.tsx', 'topbar/AccountMenu.tsx', 'Viewer.tsx', 'ViewerPages.tsx', 'RecordsResults.tsx', 'Records.tsx',
    'ItLook.tsx', 'Shell.tsx', 'SignInGate.tsx', 'Sensitivity.tsx', 'ui.tsx']
  beforeAll(async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
    for (const f of FILES) sources[f] = fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')
  })
  it('a button\'s name holds its visible text (2.5.3): the command button, the account button, the viewer title', () => {
    expect(sources['topbar/TopBar.tsx']).toMatch(/className="tb-command" onClick=\{onOpenCommand\} aria-keyshortcuts/)
    expect(sources['topbar/AccountMenu.tsx']).toContain("aria-label={`Account: ${person.name}, ${subtitle}. ${person.roleLabel}`}")
    // The initials are drawn by CSS, so the button has no text that its name lacks.
    expect(sources['topbar/AccountMenu.tsx']).toContain('data-initials={initials || undefined}>{initials ? null :')
    expect(topbarCss).toContain('.am-avatar[data-initials]::before { content: attr(data-initials); }')
    expect(sources['Viewer.tsx']).toContain('<span className="sr-only">. Switch document</span>')
    expect(sources['Viewer.tsx']).not.toContain('Switch document`}')
  })
  it('only allowed ARIA: a list row is current, a grid row has no aria-expanded (its toggle button has)', () => {
    expect(sources['RecordsResults.tsx']).toContain('className="rc-row-item" aria-current=')
    expect(sources['RecordsResults.tsx']).not.toMatch(/className="clickable"[^>]*aria-expanded/)
    expect(css).toContain(".rc-row-item[aria-current='true']")
  })
  it('the viewer\'s scrolling pages can be reached and scrolled with the keyboard', () => {
    expect(sources['ViewerPages.tsx']).toContain('className="vw-canvas" ref={canvasRef} tabIndex={0} role="region" aria-label="Document pages"')
  })
  it('every modal dialog keeps focus inside and gives it back', () => {
    for (const [file, text] of Object.entries(sources)) {
      if (file === 'ui.tsx' || !/aria-modal="true"/.test(text)) continue
      expect(text.includes('useFocusInside(') || text.includes('<Drawer') || text.includes('<Dialog'), file).toBe(true)
    }
    expect(sources['ui.tsx']).toContain("if (e.key !== 'Tab' || !ref.current || e.defaultPrevented) return")
  })
  it('a search sent before the live list loaded closes the list, so it never opens over the results', () => {
    expect(sources['Records.tsx']).toContain('e?.preventDefault(); live.close(); searchEverywhere()')
  })
  it('a done note is a status message, a problem an alert (4.1.3)', () => {
    expect(renderToStaticMarkup(<Callout tone="ok" title="Saved">Done.</Callout>)).toContain('role="status"')
    expect(renderToStaticMarkup(<Callout tone="bad" title="Not saved">No.</Callout>)).toContain('role="alert"')
    expect(renderToStaticMarkup(<Callout title="Note">Text.</Callout>)).not.toMatch(/role=/)
  })
})
