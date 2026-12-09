import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import fs from 'node:fs'
import path from 'node:path'

// Screen tour of the R7 UI (served at /). Needs the app running locally in LOCAL security mode,
// where the account menu offers the development-only "Local test role" switch.

const demoRecord = process.env.SDV_DEMO_CONTRACT ?? '100000000001' // created by Seed-SDV-Demo-Records.ps1

/** The account button shows each local test sign-in's display name (local mode only), never the technical subject. */
const ACCOUNT_BY_ROLE: Record<string, string> = {
  'Business User': 'Account: Maya Okafor, Business user',
  'Document Steward': 'Account: Daniel Reyes, Document steward',
  'Restricted Steward': 'Account: Dana Ruiz, Restricted steward',
  'Business Administrator': 'Account: Priya Natarajan, Business administrator',
  'IT Administrator': 'Account: Jonas Weber, IT administrator',
  'Platform Operations Administrator': 'Account: Aiko Tanaka, Platform operations administrator',
  'Local Administrator (IT + Business admin)': 'Account: Ari Lindqvist, Business administrator, IT administrator',
}
const AREA_TAB_BY_ROLE: Record<string, string> = {
  'Business User': 'Records',
  'Document Steward': 'Records',
  'Restricted Steward': 'Records',
  'Business Administrator': 'Records', // task 0112: Records comes first (0110 gave Business admin SEARCH_RECORDS)
  'IT Administrator': 'IT',
  'Platform Operations Administrator': 'Operations',
  'Local Administrator (IT + Business admin)': 'Records',
}

// ---- Task 0040 (owner answers, third round, item 3): the server's answers when a step fails ----
// Every error answer (4xx or 5xx) from Vero's API that the page gets during a step is kept: method, address, status,
// and from the error body the code and the reference (the request's correlation ID, which is on Vero's log line).
// When the step fails, they are printed and attached to the report, so a failure on a server answer (like the one-off
// audit export failure in report 0040 part 2) can be matched to the server log. Nothing else of the body is kept.
type ServerAnswer = { at: string; method: string; address: string; status: number; code: string; reference: string }
const SERVER_ANSWERS_KEPT = 20
const serverAnswers = new WeakMap<Page, ServerAnswer[]>()

test.beforeEach(async ({ page }) => {
  const answers: ServerAnswer[] = []
  serverAnswers.set(page, answers)
  page.on('response', (response) => {
    const status = response.status()
    const url = new URL(response.url())
    if (status < 400 || !url.pathname.startsWith('/api/')) return
    const header = response.headers()['x-correlation-id'] ?? '—'
    const keep = (code: string, reference: string) => {
      answers.push({ at: new Date().toISOString(), method: response.request().method(), address: url.pathname, status, code, reference })
      if (answers.length > SERVER_ANSWERS_KEPT) answers.shift()
    }
    const json = (response.headers()['content-type'] ?? '').includes('json')
    if (!json) { keep('—', header); return }
    response.json().then(
      (body: { code?: unknown; reference?: unknown }) => keep(typeof body?.code === 'string' ? body.code : '—', typeof body?.reference === 'string' ? body.reference : header),
      () => keep('—', header))
  })
})

test.afterEach(async ({ page }, testInfo) => {
  const answers = serverAnswers.get(page) ?? []
  if (testInfo.status === testInfo.expectedStatus || answers.length === 0) return
  const lines = answers.map((a) => `${a.at} ${a.method} ${a.address} -> ${a.status} code=${a.code} reference=${a.reference}`)
  console.log(`Server error answers during "${testInfo.title}" (newest last, at most ${SERVER_ANSWERS_KEPT}):\n  ${lines.join('\n  ')}`)
  await testInfo.attach('server-error-answers', { body: lines.join('\n'), contentType: 'text/plain' })
})

const accountButton = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Account: / })

/**
 * The page has loaded once the app's own code has run. main.tsx loads the app with import(), after the browser's
 * load event, so that event says nothing about the app (task 0023 follow-up: a blank page at the role switch when
 * this machine briefly froze while the code was still arriving). mount() in r7/entry.tsx marks <html> with r7-html.
 */
async function appLoaded(page: Page) {
  await page.waitForFunction(() => document.documentElement.classList.contains('r7-html'), undefined, { timeout: 15000 })
}
async function openApp(page: Page, url: string) {
  await page.goto(url)
  await appLoaded(page)
}
async function reloadApp(page: Page) {
  await page.reload()
  await appLoaded(page)
}
/** Signed in: the app has loaded the session and the top bar shows the account button. */
async function signedIn(page: Page) {
  await appLoaded(page)
  await expect(accountButton(page)).toBeVisible({ timeout: 15000 })
}

async function openAccountMenu(page: Page) {
  const button = accountButton(page)
  await signedIn(page)
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
  const menu = page.getByRole('dialog', { name: 'Account menu' })
  await expect(menu).toBeVisible()
  return menu
}

/** Task 0127: the account button reads "Account: <name>, <organisation · entity>. <roles>" (the visible text in its name). */
function accountLabel(expected: string): RegExp {
  const at = expected.indexOf(', ')
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${esc(expected.slice(0, at))}, [^.]+\\. ${esc(expected.slice(at + 2))}$`)
}

async function selectRole(page: Page, role: string) {
  const expected = accountLabel(ACCOUNT_BY_ROLE[role])
  await signedIn(page)
  if (!expected.test((await accountButton(page).getAttribute('aria-label')) ?? '')) {
    const menu = await openAccountMenu(page)
    const roleSelect = menu.getByLabel('Local test role')
    await expect(roleSelect).toBeVisible()
    // Selecting a role reloads the page with the new local test identity.
    await Promise.all([page.waitForEvent('load'), roleSelect.selectOption({ label: role })])
    await signedIn(page)
  }
  // Wait for the actual principal: the account button names the person and role, never the login ID.
  await expect(accountButton(page)).toHaveAttribute('aria-label', expected, { timeout: 15000 })
  await expect(page.getByRole('banner')).not.toContainText('local-')
  await expect(page.getByRole('banner').getByRole('navigation', { name: 'Areas' }).getByRole('button', { name: new RegExp(`^${AREA_TAB_BY_ROLE[role]}( .+)?$`) }))
    .toHaveAttribute('aria-current', 'page')
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const screenshot = await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true, animations: 'disabled' })
  await testInfo.attach(name, { body: screenshot, contentType: 'image/png' })
}

/** An area button; it may carry a count of things needing attention ("Platform operations 2 need attention"). */
const areaTab = (page: Page, name: string) => page.getByRole('banner').getByRole('navigation', { name: 'Areas' }).getByRole('button', { name: new RegExp(`^${name}( .+)?$`) })

/** Opening the app without an address lands on the person's first area (Records for search roles). */
async function expectLanding(page: Page, area: string) {
  await openApp(page, '/')
  await expect(areaTab(page, area)).toHaveAttribute('aria-current', 'page', { timeout: 15000 })
}

/** Roles without SEARCH_RECORDS: they land on their own area, have no Records tab, and the Records address shows the access page. */
async function expectNoRecordsAccess(page: Page, testInfo: TestInfo, ownArea: string) {
  await expectLanding(page, ownArea)
  await expect(areaTab(page, 'Records')).toHaveCount(0)
  const back = await page.evaluate(() => window.location.hash)
  await page.evaluate(() => { window.location.hash = '#/workspace/search' })
  await expect(page.getByRole('heading', { name: /This page isn.t part of your role/ })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await expect(page.getByText(/enforced by the server|only reflects it/)).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Search records' })).toBeHidden()
  await capture(page, testInfo, 'records-not-assigned')
  await page.evaluate((h) => { window.location.hash = h }, back)
}

/**
 * Task 0112 item 9 (task 0110): a Business admin lands on Records and reads it only: the lede says what they can do;
 * Download, Print and Quarantine show greyed with "Ask a Document steward" in the viewer. Then goes to their own area.
 */
async function expectReadOnlyRecords(page: Page, testInfo: TestInfo, adminArea: string) {
  await expectLanding(page, 'Records')
  await expect(page.getByText('You can read Standard and Confidential documents and add notes and tags. Downloads, prints and level changes go to a steward.')).toBeVisible({ timeout: 15000 })
  await expect(searchBox(page)).toBeVisible()
  await capture(page, testInfo, 'records-business-admin')
  await areaTab(page, adminArea).click()
  await expect(areaTab(page, adminArea)).toHaveAttribute('aria-current', 'page')
}

/**
 * Admin › Roles and permissions (task 0008; task 0116: People & roles is part of it): the roles with the guidance, the
 * permissions saved with Save changes, and a card that fails to load.
 */
async function businessAdminChecks(page: Page, testInfo: TestInfo) {
  await adminTab(page, 'Roles and permissions')
  const people = page.getByRole('table', { name: 'Roles' })
  await expect(people).toContainText('Name in your sign-in system')
  await expect(people).toContainText('Can change in Vero')
  // Task 0025: Restricted steward is listed too, read-only (No).
  await expect(people.locator('tbody tr')).toHaveCount(5)
  await expect(people.locator('tbody tr').filter({ hasText: 'RESTRICTED_STEWARD' })).toContainText('No')
  await expect(people.locator('tbody')).not.toContainText(/Platform operations/i)
  await expect(page.getByText(/Claim value/)).toHaveCount(0)
  await expect(page.getByText(/To give someone a role,/)).toBeVisible()
  // Task 0120 item 8: the guidance names no sign-in product (no outside product name in this test either).
  await expect(page.getByText(/sign-in system \(|sign-in system such as/i)).toHaveCount(0)

  const print = page.getByRole('switch', { name: 'Business user: Print' })
  await expect(print).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/Baseline|PRINT_DOCUMENT|PERMANENT_REDACTION/)).toHaveCount(0)
  await expect(page.getByRole('table', { name: 'What each role may do' }).locator('tbody tr').first()).toContainText('Always on')
  const before = await print.getAttribute('aria-checked')
  // Task 0035: the role rules as they were, put back through the API if a step below stops halfway.
  const rolesNow = async () => (await (await page.request.get('/api/v1/admin/role-capabilities', { headers: ADMIN_HEADERS })).json() as { roles: Record<string, Record<string, boolean>> }).roles
  const savedRoles = await rolesNow()
  try {
    for (const _ of [0, 1]) {
      // Change, save, then change back and save again, so the role rules end as they started.
      await print.click()
      await page.getByRole('button', { name: 'Save changes', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Permissions saved' }).last()).toBeVisible({ timeout: 15000 })
    }
    await expect(print).toHaveAttribute('aria-checked', before ?? 'false')
  } finally {
    if (JSON.stringify(await rolesNow()) !== JSON.stringify(savedRoles)) {
      const r = await page.request.put('/api/v1/admin/role-capabilities', { headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }, data: { roles: savedRoles } })
      expect(r.ok(), 'putting the role rules back').toBeTruthy()
    }
  }

  // A card that fails to load: plain words, a reference, and Try again reloads only that card.
  let fail: 'plain' | 'busy' | 'network' | null = 'plain'
  await page.route('**/api/v1/admin/role-capabilities', (route) => {
    if (!fail || route.request().method() !== 'GET') return route.continue()
    if (fail === 'network') return route.abort('internetdisconnected')
    if (fail === 'busy') return route.fulfill({ status: 503, headers: { 'Retry-After': '7', 'X-Correlation-Id': 'tour-ref-busy' },
      json: { code: 'SDV-SYS-018', message: 'HikariPool-1 - Connection is not available, request timed out', reference: 'tour-ref-busy', timestamp: '2026-11-22T10:00:00Z' } })
    return route.fulfill({ status: 500, json: { message: 'ApiRequestError: not mocked' } })
  })
  await adminTab(page, 'Notifications')
  await adminTab(page, 'Roles and permissions')
  const card = page.getByRole('alert', { name: "Roles & permissions didn't load" })
  await expect(card).toBeVisible({ timeout: 15000 })
  await expect(card).toContainText('Something went wrong in Vero.')
  await expect(card).toContainText('The rest of the page still works.')
  await expect(card).toContainText('Ref ')
  await expect(page.getByText(/ApiRequestError|not mocked/)).toHaveCount(0)
  await capture(page, testInfo, 'card-error')
  // Task 0044: a 5xx (busy, SDV-SYS-018) shows Vero's fault, the Retry-After seconds, the reference and the code,
  // never the server's text; no answer at all shows the network words.
  fail = 'busy'
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect(card).toContainText('Something went wrong in Vero. Vero is too busy to take this request just now. Try again in 7 seconds.', { timeout: 15000 })
  await expect(card).toContainText('Ref tour-ref-busy.')
  await expect(card).toContainText('(SDV-SYS-018)')
  await expect(page.getByText(/HikariPool|Connection is not available/)).toHaveCount(0)
  await capture(page, testInfo, 'card-error-busy')
  fail = 'network'
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect(card).toContainText('Vero can’t be reached. Check your connection.', { timeout: 15000 })
  await expect(card).not.toContainText('Ref ')
  await capture(page, testInfo, 'card-error-network')
  fail = null
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('switch', { name: 'Business user: Print' })).toBeVisible({ timeout: 15000 })
  await page.unroute('**/api/v1/admin/role-capabilities')
}

// ---- Keeping documents, Search fields, Record title (task 0009) ----

const ADMIN_HEADERS = { 'X-SDV-Tenant-Id': 'bd960ee9-9d54-5053-9958-92aaa54893a6', 'X-SDV-Subject': 'local-business-admin', 'X-SDV-Roles': 'BUSINESS_ADMIN' }
/** A demo record with First Name Ava and Last Name Patel (seeded with -FreshTestData). */
const titleRecord = process.env.SDV_DEMO_TITLE_CONTRACT ?? '300000000076'
/** Task 0116: Admin's pages sit in groups (Access · Records rules · Oversight); the group first, then the page. */
const ADMIN_GROUP_OF: Record<string, string> = {
  'Roles and permissions': 'Access', Notifications: 'Access', 'Search fields': 'Records rules', 'Keeping documents': 'Records rules',
  'Legal holds': 'Oversight', Restrictions: 'Oversight', 'Decisions made': 'Oversight', Reports: 'Oversight', 'Audit reports': 'Oversight', Licence: 'Oversight',
}
async function adminTab(page: Page, name: string) {
  await page.getByRole('tablist', { name: 'Admin groups' }).getByRole('tab', { name: ADMIN_GROUP_OF[name], exact: true }).click()
  const tab = page.getByRole('tablist', { name: 'Admin sections' }).getByRole('tab', { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  return tab
}

/** Fills in a keeping rule in "Changing the rule" (task 0116: a form on the page). amount is ignored for Forever. */
async function startKeepingRule(page: Page, amount: string, unit: 'years' | 'months' | 'days' | 'forever', why: string) {
  const panel = page.getByRole('region', { name: 'Changing the rule' })
  await panel.getByLabel('Unit').selectOption(unit)
  if (unit !== 'forever') await panel.getByLabel('How many').fill(amount)
  await panel.getByLabel('Why this changed').fill(why)
  await panel.getByLabel('This change has been approved').check()
  return panel
}

/** Saving a keeping rule adds permanent rows to Earlier rules, so that step only runs with SDV_KEEPING_RULE_REGRESSION=1. */
const keepingRegression = process.env.SDV_KEEPING_RULE_REGRESSION === '1'

/** The rule in use reads in words and the new rule form explains itself. Opt-in: a new rule in years saves and the rule before it is listed under Earlier rules; the earlier rule is then put back. */
async function keepingDocumentsChecks(page: Page, testInfo: TestInfo) {
  await adminTab(page, 'Keeping documents')
  const current = page.getByRole('region', { name: 'Rule in use' }).locator('.adm-big')
  await expect(current).toHaveText(/^Keep (forever|for )/, { timeout: 15000 })
  await expect(page.getByText(/Superseded|Version \d|Indefinite/)).toHaveCount(0)
  await expect(page.getByText('Counted from the day each document arrives.')).toBeVisible()
  const before = (await current.innerText()).trim()

  const panel = await startKeepingRule(page, '7', 'years', 'e2e tour: seven years')
  await expect(panel).toContainText('2,555 days. Or choose “Forever”.')
  await capture(page, testInfo, 'keeping-documents-new-rule')
  // Saving adds two rows to Earlier rules that can never be removed, so it only runs on request (owner, 2026-11-18).
  if (!keepingRegression) {
    await panel.getByRole('button', { name: 'Cancel' }).click()
    await expect(panel.getByLabel('This change has been approved')).not.toBeChecked()
    await expect(current).toHaveText(before)
    return
  }
  await panel.getByRole('button', { name: 'Start new rule' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'New rule in use' }).last()).toBeVisible({ timeout: 15000 })
  await expect(current).toHaveText('Keep for 7 years')
  const inUse = page.getByRole('region', { name: 'Rule in use' })
  await expect(inUse).toContainText('e2e tour: seven years')
  // The person's name is kept with each new rule (task 0019 follow-up); never the sign-in ID.
  await expect(inUse).toContainText('Priya Natarajan')
  await page.getByRole('button', { name: /^Earlier rules/ }).click()
  const earlier = page.getByRole('table', { name: 'Earlier rules' })
  await expect(earlier.locator('tbody tr').first()).toContainText(before)
  await capture(page, testInfo, 'keeping-documents-earlier-rules')

  // Put the earlier rule back (rules are never edited, so this is one more rule in the list).
  const m = /^Keep for ([\d,]+) (year|month|day)s?$/.exec(before)
  const back = await startKeepingRule(page, m ? m[1].replace(/,/g, '') : '', m ? (`${m[2]}s` as 'years' | 'months' | 'days') : 'forever', 'e2e tour: back to the earlier rule')
  await back.getByRole('button', { name: 'Start new rule' }).click()
  await expect(current).toHaveText(before, { timeout: 15000 })
}

/** Search fields: words only, a match change saves, drag reorder saves, and the Record title is set. Returns what to put back. */
async function searchFieldsChecks(page: Page, testInfo: TestInfo) {
  const sources = await (await page.request.get('/api/v1/admin/metadata-sources', { headers: ADMIN_HEADERS })).json() as { sourceId: string; displayName: string }[]
  // The demo source by name: a test sending system added by the IT tour must not be picked instead.
  const sourceId = (sources.find((s) => s.displayName === 'Redaction Service') ?? sources[0]).sourceId
  const path = (what: string) => `/api/v1/admin/metadata-sources/${sourceId}/${what}`
  const storedOrder = await (await page.request.get(path('display-order'), { headers: ADMIN_HEADERS })).json() as string[]
  type FieldDefinition = { fieldKey: string; displayLabel: string; fieldType: string; required: boolean; businessIdentifier: boolean; searchable: boolean; normalization: string; searchMode: string; validationRulesJson: string; active: boolean }
  const readFields = async () => (await (await page.request.get(`/api/v1/admin/ingestion-sources/${sourceId}/metadata-fields`, { headers: ADMIN_HEADERS })).json() as FieldDefinition[]).filter((f) => f.active)
  const fields = await readFields()
  const savedLoanType = fields.find((f) => f.fieldKey === 'loanType')
  const saved = {
    // No stored order means label order (A to Z); the server only accepts a full list, so that is what is put back.
    order: storedOrder.length ? storedOrder : [...fields].sort((a, b) => a.displayLabel.localeCompare(b.displayLabel, undefined, { sensitivity: 'base' }) || a.fieldKey.localeCompare(b.fieldKey)).map((f) => f.fieldKey),
    title: await (await page.request.get(path('record-title'), { headers: ADMIN_HEADERS })).json() as string[],
  }
  const restore = async () => {
    for (const [what, fieldKeys] of [['display-order', saved.order], ['record-title', saved.title]] as const) {
      const r = await page.request.put(path(what), { headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }, data: { fieldKeys } })
      expect(r.ok(), `restoring ${what}`).toBeTruthy()
    }
    // Task 0035: Loan Type's match too, if a step stopped between changing it and changing it back.
    const now = (await readFields()).find((f) => f.fieldKey === 'loanType')
    if (savedLoanType && now && (now.searchMode !== savedLoanType.searchMode || now.normalization !== savedLoanType.normalization)) {
      const s = savedLoanType
      const r = await page.request.put(`/api/v1/admin/ingestion-sources/${sourceId}/metadata-fields/loanType`, { headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }, data: {
        displayLabel: s.displayLabel, fieldType: s.fieldType, required: s.required, businessIdentifier: s.businessIdentifier, searchable: s.searchable,
        normalization: s.normalization, searchMode: s.searchMode, validationRules: JSON.parse(s.validationRulesJson || '{}') } })
      expect(r.ok(), 'restoring how Loan Type matches').toBeTruthy()
    }
  }

  await adminTab(page, 'Search fields')
  const table = page.getByRole('table', { name: 'Search fields' })
  await expect(table).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: /Reorder/ })).toHaveCount(0)
  await expect(page.getByText(/current UI|Field key|DIGITS_ONLY|PARTIAL|PREFIX/)).toHaveCount(0)
  await expect(page.getByText(/^Records per page: \d+ \(most 50\)$/)).toBeVisible()
  // Task 0020 (item 5): the sending-system picker is wide enough for every name (no name cut off).
  const picker = page.getByLabel('Sending system')
  // Task 0041: the page opens on the first sending system by key (loan-origination now comes before
  // redaction-service), so the checks below choose the demo source they are written for.
  if (await picker.count()) await picker.selectOption({ label: 'Redaction Service' })
  if (await picker.count()) {
    const fits = await picker.evaluate((el: HTMLSelectElement) => {
      const probe = document.createElement('span')
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(el).font}`
      document.body.append(probe)
      const widest = Math.max(...[...el.options].map((o) => { probe.textContent = o.text; return probe.offsetWidth }))
      probe.remove()
      const cs = getComputedStyle(el)
      const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      return room >= widest || el.clientWidth >= (el.closest('.v-page, main')?.clientWidth ?? Infinity) - 64
    })
    expect(fits, 'the sending-system picker shows the full name').toBeTruthy()
  }
  await expect(table.locator('tbody tr').filter({ hasText: 'Contract Number' })).toContainText('Identifier · always searchable')

  // How it matches: change Loan Type to Starts with, save, then put it back (task 0078: Last Name is sensitive: the whole value only).
  const lastName = table.locator('tbody tr').filter({ hasText: 'Last Name' })
  await expect(lastName.locator('td[data-label="How it matches"]')).toHaveText('Whole value only, any case')
  const loanType = table.locator('tbody tr').filter({ hasText: 'Loan Type' })
  // Task 0116: how a field matches is chosen in the table; the Edit panel still has it too.
  const match = loanType.getByRole('combobox', { name: 'How Loan Type matches' })
  const originalMatch = await match.inputValue()
  const choose = async (mode: string) => {
    await match.selectOption(mode)
    await expect(page.getByRole('status').filter({ hasText: 'Field saved' }).last()).toBeVisible({ timeout: 15000 })
  }
  try {
    await choose('PREFIX')
    await expect(match).toHaveValue('PREFIX')
    await choose(originalMatch)
    await expect(match).toHaveValue(originalMatch)

    // Task 0077: a name is sensitive; with documents stored it is locked, and the editor says so before saving.
    await expect(lastName).toContainText('Sensitive')
    await lastName.getByRole('button', { name: 'Edit Last Name' }).click()
    const editor = page.getByRole('dialog', { name: 'Last Name' })
    await expect(editor.getByRole('switch', { name: 'Sensitive' })).toBeDisabled()
    await expect(editor.getByRole('radio'), 'no search by a part of a sensitive field (task 0079)').toHaveCount(0)
    await expect(editor.getByText(/are locked[.]$/)).toBeVisible()
    await capture(page, testInfo, 'search-field-locked')
    await editor.getByRole('button', { name: 'Cancel' }).click()
    // The field list: what is exported comes back as "already there"; nothing is imported.
    const exported = await page.request.get('/api/v1/admin/case-fields/export', { headers: ADMIN_HEADERS })
    expect(exported.ok()).toBeTruthy()
    await page.getByLabel('Field list file to import').setInputFiles({ name: 'vero-field-list.json', mimeType: 'application/json', buffer: await exported.body() })
    const report = page.getByRole('alertdialog', { name: 'Import this field list?' })
    await expect(report.getByText(/^0 new, [0-9]+ already there, 0 in conflict[.]/)).toBeVisible({ timeout: 15000 })
    await expect(report.getByRole('button', { name: 'Import new fields' })).toBeDisabled()
    await capture(page, testInfo, 'field-list-import')
    await report.getByRole('button', { name: 'Cancel' }).click()

    // Drag the last field above the first one.
    const labels = () => table.locator('tbody tr td.lead strong').allInnerTexts()
    const start = await labels()
    const moved = start[start.length - 1]
    const handle = table.getByRole('button', { name: new RegExp(`^Move ${moved}\\.`) })
    const from = (await handle.boundingBox())!
    const to = (await table.locator('tbody tr').first().boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2, to.y + 4, { steps: 12 })
    await page.mouse.up()
    await expect(page.getByRole('status').filter({ hasText: 'Field order saved' }).last()).toBeVisible({ timeout: 15000 })
    const order = [moved, ...start.slice(0, -1)]
    expect(await labels()).toEqual(order)

    // Record title: Last Name + First Name.
    await page.getByLabel('Record title, first field').selectOption({ label: 'Last Name' })
    await page.getByLabel('Record title, second field').selectOption({ label: 'First Name' })
    await page.getByRole('region', { name: 'Record title' }).getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Record title saved' }).last()).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'search-fields-changed')

    // A business user sees the new order in Filters and the new title on Records (results, Recently viewed) and the viewer.
    await selectRole(page, 'Business User')
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await page.getByRole('button', { name: /^Filters/ }).click()
    // Task 0035: the panel opens only once the search fields have loaded, and the labels were read at once (report
    // 0033: an empty list, so searchable[0] was undefined). Wait for the panel to list the moved field first.
    await expect(page.getByRole('dialog', { name: 'All filters' })).toBeVisible({ timeout: 15000 })
    const fieldLabel = page.locator('.rc-filter-fields .v-field > span')
    await expect(fieldLabel.first(), 'the Filters panel lists the moved field first').toHaveText(new RegExp(`^${moved.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), { timeout: 15000 })
    const filterLabels = await fieldLabel.allInnerTexts()
    const searchable = order.filter((label) => filterLabels.some((t) => t.startsWith(label)))
    expect(filterLabels.map((t) => searchable.find((label) => t.startsWith(label)))).toEqual(searchable)
    expect(searchable[0]).toBe(moved)
    await page.locator('.rc-filter-fields input').first().press('Escape')
    await expect(page.getByRole('dialog', { name: 'All filters' })).toHaveCount(0)

    await openViewerFor(page, titleRecord)
    await expect(viewer(page)).toContainText('Patel Ava')
    await page.getByRole('button', { name: 'Back to records' }).click()
    const inspector = recordPanel(page).or(page.getByRole('dialog').filter({ hasText: titleRecord }))
    await expect(inspector.getByRole('heading', { name: 'Patel Ava' })).toBeVisible()
    await capture(page, testInfo, 'records-record-title')
    const drawer = page.getByRole('dialog').filter({ hasText: titleRecord })
    if (await drawer.isVisible().catch(() => false)) await drawer.getByRole('button', { name: 'Close', exact: true }).click()
    await areaTab(page, 'Records').click()
    // Task 0119: the Records tab keeps the last search (task 0112); Clear brings the start and Recently viewed back.
    await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Clear', exact: true }).click()
    const recent = page.getByRole('region', { name: 'Recently viewed' }).getByRole('listitem').first()
    await expect(recent).toContainText(titleRecord, { timeout: 15000 })
    await expect(recent).toContainText('Patel Ava')
    await capture(page, testInfo, 'home-record-title')
  } finally {
    await restore()
  }
  // Back to the default title: the first preview field, A to Z (First Name).
  await reloadApp(page)
  await expect(page.getByRole('region', { name: 'Recently viewed' }).getByRole('listitem').first()).toContainText(/Ava/, { timeout: 15000 })
}

// ---- IT: Integrations and Storage (task 0010) ----

const IT_HEADERS = { 'X-SDV-Tenant-Id': 'bd960ee9-9d54-5053-9958-92aaa54893a6', 'X-SDV-Subject': 'local-tenant-it', 'X-SDV-Roles': 'IT_ADMIN' }
/** Saving a new sending system or volume adds rows that can't be deleted, so it only runs with SDV_ADMIN_CREATE_REGRESSION=1. */
const createRegression = process.env.SDV_ADMIN_CREATE_REGRESSION === '1'
/** Test folders live under the repository's .runtime folder only (the tour runs from frontend/sdv-ui). */
const tourRuntime = path.resolve(process.cwd(), '..', '..', '.runtime', 'ui-checks', '0010')
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14)
const tenantTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: new RegExp(`^${name}( needs attention)?$`) })
const visible = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true })

/** Integrations: status lines, detail in words, pause asks first, and the three-step add. */
async function integrationsChecks(page: Page, testInfo: TestInfo) {
  await tenantTab(page, 'Sending systems').click()
  const list = page.getByRole('region', { name: 'Sending systems' })
  const item = list.getByRole('button', { name: /Redaction Service/ })
  await expect(item).toContainText(/Working · last delivery|Waiting for the first delivery/, { timeout: 15000 })
  // Task 0041: the list is in key order, and loan-origination now comes before redaction-service: choose it first.
  await item.click()
  const detail = page.getByRole('region', { name: 'Redaction Service' })
  await expect(detail).toContainText('Sends documents to Vero through the API.')
  await expect(detail).toContainText(/\d+ deliver(y|ies), \d+ documents?\./)
  const sends = page.getByRole('table', { name: 'What it sends' })
  await expect(sends).toContainText('Text, digits only')
  await expect(sends).toContainText('Yes · exact match')
  await expect(visible(page, /Not exposed|OAUTH2_CLIENT_CREDENTIALS|DIGITS_ONLY|Monitoring/)).toHaveCount(0)
  await expect(page.getByText('Vero stores only where the secret is kept, never the secret.')).toBeVisible()
  // Limits are numbers (task 0019 follow-up): the system's own, never above the standard the server sends.
  const standard = await (await page.request.get('/api/v1/admin/ingestion-sources/standard-limits', { headers: IT_HEADERS })).json() as Record<string, number>
  const redactionServiceLimits = ((await (await page.request.get('/api/v1/admin/ingestion-sources', { headers: IT_HEADERS })).json()) as { displayName: string; limits?: Record<string, number | null> | null }[])
    .find((s) => s.displayName === 'Redaction Service')?.limits ?? {}
  const inUse = (key: string) => Math.min(redactionServiceLimits[key] ?? standard[key], standard[key])
  expect(standard.maxPagesPerPdf, 'standard limits from the server').toBeGreaterThan(0)
  await expect(visible(page, "Vero's standard limit")).toHaveCount(0)
  const limitsCard = detail.locator('.int-kv')
  await expect(limitsCard).toContainText(`Most pages in one PDF${inUse('maxPagesPerPdf').toLocaleString('en-US')} pages`)
  await expect(limitsCard).toContainText(`Most documents${inUse('maxDocumentsPerSubmission').toLocaleString('en-US')} documents`)
  await expect(limitsCard).toContainText(`Wait for missing documents${inUse('incompleteAttentionHours').toLocaleString('en-US')} hours`)
  await expect(limitsCard).toContainText(/Largest PDF[\d,.]+ MB/)
  await capture(page, testInfo, 'integrations')

  // Pause asks first, then shows "Paused since…"; start again afterwards (and always put the status back).
  const sources = await (await page.request.get('/api/v1/admin/ingestion-sources', { headers: IT_HEADERS })).json() as { sourceId: string; displayName: string; status: string; authType: string; credentialReference: string; limits: unknown }[]
  const redactionService = sources.find((s) => s.displayName === 'Redaction Service')!
  try {
    await detail.getByRole('button', { name: 'Pause receiving' }).click()
    const ask = page.getByRole('alertdialog', { name: 'Pause receiving from Redaction Service?' })
    await expect(ask).toContainText('While paused, Vero refuses deliveries from this system. It will need to send them again.')
    await capture(page, testInfo, 'integrations-pause-asks')
    await ask.getByRole('button', { name: 'Pause receiving' }).click()
    await expect(item).toContainText(/Paused since \d+ \w+ \d{4}/, { timeout: 15000 })
    await detail.getByRole('button', { name: 'Start receiving' }).click()
    await expect(item).toContainText(/Working/, { timeout: 15000 })
  } finally {
    const now = await (await page.request.get('/api/v1/admin/ingestion-sources', { headers: IT_HEADERS })).json() as { sourceId: string; status: string }[]
    if (redactionService.status === 'ACTIVE' && now.find((s) => s.sourceId === redactionService.sourceId)?.status !== 'ACTIVE') {
      const r = await page.request.put(`/api/v1/admin/ingestion-sources/${redactionService.sourceId}`, { headers: { ...IT_HEADERS, 'Content-Type': 'application/json' }, data: { displayName: redactionService.displayName, status: 'ACTIVE', authType: redactionService.authType, credentialReference: redactionService.credentialReference, limits: redactionService.limits } })
      expect(r.ok(), 'starting Redaction Service again').toBeTruthy()
    }
  }

  // Three-step add with two fields.
  const id = stamp()
  // Task 0020 (item 3): on a wide screen the panel lies over the page; the detail card behind it keeps its width.
  const sendsTable = page.getByRole('table', { name: 'What it sends' })
  const wideScreen = (page.viewportSize()?.width ?? 0) >= 1024
  const before = wideScreen ? await sendsTable.boundingBox() : null
  await list.getByRole('button', { name: 'Add', exact: true }).click()
  const editor = page.getByRole('dialog').filter({ hasText: 'Add a sending system' })
  if (before) {
    await expect(editor).toBeVisible()
    const after = await sendsTable.boundingBox()
    expect(after?.width, 'the detail table keeps its width behind the panel').toBeCloseTo(before.width, 0)
    expect(after?.x).toBeCloseTo(before.x, 0)
  }
  await editor.getByLabel('Name', { exact: true }).fill(`Tour test system ${id}`)
  await editor.getByLabel('Source key').fill(`tour-${id}`)
  await expect(editor).toContainText('It can’t change later.')
  await capture(page, testInfo, 'integrations-add-1')
  await editor.getByRole('button', { name: 'Next' }).click()
  for (const [label, key, kind] of [['Policy number', 'policyNumber', 'Text, digits only'], ['Holder name', 'holderName', 'Text, spaces trimmed']]) {
    await editor.getByRole('button', { name: 'Add a field' }).click()
    const field = editor.locator('fieldset.int-field').last()
    await field.getByLabel('Label').fill(label)
    await field.getByLabel('Key it sends').fill(key)
    await field.getByLabel('Kind of value').selectOption({ label: kind })
  }
  await editor.locator('fieldset.int-field').first().getByLabel('Required').check()
  await expect(editor).toContainText('Changing a field later affects new deliveries only.')
  await capture(page, testInfo, 'integrations-add-2')
  await editor.getByRole('button', { name: 'Next' }).click()
  await editor.getByRole('radio', { name: /^Signed token/ }).check()
  await editor.getByLabel('Where the secret is kept').fill('vault/tour-test-client')
  await capture(page, testInfo, 'integrations-add-3')
  await expect(editor.getByRole('button', { name: 'Save as paused' })).toBeEnabled()
  if (!createRegression) {
    await editor.getByRole('button', { name: 'Close' }).click()
    return
  }
  await editor.getByRole('button', { name: 'Save as paused' }).click()
  await expect(editor).toHaveCount(0, { timeout: 15000 })
  const added = list.getByRole('button', { name: new RegExp(`Tour test system ${id}`) })
  await expect(added).toContainText(/Paused since/)
  await expect(page.getByRole('table', { name: 'What it sends' }).locator('tbody tr')).toHaveCount(2, { timeout: 15000 })
  await capture(page, testInfo, 'integrations-added-paused')
}

/** Storage: roles in words, banner wording, and the add steps with an unwritable and a writable folder. */
async function storageChecks(page: Page, testInfo: TestInfo) {
  await tenantTab(page, 'Storage').click()
  const demo = page.getByRole('row', { name: 'primary-a' })
  await expect(demo).toContainText('In use, new documents go here', { timeout: 15000 })
  await expect(demo).toContainText(/\d+%/)
  await expect(demo).toContainText(/Warns at \d+% · stops at \d+%/)
  await expect(visible(page, /^ACTIVE$|^STANDBY$|Priority/)).toHaveCount(0)
  await capture(page, testInfo, 'storage')

  // Banner wording, with the server's answer changed in the browser only: 82% full, with and without a standby volume.
  for (const withStandby of [true, false]) {
    await page.route('**/api/v1/admin/storage-volumes', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const real = await (await route.fetch()).json() as { volume: Record<string, unknown>; capacity: Record<string, unknown> | null; warningThresholdReached: boolean }[]
      const first = { ...real[0], capacity: { ...real[0].capacity, usedPercent: 82 }, warningThresholdReached: true }
      const standby = { ...real[0], volume: { ...real[0].volume, volumeId: '00000000-0000-0000-0000-0000000000b2', displayName: 'primary-b', priority: Number(real[0].volume.priority) + 1 }, warningThresholdReached: false }
      await route.fulfill({ json: withStandby ? [first, standby] : [first] })
    })
    await tenantTab(page, 'Sending systems').click()
    await tenantTab(page, 'Storage').click()
    const banner = page.getByRole('alert').filter({ hasText: 'primary-a is 82% full.' })
    await expect(banner).toBeVisible({ timeout: 15000 })
    await expect(banner).toHaveText(withStandby
      ? 'primary-a is 82% full. At 95% it stops accepting documents and Vero switches to primary-b. Add space or a new volume before then.'
      : 'primary-a is 82% full. At 95% Vero stops accepting new documents. Add space or a new volume before then.')
    if (withStandby) await expect(page.getByRole('row', { name: 'primary-b' })).toContainText('Standby, used when primary-a fills up')
    await capture(page, testInfo, withStandby ? 'storage-banner-standby' : 'storage-banner-no-standby')
    await page.unroute('**/api/v1/admin/storage-volumes')
  }

  // Task 0020 (item 4): a volume IT set offline, which Vero doesn't measure, reads as Platform operations sees it, with no warning tone.
  await page.route('**/api/v1/admin/storage-volumes', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const real = await (await route.fetch()).json() as { volume: Record<string, unknown> }[]
    const offline = { ...real[0], volume: { ...real[0].volume, volumeId: '00000000-0000-0000-0000-0000000000c3', displayName: 'offline-x', state: 'OFFLINE' },
      capacity: null, observationError: null, warningThresholdReached: false, stopWriteThresholdReached: false }
    await route.fulfill({ json: [real[0], offline] })
  })
  await tenantTab(page, 'Sending systems').click()
  await tenantTab(page, 'Storage').click()
  const offlineRow = page.getByRole('row', { name: 'offline-x' })
  await expect(offlineRow.locator('td[data-label="How full"]')).toHaveText('Offline (set by IT)', { timeout: 15000 })
  await expect(offlineRow).not.toContainText('can’t be read')
  await expect(offlineRow.locator('.v-dot')).toHaveClass(/^v-dot\s*$/)
  await expect(page.getByRole('alert').filter({ hasText: 'offline-x' })).toHaveCount(0)
  await capture(page, testInfo, 'storage-offline-on-purpose')
  await page.unroute('**/api/v1/admin/storage-volumes')
  await tenantTab(page, 'Sending systems').click()
  await tenantTab(page, 'Storage').click()

  // Add a volume: an unwritable folder (a path through a file) is refused plainly; a writable one shows free space.
  fs.mkdirSync(tourRuntime, { recursive: true })
  const notAFolder = path.join(tourRuntime, 'not-a-folder.txt')
  fs.writeFileSync(notAFolder, 'Used by the screen tour as a folder Vero cannot write in.\n')
  const writable = path.join(tourRuntime, `volume-${stamp()}`)
  await page.getByRole('button', { name: 'Add volume' }).click()
  const add = page.getByRole('dialog', { name: 'Add a volume' })
  await add.getByLabel('Name', { exact: true }).fill('tour-volume')
  await add.getByRole('textbox', { name: /^Folder/ }).fill(path.join(notAFolder, 'volume'))
  await expect(add).toContainText('The folder cannot change later.')
  await capture(page, testInfo, 'storage-add-1')
  await add.getByRole('button', { name: 'Next' }).click()
  await expect(add.getByRole('alert')).toContainText('Vero can’t use this folder', { timeout: 15000 })
  await expect(add.getByRole('alert')).toContainText('Part of this path is a file, not a folder.')
  await expect(add.getByRole('button', { name: 'Next' })).toBeDisabled()
  await expect(add.getByText(/I have verified/)).toHaveCount(0)
  await capture(page, testInfo, 'storage-add-2-refused')
  await add.getByRole('button', { name: 'Back' }).click()
  await add.getByRole('textbox', { name: /^Folder/ }).fill(writable)
  await add.getByRole('button', { name: 'Next' }).click()
  await expect(add.getByRole('status').filter({ hasText: 'Vero can write here' })).toContainText(/free/, { timeout: 15000 })
  expect(fs.existsSync(writable), 'the check leaves nothing behind').toBeFalsy()
  await capture(page, testInfo, 'storage-add-2-writable')
  await add.getByRole('button', { name: 'Next' }).click()
  await expect(add.getByRole('radio', { name: /^Standby/ })).toBeVisible()
  await expect(add.getByRole('radio', { name: /^In use/ })).toBeVisible()
  await capture(page, testInfo, 'storage-add-3')
  if (!createRegression) {
    await add.getByRole('button', { name: 'Close' }).click()
    return
  }
  await add.getByRole('radio', { name: /^Standby/ }).check()
  await add.getByRole('button', { name: 'Add volume' }).click()
  await expect(add).toHaveCount(0, { timeout: 15000 })
  const created = page.getByRole('row', { name: 'tour-volume' }).last()
  await expect(created).toContainText('Standby, used when primary-a fills up')
  // Leave the test volume offline so it never receives documents.
  await created.getByRole('button', { name: /^Edit/ }).click()
  const edit = page.getByRole('dialog', { name: 'Edit tour-volume' })
  await edit.getByLabel('Takes new documents').selectOption('OFFLINE')
  await edit.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('row', { name: 'tour-volume' }).last()).toContainText('Offline', { timeout: 15000 })
}

// ---- Problems and Audit (task 0011) ----

/** Seeded by Seed-SDV-Demo-Records.ps1 -ProblemDemo (could not store, stuck) and earlier (missing documents). */
const problemDemo = { store: '300000000094', stuck: '300000000095', missing: '300000000096' }
const OPS_HEADERS = { 'X-SDV-Tenant-Id': 'bd960ee9-9d54-5053-9958-92aaa54893a6', 'X-SDV-Subject': 'local-platform-operations', 'X-SDV-Roles': 'PLATFORM_OPERATIONS_ADMIN' }

/** Problems: each filter, a detail with its three blocks and the note to copy; read-only for both roles. */
/**
 * Task 0074: the list of checks and the diagnostic bundle (a zip, recorded in the audit); nobody else gets them, and the
 * health address shows the list only to IT Admin and Platform operations.
 */
async function checksChecks(page: Page, headers: Record<string, string>) {
  const list = page.getByRole('region', { name: 'Checks' })
  const table = list.getByRole('table', { name: 'Checks list' })
  await expect(table.locator('tbody tr').filter({ hasText: 'Database version' })).toContainText('Working', { timeout: 15000 })
  await expect(table.locator('tbody tr').filter({ hasText: /^Storage/ })).toHaveCount(1)
  await expect(list).not.toContainText(/Bearer|eyJ|password/i)
  const [file] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: 'Download diagnostic bundle' }).click()])
  expect(file.suggestedFilename()).toMatch(/^vero-diagnostics-\d{4}-\d{2}-\d{2}\.zip$/)
  await expect(list).toContainText('The download is recorded in the audit.')
  // Task 0119: read as the IT admin; since task 0116 Platform operations reads the audit only inside a support session.
  const events = await (await page.request.get('/api/v1/operations/audit-events?limit=5&action=DIAGNOSTIC_BUNDLE_DOWNLOADED', { headers: IT_HEADERS })).json() as { events: unknown[] }
  expect(events.events.length).toBeGreaterThan(0)
  const business = { ...headers, 'X-SDV-Subject': 'local-business-user', 'X-SDV-Roles': 'BUSINESS_USER' }
  expect((await page.request.get('/api/v1/operations/checks', { headers: business })).status()).toBe(403)
  expect((await page.request.get('/api/v1/operations/diagnostic-bundle', { headers: business })).status()).toBe(403)
  // Task 0126: a code and its values, never the server's sentence; the screen picks the words.
  const answer = await (await page.request.get('/api/v1/operations/checks', { headers: IT_HEADERS })).json() as { checks: Record<string, unknown>[] }
  for (const c of answer.checks) expect(Object.keys(c).sort()).toEqual(['checkedAt', 'code', 'group', 'name', 'state', 'values'])
  const api = process.env.SDV_API_TARGET ?? 'http://127.0.0.1:8280'
  // Task 0119: the actuator's check list is IT's only since task 0110b (application.yml, roles: IT_ADMIN); Platform
  // operations sees the checks through /api/v1/operations inside a session.
  const mine = await (await page.request.get(`${api}/actuator/health/dependencies`, { headers: IT_HEADERS })).json() as { details?: Record<string, unknown> }
  expect(Object.keys(mine.details ?? {})).toContain('vero-schema')
  const theirs = await page.request.get(`${api}/actuator/health/dependencies`, { headers: business })
  expect(await theirs.text()).not.toContain('vero-schema')
  expect((await page.request.get(`${api}/actuator/health/dependencies`)).status()).toBe(401)
  expect(await (await page.request.get(`${api}/actuator/health/readiness`)).text()).not.toContain('databaseSchema')
}

/** Task 0075: the licence: state, use against the allowance; IT saves the usage file. Never a price. */
async function licenceChecks(page: Page, testInfo: TestInfo, area: 'Business administration' | 'IT') {
  if (area === 'IT') await page.getByRole('tablist', { name: area + ' sections' }).getByRole('tab', { name: 'About' }).click()
  else await adminTab(page, 'Licence')
  const licence = page.getByRole('region', { name: 'Licence' }).first()
  await expect(licence).toContainText('The licence is valid', { timeout: 15000 })
  const use = licence.getByRole('table', { name: 'Use this month' })
  await expect(use.locator('tbody tr')).toHaveCount(3)
  await expect(use).toContainText(/ of 100 GB/)
  await expect(licence).not.toContainText(/price|€|USD|[$]/i)
  if (area === 'IT') {
    // The demo data's first month is still running, so there is nothing to export yet (the file itself: UsageExportPostgresTest).
    await licence.getByRole('button', { name: 'Export usage' }).click()
    await expect(licence).toContainText('SDV-LIC-004')
  }
  await capture(page, testInfo, area === 'IT' ? 'it-licence' : 'licence')
}

async function problemsChecks(page: Page, testInfo: TestInfo, area: 'Platform operations' | 'IT') {
  // Task 0116: IT's problems are part of IT › Status; Platform operations keeps its Problems tab.
  await page.getByRole('tablist', { name: `${area} sections` }).getByRole('tab', { name: area === 'IT' ? /^Status/ : /^Problems/ }).click()
  await expect(page.getByRole('region', { name: 'Problems by kind' })).toBeVisible({ timeout: 15000 })
  const list = page.getByRole('table', { name: 'Problems list' })
  const chip = (label: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${label} · \\d+$`) })
  if (!(await list.waitFor({ timeout: 15000 }).then(() => true, () => false))) return missingDemoData(testInfo, 'no problems listed. Run .\\Seed-SDV-Demo-Records.ps1 -SourceDisplayName Redaction Service -ProblemDemo')
  // Task 0039: intake attempts with no known sending system (a failed sign-in, for example) are listed below Problems.
  const attempts = page.getByRole('region', { name: 'Unidentified intake attempts' })
  await expect(attempts.getByRole('heading', { name: /^Unidentified intake attempts · \d+$/ })).toBeVisible()
  await expect(attempts).not.toContainText(/Bearer|eyJ/)
  if (area === 'IT') await checksChecks(page, IT_HEADERS)
  // Task 0039 part 2: one line per caller address, address and code per minute, with how many times.
  const attemptsList = attempts.getByRole('table', { name: 'Unidentified intake attempts list' })
  if (await attemptsList.count() > 0) await expect(attemptsList.locator('thead th', { hasText: /^Times$/ })).toBeVisible()
  await expect(visible(page, /producer API|retry finali[sz]ation|Retry/)).toHaveCount(0)
  const expectations: [string, string, RegExp][] = [
    ['Could not store', problemDemo.store, /Vero couldn’t finish storing the file/],
    ['Stuck', problemDemo.stuck, /Still being stored after \d+ (day|hour)s?/],
    ['Missing documents', problemDemo.missing, /1 of 2 received/],
  ]
  for (const [label, record, what] of expectations) {
    await chip(label).click()
    const row = list.locator('tbody tr').filter({ hasText: record })
    if (!(await row.first().waitFor({ timeout: 10000 }).then(() => true, () => false))) { missingDemoData(testInfo, `no "${label}" problem for ${record}`); continue }
    await expect(row.first()).toContainText(what)
    await expect(row.first()).toContainText('Redaction Service')
    await capture(page, testInfo, `problems-${label.toLowerCase().replace(/\s+/g, '-')}`)
  }
  await chip('All').click()
  await expect(page.getByRole('button', { name: /Retry|Fix|Resolve/ })).toHaveCount(0)

  const storeRow = list.locator('tbody tr').filter({ hasText: problemDemo.store }).first()
  if (await storeRow.isVisible().catch(() => false)) {
    await storeRow.click()
    const panel = page.getByRole('dialog').filter({ hasText: 'What happened' })
    for (const heading of ['What happened', 'What it means', 'What you can do']) await expect(panel.getByRole('heading', { name: heading })).toBeVisible()
    // Task 0027 (0.4): admin views never name a file; the document is described instead.
    await expect(panel).toContainText(/Vero received a (\d+-page )?document from Redaction Service on \d+ \w+ and tried 3 times\./)
    await expect(panel).not.toContainText('.pdf')
    await expect(panel).toContainText('there is nothing to retry here')
    const note = panel.getByLabel('Note to copy')
    await expect(note).toContainText(`Record: Contract Number ${problemDemo.store}`)
    await expect(note).toContainText(/Document: received \d+ \w+.*Vero document ID [0-9a-f-]{36}/)
    await expect(note).not.toContainText('.pdf')
    await expect(note).not.toContainText('Olivia')
    // Task 0116 (board PlatformOps): Platform operations sees each problem's code in the list; IT only under Technical details.
    if (area === 'IT') await expect(visible(page, 'DOCUMENT_FINALIZATION_FAILED')).toHaveCount(0)
    else await expect(list.locator('tbody tr').filter({ hasText: problemDemo.store }).first()).toContainText('DOCUMENT_FINALIZATION_FAILED')
    if (isDesktop(testInfo)) {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await panel.getByRole('button', { name: /^Copy a note for the/ }).click()
      await expect(panel.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`Contract Number ${problemDemo.store}`)
    }
    await capture(page, testInfo, 'problems-detail')
    await panel.getByRole('button', { name: 'Close' }).click()
  }
  if (area === 'Platform operations') {
    await page.evaluate(() => { window.location.hash = '#/operations/incidents' })
    await expect(page.getByRole('tablist', { name: 'Platform operations sections' }).getByRole('tab', { name: /^Problems/ })).toHaveAttribute('aria-selected', 'true')
  } else {
    // Task 0116: the old IT tabs Problems and Access granted open Status.
    for (const old of ['#/tenant/problems', '#/tenant/it-look']) {
      await page.evaluate((hash) => { window.location.hash = hash }, old)
      await expect(page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: /^Status/ })).toHaveAttribute('aria-selected', 'true')
    }
    const access = page.getByRole('region', { name: 'Access granted to you and to support' })
    await expect(access).toContainText('Let IT look')
    await expect(access).toContainText(/Support session/)
    await capture(page, testInfo, 'it-status-access')
  }
}

