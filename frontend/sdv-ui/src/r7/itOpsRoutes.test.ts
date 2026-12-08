// Task 0116: IT's old Problems and Access granted addresses open IT › Status; Operations has Checks and Audit log.
import { describe, expect, it } from 'vitest'
import { AREA_TABS, routeFromPath } from './store'

describe('IT and Operations tabs and old addresses', () => {
  it('IT: Status first, then the board’s tabs', () => {
    expect(AREA_TABS.tenant.map((t) => t.label)).toEqual(['Status', 'Sending systems', 'Storage', 'Sign-in', 'Notifications', 'Audit reports', 'About'])
    expect(routeFromPath('/tenant')).toEqual({ area: 'tenant', tab: 'status' })
  })
  it('the old IT tabs Problems and Access granted open Status', () => {
    expect(routeFromPath('/tenant/problems')).toEqual({ area: 'tenant', tab: 'status' })
    expect(routeFromPath('/tenant/it-look')).toEqual({ area: 'tenant', tab: 'status' })
    expect(routeFromPath('/tenant/integrations')).toEqual({ area: 'tenant', tab: 'integrations' })
    expect(routeFromPath('/tenant/environment')).toEqual({ area: 'tenant', tab: 'about' })
  })
  it('Operations: Checks has its own tab, Audit reads Audit log, old addresses still work', () => {
    expect(AREA_TABS.operations.map((t) => t.label)).toEqual(['Overview', 'Problems', 'Storage', 'Health', 'Checks', 'Audit log', 'About'])
    expect(routeFromPath('/operations/checks')).toEqual({ area: 'operations', tab: 'checks' })
    expect(routeFromPath('/operations/audit')).toEqual({ area: 'operations', tab: 'audit' })
    expect(routeFromPath('/operations/incidents')).toEqual({ area: 'operations', tab: 'problems' })
    expect(routeFromPath('/operations/configuration')).toEqual({ area: 'operations', tab: 'about' })
  })
})
