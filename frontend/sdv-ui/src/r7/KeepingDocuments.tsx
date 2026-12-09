import { useEffect, useState } from 'react'
import { useStore } from './store'
import { FailureNotice, actionFailed, loadFailed, type Failure } from './CardError'
import { Badge, Callout, FoldGroup, SkeletonRows, fmtDate } from './ui'
import { activateRetentionPolicy, activeHolds, getRetentionPolicy, type RetentionPolicyOverview } from './liveApi'
import { ApiRequestError } from '../api'
import { KEEP_WHY_MAX, MAX_KEEP_DAYS, byInstallation, fromDays, keepDays, keepPeriodHint, keepPeriodValid, keepReady, ruleWords, setByWords, type PeriodUnit } from './adminRules'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0009 Part A (finding 21): the keeping rule in words (the rules are in adminRules.ts). Task 0116 (SPEC §9, board
 * AdminRules "Keeping documents"): the rule in use as facts, the new rule as a form on the page, earlier rules folded.
 * A new rule is read again before it starts, to catch a change by someone else (also the server's SDV-RET-004).
 */
export function KeepingDocuments() {
  const { can, toast, navigate } = useStore()
  // Task 0030 (item 5): how many documents are on legal hold; task 0118: the server's real count (`total`).
  const [held, setHeld] = useState<number | null>(null)
  useEffect(() => {
    if (!can('MANAGE_LEGAL_HOLD')) return
    let active = true
    activeHolds().then((h) => { if (active) setHeld(h.total) }).catch(() => { if (active) setHeld(null) })
    return () => { active = false }
  }, [can])
  const [policy, setPolicy] = useState<RetentionPolicyOverview | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [stale, setStale] = useState(false)
  const [saving, setSaving] = useState(false)
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<PeriodUnit>('years')
  const [why, setWhy] = useState('')
  const [approved, setApproved] = useState(false)
  /** The form starts from the rule in use. */
  const resetForm = (p: RetentionPolicyOverview) => {
    const current = p.indefinite || p.defaultRetentionDays == null ? null : fromDays(p.defaultRetentionDays)
    setUnit(current ? current.unit : 'forever'); setAmount(current ? String(current.amount) : '')
    setWhy(''); setApproved(false)
  }
  useEffect(() => {
    let active = true
    getRetentionPolicy().then((p) => { if (active) { setPolicy(p); setError(null); setStale(false); resetForm(p) } })
      .catch((e) => { if (active) setError(loadFailed('Keeping documents did not load', e)) })
    return () => { active = false }
  }, [reload])

  const editable = can('CONFIGURE_RETENTION')
  const ready = keepReady(amount, unit, why, approved) && !saving && editable
  const activate = async () => {
    if (!policy || !ready) return
    setSaving(true); setError(null); setStale(false)
    try {
      const current = await getRetentionPolicy()
      if (current.policyVersionId !== policy.policyVersionId) { setStale(true); return }
      const days = keepDays(amount, unit)
      const name = ruleWords(days, unit === 'forever')
      const updated = await activateRetentionPolicy(name, why.trim(), days, policy.version)
      setPolicy(updated); resetForm(updated)
      toast({ title: 'New rule in use', detail: `${name}. Documents already stored keep the rule they arrived with.` })
    } catch (e) {
      // Task 0107 (#26): the server refuses a rule started from an older version (SDV-RET-004).
      if (e instanceof ApiRequestError && e.code === 'SDV-RET-004') setStale(true)
      else setError(actionFailed('Starting a new keeping rule failed', e))
    }
    finally { setSaving(false) }
  }

  if (!policy && !error) return <section className="v-panel flush"><SkeletonRows rows={4} columns={4} label={`Reading how long ${PRODUCT_NAME} keeps documents`} /></section>
  const earlier = policy?.history.filter((h) => h.effectiveUntil) ?? []
  return <>
    {error && <FailureNotice failure={error} loadTitle="Keeping documents didn't load" actionTitle="The new rule wasn't started" onRetry={() => setReload((x) => x + 1)} />}
    {stale && <Callout tone="warn" title="The rule changed while you were editing">Someone else started a new rule. Reload the page, then make your change again.</Callout>}
    {policy && <>
      <section className="v-panel adm-facts" aria-label="Rule in use">
        <div><span className="faint">In use</span><b className="adm-big">{ruleWords(policy.defaultRetentionDays, policy.indefinite)}</b><small className="faint">Counted from the day each document arrives.</small></div>
        <div><span className="faint">Set by</span><span>{byInstallation(policy.createdBy) ? 'Set at installation' : `${policy.createdByDisplayName?.trim() || 'A Business admin'} · ${fmtDate(policy.effectiveFrom)}`}</span></div>
        <div><span className="faint">Why this changed</span><span>{policy.description && !byInstallation(policy.createdBy) ? policy.description : '—'}</span></div>
        {held != null && <div><span className="faint">On legal hold</span><span><button type="button" className="v-link" onClick={() => navigate('governance', 'holds')}>{held} document{held === 1 ? '' : 's'}</button>{held > 0 ? ' are never deleted while held.' : ''}</span></div>}
      </section>

      <section className="v-panel adm-form" aria-labelledby="keep-new-h">
        <h2 id="keep-new-h" className="adm-card-h">Changing the rule</h2>
        <fieldset className="v-field adm-period">
          <legend>Keep new documents for</legend>
          <div className="row wrap" style={{ gap: 8 }}>
            {unit !== 'forever' && <input className={`v-input${amount === '' || keepPeriodValid(amount, unit) ? '' : ' invalid'}`} inputMode="numeric" aria-label="How many" value={amount} style={{ width: 96 }} disabled={!editable || saving}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />}
            <select className="v-select adm-auto" aria-label="Unit" value={unit} disabled={!editable || saving} onChange={(e) => setUnit(e.target.value as PeriodUnit)}>
              <option value="years">years</option><option value="months">months</option><option value="days">days</option><option value="forever">Forever</option>
            </select>
          </div>
          <small className={keepPeriodValid(amount, unit) || amount === '' ? 'faint' : 'bad'}>{keepPeriodHint(amount, unit)}</small>
        </fieldset>
        <label className="v-field"><span>Why this changed</span>
          <textarea className="v-textarea" value={why} maxLength={KEEP_WHY_MAX} required disabled={!editable || saving} onChange={(e) => setWhy(e.target.value)} placeholder="For example: records schedule approved by Legal on 12 Nov" />
        </label>
        <p className="faint adm-small">Applies only to documents received from now on (at most {MAX_KEEP_DAYS.toLocaleString('en-GB')} days). Documents already stored keep the rule they arrived with.</p>
        <h3 className="adm-sub">When time is up</h3>
        {/* The last cleanup run is in Platform operations' retention status, which a Business admin cannot read. */}
        <p className="faint adm-small">{PRODUCT_NAME} deletes the document for good and records it in the audit. A daily cleanup does this.</p>
        <label className="v-check"><input type="checkbox" checked={approved} disabled={!editable || saving} onChange={(e) => setApproved(e.target.checked)} /><span>This change has been approved</span></label>
        <div className="adm-actions">
          {!editable && <span className="faint grow">Only a Business admin who may configure keeping rules changes it.</span>}
          <button type="button" className="v-btn" disabled={saving} onClick={() => resetForm(policy)}>Cancel</button>
          <button type="button" className="v-btn primary" disabled={!ready} onClick={() => void activate()}>{saving ? 'Starting…' : 'Start new rule'}</button>
        </div>
      </section>

      <FoldGroup title="Earlier rules" count={earlier.length} defaultOpen={false}>
        {earlier.length === 0 ? <p className="muted adm-pad">No earlier rule: this is the first.</p> :
          <table className="v-table" aria-label="Earlier rules"><thead><tr><th>Rule</th><th>In use</th><th>Set by</th><th>Why</th></tr></thead>
            <tbody>{earlier.map((h) => <tr key={h.policyVersionId}>
              <td className="lead" data-label="Rule"><span className="row" style={{ gap: 8 }}><strong>{ruleWords(h.defaultRetentionDays, h.indefinite)}</strong>{!h.effectiveUntil && <Badge tone="ok">In use</Badge>}</span></td>
              <td data-label="In use">{h.effectiveUntil ? `${fmtDate(h.effectiveFrom)} – ${fmtDate(h.effectiveUntil)}` : `Since ${fmtDate(h.effectiveFrom)}`}</td>
              <td data-label="Set by">{setByWords(h)}</td>
              <td data-label="Why">{byInstallation(h.createdBy) || !h.description ? <span className="faint">—</span> : h.description}</td>
            </tr>)}</tbody>
          </table>}
      </FoldGroup>
    </>}
  </>
}
