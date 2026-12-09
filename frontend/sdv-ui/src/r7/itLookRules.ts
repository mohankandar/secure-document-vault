import type { SensitivityLevel } from '../api'

// Task 0113 item 8 (board RoleScreens views 3–4; SECURITY-MAP "Let IT look"): the rules and words of "Let IT look",
// kept apart from the screens so they can be tested. The server decides every one of them again (SDV-ITL-001 to -005).

/** The only lengths the server takes (ItLookService.MINUTES); 30 is offered first. */
export const LOOK_MINUTES = [15, 30, 60] as const
export type LookMinutes = (typeof LOOK_MINUTES)[number]
export const DEFAULT_LOOK_MINUTES: LookMinutes = 30
/** A ticket reference or reason: 3 to 200 characters (SDV-ITL-001). */
export const LOOK_REASON_MIN = 3
export const LOOK_REASON_MAX = 200
/** The server's user ID rule for the IT admin named (ItLookService.USER_ID). */
const USER_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

/** A look as the server lists it (ItLookService.GrantView). */
export type ItLook = {
  grantId: string; documentId: string; grantedBy: string; grantedByName: string | null; grantedTo: string; reason: string
  minutes: number; grantedAt: string; expiresAt: string; firstOpenedAt: string | null; endedAt: string | null; endReason: string | null; open: boolean
}

/** What is still missing in the grant form, in words; null when it can be sent. */
export function lookFormProblem(f: { itAdminId: string; reason: string; minutes: number }): string | null {
  if (!USER_ID.test(f.itAdminId.trim())) return 'Choose who in IT.'
  const n = f.reason.trim().length
  if (n < LOOK_REASON_MIN) return `Write the ticket or reason, at least ${LOOK_REASON_MIN} characters.`
  if (n > LOOK_REASON_MAX) return `The ticket or reason can be up to ${LOOK_REASON_MAX} characters.`
  if (!(LOOK_MINUTES as readonly number[]).includes(f.minutes)) return 'Choose 15, 30 or 60 minutes.'
  return null
}

/** The counter under the reason box. */
export const reasonCount = (reason: string) => `${reason.trim().length}/${LOOK_REASON_MAX}`

export type LookOffer = 'enabled' | 'greyed' | 'hidden'
/**
 * Whether the viewer offers "Let IT look": to someone who opened the document (VIEW_PDF), never to an IT admin (IT can't
 * grant itself, SDV-ITL-003), never in a quarantine review (the look would stay closed), and greyed with
 * NEVER_HIGHLY_CONFIDENTIAL for a Highly Confidential document (SDV-ITL-002). A missing level is greyed too (fail closed).
 */
export function lookOffer(o: { canView: boolean; opened: boolean; itAdmin: boolean; quarantined: boolean; reviewing: boolean; level?: SensitivityLevel }): LookOffer {
  if (!o.canView || !o.opened || o.itAdmin || o.quarantined || o.reviewing) return 'hidden'
  return o.level === 'STANDARD' || o.level === 'CONFIDENTIAL' ? 'enabled' : 'greyed'
}
export const NEVER_HIGHLY_CONFIDENTIAL = 'Never for Highly Confidential documents.'

/** Time left on a look, in milliseconds (never below 0). */
export const timeLeft = (expiresAt: string, now: number) => Math.max(0, new Date(expiresAt).getTime() - now)

/** The countdown on IT's banner: "22:14 left". */
export function countdownWords(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  const mm = h > 0 ? `${h}:${String(m).padStart(2, '0')}` : String(m)
  return `${mm}:${String(s).padStart(2, '0')} left`
}

/** A look in a list: "22 min left", or how it ended. */
export function lookStateWords(l: Pick<ItLook, 'open' | 'expiresAt' | 'endReason'>, now: number): string {
  if (l.open) {
    const min = Math.ceil(timeLeft(l.expiresAt, now) / 60000)
    return min <= 1 ? 'Less than a minute left' : `${min} min left`
  }
  if (l.endReason === 'ENDED_BY_GRANTER') return 'Ended early'
  if (l.endReason === 'EXPIRED' || !l.endReason) return 'Time ran out'
  return 'Ended'
}

/** The granter's open looks at one document (the viewer lists them so they can end one). */
export const openLooksAt = (looks: ItLook[], documentId: string, now: number) =>
  looks.filter((l) => l.documentId === documentId && l.open && timeLeft(l.expiresAt, now) > 0)

/** Who granted a look, as IT's banner says it. */
export const granterWords = (l: Pick<ItLook, 'grantedByName' | 'grantedBy'>) => l.grantedByName?.trim() || l.grantedBy
