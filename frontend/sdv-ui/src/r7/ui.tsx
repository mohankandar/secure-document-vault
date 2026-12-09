import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Copy, FlaskConical, Info, X, XCircle, Inbox, RefreshCw } from 'lucide-react'
import { useStore } from './store'
import { Mark } from './Mark'
import { PRODUCT_NAME } from './brand'

/** Fixed English short months: the browser's en-GB says "Sept", the canvas says "Sep". */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** A yyyy-mm-dd value is a calendar day (no time zone); anything else is a moment. */
const toDate = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00') : new Date(v))
/** "30 Sep 2026". */
export const fmtDate = (v?: string | null) => {
  if (!v) return '—'
  const d = toDate(v)
  return Number.isNaN(d.getTime()) ? '—' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
export const fmtDateTime = (v?: string | null) => (v ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '—')
/** Allowed browser clock lag behind the server before a future time is shown as a date instead of "just now". */
const CLOCK_SKEW_MS = 5 * 60 * 1000
export const fmtRel = (v: string, now: number = Date.now()) => {
  const t = new Date(v).getTime()
  if (Number.isNaN(t)) return '—'
  const diff = now - t
  // Slightly in the future (server clock ahead of the browser) reads as "just now"; further ahead shows the date.
  if (diff < -CLOCK_SKEW_MS) return fmtDate(v)
  // The canvas's wording (task 0018): "12 minutes ago", "2 hours ago", "Yesterday", "Mon 16 Nov", "2 Nov".
  const s = Math.max(0, diff / 1000)
  if (s < 60) return 'just now'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`
  if (s < 3600) return plural(Math.floor(s / 60), 'minute')
  const day = (x: number) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime() }
  const days = Math.round((day(now) - day(t)) / 86400000)
  if (days <= 0) return plural(Math.floor(s / 3600), 'hour')
  if (days === 1) return 'Yesterday'
  if (days < 7) { const d = new Date(t); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}` }
  return fmtShortDate(v)
}
/** "17 Oct" this year, "17 Oct 2025" another year (the canvas's dates). */
export const fmtShortDate = (v?: string | null, now: number = Date.now()) => {
  if (!v) return '—'
  const d = toDate(v)
  if (Number.isNaN(d.getTime())) return '—'
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ' ' + d.getFullYear()}`
}
export const humanize = (code: string) => code.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/**
 * Plain-words label for an audit event. A page event says "loaded", not "viewed": a page fetched ahead of time may
 * not have been looked at (the action code stays DOCUMENT_PAGE_VIEWED so earlier records still match).
 */
export function auditEventLabel(action: string, safeDetailsJson?: string | null, filename?: string, stripDocumentPrefix = false): string {
  if (action === 'DOCUMENT_PAGE_VIEWED') {
    let page: unknown
    try { page = safeDetailsJson ? (JSON.parse(safeDetailsJson) as { page?: unknown }).page : undefined } catch { page = undefined }
    if (typeof page === 'number') return filename ? `Loaded page ${page} of ${filename}` : `Loaded page ${page}`
    return 'Page loaded'
  }
  return humanize(stripDocumentPrefix ? action.replace(/^DOCUMENT_/, '') : action)
}
export const toneFor = (v: string): 'ok' | 'warn' | 'bad' | '' => {
  if (['UP', 'ACTIVE', 'SUCCESS', 'COMPLETE', 'RECEIVED', 'PASSED'].includes(v)) return 'ok'
  if (['DEGRADED', 'READ_ONLY', 'RECEIVING', 'OPEN', 'DRAFT', 'INCOMPLETE', 'EXPECTED'].includes(v)) return 'warn'
  if (['DOWN', 'FAILED', 'DENIED', 'DISABLED'].includes(v)) return 'bad'
  return ''
}

export function Status({ value, label }: { value: string; label?: string }) {
  return <span className={`v-status ${toneFor(value)}`}>{label ?? humanize(value)}</span>
}
export function Badge({ tone = '', children }: { tone?: 'ok' | 'warn' | 'bad' | 'outline' | ''; children: ReactNode }) {
  return <span className={`v-badge ${tone}`}>{children}</span>
}

export function Panel({ title, description, meta, actions, children, flush, id }: { title?: ReactNode; description?: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; id?: string }) {
  return (
    <section className={`v-panel${flush ? ' flush' : ''}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <header className="v-panel-head">
          <div className="grow">
            <div className="row"><h2 id={id}>{title}</h2>{meta != null && <span className="meta">{meta}</span>}</div>
            {description && <p>{description}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      <div className="v-panel-body">{children}</div>
    </section>
  )
}

