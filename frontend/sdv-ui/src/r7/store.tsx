import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { KNOWN_CAPABILITIES, ROLES, type AreaId, type Capability, type RecordItem, type RoleId } from './model'
import { session as loadSession, type RecentRecord } from './liveApi'
import type { SessionInfo } from '../api'
import { failureText } from './CardError'
import { mayUseForYou } from './forYouRules'

export type Theme = 'light' | 'dark'
export type ThemePref = Theme | 'system'
const THEME_KEY = 'sdv.r7.theme'
const readThemePref = (): ThemePref => {
  try { const v = window.localStorage.getItem(THEME_KEY); return v === 'light' || v === 'dark' || v === 'system' ? v : 'system' } catch { return 'system' }
}
const systemTheme = (): Theme => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
export type Toast = { id: number; title: string; detail?: string; tone?: 'ok' | 'bad' }
export type Route = { area: AreaId; tab: string }
/** A search started outside the Records page's own box (an address, a link), carried out by the Records page. */
export type SearchRequest = { id: number; /** Task 0022: text searched in every searchable field. */ anywhere?: string; openFilters?: boolean; incompleteOnly?: boolean; receivedLast30Days?: boolean; sourceId?: string; criteria?: Record<string, string>; selectRef?: string }
let searchRequestSeq = 0

export const AREA_TABS: Record<AreaId, { id: string; label: string }[]> = {
  // Task 0114: For you (approvals and updates), one page. The old Approvals address opens it (toRoute).
  foryou: [{ id: 'inbox', label: 'For you' }],
  // Task 0112: one Records page (Home and Records joined); #/home and #/home/home open it (toRoute).
  workspace: [{ id: 'search', label: 'Records' }],
  // Task 0049: the Stewards' quarantine incidents (task 0048).
  quarantine: [{ id: 'incidents', label: 'Quarantine' }],
  // Task 0116 (SPEC §9): Admin, in the order of its groups Access · Records rules · Oversight (adminRules.ts
  // ADMIN_GROUPS). The addresses (#/governance/roles …) stay; People & roles joined Roles and permissions (toRoute).
  // Task 0114: Approvals moved to For you.
  governance: [{ id: 'roles', label: 'Roles and permissions' }, { id: 'notifications', label: 'Notifications' }, { id: 'metadata', label: 'Search fields' }, { id: 'retention', label: 'Keeping documents' }, { id: 'holds', label: 'Legal holds' }, { id: 'restrictions', label: 'Restrictions' }, { id: 'decisions', label: 'Decisions made' }, { id: 'reports', label: 'Reports' }, { id: 'audit-report', label: 'Audit reports' }, { id: 'licence', label: 'Licence' }],
  // Task 0116 (SPEC §9, board ItAdmin): Status first. It holds Problems and the looks someone let this IT admin have
  // (task 0113, before the tabs Problems and Access granted; toRoute). The addresses #/tenant/integrations … stay.
  tenant: [{ id: 'status', label: 'Status' }, { id: 'integrations', label: 'Sending systems' }, { id: 'storage', label: 'Storage' }, { id: 'authentication', label: 'Sign-in' }, { id: 'notifications', label: 'Notifications' }, { id: 'audit-report', label: 'Audit reports' }, { id: 'about', label: 'About' }],
  // Task 0116 (SPEC §9, board PlatformOps): Checks has its own tab (before inside Health); Audit reads Audit log.
  operations: [{ id: 'overview', label: 'Overview' }, { id: 'problems', label: 'Problems' }, { id: 'storage', label: 'Storage' }, { id: 'health', label: 'Health' }, { id: 'checks', label: 'Checks' }, { id: 'audit', label: 'Audit log' }, { id: 'about', label: 'About' }],
  system: [{ id: 'foundations', label: 'Foundations' }, { id: 'components', label: 'Components' }, { id: 'states', label: 'States' }],
}

