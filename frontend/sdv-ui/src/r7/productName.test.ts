import { beforeAll, describe, expect, it } from 'vitest'
import ts from 'typescript'
import { PRODUCT_NAME } from './brand'

// Task 0120 item 8 (SPEC §1): the product name comes from brand.ts (PRODUCT_NAME) and is never typed into a UI string.
// Every string, template and JSX text in src/r7 (tests and brand.ts left out) is read with the TypeScript parser, so
// comments don't count. A string that spells the name fails this test; use PRODUCT_NAME instead.

type Dirent = { name: string; isDirectory(): boolean }
type Fs = { readFileSync(path: URL, encoding: 'utf8'): string; readdirSync(path: URL, options: { withFileTypes: true }): Dirent[] }
let fs: Fs
beforeAll(async () => {
  fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs
})

const NAME = new RegExp(`\\b${PRODUCT_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)

/** The UI strings of one source file that spell the product name, as "line: text". */
export function hardCodedNames(fileName: string, text: string): string[] {
  const src = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: string[] = []
  const visit = (n: ts.Node) => {
    const piece = ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) ? n.text
      : n.kind === ts.SyntaxKind.JsxText ? n.getText(src) : null
    if (piece != null && NAME.test(piece)) found.push(`${src.getLineAndCharacterOfPosition(n.getStart(src)).line + 1}: ${piece.trim().slice(0, 80)}`)
    ts.forEachChild(n, visit)
  }
  visit(src)
  return found
}

/** Every non-test .ts and .tsx file under src/r7 except brand.ts, as paths relative to src/r7. */
function uiFiles(dir = new URL('./', import.meta.url), prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory()
    ? uiFiles(new URL(`${e.name}/`, dir), `${prefix}${e.name}/`)
    : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !(prefix === '' && e.name === 'brand.ts') ? [`${prefix}${e.name}`] : [])
}

describe('the product name comes from brand.ts (task 0120 item 8)', () => {
  it('finds the name in strings, templates and JSX text, but not in comments or code names', () => {
    const sample = [
      `// ${PRODUCT_NAME} in a comment`,
      `/* ${PRODUCT_NAME} in a block comment */`,
      `const a = '${PRODUCT_NAME} is down'`,
      `const b = \`\${x} ${PRODUCT_NAME} uses \${y}\``,
      `const c = <p>Ask ${PRODUCT_NAME} support</p>`,
      `const d = <p title="${PRODUCT_NAME} home">\${PRODUCT_NAME} ok</p>`,
      `const e = \`\${PRODUCT_NAME} fine\``,
    ].join('\n')
    expect(hardCodedNames('sample.tsx', sample).map((s) => s.split(':')[0])).toEqual(['3', '4', '5', '6'])
  })
  it('no UI file under src/r7 spells it', () => {
    const files = uiFiles()
    expect(files.length).toBeGreaterThan(50)
    expect(files).toContain('topbar/TopBar.tsx')
    const offenders = files.flatMap((f) => hardCodedNames(f, fs.readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')).map((hit) => `${f}:${hit}`))
    expect(offenders).toEqual([])
  })
})
