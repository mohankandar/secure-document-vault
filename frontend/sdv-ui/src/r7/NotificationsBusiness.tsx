import { useEffect, useState } from 'react'
import { useStore } from './store'
import { addBusinessRecipient, businessNotifications, businessRecipients, removeBusinessRecipient, saveBusinessNotificationEvent, saveEntityZone } from './liveApi'
import { ActionError, FailureNotice, actionFailed, loadFailed, type Failure } from './CardError'
import { Banner, Callout, Panel, SkeletonRows } from './ui'
import { AddRecipient, RecipientsByRole, SwitchedOff, ZoneForm, isSwitchedOff } from './NotificationParts'
import {
  RECIPIENT_ROLES, allowedFrequencies, channelWords, chatDestinations, entityZoneWords, frequencyName, validDailyAt,
  type BusinessNotifications, type Destination, type EventChange, type EventRow, type Frequency, type Recipient,
} from './notificationWords'
import { afterSave, draftsOf, listProblems, maySave, patchRow, pendingChanges, pendingWords, saveEach, saveWords, type Drafts } from './adminNotificationRules'
import { PRODUCT_NAME } from './brand'

/**
 * Task 0081, rebuilt by task 0116 (SPEC §9, board AdminRules "Notifications"): Admin › Notifications for the current
 * entity. Every event the server lists, with On, How often, By e-mail and the Teams and Slack channels, edited as one list
 * with one Save and Discard; the entity's time zone; who gets e-mail, by role. The server takes one event at a time
 * (PUT …/business/events/{id}): Save sends each changed event and says per event what wasn't saved.
 */

type Loaded = { view: BusinessNotifications; people: Recipient[] }

export function NotificationsBusiness() {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<Failure | null>(null)
  const [off, setOff] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let live = true
    Promise.all([businessNotifications(), businessRecipients()])
      .then(([view, people]) => { if (live) { setData({ view, people }); setError(null); setOff(false) } })
      .catch((e) => { if (!live) return; if (isSwitchedOff(e)) setOff(true); else setError(loadFailed('Notifications did not load', e)) })
    return () => { live = false }
  }, [reload])
  if (off) return <SwitchedOff who="business" />
  if (error) return <FailureNotice failure={error} loadTitle="Notifications didn’t load" onRetry={() => setReload((n) => n + 1)} />
  if (!data) return <section className="v-panel flush"><SkeletonRows rows={6} columns={5} label="Loading notifications" /></section>
  const { view } = data
  const saveZone = async (z: string) => { const next = await saveEntityZone(z); setData((d) => (d ? { ...d, view: next } : d)) }
  return <>
    {!view.channelsConnected && <div role="status"><Banner tone="info" lead="Teams and Slack aren’t connected yet.">IT connects them first; until then messages go by e-mail only.</Banner></div>}
    <EventList rows={view.events} chat={view.channelsConnected ? chatDestinations(view.channels) : null} />
    <div className="adm-two">
      <Panel title="This entity’s time zone" description="Days and times in this entity’s messages and reports.">
        <ZoneForm label="Own time zone" current={entityZoneWords(view.ownZone, view.customerZone)} onSave={saveZone}
          extra={(busy, run) => view.ownZone ? <button type="button" className="v-btn sm" disabled={busy} onClick={() => run('')}>Follow the customer’s</button> : null} />
      </Panel>
      <Panel flush title="Who gets e-mail" description="Messages go to the people on the list of the role an event is for. Requesters are told the outcome of their request when they are on one of the lists.">
        <div className="ntf-lists">
          <RecipientsByRole people={data.people} onRemove={async (r) => { await removeBusinessRecipient(r.recipientId); setData((d) => (d ? { ...d, people: d.people.filter((x) => x.recipientId !== r.recipientId) } : d)) }} />
        </div>
        <div className="ntf-add">
          <AddRecipient roles={RECIPIENT_ROLES} onAdd={async (role, userId, email) => { const r = await addBusinessRecipient(role ?? '', userId, email); setData((d) => (d ? { ...d, people: [...d.people, r] } : d)) }} />
          <small className="faint">The user ID is the one {PRODUCT_NAME} shows for the person, for example in For you.</small>
        </div>
      </Panel>
    </div>
  </>
}

/** The events as one list: drafts kept until Save (each changed event in turn) or Discard. */
function EventList({ rows, chat }: { rows: EventRow[]; chat: Destination[] | null }) {
  const { toast } = useStore()
  const [saved, setSaved] = useState(rows)
  const [drafts, setDrafts] = useState<Drafts>(() => draftsOf(rows))
  const [failures, setFailures] = useState<Record<string, Failure>>({})
  const [busy, setBusy] = useState(false)
  const pending = pendingChanges(saved, drafts)
  const change = (id: string, patch: Partial<EventRow>) => {
    setDrafts((d) => ({ ...d, [id]: patchRow(d[id], patch) }))
    setFailures((f) => { if (!f[id]) return f; const next = { ...f }; delete next[id]; return next })
  }
  const save = async () => {
    if (busy || !maySave(saved, drafts)) return
    setBusy(true); setFailures({})
    const outcome = await saveEach(pending, (id: string, c: EventChange) => saveBusinessNotificationEvent(id, c))
    const next = afterSave(saved, drafts, outcome)
    setSaved(next.saved); setDrafts(next.drafts)
    setFailures(Object.fromEntries(outcome.failed.map((f) => [f.id, actionFailed('Saving a notification setting failed', f.error)])))
    setBusy(false)
    toast(saveWords(outcome))
  }
  const discard = () => { setDrafts(draftsOf(saved)); setFailures({}) }
  return <EventsCard saved={saved} drafts={drafts} chat={chat} busy={busy} failures={failures} onChange={change} onSave={() => void save()} onDiscard={discard} />
}

