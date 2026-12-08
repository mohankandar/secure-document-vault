import { type ReactNode } from 'react'
import { KeepingDocuments } from './KeepingDocuments'
import { AREA_TABS, useStore } from './store'
import { GroupTabs, PageHead, Tabs, groupFor, type AreaGroup } from './ui'
import { ADMIN_GROUPS, ADMIN_LEDE } from './adminRules'
import { AdminRoles } from './AdminRoles'
import { AdminDecisions } from './AdminDecisions'
import { SearchFields } from './SearchFields'
import { LegalHolds } from './LegalHolds'
import { Restrictions } from './Restrictions'
import { Licence } from './Licence'
import { NotificationsBusiness } from './NotificationsBusiness'
import { Reports } from './Reports'
import { AuditReports } from './AuditReports'

export function AreaFrame({ crumbs, title, lede, actions, children, attention = [], counts = {}, sub, groups }: { crumbs: string[]; title: string; lede: ReactNode; actions?: ReactNode; children: ReactNode; attention?: string[]; /** task 0030: a count pill per tab id */ counts?: Record<string, { count: number; label: string }>; sub?: ReactNode; /** task 0111: group tabs above the page tabs (admin areas; the groups come in 0116) */ groups?: AreaGroup[] }) {
  const { route, navigate } = useStore()
  const group = groups && groups.length > 0 ? groupFor(groups, route.tab) : undefined
  const pages = AREA_TABS[route.area].filter((t) => !group || group.tabs.includes(t.id))
  return (
    <div className="v-page">
      {/* The canvas names the area only above the title; the tab is the title. */}
      <PageHead crumbs={crumbs.slice(0, 1)} title={title} lede={lede} actions={actions} sub={sub} />
      {groups && group && <GroupTabs label={`${crumbs[0]} groups`} value={group.id} onChange={(id) => { const g = groups.find((x) => x.id === id); if (g?.tabs[0]) navigate(route.area, g.tabs[0]) }} groups={groups} />}
      <Tabs label={`${crumbs[0]} sections`} value={route.tab} onChange={(t) => navigate(route.area, t)} tabs={pages.map((t) => ({ ...t, attention: attention.includes(t.id), count: counts[t.id]?.count, countLabel: counts[t.id]?.label }))} />
      <div className="v-body">{children}</div>
    </div>
  )
}

/**
 * Task 0116 (SPEC §9, boards AdminRules, AdminOversight, IpadV2): the Business admin's area Admin. Group tabs Access ·
 * Records rules · Oversight above each group's page tabs (adminRules.ts ADMIN_GROUPS). Approvals are in For you (task
 * 0114); People & roles is part of Roles and permissions (the old address opens it, store.tsx toRoute).
 */
export function Governance() {
  const { route } = useStore()
  const tab = AREA_TABS.governance.find((t) => t.id === route.tab) ?? AREA_TABS.governance[0]
  return (
    <AreaFrame crumbs={['Admin', tab.label]} title={tab.label} lede={ADMIN_LEDE[tab.id]} groups={ADMIN_GROUPS}>
      <div className="adm">
        {tab.id === 'roles' && <AdminRoles />}
        {tab.id === 'notifications' && <NotificationsBusiness />}
        {tab.id === 'metadata' && <SearchFields />}
        {tab.id === 'retention' && <KeepingDocuments />}
        {tab.id === 'holds' && <LegalHolds />}
        {tab.id === 'restrictions' && <Restrictions />}
        {tab.id === 'decisions' && <AdminDecisions />}
        {tab.id === 'reports' && <Reports />}
        {tab.id === 'audit-report' && <AuditReports />}
        {tab.id === 'licence' && <Licence role="businessAdmin" />}
      </div>
    </AreaFrame>
  )
}
