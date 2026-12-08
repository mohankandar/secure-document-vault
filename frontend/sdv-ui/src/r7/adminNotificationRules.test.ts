// Task 0116: Admin › Notifications, one Save for the list (adminNotificationRules.ts).
import { describe, expect, it } from 'vitest'
import type { EventRow } from './notificationWords'
import { afterSave, draftsOf, listProblems, maySave, patchRow, pendingChanges, pendingWords, saveEach, saveWords } from './adminNotificationRules'

const row = (id: string, o: Partial<EventRow> = {}): EventRow => ({ id, name: 'Event ' + id, critical: false, continuous: false, enabled: true, frequency: 'IMMEDIATELY', dailyAt: null, email: true, channels: [], withIdentifier: false, ...o })

describe('the list’s changes', () => {
  const saved = [row('a'), row('b'), row('c')]
  it('finds only the events that changed, with only what changed, in the list’s order', () => {
    const d = draftsOf(saved)
    expect(pendingChanges(saved, d)).toEqual([])
    d.c = patchRow(d.c, { email: false })
    d.a = patchRow(d.a, { frequency: 'EVERY_4_HOURS' })
    expect(pendingChanges(saved, d)).toEqual([
      { id: 'a', name: 'Event a', change: { frequency: 'EVERY_4_HOURS' } },
      { id: 'c', name: 'Event c', change: { email: false } },
    ])
  })
  it('starts Once a day at 08:00 and sends the time with it', () => {
    const d = draftsOf(saved)
    d.b = patchRow(d.b, { frequency: 'ONCE_A_DAY' })
    expect(d.b.dailyAt).toBe('08:00')
    expect(pendingChanges(saved, d)[0].change).toEqual({ frequency: 'ONCE_A_DAY', dailyAt: '08:00' })
  })
  it('won’t save while a changed event is wrong, and says why for that event', () => {
    const d = draftsOf(saved)
    d.a = patchRow(d.a, { frequency: 'ONCE_A_DAY' })
    d.a = patchRow(d.a, { dailyAt: '8 o’clock' })
    expect(listProblems(saved, d)).toEqual({ a: 'Give the time as HH:mm, for example 08:00.' })
    expect(maySave(saved, d)).toBe(false)
    d.a = patchRow(d.a, { dailyAt: '07:30' })
    expect(maySave(saved, d)).toBe(true)
  })
  it('keeps a critical event on and to Immediately or Every hour', () => {
    const crit = [row('x', { critical: true })]
    const d = draftsOf(crit)
    d.x = patchRow(d.x, { frequency: 'ONCE_A_DAY' })
    expect(listProblems(crit, d).x).toBe('Choose Immediately or Every hour.')
    // On/Off is never sent for a critical event.
    const e = draftsOf(crit); e.x = patchRow(e.x, { enabled: false })
    expect(pendingChanges(crit, e)).toEqual([])
  })
  it('says what is waiting', () => {
    expect(pendingWords(0)).toBe('Changes are kept until you save; one Save for the whole list.')
    expect(pendingWords(2)).toBe('2 events changed, not saved yet.')
  })
})

describe('Save', () => {
  it('sends each changed event once, in order, and goes on after a refusal', async () => {
    const sent: string[] = []
    const outcome = await saveEach(
      [{ id: 'a', name: 'Event a', change: { email: false } }, { id: 'b', name: 'Event b', change: { email: false } }, { id: 'c', name: 'Event c', change: { enabled: false } }],
      async (id, change) => { sent.push(id); if (id === 'b') throw new Error('refused'); return row(id, change as Partial<EventRow>) },
    )
    expect(sent).toEqual(['a', 'b', 'c'])
    expect(outcome.saved.map((r) => r.id)).toEqual(['a', 'c'])
    expect(outcome.failed.map((f) => f.id)).toEqual(['b'])
    expect(saveWords(outcome)).toEqual({ tone: 'bad', title: '2 events saved, 1 not saved', detail: 'Not saved: Event b. See each event below.' })
  })
  it('stores what the server answered and keeps the draft of an event not saved', () => {
    const saved = [row('a'), row('b')]
    const drafts = { a: row('a', { email: false }), b: row('b', { email: false }) }
    const next = afterSave(saved, drafts, { saved: [row('a', { email: false })], failed: [{ id: 'b', name: 'Event b', error: new Error('x') }] })
    expect(next.saved[0].email).toBe(false)
    expect(next.saved[1].email).toBe(true)
    expect(next.drafts.b.email).toBe(false)
    expect(pendingChanges(next.saved, next.drafts).map((p) => p.id)).toEqual(['b'])
  })
  it('says all saved, or none', () => {
    expect(saveWords({ saved: [row('a')], failed: [] })).toEqual({ tone: 'ok', title: 'Notifications saved', detail: '1 event changed.' })
    expect(saveWords({ saved: [], failed: [{ id: 'a', name: 'Event a', error: null }] }).title).toBe('The change wasn’t saved')
  })
})
