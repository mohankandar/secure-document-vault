import { describe, expect, it } from 'vitest'
import { routeFromPath } from './store'

describe('a link’s path becomes the route (task 0081)', () => {
  it('takes a known area with its tab, or the area’s first tab', () => {
    // Task 0114: Approvals moved to For you; the server's "Approval waiting" links still name /governance/approvals.
    expect(routeFromPath('/governance/approvals')).toEqual({ area: 'foryou', tab: 'inbox' })
    expect(routeFromPath('/foryou')).toEqual({ area: 'foryou', tab: 'inbox' })
    expect(routeFromPath('/governance/notifications/')).toEqual({ area: 'governance', tab: 'notifications' })
    expect(routeFromPath('/tenant/notifications')).toEqual({ area: 'tenant', tab: 'notifications' })
    // Task 0116: Admin opens on its first page, Roles and permissions.
    expect(routeFromPath('/governance')).toEqual({ area: 'governance', tab: 'roles' })
    expect(routeFromPath('/quarantine/incidents')).toEqual({ area: 'quarantine', tab: 'incidents' })
  })
  it('a known area with a tab it doesn’t have opens the area, as an address does', () => {
    expect(routeFromPath('/governance/nothing')).toEqual({ area: 'governance', tab: 'roles' })
  })
  it('keeps every old Admin address working (task 0116)', () => {
    // People & roles joined Roles and permissions; Approvals are in For you (task 0114).
    expect(routeFromPath('/governance/access')).toEqual({ area: 'governance', tab: 'roles' })
    expect(routeFromPath('/governance/approvals')).toEqual({ area: 'foryou', tab: 'inbox' })
    for (const tab of ['roles', 'notifications', 'metadata', 'retention', 'holds', 'restrictions', 'reports', 'audit-report', 'licence', 'decisions']) {
      expect(routeFromPath('/governance/' + tab)).toEqual({ area: 'governance', tab })
    }
  })
  it('anything else is no route', () => {
    expect(routeFromPath('/')).toBeNull()
    expect(routeFromPath('')).toBeNull()
    expect(routeFromPath('/index.html')).toBeNull()
    expect(routeFromPath('/api/v1/session')).toBeNull()
    expect(routeFromPath('/unknown/approvals')).toBeNull()
    expect(routeFromPath('/governance/approvals/extra')).toBeNull()
    expect(routeFromPath('/constructor')).toBeNull()
    expect(routeFromPath('/toString/x')).toBeNull()
    expect(routeFromPath('governance/approvals')).toBeNull()
  })
})
