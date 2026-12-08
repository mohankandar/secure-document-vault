// Task 0117: "Into an open incident" offers only incidents that still take documents (not one being released, SDV-QUA-008).
import { describe, expect, it } from 'vitest'
import { takesDocuments } from './liveApi'

describe('takesDocuments', () => {
  it('takes an open incident', () => expect(takesDocuments({ status: 'OPEN', releasing: false })).toBe(true))
  it('refuses one being released', () => expect(takesDocuments({ status: 'OPEN', releasing: true })).toBe(false))
  it('refuses a released one', () => expect(takesDocuments({ status: 'RELEASED', releasing: false } as never)).toBe(false))
})
