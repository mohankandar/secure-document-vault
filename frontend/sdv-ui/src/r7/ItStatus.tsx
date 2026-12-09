import { useEffect, useState } from 'react'
import { signInSummary } from '../auth'
import { useStore } from './store'
import { identityOverview, itSourceSummary, itSources, liveStorage, type IdentityOverview, type ItSource, type ItSourceSummary, type LiveStorageVolume } from './liveApi'
import { problemsTile, signInTile, sourcesTile, storageTile, type ItTile } from './itStatusRules'
import { ProblemsBlock, useProblems } from './Problems'
import { Checks } from './Checks'
import { ItAccess } from './ItAccess'
import { AuditIntegrityCard } from './AuditIntegrity'

// Task 0116 item 3 (SPEC §9, boards ItAdmin "Status", IpadV2 "IT admin"): IT's first page. Four tiles in plain words,
// Problems by kind with Check again (before the tab Problems; the old address opens Status), the checks with the
// diagnostic bundle, and "Access granted to you and to support" (before the tab Access granted). Task 0133: "Audit
// integrity", the sealed audit's last check, after the checks.

/** At most this many sending systems are asked for their last delivery (one request each). */
const SUMMARY_LIMIT = 20

/** The four tiles; each one says where to go when it has something to do. */
export function ItTiles({ tiles, onOpen }: { tiles: ItTile[]; onOpen: (tab: string) => void }) {
  return (
    <div className="it-tiles" role="list" aria-label="Status at a glance">
      {tiles.map((t) => (
        <section key={t.id} role="listitem" className={`v-panel it-tile ${t.tone}`} aria-label={`${t.label}: ${t.text}`}>
          <span className="it-tile-head"><span className={`it-dot ${t.tone}`} aria-hidden /><b>{t.label}</b></span>
          <span className="it-tile-text">{t.text}</span>
          {t.link && <button type="button" className="v-link" onClick={() => onOpen(t.link!.tab)}>{t.link.label}</button>}
        </section>
      ))}
    </div>
  )
}

export function ItStatus() {
  const { navigate } = useStore()
  const problems = useProblems('tenantIt')
  const [storage, setStorage] = useState<LiveStorageVolume[] | null | undefined>(undefined)
  const [sources, setSources] = useState<ItSource[] | null | undefined>(undefined)
  const [summaries, setSummaries] = useState<Record<string, ItSourceSummary | null>>({})
  const [identity, setIdentity] = useState<IdentityOverview | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    liveStorage().then((x) => { if (live) setStorage(x) }).catch(() => { if (live) setStorage(null) })
    identityOverview().then((x) => { if (live) setIdentity(x) }).catch(() => { if (live) setIdentity(null) })
    itSources().then(async (list) => {
      if (!live) return
      setSources(list)
      const pairs = await Promise.all(list.slice(0, SUMMARY_LIMIT).map((s) => itSourceSummary(s.sourceId).then((x) => [s.sourceId, x] as const, () => [s.sourceId, null] as const)))
      if (live) setSummaries(Object.fromEntries(pairs))
    }).catch(() => { if (live) setSources(null) })
    return () => { live = false }
  }, [problems.round])
  const count = problems.error ? null : problems.data ? { problems: problems.problems.length, attempts: problems.data.unidentifiedIntakeAttemptCount ?? 0 } : undefined
  const tiles = [storageTile(storage), sourcesTile(sources, summaries), signInTile(identity, signInSummary().kind === 'local'), problemsTile(count)]
  return (
    <div className="stack-lg it-status">
      <ItTiles tiles={tiles} onOpen={(tab) => navigate('tenant', tab)} />
      <ProblemsBlock role="tenantIt" state={problems} />
      <Checks role="tenantIt" at={String(problems.round)} />
      <AuditIntegrityCard />
      <ItAccess />
    </div>
  )
}