/** The events card: the table, then the line with Discard and Save changes (the only filled button). */
export function EventsCard({ saved, drafts, chat, busy, failures, onChange, onSave, onDiscard }: { saved: EventRow[]; drafts: Drafts; chat: Destination[] | null; busy: boolean; failures: Record<string, Failure>; onChange: (id: string, patch: Partial<EventRow>) => void; onSave: () => void; onDiscard: () => void }) {
  const pending = pendingChanges(saved, drafts)
  const problems = listProblems(saved, drafts)
  const failed = Object.keys(failures).length
  return <section className="v-panel flush" aria-labelledby="adm-events">
    <header className="adm-head"><h2 id="adm-events">This entity’s events</h2></header>
    {saved.length === 0 ? <p className="muted adm-pad">There are no events here.</p>
      : <table className="v-table ntf-events" aria-label="This entity’s events">
        <thead><tr><th>Event</th><th>On</th><th>How often</th><th>By e-mail</th><th>Teams and Slack</th></tr></thead>
        <tbody>{saved.map((r) => <EventLine key={r.id} row={drafts[r.id] ?? r} chat={chat} busy={busy} changed={pending.some((p) => p.id === r.id)} problem={problems[r.id] ?? null} failure={failures[r.id] ?? null} onChange={(patch) => onChange(r.id, patch)} />)}</tbody>
      </table>}
    {failed > 0 && <div className="adm-pad"><Callout tone="bad" title={`${failed} event${failed === 1 ? '' : 's'} not saved`}>Each one says why below. The other changes are saved.</Callout></div>}
    <footer className="adm-foot">
      <span className="faint grow" role="status">{pendingWords(pending.length)}</span>
      <button type="button" className="v-btn" disabled={busy || pending.length === 0} onClick={onDiscard}>Discard</button>
      <button type="button" className="v-btn primary" disabled={busy || pending.length === 0 || Object.keys(problems).length > 0} onClick={onSave}>{busy ? 'Saving…' : 'Save changes'}</button>
    </footer>
  </section>
}

/** One event. A critical one is always on and goes Immediately or Every hour (notificationWords). */
export function EventLine({ row, chat, busy, changed, problem, failure, onChange }: { row: EventRow; chat: Destination[] | null; busy: boolean; changed: boolean; problem: string | null; failure: Failure | null; onChange: (patch: Partial<EventRow>) => void }) {
  const off = !row.enabled
  return <tr className={changed ? 'adm-changed' : undefined}>
    <td className="lead" data-label="Event">
      <span className="adm-strong">{row.name}</span>{changed && <span className="adm-mark"> · changed</span>}
      {row.critical && <small className="faint ntf-note">Always on: something is down.</small>}
      {row.withIdentifier && <small className="faint ntf-note">E-mail names the record; Teams and Slack don’t.</small>}
      {failure && <ActionError title="The setting wasn’t saved" failure={failure} />}
      {!failure && problem && <small className="ntf-problem">{problem}</small>}
    </td>
    <td data-label="On">
      <label className="v-check"><input type="checkbox" role="switch" aria-label={`On: ${row.name}`} checked={row.enabled} disabled={row.critical || busy} onChange={(e) => onChange({ enabled: e.target.checked })} /><span>{row.enabled ? 'On' : 'Off'}</span></label>
    </td>
    <td data-label="How often">
      <div className="row wrap" style={{ gap: 6 }}>
        <select className="v-select ntf-often" aria-label={`How often: ${row.name}`} value={row.frequency} disabled={off || busy} onChange={(e) => onChange({ frequency: e.target.value as Frequency })}>
          {allowedFrequencies(row.critical).map((f) => <option key={f} value={f}>{frequencyName(f)}</option>)}
        </select>
        {row.frequency === 'ONCE_A_DAY' && <label className="row" style={{ gap: 6 }}><span className="faint">at</span>
          <input className={`v-input ntf-time${validDailyAt(row.dailyAt) ? '' : ' invalid'}`} aria-label={`Time of day: ${row.name}`} placeholder="08:00" maxLength={5} value={row.dailyAt ?? ''} disabled={off || busy} onChange={(e) => onChange({ dailyAt: e.target.value })} /></label>}
      </div>
    </td>
    <td data-label="By e-mail">
      <label className="v-check"><input type="checkbox" aria-label={`By e-mail: ${row.name}`} checked={row.email} disabled={off || busy} onChange={(e) => onChange({ email: e.target.checked })} /><span>E-mail</span></label>
    </td>
    <td data-label="Teams and Slack">
      {!chat || chat.length === 0 ? <span className="faint">None set up</span> : <div className="stack" style={{ gap: 4 }}>
        {chat.map((c) => <label key={c.id} className="v-check"><input type="checkbox" checked={row.channels.includes(c.id)} disabled={off || busy}
          onChange={(e) => onChange({ channels: e.target.checked ? [...row.channels, c.id] : row.channels.filter((x) => x !== c.id) })} /><span>{channelWords(c.channel)}: <span className="mono">{c.id}</span></span></label>)}
      </div>}
    </td>
  </tr>
}
