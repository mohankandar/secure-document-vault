import { useEffect, useState } from 'react'
import { useStore } from './store'
import type { Capability } from './model'
import { ActionError, LoadErrorCard, toFailure, type Failure } from './CardError'
import { Badge, SkeletonRows, Switch } from './ui'
import { getRolePolicy, saveRolePolicy, type RolePolicy } from './liveApi'
import { PEOPLE_ROLES, ROLE_ACTIONS, ROLE_COLUMNS, policyChanged, type RoleMatrix } from './adminRules'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0116 (SPEC §9, board AdminRules "Roles and permissions"): the roles Vero knows (task 0008's People & roles, now
 * on this page) with how a person gets one, and what each business role may do (GET and PUT
 * /api/v1/admin/role-capabilities). Saving needs CONFIGURE_ROLE_PERMISSIONS; a switch the server doesn't list as
 * configurable stays as it is.
 */
export function AdminRoles() {
  const { can, toast } = useStore()
  const [policy, setPolicy] = useState<RolePolicy | null>(null)
  const [draft, setDraft] = useState<RoleMatrix>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadFailure, setLoadFailure] = useState<Failure | null>(null)
  const [saveFailure, setSaveFailure] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true); setLoadFailure(null)
    getRolePolicy().then((p) => { if (active) { setPolicy(p); setDraft(p.roles) } })
      .catch((e) => { if (active) setLoadFailure(toFailure('Roles & permissions did not load', e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reload])
  const editable = can('CONFIGURE_ROLE_PERMISSIONS')
  const dirty = policy !== null && policyChanged(draft, policy.roles)
  const save = async () => {
    if (saving || !editable) return
    setSaving(true); setSaveFailure(null)
    try { const result = await saveRolePolicy(draft); setPolicy(result); setDraft(result.roles); toast({ tone: 'ok', title: 'Permissions saved' }) }
    catch (e) { setSaveFailure(toFailure('Saving roles & permissions failed', e)) }
    finally { setSaving(false) }
  }
  return <>
    <RoleTable />
    {loading && !policy && <section className="v-panel flush"><SkeletonRows rows={6} columns={3} label="Loading roles and permissions" /></section>}
    {loadFailure && <LoadErrorCard title="Roles & permissions didn't load" failure={loadFailure} onRetry={() => setReload((n) => n + 1)} />}
    {saveFailure && <ActionError title="The changes weren't saved" failure={saveFailure} />}
    {policy && <PermissionTable draft={draft} configurable={policy.configurableCapabilities} editable={editable} saving={saving} dirty={dirty}
      onToggle={(code, c, on) => setDraft((d) => ({ ...d, [code]: { ...d[code], [c]: on } }))} onUndo={() => setDraft(policy.roles)} onSave={() => void save()} />}
  </>
}

/** The roles, what each is for, its name in the sign-in system, and how a person gets one. */
export function RoleTable() {
  return <section className="v-panel flush" aria-label="Roles">
    <table className="v-table" aria-label="Roles"><thead><tr><th>Role</th><th>What it is for</th><th>Name in your sign-in system</th><th>Can change in {PRODUCT_NAME}</th></tr></thead>
      <tbody>{PEOPLE_ROLES.map((r) => <tr key={r.claim}>
        <td className="lead" data-label="Role"><b className="adm-strong">{r.name}</b></td>
        <td data-label="What it is for">{r.purpose}</td>
        <td data-label="Name in your sign-in system"><span className="mono">{r.claim}</span></td>
        <td data-label={`Can change in ${PRODUCT_NAME}`} className={r.changeable ? undefined : 'faint'}>{r.changeable ? 'Yes' : 'No'}</td>
      </tr>)}</tbody>
    </table>
    <p className="adm-note"><b>To give someone a role,</b> add them to the group with that name in your sign-in system. {PRODUCT_NAME} never stores passwords and keeps no list of people, so there is nothing to add here. Platform operations is your service provider’s role and is not listed.</p>
  </section>
}

/** What each business role may do: always-on rows, switches, "Cannot be undone", Undo changes and Save changes. */
export function PermissionTable({ draft, configurable, editable, saving, dirty, onToggle, onUndo, onSave }: { draft: RoleMatrix; configurable: string[]; editable: boolean; saving: boolean; dirty: boolean; onToggle: (code: string, c: Capability, on: boolean) => void; onUndo: () => void; onSave: () => void }) {
  return <section className="v-panel flush" aria-labelledby="adm-may-do">
    <header className="adm-head"><h2 id="adm-may-do">What each role may do</h2></header>
    <table className="v-table" aria-label="What each role may do"><thead><tr><th>Action</th>{ROLE_COLUMNS.map((c) => <th key={c.code}>{c.name}</th>)}</tr></thead>
      <tbody>{ROLE_ACTIONS.map((a) => <tr key={a.label}>
        <td className="lead" data-label="Action">{a.label}{a.permanent && <> <Badge tone="bad">Cannot be undone</Badge></>}</td>
        {ROLE_COLUMNS.map((col) => <td key={col.code} data-label={col.name}>{!a.capability ? <span className="faint">Always on</span>
          : <Switch label={`${col.name}: ${a.label}`} checked={!!draft[col.code]?.[a.capability]} onChange={(on) => onToggle(col.code, a.capability!, on)} disabled={!editable || saving || !configurable.includes(a.capability)} />}</td>)}
      </tr>)}</tbody>
    </table>
    <footer className="adm-foot">
      {!editable && <span className="faint grow">Only a Business admin who may configure roles changes these.</span>}
      <span className="grow" />
      <button type="button" className="v-btn" onClick={onUndo} disabled={!dirty || saving}>Undo changes</button>
      <button type="button" className="v-btn primary" disabled={!dirty || saving || !editable} onClick={onSave}>{saving ? 'Saving…' : 'Save changes'}</button>
    </footer>
  </section>
}