export function Callout({ tone = '', title, children }: { tone?: 'warn' | 'bad' | 'ok' | ''; title: ReactNode; children?: ReactNode }) {
  const IconC = tone === 'bad' ? XCircle : tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : Info
  return (
    // Task 0127 (WCAG 4.1.3): a problem is an alert; a done note (ok) a status message, so a screen reader says it too.
    <div className={`v-callout ${tone}`} role={tone === 'bad' ? 'alert' : tone === 'ok' ? 'status' : undefined}>
      <IconC size={18} aria-hidden />
      <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
    </div>
  )
}

export function Empty({ title, children, icon, action }: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="v-empty">
      <div className="glyph" aria-hidden>{icon ?? <Inbox size={20} />}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  )
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="stack" style={{ padding: 16 }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <span key={i} className="v-skel" style={{ width: `${92 - ((i * 17) % 40)}%` }} />)}
    </div>
  )
}

/** Task 0111 (SPEC §3): quiet grey rows where a list will be, in its own columns; never a bare "Loading…". */
export function SkeletonRows({ rows = 5, columns = 4, label = 'Loading' }: { rows?: number; columns?: number; label?: string }) {
  return (
    <div className="v-skel-rows" aria-busy="true" aria-label={label} role="status">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="v-skel-row" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }, (_, c) => <span key={c} className="v-skel" style={{ width: `${88 - (((r + 1) * (c + 3) * 13) % 45)}%` }} />)}
        </div>
      ))}
    </div>
  )
}

/** Task 0111 (SPEC §3): the empty state as a card of its own. */
export function EmptyCard(props: { title: string; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return <section className="v-panel v-empty-card"><Empty {...props} /></section>
}

/**
 * Task 0111 (SPEC §3, board SharedScreens): the error card. A title, one plain sentence, Try again (the one filled
 * button), and "Details for support" with the reference (and code) and Copy. The details are folded: support asks.
 */
export function ErrorCard({ title, sentence, reference, code, detail, onRetry }: { title: string; sentence: ReactNode; reference?: string; code?: string; detail?: string; onRetry?: () => void }) {
  const [copied, setCopied] = useState(false)
  const lines = [reference && `Reference ${reference}`, code && `Code ${code}`, detail].filter(Boolean) as string[]
  const copy = () => {
    const text = lines.join('\n')
    void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false))
  }
  return (
    <section className="v-panel v-error-card" role="alert" aria-label={title}>
      <div className="v-panel-body stack" style={{ gap: 10 }}>
        <h3 className="card-title">{title}</h3>
        <p className="muted">{sentence}</p>
        {onRetry && <div className="row wrap" style={{ gap: 10 }}><button type="button" className="v-btn primary" onClick={onRetry}><RefreshCw size={14} aria-hidden />Try again</button></div>}
        {lines.length > 0 && (
          <details className="v-support">
            <summary><ChevronRight size={14} aria-hidden className="v-tech-chev" />Details for support</summary>
            <div className="v-support-body">
              {reference && <div><span className="faint">Reference</span> <span className="mono">{reference}</span></div>}
              {code && <div><span className="faint">Code</span> <span className="mono">{code}</span> <span className="faint">· shown to support only</span></div>}
              {detail && <div className="faint">{detail}</div>}
              <button type="button" className="v-btn sm" onClick={copy}><Copy size={14} aria-hidden />{copied ? 'Copied' : 'Copy'}</button>
            </div>
          </details>
        )}
      </div>
    </section>
  )
}