/** Audit: sentences for open, download, refused, settings change and delivery; the record-number filter; codes folded. */
async function auditChecks(page: Page, testInfo: TestInfo) {
  // A download to read about: the steward downloads one document of the title record through the API.
  const found = await (await page.request.post('/api/v1/business/search', { headers: { ...STEWARD_HEADERS, 'Content-Type': 'application/json' }, data: { sourceId: (await (await page.request.get('/api/v1/business/search-schema', { headers: STEWARD_HEADERS })).json() as { sources: { sourceId: string; displayName: string }[] }).sources.find((x) => x.displayName === 'Redaction Service')!.sourceId, criteria: { contractNumber: titleRecord }, page: 1, pageSize: 5 } })).json() as { records: { recordRef: string }[] }
  const record = await (await page.request.get(`/api/v1/business/records/${encodeURIComponent(found.records[0].recordRef)}`, { headers: STEWARD_HEADERS })).json() as { documents: { documentId: string }[] }
  expect((await page.request.get(`/api/v1/business/documents/${record.documents[0].documentId}/download`, { headers: STEWARD_HEADERS })).ok()).toBeTruthy()
  // Fresh events to read about: an open, a refusal and a settings change (the setting is saved unchanged).
  expect((await page.request.get(`/api/v1/business/documents/${record.documents[0].documentId}/viewer`, { headers: STEWARD_HEADERS })).ok()).toBeTruthy()
  expect((await page.request.get('/api/v1/admin/role-capabilities', { headers: { ...STEWARD_HEADERS } })).status()).toBe(403)
  const sourceId = (await (await page.request.get('/api/v1/admin/metadata-sources', { headers: ADMIN_HEADERS })).json() as { sourceId: string; displayName: string }[]).find((x) => x.displayName === 'Redaction Service')!.sourceId
  const title = await (await page.request.get(`/api/v1/admin/metadata-sources/${sourceId}/record-title`, { headers: ADMIN_HEADERS })).json() as string[]
  expect((await page.request.put(`/api/v1/admin/metadata-sources/${sourceId}/record-title`, { headers: { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }, data: { fieldKeys: title } })).ok()).toBeTruthy()

  await page.getByRole('tablist', { name: 'Platform operations sections' }).getByRole('tab', { name: 'Audit log' }).click()
  const list = page.getByRole('table', { name: 'Audit list' })
  await expect(list).toBeVisible({ timeout: 15000 })
  const activity = page.getByLabel('Activity')
  const sentences: [string, RegExp][] = [
    ['Opening and reading', /opened a document/],
    ['Downloads, prints and exports', /downloaded a document/],
    ['Refused', /tried to .+ without permission/],
    ['Settings changes', /changed /],
    ['Deliveries', /delivered \d+ documents?|sent a document/],
  ]
  for (const [group, sentence] of sentences) {
    await activity.selectOption({ label: group })
    // Deliveries of the seeded record with missing documents, found by its number.
    await page.getByLabel('Record number').fill(group === 'Deliveries' ? problemDemo.missing : '')
    await page.getByLabel('Record number').press('Enter')
    let row = list.locator('tbody tr').filter({ hasText: sentence }).first()
    // Groups are applied to the loaded pages: look further back until one shows.
    for (let i = 0; i < 6 && !(await row.isVisible().catch(() => false)); i++) {
      const older = page.getByRole('button', { name: 'Load older events' })
      if (!(await older.isVisible().catch(() => false))) break
      await older.click(); await page.waitForTimeout(500)
      row = list.locator('tbody tr').filter({ hasText: sentence }).first()
    }
    await expect(row, `a "${group}" sentence`).toBeVisible({ timeout: 15000 })
    if (group === 'Refused') await expect(row).toContainText('Refused')
    // The fresh download was made by the local steward, who has a display name in local mode.
    if (group === 'Downloads, prints and exports') { await expect(row).toContainText(/\d{12}/); await expect(list.locator('tbody tr').filter({ hasText: /Daniel Reyes downloaded / }).first()).toBeVisible() }
    await capture(page, testInfo, `audit-${group.toLowerCase().replace(/[^a-z]+/g, '-')}`)
  }
  await expect(visible(page, /^DOCUMENT_[A-Z_]+$|^AUTHORIZATION_DENIED$/)).toHaveCount(0)

  // Task 0020 item 1: the record open made above names its record (looked up from its submission, within the tenant).
  await activity.selectOption({ label: 'Opening and reading' })
  await page.getByLabel('Record number').fill('')
  await page.getByLabel('Record number').press('Enter')
  const opened = list.locator('tbody tr').filter({ hasText: /Daniel Reyes opened a record/ }).first()
  await expect(opened, 'the fresh record open').toBeVisible({ timeout: 15000 })
  await expect(opened.locator('td[data-label="Record"]')).toHaveText(titleRecord)

  // Record-number filter: every row is about that record.
  await activity.selectOption({ label: 'All activity' })
  await page.getByLabel('Record number').fill(titleRecord)
  await page.getByLabel('Record number').press('Enter')
  await expect(list.locator('tbody tr').first()).toContainText(titleRecord, { timeout: 15000 })
  const records = await list.locator('td[data-label="Record"]').allInnerTexts()
  expect(records.every((r) => r.trim() === titleRecord), `only ${titleRecord}: ${records.join(', ')}`).toBeTruthy()
  // Task 0020 item 1 follow-up: the filter also finds record opens (by their submission, within the tenant).
  await activity.selectOption({ label: 'Opening and reading' })
  const openedByFilter = list.locator('tbody tr').filter({ hasText: /Daniel Reyes opened a record/ }).first()
  await expect(openedByFilter, 'the record open, found by the Record number filter').toBeVisible({ timeout: 15000 })
  await expect(openedByFilter.locator('td[data-label="Record"]')).toHaveText(titleRecord)
  const openedRecords = await list.locator('td[data-label="Record"]').allInnerTexts()
  expect(openedRecords.every((r) => r.trim() === titleRecord), `only ${titleRecord}: ${openedRecords.join(', ')}`).toBeTruthy()
  await activity.selectOption({ label: 'All activity' })
  await expect(list.locator('tbody tr').first()).toContainText(titleRecord, { timeout: 15000 })

  // Detail: the sentence first, codes under Technical details.
  await list.locator('tbody tr').first().click()
  const detail = page.getByRole('dialog').filter({ hasText: 'Technical details' })
  await expect(detail.locator('details')).not.toHaveAttribute('open', '')
  await capture(page, testInfo, 'audit-detail')
  await detail.getByRole('button', { name: 'Close' }).click()
  expect((await page.request.get(`/api/v1/operations/audit-events?limit=5&recordNumber=${titleRecord}`, { headers: OPS_HEADERS })).ok()).toBeTruthy()

  // Export: the server's file has the screen's sentences, in the same order, and the export is itself in the audit.
  const onScreen = (await list.locator('td[data-label="What happened"]').allInnerTexts()).map((s) => s.trim())
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).click()])
  await expect(page.getByRole('status').filter({ hasText: 'The export is recorded in the audit.' })).toBeVisible({ timeout: 15000 })
  const csv = parseCsv(fs.readFileSync(await download.path()).toString('utf8').replace(/^﻿/, ''))
  // Task 0027 (0.4): the document's ID, level, received date and pages instead of a file name.
  expect(csv[0]).toEqual(['When (UTC)', 'What happened', 'Person', 'Record', 'Result', 'Action code', 'Document ID', 'Level', 'Received (UTC)', 'Pages'])
  expect(csv.flat().some((cell) => cell.toLowerCase().endsWith('.pdf')), 'no file name in the export').toBeFalsy()
  const rows = csv.slice(1)
  expect(rows.length, 'exported rows').toBeGreaterThanOrEqual(onScreen.length)
  expect(rows.every((r) => r[3] === titleRecord), 'every exported row is about the filtered record').toBeTruthy()
  expect(rows.slice(0, onScreen.length).map((r) => r[1]), 'exported sentences match the screen').toEqual(onScreen)
  await activity.selectOption({ label: 'Downloads, prints and exports' })
  await page.getByLabel('Record number').fill('')
  await page.getByLabel('Record number').press('Enter')
  await expect(list.locator('tbody tr').first()).toContainText(new RegExp(`exported the audit \\(${rows.length} events?\\)`), { timeout: 15000 })
  await capture(page, testInfo, 'audit-exported')
}

