import { useEffect, useState } from 'react'
import { Integrations } from './Integrations'
import { NotificationsIt } from './NotificationsIt'
import { Storage } from './Storage'
import { SignIn } from './SignIn'
import { About } from './About'
import { AuditReports } from './AuditReports'
import { ItStatus } from './ItStatus'
import { liveStorage } from './liveApi'
import { AREA_TABS, useStore } from './store'
import { AreaFrame } from './Governance'
import { volumeNeedsAttention } from './opsWords'
import { PRODUCT_NAME } from './brand'

// Task 0116 item 3 (SPEC §9, boards ItAdmin, IpadV2 "IT admin"): the IT area. Tabs Status, Sending systems, Storage,
// Sign-in, Notifications, Audit reports, About. Status holds the old tabs Problems and Access granted.

const LEDE: Record<string, string> = {
  status: `How ${PRODUCT_NAME} is doing for your entity, what needs a look, and who has access for a short time.`,
  storage: `Where ${PRODUCT_NAME} keeps your encrypted documents.`,
  authentication: 'The sign-in your people use. It is set during installation.',
  integrations: `The systems that send documents to ${PRODUCT_NAME}, and what they send.`,
  notifications: `Where ${PRODUCT_NAME} sends its messages, which technical events go, and who gets them.`,
  'audit-report': `A sealed copy of the audit for a period, to hand to an auditor. Nobody can change what ${PRODUCT_NAME} recorded.`,
  about: 'The facts support will ask for.',
}

export function TenantAdmin() {
  const { route } = useStore()
  const tab = AREA_TABS.tenant.find((t) => t.id === route.tab) ?? AREA_TABS.tenant[0]
  // The Storage tab is marked only for unexpected states; a volume set offline or read only on purpose doesn't count.
  const [storageAttention, setStorageAttention] = useState(false)
  useEffect(() => {
    let live = true
    liveStorage().then((items) => { if (live) setStorageAttention(items.some(volumeNeedsAttention)) }).catch(() => { if (live) setStorageAttention(false) })
    return () => { live = false }
  }, [route.tab])
  return (
    <AreaFrame crumbs={['IT', tab.label]} title={tab.id === 'about' ? 'About this installation' : tab.label} lede={LEDE[tab.id]} attention={storageAttention ? ['storage'] : []}>
      <div className="it-area">
        {tab.id === 'status' && <ItStatus />}
        {tab.id === 'integrations' && <Integrations />}
        {tab.id === 'storage' && <Storage />}
        {tab.id === 'authentication' && <SignIn />}
        {tab.id === 'notifications' && <NotificationsIt />}
        {tab.id === 'audit-report' && <AuditReports />}
        {tab.id === 'about' && <About role="tenantIt" />}
      </div>
    </AreaFrame>
  )
}