/**
 * Task 0111 (SPEC §6, §7, boards ForYouV2, QuarantineV2): tiles. A count and its label; a tile is a filter (pressed
 * while it filters the list). Task 0120 item 1: tiles are neutral (no coloured bottom edge); only a tile with something
 * waiting for this person (needs) carries the yellow "needs you" mark, so a zero never looks like an alarm.
 */
export function Tiles({ label, children }: { label: string; children: ReactNode }) {
  return <div className="v-tiles" role="group" aria-label={label}>{children}</div>
}
/** title (task 0115): a hover note, e.g. that the count is still loading or didn't load (task 0118). */
export function Tile({ label, count, needs, on, onClick, note, title }: { label: string; count: number | string; needs?: boolean; on?: boolean; onClick?: () => void; note?: ReactNode; title?: string }) {
  const body = <><b>{count}</b><span>{label}</span>{needs && <><i className="v-tile-needs" aria-hidden /><span className="sr-only"> · needs you</span></>}{note && <small>{note}</small>}</>
  const cls = `v-tile${needs ? ' needs' : ''}`
  return onClick
    ? <button type="button" className={cls} aria-pressed={!!on} onClick={onClick} title={title}>{body}</button>
    : <div className={cls} title={title}>{body}</div>
}

/** Task 0111 (SPEC §6, §7): a folding group header with its count; open or folded from the start. */
/** meta (task 0114): a short line after the count ("waiting for your decision · oldest 2 days"). */
/** count (task 0115): a number, or words such as "50+" when more may follow. */
export function FoldGroup({ title, count, defaultOpen = true, tone, meta, children }: { title: string; count?: number | string; defaultOpen?: boolean; tone?: 'needs'; meta?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <section className={`v-fold${open ? ' open' : ''}`}>
      <button type="button" className="v-fold-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <ChevronDown size={16} aria-hidden className="v-fold-chev" />
        <span className="v-fold-title">{title}</span>
        {count != null && <span className={`v-fold-count${tone ? ` ${tone}` : ''}`}>{count}</span>}
        {meta && <span className="v-fold-meta">{meta}</span>}
      </button>
      {open && <div id={id} className="v-fold-body">{children}</div>}
    </section>
  )
}

/**
 * Task 0111 (SPEC §4, board RecordsC "fb"): a row of filter buttons. A used filter turns dark with its value and ×.
 */
/** className (task 0120 item 4): the page's own class, e.g. Records' row that scrolls sideways below 900 px. */
export function FilterRow({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <div className={`v-fb-row${className ? ` ${className}` : ''}`} role="group" aria-label={label}>{children}</div>
}
/** expanded (task 0112): the button opens a small panel (its editor); says whether it is open. */
export function FilterButton({ label, value, hint, onClick, onClear, icon, expanded }: { label: string; value?: string; hint?: string; onClick: () => void; onClear?: () => void; icon?: ReactNode; expanded?: boolean }) {
  const on = !!value
  return (
    <span className={`v-fb${on ? ' on' : ''}`}>
      <button type="button" className="v-fb-main" onClick={onClick} aria-pressed={expanded === undefined ? on : undefined} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : 'dialog'}>
        {icon}{label}{on ? <>: <b>{value}</b></> : hint && <i>· {hint}</i>}
      </button>
      {on && onClear && <button type="button" className="v-fb-clear" onClick={onClear} aria-label={`Remove ${label}`}><X size={14} aria-hidden /></button>}
    </span>
  )
}

