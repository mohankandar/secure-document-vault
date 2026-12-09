import { changeOf, draftProblem, hasChange, type EventChange, type EventRow, type Frequency } from './notificationWords'

/**
 * Task 0116 (SPEC §9, board AdminRules "Notifications"): the Business admin's events are edited as one list with one
 * Save and Discard. The server still takes one event at a time (PUT …/business/events/{id}), so Save sends each changed
 * event in turn and says per event what wasn't saved. Every rule of a row is notificationWords' (draftProblem, changeOf).
 */

export type Drafts = Record<string, EventRow>

/** The drafts as stored: one per event. */
export const draftsOf = (rows: EventRow[]): Drafts => Object.fromEntries(rows.map((r) => [r.id, r]))

/** A row with one thing changed. Choosing Once a day starts at 08:00 unless a time was given before. */
export function patchRow(row: EventRow, patch: Partial<EventRow>): EventRow {
  const next = { ...row, ...patch }
  if (patch.frequency === 'ONCE_A_DAY') next.dailyAt = row.dailyAt ?? '08:00'
  return next
}
export const withFrequency = (row: EventRow, f: Frequency) => patchRow(row, { frequency: f })

/** Each event whose draft differs from what is stored, in the list's order, with only what changed. */
export function pendingChanges(saved: EventRow[], drafts: Drafts): { id: string; name: string; change: EventChange }[] {
  const out: { id: string; name: string; change: EventChange }[] = []
  for (const row of saved) {
    const d = drafts[row.id]
    if (!d) continue
    const change = changeOf(row, d)
    if (hasChange(change)) out.push({ id: row.id, name: row.name, change })
  }
  return out
}

/** Why a changed row can't be saved yet, by event; a row that isn't changed is never in the way. */
export function listProblems(saved: EventRow[], drafts: Drafts): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of saved) {
    const d = drafts[row.id]
    if (!d || !hasChange(changeOf(row, d))) continue
    const p = draftProblem(d)
    if (p) out[row.id] = p
  }
  return out
}

/** Save is offered when something changed and nothing changed is wrong. */
export const maySave = (saved: EventRow[], drafts: Drafts) => pendingChanges(saved, drafts).length > 0 && Object.keys(listProblems(saved, drafts)).length === 0

export type SaveOutcome = { saved: EventRow[]; failed: { id: string; name: string; error: unknown }[] }

/** Sends the changes one by one, in order; a refusal doesn't stop the others. */
export async function saveEach(changes: { id: string; name: string; change: EventChange }[], put: (id: string, change: EventChange) => Promise<EventRow>): Promise<SaveOutcome> {
  const out: SaveOutcome = { saved: [], failed: [] }
  for (const c of changes) {
    try { out.saved.push(await put(c.id, c.change)) } catch (error) { out.failed.push({ id: c.id, name: c.name, error }) }
  }
  return out
}

/**
 * After Save: the stored rows take what the server answered; a saved row's draft becomes what is stored, a row that
 * wasn't saved keeps its draft so the person can see and fix it.
 */
export function afterSave(saved: EventRow[], drafts: Drafts, outcome: SaveOutcome): { saved: EventRow[]; drafts: Drafts } {
  const stored = new Map(outcome.saved.map((r) => [r.id, r]))
  const rows = saved.map((r) => stored.get(r.id) ?? r)
  const next: Drafts = { ...drafts }
  for (const r of outcome.saved) next[r.id] = r
  return { saved: rows, drafts: next }
}

/** The toast or callout after Save. */
export function saveWords(outcome: Pick<SaveOutcome, 'saved' | 'failed'>): { tone: 'ok' | 'bad'; title: string; detail?: string } {
  const ok = outcome.saved.length
  const bad = outcome.failed.length
  const events = (n: number) => `${n} event${n === 1 ? '' : 's'}`
  if (!bad) return { tone: 'ok', title: 'Notifications saved', detail: `${events(ok)} changed.` }
  return { tone: 'bad', title: ok ? `${events(ok)} saved, ${bad} not saved` : `${bad === 1 ? 'The change wasn’t' : 'The changes weren’t'} saved`, detail: `Not saved: ${outcome.failed.map((f) => f.name).join(', ')}. See each event below.` }
}

/** "2 events changed, not saved yet", or the board's line when nothing is waiting. */
export function pendingWords(count: number): string {
  return count === 0 ? 'Changes are kept until you save; one Save for the whole list.' : `${count} event${count === 1 ? '' : 's'} changed, not saved yet.`
}