// ---- Overview, Storage, Health, About and Sign-in (task 0012) ----

const opsTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Platform operations sections' }).getByRole('tab', { name: new RegExp(`^${name}( needs attention)?$`) })
const ISO_STAMP = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/
/** Raw status words that must not show as text on these pages (Technical details stay folded). */
const RAW_WORDS = /\b(DEGRADED|ATTENTION|NOT_CONFIGURED|OFFLINE|ACTIVE|NEVER_RUN|lastSweepAt|attention submissions)\b|^UP$|^DOWN$/

async function expectNoRawWords(page: Page) {
  await expect(visible(page, RAW_WORDS)).toHaveCount(0)
  const text = await page.locator('main, .v-page').first().innerText()
  expect(text, 'no ISO time stamps on screen').not.toMatch(ISO_STAMP)
}

/** Overview: the opening sentence and four tiles with the demo problems, then (simulated) with nothing wrong. */
async function overviewChecks(page: Page, testInfo: TestInfo) {
  await opsTab(page, 'Overview').click()
  const lead = page.getByRole('region', { name: 'How Vero is doing' })
  await expect(lead).toContainText(/^(\d+ things? needs? attention\. .+\.|Everything is working\.)/, { timeout: 15000 })
  const tiles = page.getByRole('list', { name: 'Overview tiles' }).getByRole('listitem')
  await expect(tiles).toHaveCount(4)
  for (const [i, label] of ['Problems', 'Storage', 'Services', 'Cleanup'].entries()) await expect(tiles.nth(i)).toContainText(label)
  await expect(tiles.nth(1)).toContainText(/warns at \d+%, stops at \d+%|Can’t reach|No volume/)
  await expect(tiles.nth(3)).toContainText(/deleted today|Last run failed/, { timeout: 15000 })
  // The demo data has problems; a volume IT set offline on purpose is never one of the things needing attention.
  await expect(lead).toContainText(/did not arrive properly/)
  await expect(lead).not.toContainText('tour-volume')
  await expect(tiles.nth(0)).toContainText(/could not be stored|stuck|missing documents/)
  const activity = page.getByRole('list', { name: 'Latest activity' }).getByRole('listitem')
  await expect(activity.first()).toBeVisible({ timeout: 15000 })
  expect(await activity.count()).toBeLessThanOrEqual(5)
  await expect(activity.first()).toContainText(/^(Today|Yesterday|\d+ \w+) \d{2}:\d{2}/)
  // Task 0020 (item 2): no searches, page loads or other routine reads in Latest activity.
  await expect(activity.filter({ hasText: /searched records|loaded (page \d+|a page) of|looked at (Recently viewed|the audit)|opened a record|checked a folder/ })).toHaveCount(0)
  await expectNoRawWords(page)
  await capture(page, testInfo, 'overview-with-problems')
  await tiles.nth(0).click()
  await expect(opsTab(page, 'Problems')).toHaveAttribute('aria-selected', 'true')

  // Nothing wrong (simulated in the browser only): "Everything is working."
  await page.route('**/api/v1/operations/summary', async (route) => {
    const s = await (await route.fetch()).json()
    await route.fulfill({ json: { ...s, processingFailureCount: 0, stuckDocumentCount: 0, attentionSubmissionCount: 0, processingFailures: [], stuckDocuments: [], attentionSubmissions: [],
      storageVolumes: s.storageVolumes.map((v: Record<string, unknown>) => (v.state === 'ACTIVE' ? { ...v, warningThresholdReached: false, stopWriteThresholdReached: false, observationError: null, writable: true } : v)) } })
  })
  await page.route('**/api/v1/operations/retention-status', (route) => route.fulfill({ json: { outcome: 'SUCCESS', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), candidates: 0, deleted: 0, failed: 0, reasonCode: null, nextRunAt: tomorrowAt7().toISOString() } }))
  await opsTab(page, 'Overview').click()
  await expect(lead).toHaveText('Everything is working.', { timeout: 15000 })
  await expect(tiles.nth(0)).toContainText('None')
  await expect(tiles.nth(2)).toContainText('All working')
  // Task 0023, as on the canvas: the Cleanup tile says when the next run is.
  await expect(tiles.nth(3)).toContainText('Documents past their keep date · next run tomorrow 07:00')
  await capture(page, testInfo, 'overview-all-working')
  await page.unroute('**/api/v1/operations/summary')
  await page.unroute('**/api/v1/operations/retention-status')
}

/** Storage for Platform operations: read-only, in words, with what to do and folded technical details. */
async function opsStorageChecks(page: Page, testInfo: TestInfo) {
  await opsTab(page, 'Storage').click()
  const table = page.getByRole('table', { name: 'Storage volumes' })
  await expect(table).toBeVisible({ timeout: 15000 })
  await expect(table.locator('thead th')).toHaveText(['Volume', 'Role', 'How full', 'Can store new documents'])
  await expect(table.locator('tbody tr').filter({ hasText: 'primary-a' })).toContainText(/In use/)
  const offline = table.locator('tbody tr').filter({ hasText: 'tour-volume' })
  if (await offline.count()) {
    await expect(offline).toContainText('Offline (set by IT)')
    await expect(offline).toContainText('No: offline on purpose')
  }
  await expect(page.getByRole('button', { name: /Edit|Add volume|Save/ })).toHaveCount(0)
  await expect(page.getByText('What to do:', { exact: true })).toBeVisible()
  await expect(page.locator('details.v-tech')).not.toHaveAttribute('open', '')
  await expectNoRawWords(page)
  await capture(page, testInfo, 'ops-storage')
}

/** Tomorrow at 07:00 local time: the canvas's daily cleanup sample (task 0023). */
function tomorrowAt7() { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0); return d }

/** Health: checked time and Check now, services in words, a stopped key service (simulated), and cleanup in a sentence. */
async function healthChecks(page: Page, testInfo: TestInfo) {
  await opsTab(page, 'Health').click()
  await expect(page.getByRole('status').filter({ hasText: /^Checked (just now|\d+ minutes? ago)$/ })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Refresh' })).toHaveCount(0)
  const services = page.getByRole('table', { name: 'Services' })
  // Task 0125: four services (Storage joined), each with its response time and when it was last checked.
  await expect(services.locator('thead')).toContainText('Response time')
  await expect(services.locator('thead')).toContainText('Last checked')
  await expect(services.locator('tbody tr')).toHaveCount(4)
  for (const [name, does] of [['Vero', 'The application itself'], ['Database', 'Keeps records, settings and the audit'], ['Key service', 'Locks and unlocks stored documents (Vault)'], ['Storage', 'Keeps the document files']]) {
    const row = services.locator('tbody tr').filter({ hasText: name }).first()
    await expect(row).toContainText(does)
    await expect(row).toContainText(/\d+ ms|Not measured/)
    await expect(row).toContainText(/Today \d{2}:\d{2}|Not checked/)
  }
  const cleanup = page.getByRole('region', { name: 'Automatic cleanup' })
  await expect(cleanup).toContainText(/Last ran (today|yesterday|on .+) at \d{2}:\d{2}|hasn’t run since Vero last started/)
  await expectNoRawWords(page)
  await capture(page, testInfo, 'health')

  // Task 0023: the next run, worked out by the server from the scheduler's own setting. Locally that is a fixed
  // delay after each run (one minute by default), so it is soon, or null while a run is going on.
  const status = await (await page.request.get('/api/v1/operations/retention-status', { headers: OPS_HEADERS })).json() as { nextRunAt?: string | null }
  expect('nextRunAt' in status, 'the retention status has nextRunAt').toBeTruthy()
  if (status.nextRunAt) expect(Date.parse(status.nextRunAt)).toBeGreaterThan(Date.now() - 5_000)
  // A daily sample (simulated in the browser): the sentence ends with the next run, in the "Last ran" style.
  const today7 = new Date(); today7.setHours(7, 0, 0, 0)
  await page.route('**/api/v1/operations/retention-status', (route) => route.fulfill({ json: { outcome: 'SUCCESS', startedAt: today7.toISOString(), completedAt: today7.toISOString(), candidates: 3, deleted: 3, failed: 0, reasonCode: null, nextRunAt: tomorrowAt7().toISOString() } }))
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(cleanup).toContainText('Last ran today at 07:00 and deleted 3 documents that had passed their keep date. Next run: tomorrow at 07:00.', { timeout: 15000 })
  await capture(page, testInfo, 'health-next-run')
  // When the server can't say (no nextRunAt), nothing is shown rather than a guess.
  await page.unroute('**/api/v1/operations/retention-status')
  await page.route('**/api/v1/operations/retention-status', (route) => route.fulfill({ json: { outcome: 'SUCCESS', startedAt: today7.toISOString(), completedAt: today7.toISOString(), candidates: 3, deleted: 3, failed: 0, reasonCode: null, nextRunAt: null } }))
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(cleanup).toContainText('Last ran today at 07:00 and deleted 3 documents that had passed their keep date.', { timeout: 15000 })
  await expect(cleanup).not.toContainText('Next run')
  await page.unroute('**/api/v1/operations/retention-status')

  // The key service stops (simulated in the browser only), and a cleanup run fails.
  await page.route('**/api/v1/operations/summary', async (route) => {
    const s = await (await route.fetch()).json()
    await route.fulfill({ json: { ...s, keyService: { ...s.keyService, status: 'DOWN', message: 'Key service health check failed.' } } })
  })
  await page.route('**/api/v1/operations/retention-status', (route) => route.fulfill({ json: { outcome: 'FAILED', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), candidates: 0, deleted: 0, failed: 1, reasonCode: 'RETENTION_SWEEP_FAILED' } }))
  await page.getByRole('button', { name: 'Check now' }).click()
  await expect(page.getByText('Key service isn’t answering. Nobody can open documents and new deliveries wait. Check that Vault is running and unsealed.')).toBeVisible({ timeout: 15000 })
  await expect(services.locator('tbody tr').filter({ hasText: 'Key service' })).toContainText('Not answering')
  await expect(cleanup).toContainText(/The last cleanup run failed today at \d{2}:\d{2}/)
  await expect(cleanup).toContainText('What to do:')
  await capture(page, testInfo, 'health-key-service-stopped')
  await opsTab(page, 'Overview').click()
  await expect(page.getByRole('region', { name: 'How Vero is doing' })).toContainText(/the key service isn’t answering/, { timeout: 15000 })
  await page.unroute('**/api/v1/operations/summary')
  await page.unroute('**/api/v1/operations/retention-status')

  // Task 0013: Vero started against an older database (simulated in the browser only). The server then refuses
  // every request except system information, and Health shows the same sentence as the startup log.
  const older = 'The database is older than this Vero version. Ask your database team to run the schema step (install guide, "Update the database").'
  await page.route('**/api/v1/system/info', async (route) => {
    const i = await (await route.fetch()).json()
    await route.fulfill({ json: { ...i, status: 'DOWN', databaseSchema: { state: 'OLDER', message: older } } })
  })
  await page.route('**/api/v1/operations/summary', (route) => route.fulfill({ status: 503, json: { code: 'SDV-SYS-001', message: older, reference: 'tour-ref-older', timestamp: '2026-11-21T10:00:00Z' } }))
  await page.route('**/api/v1/operations/retention-status', (route) => route.fulfill({ status: 503, json: { code: 'SDV-SYS-001', message: older, reference: 'tour-ref-older', timestamp: '2026-11-21T10:00:00Z' } }))
  await opsTab(page, 'Health').click()
  const mismatch = page.getByRole('alert').filter({ hasText: 'The database doesn’t match this Vero version' })
  await expect(mismatch).toContainText(older, { timeout: 15000 })
  await expect(page.getByText('Vero couldn\'t check its services')).toHaveCount(0)
  // Cleanup is off while the database doesn't match, so its "check now again" advice isn't shown.
  await expect(page.getByRole('region', { name: 'Automatic cleanup' })).toHaveCount(0)
  await capture(page, testInfo, 'health-database-older')
  await page.unroute('**/api/v1/system/info')
  await page.unroute('**/api/v1/operations/summary')
  await page.unroute('**/api/v1/operations/retention-status')
}

/** About: the facts, Copy details for support without personal data, and the old addresses open it. */
async function aboutChecks(page: Page, testInfo: TestInfo, area: 'operations' | 'tenant', oldTab: 'configuration' | 'environment', person: string) {
  await page.evaluate((hash) => { window.location.hash = hash }, `#/${area}/${oldTab}`)
  const sections = area === 'operations' ? 'Platform operations sections' : 'IT sections'
  await expect(page.getByRole('tablist', { name: sections }).getByRole('tab', { name: /^About/ })).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
  await expect(page.getByRole('tablist', { name: sections }).getByRole('tab', { name: /^(Configuration|Environment|Platform health)$/ })).toHaveCount(0)
  const facts = page.getByLabel('Installation facts')
  await expect(facts).toContainText(/Product\s*Vero /, { timeout: 15000 })
  for (const fact of ['Status', 'Organization', 'Sign-in', 'Checked']) await expect(facts).toContainText(fact)
  await expect(facts).toContainText('Working')
  await expect(facts).toContainText('Acme Lending')
  await expect(facts).toContainText('Local test sign-in')
  await expect(facts).toContainText(/Today \d{2}:\d{2}/)
  await expect(page.locator('details.v-tech')).not.toHaveAttribute('open', '')
  const note = await page.getByLabel('Details for support').textContent()
  expect(note).toContain('Organization: Acme Lending')
  expect(note).toContain('Active profiles: local')
  expect(note, 'no personal data in the support note').not.toContain(person)
  expect(note).not.toMatch(/local-[a-z-]+/)
  if (isDesktop(testInfo)) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.getByRole('button', { name: 'Copy details for support' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toBeVisible()
    // Windows turns line breaks on the clipboard into CRLF.
    expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(note)
  }
  await expectNoRawWords(page)
  await capture(page, testInfo, `about-${area}`)
}

/**
 * Sign-in for IT: read-only, with who to contact to change it. Task 0057: one button, "Test sign-in", which asks
 * platform-core to check the connection in use and changes nothing; still no draft, activation or rollback.
 */
async function signInChecks(page: Page, testInfo: TestInfo) {
  await tenantTab(page, 'Sign-in').click()
  await expect(page.getByText('Sign-in is set during installation by your installer. To change it, contact your Vero support team.')).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: /Edit|draft|Activate|Roll back|Save/i })).toHaveCount(0)
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await capture(page, testInfo, 'sign-in-read-only')
  const test = page.getByRole('button', { name: 'Test sign-in', exact: true })
  await expect(test).toHaveCount(1)
  // textContent, not innerText: toHaveText compares the text without CSS (no upper-case labels, no line breaks).
  const versionBefore = (await page.getByLabel('Sign-in in use').first().textContent()) ?? ''
  expect(versionBefore).toContain('Version')
  await test.click()
  const result = page.getByRole('status', { name: 'Test sign-in result' })
  // The local demo connection is the development login server on this machine, under the development-signed licence.
  await expect(result).toContainText('Test sign-in passed.', { timeout: 20000 })
  await expect(result).toContainText('Checked: the login system’s discovery document, its signing keys and issuer.')
  await expectNoRawWords(page)
  await capture(page, testInfo, 'sign-in-test-passed')
  await page.reload()
  await tenantTab(page, 'Sign-in').click()
  await expect(page.getByLabel('Sign-in in use').first()).toHaveText(versionBefore, { timeout: 15000 })
}

/** A small CSV reader for the export check: quoted cells, doubled quotes, CRLF rows. */
function parseCsv(text: string): string[][] {
  const out: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') quoted = false; else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); out.push(row); row = []; cell = '' }
    else if (c !== '\r') cell += c
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out
}

async function captureAccountMenu(page: Page, testInfo: TestInfo) {
  const menu = await openAccountMenu(page)
  await expect(menu.getByRole('button', { name: 'System', exact: true })).toBeVisible()
  await capture(page, testInfo, 'account-menu')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
}

/** Task 0081 (run in 0082): the Notifications tab loads its panels, not only "Loading". */
async function notificationsChecks(page: Page, testInfo: TestInfo, area: 'IT' | 'Business administration') {
  if (area === 'IT') await page.getByRole('tablist', { name: `${area} sections` }).getByRole('tab', { name: 'Notifications', exact: true }).click()
  else await adminTab(page, 'Notifications')
  const first = area === 'IT' ? 'Technical notifications' : 'This entity’s events'
  await expect(page.getByText(first, { exact: true }).first()).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(area === 'IT' ? 'IT Admins who get e-mail' : 'Who gets e-mail', { exact: true }).first()).toBeVisible()
  await page.waitForTimeout(300)
  await capture(page, testInfo, area === 'IT' ? 'notifications-it' : 'notifications-business')
}

async function captureSectionTabs(page: Page, testInfo: TestInfo, sectionsLabel: string, tabs: string[]) {
  const tablist = page.getByRole('tablist', { name: sectionsLabel })
  await expect(tablist).toBeVisible({ timeout: 15000 })
  for (const tab of tabs) {
    // A tab may carry a status dot, which adds ' needs attention' to its accessible name.
    const escaped = tab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Task 0030: a tab may also carry a count ("Approvals 50 waiting").
    const tabButton = tablist.getByRole('tab', { name: new RegExp(`^${escaped}( needs attention)?( \\d+ [a-z ]+)?$`) })
    await tabButton.click()
    await expect(tabButton).toHaveAttribute('aria-selected', 'true')
    await page.waitForTimeout(400)
    await capture(page, testInfo, tab.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  }
}

/** A whole last name of the seeded demo data in lower case (task 0078: a sensitive name is found by the whole value only, any case). */
const demoName = process.env.SDV_DEMO_NAME ?? 'patel'
/** The demo record's member number: typed in the box it is read as a contract number, which triggers the suggestion. */
const demoMember = process.env.SDV_DEMO_MEMBER ?? '20000000001'
const allowNoData = process.env.SDV_E2E_ALLOW_NO_DATA === '1'
const SEED_HELP = 'Run .\\Seed-SDV-Demo-Records.ps1 -SourceDisplayName Redaction Service (and -FreshTestData -Count 3 for names, with Last Name set to Contains).'

/** Missing demo data fails the test, unless SDV_E2E_ALLOW_NO_DATA=1 skips the record steps on purpose. */
function missingDemoData(testInfo: TestInfo, what: string): void {
  if (allowNoData) { testInfo.annotations.push({ type: 'skipped-no-data', description: what }); return }
  throw new Error(`No demo records: ${what}. ${SEED_HELP} Set SDV_E2E_ALLOW_NO_DATA=1 to skip these steps on purpose.`)
}

const searchBox = (page: Page) => page.getByRole('combobox', { name: 'Search records' })
// Task 0119: below 1024 px (the iPad project's portrait 834 px) the results are a list of rows, not a table (IpadV2).
const resultRows = (page: Page) => page.getByRole('grid', { name: 'Records' }).locator('tbody tr:not(.rc-docs-row)')
  .or(page.getByRole('list', { name: 'Records' }).locator('li.rc-row-item'))
/** Task 0112: the record panel (today's record details) is a Drawer dialog on Records. */
const recordPanel = (page: Page) => page.getByRole('dialog').filter({ has: page.locator('.ws-ids:not(.stacked)') }) // the viewer's own list is .stacked
/** Task 0112: a filter in use is a filter-row button that is on ("Anywhere: patel", "Member Number: 1234"). */
const activeFilters = (page: Page) => page.getByRole('group', { name: 'Filters' }).locator('.v-fb.on')
const chip = (page: Page, text: RegExp) => activeFilters(page).filter({ hasText: text })
const clearSearch = (page: Page) => page.getByRole('button', { name: 'Clear', exact: true }).click()

const resultsBusy = (page: Page) => page.locator('.rc > [aria-busy="true"], .rc .rc-card > [aria-busy="true"]')

/** Records is ready once the sending systems and their fields have loaded: until then the results show a loading skeleton. */
async function waitForBusinessSearchReady(page: Page) {
  await expect(searchBox(page)).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible()
  await expect(resultsBusy(page), 'the sending systems have loaded').toHaveCount(0, { timeout: 15000 })
}

/**
 * Task 0035: waits for the search's own answer, then for the list to be drawn. Before, only the loading skeleton was
 * awaited, which can be checked before the search has even started (report 0025: rows never seen for "gomez").
 */
async function searchFor(page: Page, value: string) {
  const wanted = JSON.stringify(value.trim())
  const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/business/search') && r.request().method() === 'POST'
    && JSON.stringify(r.request().postDataJSON() ?? {}).includes(wanted), { timeout: 15000 })
  answered.catch(() => { /* awaited below; this only stops an early failure from leaving it unhandled */ })
  await searchBox(page).fill(value)
  await searchBox(page).press('Enter')
  const response = await answered
  expect(response.ok(), `the search for ${value} was answered`).toBeTruthy()
  await expect(resultsBusy(page)).toHaveCount(0, { timeout: 15000 })
}

/** Results appear, or the test fails with the seeding help. */
async function expectRows(page: Page, testInfo: TestInfo, what: string): Promise<boolean> {
  const found = await resultRows(page).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
  if (!found) missingDemoData(testInfo, what)
  return found
}

/** The demo record with missing documents (created for task 0003: 1 of 2 documents received). */
const demoIncomplete = process.env.SDV_DEMO_INCOMPLETE ?? '300000000090'

/** Records start (task 0112, was Home): landing, greeting, Needs attention and Show all, and a search from the box. */
async function homeSteps(page: Page, testInfo: TestInfo) {
  await expectLanding(page, 'Records')
  await expect(page.getByRole('heading', { level: 1, name: /^Good (morning|afternoon|evening)/ })).toBeVisible()
  const attention = page.getByRole('region', { name: 'Needs attention' })
  const attentionRow = attention.getByRole('button', { name: new RegExp(demoIncomplete) })
  if (!(await attentionRow.waitFor({ timeout: 15000 }).then(() => true, () => false))) return missingDemoData(testInfo, `record ${demoIncomplete} with missing documents is not under Needs attention`)
  await expect(attentionRow).toContainText('Only 1 of 2 documents have arrived. The rest are still coming from Redaction Service.')
  await capture(page, testInfo, 'home')

  const firstListed = ((await attention.locator('.rc-attention').first().innerText()).match(/\d{12}/) ?? [''])[0]
  await attention.getByRole('button', { name: /Show all/ }).click()
  await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('checkbox', { name: 'Missing documents' })).toBeChecked()
  await expect(chip(page, /^Received: /)).toBeVisible()
  await expect(resultRows(page).filter({ hasText: firstListed })).toBeVisible({ timeout: 15000 })
  await expect(resultRows(page).filter({ hasText: firstListed })).toContainText(/\d+ of \d+ received/)
  await capture(page, testInfo, 'records-needs-attention')

  // Task 0119: start and results are one page since task 0112, so the Records tab keeps Show all's filters and source
  // (SPEC §4: a search survives); Clear brings the start back, and the tour's own source is chosen again.
  await clearSearch(page)
  await chooseRedactionService(page)
  await reloadApp(page)
  await waitForBusinessSearchReady(page)
  await searchBox(page).fill(demoRecord)
  await searchBox(page).press('Enter')
  await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page')
  // Task 0022: Enter searches every field; the exact contract number comes first.
  await expect(chip(page, new RegExp(`^Anywhere: ${demoRecord}`))).toBeVisible()
  await expect(resultRows(page).first()).toContainText(demoRecord, { timeout: 15000 })
  await capture(page, testInfo, 'records-from-home-search')
  await clearSearch(page)
}

/** After the journey opened the demo record in the viewer: it is first under Recently viewed and opens in Records with its panel. */
async function recentlyViewedSteps(page: Page, testInfo: TestInfo) {
  // On narrower screens the record drawer is open again after leaving the viewer; close it first.
  const drawer = page.getByRole('dialog').filter({ hasText: demoRecord })
  if (await drawer.isVisible().catch(() => false)) await drawer.getByRole('button', { name: 'Close', exact: true }).click()
  await areaTab(page, 'Records').click()
  // Task 0119: since task 0112 the Records tab keeps the last search (SPEC §4); Clear brings the start, and Recently
  // viewed, back.
  const clear = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Clear', exact: true })
  if (await clear.isVisible().catch(() => false)) await clear.click()
  const recent = page.getByRole('region', { name: 'Recently viewed' })
  await expect(recent.getByRole('listitem').first()).toContainText(demoRecord, { timeout: 15000 })
  await capture(page, testInfo, 'home-recently-viewed')
  await recent.getByRole('button', { name: new RegExp(demoRecord) }).first().click()
  await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page')
  const panel = recordPanel(page).or(page.getByRole('dialog').filter({ hasText: demoRecord }))
  await expect(panel).toBeVisible({ timeout: 15000 })
  await capture(page, testInfo, 'records-from-recently-viewed')
}


// ---- Viewer (task 0006) ----

const LOCAL_TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
const STEWARD_HEADERS = { 'X-SDV-Tenant-Id': LOCAL_TENANT, 'X-SDV-Subject': 'local-document-steward', 'X-SDV-Roles': 'DOCUMENT_STEWARD' }
/** Demo record used for the end-to-end redaction; every run permanently redacts a small area of its first page. */
const redactionRecord = process.env.SDV_REDACTION_DEMO_CONTRACT ?? '100000000003'
const isDesktop = (testInfo: TestInfo) => testInfo.project.name === 'desktop-chromium'
const viewer = (page: Page) => page.getByRole('dialog').filter({ has: page.getByRole('img', { name: /Document page 1/ }) })

async function openViewerFor(page: Page, contract: string) {
  await searchFor(page, contract)
  const row = resultRows(page).filter({ hasText: contract }).first()
  await expect(row).toBeVisible({ timeout: 15000 })
  await row.getByRole('button', { name: 'Record details' }).click()
  const inspector = recordPanel(page).or(page.getByRole('dialog').filter({ hasText: contract }))
  await inspector.getByRole('button', { name: /Open documents/ }).click()
  await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
}

/** The open document's ID, from the Details tab (wide screens). */
async function openDocumentId(page: Page) {
  // Under the folded Technical details: read the text, which is there even while the section is closed.
  return ((await page.locator('.vw-panel dt', { hasText: 'Document ID' }).locator('xpath=following-sibling::dd[1]').textContent()) ?? '').trim()
}

/** Make sure the open document has a tag, so a read-only role can show it reads tags. Adds one as the steward if needed. */
async function ensureDemoTag(page: Page) {
  const id = await openDocumentId(page)
  const tags = await (await page.request.get(`/api/v1/business/documents/${id}/tags`, { headers: STEWARD_HEADERS })).json() as unknown[]
  if (tags.length === 0) {
    const created = await page.request.post(`/api/v1/business/documents/${id}/tags`, { headers: { ...STEWARD_HEADERS, 'Content-Type': 'application/json' }, data: { tag: 'e2e-demo' } })
    expect(created.ok()).toBeTruthy()
  }
}