export function ErrorState({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return (
    <Empty title={`Could not load ${what}`} icon={<XCircle size={20} />} action={<button type="button" className="v-btn sm" onClick={onRetry}><RefreshCw size={14} aria-hidden />Retry</button>}>
      {PRODUCT_NAME} couldn&apos;t load this just now. Nothing was changed.
    </Empty>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="v-switch" disabled={disabled} onClick={() => onChange(!checked)} />
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="v-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}

/** count (task 0030): an amber pill after the label, e.g. the requests waiting ("Approvals 48"); countLabel is its spoken form. */
export function Tabs({ tabs, value, onChange, label }: { tabs: { id: string; label: string; attention?: boolean; count?: number; countLabel?: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="v-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" className="v-tab" aria-selected={t.id === value} onClick={() => onChange(t.id)}>
          {t.label}{t.attention && <span className="dot" aria-label="needs attention" />}
          {t.count != null && t.count > 0 && <span className="v-tab-n" aria-label={t.countLabel ?? String(t.count)}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

/**
 * Task 0111 (SPEC §3, §9): admin areas group their pages. The group tabs sit above the page tabs of the chosen group
 * (the groups themselves come in task 0116).
 */
/** Task 0111 (SPEC §1): an admin area's groups; each holds some of the area's page tabs, in order. */
export type AreaGroup = { id: string; label: string; tabs: string[] }
/** The group a page tab belongs to; a tab in no group falls back to the first group (fail closed: never no group). */
export function groupFor(groups: AreaGroup[], tab: string): AreaGroup | undefined {
  return groups.find((g) => g.tabs.includes(tab)) ?? groups[0]
}

export function GroupTabs({ groups, value, onChange, label }: { groups: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="v-group-tabs">
      {/* Task 0120 item 3: a segmented control (one track, the chosen group on a light fill); the track is the tab list. */}
      <div className="v-group-track" role="tablist" aria-label={label}>
        {groups.map((g) => <button key={g.id} type="button" role="tab" className="v-group-tab" aria-selected={g.id === value} onClick={() => onChange(g.id)}>{g.label}</button>)}
      </div>
    </div>
  )
}

/** True while the media query matches (task 0112: moved here from Workspace.tsx). */
export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(q)
    if (!mq) return
    const on = () => setM(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [q])
  return m
}

/**
 * Esc closes the panel or dialog. Task 0114: only the one on top (the last modal on the page), so Esc in a dialog over a
 * panel closes the dialog alone.
 */
function useEscape(onClose: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const modals = document.querySelectorAll('[aria-modal="true"]')
      const top = modals[modals.length - 1]
      if (ref.current && top && top !== ref.current) return
      onClose()
    }
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose, ref])
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Keeps Tab inside the panel or dialog, and puts focus in it when it opens; gives it back when it closes.
 * Task 0127: also for the dialogs that aren't a Drawer or Dialog (the viewer, Let IT look, the Go to palette, the
 * sign-in gate). A Tab a panel inside already kept in (defaultPrevented) is left alone.
 */
export function useFocusInside(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const node = ref.current
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus({ preventScroll: true })
    return () => { if (before && document.contains(before)) before.focus({ preventScroll: true }) }
  }, [ref])
  return useCallback((e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current || e.defaultPrevented) return
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }, [ref])
}

/** The person asked for reduced motion (SPEC §2): nothing slides or scrolls smoothly. */
export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
/** Task 0117: a scroll the app starts is smooth, unless the person asked for reduced motion. */
export const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth')

/**
 * Task 0111 (SPEC §1, §3): the panel. It opens on top of the list from the right (never a column that squeezes the
 * list), slides in 220 ms and out faster; × and Esc close it (Esc without a slide: no animation on keyboard actions);
 * focus stays inside. At iPad width and below, and with sheet, it is a sheet from the bottom.
 * wide: the wider panel (Add a sending system, All filters). full (task 0112): as a sheet it takes the full height
 * (All filters on iPad).
 */
