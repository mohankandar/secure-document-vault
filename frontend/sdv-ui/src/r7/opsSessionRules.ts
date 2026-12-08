// Task 0116 item 5 (SPEC §9; docs/product/ROLES-AND-ACCESS.md section 6 "support session"; server task 0110b,
// SupportSessionService). The customer's IT admin lets Platform operations support into this entity for at most
// 4 hours, with a reason; any IT admin of the entity ends it early; it ends by itself. Platform operations reads
// whether one is open, until when, who granted it and (task 0118, Q-14 B) why, and may end it early itself (never
// start or extend one). The server checks every rule again (SDV-SUP-001 to -003).

/** A session as IT lists it (SupportSessionService.SessionView). */
export type SupportSession = {
  sessionId: string; grantedBy: string; grantedByName: string | null; reason: string; startedAt: string; expiresAt: string
  endedAt: string | null; endedBy: string | null; endedByName: string | null; endReason: string | null; open: boolean
}
/** What Platform operations sees (SupportSessionService.Status): the granter's name and, task 0118, the reason. */
export type SupportSessionStatus = { open: boolean; sessionId: string | null; expiresAt: string | null; grantedByName: string | null; reason?: string | null }

/** The server's limits (SupportSessionService.MAX_MINUTES; SDV-SUP-001): 1 to 240 minutes, a reason of 3 to 500. */
export const SESSION_MAX_MINUTES = 240
export const SESSION_REASON_MIN = 3
export const SESSION_REASON_MAX = 500
/** The lengths offered (all within 1–240 minutes); one hour first. */
export const SESSION_LENGTHS: { minutes: number; label: string }[] = [
  { minutes: 30, label: '30 minutes' }, { minutes: 60, label: '1 hour' }, { minutes: 120, label: '2 hours' }, { minutes: 180, label: '3 hours' }, { minutes: 240, label: '4 hours' },
]
export const DEFAULT_SESSION_MINUTES = 60

/** What is still missing in the grant form, in words; null when it can be sent. */
export function sessionFormProblem(f: { reason: string; minutes: number }): string | null {
  const n = f.reason.trim().length
  if (n < SESSION_REASON_MIN) return `Write the reason or ticket, at least ${SESSION_REASON_MIN} characters.`
  if (n > SESSION_REASON_MAX) return `The reason can be up to ${SESSION_REASON_MAX} characters.`
  if (!Number.isInteger(f.minutes) || f.minutes < 1 || f.minutes > SESSION_MAX_MINUTES) return 'Choose a length of at most 4 hours.'
  return null
}
export const sessionReasonCount = (reason: string) => `${reason.trim().length}/${SESSION_REASON_MAX}`

/** Milliseconds left until `expiresAt` (never below 0; 0 when it can't be read). */
export function msLeft(expiresAt: string | null | undefined, now: number): number {
  if (!expiresAt) return 0
  const t = new Date(expiresAt).getTime()
  return Number.isNaN(t) ? 0 : Math.max(0, t - now)
}

/** "3 h 12 min left", "45 min left", "Less than a minute left", "Ended". */
export function timeLeftWords(ms: number): string {
  if (ms <= 0) return 'Ended'
  const min = Math.ceil(ms / 60000)
  if (min <= 1) return 'Less than a minute left'
  const h = Math.floor(min / 60), m = min % 60
  if (h === 0) return `${m} min left`
  return m === 0 ? `${h} h left` : `${h} h ${m} min left`
}

/** The session open now, if any (the server allows one per entity). */
export const openSession = (sessions: SupportSession[], now: number) => sessions.find((s) => s.open && msLeft(s.expiresAt, now) > 0) ?? null

/** Sessions that ended in the last 30 days, newest first. */
export function endedSessions(sessions: SupportSession[], now: number): SupportSession[] {
  const since = now - 30 * 86400000
  return sessions.filter((s) => !(s.open && msLeft(s.expiresAt, now) > 0) && new Date(s.endedAt ?? s.expiresAt).getTime() >= since)
}

/** Who granted it, as people read it. */
export const grantedByWords = (s: { grantedByName: string | null; grantedBy?: string }) => s.grantedByName?.trim() || s.grantedBy || 'an IT admin'

/** How an ended session ended. */
export function sessionEndWords(s: Pick<SupportSession, 'endReason' | 'endedByName' | 'endedBy'>): string {
  if (s.endReason === 'ENDED_BY_IT') return `Ended early by ${s.endedByName?.trim() || s.endedBy || 'IT'}`
  // Q-17 (changeset 057): Platform operations ended its own session.
  if (s.endReason === 'ENDED_BY_SUPPORT') return `Ended by support${s.endedByName?.trim() ? ` (${s.endedByName.trim()})` : ''}`
  if (s.endReason === 'EXPIRED' || !s.endReason) return 'Time ran out'
  return 'Ended'
}

/** How long a session was given for: "4 hours", "90 minutes". */
export function lengthWords(startedAt: string, expiresAt: string): string {
  const min = Math.round((new Date(expiresAt).getTime() - new Date(startedAt).getTime()) / 60000)
  if (!Number.isFinite(min) || min <= 0) return '—'
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? '' : 's'}`
  return `${min} minutes`
}

/**
 * Platform operations' session bar: whether to show it, and what it says. `customer` is the entity's name from the
 * session. Fail closed: a status that didn't load, or a session past its end, is "no session".
 */
export function sessionBar(status: SupportSessionStatus | null, customer: string | null, now: number):
  { state: 'open'; customer: string; grantedBy: string; left: string; reason: string | null; sessionId: string | null } | { state: 'none' } {
  if (!status || !status.open) return { state: 'none' }
  const ms = msLeft(status.expiresAt, now)
  if (ms <= 0) return { state: 'none' }
  return { state: 'open', customer: customer?.trim() || 'This customer', grantedBy: grantedByWords(status), left: timeLeftWords(ms),
    reason: status.reason?.trim() || null, sessionId: status.sessionId }
}

/**
 * Task 0118 (Q-14 B): Platform operations may end the session it works in, only while the bar shows it open and the
 * session's reference is known (the server checks again: the open session of this entity, else SDV-SUP-003).
 */
export const canEndOwnSession = (bar: ReturnType<typeof sessionBar>) => bar.state === 'open' && !!bar.sessionId
