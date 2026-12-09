// Task 0131 (#41): a download is saved under the name the server gave it in Content-Disposition.
import { describe, expect, it } from 'vitest'
import { filenameFrom } from './api'

describe('filenameFrom', () => {
  it('reads the server\'s name, quoted or not', () => {
    expect(filenameFrom('attachment; filename="vero-usage-2026-09-to-2026-11.json"')).toBe('vero-usage-2026-09-to-2026-11.json')
    expect(filenameFrom('attachment; filename=audit.csv')).toBe('audit.csv')
  })
  it('gives null for no header or a name with other characters (never a path)', () => {
    expect(filenameFrom(null)).toBeNull()
    expect(filenameFrom('attachment')).toBeNull()
    expect(filenameFrom('attachment; filename="../x/y.json"')).toBeNull()
  })
})
