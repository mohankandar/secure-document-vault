import type { ReactNode } from 'react'
import { Clock, Lock } from 'lucide-react'
import type { SensitivityLevel } from '../api'
import { markParts } from './quickSearchRules'
import { ASK_STEWARD } from './readOnlyActions'

// Small marks shared by the Records page, its live matches and the record panel (task 0112; moved from
// Workspace.tsx and QuickSearch.tsx).

/** Task 0026: level names as people read them. */
export const LEVEL_WORDS: Record<SensitivityLevel, string> = { STANDARD: 'Standard', CONFIDENTIAL: 'Confidential', HIGHLY_CONFIDENTIAL: 'Highly Confidential' }

/** The matching text, marked (task 0022; was `Mark` in QuickSearch.tsx). */
export function MatchMark({ text, needle }: { text: string; needle?: string }) {
  return <>{markParts(text, needle).map((p, i) => (p.mark ? <mark key={i} className="qs-mark">{p.text}</mark> : <span key={i}>{p.text}</span>))}</>
}

/** Task 0026: the lock next to a record's number when it holds documents this person can't open (dark: Highly Confidential). */
export function RestrictedLock({ level }: { level?: SensitivityLevel | null }) {
  if (!level || level === 'STANDARD') return null
  const label = `Holds ${LEVEL_WORDS[level]} documents you can't open`
  return <span className={`ws-lock ${level === 'HIGHLY_CONFIDENTIAL' ? 'hc' : 'c'}`} role="img" aria-label={label} title={label}><Lock size={12} aria-hidden /></span>
}

/** Task 0049: next to the number, like the lock: some documents are temporarily unavailable; never their level or why. */
export function UnavailableMark({ count }: { count?: number }) {
  if (!count) return null
  const label = `${count === 1 ? 'A document is' : `${count} documents are`} temporarily unavailable`
  return <span className="ws-unavailable" role="img" aria-label={label} title={label}><Clock size={12} aria-hidden /></span>
}

/**
 * Task 0112 item 6 (board RoleScreens view 1): an action the person's role reads about but can't take, greyed, with
 * the words "Ask a Document steward" on hover, focus and for screen readers. It stays focusable (aria-disabled).
 */
export function GreyedAction({ icon, label, className = '' }: { icon: ReactNode; label: string; className?: string }) {
  return <button type="button" className={`v-btn sm rc-greyed ${className}`} aria-disabled="true" title={ASK_STEWARD} aria-label={`${label}. ${ASK_STEWARD}`} onClick={(e) => e.preventDefault()}>{icon}{label}</button>
}
