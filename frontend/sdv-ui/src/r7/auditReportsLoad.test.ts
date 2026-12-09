// Task 0131 (#35): the audit report register is asked for only by someone who may generate reports.
import { describe, expect, it, vi } from 'vitest'
import { loadIfAllowed } from './AuditReports'

describe('loadIfAllowed', () => {
  it('sends nothing for someone without the capability (no refused, audited request)', () => {
    const load = vi.fn(() => Promise.resolve([]))
    expect(loadIfAllowed(false, load)).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })
  it('loads for someone with it', async () => {
    const load = vi.fn(() => Promise.resolve(['r1']))
    await expect(loadIfAllowed(true, load)).resolves.toEqual(['r1'])
    expect(load).toHaveBeenCalledOnce()
  })
})
