// Task 0116 item 3: IT › Status tiles in plain words.
import { describe, expect, it } from 'vitest'
import type { ItSource, LiveStorageVolume } from './liveApi'
import { failedDocumentWords, problemsTile, signInTile, sourcesTile, storageTile } from './itStatusRules'

const NOW = new Date('2026-12-08T12:00:00Z').getTime()
const vol = (name: string, pct: number, o: Partial<LiveStorageVolume> = {}): LiveStorageVolume => ({
  volume: { volumeId: name, displayName: name, rootPath: '/v/' + name, state: 'ACTIVE', priority: 1, warningPercent: 80, stopWritePercent: 95 },
  capacity: { totalBytes: 100, usableBytes: 100 - pct, usedPercent: pct, writable: true }, observationError: null,
  warningThresholdReached: pct >= 80, stopWriteThresholdReached: pct >= 95, ...o,
})
const src = (id: string, status: ItSource['status'] = 'ACTIVE'): ItSource => ({ sourceId: id, sourceKey: id, displayName: id, status, authType: 'MTLS', credentialReference: 'vault:x', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' })

describe('Storage tile', () => {
  it('says how full the fullest volume is, and warns with the threshold', () => {
    expect(storageTile([vol('primary-a', 34)])).toMatchObject({ tone: 'ok', text: 'primary-a is 34% full.' })
    expect(storageTile([vol('primary-a', 82), vol('standby-b', 3)])).toMatchObject({ tone: 'warn', text: 'primary-a is 82% full. It warns at 80%.', link: { tab: 'storage', label: 'Add a volume →' } })
    expect(storageTile([vol('primary-a', 96)])).toMatchObject({ tone: 'bad', text: 'primary-a is full. It stops taking documents at 95%.' })
    expect(storageTile([vol('primary-a', 10, { observationError: 'x' })])).toMatchObject({ tone: 'bad', text: 'Vero can’t reach the folder of primary-a.' })
  })
  it('no volume, nothing yet, or a failed read', () => {
    expect(storageTile([])).toMatchObject({ tone: 'bad', link: { label: 'Add a volume →' } })
    expect(storageTile(undefined)).toMatchObject({ tone: 'neutral', text: 'Checking…' })
    expect(storageTile(null).text).toContain('didn’t load')
    expect(storageTile([vol('a', 0, { volume: { ...vol('a', 0).volume, state: 'OFFLINE' } })])).toMatchObject({ tone: 'warn', text: 'No volume takes new documents. Deliveries are refused until one does.' })
  })
})

describe('Sending systems tile', () => {
  it('counts receiving and paused, with the last delivery', () => {
    const t = sourcesTile([src('a'), src('b'), src('c', 'DISABLED')], { a: { submissionCount: 1, documentCount: 1, lastActivityAt: '2026-12-08T11:56:00Z', lastDocumentAvailableAt: null, lastProcessingFailureAt: null }, b: null }, NOW)
    expect(t).toMatchObject({ tone: 'ok', text: '2 receiving · 1 paused · last delivery 4 minutes ago' })
  })
  it('none yet, all paused, or a failed read', () => {
    expect(sourcesTile([], {}, NOW)).toMatchObject({ text: 'No sending system yet.', link: { tab: 'integrations' } })
    expect(sourcesTile([src('a', 'DISABLED')], {}, NOW)).toMatchObject({ tone: 'warn', text: '0 receiving · 1 paused · no delivery yet' })
    expect(sourcesTile(null, {}, NOW).tone).toBe('neutral')
  })
})

describe('Sign-in tile', () => {
  const active = { connectionId: 'c', providerId: 'Acme SSO', providerType: 'OIDC', issuerUri: 'https://x', browserClientId: 'b', apiAudience: 'a', status: 'ACTIVE', configurationVersion: 3 }
  it('names the sign-in in use and points to the test (the server keeps no last result)', () => {
    expect(signInTile({ active, changedBySetupOnly: true }, false)).toMatchObject({ tone: 'ok', text: 'Acme SSO is in use.', link: { tab: 'authentication', label: 'Test sign-in →' } })
  })
  it('none in use: bad on a real installation, neutral on the local test sign-in', () => {
    expect(signInTile({ active: null, changedBySetupOnly: true }, false)).toMatchObject({ tone: 'bad', text: 'No company sign-in is in use yet.' })
    expect(signInTile({ active: null, changedBySetupOnly: true }, true)).toMatchObject({ tone: 'neutral' })
  })
})

describe('Problems tile', () => {
  it('counts problems and unidentified intake attempts', () => {
    expect(problemsTile({ problems: 0, attempts: 0 })).toMatchObject({ tone: 'ok', text: 'None right now.' })
    expect(problemsTile({ problems: 0, attempts: 3 })).toMatchObject({ tone: 'warn', text: '3 unidentified intake attempts in 7 days' })
    expect(problemsTile({ problems: 2, attempts: 1 })).toMatchObject({ tone: 'bad', text: '2 to look at · 1 unidentified intake attempt in 7 days' })
    expect(problemsTile(null).tone).toBe('neutral')
  })
})

describe('failedDocumentWords (task 0131, #4)', () => {
  it('names the arrival of the latest failed document, not a failure time', () => {
    expect(failedDocumentWords('2026-12-01T10:00:00Z', () => '1 Dec 2026')).toBe('The latest failed document arrived 1 Dec 2026.')
  })
  it('says there are none', () => {
    expect(failedDocumentWords(null, () => 'x')).toBe('No failed documents.')
  })
})