export function Drawer({ title, eyebrow, onClose, children, footer, wide, sheet, full, className }: { title: string; eyebrow?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; sheet?: boolean; full?: boolean; /** task 0115: a screen's own width or layout (the quarantine incident panel) */ className?: string }) {
  const [leaving, setLeaving] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const closeNow = onClose
  useEscape(closeNow, ref)
  const close = useCallback(() => {
    if (reducedMotion()) { onClose(); return }
    setLeaving(true)
    window.setTimeout(onClose, 160)
  }, [onClose])
  const onKey = useFocusInside(ref)
  const id = useId()
  return (
    <>
      <div className={`v-scrim v-panel-scrim${leaving ? ' leaving' : ''}`} onClick={close} aria-hidden />
      <aside ref={ref} className={`v-drawer${wide ? ' wide' : ''}${sheet ? ' sheet' : ''}${full ? ' full' : ''}${className ? ` ${className}` : ''}${leaving ? ' leaving' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} onKeyDown={onKey}>
        <header className="v-drawer-head">
          <div className="grow">{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h2 id={id}>{title}</h2></div>
          <button type="button" className="v-btn quiet icon sm" onClick={close} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="v-drawer-body">{children}</div>
        {footer && <footer className="v-drawer-foot">{footer}</footer>}
      </aside>
    </>
  )
}

export function Dialog({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEscape(onClose, ref)
  const onKey = useFocusInside(ref)
  const id = useId()
  return (
    <>
      <div className="v-scrim v-dialog-scrim" onClick={onClose} aria-hidden />
      <div ref={ref} className="v-dialog" role="alertdialog" aria-modal="true" aria-labelledby={id} onKeyDown={onKey}>
        <header className="v-drawer-head">
          <h2 id={id} className="grow">{title}</h2>
          <button type="button" className="v-btn quiet icon sm" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="v-drawer-body">{children}</div>
        {footer && <footer className="v-drawer-foot">{footer}</footer>}
      </div>
    </>
  )
}

export function Toasts() {
  const { toasts, dismissToast } = useStore()
  return (
    <div className="v-toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`v-toast${t.tone === 'bad' ? ' bad' : ''}`} role={t.tone === 'bad' ? 'alert' : 'status'}>
          {t.tone === 'bad' ? <XCircle size={18} aria-hidden /> : t.tone === 'ok' ? <CheckCircle2 size={18} aria-hidden /> : <FlaskConical size={18} aria-hidden />}
          <div className="grow"><strong>{t.title}</strong>{t.detail && <p>{t.detail}</p>}</div>
          <button type="button" className="v-btn quiet icon sm" style={{ color: 'inherit' }} onClick={() => dismissToast(t.id)} aria-label="Dismiss"><X size={16} /></button>
        </div>
      ))}
    </div>
  )
}

export function Meter({ pct, warn, stop, label }: { pct: number; warn: number; stop: number; label: string }) {
  const tone = pct >= stop ? 'bad' : pct >= warn ? 'warn' : ''
  return (
    <div className={`v-meter ${tone}`} role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <i style={{ width: `${pct}%` }} />
      <b style={{ left: `${warn}%` }} title={`Warning ${warn}%`} />
      <b style={{ left: `${stop}%` }} title={`Stop-write ${stop}%`} />
    </div>
  )
}

/** sub (task 0030): a short line beside the title instead of below it ("48 waiting · oldest 2 days"). */
/**
 * Task 0120 item 2: the breadcrumb only says what the title doesn't. A last crumb that repeats the title is left out
 * ("For you / For you" was shown); when nothing is left, there is no breadcrumb.
 */
export function crumbsShown(crumbs: string[], title: string): string[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  return crumbs.length > 0 && same(crumbs[crumbs.length - 1], title) ? crumbs.slice(0, -1) : crumbs
}

export function PageHead({ crumbs, title, lede, actions, sub }: { crumbs: string[]; title: string; lede?: ReactNode; actions?: ReactNode; sub?: ReactNode }) {
  const shown = crumbsShown(crumbs, title)
  return (
    <header className="v-pagehead">
      <div className="titles">
        {shown.length > 0 && <div className="crumbs">{shown.map((c, i) => <span key={c} className="row" style={{ gap: 6 }}>{i > 0 && <span aria-hidden>/</span>}{c}</span>)}</div>}
        {sub ? <div className="v-pagehead-line"><h1>{title}</h1><span className="v-pagehead-sub">{sub}</span></div> : <h1>{title}</h1>}
        {lede && <p className="lede">{lede}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  )
}

/** Who did something, in words, from an audit actor type: the technical sign-in ID is never shown (task 0018). */
export const actorWords = (actorType: string) => (actorType === 'SOURCE' ? 'Sending system' : actorType === 'SYSTEM' ? PRODUCT_NAME : 'A person')

/**
 * "Technical details" (canvas): a folded row that names what is inside ("folder paths, thresholds, …").
 * On a page it is its own card; inside a panel or card (flat) it is a strip with a line above it.
 */
export function TechDetails({ hint, flat, children }: { hint?: string; flat?: boolean; children: ReactNode }) {
  return (
    <details className={`v-tech${flat ? ' flat' : ''}`}>
      <summary><ChevronRight size={16} aria-hidden className="v-tech-chev" /><b>Technical details</b>{hint && <span className="faint">{hint}</span>}</summary>
      <div className="v-tech-body">{children}</div>
    </details>
  )
}

/** A canvas banner: bold words first, then the sentence, on one line where it fits ("**What to do:** …"). */
export function Banner({ tone = 'warn', lead, children }: { tone?: 'warn' | 'bad' | 'ok' | 'info'; lead: ReactNode; children?: ReactNode }) {
  return <div className={`v-banner ${tone}`} role={tone === 'bad' ? 'alert' : undefined}><b>{lead}</b>{children && <> {children}</>}</div>
}

/** Task 0027 (0.4): a sensitivity level in words, for admin views that describe a document without its file name. */
export function levelWords(level: string | null | undefined): string {
  if (level === 'STANDARD') return 'Standard'
  if (level === 'CONFIDENTIAL') return 'Confidential'
  if (level === 'HIGHLY_CONFIDENTIAL') return 'Highly Confidential'
  return 'Not known'
}

/** Task 0079: marks a sensitive field beside its label. */
export function SensitiveMark({ on }: { on?: boolean }) {
  return on ? <span className="v-hint" title="Stored encrypted. Shown to people who may open the record's documents.">Sensitive</span> : null
}

/**
 * Next and First page; pages holds the positions already passed (so First page goes back to the start). Task 0114: the
 * button says "Next page": the page size is the server's, so the screen doesn't name a number.
 */
export function Pager({ next, pages, onPage }: { next: string | null; pages: string[]; onPage: (after: string | null, pages: string[]) => void }) {
  if (!next && pages.length === 0) return null
  return <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end', padding: '10px 16px' }}>
    {pages.length > 0 && <button type="button" className="v-btn sm" onClick={() => onPage(null, [])}>First page</button>}
    {next && <button type="button" className="v-btn sm" onClick={() => onPage(next, [...pages, next])}>Next page</button>}
  </div>
}

/**
 * Task 0111 (SPEC §3, board SharedScreens): signed out, sign-in errors, choose an entity, activate the first entity:
 * one centred card, with the mark at the top where the board shows it.
 */
export function CenterCard({ children, mark, label }: { children: ReactNode; mark?: boolean; label?: string }) {
  return (
    <div className="v-center">
      <section className="v-panel v-center-card" aria-label={label}>
        {mark && <Mark size={40} />}
        {children}
      </section>
    </div>
  )
}
