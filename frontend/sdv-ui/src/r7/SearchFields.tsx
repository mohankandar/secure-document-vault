import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { useStore } from './store'
import { BUSINESS_LIMITS, type SearchMode } from './model'
import { FailureNotice, actionFailed, loadFailed, type Failure } from './CardError'
import { FieldList } from './FieldList'
import { Callout, Drawer, SkeletonRows, Switch, TechDetails } from './ui'
import {
  adminMetadataFields, adminMetadataSources, caseFields, setFieldSensitive, type CaseField, getMetadataDisplayOrder, getRecordTitleFields, saveMetadataDisplayOrder, saveRecordTitleFields,
  updateBusinessMetadata, type AdminMetadataField, type AdminMetadataSource,
} from './liveApi'
import { MATCH_CHOICES, MAX_PAGE_SIZE, SENSITIVE_MATCH, matchWords, moveKey, sameList } from './adminRules'

// Task 0009 Part B (finding 22) and Part C: search fields in words, drag to reorder, and the Record title setting.
// Task 0116 (SPEC §9, board AdminRules "Search fields"): ↑ ↓ beside the drag handle, how it matches and Sensitive in the
// table, then Record title, Limits and Field list as three cards. The Edit panel keeps the label and every rule.

/** Task 0078: values are compared without capitals and with single spaces. */
const CASE_NOTE = 'Upper and lower case never matter.'

