// With playwright-core installed, run CHROME=/path/to/chrome node --test tests/illinois-electricity.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join, extname } = require('node:path')
const { createServer } = require('node:http')
const { readFileSync } = require('node:fs')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..', 'public')
const route = '/illinois-electricity/'
const csv = 'illinois-electricity-2024-2025.csv'
const file = readFileSync(join(root, route, csv), 'utf8')
const records = file.trim().split(/\r?\n/).slice(1).map(line => {
  const [area, year, ...numbers] = line.split(',')
  const [sales, revenue, rate, accounts, total, ...mix] = numbers.map(Number)
  const smallSolar = mix.pop()
  assert.ok(smallSolar > 0)
  assert.equal(mix.reduce((sum, n) => sum + n, 0), total)
  return { area, year, sales, revenue, rate, accounts, total, mix }
})

test('Illinois rates, estimated bills, mix and download work with and without scripting', async t => {
  assert.equal(records.length, 4)
  // Serve actual response bytes so Chrome can use its native downloader.
  const mime = { '.csv': 'text/csv', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
    '.webp': 'image/webp', '.png': 'image/png' }
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost')
    const path = join(root, pathname, pathname.endsWith('/') ? 'index.html' : '')
    const type = mime[extname(path)]
    try {
      if (!type) return res.writeHead(404).end()
      const body = readFileSync(path)
      res.writeHead(200, { 'Content-Type': type }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({ javaScriptEnabled })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('https://**', handler => {
      const url = new URL(handler.request().url())
      if (url.hostname !== 'fonts.googleapis.com') errors.push('Unexpected request to ' + url.hostname)
      return handler.abort()
    })
    await page.goto(origin + '/electricity-prices-by-state/')
    if (javaScriptEnabled) {
      await page.locator('#state').fill('IL')
      await page.locator('#order').selectOption('high')
      assert.equal(await page.locator('#rates tbody tr:visible').count(), 1)
    }
    await page.getByRole('link', { name: 'Illinois', exact: true }).click()
    assert.equal(new URL(page.url()).pathname, route)
    assert.ok(await page.locator('.us-brand-mark').evaluate(img => img.naturalWidth > 0))
    await page.locator('summary').press('Enter')
    const bills = page.locator('details tbody tr')
    assert.equal(await bills.count(), 4)
    for (const { area, year, sales, revenue, rate, accounts, total, mix } of records) {
      const label = (area === 'IL' ? 'Illinois ' : 'U.S. ') + year
      const actual = await bills.filter({ hasText: label }).locator('td').allTextContents()
      const monthly = value => Math.round(value * 1e6 / accounts / 12).toString()
      assert.deepEqual(actual, [rate.toFixed(2) + '¢', monthly(sales), '$' + monthly(revenue)])
      if (year === '2024' && area === 'US') continue
      const col = area === 'US' ? 4 : year === '2025' ? 3 : 2
      const shares = await page.locator('.mix-table tbody td:nth-child(' + col + ')').allTextContents()
      assert.deepEqual(shares, mix.map(n => (100 * n / total).toFixed(1) + '%'))
    }
    for (const width of [320, 360, 390, 412, 520, 521, 620, 621, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 900 })
      const state = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        tables: [...document.querySelectorAll('table')].map(table => table.getBoundingClientRect().right),
        bars: [...document.querySelectorAll('.mix-bar')].map(el =>
          [...el.children].map(item => item.getBoundingClientRect().width / el.getBoundingClientRect().width))
      }))
      assert.ok(state.scroll <= width && state.tables.every(x => x <= width), 'Overflow at ' + width)
      assert.equal(state.bars.length, 2)
      records.filter(r => r.year === '2025').forEach(({ mix, total }, i) => {
        mix.forEach((n, j) => assert.ok(Math.abs(state.bars[i][j] - n / total) < .001, 'Bar at ' + width))
      })
    }
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('a[download]').click()])
    assert.equal(readFileSync(await download.path(), 'utf8'), file)
    assert.deepEqual(errors, [])
    await page.close()
  }
})
