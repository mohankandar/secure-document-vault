import type { IdentityOverview, ItSource, ItSourceSummary, LiveStorageVolume } from './liveApi'
import { ago, volumeNeedsAttention } from './opsWords'
import { PRODUCT_NAME } from './brand'

// Task 0116 item 3 (SPEC §9, board ItAdmin "Status"): IT's four tiles in plain words. Storage, Sending systems,
// Sign-in and Problems, each from what the server says now; a part that didn't load says so (nothing is guessed).

export type ItTileTone = 'ok' | 'warn' | 'bad' | 'neutral'
export type ItTile = { id: 'storage' | 'sources' | 'signin' | 'problems'; label: string; tone: ItTileTone; text: string; link?: { tab: string; label: string } }

/** Not loaded yet: undefined; didn't load: null. */
type Part<T> = T | null | undefined

export function storageTile(items: Part<LiveStorageVolume[]>): ItTile {
  const base = { id: 'storage' as const, label: 'Storage' }
  if (items === undefined) return { ...base, tone: 'neutral', text: 'Checking…' }
  if (items === null) return { ...base, tone: 'neutral', text: 'Storage didn’t load. Open Storage to try again.', link: { tab: 'storage', label: 'Open Storage →' } }
  if (items.length === 0) return { ...base, tone: 'bad', text: `No volume yet, so ${PRODUCT_NAME} can’t store documents.`, link: { tab: 'storage', label: 'Add a volume →' } }
  const trouble = items.filter(volumeNeedsAttention)
  const worst = trouble.find((v) => v.observationError || v.stopWriteThresholdReached || !v.capacity?.writable) ?? trouble[0]
  if (worst) {
    const name = worst.volume.displayName
    if (worst.observationError) return { ...base, tone: 'bad', text: `${PRODUCT_NAME} can’t reach the folder of ${name}.`, link: { tab: 'storage', label: 'Open Storage →' } }
    if (worst.stopWriteThresholdReached) return { ...base, tone: 'bad', text: `${name} is full. It stops taking documents at ${worst.volume.stopWritePercent}%.`, link: { tab: 'storage', label: 'Add a volume →' } }
    if (!worst.capacity?.writable) return { ...base, tone: 'bad', text: `${PRODUCT_NAME} can’t write to the folder of ${name}.`, link: { tab: 'storage', label: 'Open Storage →' } }
    return { ...base, tone: 'warn', text: `${name} is ${worst.capacity?.usedPercent ?? '?'}% full. It warns at ${worst.volume.warningPercent}%.`, link: { tab: 'storage', label: 'Add a volume →' } }
  }
  const active = items.filter((v) => v.volume.state === 'ACTIVE')
  const fullest = [...active].sort((a, b) => (b.capacity?.usedPercent ?? -1) - (a.capacity?.usedPercent ?? -1))[0]
  if (!fullest) return { ...base, tone: 'warn', text: 'No volume takes new documents. Deliveries are refused until one does.', link: { tab: 'storage', label: 'Open Storage →' } }
  return { ...base, tone: 'ok', text: fullest.capacity?.usedPercent != null ? `${fullest.volume.displayName} is ${fullest.capacity.usedPercent}% full.` : `${active.length} volume${active.length === 1 ? '' : 's'} in use.` }
}

export function sourcesTile(sources: Part<ItSource[]>, summaries: Record<string, ItSourceSummary | null>, now = Date.now()): ItTile {
  const base = { id: 'sources' as const, label: 'Sending systems' }
  if (sources === undefined) return { ...base, tone: 'neutral', text: 'Checking…' }
  if (sources === null) return { ...base, tone: 'neutral', text: 'Sending systems didn’t load.', link: { tab: 'integrations', label: 'Open Sending systems →' } }
  if (sources.length === 0) return { ...base, tone: 'neutral', text: 'No sending system yet.', link: { tab: 'integrations', label: 'Add a sending system →' } }
  const receiving = sources.filter((s) => s.status === 'ACTIVE').length
  const paused = sources.length - receiving
  const last = Object.values(summaries).map((s) => s?.lastActivityAt).filter((x): x is string => !!x).sort().pop()
  const parts = [`${receiving} receiving`, ...(paused ? [`${paused} paused`] : []), last ? `last delivery ${ago(last, now)}` : 'no delivery yet']
  return { ...base, tone: receiving === 0 ? 'warn' : 'ok', text: parts.join(' · ') }
}

export function signInTile(identity: Part<IdentityOverview>, local: boolean): ItTile {
  const base = { id: 'signin' as const, label: 'Sign-in' }
  if (identity === undefined) return { ...base, tone: 'neutral', text: 'Checking…' }
  if (identity === null) return { ...base, tone: 'neutral', text: 'Sign-in didn’t load.', link: { tab: 'authentication', label: 'Open Sign-in →' } }
  const a = identity.active
  // The server keeps no result of the last test, so the tile says where to run one.
  if (!a) return { ...base, tone: local ? 'neutral' : 'bad', text: local ? 'Local test sign-in (this computer only).' : 'No company sign-in is in use yet.' }
  return { ...base, tone: a.status === 'ACTIVE' ? 'ok' : 'warn', text: `${a.providerId}${a.status === 'ACTIVE' ? ' is in use.' : ` · ${a.status.toLowerCase().replace(/_/g, ' ')}`}`, link: { tab: 'authentication', label: 'Test sign-in →' } }
}

export function problemsTile(count: Part<{ problems: number; attempts: number }>): ItTile {
  const base = { id: 'problems' as const, label: 'Problems' }
  if (count === undefined) return { ...base, tone: 'neutral', text: 'Checking…' }
  if (count === null) return { ...base, tone: 'neutral', text: 'Problems didn’t load. See below.' }
  const { problems, attempts } = count
  if (problems === 0 && attempts === 0) return { ...base, tone: 'ok', text: 'None right now.' }
  const parts: string[] = []
  if (problems) parts.push(`${problems.toLocaleString()} to look at`)
  if (attempts) parts.push(`${attempts.toLocaleString()} unidentified intake attempt${attempts === 1 ? '' : 's'} in 7 days`)
  return { ...base, tone: problems ? 'bad' : 'warn', text: parts.join(' · ') }
}

/**
 * Task 0131 (#4): what a sending system's card says about failed documents. The server gives the arrival time of the
 * latest document whose processing failed (no failure time is kept), so the words say "arrived", not when it failed.
 */
export function failedDocumentWords(lastFailedArrivedAt: string | null, fmt: (iso: string) => string): string {
  return lastFailedArrivedAt ? `The latest failed document arrived ${fmt(lastFailedArrivedAt)}.` : 'No failed documents.'
}
