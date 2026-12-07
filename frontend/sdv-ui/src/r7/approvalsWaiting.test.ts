// Task 0108: the waiting count takes the release requests' total from the server, not the rows of one page.
import { describe, expect, it } from 'vitest'
import { waitingWithReleases } from './Approvals'
import type { IncidentReleaseRequest, PendingList } from './liveApi'

const release = (requestedAt: string) => ({ requestId: requestedAt, requestedAt } as unknown as IncidentReleaseRequest)
const none: PendingList = { groups: [], requestCount: 3, pendingExpiryDays: 7 }

describe('waiting with release requests (task 0108)', () => {
  it('adds the total waiting, not the page length', () => {
    const page = { items: [release('2026-12-01T09:00:00Z')], next: 'x', total: 120 }
    expect(waitingWithReleases(none, page).count).toBe(123)
  })
  it('counts nothing when the release requests did not load', () => {
    expect(waitingWithReleases(none, null)).toEqual({ count: 3, oldest: null })
  })
})
