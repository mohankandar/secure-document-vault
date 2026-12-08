import { useEffect, useState } from 'react'
import { roleApi, type SessionInfo } from '../api'
import { signInSummary } from '../auth'
import { identityOverview, systemInfo, type IdentityOverview } from './liveApi'
import { FailureNotice, loadFailed, type Failure } from './CardError'
import { PRODUCT_NAME } from './brand'
import { SkeletonRows, TechDetails, fmtDateTime } from './ui'
import { Licence } from './Licence'
import { fmtWhen } from './opsWords'

// Task 0012 Part D (change 10): one page for the facts support asks for, replacing IT › Environment and
// Platform operations › Configuration. "Copy details for support" holds no documents and no personal data.

type Info = Awaited<ReturnType<typeof systemInfo>> & { productCode?: string; correlationId?: string | null }

const hostOf = (url: string) => { try { return new URL(url).host } catch { return url } }

/** The sign-in in words. IT can read the connection in use; Platform operations sees only the address. */
function signInWords(identity: IdentityOverview | null): string {
  const s = signInSummary()
  if (s.kind === 'local') return 'Local test sign-in (this computer only)'
  if (identity?.active) return `${identity.active.providerId} (${hostOf(identity.active.issuerUri)})`
  return s.address ? `Through ${hostOf(s.address)}` : 'Your company’s sign-in'
}

export function About({ role }: { role: 'platform' | 'tenantIt' }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [tenant, setTenant] = useState<string | null>(null)
  const [identity, setIdentity] = useState<IdentityOverview | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  useEffect(() => {
    let live = true
    systemInfo(role).then((x) => { if (live) { setInfo(x as Info); setError(null) } }).catch((e) => { if (live) setError(loadFailed('About this installation did not load', e)) })
    roleApi<SessionInfo>('/api/v1/session', role).then((s) => { if (live) setTenant(s.tenantDisplayName) }).catch(() => { if (live) setTenant(null) })
    if (role === 'tenantIt') identityOverview().then((x) => { if (live) setIdentity(x) }).catch(() => { if (live) setIdentity(null) })
    return () => { live = false }
  }, [role, reload])

  if (error) return <FailureNotice failure={error} loadTitle="About this installation didn't load" onRetry={() => setReload((n) => n + 1)} />
  if (!info) return <SkeletonRows rows={2} columns={3} label="Loading about this installation" />
  const facts: [string, string][] = [
    ['Product', `${PRODUCT_NAME} ${info.version}`],
    ['Status', info.status === 'UP' ? 'Working' : 'Not working fully. Platform operations › Health says what is wrong'],
    ['Organization', tenant ?? 'Not known'],
    ['Sign-in', signInWords(identity)],
    // Task 0116 (boards ItAdmin, PlatformOps "About"): whether the database matches this version (checked at start).
    ...(info.databaseSchema ? [['Database', info.databaseSchema.state === 'CURRENT' ? 'Matches this version' : (role === 'platform' ? 'Doesn’t match this version. Health says what to do' : 'Doesn’t match this version. Ask your installer to run the schema step')]] as [string, string][] : []),
    ['Checked', fmtWhen(info.timestamp)],
  ]
  const technical: [string, string][] = [
    ['Active profiles', info.activeProfiles ? info.activeProfiles.join(', ') || 'None' : 'Not shown to your role'],
    ['Build', `${info.productCode ?? 'SDV'} ${info.version} (${info.productName})`],
    ['Correlation ID of this check', info.correlationId ?? '—'],
  ]
  const text = [
    `About this ${PRODUCT_NAME} installation`,
    ...facts.map(([k, v]) => `${k}: ${k === 'Checked' ? fmtDateTime(info.timestamp) : v}`),
    '',
    'Technical details',
    ...technical.map(([k, v]) => `${k}: ${v}`),
  ].join('\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied('yes') } catch { setCopied('no') }
    window.setTimeout(() => setCopied(null), 3000)
  }

  // Canvas: the facts in a three-column card (small capital labels), the copy button with its note on one line,
  // and the technical details folded in their own row.
  return <>
    <section className="v-panel about-facts" aria-label="About this installation">
      <dl aria-label="Installation facts">{facts.map(([k, v]) => <div key={k}><dt className="v-sec">{k}</dt><dd>{k === 'Status' && <span className={info.status === 'UP' ? 'v-dot g' : 'v-dot r'} aria-hidden />}{v}</dd></div>)}</dl>
    </section>
    <div className="about-copy">
      <button type="button" className="v-btn sm" onClick={() => void copy()}>Copy details for support</button>
      <span className="faint">Copies these facts and the technical details below as plain text. No documents or personal data.</span>
      {copied === 'yes' && <span role="status" className="muted">Copied</span>}
      {copied === 'no' && <span role="alert">This browser didn’t allow copying. Select the text under Technical details instead.</span>}
    </div>
    {role === 'tenantIt' && <Licence role="tenantIt" />}
    <TechDetails hint="active profiles, build, correlation ID">
      <dl className="v-kv">{technical.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl>
      <pre className="pr-note" aria-label="Details for support">{text}</pre>
    </TechDetails>
  </>
}
