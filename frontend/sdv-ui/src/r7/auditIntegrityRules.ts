import { PRODUCT_NAME } from './brand'

// Task 0133 (VSEC-14, docs/design/AUDIT-INTEGRITY.md): the audit integrity check in IT's words. The server sends the
// check's state, codes and places (chain numbers, times), never a row's contents; the words are picked here.

export type IntegrityFinding = { finding: string; kind: string; where: string }
export type AuditIntegrity = { state: 'NOT_CHECKED' | 'OK' | 'FAILED' | string; checkedAt: string | null; full: boolean; keyed: boolean; anchorsOn: boolean; findings: IntegrityFinding[] }

/** The reason an acknowledgement needs (SDV-AUD-020 below 1 or above 500 characters). */
export const ACK_REASON_MAX = 500

const KIND_WORDS: Record<string, string> = {
  CHANGED_ROW: 'An audit row was changed',
  MISSING_NUMBERS: 'Audit rows are missing',
  ROW_GONE: 'An audit row was deleted',
  UNKNOWN_KEY: `An audit row is sealed with a key ${PRODUCT_NAME} doesn’t know`,
  MARKER_MISSING: 'The start of the audit chain is missing',
  HEAD_MISMATCH: 'The newest audit row doesn’t match the chain’s end',
  HEAD_WENT_BACK: 'The audit chain went back to an earlier end',
  CHAIN_SHORTER_THAN_ANCHOR: 'The newest audit rows are gone (the chain ends before the newest anchor)',
  ANCHOR_MISMATCH: 'An anchor doesn’t match the audit chain',
  ANCHOR_DAMAGED: 'An anchor line was changed or damaged',
  EARLIER_ROWS_CHANGED: 'Audit rows from before the chain started were changed',
  UNKEYED_CHAIN: 'The audit chain is sealed without a key though the key service is on',
}

/** What a finding means, in words; a kind without words keeps its code. */
export const findingWords = (kind: string) => KIND_WORDS[kind] ?? kind

/** Where the check found it: chain numbers, a range, an anchor's number and time, or a part of the chain. */
export function whereWords(f: IntegrityFinding, fmt: (iso: string) => string): string {
  const w = f.where
  if (w === 'head') return 'at the newest row'
  if (w === 'before-chain') return 'rows before the chain'
  if (w.startsWith('line ')) return 'anchor file, ' + w
  const anchor = /^(\d+)@(\d+)$/.exec(w)
  if (anchor) return `chain no. ${anchor[1]}, anchored ${fmt(new Date(Number(anchor[2])).toISOString())}`
  const range = /^(\d+)-(\d+)$/.exec(w)
  if (range) return range[1] === range[2] ? `chain no. ${range[1]}` : `chain no. ${range[1]} to ${range[2]}`
  if (/^\d+$/.test(w)) return `chain no. ${w}`
  return w
}

/** A restore of the database alone is the one innocent cause; only that finding is offered for an acknowledgement first. */
export const isRestoreLike = (kind: string) => kind === 'CHAIN_SHORTER_THAN_ANCHOR' || kind === 'HEAD_WENT_BACK'

/** The block's headline and tone: findings first, then partial guarding, then fine. */
export function integrityHeadline(s: AuditIntegrity): { tone: 'g' | 'y' | 'r'; title: string; text: string } {
  if (s.findings.length > 0) {
    const n = s.findings.length
    return { tone: 'r', title: `The audit was changed outside ${PRODUCT_NAME}`, text: `${n} finding${n === 1 ? '' : 's'}. Change nothing in the database. If a database backup was restored, acknowledge it with the reason; otherwise treat it as a security incident.` }
  }
  if (s.state === 'NOT_CHECKED') return { tone: 'y', title: 'Not checked yet', text: `The first check runs a minute after ${PRODUCT_NAME} starts.` }
  // Q-25 (a): what it means in one line, and how to set it.
  if (!s.anchorsOn) {
    return { tone: 'y', title: 'Sealed, but only partly guarded', text: `Anchors are off: cutting off the newest audit rows, or restoring an old database, would not show. Set SDV_AUDIT_ANCHOR_FOLDER to a folder of its own (install guide, “Audit anchor folder”) and start ${PRODUCT_NAME} again.${s.keyed ? '' : ' There is no key service either: someone with the database could recompute the seals.'}` }
  }
  if (!s.keyed) {
    return { tone: 'y', title: 'Sealed, but only partly guarded', text: `There is no key service: someone with the database could recompute the seals. Run ${PRODUCT_NAME} with the key service.` }
  }
  return { tone: 'g', title: 'Every audit row is sealed and unchanged', text: 'Sealed with the key service and anchored outside the database.' }
}

/** Why the acknowledgement can't be sent yet, or null. */
export const ackProblem = (reason: string) => {
  const r = reason.trim()
  if (r.length === 0) return 'Say why, for example the restore and its ticket.'
  if (r.length > ACK_REASON_MAX) return `At most ${ACK_REASON_MAX} characters.`
  return null
}

// Task 0133 (Q-26 (a)): Operations › Health, "Audit chain". The wait for an entity's chain lock over the last hour on
// this server, and the busiest second, against the slowest rate measured for one entity in CI (AuditWritePerfPostgresTest,
// run 6605c05: 1,117 sealed transactions a second). Past half of it, more chains per entity are due (BACKLOG).
export type ChainLock = { sealings: number; medianMs: number; p95Ms: number; longestMs: number; busiestSecond: number }
export const MEASURED_RATE = 1117
const msWords = (ms: number) => (ms < 0.01 ? 'under 0.01 ms' : `${ms.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ms`)

export function chainLockWords(s: ChainLock): { tone: 'g' | 'y'; sentence: string; whatToDo: string | null } {
  if (s.sealings === 0) return { tone: 'g', sentence: 'No audit row of this entity was sealed on this server in the last hour.', whatToDo: null }
  const busy = s.busiestSecond > MEASURED_RATE / 2
  return {
    tone: busy ? 'y' : 'g',
    sentence: `${s.sealings.toLocaleString('en-GB')} sealings in the last hour. Wait for the chain: median ${msWords(s.medianMs)}, 95% within ${msWords(s.p95Ms)}, longest ${msWords(s.longestMs)}. Busiest second: ${s.busiestSecond.toLocaleString('en-GB')} (measured limit about ${MEASURED_RATE.toLocaleString('en-GB')} a second).`,
    whatToDo: busy ? 'This entity writes its audit at over half the rate one chain was measured to take. Tell support: it needs more than one chain.' : null,
  }
}
