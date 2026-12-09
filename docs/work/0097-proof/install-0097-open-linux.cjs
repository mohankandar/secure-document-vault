// Task 0097, the Linux run: a Business User signs in, finds contract 4000-1 and opens its document's first page, as the viewer
// does (the record, the viewer, page 1). That page is decrypted with the customer's keys: the check used before the backup and
// after the restore. Run with NODE_EXTRA_CA_CERTS=<the test CA>. Prints only counts and sizes.
const { createRequire } = require('module')
const path = require('path')
const fs = require('fs')
const repo = path.resolve(__dirname, '../../..')
const { chromium } = createRequire(path.join(repo, 'frontend/sdv-ui/package.json'))('playwright')
const run = path.join(repo, '.runtime/install-0097')
const secret = (n) => fs.readFileSync(path.join(run, 'secrets', n), 'utf8').trim()
const WEB = 'https://localhost:18299'

;(async () => {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: true })
    const page = await context.newPage()
    let token = null
    page.on('request', (r) => { const a = r.headers()['authorization']; if (a && r.url().includes('/api/')) token = a })
    await page.goto(WEB + '/')
    await page.waitForURL(/realms\/acme/, { timeout: 20000 })
    console.log('sign-in through browser client ' + new URL(page.url()).searchParams.get('client_id'))
    await page.fill('#username', 'reader')
    await page.fill('#password', secret('kc-user-reader'))
    await page.click('#kc-login')
    await page.waitForURL(WEB + '/**', { timeout: 30000 })
    await page.waitForTimeout(3000)
    const get = async (url, init = {}) => {
      const r = await fetch(WEB + url, { ...init, headers: { Authorization: token, 'Content-Type': 'application/json', ...(init.headers || {}) } })
      if (!r.ok) throw new Error(`${init.method || 'GET'} ${url}: ${r.status} ${(await r.text()).slice(0, 300)}`)
      return r
    }
    const schema = await (await get('/api/v1/business/search-schema')).json()
    const sourceId = (schema.sources || schema.sendingSystems || []).map((s) => s.sourceId)[0]
    if (!sourceId) throw new Error('no sending system in the search schema: ' + Object.keys(schema).join(','))
    const found = await (await get('/api/v1/business/search', { method: 'POST', body: JSON.stringify({ sourceId, criteria: { contractNumber: '40001' }, page: 1, pageSize: 10 }) })).json()
    const ref = found.records[0].recordRef
    const record = await (await get('/api/v1/business/records/' + encodeURIComponent(ref))).json()
    const doc = record.documents[0]
    const viewer = await (await get('/api/v1/business/documents/' + encodeURIComponent(doc.documentId) + '/viewer')).json()
    const png = Buffer.from(await (await get('/api/v1/business/documents/' + encodeURIComponent(doc.documentId) + '/viewer/pages/1?scale=1&viewingId=' + encodeURIComponent(viewer.viewingId))).arrayBuffer())
    if (png.subarray(1, 4).toString() !== 'PNG') throw new Error('page 1 is not an image')
    console.log(`PASS  opened: record ${ref}, document of ${viewer.pageCount} page(s), page 1 is a ${png.length}-byte PNG`)
  } finally {
    await browser.close()
  }
})().catch((e) => { console.error('FAIL  ' + e.message); process.exit(1) })