const toRoute = (area: string | undefined, tab: string | undefined): Route | null => {
  // Task 0112: Home is now the Records page's start; its old address keeps working.
  if (area === 'home') return { area: 'workspace', tab: 'search' }
  // Task 0114: Approvals are in For you; the old address (and the server's "Approval waiting" links) open it.
  if (area === 'governance' && tab === 'approvals') return { area: 'foryou', tab: 'inbox' }
  // Task 0116: People & roles is part of Roles and permissions now.
  if (area === 'governance' && tab === 'access') return { area: 'governance', tab: 'roles' }
  // Task 0116: IT's Problems and Access granted are parts of IT › Status now.
  if (area === 'tenant' && (tab === 'problems' || tab === 'it-look')) return { area: 'tenant', tab: 'status' }
  if (!area || !Object.prototype.hasOwnProperty.call(AREA_TABS, area)) return null
  const tabs = AREA_TABS[area as AreaId]
  // Old addresses: Intake and Incidents are now Problems (task 0011); Environment and Configuration are now About (task 0012).
  const wanted = area === 'operations' && (tab === 'intake' || tab === 'incidents') ? 'problems' : (tab === 'environment' || tab === 'configuration') ? 'about' : tab
  return { area: area as AreaId, tab: tabs.some((t) => t.id === wanted) ? wanted! : tabs[0].id }
}
const parseHash = (): Route | null => {
  const [area, tab] = window.location.hash.replace(/^#\/?/, '').split('/')
  return toRoute(area, tab)
}

/**
 * Task 0081: links in e-mail, Teams and Slack are paths (/governance/approvals), as the server can't put a fragment in a
 * link. A path of one known area, with or without its tab, is that route; anything else is none. Task 0114:
 * /governance/approvals is For you.
 */
export function routeFromPath(pathname: string): Route | null {
  const parts = pathname.replace(/\/+$/, '').split('/')
  if (parts[0] !== '' || parts.length < 2 || parts.length > 3) return null
  const [, area, tab] = parts
  if (!/^[a-z-]+$/.test(area) || (tab !== undefined && !/^[a-z-]+$/.test(tab))) return null
  return toRoute(area, tab)
}

/** Without a route in the address, a link's path becomes the route: /governance/approvals → /#/foryou/inbox. */
export function adoptPathRoute(): void {
  if (parseHash()) return
  const route = routeFromPath(window.location.pathname)
  if (route) window.history.replaceState(null, '', `/#/${route.area}/${route.tab}`)
}

type Store = ReturnType<typeof useStoreValue>
const Ctx = createContext<Store | null>(null)
export const useStore = () => {
  const value = useContext(Ctx)
  if (!value) throw new Error('useStore outside StoreProvider')
  return value
}

/** The top bar's order (SPEC §3): For you, Records, Quarantine, Admin, IT, Operations. */
const AREA_ORDER: AreaId[] = ['foryou', 'workspace', 'quarantine', 'governance', 'tenant', 'operations']

/** The role the session names first, in this order; Business user when it names none of them. */
const primaryRole = (roles: string[]): RoleId =>
  roles.includes('PLATFORM_OPERATIONS_ADMIN') ? 'platform' : roles.includes('IT_ADMIN') ? 'tenantIt' : roles.includes('BUSINESS_ADMIN') ? 'businessAdmin' : roles.includes('RESTRICTED_STEWARD') ? 'restricted' : roles.includes('DOCUMENT_STEWARD') ? 'steward' : 'business'

let toastSeq = 0

function useStoreValue() {
  const [liveSession, setLiveSession] = useState<SessionInfo | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  // Theme choice: Light, Dark or System (follows the computer; default). Remembered in this browser.
  const [themePref, setThemePrefState] = useState<ThemePref>(readThemePref)
  const [systemThemeValue, setSystemThemeValue] = useState<Theme>(systemTheme)
  const theme: Theme = themePref === 'system' ? systemThemeValue : themePref
  const setThemePref = useCallback((pref: ThemePref) => {
    setThemePrefState(pref)
    try { window.localStorage.setItem(THEME_KEY, pref) } catch { /* storage unavailable: choice lasts for this page only */ }
  }, [])
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const on = () => setSystemThemeValue(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  // Without an address the person lands on their first area once the session is known (see Shell).
  const [startedWithoutRoute] = useState(() => { adoptPathRoute(); return parseHash() === null })
  const [route, setRouteState] = useState<Route>(() => parseHash() ?? { area: 'workspace', tab: 'search' })
  const [searchRequest, setSearchRequest] = useState<SearchRequest | null>(null)
  const requestSearch = useCallback((r: Omit<SearchRequest, 'id'>) => { searchRequestSeq += 1; setSearchRequest({ ...r, id: searchRequestSeq }) }, [])
  const [toasts, setToasts] = useState<Toast[]>([])
  // The records the last search found (Records); "Go to" lists them too.
  const [records, setRecords] = useState<RecordItem[]>([])
  const [selectedRef, setSelectedRef] = useState<string | null>(null)
  const [openDocId, setOpenDocId] = useState<string | null>(null)
  const [resultsShown,setResultsShown]=useState(false)
  // The person's own Recently viewed list as Records last loaded it; the search list offers matching records from it
  // (task 0022).
  const [recentRecords, setRecentRecords] = useState<RecentRecord[] | null>(null)
  // Task 0114: For you's count on the top bar reads again when this moves (a decision, a notice marked read).
  const [forYouRevision, setForYouRevision] = useState(0)
  const forYouChanged = useCallback(() => setForYouRevision((x) => x + 1), [])

  useEffect(() => {
    let active = true
    loadSession().then(s => { if (active) setLiveSession(s) })
      .catch(e => { if (active) setSessionError(failureText('Session did not load', e)) })
      .finally(() => { if(active) setSessionLoading(false) })
    return () => { active = false }
  }, [])
  const role = ROLES.find((r) => r.id === primaryRole(liveSession?.roles ?? []))!
  // A person with several roles sees the areas of all of them (the server still enforces each request).
  const heldRoles = useMemo(() => {
    const held = liveSession ? ROLES.filter((r) => liveSession.roles.includes(r.code)) : []
    return held.length ? held : [role]
  }, [liveSession, role])
  const areas = useMemo<AreaId[]>(() => {
    const set = new Set(heldRoles.flatMap((r) => r.areas))
    // Task 0118 (0117c): For you only for someone who decides or has requests of their own (a Business user who may
    // not redact asks for nothing, so has none).
    if (liveSession && !mayUseForYou(liveSession.capabilities)) set.delete('foryou')
    return AREA_ORDER.filter((a) => set.has(a))
  }, [heldRoles, liveSession])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const onHash = () => { const next = parseHash(); if (next) setRouteState(next) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = useCallback((area: AreaId, tab?: string, replace?: boolean) => {
    const next = { area, tab: tab ?? AREA_TABS[area][0].id }
    setRouteState(next)
    const hash = `#/${next.area}/${next.tab}`
    if (window.location.hash !== hash) window.history[replace ? 'replaceState' : 'pushState'](null, '', hash)
  }, [])

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    toastSeq += 1
    const id = toastSeq
    // Task 0111 (SPEC §3): one message at a time, gone after 6 s; an error stays until it is closed.
    setToasts([{ ...t, id }])
    if (t.tone !== 'bad') window.setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 6000)
  }, [])

  const caps = useMemo<Capability[]>(() => liveSession ? liveSession.capabilities.filter((c): c is Capability => (KNOWN_CAPABILITIES as readonly string[]).includes(c)) : [], [liveSession])
  const can = useCallback((c: Capability) => caps.includes(c), [caps])

  return {
    role, heldRoles, areas, startedWithoutRoute, searchRequest, requestSearch, liveSession, sessionLoading, sessionError, theme, themePref, setThemePref, route, navigate,
    toasts, toast, dismissToast: (id: number) => setToasts((l) => l.filter((t) => t.id !== id)),
    caps, can,
    records, setRecords, selectedRef, setSelectedRef, openDocId, setOpenDocId, resultsShown, setResultsShown, recentRecords, setRecentRecords,
    forYouRevision, forYouChanged,
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue()
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