export function SearchFields() {
  const { can, toast } = useStore()
  const allowed = can('CONFIGURE_METADATA_SEARCH')
  const [sources, setSources] = useState<AdminMetadataSource[]>([])
  const [sourceId, setSourceId] = useState('')
  const [fields, setFields] = useState<AdminMetadataField[]>([])
  const [savedOrder, setSavedOrder] = useState<string[]>([])
  const [titleSaved, setTitleSaved] = useState<string[]>([])
  const [titleDraft, setTitleDraft] = useState<string[]>([])
  const [draft, setDraft] = useState<AdminMetadataField | null>(null)
  const [rules, setRules] = useState<Map<string, CaseField>>(new Map())
  const [error, setError] = useState<Failure | null>(null)
  const [reload, setReload] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const rows = useRef(new Map<string, HTMLTableRowElement>())
  const dragStart = useRef<string[]>([])

  useEffect(() => {
    let active = true
    adminMetadataSources().then((s) => { if (active) { setSources(s); setSourceId((id) => (s.some((x) => x.sourceId === id) ? id : s[0]?.sourceId ?? '')) } })
      .catch((e) => { if (active) { setError(loadFailed('Search fields did not load', e)); setLoading(false) } })
    return () => { active = false }
  }, [reload])
  useEffect(() => {
    if (!sourceId) { setFields([]); if (sources.length === 0) setLoading(false); return }
    let active = true
    setLoading(true); setError(null); setDraft(null)
    Promise.all([adminMetadataFields(sourceId), getMetadataDisplayOrder(sourceId), getRecordTitleFields(sourceId), caseFields('businessAdmin')]).then(([rows, order, title, all]) => {
      if (!active) return
      setRules(new Map(all.map((f) => [f.fieldKey, f])))
      const keys = [...order.filter((k) => rows.some((f) => f.fieldKey === k)), ...rows.map((f) => f.fieldKey).filter((k) => !order.includes(k))]
      setFields([...rows].sort((a, b) => keys.indexOf(a.fieldKey) - keys.indexOf(b.fieldKey)))
      setSavedOrder(keys); setTitleSaved(title); setTitleDraft(title)
    }).catch((e) => { if (active) setError(loadFailed('Search fields did not load', e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [sourceId, reload, sources.length])

  const label = (key: string) => fields.find((f) => f.fieldKey === key)?.displayLabel ?? key
  const titleChoices = fields.filter((f) => !f.businessIdentifier)

  const saveField = async (next: AdminMetadataField, done?: () => void) => {
    if (!allowed || busy) return
    setBusy(true); setError(null)
    // The server keeps Exact as the stored match of a field nobody can search by.
    const body = { ...next, displayLabel: next.displayLabel.trim(), searchMode: next.searchable ? next.searchMode : 'EXACT' as SearchMode }
    try {
      const result = await updateBusinessMetadata(sourceId, body)
      setFields((all) => all.map((f) => (f.fieldKey === result.fieldKey ? result : f)))
      done?.(); toast({ title: 'Field saved', detail: result.displayLabel })
    } catch (e) { setError(actionFailed('Saving a search field failed', e)) }
    finally { setBusy(false) }
  }

  const saveSensitive = async (key: string, sensitive: boolean) => {
    if (!allowed || busy) return
    setBusy(true); setError(null)
    try {
      const stored = await setFieldSensitive(key, sensitive)
      setRules((all) => new Map(all).set(key, stored))
      toast({ title: 'Field saved', detail: stored.sensitive ? `${label(key)} is sensitive.` : `${label(key)} isn’t sensitive any more.` })
    } catch (e) { setError(actionFailed('Saving a search field failed', e)) }
    finally { setBusy(false) }
  }

  const saveOrder = async (keys: string[]) => {
    if (!allowed || sameList(keys, savedOrder)) return
    setBusy(true); setError(null)
    try {
      await saveMetadataDisplayOrder(sourceId, keys)
      // Read the stored order back; success is only reported for what was really stored.
      const stored = await getMetadataDisplayOrder(sourceId)
      if (!sameList(stored, keys)) throw new Error('The stored field order did not match the order sent.')
      setSavedOrder(stored); toast({ title: 'Field order saved', detail: 'Filters and results use the new order.' })
    } catch (e) {
      setFields((all) => [...all].sort((a, b) => savedOrder.indexOf(a.fieldKey) - savedOrder.indexOf(b.fieldKey)))
      setError(actionFailed('Saving the field order failed', e))
    } finally { setBusy(false) }
  }
  const reorder = (keys: string[]) => setFields((all) => keys.map((k) => all.find((f) => f.fieldKey === k)!))

  // Drag: the handle captures the pointer (mouse, touch or pen); the row moves to where the pointer is.
  const onDragStart = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    if (!allowed || busy) return
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = fields.map((f) => f.fieldKey); setDragKey(key)
  }
  const onDragMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!dragKey) return
    const others = fields.map((f) => f.fieldKey).filter((k) => k !== dragKey)
    const at = others.filter((k) => { const r = rows.current.get(k)?.getBoundingClientRect(); return r ? r.top + r.height / 2 < e.clientY : false }).length
    const next = [...others.slice(0, at), dragKey, ...others.slice(at)]
    if (!sameList(next, fields.map((f) => f.fieldKey))) reorder(next)
  }
  const onDragEnd = () => {
    if (!dragKey) return
    setDragKey(null)
    const keys = fields.map((f) => f.fieldKey)
    if (!sameList(keys, dragStart.current)) void saveOrder(keys)
  }
  /** ↑ ↓ (buttons, or the arrow keys on the handle): one place up or down, saved at once. */
  const move = (index: number, by: -1 | 1, focus: string) => {
    if (busy || !allowed) return false
    const keys = moveKey(fields.map((f) => f.fieldKey), index, by)
    if (!keys) return false
    reorder(keys); void saveOrder(keys)
    requestAnimationFrame(() => rows.current.get(keys[index + by])?.querySelector<HTMLButtonElement>(focus)?.focus())
    return true
  }
  const onHandleKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (by && move(index, by, '.sf-handle')) e.preventDefault()
  }

  const saveTitle = async () => {
    if (!allowed || busy) return
    setBusy(true); setError(null)
    try {
      const stored = await saveRecordTitleFields(sourceId, titleDraft)
      setTitleSaved(stored); setTitleDraft(stored)
      toast({ title: 'Record title saved', detail: stored.length ? `Records are called by ${stored.map(label).join(' + ')}.` : 'Records use the default title.' })
    } catch (e) { setError(actionFailed('Saving the record title failed', e)) }
    finally { setBusy(false) }
  }
  const setTitlePart = (i: number, key: string) => setTitleDraft((d) => {
    const next = [d[0] ?? '', d[1] ?? '']; next[i] = key
    if (i === 0 && (!key || next[1] === key)) next[1] = ''
    return next.filter(Boolean)
  })

  const sensitive = (key: string) => !!rules.get(key)?.sensitive
  return <>
    {error && <FailureNotice failure={error} loadTitle="Search fields didn't load" onRetry={() => setReload((x) => x + 1)} />}
    {sources.length > 1 && <label className="v-field sf-source"><span>Sending system</span>
      <select className="v-select" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>{sources.map((s) => <option key={s.sourceId} value={s.sourceId}>{s.displayName}</option>)}</select>
    </label>}
    {loading ? <section className="v-panel flush"><SkeletonRows rows={5} columns={5} label="Loading the search fields" /></section>
      : !error && fields.length === 0 ? <Callout title="No fields yet">IT adds the fields a sending system sends. They appear here once it has.</Callout> : fields.length > 0 &&
      <section className="v-panel flush" aria-label="Fields">
        <table className="v-table sf-table" aria-label="Search fields">
          <thead><tr><th className="sf-grip">Order</th><th>Field</th><th>Searchable</th><th>How it matches</th><th>Sensitive</th><th className="act"><span className="sr-only">Edit</span></th></tr></thead>
          <tbody>{fields.map((f, i) => (
            <tr key={f.fieldKey} ref={(el) => { if (el) rows.current.set(f.fieldKey, el); else rows.current.delete(f.fieldKey) }} className={dragKey === f.fieldKey ? 'sf-dragging' : draft?.fieldKey === f.fieldKey ? 'sf-editing' : undefined}>
              <td className="sf-grip" data-label="Order"><span className="row sf-order">
                <button type="button" className="v-btn quiet icon sm sf-handle" aria-label={`Move ${f.displayLabel}. Use the arrow keys or drag.`} disabled={!allowed || busy}
                  onPointerDown={(e) => onDragStart(e, f.fieldKey)} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}
                  onKeyDown={(e) => onHandleKey(e, i)}><GripVertical size={16} aria-hidden /></button>
                <button type="button" className="v-btn sm icon sf-up" aria-label={`Move ${f.displayLabel} up`} disabled={!allowed || busy || i === 0} onClick={() => move(i, -1, '.sf-up')}><ArrowUp size={14} aria-hidden /></button>
                <button type="button" className="v-btn sm icon sf-down" aria-label={`Move ${f.displayLabel} down`} disabled={!allowed || busy || i === fields.length - 1} onClick={() => move(i, 1, '.sf-down')}><ArrowDown size={14} aria-hidden /></button>
              </span></td>
              <td className="lead" data-label="Field"><strong>{f.displayLabel}</strong>{f.businessIdentifier && <small className="faint sf-sub">Identifier · always searchable</small>}{sensitive(f.fieldKey) && <small className="faint sf-sub">Sensitive</small>}</td>
              <td data-label="Searchable">{f.businessIdentifier ? <span className="muted">Always</span>
                : <Switch label={`People can search by ${f.displayLabel}`} checked={f.searchable} disabled={!allowed || busy} onChange={(v) => void saveField({ ...f, searchable: v })} />}</td>
              <td data-label="How it matches">{f.searchable && !sensitive(f.fieldKey)
                ? <select className="v-select sf-mode" aria-label={`How ${f.displayLabel} matches`} value={f.searchMode} disabled={!allowed || busy} onChange={(e) => void saveField({ ...f, searchMode: e.target.value as SearchMode })}>
                  {MATCH_CHOICES.map((c) => <option key={c.mode} value={c.mode}>{c.label}</option>)}</select>
                : <span className={f.searchable ? 'muted' : 'faint'}>{matchWords(f, sensitive(f.fieldKey))}</span>}</td>
              <td data-label="Sensitive">{rules.has(f.fieldKey)
                ? <Switch label={`${f.displayLabel} is sensitive`} checked={sensitive(f.fieldKey)} disabled={!allowed || busy || rules.get(f.fieldKey)!.locked} onChange={(v) => void saveSensitive(f.fieldKey, v)} />
                : <span className="faint">—</span>}</td>
              <td className="act"><button type="button" className="v-btn sm" aria-label={`Edit ${f.displayLabel}`} disabled={!allowed || busy} onClick={() => setDraft({ ...f })}>Edit</button></td>
            </tr>
          ))}</tbody>
        </table>
        <p className="faint sf-hint">Drag <GripVertical size={13} aria-hidden style={{ verticalAlign: '-2px' }} /> or use ↑ ↓ to set the order fields appear in Filters and in results.</p>
        {/* Task 0056: the one primary-identifier rule, where the order is set. */}
        <p className="faint sf-hint">The first identifier field in the order shown is the record's identifier on admin pages. Put your contract (or member, loan, patient) number first.</p>
      </section>}

    <div className="adm-three">
      {!loading && fields.length > 0 && <section className="v-panel adm-card" aria-labelledby="sf-title-h">
        <h2 id="sf-title-h" className="adm-card-h">Record title</h2>
        <p className="muted">What each record is called in results, the record panel and the viewer.</p>
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <select className="v-select" aria-label="Record title, first field" disabled={!allowed || busy} value={titleDraft[0] ?? ''} onChange={(e) => setTitlePart(0, e.target.value)}>
            <option value="">Not set (default)</option>
            {titleChoices.map((f) => <option key={f.fieldKey} value={f.fieldKey}>{f.displayLabel}</option>)}
          </select>
          <span aria-hidden className="faint">+</span>
          <select className="v-select" aria-label="Record title, second field" disabled={!allowed || busy || !titleDraft[0]} value={titleDraft[1] ?? ''} onChange={(e) => setTitlePart(1, e.target.value)}>
            <option value="">Nothing more</option>
            {titleChoices.filter((f) => f.fieldKey !== titleDraft[0]).map((f) => <option key={f.fieldKey} value={f.fieldKey}>{f.displayLabel}</option>)}
          </select>
          <button type="button" className="v-btn sm" disabled={!allowed || busy || sameList(titleDraft, titleSaved)} onClick={() => void saveTitle()}>Save</button>
        </div>
        <p className="faint adm-small">{titleDraft.length
          ? `Shown as ${titleDraft.map(label).join(' ')}. A record missing one of these uses the default.`
          : 'Default: the first field after the identifiers, A to Z. An identifier is never the title; it shows beside it.'}</p>
      </section>}

      {/* Canvas: the limits in a small card. */}
      <section className="v-panel adm-card" aria-labelledby="sf-limits-h"><h2 id="sf-limits-h" className="adm-card-h">Limits</h2><ul className="sf-limits">
        <li>Records per page: <b>{BUSINESS_LIMITS.pageSize} (most {MAX_PAGE_SIZE})</b></li>
        <li>Comment length: <b>{BUSINESS_LIMITS.maxCommentLength.toLocaleString('en-GB')} characters</b></li>
        <li>Tag length: <b>{BUSINESS_LIMITS.maxTagLength} characters</b></li>
      </ul></section>

      {!loading && !error && <FieldList allowed={allowed} onImported={() => setReload((x) => x + 1)} />}
    </div>

    {draft && <Drawer eyebrow="Search field" title={fields.find((f) => f.fieldKey === draft.fieldKey)?.displayLabel ?? draft.displayLabel} onClose={() => { if (!busy) setDraft(null) }}
      footer={<><button type="button" className="v-btn" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
        <button type="button" className="v-btn primary" disabled={!draft.displayLabel.trim() || busy} onClick={() => void saveField(draft, () => setDraft(null))}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <label className="v-field"><span>Label people see</span><input className="v-input" value={draft.displayLabel} maxLength={200} onChange={(e) => setDraft({ ...draft, displayLabel: e.target.value })} /></label>
      <div className="row between"><span className="v-label">People can search by it</span>
        <Switch label="People can search by it" checked={draft.businessIdentifier || draft.searchable} disabled={draft.businessIdentifier} onChange={(v) => setDraft({ ...draft, searchable: v })} /></div>
      {draft.businessIdentifier && <small className="faint">An identifier can always be searched.</small>}
      {rules.has(draft.fieldKey) && <>
        <div className="row between"><span className="v-label">Sensitive (a name, an address or similar)</span>
          <Switch label="Sensitive" checked={rules.get(draft.fieldKey)!.sensitive} disabled={!allowed || busy || rules.get(draft.fieldKey)!.locked} onChange={(v) => void saveSensitive(draft.fieldKey, v)} /></div>
        <small className="faint">{rules.get(draft.fieldKey)!.locked
          ? 'Documents have values for this field, so its type, whether it identifies a record and whether it is sensitive are locked.'
          : 'Type, identifier and sensitivity lock once the first document with a value arrives. The switch saves at once, for every sending system.'}</small>
      </>}
      {rules.get(draft.fieldKey)?.sensitive ? <div className="v-field sf-match"><strong>How it matches</strong><span>{SENSITIVE_MATCH}. A sensitive field can’t be searched by a part of its value.</span></div> : <fieldset className="v-field sf-match" disabled={!draft.searchable}>
        <legend>How it matches</legend>
        {MATCH_CHOICES.map((c) => (
          <label key={c.mode} className="sf-choice">
            <input type="radio" name="sf-match" checked={draft.searchMode === c.mode} onChange={() => setDraft({ ...draft, searchMode: c.mode })} />
            <span><strong>{c.label}</strong><small className="faint">{c.example}</small></span>
          </label>
        ))}
        <small className="muted">{CASE_NOTE}</small>
      </fieldset>}
      <TechDetails flat hint="field key, type, normalization, version">
        <dl className="v-kv"><div><dt>Field key</dt><dd className="mono">{draft.fieldKey}</dd></div><div><dt>Type</dt><dd className="mono">{draft.fieldType}</dd></div>
          <div><dt>Normalization</dt><dd className="mono">{draft.normalization}</dd></div><div><dt>Version</dt><dd>{draft.version}</dd></div></dl>
      </TechDetails>
    </Drawer>}
  </>
}
