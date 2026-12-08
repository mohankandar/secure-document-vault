import type { RoleId } from './model'

// Task 0112 item 6 (task 0110, board RoleScreens view 1): the Business admin reads records (Internal and
// Confidential, notes and tags) but never downloads, prints or quarantines. Where a Document steward sees those
// actions, the Business admin sees them greyed with the words ASK_STEWARD. The capability decides whether an action
// works; the role only decides whether a missing action is shown greyed or left out (other roles keep today's
// behaviour: a Business user without quarantine sees no Quarantine button).

export const ASK_STEWARD = 'Ask a Document steward'
export type ActionState = 'enabled' | 'greyed' | 'hidden'

/** The person holds a role that reads records but never takes documents out or changes them (Business admin). */
export const readsOnly = (roles: RoleId[]) => roles.includes('businessAdmin')

/** An action's state: works with the capability; greyed for a read-only reader without it; otherwise left out. */
export const actionState = (has: boolean, readOnlyReader: boolean): ActionState => (has ? 'enabled' : readOnlyReader ? 'greyed' : 'hidden')