async function viewerChecks(page: Page, testInfo: TestInfo, role: string) {
  const v = viewer(page)
  if (!isDesktop(testInfo)) {
    // Narrower screens: the information panel is a drawer; its actions follow the same rules.
    await v.getByRole('button', { name: 'Document information' }).click()
  }
  // Wide screens show the panel; narrower ones the drawer (the hidden panel copy is ignored).
  const drawerOrPanel = isDesktop(testInfo) ? page.locator('.vw-panel') : page.getByRole('dialog', { name: 'Document information' })
  const info = drawerOrPanel.getByRole('tablist', { name: 'Document information' })
  if (role === 'Business User') {
    // Out of the box a business user has no Download, Print or Redact: hidden, not greyed out.
    for (const name of ['Download', 'Print', 'Redact']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
    await expect(page.getByText(/not permitted|isn.t assigned/i)).toHaveCount(0)
    if (isDesktop(testInfo)) await ensureDemoTag(page)
    await info.getByRole('tab', { name: /^Comments/ }).click()
    await expect(drawerOrPanel.locator('.v-comment').first()).toBeVisible({ timeout: 15000 })
    await expect(drawerOrPanel.getByLabel('New comment')).toHaveCount(0)
    await info.getByRole('tab', { name: 'Tags', exact: true }).click()
    if (isDesktop(testInfo)) await expect(drawerOrPanel.locator('.v-tagrow .v-badge').first()).toBeVisible({ timeout: 15000 })
    await expect(drawerOrPanel.getByLabel('New tag')).toHaveCount(0)
    await expect(page.getByText(/isn.t assigned/i)).toHaveCount(0)
    await capture(page, testInfo, 'viewer-read-only')
  } else {
    // Document steward: actions carry words.
    // Task 0113: narrower screens keep Redact (with Quarantine, Level and Let IT look) under More, checked below.
    for (const name of ['Find', 'Download', 'Print', ...(isDesktop(testInfo) ? ['Redact'] : [])]) {
      const button = v.locator('.vw-bar').first().getByRole('button', { name: new RegExp(`^${name}`) }).or(page.getByRole('dialog', { name: 'Document information' }).getByRole('button', { name, exact: true }))
      await expect(button.first()).toBeVisible()
      await expect(button.first()).toContainText(name)
    }
    await info.getByRole('tab', { name: /^Comments/ }).click()
    await expect(drawerOrPanel.getByLabel('New comment')).toBeVisible()
    await info.getByRole('tab', { name: 'Tags', exact: true }).click()
    await expect(drawerOrPanel.getByLabel('New tag')).toBeVisible()
    // The server refuses (e.g. permissions changed mid-session): plain words, no codes.
    await page.route('**/api/v1/business/documents/*/download', (route) => route.fulfill({ status: 403, json: { message: 'Required capability is not granted: DOWNLOAD_CURRENT_PDF' } }))
    // Wide screens: the header's Download; narrower ones: the drawer's (the drawer covers the header).
    await (isDesktop(testInfo) ? v.locator('.vw-bar').first() : drawerOrPanel).getByRole('button', { name: 'Download', exact: true }).click()
    const toast = page.getByRole('alert').filter({ hasText: "You can't do this" }) // task 0111: an error toast is an alert
    await expect(toast).toBeVisible()
    await expect(toast).toContainText("Your role doesn't allow it. Ask your Business admin if you need it.")
    await expect(page.getByText(/In production|DENIED|DOWNLOAD_CURRENT_PDF/)).toHaveCount(0)
    await capture(page, testInfo, 'viewer-refused')
    await page.unroute('**/api/v1/business/documents/*/download')
  }
  if (!isDesktop(testInfo)) {
    await page.getByRole('dialog', { name: 'Document information' }).getByRole('button', { name: 'Close' }).click()
    // Task 0119: wait for the drawer to finish closing; while it slides out its tabs still count as visible.
    await expect(page.getByRole('dialog', { name: 'Document information' })).toHaveCount(0)
  }
  if (!isDesktop(testInfo) && role !== 'Business User') {
    await v.getByRole('button', { name: 'More actions' }).click()
    await expect(v.getByRole('group', { name: 'More actions' }).getByRole('button', { name: 'Redact', exact: true })).toBeVisible()
    await v.getByRole('button', { name: 'More actions' }).click()
  }

  if (isDesktop(testInfo)) {
    // Real page previews (decoded images) with their page numbers; the page and zoom bar floats under the pages.
    const preview = page.locator('.vw-pagethumb img').first()
    await expect(preview).toBeVisible({ timeout: 15000 })
    expect(await preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(page.getByRole('toolbar', { name: 'Page and zoom' })).toBeVisible()
    // Task 0113: the rail ⇤ and the details ⇥ fold; Reading view hides both; the viewer opens with all three each time.
    await page.getByRole('button', { name: 'Hide document list' }).click()
    await expect(page.getByRole('navigation', { name: 'Record documents' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Show document list' })).toBeVisible()
    await page.getByRole('button', { name: 'Hide details' }).click()
    await expect(page.locator('.vw-panel')).toHaveCount(0)
    await capture(page, testInfo, 'viewer-folded')
    await page.getByRole('button', { name: 'Show details' }).click()
    await page.getByRole('button', { name: 'Show document list' }).click()
    await page.getByRole('button', { name: 'Reading view', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'Record documents' })).toHaveCount(0)
    await expect(page.locator('.vw-panel')).toHaveCount(0)
    await capture(page, testInfo, 'viewer-reading')
    await page.getByRole('button', { name: 'Exit reading view' }).click()
    await page.getByRole('button', { name: 'Hide document list' }).click()
    await viewer(page).getByRole('button', { name: /^Back to/ }).click()
    await openViewerFor(page, demoRecord)
    await expect(page.getByRole('navigation', { name: 'Record documents' })).toBeVisible()
    await expect(page.locator('.vw-panel')).toBeVisible()
  }
}

async function tryBusinessRecordJourney(page: Page, testInfo: TestInfo, role: string) {
  await waitForBusinessSearchReady(page)
  const placeholder = (await searchBox(page).getAttribute('placeholder')) ?? ''
  if (!/Contract Number/i.test(placeholder)) return missingDemoData(testInfo, `the search box offers "${placeholder}", no Contract Number field`)

  // 1. Search by contract number (task 0022): Enter searches every field; the exact contract number comes first.
  await searchFor(page, demoRecord)
  await expect(chip(page, new RegExp(`^Anywhere: ${demoRecord}`))).toBeVisible()
  if (!(await expectRows(page, testInfo, `contract ${demoRecord} not found`))) return
  const recordRow = resultRows(page).filter({ hasText: demoRecord }).first()
  await expect(recordRow).toBeVisible({ timeout: 15000 })
  await expect(resultRows(page).first()).toContainText(demoRecord)
  await capture(page, testInfo, 'results-contract')

  // 2. One field from the list (task 0022, replaces the "Search it as … instead" suggestion): a member number,
  //    searched only as Member Number.
  await clearSearch(page)
  await searchBox(page).fill(demoMember)
  await page.getByRole('listbox', { name: 'Search suggestions' }).getByRole('option', { name: new RegExp(`^Member Number is .${demoMember}.`) }).click()
  await expect(chip(page, new RegExp(`Member Number: ${demoMember}`))).toBeVisible()
  await expect(resultRows(page).filter({ hasText: demoRecord })).toBeVisible({ timeout: 15000 })

  // 3. Search by a name, in lower case: the whole value, in its own field (task 0078). A part of it finds nothing.
  await clearSearch(page)
  await searchBox(page).fill(demoName)
  await expect(page.getByText(/^Only by the whole value, in Filters or below: .*Last Name/)).toBeVisible()
  await page.getByRole('listbox', { name: 'Search suggestions' }).getByRole('option', { name: new RegExp(`^Last Name is .${demoName}.`) }).click()
  await expect(chip(page, new RegExp(`Last Name: ${demoName}`))).toBeVisible()
  if (!(await expectRows(page, testInfo, `no record with the last name "${demoName}"`))) return
  const nameRows = await resultRows(page).count()
  await capture(page, testInfo, 'results-name')

  // 4. Add a filter chip from the Filters panel, then remove it with ×.
  // Task 0119: below 1024 px the results are rows; the record title is `.rc-row-title` there.
  const firstRowFirstName = (await resultRows(page).first().locator('td.rc-name, .rc-row-title').innerText().catch(() => '')).trim().split(/\s/)[0] ?? ''
  if (!firstRowFirstName || firstRowFirstName === '—') return missingDemoData(testInfo, 'no record title in the name results (run Seed-SDV-Canvas-Demo.ps1)')
  await page.getByRole('button', { name: /^Filters/ }).click()
  let filters = page.getByRole('dialog', { name: 'All filters' })
  await expect(filters).toBeVisible()
  // Task 0020 (item 6): hints from each field's settings inside the empty boxes (demo: Contract Number is digits only, First Name sensitive).
  await expect(filters.getByLabel(/^Contract Number/)).toHaveAttribute('placeholder', 'Digits only')
  await expect(filters.getByLabel(/^First Name/)).toHaveAttribute('placeholder', 'The whole value')
  for (const box of await filters.locator('.rc-filter-fields input[type="text"]').all()) {
    await expect(box).toHaveAttribute('placeholder', /^(Digits only|Any|The whole value|The first letters|Any part)$/)
  }
  await capture(page, testInfo, 'filters')
  await filters.getByLabel(/^First Name/).fill(firstRowFirstName.split(/\s/)[0])
  await filters.getByRole('button', { name: 'Show results' }).click()
  const added = chip(page, /^First Name: /)
  await expect(added).toBeVisible()
  await expect(page.getByRole('button', { name: /^Filters/ })).toContainText(`· ${await activeFilters(page).count()}`)
  await expect(resultRows(page)).toHaveCount(1)
  await capture(page, testInfo, 'results-filter-chip')
  await added.getByRole('button', { name: /^Remove / }).click()
  await expect(added).toHaveCount(0)
  await expect(resultRows(page)).toHaveCount(nameRows)

  // 5. Date range only, with a quick button: every record received in the last 30 days.
  await clearSearch(page)
  await page.getByRole('button', { name: /^Filters/ }).click()
  filters = page.getByRole('dialog', { name: 'All filters' })
  await filters.getByRole('group', { name: 'Received quick ranges' }).getByRole('button', { name: 'Last 30 days' }).click()
  await filters.getByRole('button', { name: 'Show results' }).click()
  await expect(chip(page, /^Received: /)).toBeVisible()
  if (!(await expectRows(page, testInfo, 'nothing received in the last 30 days'))) return
  await capture(page, testInfo, 'results-received-last-30-days')

  // 6. Date range only, typed: Last updated from 7 days ago to today (the person's own calendar days).
  await clearSearch(page)
  const [weekAgo, today] = await page.evaluate(() => {
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const now = new Date()
    const before = new Date(now)
    before.setDate(now.getDate() - 7)
    return [day(before), day(now)]
  })
  await page.getByRole('button', { name: /^Filters/ }).click()
  filters = page.getByRole('dialog', { name: 'All filters' })
  const updated = filters.getByRole('group', { name: /^Last updated/ })
  await updated.getByLabel('From').fill(weekAgo)
  await updated.getByLabel('To').fill(today)
  await filters.getByRole('button', { name: 'Show results' }).click()
  await expect(chip(page, /^Last updated: /)).toBeVisible()
  if (!(await expectRows(page, testInfo, 'nothing updated in the last 7 days'))) return
  await capture(page, testInfo, 'results-updated-range')

  // 7. Open the record panel for the demo contract.
  await clearSearch(page)
  await searchFor(page, demoRecord)
  await recordRow.getByRole('button', { name: 'Record details' }).click()
  // Wide screens show the record in a side panel; narrower ones (e.g. iPad portrait) in a drawer.
  const inspector = recordPanel(page).or(page.getByRole('dialog').filter({ hasText: demoRecord }))
  await expect(inspector).toBeVisible({ timeout: 15000 })
  // Task 0127: a table row is aria-selected; a list row (below 1024 px) is aria-current.
  await expect(recordRow.and(page.locator('[aria-selected="true"], [aria-current="true"]'))).toHaveCount(1)
  await capture(page, testInfo, 'record-inspector')

  await inspector.getByRole('button', { name: /Open documents/ }).click()
  await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 15000 })
  await capture(page, testInfo, 'document-viewer')
  await viewerChecks(page, testInfo, role)

  const activity = page.getByRole('tablist', { name: 'Document information' }).getByRole('tab', { name: 'Activity', exact: true })
  // Task 0119: below the inline width the information is a drawer the toolbar button opens; open it on purpose rather
  // than reaching for a drawer that may still be closing.
  const infoButton = page.locator('.vw-panel-toggle')
  if (!(await activity.isVisible().catch(() => false)) && await infoButton.isVisible().catch(() => false)) {
    await infoButton.click()
    await expect(activity).toBeVisible({ timeout: 8000 })
  }
  if (await activity.isVisible().catch(() => false)) {
    await activity.click()
    await page.waitForTimeout(250)
    await capture(page, testInfo, 'activity')
  }
  const infoDrawer = page.getByRole('dialog', { name: 'Document information' })
  if (await infoDrawer.count()) {
    await infoDrawer.getByRole('button', { name: 'Close' }).click()
    await expect(infoDrawer).toHaveCount(0)
  }

  await page.getByRole('button', { name: 'Back to records' }).click()
  await expect(recordRow).toBeVisible()
}

// ---- Which sending system Records searches (task 0017) ----

const BUSINESS_HEADERS = { 'X-SDV-Tenant-Id': LOCAL_TENANT, 'X-SDV-Subject': 'local-business-user', 'X-SDV-Roles': 'BUSINESS_USER' }
const LAST_SOURCE_KEY = 'vero.records.sourceId'
/** A record of the canvas's loan system (Seed-SDV-Canvas-Demo.ps1); Redaction Service has no record with this number. */
const CANVAS_RECORD = '300000000001'
type SchemaSource = { sourceId: string; displayName: string; fields: unknown[]; status: 'ACTIVE' | 'PAUSED'; hasRecords: boolean; lastDeliveredAt: string | null }
async function searchSources(page: Page) {
  const r = await page.request.get('/api/v1/business/search-schema', { headers: BUSINESS_HEADERS })
  expect(r.ok(), 'reading the search schema').toBeTruthy()
  return ((await r.json()) as { sources: SchemaSource[] }).sources
}

// ---- The tour's own test record (task 0035) ----
// The steps that make a request and decline it (tasks 0030 and 0031) used the seed's police report on 300000000008,
// so every run added to a demo document's history. They now use this record of the loan system, which only the tour
// uses: one Highly Confidential document, tour-check.pdf. The tour delivers it through the producer API the first time
// and uses it again after that (a new record each run would add a record to the demo lists every time).
const TOUR_RECORD = '399000000001'
const TOUR_FILE = 'tour-check.pdf'
const TOUR_PDF = path.resolve(process.cwd(), '..', '..', 'test-tools', 'fixtures', 'business-viewer-two-page.pdf')
const DANA_HEADERS = { 'X-SDV-Tenant-Id': LOCAL_TENANT, 'X-SDV-Subject': 'local-restricted-steward', 'X-SDV-Roles': 'RESTRICTED_STEWARD', 'Content-Type': 'application/json' }

/** The document ID of tour-check.pdf on the tour's own record, delivered first if it isn't there yet. */
async function tourCheckDocument(page: Page): Promise<string> {
  const los = (await searchSources(page)).find((s) => s.displayName === 'Loan Origination System')
  expect(los, 'the Loan Origination System from Seed-SDV-Canvas-Demo.ps1').toBeTruthy()
  const find = async () => {
    const found = await (await page.request.post('/api/v1/business/search', { headers: DANA_HEADERS, data: { sourceId: los!.sourceId, criteria: { contractNumber: TOUR_RECORD }, page: 1, pageSize: 5 } })).json() as { records: { recordRef: string }[] }
    if (!found.records.length) return null
    const rec = await (await page.request.get('/api/v1/business/records/' + encodeURIComponent(found.records[0].recordRef), { headers: DANA_HEADERS })).json() as { documents: { documentId: string; originalFilename: string }[] }
    return rec.documents.find((d) => d.originalFilename === TOUR_FILE)?.documentId ?? null
  }
  const have = await find()
  if (have) return have
  const producer = { 'X-SDV-Tenant-Id': LOCAL_TENANT, 'X-SDV-Source-Id': los!.sourceId, 'X-SDV-Subject': 'local-demo-producer' }
  const key = `tour-check-${TOUR_RECORD}`
  const sub = await page.request.post('/api/v1/ingestion/submissions', { headers: { ...producer, 'Content-Type': 'application/json' }, data: {
    sourceSubmissionId: key, expectedDocumentCount: 1, expectedDocuments: [{ sourceDocumentId: `${key}-1` }],
    metadata: { contractNumber: TOUR_RECORD, borrowerName: 'Tour Check (test record)', loanType: 'Auto', closingDate: '2026-12-31' } } })
  expect(sub.ok(), `delivering the tour's own record ${TOUR_RECORD}: ${sub.status()} ${await sub.text()}`).toBeTruthy()
  const submissionId = (await sub.json() as { submissionId: string }).submissionId
  const pdf = Buffer.concat([fs.readFileSync(TOUR_PDF), Buffer.from(`\n%vero-tour-copy ${key}\n`)])
  const doc = await page.request.post(`/api/v1/ingestion/submissions/${submissionId}/documents`, { headers: { ...producer,
    'X-SDV-Source-Document-Id': `${key}-1`, 'X-SDV-Filename': TOUR_FILE, 'X-SDV-Sensitivity-Level': 'HIGHLY_CONFIDENTIAL', 'Content-Type': 'application/pdf' }, data: pdf })
  expect(doc.ok(), `delivering ${TOUR_FILE}: ${doc.status()} ${await doc.text()}`).toBeTruthy()
  let id: string | null = null
  await expect.poll(async () => (id = await find()), { message: `${TOUR_FILE} is listed on ${TOUR_RECORD}`, timeout: 15000 }).not.toBeNull()
  return id!
}

/** The tour searches Redaction Service's demo records, so it chooses Redaction Service the way a person does: as their last choice in this browser. */
/**
 * Task 0040 (owner answers, second round): a step that needs one sending system chooses it in Records, with the
 * Filters panel's Source picker, and searches one field there. It never relies on which system delivered last (live
 * checks deliver through Redaction Service, so the newest sender changes from run to run).
 */
async function searchInSource(page: Page, system: string, field: RegExp, value: string) {
  await page.getByRole('button', { name: /^Filters/ }).click()
  const filters = page.getByRole('dialog', { name: 'All filters' })
  await expect(filters).toBeVisible({ timeout: 15000 })
  // By role: the label wraps the picker, so its text also holds the options' names.
  await filters.getByRole('combobox', { name: 'Source', exact: true }).selectOption({ label: system })
  const answered = page.waitForResponse((r) => r.url().endsWith('/api/v1/business/search') && r.request().method() === 'POST'
    && JSON.stringify(r.request().postDataJSON() ?? {}).includes(JSON.stringify(value)), { timeout: 15000 })
  answered.catch(() => { /* awaited below */ })
  await filters.getByLabel(field).fill(value)
  await filters.getByRole('button', { name: 'Show results' }).click()
  await expect(filters).toHaveCount(0)
  expect((await answered).ok(), `the search for ${value} in ${system} was answered`).toBeTruthy()
  await expect(resultsBusy(page)).toHaveCount(0, { timeout: 15000 })
  await expect(page.locator('.rc-results-head'), `searched in ${system}`).toContainText(system)
}

async function chooseRedactionService(page: Page) {
  const redactionService = (await searchSources(page)).find((s) => s.displayName === 'Redaction Service')
  expect(redactionService, 'the Redaction Service sending system').toBeTruthy()
  await page.evaluate(([key, id]) => { try { window.localStorage.setItem(key, id) } catch { /* the default rule still picks it */ } }, [LAST_SOURCE_KEY, redactionService!.sourceId])
}

/**
 * Task 0037, item 7: the tour starts only once Vero is ready, the way a load balancer decides. Readiness
 * (/actuator/health/readiness, through the UI's own proxy) is 200 when the app has started, the database matches this
 * version and answers its ping. Right after a fresh start it is 503 or doesn't answer yet; the first tour run after
 * PR #10 started then and once found Document Steward results still loading after 8 s. This waits for the cause to
 * pass instead of raising any time limit of the steps themselves.
 */
const READY_WAIT_MS = 180_000
async function waitForReadiness(request: APIRequestContext) {
  const started = Date.now()
  let last = 'no answer'
  while (Date.now() - started < READY_WAIT_MS) {
    try {
      const r = await request.get('/actuator/health/readiness', { timeout: 5_000, failOnStatusCode: false })
      if (r.status() === 200) return
      last = `HTTP ${r.status()}`
    } catch (e) {
      last = e instanceof Error ? e.message.split('\n')[0] : String(e)
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  throw new Error(`Vero was not ready after ${READY_WAIT_MS / 1000} s (last answer: ${last}). Is the backend running on 8280?`)
}

// ---- Task 0117 (SPEC §10): every v2 state on iPad (portrait 820×1180, landscape 1180×820) and in the dark theme ----
// The iPad test runs in the "ipad" project (touch, coarse pointer, no hover), so the shots show the touch rules (44 px
// targets, sheets below 900 px, rows instead of tables). The desktop test takes the same states in the dark theme.
// Steps are reached at the start size (landscape or desktop), then each shot resizes and sets the theme on <html>
// (as the theme switch in the account menu does) and puts both back. Files: .runtime/ui-checks/0117/.
type Shot = { width: number; height: number; theme: 'light' | 'dark' }
const IPAD_SHOTS: Shot[] = [
  { width: 820, height: 1180, theme: 'light' }, { width: 820, height: 1180, theme: 'dark' },
  { width: 1180, height: 820, theme: 'light' }, { width: 1180, height: 820, theme: 'dark' },
]
const DARK_SHOTS: Shot[] = [{ width: 1440, height: 1000, theme: 'dark' }]
const IPAD_START = { width: 1180, height: 820 }

// Task 0121 (machine safety, after the 2026-12-08 14:09 log-out): one theme per run. SDV_TOUR_THEME=light|dark keeps only
// that theme's shots; unset keeps both. SDV_TOUR_SHOTS names the folder under .runtime/ui-checks (default 0117).
const TOUR_THEME = process.env.SDV_TOUR_THEME === 'light' || process.env.SDV_TOUR_THEME === 'dark' ? process.env.SDV_TOUR_THEME : null
const TOUR_SHOTS = /^[A-Za-z0-9_-]+$/.test(process.env.SDV_TOUR_SHOTS ?? '') ? process.env.SDV_TOUR_SHOTS! : '0117'

async function v2Shots(page: Page, testInfo: TestInfo, name: string, allShots: Shot[]) {
  const shots = TOUR_THEME ? allShots.filter((s) => s.theme === TOUR_THEME) : allShots
  if (shots.length === 0) return
  const back = page.viewportSize() ?? { width: 1440, height: 1000 }
  const folder = path.resolve(process.cwd(), '..', '..', '.runtime', 'ui-checks', TOUR_SHOTS)
  fs.mkdirSync(folder, { recursive: true })
  const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  for (const shot of shots) {
    await page.setViewportSize({ width: shot.width, height: shot.height })
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), shot.theme)
    await page.waitForTimeout(200) // the media queries in the code (sheet or side panel) re-render
    const file = `${name}-${shot.width}x${shot.height}-${shot.theme}`
    const body = await page.screenshot({ path: path.join(folder, `${file}.png`), animations: 'disabled' })
    await testInfo.attach(file, { body, contentType: 'image/png' })
    await axeCheck(page, file)
  }
  await page.evaluate((t) => { if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme') }, before)
  await page.setViewportSize(back)
  await page.waitForTimeout(200)
}

// Task 0127: an automated accessibility check (axe-core, WCAG 2.0, 2.1 and 2.2 A and AA) of every v2 state, in each
// size and theme it is shot in. Serious and critical findings are collected for the whole test, written next to the shots
// (axe-<project>-<theme>.json) and fail the test at its end, so one run shows them all.
type AxeFinding = { state: string; rule: string; impact: string; help: string; targets: string[] }
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
let axeFindings: AxeFinding[] = []
async function axeCheck(page: Page, state: string) {
  const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  for (const v of result.violations) {
    if (v.impact !== 'serious' && v.impact !== 'critical') continue
    axeFindings.push({ state, rule: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')) })
  }
}
function axeVerdict(testInfo: TestInfo) {
  const folder = path.resolve(process.cwd(), '..', '..', '.runtime', 'ui-checks', TOUR_SHOTS)
  fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, `axe-${testInfo.project.name}-${TOUR_THEME ?? 'both'}.json`)
  fs.writeFileSync(file, JSON.stringify(axeFindings, null, 2))
  const found = axeFindings
  axeFindings = []
  expect(found, `axe: serious or critical findings (all of them in ${file})`).toEqual([])
}

/** Closes the top panel or dialog with Esc (SPEC §1: Esc closes). */
async function closeTop(page: Page) {
  await page.keyboard.press('Escape')
}

/** The v2 states of SPEC §10, in the order of the board IpadV2 (tweak page). Optional states need demo data. */
async function v2States(page: Page, testInfo: TestInfo, shots: Shot[]) {
  axeFindings = []
  await v2StatesShot(page, testInfo, shots)
  axeVerdict(testInfo)
}

async function v2StatesShot(page: Page, testInfo: TestInfo, shots: Shot[]) {
  const shoot = (name: string) => v2Shots(page, testInfo, name, shots)

  // Records: start, results, All filters (a full-height sheet on iPad), the record panel (a bottom sheet on iPad).
  await selectRole(page, 'Business User')
  await expectLanding(page, 'Records')
  await waitForBusinessSearchReady(page)
  await shoot('records-start')
  await searchFor(page, demoRecord)
  if (!(await expectRows(page, testInfo, `record ${demoRecord}`))) return
  await shoot('records-results')
  await page.getByRole('button', { name: /^Filters/ }).click()
  await expect(page.getByRole('dialog', { name: 'All filters' })).toBeVisible({ timeout: 15000 })
  await shoot('records-filters')
  await closeTop(page)
  await expect(page.getByRole('dialog', { name: 'All filters' })).toHaveCount(0)
  await resultRows(page).filter({ hasText: demoRecord }).first().getByRole('button', { name: 'Record details' }).click()
  const panel = recordPanel(page).or(page.getByRole('dialog').filter({ hasText: demoRecord }))
  await expect(panel).toBeVisible({ timeout: 15000 })
  await shoot('records-record-panel')

  // Viewer (rail and side tabs as sheets on iPad; the page and zoom bar floats).
  await panel.getByRole('button', { name: /Open documents/ }).click()
  await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
  await shoot('viewer-business-user')

  // Task 0118 (0117c): the Business user's For you (their own requests and the updates on them; nothing to decide).
  // A Business user has it only once a Business admin lets Business users redact (that is how they ask).
  await openApp(page, '/')
  const forYou = areaTab(page, 'For you')
  if (await forYou.isVisible().catch(() => false)) {
    await forYou.click()
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Only a Business admin decides requests.')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Your requests' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('button', { name: /^(Approve|Decline)/ })).toHaveCount(0)
    await shoot('for-you-business-user')
  } else testInfo.annotations.push({ type: 'not-captured', description: 'For you is not on the Business user’s bar: Business users may not redact in this entity, so they have no requests' })

  // Viewer as the Restricted steward, and "Let IT look" from the person who opened the document (the granting side).
  await openApp(page, '/')
  await selectRole(page, 'Restricted Steward')
  await openViewerFor(page, demoRecord)
  await shoot('viewer-restricted-steward')
  const letItLook = viewer(page).getByRole('button', { name: 'Let IT look', exact: true })
  // Task 0119: below 1400 px a steward's actions after Download sit under More.
  const more = viewer(page).getByRole('button', { name: 'More actions' })
  if (!(await letItLook.isVisible().catch(() => false)) && await more.isVisible().catch(() => false)) await more.click()
  if (await letItLook.isVisible().catch(() => false)) {
    await letItLook.click()
    const grant = page.getByRole('alertdialog', { name: 'Let IT look at this document' })
    await expect(grant).toBeVisible({ timeout: 15000 })
    await shoot('let-it-look-grant')
    await grant.getByRole('button', { name: 'Cancel', exact: true }).click() // nothing is granted by the tour
  } else testInfo.annotations.push({ type: 'not-captured', description: 'Let IT look is not offered on the demo document (Highly Confidential or not offered to this role)' })

  // Quarantine (the Restricted steward has the area): tiles, Open and Released; an incident opens from the right.
  await openApp(page, '/')
  await areaTab(page, 'Quarantine').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Quarantine' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('region', { name: 'Open incidents' })).toBeVisible({ timeout: 15000 })
  await shoot('quarantine')
  const incident = page.locator('.qa-row').first()
  if (await incident.isVisible().catch(() => false)) {
    await incident.click()
    await expect(page.getByRole('dialog').last()).toBeVisible({ timeout: 15000 })
    await shoot('quarantine-incident')
    await closeTop(page)
  }

  // Business admin: For you and its decision panel (a sheet on iPad), Admin rules and oversight, read-only Records.
  await openApp(page, '/')
  await selectRole(page, 'Business Administrator')
  await areaTab(page, 'For you').click()
  await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible({ timeout: 15000 })
  await shoot('for-you')
  const request = page.getByRole('region', { name: 'Waiting requests' }).locator('.fy-row-main').first()
  if (await request.isVisible().catch(() => false)) {
    await request.click()
    await expect(page.getByRole('dialog').last()).toBeVisible({ timeout: 15000 })
    await shoot('for-you-decision')
    await closeTop(page)
  }
  await areaTab(page, 'Admin').click()
  await adminTab(page, 'Search fields')
  await shoot('admin-rules')
  await adminTab(page, 'Legal holds')
  await shoot('admin-oversight')
  await areaTab(page, 'Records').click()
  await openViewerFor(page, demoRecord)
  await shoot('admin-records-viewer')

  // IT: Status (tiles, problems by kind, access granted to IT and support: the receiving side of "Let IT look").
  await openApp(page, '/')
  await selectRole(page, 'IT Administrator')
  await expect(page.getByRole('tablist', { name: 'IT sections' })).toBeVisible({ timeout: 15000 })
  await shoot('it-status')

  // Operations: inside a support session the IT admin grants (as the Platform operations test does), then ended.
  const SESSIONS = '/api/v1/admin/support-sessions'
  const endOpen = async () => {
    const list = await (await page.request.get(SESSIONS, { headers: IT_HEADERS })).json() as { sessionId: string; open: boolean }[]
    for (const s of list.filter((x) => x.open)) expect((await page.request.post(`${SESSIONS}/${s.sessionId}/end`, { headers: IT_HEADERS })).ok()).toBeTruthy()
  }
  await endOpen()
  expect((await page.request.post(SESSIONS, { headers: { ...IT_HEADERS, 'Content-Type': 'application/json' }, data: { minutes: 30, reason: 'Screen tour 0117' } })).status()).toBe(201)
  try {
    await openApp(page, '/')
    await selectRole(page, 'Platform Operations Administrator')
    await expect(page.getByRole('status', { name: 'Support session' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('tablist', { name: 'Platform operations sections' })).toBeVisible({ timeout: 15000 })
    await shoot('operations')
  } finally {
    await endOpen()
  }
}

/**
 * Task 0120 item 7: the Highly Confidential settlement agreement on 300000000003 and Dana Ruiz's (Restricted steward)
 * requests on it that step 0029 shows: an approved print in force and a waiting lowering to Confidential. Whatever is
 * missing is made through the API (Dana asks; the Business admin approves the print). undo() ends the print grant and
 * declines the lowering this call made, and nothing else: the seed's own requests are left as they are.
 */
async function ensureSettlementRequests(page: Page, sourceId: string, record: string): Promise<{ undo: () => Promise<void> }> {
  const admin = { ...ADMIN_HEADERS, 'Content-Type': 'application/json' }
  const found = await (await page.request.post('/api/v1/business/search', { headers: DANA_HEADERS, data: { sourceId, criteria: { contractNumber: record }, page: 1, pageSize: 5 } })).json() as { records: { recordRef: string }[] }
  expect(found.records.length, `${record} from Seed-SDV-Canvas-Demo.ps1`).toBeGreaterThan(0)
  const rec = await (await page.request.get('/api/v1/business/records/' + encodeURIComponent(found.records[0].recordRef), { headers: DANA_HEADERS })).json() as { documents: { documentId: string; originalFilename: string; effectiveSensitivityLevel?: string; sensitivityLevel?: string }[] }
  const doc = rec.documents.find((d) => /settlement/i.test(d.originalFilename) && (d.effectiveSensitivityLevel ?? d.sensitivityLevel) === 'HIGHLY_CONFIDENTIAL')
  expect(doc, `the Highly Confidential settlement agreement on ${record}`).toBeTruthy()
  const documentId = doc!.documentId
  type Mine = { requestId: string; kind: string; status: string; documentId: string | null; requestedLevel: string | null; expiresAt: string; usedAt: string | null }
  const mine = await (await page.request.get('/api/v1/business/access-requests', { headers: DANA_HEADERS })).json() as Mine[]
  const onDoc = mine.filter((r) => r.documentId === documentId)
  // In force for the whole step: approved, unused, and still valid for at least ten more minutes.
  const inForce = (r: Mine) => r.kind === 'PRINT' && r.status === 'APPROVED' && !r.usedAt && new Date(r.expiresAt).getTime() > Date.now() + 10 * 60_000
  let printMade: string | null = null
  if (!onDoc.some(inForce)) {
    // One waiting print per person and document (SDV-APR-004): one left waiting (an earlier run that stopped) is decided instead.
    let id = onDoc.find((r) => r.kind === 'PRINT' && r.status === 'PENDING')?.requestId
    if (!id) {
      const asked = await page.request.post(`/api/v1/business/documents/${documentId}/access-requests`, { headers: DANA_HEADERS, data: { kind: 'PRINT', reason: 'Tour check (task 0029)' } })
      expect(asked.status(), `Dana asks to print the settlement agreement: ${await asked.text()}`).toBe(201)
      id = (await asked.json() as { requestId: string }).requestId
    }
    const approved = await page.request.post(`/api/v1/admin/access-requests/${id}/approve`, { headers: admin })
    expect(approved.ok(), `the Business admin approves Dana's print: ${await approved.text()}`).toBeTruthy()
    printMade = id
  }
  let loweringMade: string | null = null
  if (!onDoc.some((r) => r.kind === 'LOWER_LEVEL' && r.status === 'PENDING' && r.requestedLevel === 'CONFIDENTIAL')) {
    const asked = await page.request.post(`/api/v1/business/documents/${documentId}/sensitivity/lower-request`, { headers: DANA_HEADERS, data: { level: 'CONFIDENTIAL', reason: 'Tour check (task 0029)' } })
    expect(asked.status(), `Dana asks to lower the settlement agreement: ${await asked.text()}`).toBe(201)
    loweringMade = (await asked.json() as { requestId: string | null }).requestId
    expect(loweringMade, 'the lowering waits for a Business admin').toBeTruthy()
  }
  return {
    undo: async () => {
      // Soft checks: a failure here is reported without hiding the step's own failure.
      if (printMade) {
        const ended = await page.request.post(`/api/v1/admin/access-requests/${printMade}/end-grant`, { headers: admin })
        expect.soft(ended.ok(), `ending the print grant the step made: ${ended.status()} ${await ended.text()}`).toBeTruthy()
      }
      if (loweringMade) {
        const declined = await page.request.post(`/api/v1/admin/access-requests/${loweringMade}/decline`, { headers: admin, data: { reason: 'Ended by the screen tour (task 0029)' } })
        expect.soft(declined.ok(), `declining the lowering the step asked for: ${declined.status()} ${await declined.text()}`).toBeTruthy()
      }
    },
  }
}

/** Step 0029's screens (task 0029), with Dana's approved print and waiting lowering in place (ensureSettlementRequests). */
async function sensitivitySteps(page: Page, testInfo: TestInfo, RECORD: string) {
  const inspector = () => recordPanel(page)
  const lockedItem = () => inspector().getByRole('button', { name: /^Restricted document, Highly Confidential/ })
  const viewerBar = () => viewer(page).locator('.vw-bar').first()
  const openRecord = async () => {
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    // Task 0040 (second round): the record's system is chosen in Records, not left to the newest delivery.
    await searchInSource(page, 'Loan Origination System', /^Contract number/, RECORD)
    const row = resultRows(page).filter({ hasText: RECORD }).first()
    await expect(row).toBeVisible({ timeout: 15000 })
    await row.getByRole('button', { name: 'Record details' }).click()
    await expect(inspector()).toBeVisible({ timeout: 15000 })
    await expect(inspector().getByText('Contract level')).toBeVisible()
    return row
  }
  const openDocuments = async () => {
    await inspector().getByRole('button', { name: /Open documents/ }).click()
    await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
  }
  const closeViewer = () => viewer(page).getByRole('button', { name: /^Back to/ }).click()

  // 1. Business user: a lock on the row, a locked item that reveals nothing, no Level, no requests.
  await selectRole(page, 'Business User')
  const row = await openRecord()
  await expect(row.getByRole('img', { name: /Highly Confidential/ })).toBeVisible()
  await expect(lockedItem()).toBeVisible()
  await expect(inspector()).not.toContainText(/settlement/i)
  await expect(inspector().getByRole('button', { name: 'Level', exact: true })).toHaveCount(0)
  await lockedItem().click()
  await expect(page.getByText("You can't open this document", { exact: true }).last()).toBeVisible()
  await capture(page, testInfo, 'sensitivity-business-user-record')
  await openDocuments()
  await expect(viewerBar().getByRole('button', { name: /^Level/ })).toHaveCount(0)
  await expect(viewerBar().getByRole('button', { name: /^Request (download|print)/ })).toHaveCount(0)
  await expect(viewer(page).getByRole('tab', { name: /^Requests/ })).toHaveCount(0)
  await closeViewer()

  // 2. Document steward: the Highly Confidential document stays locked; Level in the panel and the viewer.
  await selectRole(page, 'Document Steward')
  await openRecord()
  await expect(lockedItem()).toBeVisible()
  await inspector().getByRole('button', { name: 'Level', exact: true }).click()
  let dialog = page.getByRole('dialog', { name: 'Change sensitivity level' })
  await expect(dialog.getByRole('radio', { name: /^Whole contract/ })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: 'This document' })).toBeDisabled()
  await dialog.getByRole('radio', { name: /Highly Confidential/ }).check()
  await expect(dialog).toContainText("You won't be able to open the documents on this contract after this change.")
  await expect(dialog.getByRole('button', { name: 'Raise contract to Highly Confidential' })).toBeDisabled() // no reason yet
  await capture(page, testInfo, 'sensitivity-steward-level-dialog')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await openDocuments()
  await expect(viewerBar().getByRole('button', { name: /^Request (download|print)/ })).toHaveCount(0)
  await viewerBar().getByRole('button', { name: /^Level/ }).click()
  dialog = page.getByRole('dialog', { name: 'Change sensitivity level' })
  await expect(dialog.getByRole('radio', { name: 'This document' })).toBeChecked()
  await expect(dialog.getByText('Now')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(viewer(page).getByRole('tab', { name: /^Requests/ })).toBeVisible()
  await closeViewer()

  // 3. Restricted steward: every document opens; for the Highly Confidential one, requests instead of Download and Print.
  await selectRole(page, 'Restricted Steward')
  await openRecord()
  await expect(inspector().getByRole('button', { name: /^Restricted document/ })).toHaveCount(0)
  await expect(inspector().getByRole('button', { name: 'Level', exact: true })).toBeVisible()
  await openDocuments()
  await page.getByRole('navigation', { name: 'Record documents' }).getByRole('button', { name: /Settlement agreement/ }).click()
  await expect(viewerBar()).toContainText('Highly Confidential', { timeout: 15000 })
  await expect(viewerBar().getByRole('button', { name: 'Download', exact: true })).toHaveCount(0)
  await expect(viewerBar().getByRole('button', { name: 'Print', exact: true })).toHaveCount(0)
  await expect(viewerBar().getByRole('button', { name: 'Request download' })).toBeVisible()
  await expect(viewerBar().getByRole('button', { name: /^Print \(approved, use by / })).toBeVisible({ timeout: 15000 })
  await viewer(page).getByRole('tab', { name: /^Requests/ }).click()
  const requests = viewer(page).getByRole('complementary', { name: 'Document information' })
  // Task 0035: the history may also hold earlier requests (used, declined, expired), so look for the two in force
  // (the seed's, or the ones ensureSettlementRequests made, task 0120 item 7).
  const seedHelp = 'from Seed-SDV-Canvas-Demo.ps1 or made by this step (ensureSettlementRequests)'
  await expect(requests.getByRole('listitem').filter({ hasText: /^Print/ }).filter({ hasText: 'Approved · use by' }).first(), `Dana's approved print ${seedHelp}`).toBeVisible()
  await expect(requests.getByRole('listitem').filter({ hasText: 'Lower to Confidential' }).filter({ hasText: 'Waiting for approval' }).first(), `Dana's waiting lowering ${seedHelp}`).toBeVisible()
  await viewerBar().getByRole('button', { name: 'Request download' }).click()
  const pop = page.getByRole('dialog', { name: 'Request a download' })
  await expect(pop).toContainText('A Business admin approves it. Once approved, you can download this document once, within the time your entity allows (24 hours unless IT changed it).')
  await expect(pop.getByRole('button', { name: 'Send request' })).toBeDisabled() // no reason yet
  await capture(page, testInfo, 'sensitivity-restricted-steward-viewer')
  await pop.getByRole('button', { name: 'Cancel' }).click()
  await expect(pop).toHaveCount(0)
  await closeViewer()
}

/**
 * Task 0120 item 9: the tour's quarantine incidents ("Tour check …", step 0049) are taken away again through the API.
 * Vero has no way to delete an incident: it is part of the record of who held and released what (QUARANTINE-MAP), so
 * "taken away" is the most the API allows: each one still open has its documents in force released, one by one, which
 * closes it (an empty incident closes, and a waiting whole-release request with it expires). Closed incidents stay as
 * history under Released. Incidents that someone else named otherwise are never touched; one still being prepared in
 * the background is left (it can't be released until its rows are written) and reported.
 */
async function closeTourIncidents(page: Page, headers: Record<string, string>) {
  type Summary = { incidentId: string; name: string; status: string; preparing: boolean }
  type Incident = { documents: { documentId: string; inForce: boolean }[]; next: string | null }
  const open: Summary[] = []
  for (let next: string | null = null, n = 0; n < 40; n++) {
    const res = await page.request.get('/api/v1/quarantine/incidents' + (next ? '?after=' + encodeURIComponent(next) : ''), { headers })
    if (!res.ok()) return // the list didn't load: nothing is released blindly
    const p = await res.json() as { items: Summary[]; next: string | null }
    open.push(...p.items.filter((i) => i.status === 'OPEN' && /^Tour check /.test(i.name)))
    if (!p.next) break
    next = p.next
  }
  for (const i of open) {
    if (i.preparing) { console.warn(`closeTourIncidents: "${i.name}" is still being prepared; left open`); continue }
    const inForce: string[] = []
    for (let after: string | null = null, n = 0; n < 40; n++) {
      const res = await page.request.get(`/api/v1/quarantine/incidents/${i.incidentId}` + (after ? '?after=' + encodeURIComponent(after) : ''), { headers })
      if (!res.ok()) break
      const one = await res.json() as Incident
      inForce.push(...one.documents.filter((d) => d.inForce).map((d) => d.documentId))
      if (!one.next) break
      after = one.next
    }
    for (const documentId of inForce) {
      const released = await page.request.post(`/api/v1/quarantine/documents/${documentId}/release`, { headers, data: { reason: 'Tour clean-up (task 0120)' } })
      if (!released.ok()) console.warn(`closeTourIncidents: "${i.name}": releasing a document was refused (${released.status()})`)
    }
  }
}

test.describe('SDV role-based screen capture', () => {
  test.beforeAll(async ({ request }) => {
    test.setTimeout(READY_WAIT_MS + 15_000) // the wait for readiness only; every step keeps its own limits
    await waitForReadiness(request)
  })

  test.beforeEach(async ({ page }) => {
    await openApp(page, '/')
    await chooseRedactionService(page)
  })

  test('Records starts with the loan system while a paused, half-set-up system exists', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(240_000) // thirteen full page loads
    // The test case is the leftover paused "Tour test system …" source: no searchable field and no record (reports
    // 0013 and 0017; Seed-SDV-Canvas-Demo.ps1 makes it on a fresh machine).
    const sources = await searchSources(page)
    const leftover = sources.find((s) => /^Tour test system /.test(s.displayName) && s.fields.length === 0)
    expect(leftover, 'the test case: a "Tour test system" source without search fields must exist (keep it, task 0017)').toBeTruthy()
    // Task 0023: the schema says each system's status, whether it holds records and when it last delivered.
    expect(leftover!.status, 'the leftover system is paused').toBe('PAUSED')
    expect(leftover!.hasRecords, 'the leftover system holds no record').toBe(false)
    const los = sources.find((s) => s.displayName === 'Loan Origination System')
    const redactionService = sources.find((s) => s.displayName === 'Redaction Service')
    expect(los && redactionService, 'the loan system and Redaction Service (Seed-SDV-Canvas-Demo.ps1)').toBeTruthy()
    for (const s of [los!, redactionService!]) {
      expect(s.status, `${s.displayName} is active`).toBe('ACTIVE')
      expect(s.hasRecords, `${s.displayName} holds records`).toBe(true)
    }
    // Task 0040 (owner answers, second round): which system delivered last changes from run to run (live checks deliver
    // through Redaction Service), so the tour doesn't rely on it. The loan system is chosen in Records (Filters, Source), and
    // the fallback below expects whichever active system the schema says delivered most recently.
    const newest = sources.filter((s) => s.status === 'ACTIVE' && s.hasRecords && s.fields.length > 0)
      .sort((a, b) => Date.parse(b.lastDeliveredAt ?? '') - Date.parse(a.lastDeliveredAt ?? ''))[0]
    const recordIn: Record<string, string> = { 'Loan Origination System': CANVAS_RECORD, 'Redaction Service': demoRecord }
    expect(newest && recordIn[newest.displayName], `the newest active system (${newest?.displayName}) is one the tour has a record in`).toBeTruthy()
    await selectRole(page, 'Business User')
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)

    const results = page.locator('.rc') // task 0112: the Records page
    const remember = (id: string | null) => page.evaluate(([key, v]) => { if (v) window.localStorage.setItem(key, v); else window.localStorage.removeItem(key) }, [LAST_SOURCE_KEY, id] as const)
    /** Reload, type straight away (before the sending systems have loaded, the cause in report 0017) and search. */
    const searchAfterReload = async (contract: string, system: string, what: string) => {
      await reloadApp(page)
      await searchBox(page).fill(contract)
      await searchBox(page).press('Enter')
      await expect(resultRows(page).filter({ hasText: contract }).first(), `${what}: the default is ${system}`).toBeVisible({ timeout: 15000 })
      await expect(results, `${what}: searched in ${system}`).toContainText(system)
      await expect(page.getByText('no field the search box can use')).toHaveCount(0)
    }

    // Choose the loan system in Records: the choice is remembered in this browser.
    await searchInSource(page, 'Loan Origination System', /^Contract number/, CANVAS_RECORD)
    await expect(resultRows(page).filter({ hasText: CANVAS_RECORD }).first()).toBeVisible({ timeout: 15000 })
    expect(await page.evaluate((key) => window.localStorage.getItem(key), LAST_SOURCE_KEY), 'the choice is remembered').toBe(los!.sourceId)

    // Ten loads in a row: the loan system chosen above (kept), and the half-set-up system remembered instead (it never
    // qualifies, so the active system that delivered most recently is searched).
    for (let i = 1; i <= 10; i++) {
      const leftoverRemembered = i % 2 === 0
      await remember(leftoverRemembered ? leftover!.sourceId : los!.sourceId)
      if (leftoverRemembered) await searchAfterReload(recordIn[newest!.displayName], newest!.displayName, `load ${i}, half-set-up system remembered`)
      else await searchAfterReload(CANVAS_RECORD, 'Loan Origination System', `load ${i}, loan system chosen`)
      await page.getByRole('button', { name: /^Filters/ }).click()
      const filters = page.getByRole('dialog', { name: 'All filters' })
      await expect(filters).toBeVisible()
      await expect(filters).not.toContainText('Tour test system')
      await page.keyboard.press('Escape')
      await expect(filters).toHaveCount(0)
    }

    // A last choice that still qualifies is kept.
    await remember(redactionService!.sourceId)
    await searchAfterReload(demoRecord, 'Redaction Service', 'Redaction Service remembered')

    // Simulated in the browser: Redaction Service, the remembered choice, no longer holds records, so it is ignored.
    const changeSchema = (change: (s: SchemaSource) => SchemaSource) => page.route('**/api/v1/business/search-schema', async (route) => {
      const s = await (await route.fetch()).json() as { sources: SchemaSource[] }
      await route.fulfill({ json: { ...s, sources: s.sources.map(change) } })
    })
    await changeSchema((s) => s.sourceId === redactionService!.sourceId ? { ...s, hasRecords: false, lastDeliveredAt: null } : s)
    await searchAfterReload(CANVAS_RECORD, 'Loan Origination System', 'Redaction Service remembered but without records')
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // Simulated: the loan system is paused. An active system that qualifies comes first, although it delivered earlier.
    await remember(null)
    await changeSchema((s) => s.sourceId === los!.sourceId ? { ...s, status: 'PAUSED' } : s)
    await searchAfterReload(demoRecord, 'Redaction Service', 'loan system paused')
    await page.unrouteAll({ behavior: 'ignoreErrors' })

    // With only systems that can't be searched (simulated in the browser), Records says so.
    await page.route('**/api/v1/business/search-schema', async (route) => {
      const s = await (await route.fetch()).json() as { sources: SchemaSource[] }
      await route.fulfill({ json: { ...s, sources: s.sources.filter((x) => x.fields.length === 0) } })
    })
    await reloadApp(page)
    await expect(results.getByRole('heading', { name: 'There’s nothing to search yet' })).toBeVisible({ timeout: 15000 })
    await expect(results).toContainText('Records appear here once a sending system delivers documents.')
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeDisabled()
    await expect(searchBox(page)).toHaveAttribute('placeholder', 'Nothing to search yet')
    await capture(page, testInfo, 'records-nothing-to-search')
    await areaTab(page, 'Records').click()
    await searchBox(page).fill(demoRecord)
    await searchBox(page).press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'There’s nothing to search yet. Records appear here once a sending system delivers documents.' })).toBeVisible({ timeout: 15000 })
    await page.unrouteAll({ behavior: 'ignoreErrors' }) // a schema request may still be in flight

    // Task 0023 follow-up (owner's answer 2): searchable systems exist, but none holds a record yet (a new
    // installation, simulated in the browser). No system is picked by name; Records says so instead.
    await page.route('**/api/v1/business/search-schema', async (route) => {
      const s = await (await route.fetch()).json() as { sources: SchemaSource[] }
      await route.fulfill({ json: { ...s, sources: s.sources.map((x) => ({ ...x, hasRecords: false, lastDeliveredAt: null })) } })
    })
    await remember(los!.sourceId) // even a stored last choice is not used
    await areaTab(page, 'Records').click()
    await reloadApp(page)
    await expect(results.getByRole('heading', { name: 'There’s nothing to search yet' })).toBeVisible({ timeout: 15000 })
    await expect(results).toContainText('Records appear here once a sending system delivers documents.')
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeDisabled()
    await expect(searchBox(page)).toHaveAttribute('placeholder', 'Nothing to search yet')
    await searchBox(page).fill(CANVAS_RECORD)
    await searchBox(page).press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'There’s nothing to search yet. Records appear here once a sending system delivers documents.' })).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'records-nothing-delivered')
    await areaTab(page, 'Records').click()
    await expect(searchBox(page)).toHaveAttribute('placeholder', 'Nothing to search yet', { timeout: 15000 })
    await expect(page.getByRole('button', { name: /^Filters/ })).toBeDisabled()
    await searchBox(page).fill(CANVAS_RECORD)
    await searchBox(page).press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'There’s nothing to search yet. Records appear here once a sending system delivers documents.' })).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'home-nothing-delivered')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await remember(null)
  })

  // Task 0029: one record seen by the three business roles. Seed-SDV-Canvas-Demo.ps1 gives 300000000003 (Marcus Lee)
  // a Highly Confidential settlement agreement, and Dana Ruiz an approved print of it and a waiting lowering. The
  // tour opens dialogs and cancels them: it changes no level and sends no request from the screens.
  // Task 0120 item 7 (Q-20.1): the seed's approved print lasts 24 hours and its waiting lowering 7 days, so the step
  // makes its own through the API when they are gone (Dana asks, the Business admin approves) and, in a finally, ends
  // the print it approved (end-grant) and declines the lowering it asked for. No reseed. They are made before Dana
  // first opens the app in this browser, so they count as seen and no requester notice pops up over the step.
  test('Sensitivity: business user, document steward and restricted steward on one record (task 0029)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(240_000)
    const RECORD = '300000000003'
    const los = (await searchSources(page)).find((s) => s.displayName === 'Loan Origination System')
    expect(los, 'the Loan Origination System from Seed-SDV-Canvas-Demo.ps1').toBeTruthy()
    const made = await ensureSettlementRequests(page, los!.sourceId, RECORD)
    try {
      await sensitivitySteps(page, testInfo, RECORD)
    } finally {
      await made.undo()
    }
  })

  // Task 0030. Needs Seed-SDV-Canvas-Demo.ps1 (50 waiting print and download requests, a whole-contract request on
  // 300000000002, legal holds). Changes no demo data: Dana Ruiz asks to print the tour's own document (task 0035) and
  // a Business admin declines it, so the notice can be seen (a declined request stays in her history).
  test('Approvals, legal holds, requester notices and the audit level filter (task 0030)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(240_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const dana = as('local-restricted-steward', 'RESTRICTED_STEWARD'), priya = as('local-business-admin', 'BUSINESS_ADMIN')

    // 1. For you (task 0114, SPEC §6): tiles by kind, the yellow "Needs you" line, light contract headers with Select
    // all, plain rows without buttons that open the decision panel. The old Approvals address opens For you.
    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/approvals' })
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible({ timeout: 15000 })
    await expect(areaTab(page, 'For you')).toContainText(/\d+/)
    const list = page.getByRole('region', { name: 'Waiting requests' })
    await expect(list).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(/^Needs you: \d+$/)).toBeVisible()
    const kinds = page.getByRole('group', { name: 'Requests by kind' })
    await expect(kinds.getByRole('button', { name: /Downloads/ })).toBeVisible()
    await expect(list.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0) // rows have no buttons
    // Select: a contract header's tick selects its requests; the light bar names them. Task 0119: since task 0117 the
    // ticks show only with Select (or hover or keyboard focus), so the whole-contract tick is checked after it.
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    // Task 0119: a contract whose only request is the whole-contract one reads "decided one by one", so the tick is
    // found by its own name rather than by the header's words.
    await expect(list.getByRole('checkbox', { name: 'Cannot be selected: whole contract' }).first()).toBeDisabled()
    const first = list.getByRole('group').filter({ has: page.getByRole('checkbox', { name: /^Select all on /, disabled: false }) }).first()
    await first.getByRole('checkbox', { name: /^Select all on / }).check()
    const bar = page.getByRole('region', { name: 'Selected requests' })
    await expect(bar).toContainText(/\d+ selected/)
    await expect(bar.getByRole('button', { name: /^Approve \d+$/ })).toBeVisible()
    await capture(page, testInfo, 'for-you-selected')
    await bar.getByRole('button', { name: 'Clear' }).click()
    await expect(bar).toHaveCount(0)
    await page.getByRole('button', { name: 'Done selecting' }).click()
    // Nothing the board leaves out: no document ID, file name or title.
    const text = await list.innerText()
    expect(text).not.toMatch(/\.pdf|[0-9a-f]{8}-[0-9a-f]{4}-/i)
    // A whole-contract request opens in the panel and says what changes for documents that arrive later.
    await list.getByRole('button', { name: /asks to lower the whole contract/ }).first().click()
    const panel = page.getByRole('dialog', { name: /^Lower / })
    await expect(panel).toContainText('If you approve:')
    await expect(panel).toContainText('documents that arrive later on this contract')
    await capture(page, testInfo, 'for-you-whole-contract')
    // Decline asks a reason (3 to 500 characters). Task 0119: since task 0114b the requester sees the reason, and the
    // dialog says so (forYouRules.ts DECLINE_HELP).
    await panel.getByRole('button', { name: 'Decline…' }).click()
    const decline = page.getByRole('alertdialog', { name: /^Decline / })
    await expect(decline).toContainText('The requester sees your reason.')
    await expect(decline.getByRole('button', { name: 'Decline', exact: true })).toBeDisabled()
    await capture(page, testInfo, 'for-you-decline')
    await decline.getByRole('button', { name: 'Cancel' }).click()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    // Self-approval: the server's refusal (SDV-APR-006) is shown in the catalog's words with its code (task 0044:
    // never the server's own message). The refusal is simulated here, because no local sign-in both asks and approves;
    // the rule itself is tested on the server (AccessRequestApprovalsTest).
    await page.route('**/api/v1/admin/access-requests/*/approve', (route) => route.fulfill({ status: 403, contentType: 'application/json',
      body: JSON.stringify({ code: 'SDV-APR-006', message: "Server text: you can't approve or decline your own request." }) }))
    // Task 0120 item 7: this clicked a row inside `first`, the group found by its enabled "Select all" tick. After
    // "Done selecting" the ticks are hidden again (visibility: hidden, task 0117), so no group has that tick any more
    // and the locator found nothing (0119 run 5, line 2059). The screen is right; any waiting print or download row
    // does here, since the approval is answered by the route above.
    await list.getByRole('button', { name: /wants to (print|download)/ }).first().click()
    await page.getByRole('dialog').last().getByRole('button', { name: 'Approve', exact: true }).click()
    const selfApproval = page.getByRole('alert').filter({ hasText: 'Not approved' })
    await expect(selfApproval).toContainText('You don’t have access to this. Nobody decides their own request. Ask another Business admin to decide it. (SDV-APR-006)')
    await expect(selfApproval).not.toContainText('Server text')
    await page.unroute('**/api/v1/admin/access-requests/*/approve')
    await page.keyboard.press('Escape')

    // 2. Legal holds: the documents a contract number covers by date and level, never their titles; the holds in place
    // with Request release.
    await page.evaluate(() => { window.location.hash = '#/governance/holds' })
    const tabs = page.getByRole('tablist', { name: 'Admin sections' })
    await expect(tabs.getByRole('tab', { name: 'Legal holds' })).toHaveAttribute('aria-selected', 'true', { timeout: 15000 })
    await page.getByLabel('Contract number').fill('300000000001')
    const choice = page.getByRole('group', { name: 'Documents of 300000000001' })
    await expect(choice).toContainText(/^3 documents of 300000000001/, { timeout: 15000 })
    await expect(choice).toContainText('You won’t see their titles or contents')
    await expect(page.getByRole('button', { name: /^Hold \d+ documents?$/ })).toBeDisabled() // no reason yet
    const held = page.getByRole('table', { name: 'Legal holds in place' })
    await expect(held.locator('tbody tr').first()).toBeVisible()
    expect(await held.innerText()).not.toMatch(/\.pdf/i)
    // Task 0071: a release is asked for with a reason; another Business admin decides it.
    await held.getByRole('button', { name: 'Request release' }).first().click()
    const askRelease = page.getByRole('alertdialog', { name: 'Ask to release this hold' })
    await expect(askRelease.getByRole('button', { name: 'Send request' })).toBeDisabled()
    await askRelease.getByRole('button', { name: 'Cancel' }).click()
    await capture(page, testInfo, 'legal-holds')
    await adminTab(page, 'Keeping documents')
    await expect(page.getByRole('region', { name: 'Rule in use' }).getByRole('button', { name: /^\d+( or more)? documents?$/ })).toBeVisible({ timeout: 15000 })

    // 3. A notice after a decision. Dana opens Vero (this browser starts from what is there), asks to print the
    // tour's own document, a Business admin declines it, and the next time she opens Vero she is told; the Requests
    // tab counts it.
    await selectRole(page, 'Restricted Steward')
    // Task 0125: her read state is on the server; its first read counts what is there now as seen.
    expect((await page.request.get('/api/v1/business/access-requests/read-state', { headers: dana })).ok()).toBeTruthy()
    const tourDoc = await tourCheckDocument(page)
    const asked = await page.request.post(`/api/v1/business/documents/${tourDoc}/access-requests`, { headers: dana, data: { kind: 'PRINT', reason: 'Tour check (task 0030)' } })
    let requestId = asked.ok() ? (await asked.json() as { requestId: string }).requestId : ''
    if (!requestId) { // one is already waiting from an earlier run that stopped
      const mine = await (await page.request.get('/api/v1/business/access-requests', { headers: dana })).json() as { requestId: string; documentId: string; kind: string; status: string }[]
      requestId = mine.find((r) => r.documentId === tourDoc && r.kind === 'PRINT' && r.status === 'PENDING')!.requestId
    }
    expect((await page.request.post(`/api/v1/admin/access-requests/${requestId}/decline`, { headers: priya, data: { reason: 'Declined by the screen tour' } })).ok()).toBeTruthy()
    await reloadApp(page)
    const notice = page.getByRole('status', { name: 'Your requests' })
    await expect(notice).toContainText(`Print on ${TOUR_RECORD} declined`, { timeout: 15000 })
    await capture(page, testInfo, 'requester-notice')
    await notice.getByRole('button', { name: 'Dismiss' }).click()
    await reloadApp(page)
    await expect(page.getByRole('status', { name: 'Your requests' })).toHaveCount(0) // told once
    const los = (await searchSources(page)).find((s) => s.displayName === 'Loan Origination System')!
    await page.evaluate(([key, id]) => window.localStorage.setItem(key, id), [LAST_SOURCE_KEY, los.sourceId])
    await reloadApp(page)
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await searchFor(page, TOUR_RECORD)
    await resultRows(page).filter({ hasText: TOUR_RECORD }).first().getByRole('button', { name: 'Record details' }).click()
    await recordPanel(page).getByRole('button', { name: /Open documents/ }).click()
    await page.getByRole('navigation', { name: 'Record documents' }).getByRole('button', { name: /Tour check/ }).click()
    const requestsTab = viewer(page).getByRole('tab', { name: /^Requests/ })
    await expect(requestsTab).toHaveAccessibleName(/1 new decision$/, { timeout: 15000 })
    await requestsTab.click()
    await expect(requestsTab).not.toHaveAccessibleName(/new decision/)
    await viewer(page).getByRole('button', { name: /^Back to/ }).click()
    // Whole-contract requests show with the documents of their record, marked "Whole contract".
    await searchFor(page, '300000000002')
    await resultRows(page).filter({ hasText: '300000000002' }).first().getByRole('button', { name: 'Record details' }).click()
    await recordPanel(page).getByRole('button', { name: /Open documents/ }).click()
    await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
    await viewer(page).getByRole('tab', { name: /^Requests/ }).click()
    await expect(viewer(page).getByRole('complementary', { name: 'Document information' }).getByRole('listitem').filter({ hasText: 'Whole contract' }).first()).toContainText('Lower contract to Confidential')
    await viewer(page).getByRole('button', { name: /^Back to/ }).click()

    // 4. Audit filter by level: only events that recorded the level; a value that names no level is refused, coded.
    // Task 0119: Platform operations sees the audit only inside a support session (task 0116), which the IT admin grants
    // here for the step and ends afterwards.
    const SESSIONS = '/api/v1/admin/support-sessions'
    const endOpen = async () => {
      const open = await (await page.request.get(SESSIONS, { headers: IT_HEADERS })).json() as { sessionId: string; open: boolean }[]
      for (const s of open.filter((x) => x.open)) expect((await page.request.post(`${SESSIONS}/${s.sessionId}/end`, { headers: IT_HEADERS })).ok()).toBeTruthy()
    }
    await endOpen()
    expect((await page.request.post(SESSIONS, { headers: { ...IT_HEADERS, 'Content-Type': 'application/json' }, data: { minutes: 30, reason: 'Screen tour 0030' } })).status()).toBe(201)
    try {
      await selectRole(page, 'Platform Operations Administrator')
      await page.evaluate(() => { window.location.hash = '#/operations/audit' })
      const asked2 = page.waitForRequest((r) => r.url().includes('/api/v1/operations/audit-events?') && r.url().includes('sensitivityLevel=HIGHLY_CONFIDENTIAL'))
      await page.getByLabel('Sensitivity').selectOption({ label: 'Highly Confidential' })
      await asked2
      const ops = as('local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN')
      const hc = await (await page.request.get('/api/v1/operations/audit-events?limit=200&sensitivityLevel=HIGHLY_CONFIDENTIAL', { headers: ops })).json() as { events: { safeDetailsJson: string }[] }
      expect(hc.events.length, 'the seed made Highly Confidential requests').toBeGreaterThan(0)
      expect(hc.events.every((e) => /"(level|sensitivityLevel)":\s*"HIGHLY_CONFIDENTIAL"/.test(e.safeDetailsJson))).toBeTruthy()
      const bad = await page.request.get('/api/v1/operations/audit-events?sensitivityLevel=highly', { headers: ops })
      expect(bad.status()).toBe(400)
      expect((await bad.json() as { code: string }).code).toBe('SDV-SEN-019')
      await capture(page, testInfo, 'audit-highly-confidential')
    } finally {
      await endOpen()
    }
  })

  // Task 0066: redacting a held document asks a Business admin; the original is sealed until the hold is released. It
  // uses the tour's own document.
  test('Redaction on legal hold: approval, sealed original and its end (task 0066)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(180_000)
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': 'bd960ee9-9d54-5053-9958-92aaa54893a6', 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const dana = as('local-restricted-steward', 'RESTRICTED_STEWARD'), priya = as('local-business-admin', 'BUSINESS_ADMIN')
    await selectRole(page, 'Restricted Steward')
    const doc = await tourCheckDocument(page)
    const docPath = `/api/v1/business/documents/${doc}`
    const sealed = async () => (await (await page.request.get(docPath + '/sealed-originals', { headers: dana })).json() as unknown[]).length
    const released = async () => {
      // Task 0118: the list is paged ({items, next, total}, 50 a page); every page is read.
      const holds: { holdId: string; documentId: string }[] = []
      for (let after: string | null = null, first = true; first || after; first = false) {
        const pageOfHolds = await (await page.request.get('/api/v1/admin/legal-holds' + (after ? `?after=${encodeURIComponent(after)}` : ''), { headers: priya })).json() as { items: { holdId: string; documentId: string }[]; next: string | null }
        holds.push(...pageOfHolds.items)
        after = pageOfHolds.next
      }
      for (const h of holds) {
        if (h.documentId !== doc) continue
        // Task 0071: a request that another Business admin approves.
        const waiting = async () => (await (await page.request.get('/api/v1/admin/legal-holds/release-requests', { headers: priya })).json() as { holdId: string; requestId: string }[]).find((w) => w.holdId === h.holdId)
        if (!await waiting()) expect((await page.request.post(`/api/v1/admin/legal-holds/${h.holdId}/release`, { headers: priya, data: { reason: 'Tour check (task 0071)' } })).status()).toBe(202)
        const request = (await waiting())!.requestId
        expect((await page.request.post(`/api/v1/admin/access-requests/${request}/approve`, { headers: priya })).status()).toBe(403)
        expect((await page.request.post(`/api/v1/admin/access-requests/${request}/approve`, { headers: as('local-business-admin-2', 'BUSINESS_ADMIN') })).ok()).toBeTruthy()
      }
    }
    await released() // an earlier run that stopped
    await expect.poll(sealed, { timeout: 60000 }).toBe(0)
    expect((await page.request.post('/api/v1/admin/legal-holds', { headers: priya, data: { documentId: doc, reason: 'Tour check (task 0066)' } })).ok()).toBeTruthy()
    const asked = await page.request.post(docPath + '/redactions', { headers: dana, data: { reason: 'Tour check (task 0066)', confirmed: true, regions: [{ pageNumber: 1, x: 0.8, y: 0.9, width: 0.05, height: 0.02 }] } })
    expect([202, 409]).toContain(asked.status()) // 409: one is waiting from an earlier run
    expect(await sealed()).toBe(0)

    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/foryou/inbox' })
    await page.getByRole('group', { name: 'Requests by kind' }).getByRole('button', { name: /Legal holds/ }).click({ timeout: 15000 })
    const list = page.getByRole('region', { name: 'Waiting requests' })
    // Task 0119: the ticks show with Select (task 0117); Done selecting hides them again.
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    await expect(list.getByRole('checkbox', { name: 'Cannot be selected: document on legal hold' }).first()).toBeDisabled()
    await page.getByRole('button', { name: 'Done selecting', exact: true }).click()
    await list.getByRole('button', { name: /permanently redact/ }).first().click()
    const review = page.getByRole('dialog', { name: 'Redact one document on legal hold' })
    await expect(review).toContainText('The original is kept sealed')
    await capture(page, testInfo, 'for-you-redact-on-hold')
    await review.getByRole('button', { name: 'Approve', exact: true }).click()
    await expect(page.getByText('Approved', { exact: true })).toBeVisible({ timeout: 15000 })
    await page.keyboard.press('Escape')
    await expect.poll(sealed, { timeout: 60000 }).toBe(1)
    expect((await page.request.get(docPath + '/sealed-originals', { headers: as('local-document-steward', 'DOCUMENT_STEWARD') })).status()).toBe(403)

    await selectRole(page, 'Restricted Steward')
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    const los = (await searchSources(page)).find((s) => s.displayName === 'Loan Origination System')!
    await page.evaluate(([key, id]) => window.localStorage.setItem(key, id), [LAST_SOURCE_KEY, los.sourceId])
    await reloadApp(page)
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await searchFor(page, TOUR_RECORD)
    await resultRows(page).filter({ hasText: TOUR_RECORD }).first().getByRole('button', { name: 'Record details' }).click()
    await recordPanel(page).getByRole('button', { name: /Open documents/ }).click()
    await page.getByRole('navigation', { name: 'Record documents' }).getByRole('button', { name: /Tour check/ }).click()
    await page.getByRole('button', { name: 'Open sealed original' }).click({ timeout: 15000 })
    await expect(page.getByRole('img', { name: 'Sealed original page 1' })).toBeVisible({ timeout: 20000 })
    await capture(page, testInfo, 'sealed-original')
    await page.getByRole('alertdialog', { name: 'Sealed original' }).getByRole('button', { name: 'Close', exact: true }).last().click()

    await released()
    await expect.poll(sealed, { timeout: 60000 }).toBe(0)
  })

  // Task 0031 (section 0): "Decided recently" comes from the server (every Business admin's decisions, here one made
  // outside this browser), the expiry note shows the tenant's own window, and an opening records the document's level.
  // Task 0071: a Highly Confidential page in print quality only for an approved print of one's own.
  test('Print quality of Highly Confidential pages (task 0071)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': 'bd960ee9-9d54-5053-9958-92aaa54893a6', 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const dana = as('local-tour-print', 'RESTRICTED_STEWARD'), priya = as('local-business-admin', 'BUSINESS_ADMIN')
    const docPath = `/api/v1/business/documents/${await tourCheckDocument(page)}`
    const { viewingId } = await (await page.request.get(docPath + '/viewer', { headers: dana })).json() as { viewingId: string }
    const at = async (scale: number, printId?: string) => await page.request.get(`${docPath}/viewer/pages/1?scale=${scale}&viewingId=${viewingId}${printId ? '&printId=' + printId : ''}`, { headers: dana })
    const width = async (r: Awaited<ReturnType<typeof at>>) => { expect(r.status()).toBe(200); return (await r.body()).readUInt32BE(16) }
    const screen = await width(await at(1.5))
    expect(await width(await at(2))).toBe(screen)
    expect((await at(2, crypto.randomUUID())).status()).toBe(409)
    const asked = await page.request.post(docPath + '/access-requests', { headers: dana, data: { kind: 'PRINT', reason: 'Tour check (task 0071)' } })
    expect(asked.ok()).toBeTruthy()
    const request = (await asked.json() as { requestId: string }).requestId
    expect((await page.request.post(`/api/v1/admin/access-requests/${request}/approve`, { headers: priya })).ok()).toBeTruthy()
    const print = await page.request.post(docPath + '/print-event', { headers: dana })
    expect(print.status()).toBe(200)
    const printed = await at(2, (await print.json() as { printId: string }).printId)
    expect(await width(printed)).toBeGreaterThan(screen)
    await testInfo.attach('printed-page', { body: await printed.body(), contentType: 'image/png' })
    await (await import('node:fs/promises')).writeFile(testInfo.outputPath('printed-page.png'), await printed.body())
  })

  test('Decided recently, the expiry note and levels on openings (task 0031)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const dana = as('local-restricted-steward', 'RESTRICTED_STEWARD'), priya = as('local-business-admin', 'BUSINESS_ADMIN')

    // A decision made through the API, not on this screen: the drawer must still list it. On the tour's own document
    // (task 0035), so no demo document's history grows.
    const tourDoc = await tourCheckDocument(page)
    const asked = await page.request.post(`/api/v1/business/documents/${tourDoc}/access-requests`, { headers: dana, data: { kind: 'DOWNLOAD', reason: 'Tour check (task 0031)' } })
    let requestId = asked.ok() ? (await asked.json() as { requestId: string }).requestId : ''
    if (!requestId) { // one is already waiting from an earlier run that stopped
      const mine = await (await page.request.get('/api/v1/business/access-requests', { headers: dana })).json() as { requestId: string; documentId: string; kind: string; status: string }[]
      requestId = mine.find((r) => r.documentId === tourDoc && r.kind === 'DOWNLOAD' && r.status === 'PENDING')!.requestId
    }
    expect((await page.request.post(`/api/v1/admin/access-requests/${requestId}/decline`, { headers: priya, data: { reason: 'Declined by the screen tour' } })).ok()).toBeTruthy()
    const decided = await (await page.request.get('/api/v1/admin/access-requests/decided', { headers: priya })).json() as { requestId: string; decision: string; decidedBy: string; reason?: string }[]
    expect(decided[0].requestId, 'newest first').toBe(requestId)
    expect(decided[0].decision).toBe('DECLINE')
    expect(JSON.stringify(decided)).not.toContain('Tour check') // never a reason
    const list = await (await page.request.get('/api/v1/admin/access-requests', { headers: priya })).json() as { pendingExpiryDays: number }

    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/foryou/inbox' })
    await expect(page.getByRole('region', { name: 'Waiting requests' })).toBeVisible({ timeout: 15000 })
    // Task 0114: nobody is told when a request expires, so the line doesn't say so.
    await expect(page.getByText(`requests nobody decides expire after ${list.pendingExpiryDays} day${list.pendingExpiryDays === 1 ? '' : 's'}`)).toBeVisible()
    await expect(page.getByText('and the requester is told')).toHaveCount(0)
    await page.getByRole('button', { name: /^Decided recently/ }).click()
    const recent = page.getByRole('region', { name: 'Decided recently' })
    await expect(recent).toContainText('Decisions by every Business admin in the last 30 days')
    await expect(recent.locator('.fy-line').first()).toContainText(`Declined · Download on ${TOUR_RECORD}`, { timeout: 15000 })
    await expect(recent.locator('.fy-line').first()).toContainText(/ · by .+ · /)
    expect(await recent.innerText()).not.toMatch(/Tour check|\.pdf/)
    await capture(page, testInfo, 'for-you-decided-recently')

    // An opening from now on records the document's effective level, so the audit's level filter finds it.
    const opened = await page.request.get(`/api/v1/business/documents/${tourDoc}/viewer`, { headers: dana })
    expect(opened.ok()).toBeTruthy()
    const viewingId = (await opened.json() as { viewingId: string }).viewingId
    // Task 0119: read as the IT admin; since task 0116 Platform operations reads the audit only inside a support session.
    const ops = as('local-tenant-it', 'IT_ADMIN')
    let levelOfOpening: string | null = null
    for (const level of ['STANDARD', 'CONFIDENTIAL', 'HIGHLY_CONFIDENTIAL']) {
      const events = await (await page.request.get(`/api/v1/operations/audit-events?limit=200&sensitivityLevel=${level}`, { headers: ops })).json() as { events: { auditEventId: string; action: string }[] }
      if (events.events.some((e) => e.auditEventId === viewingId)) levelOfOpening = level
    }
    expect(levelOfOpening, 'the opening is found by the level filter under its level').not.toBeNull()
  })

  test('Reports: the Daily intake report, refusals counted, CSV and who may see it (task 0032)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles })
    const priya = as('local-business-admin', 'BUSINESS_ADMIN')
    type Report = { from: string; to: string; today: string; timeZone: string; sendingSystems: { sourceId: string; displayName: string }[]; totals: { deliveries: number; refused: number; refusedCodes: { code: string; count: number }[] }; systems: { sourceId: string; displayName: string; totals: { refused: number } }[] }
    const report = async (query = '') => {
      const r = await page.request.get('/api/v1/admin/reports/intake' + query, { headers: priya })
      expect(r.ok(), 'the Business admin reads the report').toBeTruthy()
      return await r.json() as Report
    }

    // Business admin only: every other role gets SDV-RPT-001, for the report and its CSV.
    for (const [subject, roles] of [['local-business-user', 'BUSINESS_USER'], ['local-document-steward', 'DOCUMENT_STEWARD'], ['local-restricted-steward', 'RESTRICTED_STEWARD'], ['local-tenant-it-admin', 'IT_ADMIN'], ['local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN']]) {
      for (const path of ['/api/v1/admin/reports/intake', '/api/v1/admin/reports/intake/export']) {
        const refused = await page.request.get(path, { headers: as(subject, roles) })
        expect(refused.status(), `${roles} on ${path}`).toBe(403)
        expect((await refused.json() as { code: string }).code).toBe('SDV-RPT-001')
      }
    }
    // Unclear filters are refused with their codes; intake notices are for stewards.
    const badRange = await page.request.get('/api/v1/admin/reports/intake?from=2026-01-01&to=2026-03-01', { headers: priya })
    expect([badRange.status(), (await badRange.json() as { code: string }).code]).toEqual([400, 'SDV-RPT-002'])
    const badSource = await page.request.get('/api/v1/admin/reports/intake?sourceId=00000000-0000-0000-0000-000000000000', { headers: priya })
    expect((await badSource.json() as { code: string }).code).toBe('SDV-RPT-003')
    expect((await (await page.request.get('/api/v1/business/intake-notices', { headers: priya })).json() as { code: string }).code).toBe('SDV-INT-001')
    expect((await page.request.get('/api/v1/business/intake-notices', { headers: as('local-document-steward', 'DOCUMENT_STEWARD') })).ok()).toBeTruthy()

    // A delivery refused before any submission exists is counted, with its code and request ID. (One INTAKE_REFUSED
    // audit event in the dev database per run; nothing is stored.)
    const before = await report()
    const los = before.sendingSystems.find((s) => s.displayName === 'Loan Origination System')
    expect(los, 'the seed\'s Loan Origination System').toBeTruthy()
    const requestId = `tour-0032-${Date.now()}`
    const sent = await page.request.post('/api/v1/ingestion/submissions', {
      headers: { 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Source-Id': los!.sourceId, 'X-SDV-Subject': 'local-demo-producer', 'Content-Type': 'application/json' },
      data: { sourceSubmissionId: requestId, expectedDocumentCount: 1, metadata: {}, recordSensitivityLevel: 'secret' },
    })
    expect(sent.status()).toBe(400)
    expect((await sent.json() as { code: string }).code).toBe('SDV-SEN-002')
    const after = await report()
    expect(after.totals.refused).toBe(before.totals.refused + 1)
    expect(after.totals.deliveries).toBe(before.totals.deliveries + 1)
    expect(after.totals.refusedCodes.find((c) => c.code === 'SDV-SEN-002')?.count).toBe((before.totals.refusedCodes.find((c) => c.code === 'SDV-SEN-002')?.count ?? 0) + 1)
    expect(after.systems.find((s) => s.sourceId === los!.sourceId)!.totals.refused).toBeGreaterThanOrEqual(1)

    // The screen: tab last, the board's parts, counts only.
    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/reports' })
    const table = page.getByRole('region', { name: 'Deliveries by sending system' })
    await expect(table).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible()
    await expect(page.getByText('Counts only. No document contents, titles or names.')).toBeVisible()
    // Task 0033: the Sensitivity sub-tab is there now (it was disabled in task 0032).
    await expect(page.getByRole('tablist', { name: 'Reports' }).getByRole('tab', { name: 'Sensitivity' })).toBeEnabled()
    // Task 0039: the line under the table changed: refusals and failures of a known sending system are counted; the
    // rest are listed for IT under Problems.
    await expect(page.getByText(/^Refused and failed deliveries from a known sending system are counted here, with the code each got;.*listed for IT under Problems\.$/)).toBeVisible()
    await expect(page.locator('.rpt-kpi').filter({ hasText: /^Failed/ }).locator('i')).toHaveText(/^\d[\d,]* after receipt · \d[\d,]* at intake$/)
    await expect(page.getByRole('button', { name: /^Day Today, / })).toBeVisible()
    await expect(page.getByText(/ \(entity\)$/)).toHaveAttribute('title', new RegExp(after.timeZone.replace('/', '\\/')))
    await expect(page.locator('.rpt-kpi').filter({ hasText: 'Refused at intake' }).locator('b')).toHaveText(after.totals.refused.toLocaleString('en-US'))
    await expect(table.getByRole('row').filter({ hasText: 'All sending systems' })).toBeVisible()
    // The Loan Origination System group: open it (if collapsed); the new refusal is its newest line, or in the CSV.
    const toggle = table.getByRole('button', { name: /^(Expand|Collapse) Loan Origination System$/ })
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await capture(page, testInfo, 'reports-daily-intake')
    expect(await page.locator('.v-main').innerText()).not.toMatch(/\.pdf/i)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // One sending system, then yesterday, then back to today.
    await page.getByLabel('Sending system', { exact: true }).selectOption({ label: 'Loan Origination System' })
    await expect(table.locator('tr.sys')).toHaveCount(1, { timeout: 15000 })
    await page.getByRole('button', { name: /^Day / }).click()
    await page.getByRole('dialog', { name: 'Choose the days' }).getByRole('button', { name: 'Yesterday' }).click()
    await expect(page.getByRole('button', { name: /^Day Yesterday, / })).toBeVisible({ timeout: 15000 })
    await page.getByRole('button', { name: /^Day / }).click()
    await page.getByRole('dialog', { name: 'Choose the days' }).getByRole('button', { name: 'Today' }).click()
    await expect(page.getByRole('button', { name: /^Day Today, / })).toBeVisible({ timeout: 15000 })

    // The CSV: one line per document, with the refusal; downloaded by the screen and audited by the server.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
    expect(download.suggestedFilename()).toBe(`vero-daily-intake-${after.today}.csv`)
    const csv = fs.readFileSync(await download.path() as string, 'utf8')
    expect(csv.split('\r\n')[0]).toBe(`﻿SHA-256 checksum,Request ID,Sending system,Primary identifier,Pages,"Received (${after.timeZone})",Received (UTC),Outcome,Refusal code`)
    expect(csv).toContain(`"${requestId}","Loan Origination System","","",`)
    expect(csv).toMatch(new RegExp(`"${requestId}".*"REFUSED","SDV-SEN-002"`))
    expect(csv).not.toMatch(/\.pdf/i)
    await expect(page.getByText('The file is saved. The export is recorded in the audit.')).toBeVisible()
  })

  test('Reports: the Sensitivity report, attempts by role, CSV and who may see it; stored steward notices (task 0033)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles })
    const priya = as('local-business-admin', 'BUSINESS_ADMIN')
    const dee = as('local-document-steward', 'DOCUMENT_STEWARD')
    type Sens = { from: string; to: string; today: string; timeZone: string; documents: { total: number; highlyConfidential: number }; requests: { kind: string }[]; attempts: { roles: string[]; attempts: number; people: number }[] }
    const sens = async (query = '') => {
      const r = await page.request.get('/api/v1/admin/reports/sensitivity' + query, { headers: priya })
      expect(r.ok(), 'the Business admin reads the Sensitivity report').toBeTruthy()
      return await r.json() as Sens
    }
    const code = async (r: { json: () => Promise<unknown>; status: () => number }) => [r.status(), (await r.json() as { code: string }).code]

    // Business admin only: every other role gets SDV-RPT-001, for the report and its CSV.
    for (const [subject, roles] of [['local-business-user', 'BUSINESS_USER'], ['local-document-steward', 'DOCUMENT_STEWARD'], ['local-restricted-steward', 'RESTRICTED_STEWARD'], ['local-tenant-it-admin', 'IT_ADMIN'], ['local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN']]) {
      for (const path of ['/api/v1/admin/reports/sensitivity', '/api/v1/admin/reports/sensitivity/export']) {
        expect(await code(await page.request.get(path, { headers: as(subject, roles) })), `${roles} on ${path}`).toEqual([403, 'SDV-RPT-001'])
      }
    }
    expect(await code(await page.request.get('/api/v1/admin/reports/sensitivity?from=2025-01-01&to=2026-11-01', { headers: priya }))).toEqual([400, 'SDV-RPT-002'])
    expect(await code(await page.request.get('/api/v1/admin/reports/sensitivity?sourceId=00000000-0000-0000-0000-000000000000', { headers: priya }))).toEqual([400, 'SDV-RPT-003'])

    // Section 0.1: notices are stored; marking needs real references of this tenant (coded otherwise).
    const notices = await (await page.request.get('/api/v1/business/intake-notices', { headers: dee })).json() as { notices: unknown[]; unread: number }
    expect(Array.isArray(notices.notices) && typeof notices.unread === 'number').toBeTruthy()
    expect(await code(await page.request.post('/api/v1/business/intake-notices/read', { headers: dee, data: { noticeIds: ['00000000-0000-0000-0000-000000000000'] } }))).toEqual([404, 'SDV-INT-002'])
    expect(await code(await page.request.post('/api/v1/business/intake-notices/read', { headers: dee, data: { noticeIds: [] } }))).toEqual([400, 'SDV-INT-003'])
    expect(await code(await page.request.post('/api/v1/business/intake-notices/read', { headers: priya, data: { noticeIds: [] } }))).toEqual([403, 'SDV-INT-001'])

    // A real attempt: a Business user tries to open the tour's own Highly Confidential document (task 0035). It is
    // refused (SDV-SEN-008) and counted under Business user, with no name in the report. (One DOCUMENT_ACCESS_REFUSED
    // audit event in the dev database per run.)
    const tourDoc = await tourCheckDocument(page)
    const before = await sens()
    expect(await code(await page.request.get(`/api/v1/business/documents/${tourDoc}/viewer`, { headers: as('local-business-user', 'BUSINESS_USER') }))).toEqual([403, 'SDV-SEN-008'])
    const after = await sens()
    const businessUser = (r: Sens) => r.attempts.find((a) => a.roles.join(',') === 'BUSINESS_USER')
    expect(businessUser(after)!.attempts).toBe((businessUser(before)?.attempts ?? 0) + 1)
    expect(businessUser(after)!.people).toBeGreaterThanOrEqual(1)
    expect(after.documents.highlyConfidential).toBeGreaterThanOrEqual(1)
    expect(after.requests.map((r) => r.kind)).toEqual(['DOWNLOAD', 'PRINT', 'LOWER_LEVEL', 'LOWER_RECORD_LEVEL'])
    expect(after.from).toBe(after.today.slice(0, 8) + '01')

    // The screen: the Sensitivity sub-tab with the board's four cards, this month, counts only.
    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/reports' })
    await page.getByRole('tablist', { name: 'Reports' }).getByRole('tab', { name: 'Sensitivity' }).click()
    const levels = page.getByRole('region', { name: 'Documents by level' })
    await expect(levels).toBeVisible({ timeout: 15000 })
    for (const name of ['Requests', 'Level changes', 'Attempts to open restricted documents']) await expect(page.getByRole('region', { name })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Period This month \(/ })).toBeVisible()
    await expect(levels.getByText(/carr(y|ies) a \w+ level \(all their documents count at that level\)\. On legal hold: /)).toBeVisible()
    const attempts = page.getByRole('region', { name: 'Attempts to open restricted documents' })
    await expect(attempts.getByRole('row').filter({ hasText: /^Business user/ }).getByRole('cell').nth(1)).toHaveText(businessUser(after)!.attempts.toLocaleString('en-US'))
    await expect(attempts.getByText('Who and when: ask for an audit report (Oversight), or IT can filter the audit by level.')).toBeVisible()
    await capture(page, testInfo, 'reports-sensitivity')
    const text = await page.locator('.v-main').innerText()
    expect(text).not.toMatch(/\.pdf/i)
    expect(text).not.toContain('local-business-user')

    // One sending system, then last month, then back to this month.
    await page.getByLabel('Sending system', { exact: true }).selectOption({ label: 'Loan Origination System' })
    await expect(page.getByLabel('Sending system', { exact: true })).toHaveValue(/.+/)
    await page.getByRole('button', { name: /^Period / }).click()
    await page.getByRole('dialog', { name: 'Choose the period' }).getByRole('button', { name: 'Last month' }).click()
    await expect(page.getByRole('button', { name: /^Period Last month \(/ })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('region', { name: 'Requests' }).locator('.rpt-ch span')).toHaveText('last month')
    await page.getByRole('button', { name: /^Period / }).click()
    await page.getByRole('dialog', { name: 'Choose the period' }).getByRole('button', { name: 'This month' }).click()
    await expect(page.getByRole('button', { name: /^Period This month \(/ })).toBeVisible({ timeout: 15000 })
    await page.getByLabel('Sending system', { exact: true }).selectOption({ label: 'All' })

    // The CSV: every count with its period; downloaded by the screen and audited by the server.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
    expect(download.suggestedFilename()).toBe(`vero-sensitivity-${after.from}-to-${after.to}.csv`)
    const csv = fs.readFileSync(await download.path() as string, 'utf8')
    expect(csv.split('\r\n')[0]).toBe('﻿Section,Line,Measure,Count,From,To,Time zone,Sending system')
    expect(csv).toContain(`"Attempts to open restricted documents","Business user","Attempts",`)
    expect(csv).toContain(`"${after.timeZone}","All"`)
    expect(csv).not.toMatch(/\.pdf/i)
    await expect(page.getByText('The file is saved. The export is recorded in the audit.')).toBeVisible()
  })

  // Task 0053: the Storage and retention report: counts only, from the counts kept in the background.
  test('Reports: storage and retention, counts only, CSV with reference and fingerprint (task 0053)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles })
    const priya = as('local-business-admin', 'BUSINESS_ADMIN')
    // Business admin only: every other role gets SDV-RPT-001, for the report and its CSV.
    for (const [subject, roles] of [['local-business-user', 'BUSINESS_USER'], ['local-document-steward', 'DOCUMENT_STEWARD'], ['local-restricted-steward', 'RESTRICTED_STEWARD'], ['local-tenant-it-admin', 'IT_ADMIN'], ['local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN']]) {
      for (const path of ['/api/v1/admin/reports/storage', '/api/v1/admin/reports/storage/export']) {
        const r = await page.request.get(path, { headers: as(subject, roles) })
        expect(r.status(), `${roles} on ${path}`).toBe(403)
        expect((await r.json() as { code: string }).code).toBe('SDV-RPT-001')
      }
    }
    const r = await page.request.get('/api/v1/admin/reports/storage', { headers: priya })
    expect(r.ok(), 'the Business admin reads the Storage and retention report').toBeTruthy()
    const report = await r.json() as { total: { documents: number }; growth: unknown[]; retention: unknown[] }
    expect(report.total.documents).toBeGreaterThan(0)
    expect(report.growth).toHaveLength(12)

    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/reports' })
    await page.getByRole('tablist', { name: 'Reports' }).getByRole('tab', { name: 'Storage and retention' }).click()
    const storage = page.getByRole('region', { name: 'Storage now' })
    await expect(storage).toBeVisible({ timeout: 15000 })
    for (const name of ['Growth', 'Due for deletion', 'Held back from deletion']) await expect(page.getByRole('region', { name })).toBeVisible()
    await expect(storage.getByRole('row').filter({ hasText: /^Total/ })).toContainText(report.total.documents.toLocaleString('en-GB'))
    await expect(page.getByText(/^Counts counted /)).toBeVisible()
    await capture(page, testInfo, 'reports-storage')
    const text = await page.locator('.v-main').innerText()
    expect(text).not.toMatch(/\.pdf/i)

    // The CSV: every count; its reference and fingerprint on screen match the file saved.
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
    expect(download.suggestedFilename()).toMatch(/^vero-storage-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\.csv$/)
    const bytes = fs.readFileSync(await download.path() as string)
    const csv = bytes.toString('utf8')
    expect(csv.split('\r\n')[0]).toBe('﻿Section,Line,Level,Measure,Count,Counted at (UTC),Time zone')
    expect(csv).toContain('"Held back from deletion","Legal hold","All levels","Documents",')
    expect(csv).not.toMatch(/\.pdf/i)
    const fingerprint = (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex')
    await expect(page.getByRole('status').filter({ hasText: 'The file is saved.' })).toContainText(`SHA-256 fingerprint ${fingerprint}.`)
  })

  // Task 0054: the Activity report, from the audit trail: counts only, people by sign-in name.
  test('Reports: activity, by role and level, busiest people, approvals, CSV (task 0054)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles })
    for (const [subject, roles] of [['local-business-user', 'BUSINESS_USER'], ['local-document-steward', 'DOCUMENT_STEWARD'], ['local-restricted-steward', 'RESTRICTED_STEWARD'], ['local-tenant-it-admin', 'IT_ADMIN'], ['local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN']]) {
      for (const path of ['/api/v1/admin/reports/activity', '/api/v1/admin/reports/activity/export']) {
        const r = await page.request.get(path, { headers: as(subject, roles) })
        expect(r.status(), `${roles} on ${path}`).toBe(403)
        expect((await r.json() as { code: string }).code).toBe('SDV-RPT-001')
      }
    }
    const r = await page.request.get('/api/v1/admin/reports/activity', { headers: as('local-business-admin', 'BUSINESS_ADMIN') })
    expect(r.ok(), 'the Business admin reads the Activity report').toBeTruthy()
    const report = await r.json() as { accessTotals: { kind: string; total: number }[] }
    expect(report.accessTotals.map((t) => t.kind)).toEqual(['OPENED', 'PRINTED', 'DOWNLOADED'])

    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/reports' })
    await page.getByRole('tablist', { name: 'Reports' }).getByRole('tab', { name: 'Activity' }).click()
    await expect(page.getByRole('region', { name: 'Opened, printed and downloaded' })).toBeVisible({ timeout: 15000 })
    for (const name of ['Opens refused', 'Highly Confidential approvals', 'Busiest people']) await expect(page.getByRole('region', { name })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Period the last 7 days/ })).toBeVisible()
    await capture(page, testInfo, 'reports-activity')
    const text = await page.locator('.v-main').innerText()
    expect(text).not.toMatch(/\.pdf/i)

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()])
    expect(download.suggestedFilename()).toMatch(/^vero-activity-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\.csv$/)
    const bytes = fs.readFileSync(await download.path() as string)
    expect(bytes.toString('utf8').split('\r\n')[0]).toBe('﻿Section,Line,Level,Measure,Count,From,To,Time zone')
    expect(bytes.toString('utf8')).not.toMatch(/\.pdf/i)
    const fingerprint = (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex')
    await expect(page.getByRole('status').filter({ hasText: 'The file is saved.' })).toContainText(`SHA-256 fingerprint ${fingerprint}.`)
  })

  // Task 0055: the Restrictions page: read-only, everything restricted in one place, records by identifier only.
  test('Business administration: the Restrictions page, read-only, nothing restricted shown (task 0055)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(120_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles })
    for (const [subject, roles] of [['local-business-user', 'BUSINESS_USER'], ['local-document-steward', 'DOCUMENT_STEWARD'], ['local-restricted-steward', 'RESTRICTED_STEWARD'], ['local-tenant-it-admin', 'IT_ADMIN'], ['local-platform-operations-admin', 'PLATFORM_OPERATIONS_ADMIN']]) {
      for (const path of ['/api/v1/admin/restrictions', '/api/v1/admin/restrictions/records?after=x', '/api/v1/admin/restrictions/level-changes?after=x']) {
        const r = await page.request.get(path, { headers: as(subject, roles) })
        expect(r.status(), `${roles} on ${path}`).toBe(403)
        expect((await r.json() as { code: string }).code).toBe('SDV-RST-001')
      }
    }
    const r = await page.request.get('/api/v1/admin/restrictions', { headers: as('local-business-admin', 'BUSINESS_ADMIN') })
    expect(r.ok(), 'the Business admin reads the Restrictions page').toBeTruthy()
    const body = await r.text()
    expect(body).not.toMatch(/\.pdf|documentId|"reason"/i)

    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/restrictions' })
    // Task 0116: six counts, then each part (read only).
    await expect(page.getByRole('group', { name: 'Restrictions at a glance' })).toBeVisible({ timeout: 15000 })
    for (const name of ['Restricted documents by sending system', 'Lowering requests waiting', 'Legal holds', 'Quarantine', /^Records with a record level/, /^Level changes, last 30 days/]) await expect(page.getByRole('region', { name })).toBeVisible()
    await capture(page, testInfo, 'governance-restrictions')
    const text = await page.locator('.v-main').innerText()
    expect(text).not.toMatch(/\.pdf/i)
    // It links to the page that acts: Legal holds.
    await page.getByRole('region', { name: 'Legal holds' }).getByRole('button', { name: 'Legal holds' }).click()
    await expect(page).toHaveURL(/#\/governance\/holds/)
  })

  // Task 0049: the quarantine screens, on the tour's own record (one Highly Confidential document), so no demo
  // document's history grows. Every quarantine it makes is released again before the step ends (and at its start, if
  // an earlier run stopped half-way), so the record is available afterwards. Released incidents stay as history.
  test('Quarantine: an incident by filter, review, temporarily unavailable, release approval and exposure (task 0049)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(300_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const dana = as('local-restricted-steward', 'RESTRICTED_STEWARD')
    const tourDoc = await tourCheckDocument(page)
    const releaseLeftover = async () => {
      // Not quarantined: refused with SDV-QUA-011, which is fine here.
      await page.request.post(`/api/v1/quarantine/documents/${tourDoc}/release`, { headers: dana, data: { reason: 'Tour clean-up (task 0049)' } })
      // Task 0120 item 9: and every "Tour check …" incident this or an earlier run left open is closed.
      await closeTourIncidents(page, dana)
    }
    await releaseLeftover()
    const name = `Tour check ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`
    try {
      // 1. Dana (Restricted steward): the Quarantine area, and a new incident by filter with the server's live count.
      await selectRole(page, 'Restricted Steward')
      await areaTab(page, 'Quarantine').click()
      await expect(page.getByRole('heading', { level: 1, name: 'Quarantine' })).toBeVisible({ timeout: 15000 })
      await expect(page.getByRole('region', { name: 'Open incidents' })).toBeVisible({ timeout: 15000 })
      await capture(page, testInfo, 'quarantine-list')
      // Task 0115: tiles, the Open and Released groups; New incident by filter replaces the list until it is done.
      await expect(page.getByRole('group', { name: 'Quarantine at a glance' })).toContainText('Documents held now')
      await page.getByRole('button', { name: 'New incident by filter', exact: true }).click() // task 0119: the empty Open group's header names it too
      const form = page.getByRole('region', { name: 'New incident by filter' })
      await form.getByLabel('Received from').fill('2020-01-01')
      await form.getByLabel('Received to').fill(new Date().toISOString().slice(0, 10))
      await form.getByRole('combobox', { name: 'Sending system' }).selectOption({ label: 'Loan Origination System' })
      await expect(form.getByText('Sensitive · whole value').first(), 'sensitive fields are marked (task 0079)').toBeVisible()
      await form.getByLabel(/^Contract number/).fill(TOUR_RECORD)
      const all = form.getByRole('checkbox', { name: 'Select all 1 matching document' })
      await expect(all, 'the server counts the one tour document').toBeVisible({ timeout: 15000 })
      await form.getByLabel('Incident name').fill(name)
      await form.getByLabel('Reason').fill('Tour check of the quarantine screens (task 0049)')
      await expect(form.getByRole('button', { name: 'Quarantine' })).toBeDisabled()
      await all.check()
      await capture(page, testInfo, 'quarantine-new-incident')
      await form.getByRole('button', { name: 'Quarantine 1 document' }).click()

      // 2. The incident panel (task 0115: from the right, over the list): the review list (oldest first, level shown),
      // Open, Release…, the one-by-one limit, the whole-incident request.
      const incident = page.getByRole('region', { name: `Incident ${name}` })
      await expect(page.getByRole('dialog', { name })).toContainText(/Releases one by one today: \d+ of 25/, { timeout: 15000 }) // task 0118: the server's exact count
      await expect(incident).toBeVisible({ timeout: 15000 })
      const review = page.getByRole('table', { name: 'Quarantined documents' })
      await expect(review.locator('tbody tr')).toHaveCount(1)
      await expect(review).toContainText(TOUR_RECORD)
      await expect(review).toContainText('Highly Confidential')
      await expect(review.getByRole('button', { name: `Release ${TOUR_RECORD}` })).toBeVisible()
      await capture(page, testInfo, 'quarantine-incident')

      // 3. Review in the viewer: read and correct only; no print, download or level change while quarantined.
      await review.getByRole('button', { name: `Open ${TOUR_RECORD}` }).click()
      await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
      const v = viewer(page)
      await expect(v.getByRole('status').filter({ hasText: 'Quarantined.' })).toBeVisible()
      // The file name as the server names it when the document opens, never the review list's placeholder.
      await expect(v.getByRole('button', { name: /Switch document/ })).toContainText(TOUR_FILE)
      await expect(v.getByRole('button', { name: 'Redact' })).toBeVisible()
      await expect(v.getByRole('button', { name: /^(Download|Print|Request download|Request print|Level)/ })).toHaveCount(0)
      await capture(page, testInfo, 'quarantine-review-viewer')
      await v.getByRole('button', { name: 'Back to incident' }).click()
      await expect(incident).toBeVisible({ timeout: 15000 })

      // 4. The exposure report and its CSV, with the server's reference and fingerprint.
      await incident.getByRole('button', { name: 'Exposure report' }).click()
      const exposure = page.getByRole('dialog', { name: `Exposure: ${name}` })
      await expect(exposure.getByRole('group', { name: 'Documents by level' })).toContainText('Highly Confidential1')
      await expect(exposure).toContainText(TOUR_RECORD)
      expect(await exposure.innerText()).not.toMatch(/\.pdf|Tour check of the quarantine screens/i)
      const [download] = await Promise.all([page.waitForEvent('download'), exposure.getByRole('button', { name: 'Export CSV' }).click()])
      expect(download.suggestedFilename()).toMatch(/^vero-quarantine-exposure-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\.csv$/)
      await expect(exposure.getByRole('status')).toContainText(/Reference [0-9a-f-]{36}\. SHA-256 fingerprint [0-9a-f]{64}\./)
      // Task 0052: the CSV streams; the fingerprint shown is the SHA-256 of the file as saved.
      const exposureCsv = await (await import('node:fs/promises')).readFile(await download.path())
      const exposureFingerprint = (await import('node:crypto')).createHash('sha256').update(exposureCsv).digest('hex')
      await expect(exposure.getByRole('status')).toContainText(`SHA-256 fingerprint ${exposureFingerprint}.`)
      await capture(page, testInfo, 'quarantine-exposure')
      await exposure.getByRole('button', { name: 'Close' }).click()

      // 5. Maya (Business user): temporarily unavailable in the search row and the record panel, never the level or why.
      await selectRole(page, 'Business User')
      await expect(areaTab(page, 'Quarantine')).toHaveCount(0)
      await areaTab(page, 'Records').click()
      await searchInSource(page, 'Loan Origination System', /^Contract number/, TOUR_RECORD)
      const row = resultRows(page).filter({ hasText: TOUR_RECORD }).first()
      await expect(row.getByRole('img', { name: 'A document is temporarily unavailable' })).toBeVisible()
      await expect(row.getByRole('img', { name: /Highly Confidential/ })).toHaveCount(0)
      await row.getByRole('button', { name: 'Record details' }).click()
      const panel = recordPanel(page)
      await expect(panel.getByRole('button', { name: /^Temporarily unavailable document/ })).toBeVisible({ timeout: 15000 })
      // Task 0051: under "Temporarily unavailable", nothing else.
      expect(await panel.innerText()).not.toMatch(/Highly Confidential|quarantin|Tour check of the quarantine|comes back|reviewed/i)
      await capture(page, testInfo, 'quarantine-unavailable-business-user')

      // 6. Daniel (Document steward): can open nothing in it, so the incident's name isn't shown to them (task 0071).
      await selectRole(page, 'Document Steward')
      await areaTab(page, 'Quarantine').click()
      await expect(page.getByRole('group', { name: 'Quarantine at a glance' })).toContainText('Open incidents', { timeout: 15000 })
      await expect(page.getByText(name)).toHaveCount(0)
      await capture(page, testInfo, 'quarantine-steward-hidden-level')

      // 7. Dana asks to release the whole incident; Priya (Business admin) decides it on its own in For you.
      await selectRole(page, 'Restricted Steward')
      await areaTab(page, 'Quarantine').click()
      await page.getByRole('region', { name: 'Open incidents' }).getByRole('button', { name }).click()
      await page.getByRole('button', { name: 'Request release of whole incident' }).click()
      const ask = page.getByRole('alertdialog', { name: 'Request release of the whole incident' })
      await ask.getByLabel('Why it can be released').fill('Tour check: review finished')
      await ask.getByRole('button', { name: 'Send request' }).click()
      await expect(page.getByText(/asked to release the whole incident/)).toBeVisible({ timeout: 15000 })
      await selectRole(page, 'Business Administrator')
      await page.evaluate(() => { window.location.hash = '#/foryou/inbox' })
      await page.getByRole('group', { name: 'Requests by kind' }).getByRole('button', { name: /Quarantine releases/ }).click({ timeout: 15000 })
      const releases = page.getByRole('region', { name: 'Waiting requests' })
      const releaseRow = releases.getByRole('group').filter({ hasText: name })
      await expect(releaseRow).toBeVisible({ timeout: 15000 })
      expect(await releases.innerText()).not.toMatch(/review finished|Tour check of the quarantine/i)
      // Task 0119: ticks show only with Select since task 0117.
      await page.getByRole('button', { name: 'Select', exact: true }).click()
      await expect(releaseRow.getByRole('checkbox', { name: /quarantine release is decided on its own/ })).toBeDisabled() // never in bulk
      await capture(page, testInfo, 'for-you-release-row')
      await page.getByRole('button', { name: 'Done selecting', exact: true }).click()
      await releaseRow.getByRole('button', { name: /asks to release/ }).click()
      const decide = page.getByRole('dialog', { name: `Release “${name}”` })
      await expect(decide).toContainText('Highly Confidential 1')
      await expect(decide.getByRole('region', { name: 'Documents in this incident' })).toBeVisible()
      await capture(page, testInfo, 'for-you-release-incident')
      await decide.getByRole('button', { name: 'Approve', exact: true }).click()
      await expect(page.getByText('Release approved')).toBeVisible({ timeout: 15000 })
      // Task 0108: the list comes a page at a time; look through the pages for it.
      const after: { name: string; status: string }[] = []
      for (let next: string | null = null, n = 0; n < 40; n++) {
        const p = await (await page.request.get('/api/v1/quarantine/incidents' + (next ? '?after=' + encodeURIComponent(next) : ''), { headers: dana })).json() as { items: { name: string; status: string }[]; next: string | null }
        after.push(...p.items)
        if (!p.next) break
        next = p.next
      }
      expect(after.find((i) => i.name === name)?.status, 'the approval released the incident').toBe('RELEASED')

      // 8. One document from the record panel (and the viewer's button), then released from the review list.
      await selectRole(page, 'Restricted Steward')
      await areaTab(page, 'Records').click()
      await searchInSource(page, 'Loan Origination System', /^Contract number/, TOUR_RECORD)
      await resultRows(page).filter({ hasText: TOUR_RECORD }).first().getByRole('button', { name: 'Record details' }).click()
      const dPanel = recordPanel(page)
      await dPanel.getByRole('button', { name: 'Open documents' }).click()
      await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
      await viewer(page).getByRole('button', { name: 'Quarantine', exact: true }).click()
      const fromViewer = page.getByRole('alertdialog', { name: 'Quarantine a document' })
      await expect(fromViewer.getByRole('radio', { name: 'A new incident' })).toBeChecked()
      await capture(page, testInfo, 'quarantine-from-viewer')
      await fromViewer.getByRole('button', { name: 'Cancel' }).click()
      await viewer(page).getByRole('button', { name: 'Back to records' }).click()
      await dPanel.getByRole('button', { name: 'Quarantine a document' }).click()
      const one = page.getByRole('alertdialog', { name: 'Quarantine a document' })
      await one.getByLabel('Incident name').fill(name + ' (one document)')
      await one.getByLabel('Reason').fill('Tour check: one document (task 0049)')
      await one.getByRole('button', { name: 'Quarantine', exact: true }).click()
      await expect(one).toHaveCount(0, { timeout: 15000 })
      // The reviewer still sees the document, marked Quarantined; nothing is left to quarantine on this record.
      await expect(dPanel.getByRole('button', { name: /tour-check\.pdf.*Quarantined/ })).toBeVisible({ timeout: 15000 })
      await expect(dPanel.getByRole('button', { name: 'Quarantine a document' })).toHaveCount(0)
      await capture(page, testInfo, 'quarantine-from-record-panel')
      await areaTab(page, 'Quarantine').click()
      await page.getByRole('region', { name: 'Open incidents' }).getByRole('button', { name: `${name} (one document)` }).click()
      await page.getByRole('table', { name: 'Quarantined documents' }).getByRole('button', { name: `Release ${TOUR_RECORD}` }).click()
      const rel = page.getByRole('alertdialog', { name: 'Release this document?' })
      await rel.getByLabel('Why it can be released').fill('Tour check: nothing exposed')
      await rel.getByRole('button', { name: 'Release document' }).click()
      await expect(page.getByRole('table', { name: 'Quarantined documents' })).toContainText('Released', { timeout: 15000 })
      // Task 0115: × closes the panel; the Released group (folded, the history) holds it.
      await page.getByRole('dialog', { name: `${name} (one document)` }).getByRole('button', { name: 'Close' }).click()
      await page.getByRole('button', { name: /Kept as history/ }).click()
      await expect(page.getByRole('region', { name: 'Released incidents' })).toContainText(name)
      await capture(page, testInfo, 'quarantine-released')
    } finally {
      await releaseLeftover()
    }
  })

  // Task 0050: the sealed audit report. A Business admin generates one (today's refusals, so it stays small), downloads
  // its CSV and PDF, and verifies the CSV (it matches) and a changed copy (it fails); IT sees the same register; a
  // Steward is refused. Each run adds one report to the register (reports can't be removed: the register is append-only).
  test('Sealed audit report: generate, download, verify, and who may (task 0050)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    test.setTimeout(180_000)
    const TENANT = 'bd960ee9-9d54-5053-9958-92aaa54893a6'
    const as = (subject: string, roles: string) => ({ 'X-SDV-Tenant-Id': TENANT, 'X-SDV-Subject': subject, 'X-SDV-Roles': roles, 'Content-Type': 'application/json' })
    const day = new Date().toISOString().slice(0, 10)

    // Nobody but a Business admin or IT: a Steward and a Business user are refused (SDV-AUD-010).
    for (const [who, roles] of [['local-document-steward', 'DOCUMENT_STEWARD'], ['local-business-user', 'BUSINESS_USER']]) {
      const refused = await page.request.get('/api/v1/audit-reports', { headers: as(who, roles) })
      expect(refused.status()).toBe(403)
      expect((await refused.json() as { code: string }).code).toBe('SDV-AUD-010')
    }

    // 1. Priya generates a report: today, refusals only.
    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/governance/audit-report' })
    await expect(page.getByRole('heading', { level: 1, name: 'Audit reports' })).toBeVisible({ timeout: 15000 })
    const form = page.getByRole('region', { name: 'New audit report' })
    await form.getByLabel('First day').fill(day)
    await form.getByLabel('Last day').fill(day)
    await form.getByRole('combobox', { name: 'Result' }).selectOption({ label: 'Refused' })
    await form.getByRole('button', { name: 'Generate report' }).click()
    const made = form.getByRole('status').filter({ hasText: /^Report [0-9a-f]{8} · / })
    await expect(made).toBeVisible({ timeout: 30000 })
    const register = page.getByRole('table', { name: 'Audit report register' })
    await expect(register.locator('tbody tr').first()).toContainText('Result: Refused')
    await capture(page, testInfo, 'audit-report-generated')

    // 2. The CSV: stamped, no file names; its SHA-256 is the fingerprint the register shows.
    const [csvFile] = await Promise.all([page.waitForEvent('download'), made.getByRole('button', { name: 'CSV' }).click()])
    expect(csvFile.suggestedFilename()).toMatch(/^vero-audit-report-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\.csv$/)
    const csvPath = testInfo.outputPath('sealed-audit-report.csv')
    await csvFile.saveAs(csvPath)
    const csv = fs.readFileSync(csvPath)
    const text = csv.toString('utf8')
    expect(text).toContain('"Vero sealed audit report"')
    expect(text).toContain('"Generated by","Priya Natarajan"')
    expect(text).toContain('"Filters","Result: Refused"')
    expect(text).not.toMatch(/\.pdf/i)
    const fingerprint = (await import('node:crypto')).createHash('sha256').update(csv).digest('hex')
    await expect(page.getByRole('status').filter({ hasText: 'The CSV is saved.' })).toContainText(`SHA-256 fingerprint of the CSV ${fingerprint}.`)
    await expect(register.locator('tbody tr').first().locator('td[title]')).toHaveAttribute('title', fingerprint)

    // 3. The PDF, made from the same CSV.
    const [pdfFile] = await Promise.all([page.waitForEvent('download'), made.getByRole('button', { name: 'PDF' }).click()])
    expect(pdfFile.suggestedFilename()).toMatch(/\.pdf$/)
    const pdfPath = testInfo.outputPath('sealed-audit-report.pdf')
    await pdfFile.saveAs(pdfPath)
    expect(fs.readFileSync(pdfPath).subarray(0, 5).toString('latin1')).toBe('%PDF-')
    await capture(page, testInfo, 'audit-report-register')

    // 4. Verify: the unchanged CSV matches; a copy with one character changed does not.
    const verify = page.getByRole('region', { name: 'Verify an audit report' })
    await verify.getByLabel("The report's CSV file").setInputFiles(csvPath)
    await expect(verify.getByRole('status')).toContainText('Matches.', { timeout: 15000 })
    await expect(verify.getByRole('status')).toContainText('Priya Natarajan')
    await capture(page, testInfo, 'audit-report-verify-match')
    const changedPath = testInfo.outputPath('sealed-audit-report-changed.csv')
    fs.writeFileSync(changedPath, Buffer.from(text.replace('"Generated by","Priya Natarajan"', '"Generated by","Someone Else"'), 'utf8'))
    await verify.getByLabel("The report's CSV file").setInputFiles(changedPath)
    await expect(verify.getByRole('status')).toContainText('No match.', { timeout: 15000 })
    await capture(page, testInfo, 'audit-report-verify-changed')
    // A pasted fingerprint from the PDF works the same way.
    await verify.getByLabel('Its fingerprint, from the PDF').fill(fingerprint.toUpperCase())
    await verify.getByRole('button', { name: 'Check', exact: true }).click() // task 0116 (boards AdminOversight, ItAdmin): the button reads Check
    await expect(verify.getByRole('status')).toContainText('Matches.', { timeout: 15000 })

    // 5. IT sees the same register under its own Audit report tab.
    await selectRole(page, 'IT Administrator')
    await page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: 'Audit report' }).click()
    await expect(page.getByRole('table', { name: 'Audit report register' }).locator('td[title="' + fingerprint + '"]')).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'audit-report-it')
  })

  // Task 0030: approve 50 waiting requests in one go. Opt-in, because it uses up the seed's 50 waiting print and
  // download requests (run Seed-SDV-Canvas-Demo.ps1 again afterwards to make them again).
  test('Bulk approval of the 50 waiting print and download requests (task 0030)', async ({ page }, testInfo) => {
    test.skip(process.env.SDV_BULK_APPROVAL_REGRESSION !== '1', 'Opt-in: set SDV_BULK_APPROVAL_REGRESSION=1 (approves the seed\'s 50 waiting requests)')
    test.skip(!isDesktop(testInfo), 'Desktop only.')
    test.setTimeout(180_000)
    await selectRole(page, 'Business Administrator')
    await page.evaluate(() => { window.location.hash = '#/foryou/inbox' })
    const list = page.getByRole('region', { name: 'Waiting requests' })
    await expect(list).toBeVisible({ timeout: 15000 })
    // Task 0114: the kinds are tiles; Select shows the ticks.
    const chips = page.getByRole('group', { name: 'Requests by kind' })
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    // Downloads, then Prints: each group's tick selects its requests of that kind; the selection is kept between tiles.
    for (const chip of [/Downloads/, /Prints/]) {
      await chips.getByRole('button', { name: chip }).click()
      const boxes = list.getByRole('checkbox', { name: /^Select all on / })
      for (let i = 0; i < await boxes.count(); i++) if (await boxes.nth(i).isEnabled()) await boxes.nth(i).check()
    }
    const bar = page.getByRole('region', { name: 'Selected requests' })
    await expect(bar).toContainText('50 selected')
    await capture(page, testInfo, 'for-you-bulk-50')
    const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/admin/access-requests/decisions') && r.request().method() === 'POST')
    await bar.getByRole('button', { name: 'Approve 50' }).click()
    const body = await (await sent).json() as { decided: number; notDecided: number }
    expect(body).toEqual(expect.objectContaining({ decided: 50, notDecided: 0 }))
    await expect(page.getByText('50 requests approved')).toBeVisible()
    await chips.getByRole('button', { name: /Prints/ }).click() // the pressed tile again shows every kind
    await expect(chips.getByRole('button', { name: /^Downloads 0$/ })).toBeVisible({ timeout: 15000 })
  })

  test('Business User screens', async ({ page }, testInfo) => {
    await selectRole(page, 'Business User')
    await homeSteps(page, testInfo)
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await capture(page, testInfo, 'search')
    await captureAccountMenu(page, testInfo)
    await tryBusinessRecordJourney(page, testInfo, 'Business User')
    await recentlyViewedSteps(page, testInfo)
  })

  test('Document Steward redaction end to end', async ({ page }, testInfo) => {
    // Opt-in, like the comment test: every run permanently redacts a small area of a demo document.
    test.skip(process.env.SDV_REDACTION_REGRESSION !== '1', 'Opt-in: set SDV_REDACTION_REGRESSION=1 (permanently redacts demo record 100000000003)')
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    await selectRole(page, 'Document Steward')
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await openViewerFor(page, redactionRecord)
    await page.getByRole('button', { name: 'Redact', exact: true }).click()
    const img = page.getByRole('img', { name: /Document page 1/ })
    const box = await img.boundingBox()
    if (!box) throw new Error('page 1 image has no box')
    await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.08)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.14, { steps: 6 })
    await page.mouse.up()
    await expect(page.locator('.vw-redact-bar')).toContainText('1 region marked')
    await page.getByRole('button', { name: 'Review', exact: true }).click()
    const review = page.getByRole('alertdialog', { name: 'Apply permanent redaction' })
    await expect(review).toContainText('Marked areas are removed for every user and the original is not kept.')
    await review.getByLabel(/Corrective reason/).fill('Automated e2e check of permanent redaction on a demo document.')
    await review.getByLabel(/I understand this cannot be undone/).check()
    await capture(page, testInfo, 'redaction-review')
    await review.getByRole('button', { name: 'Apply permanent redaction' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Permanent corrective redaction completed' })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
    await capture(page, testInfo, 'redaction-applied')
    // Task 0018 follow-up: the record's document list now says the document was redacted.
    await reloadApp(page)
    await openViewerFor(page, redactionRecord)
    await expect(page.getByRole('navigation', { name: 'Record documents' })).toContainText('redacted', { timeout: 15000 })
  })

  // Task 0065: the real sign-in flow of the browser, against a login system this test plays. Vero itself runs with the
  // local test sign-in here, so each API request's bearer token is checked and replaced on its way.
  test('Sign-in in the browser: first start, refused, entity switch, ended, signed out (task 0065)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only).')
    const LOGIN = 'https://login.vero.test'
    let signIns = 0, refuse = false, apiEnded = false, outs = 0
    const tokens = new Set<string>()
    await page.addInitScript(() => { window.sessionStorage.setItem('sdv.dev.security-mode', 'OIDC') })
    await page.route('**/api/v1/**', (route) => {
      const headers = { ...route.request().headers() }
      const bearer = (headers['authorization'] ?? '').replace('Bearer ', '')
      if (apiEnded || !tokens.has(bearer)) return route.fulfill({ status: 401, json: { code: 'SDV-AUT-003', message: 'x', reference: 'tour-0065' } })
      const entity = headers['x-sdv-entity-id'] ?? 'bd960ee9-9d54-5053-9958-92aaa54893a6'
      delete headers['authorization']
      return route.continue({ headers: { ...headers, 'x-sdv-tenant-id': entity, 'x-sdv-subject': 'local-business-user', 'x-sdv-roles': 'BUSINESS_USER' } })
    })
    await page.route('**/api/v1/session/sign-in', (route) => route.fulfill({ json: { mode: 'oidc', issuer: LOGIN, provider: 'tour', clientId: 'vero-web', scope: 'openid profile',
      authorizationEndpoint: LOGIN + '/auth', tokenEndpoint: LOGIN + '/token', endSessionEndpoint: LOGIN + '/out', revocationEndpoint: null } }))
    await page.route(LOGIN + '/**', async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/auth') {
        expect(url.searchParams.get('code_challenge_method')).toBe('S256')
        expect(url.searchParams.has('nonce')).toBe(false)
        const back = new URL(url.searchParams.get('redirect_uri')!)
        back.searchParams.set('state', url.searchParams.get('state')!)
        if (refuse) back.searchParams.set('error', 'access_denied'); else back.searchParams.set('code', 'tour-code')
        return route.fulfill({ status: 302, headers: { location: back.toString() } })
      }
      if (url.pathname === '/token') {
        expect(new URLSearchParams(route.request().postData() ?? '').get('code_verifier')).toBeTruthy()
        signIns += 1; tokens.add('tour-' + signIns)
        return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { access_token: 'tour-' + signIns, token_type: 'Bearer', expires_in: 300, id_token: 'never-used' } })
      }
      outs += 1
      expect(url.searchParams.has('id_token_hint')).toBe(false)
      return route.fulfill({ status: 302, headers: { location: url.searchParams.get('post_logout_redirect_uri')! } })
    })

    // 1. Refused by the login system: one page, its own words, no loop.
    refuse = true
    await page.goto('about:blank') // a hash change alone would not load the page again
    await page.goto('/#/workspace/search')
    await expect(page.getByRole('heading', { name: 'Your company sign-in refused' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('alert')).toContainText('SDV-AUT-017')
    await capture(page, testInfo, 'sign-in-refused')
    // 2. Signing in lands on the page the person was on; no token is stored and no code is in the address.
    refuse = false
    await page.getByRole('button', { name: /^Sign in to / }).click()
    await expect(accountButton(page)).toHaveAttribute('aria-label', /Maya Okafor/, { timeout: 15000 })
    expect(new URL(page.url()).search).toBe('')
    expect(await page.evaluate(() => JSON.stringify([{ ...window.sessionStorage }, { ...window.localStorage }]))).not.toMatch(/tour-1|never-used|tour-code/)
    expect(signIns).toBe(1)
    // 3. Another entity without signing in again: the app starts again in it, and nothing of the first stays.
    let menu = await openAccountMenu(page)
    const other = menu.getByRole('radiogroup', { name: 'Entity' }).getByRole('radio', { checked: false }).first()
    const name = (await other.innerText()).trim()
    await other.click()
    await expect(accountButton(page)).toContainText(name, { timeout: 15000 })
    expect(signIns).toBe(1)
    menu = await openAccountMenu(page)
    await menu.getByRole('radiogroup', { name: 'Entity' }).getByRole('radio', { checked: false }).first().click()
    await expect(accountButton(page)).not.toContainText(name, { timeout: 15000 })
    // 4. The sign-in ends: the page stays under the notice; signing in again comes back.
    apiEnded = true
    // Task 0119: Records stays mounted since task 0112, so changing the address no longer asks the server anything; a
    // search does, and its refusal ends the sign-in.
    await page.evaluate(() => { window.location.hash = '#/workspace/search' })
    await searchBox(page).fill(demoRecord)
    await searchBox(page).press('Enter')
    const ended = page.getByRole('alertdialog', { name: 'Your sign-in has ended' })
    await expect(ended).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'sign-in-ended')
    await v2Shots(page, testInfo, 'sign-in-ended', [...IPAD_SHOTS, ...DARK_SHOTS]) // task 0117: SPEC §10's sign-in ended
    apiEnded = false
    await ended.getByRole('button', { name: 'Sign in again' }).click()
    await expect(accountButton(page)).toHaveAttribute('aria-label', /Maya Okafor/, { timeout: 15000 })
    expect(signIns).toBe(2)
    // 5. Sign out: to the login system without an ID token, and no sign-in by itself afterwards.
    menu = await openAccountMenu(page)
    await menu.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: /^You are signed out of / })).toBeVisible({ timeout: 15000 })
    expect(outs).toBe(1)
    expect(signIns).toBe(2)
    await capture(page, testInfo, 'signed-out')
  })

  test('Records start: empty states', async ({ page }, testInfo) => {
    // Serve empty lists so the empty states can be seen whatever the local data holds.
    await page.route('**/api/v1/business/me/recent-records**', (route) => route.fulfill({ json: { records: [] } }))
    await page.route('**/api/v1/business/search', async (route) => {
      const body = route.request().postDataJSON() as { sourceId: string; incompleteOnly?: boolean }
      if (body?.incompleteOnly) return route.fulfill({ json: { sourceId: body.sourceId, records: [], page: 1, pageSize: 5, hasMore: false, truncated: false } })
      return route.continue()
    })
    await selectRole(page, 'Business User')
    await expectLanding(page, 'Records')
    await expect(page.getByText('Records you open will show here.')).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Nothing needs attention.')).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'home-empty')
  })

  test('Document Steward screens', async ({ page }, testInfo) => {
    await selectRole(page, 'Document Steward')
    await homeSteps(page, testInfo)
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await capture(page, testInfo, 'search')
    await captureAccountMenu(page, testInfo)
    await tryBusinessRecordJourney(page, testInfo, 'Document Steward')
    await recentlyViewedSteps(page, testInfo)
  })

  test('Business Administrator screens', async ({ page }, testInfo) => {
    // The desktop run also changes and restores the keeping rule, search fields and record title.
    test.setTimeout(180_000)
    await selectRole(page, 'Business Administrator')
    await expectReadOnlyRecords(page, testInfo, 'Admin') // task 0111: the area tab reads Admin
    await captureAccountMenu(page, testInfo)
    // Task 0116: Admin's groups (Access · Records rules · Oversight) and every page in them.
    await expect(page.getByRole('tablist', { name: 'Admin groups' }).getByRole('tab')).toHaveText(['Access', 'Records rules', 'Oversight'], { timeout: 15000 })
    for (const tab of Object.keys(ADMIN_GROUP_OF)) {
      await adminTab(page, tab)
      await page.waitForTimeout(400)
      await capture(page, testInfo, tab.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
    }
    await notificationsChecks(page, testInfo, 'Business administration')
    await licenceChecks(page, testInfo, 'Business administration')
    await businessAdminChecks(page, testInfo)
    // Settings that change shared rules run once, on the desktop project; the tablet project only tours the screens.
    if (isDesktop(testInfo)) {
      await keepingDocumentsChecks(page, testInfo)
      await searchFieldsChecks(page, testInfo)
    }
  })

  test('A business user opening an admin page sees the no-access page', async ({ page }, testInfo) => {
    await selectRole(page, 'Business User')
    await page.evaluate(() => { window.location.hash = '#/governance/roles' })
    await expect(page.getByRole('heading', { name: /This page isn.t part of your role/ })).toBeVisible({ timeout: 15000 })
    await expect(page.getByText('Your role is Business user.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Go to Records' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
    await capture(page, testInfo, 'no-access')
    await page.getByRole('button', { name: 'Go to Records' }).click()
    await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page')
  })

  test('First start: the IT Admin activates the first entity (task 0098)', async ({ page }, testInfo) => {
    // No entity active yet and this person is IT Admin of one slot (simulated in the browser only: the seed has entities).
    await page.route('**/api/v1/session/entities', (route) => route.fulfill({ json: { current: null, entities: [], activatableSlots: [] } }))
    await page.route('**/api/v1/first-start', (route) => route.fulfill({ json: { slots: ['ENT-ACME-0001'] } }))
    await openApp(page, '/')
    await expect(page.getByRole('heading', { name: 'Activate the first entity' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('button', { name: 'Activate' })).toBeDisabled()
    await page.getByLabel('Name').fill('Acme Mortgage')
    await page.getByLabel('Licence file').setInputFiles({ name: 'licence.json', mimeType: 'application/json', buffer: Buffer.from('{"licence":"example"}') })
    await expect(page.getByRole('button', { name: 'Activate' })).toBeEnabled()
    await capture(page, testInfo, 'first-start')
    // A refused licence says so, with the reference.
    await page.route('**/api/v1/first-start/activate', (route) => route.fulfill({ status: 409, headers: { 'X-Correlation-Id': 'R-FIRSTSTART1' }, json: { code: 'SDV-ENT-001' } }))
    await page.getByRole('button', { name: 'Activate' }).click()
    await expect(page.getByRole('alert')).toContainText(/licence file/)
    await expect(page.getByRole('alert')).toContainText('R-FIRSTSTART1')
    // Once an entity is active the screen is gone: the server answers 404, the page says who activates.
    await page.unroute('**/api/v1/first-start')
    await page.route('**/api/v1/first-start', (route) => route.fulfill({ status: 404, json: { code: null } }))
    await openApp(page, '/')
    await expect(page.getByRole('status')).toContainText(/No entity is activated yet/, { timeout: 15000 })
    await expect(page.getByRole('heading', { name: 'Activate the first entity' })).toHaveCount(0)
  })

  test('Without a session the app shows the error page, never sample data (task 0021)', async ({ page }) => {
    // The server refuses the session (simulated in the browser only).
    await page.route('**/api/v1/session', (route) => route.fulfill({ status: 401, json: { message: 'Not signed in' } }))
    await openApp(page, '/')
    await expect(page.getByRole('alert')).toContainText(/Your session didn.t start/, { timeout: 15000 })
    await expect(page.getByRole('main')).not.toContainText(/Records|Recently viewed|Needs attention|Simulated|simulated/)
    await expect(page.getByRole('banner')).not.toContainText(/Simulated|R7 · business integration/)
    // The old R5 address now opens Vero too: the old app is gone.
    await openApp(page, '/?app=r5')
    await expect(page.getByRole('alert')).toContainText(/Your session didn.t start/, { timeout: 15000 })
    await expect(page.locator('.auth-shell, .auth-card')).toHaveCount(0)
  })

  test('Quick search across all fields (task 0022)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only); it takes the 390px screenshots itself.')
    test.setTimeout(180_000)
    // The canvas's loan system (Seed-SDV-Canvas-Demo.ps1): 300000000004 Ana Gomez has co-borrower Priya Patel,
    // 300000000006 Sam Turner has closing agent Patel & Sons Title. Neither field is a Records column.
    const los = (await searchSources(page)).find((s) => s.displayName === 'Loan Origination System')
    expect(los, 'the Loan Origination System from Seed-SDV-Canvas-Demo.ps1').toBeTruthy()
    await page.evaluate(([key, id]) => window.localStorage.setItem(key, id), [LAST_SOURCE_KEY, los!.sourceId])
    await reloadApp(page)
    await selectRole(page, 'Business User')
    const shots = path.resolve(process.cwd(), '..', '..', '.runtime', 'ui-checks', '0022')
    fs.mkdirSync(shots, { recursive: true })
    /** 1440 and 390 px, light and dark, of the state on screen now. */
    const fourShots = async (name: string) => {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
        for (const theme of ['light', 'dark']) {
          await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme)
          await page.waitForTimeout(150)
          await page.screenshot({ path: path.join(shots, `${name}-${width}-${theme}.png`), animations: 'disabled' })
        }
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
      await page.setViewportSize({ width: 1440, height: 1000 })
    }
    const list = page.getByRole('listbox', { name: 'Search suggestions' })
    const option = (name: RegExp) => list.getByRole('option', { name })

    // ---- Typing: the list opens after 2 characters, Search everywhere highlighted ----
    await areaTab(page, 'Records').click()
    await waitForBusinessSearchReady(page)
    await searchBox(page).fill('p')
    await expect(list).toHaveCount(0)
    await searchBox(page).fill('patel')
    await expect(list).toBeVisible()
    await expect(option(/^Search everywhere for .patel./)).toHaveAttribute('aria-selected', 'true')
    for (const name of [/^Borrower is .patel./, /^Loan type is .patel./, /^Co-borrower contains .patel./, /^Closing agent starts with .patel./]) {
      await expect(option(name)).toBeVisible()
    }
    // Digits-only fields need digits; dates stay in Filters.
    await expect(option(/^Contract number/)).toHaveCount(0)
    await expect(option(/^Closing date/)).toHaveCount(0)
    await capture(page, testInfo, 'quick-search-typing')
    await fourShots('typing')
    await searchBox(page).focus()
    await expect(list).toBeVisible()

    // ---- Keyboard only: Escape closes the list, arrows move, Enter picks one field ----
    await searchBox(page).press('Escape')
    await expect(list).toHaveCount(0)
    await expect(searchBox(page)).toHaveValue('patel')
    await searchBox(page).press('ArrowDown')
    await expect(list).toBeVisible()
    for (let i = 0; i < 10 && (await option(/^Co-borrower contains/).getAttribute('aria-selected')) !== 'true'; i++) await searchBox(page).press('ArrowDown')
    await expect(option(/^Co-borrower contains/)).toHaveAttribute('aria-selected', 'true')
    await searchBox(page).press('Enter')
    await expect(chip(page, /^Co-borrower: patel/)).toBeVisible()
    await expect(chip(page, /^Anywhere/)).toHaveCount(0)
    await expect(resultRows(page)).toHaveCount(1, { timeout: 15000 })
    await expect(resultRows(page).first()).toContainText('300000000004')

    // ---- Results: Enter searches everywhere; best match first; "Matched …" for fields that aren't columns ----
    await clearSearch(page)
    const sent = page.waitForRequest((r) => r.url().endsWith('/api/v1/business/search') && r.method() === 'POST' && (r.postDataJSON() as { anywhere?: string }).anywhere === 'patel')
    await searchFor(page, 'patel')
    expect(Object.keys((await sent).postDataJSON().criteria ?? {})).toHaveLength(0)
    await expect(chip(page, /^Anywhere: patel/)).toBeVisible()
    const head = page.locator('.rc-results-head')
    // Task 0112: "2 records in <source> · matched in A and B"; Sort shows Best match (an "anywhere" search only).
    await expect(head.getByRole('heading')).toContainText(/2 records\s*in Loan Origination System · matched in /)
    await expect(head.getByRole('combobox', { name: 'Sort this page' })).toHaveValue('best')
    // Closing agent starts with "Patel" (ranks before contains): Sam Turner first, then Ana Gomez.
    await expect(resultRows(page).nth(0)).toContainText('300000000006')
    await expect(resultRows(page).nth(0).locator('td[data-label="Matched"]')).toContainText('Closing agent: Patel & Sons Title')
    // Task 0119: when Co-borrower is one of the source's columns, Matched names the field only and its own cell marks
    // the text (RecordsResults.tsx matchedCell); otherwise Matched shows "Co-borrower: Priya Patel".
    const coBorrowerCell = resultRows(page).nth(1).locator('td[data-label="Co-borrower"]')
    if (await coBorrowerCell.count()) {
      await expect(resultRows(page).nth(1).locator('td[data-label="Matched"]')).toHaveText('Co-borrower')
      await expect(coBorrowerCell).toContainText('Priya Patel')
      await expect(coBorrowerCell.locator('mark')).toHaveText('Patel')
    } else {
      await expect(resultRows(page).nth(1).locator('td[data-label="Matched"]')).toContainText('Co-borrower: Priya Patel')
      await expect(resultRows(page).nth(1).locator('td[data-label="Matched"] mark')).toHaveText('Patel')
    }
    await expect(page.locator('.rc-pager')).toContainText('Up to 25 records per page')
    await resultRows(page).nth(1).getByRole('button', { name: 'Record details' }).click()
    const inspector = recordPanel(page)
    await expect(inspector).toBeVisible({ timeout: 15000 })
    await expect(inspector.locator('.ws-kv div', { hasText: 'Co-borrower' }).locator('mark')).toHaveText('Patel', { timeout: 15000 })
    await capture(page, testInfo, 'quick-search-results')
    await fourShots('results')
    // Task 0119: the record panel is a drawer over the page since task 0112; close it before Filters.
    await page.keyboard.press('Escape')
    await expect(inspector).toBeHidden()

    // ---- With a date range: Filters keep the "anywhere" text ----
    await page.getByRole('button', { name: /^Filters/ }).click()
    const filters = page.getByRole('dialog', { name: 'All filters' })
    await filters.getByRole('group', { name: 'Received quick ranges' }).getByRole('button', { name: 'Last 30 days' }).click()
    const withRange = page.waitForRequest((r) => r.url().endsWith('/api/v1/business/search') && r.method() === 'POST')
    await filters.getByRole('button', { name: 'Show results' }).click()
    const body = (await withRange).postDataJSON() as { anywhere?: string; dateFrom?: string }
    expect(body.anywhere).toBe('patel')
    expect(body.dateFrom).toBeTruthy()
    await expect(chip(page, /^Anywhere: patel/)).toBeVisible()
    await expect(chip(page, /^Received: /)).toBeVisible()
    await expect(resultsBusy(page)).toHaveCount(0, { timeout: 15000 })
    await capture(page, testInfo, 'quick-search-with-date-range')

    // ---- By name (task 0078): the whole value in its own field; the name stays in the list ----
    await clearSearch(page)
    await searchBox(page).fill('ana gomez')
    await option(/^Borrower is .ana gomez./).click()
    await expect(resultRows(page)).toHaveCount(1, { timeout: 15000 })
    await expect(resultRows(page).first()).toContainText('300000000004')
    await expect(resultRows(page).first().locator('td.rc-name')).toContainText('Ana Gomez')

    // ---- A contract number lands first ----
    await clearSearch(page)
    await searchFor(page, '300000000004')
    await expect(chip(page, /^Anywhere: 300000000004/)).toBeVisible()
    await expect(resultRows(page).first()).toContainText('300000000004', { timeout: 15000 })

    // ---- Follow-up: an exact text field ignores capitals ("mortgage" finds the 4 loans stored as "Mortgage") ----
    await clearSearch(page)
    await searchFor(page, 'mortgage')
    await expect(chip(page, /^Anywhere: mortgage/)).toBeVisible()
    await expect(resultRows(page)).toHaveCount(4, { timeout: 15000 })
    await clearSearch(page)
    await searchBox(page).fill('mortgage')
    await option(/^Loan type is .mortgage./).click()
    await expect(chip(page, /^Loan type/)).toBeVisible()
    await expect(chip(page, /^Anywhere/)).toHaveCount(0)
    await expect(resultRows(page)).toHaveCount(4, { timeout: 15000 })
    for (const n of ['300000000001', '300000000003', '300000000005', '300000000007']) {
      await expect(resultRows(page).filter({ hasText: n })).toHaveCount(1)
    }
    // An identifier is still matched exactly: the contract number search above found exactly its own record.
    await clearSearch(page)
    await searchFor(page, '300000000004')
    await expect(resultRows(page).first()).toContainText('300000000004', { timeout: 15000 })

    // ---- A record opened recently, from the list (Recently viewed on the Records start; no new server call while typing) ----
    await resultRows(page).first().getByRole('button', { name: 'Record details' }).click()
    await recordPanel(page).getByRole('button', { name: /Open documents/ }).click()
    await expect(page.getByRole('img', { name: /Document page 1/ })).toBeVisible({ timeout: 20000 })
    await page.getByRole('button', { name: 'Back to records' }).click()
    // Task 0119: back from the viewer lands on the record panel it was opened from; close it before Clear.
    if (await recordPanel(page).isVisible().catch(() => false)) {
      await page.keyboard.press('Escape')
      await expect(recordPanel(page)).toBeHidden()
    }
    await clearSearch(page)
    await areaTab(page, 'Records').click()
    await expect(page.getByRole('region', { name: 'Recently viewed' }).getByRole('listitem').first()).toContainText('300000000004', { timeout: 15000 })
    let recentCalls = 0
    page.on('request', (r) => { if (r.url().includes('/me/recent-records')) recentCalls++ })
    await searchBox(page).fill('gomez')
    const recentOption = option(/^300000000004/)
    await expect(list.getByText('Records you opened recently')).toBeVisible()
    await expect(recentOption).toBeVisible()
    await capture(page, testInfo, 'quick-search-recent')
    expect(recentCalls, 'typing uses the Recently viewed data the start already has').toBe(0)
    await recentOption.click()
    await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page')
    await expect(recordPanel(page)).toContainText('300000000004', { timeout: 15000 })
    // Task 0112: one page, so picking a recent record makes no further call (the list loads once per visit, and
    // again when Clear brings the start back after a search).
    await page.waitForTimeout(500)
    expect(recentCalls, 'no call while typing or picking').toBe(0)

    // ---- Follow-up: opening Records directly by its address still offers recently opened matches ----
    let directCalls = 0
    page.on('request', (r) => { if (r.url().includes('/me/recent-records')) directCalls++ })
    // A fresh page load straight onto Records (the page is already on #/workspace, so a hash change alone wouldn't load it).
    await page.goto('about:blank')
    await openApp(page, '/#/workspace/search')
    await expect(areaTab(page, 'Records')).toHaveAttribute('aria-current', 'page', { timeout: 15000 })
    await waitForBusinessSearchReady(page)
    await expect.poll(() => directCalls, { message: 'Records loads Recently viewed itself' }).toBe(1)
    await searchBox(page).fill('gomez')
    await expect(list.getByText('Records you opened recently')).toBeVisible({ timeout: 15000 })
    await expect(option(/^300000000004/)).toBeVisible()
    await capture(page, testInfo, 'quick-search-recent-records-direct')
    await page.waitForTimeout(500)
    expect(directCalls, 'once per visit; typing makes no further call').toBe(1)
    await searchBox(page).press('Escape')

    // ---- Phones: a full-width list ----
    await clearSearch(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await searchBox(page).fill('patel')
    await expect(list).toBeVisible()
    const bar = await page.locator('.rc-search').boundingBox()
    const box = await page.locator('.rc-live').boundingBox()
    expect(Math.abs((box?.width ?? 0) - (bar?.width ?? 0))).toBeLessThan(4)
    await searchBox(page).press('Escape')
    await page.setViewportSize({ width: 1440, height: 1000 })
    // The tour's other tests search Redaction Service.
    await chooseRedactionService(page)
  })

  test('IT Administrator screens', async ({ page }, testInfo) => {
    test.setTimeout(240_000)
    await selectRole(page, 'IT Administrator')
    await expectNoRecordsAccess(page, testInfo, 'IT')
    await captureAccountMenu(page, testInfo)
    // Task 0116 (SPEC §9, board ItAdmin): Status holds Problems and the access granted (before own tabs).
    await captureSectionTabs(page, testInfo, 'IT sections', [
      'Status',
      'Sending systems',
      'Storage',
      'Sign-in',
      'Notifications',
      'About',
    ])
    // IT has no Audit (event list) tab; its Audit reports tab (task 0050) is a different tab, so match the name exactly.
    await expect(page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: 'Audit', exact: true })).toHaveCount(0)
    await expect(page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: 'Audit reports', exact: true })).toHaveCount(1)
    await expect(page.getByRole('tablist', { name: 'IT sections' }).getByRole('tab', { name: /^(Problems|Access granted|Integrations)$/ })).toHaveCount(0)
    await problemsChecks(page, testInfo, 'IT')
    await notificationsChecks(page, testInfo, 'IT')
    await licenceChecks(page, testInfo, 'IT')
    await integrationsChecks(page, testInfo)
    await storageChecks(page, testInfo)
    await signInChecks(page, testInfo)
    await aboutChecks(page, testInfo, 'tenant', 'environment', 'Jonas Weber')
  })

  test('Local Administrator with several roles sees every area', async ({ page }, testInfo) => {
    await selectRole(page, 'Local Administrator (IT + Business admin)')
    await expectReadOnlyRecords(page, testInfo, 'Admin') // task 0111: the area tab reads Admin
    const areas = page.getByRole('banner').getByRole('navigation', { name: 'Areas' })
    // Task 0114: For you comes first (with its count); the Business admin area's tab reads Admin since task 0111.
    await expect(areas.getByRole('button')).toHaveText([/^For you/, 'Records', 'Admin', 'IT'])
    await expect(page.getByRole('tablist', { name: 'Admin sections' })).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'business-administration')
    await areas.getByRole('button', { name: 'IT', exact: true }).click()
    await expect(areas.getByRole('button', { name: 'IT', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('tablist', { name: 'IT sections' })).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'tenant-it')
    await captureAccountMenu(page, testInfo)
  })

  test('Platform Operations Administrator screens', async ({ page }, testInfo) => {
    test.setTimeout(300_000)
    // Task 0116 item 5 (server task 0110b): Platform operations reaches the entity only inside a support session the
    // IT admin grants. End any open one first, so the page without a session shows, then grant one for this tour.
    const SESSIONS = '/api/v1/admin/support-sessions'
    const endOpen = async () => {
      const list = await (await page.request.get(SESSIONS, { headers: IT_HEADERS })).json() as { sessionId: string; open: boolean }[]
      for (const s of list.filter((x) => x.open)) expect((await page.request.post(`${SESSIONS}/${s.sessionId}/end`, { headers: IT_HEADERS })).ok()).toBeTruthy()
    }
    await endOpen()
    await selectRole(page, 'Platform Operations Administrator')
    await expect(page.getByRole('heading', { name: /^No support session is open for / })).toBeVisible({ timeout: 15000 })
    await capture(page, testInfo, 'operations-no-session')
    const tooLong = await page.request.post(SESSIONS, { headers: { ...IT_HEADERS, 'Content-Type': 'application/json' }, data: { minutes: 241, reason: 'Screen tour' } })
    expect(tooLong.status()).toBe(400)
    expect((await tooLong.json() as { code: string }).code).toBe('SDV-SUP-001')
    expect((await page.request.post(SESSIONS, { headers: { ...IT_HEADERS, 'Content-Type': 'application/json' }, data: { minutes: 240, reason: 'Screen tour' } })).status()).toBe(201)
    await page.reload()
    await signedIn(page)
    const bar = page.getByRole('status', { name: 'Support session' })
    // Task 0118 (0116b, Q-14 B): the bar shows the reason the IT admin gave, and End session.
    await expect(bar).toContainText(/Acme Lending · granted by .+ \(IT\) · “Screen tour” · technical only, no document content/, { timeout: 15000 })
    await expect(bar).toContainText(/\d h( \d+ min)? left|\d+ min left/)
    await expect(bar.getByRole('button', { name: 'End session', exact: true })).toBeVisible()
    await expectNoRecordsAccess(page, testInfo, 'Operations') // task 0111: the area tab reads Operations
    await captureAccountMenu(page, testInfo)
    await captureSectionTabs(page, testInfo, 'Platform operations sections', [
      'Overview',
      'Problems',
      'Storage',
      'Health',
      'Checks',
      'Audit log',
      'About',
    ])
    await problemsChecks(page, testInfo, 'Platform operations')
    await auditChecks(page, testInfo)
    await overviewChecks(page, testInfo)
    await opsStorageChecks(page, testInfo)
    await healthChecks(page, testInfo)
    await opsTab(page, 'Checks').click()
    await checksChecks(page, OPS_HEADERS)
    await aboutChecks(page, testInfo, 'operations', 'configuration', 'Aiko Tanaka')
    // Task 0118: Platform operations can't grant or extend a session (only IT can), and ends its own early: it asks to
    // confirm, then the page shows that no session is open.
    const refusedGrant = await page.request.post(SESSIONS, { headers: { ...OPS_HEADERS, 'Content-Type': 'application/json' }, data: { minutes: 240, reason: 'Longer please' } })
    expect(refusedGrant.status()).toBe(403)
    await bar.getByRole('button', { name: 'End session', exact: true }).click()
    // Task 0119: ui.tsx Dialog is an alertdialog.
    const confirm = page.getByRole('alertdialog', { name: 'End the support session now?' })
    await expect(confirm).toBeVisible()
    await capture(page, testInfo, 'operations-end-session-confirm')
    await confirm.getByRole('button', { name: 'Keep it', exact: true }).click()
    await expect(confirm).toBeHidden()
    await bar.getByRole('button', { name: 'End session', exact: true }).click()
    await page.getByRole('alertdialog', { name: 'End the support session now?' }).getByRole('button', { name: 'End session', exact: true }).click()
    await signedIn(page)
    await expect(page.getByRole('heading', { name: /^No support session is open for / })).toBeVisible({ timeout: 15000 })
    await endOpen()
  })

  test('Every v2 state on iPad, portrait and landscape, light and dark (task 0117)', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Runs in the iPad project (touch, coarse pointer, no hover).')
    test.setTimeout(420_000)
    await page.setViewportSize(IPAD_START)
    await v2States(page, testInfo, IPAD_SHOTS)
  })

  test('Every v2 state in the dark theme (task 0117)', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Runs once per tour (desktop only); the iPad project takes its own dark shots.')
    test.setTimeout(300_000)
    await v2States(page, testInfo, DARK_SHOTS)
  })

  test('Records filter row: Clear never covers a chip at 820, 900 and 1180 px (task 0122)', async ({ page }, testInfo) => {
    await selectRole(page, 'Business User')
    await expectLanding(page, 'Records')
    await waitForBusinessSearchReady(page)
    await searchFor(page, demoRecord)
    if (!(await expectRows(page, testInfo, `record ${demoRecord}`))) return
    const folder = path.resolve(process.cwd(), '..', '..', '.runtime', 'ui-checks', TOUR_SHOTS)
    fs.mkdirSync(folder, { recursive: true })
    for (const width of [820, 900, 1180]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(200)
      const clear = page.locator('.rc-fb-row .rc-fb-clearall')
      await expect(clear).toBeVisible()
      // The part of each chip that can be seen (cut to the scroll area below 900 px) must not reach Clear's box.
      const overlaps = await page.evaluate(() => {
        const box = document.querySelector('.rc-fb-row .rc-fb-clearall')!.getBoundingClientRect()
        const scroll = document.querySelector('.rc-fb-row .rc-fb-scroll')!
        const area = getComputedStyle(scroll).display === 'contents' ? null : scroll.getBoundingClientRect()
        const hits: string[] = []
        for (const chip of Array.from(scroll.children)) {
          const r = chip.getBoundingClientRect()
          const left = area ? Math.max(r.left, area.left) : r.left
          const right = area ? Math.min(r.right, area.right) : r.right
          if (right <= left) continue // scrolled out of sight
          const across = right > box.left + 0.5 && left < box.right - 0.5
          const down = r.bottom > box.top + 0.5 && r.top < box.bottom - 0.5
          if (across && down) hits.push((chip.textContent ?? '').trim().slice(0, 30))
        }
        return hits
      })
      expect(overlaps, `chips under Clear at ${width} px`).toEqual([])
      const body = await page.screenshot({ path: path.join(folder, `records-chiprow-${width}.png`), animations: 'disabled' })
      await testInfo.attach(`records-chiprow-${width}`, { body, contentType: 'image/png' })
    }
  })
})
