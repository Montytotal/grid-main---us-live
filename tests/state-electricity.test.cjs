// With playwright-core installed, run CHROME=/path/to/chrome node --test tests/state-electricity.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join, extname } = require('node:path')
const { createServer } = require('node:http')
const { readFileSync } = require('node:fs')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..', 'public')
// Florida and California combine utility PV with solar thermal. Other profiles show PV alone.
const columns = {
  nuclear: 'nuclear_gwh', coal: 'coal_gwh', gas: 'natural_gas_gwh', wind: 'wind_gwh',
  biomass: 'biomass_gwh', hydro: 'conventional_hydro_gwh', geothermal: 'geothermal_gwh', others: 'other_net_gwh'
}
const profiles = [
  { code: 'CA', peer: 'TX', name: 'California', anchor: 'solar',
    order: ['gas', 'solar', 'hydro', 'nuclear', 'wind', 'geothermal', 'coal', 'others'] },
  { code: 'FL', peer: 'LA', name: 'Florida', anchor: 'solar',
    order: ['gas', 'nuclear', 'solar', 'coal', 'biomass', 'wind', 'others'] },
  { code: 'IL', peer: 'PA', name: 'Illinois', order: ['nuclear', 'coal', 'gas', 'wind', 'solar', 'others'] },
  { code: 'IA', peer: 'SD', name: 'Iowa', example: [900, '$122.58'],
    order: ['wind', 'coal', 'gas', 'solar', 'hydro', 'nuclear', 'others'] },
  { code: 'NY', peer: 'PA', name: 'New York', order: ['gas', 'nuclear', 'hydro', 'wind', 'solar', 'others'] },
  { code: 'OH', peer: 'PA', name: 'Ohio', anchor: 'change', example: [900, '$152.10'],
    order: ['gas', 'coal', 'nuclear', 'solar', 'wind', 'hydro', 'others'] },
  { code: 'OR', peer: 'WA', name: 'Oregon', anchor: 'mix', example: [800, '$123.68'],
    order: ['hydro', 'gas', 'wind', 'solar', 'biomass', 'others'] },
  { code: 'WA', peer: 'OR', name: 'Washington', anchor: 'change', example: [1000, '$131.70'],
    order: ['hydro', 'gas', 'wind', 'nuclear', 'coal', 'biomass', 'solar', 'others'] },
  { code: 'PA', peer: 'IL', name: 'Pennsylvania', order: ['gas', 'nuclear', 'coal', 'wind', 'solar', 'others'] },
  { code: 'TX', peer: 'OK', name: 'Texas', anchor: 'mix', order: ['gas', 'wind', 'coal', 'solar', 'nuclear', 'others'] }
]
for (const profile of profiles) {
  test(profile.name + ' prices, bills, power mix and CSV with and without scripts',
    t => verifyProfile(t, profile))
}

async function verifyProfile(t, { code, peer, name, order, anchor, example }) {
  const slug = name.toLowerCase().replaceAll(' ', '-') + '-electricity'
  const route = '/' + slug + '/'
  const csv = slug + '-2024-2025.csv'
  const file = readFileSync(join(root, route, csv), 'utf8')
  const [header, ...rows] = file.trim().split(/\r?\n/)
  const fields = header.split(',').slice(2)
  const compareSolar = code === 'CA' || code === 'FL'
  const records = rows.map(line => {
    const [area, year, ...values] = line.split(',')
    assert.equal(values.length, fields.length)
    assert.ok(values.every(v => v.trim() && Number.isFinite(Number(v))))
    const d = Object.fromEntries(fields.map((key, i) => [key, Number(values[i])]))
    const total = d.utility_scale_net_gwh
    const smallPV = d.estimated_small_scale_solar_pv_gwh
    assert.ok(smallPV > 0 && total > 0)
    const thermal = compareSolar ? d.solar_thermal_gwh : 0
    const solar = d.utility_scale_solar_pv_gwh + thermal
    const mix = order.map(source => source === 'solar' ? solar : d[columns[source]])
    assert.equal(mix.reduce((sum, n) => sum + n, 0), total)
    let comparison
    if (compareSolar) {
      // EIA rounds total PV separately from its two size categories.
      const allSolar = d.estimated_all_scales_solar_pv_gwh + thermal
      assert.ok(Math.abs(allSolar - solar - smallPV) <= 1)
      if (code === 'CA') assert.ok(d.estimated_residential_small_scale_solar_pv_gwh <= smallPV)
      comparison = [solar, smallPV, allSolar, code === 'FL' ? d.nuclear_gwh : d.natural_gas_gwh]
    }
    return { area, year, total, mix, comparison, sales: d.residential_sales_gwh,
      revenue: d.residential_revenue_million_usd, rate: d.residential_cents_per_kwh,
      accounts: d.residential_customers }
  })
  assert.deepEqual(records.map(r => r.area + r.year), [code + '2024', code + '2025', 'US2024', 'US2025'])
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
    const page = await browser.newPage({ javaScriptEnabled, hasTouch: Boolean(example) })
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
      await page.locator('#state').fill('zz')
      assert.ok(await page.locator('#no-results').isVisible())
      await page.locator('#state').fill(name)
      assert.equal(await page.locator('#rates tbody tr:visible').count(), 1)
      await page.locator('#state').fill(' ' + code.toLowerCase() + ' ')
      await page.locator('#order').selectOption('high')
      assert.equal(await page.locator('#rates tbody tr:visible').count(), 1)
    }
    await page.getByRole('link', { name, exact: true }).click()
    assert.equal(new URL(page.url()).pathname, route)
    assert.ok(await page.locator('.us-brand-mark').evaluate(img => img.naturalWidth > 0))
    assert.equal(await page.locator('h1').innerText(), name + ' electricity in 2025')
    const keys = await page.locator('.mix-table tbody th span').evaluateAll(nodes => nodes.map(el => el.className))
    assert.deepEqual(keys, order)
    assert.equal(await page.locator('details[open]').count(), 0)
    await page.locator('.annual-figures summary').press('Enter')
    assert.ok(await page.locator('.annual-figures table').isVisible())
    const bills = page.locator('.annual-figures tbody tr')
    assert.equal(await bills.count(), 4)
    for (const { area, year, sales, revenue, rate, accounts, total, mix } of records) {
      const label = (area === code ? name + ' ' : 'U.S. ') + year
      const actual = await bills.filter({ hasText: label }).locator('td').allTextContents()
      const monthly = value => Math.round(value * 1e6 / accounts / 12).toLocaleString('en-US')
      assert.deepEqual(actual, [rate.toFixed(2) + '¢', monthly(sales), '$' + monthly(revenue)])
      if (year === '2024' && area === 'US') continue
      const col = area === 'US' ? 4 : year === '2025' ? 3 : 2
      const shares = await page.locator('.mix-table tbody td:nth-child(' + col + ')').allTextContents()
      assert.deepEqual(shares, mix.map(n => (100 * n / total).toFixed(1) + '%'))
    }
    if (compareSolar) {
      for (const [i, record] of records.filter(r => r.area === code).entries()) {
        const amounts = await page.locator('.solar-totals tbody td:nth-child(' + (i + 2) + ')').allTextContents()
        assert.deepEqual(amounts, record.comparison.map(n => n.toLocaleString('en-US')))
      }
    }
    for (const width of [320, 360, 390, 391, 412, 520, 521, 620, 621, 768, 852, 1024, 1280, 1366]) {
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
    assert.equal(download.suggestedFilename(), csv)
    assert.equal(readFileSync(await download.path(), 'utf8'), file)
    if (example) {
      const [kwh, expected] = example
      const canonical = 'https://uspowerdata.com' + route
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), canonical)
      const metadata = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())
      assert.equal(metadata.mainEntityOfPage, canonical)
      assert.ok((await page.locator('main').innerText()).includes(expected))
      if (javaScriptEnabled) {
        await page.setViewportSize({ width: 360, height: 800 })
        const first = page.locator('.mix-bar span').first()
        await first.tap()
        assert.ok(await first.evaluate(el => el.classList.contains('is-tapped')))
        await page.locator('#mix').tap()
        assert.equal(await page.locator('.is-tapped').count(), 0)
        await page.getByRole('link', { name: 'state bill calculator' }).press('Enter')
        await page.waitForSelector('#calculator')
        assert.equal(await page.inputValue('#area'), code)
        await page.fill('#usage', String(kwh))
        assert.equal(await page.locator('#bill-total').innerText(), expected)
      }
    }
    if (code === 'IA') {
      await page.goto(origin + '/us-wind-electricity/')
      await page.getByRole('link', { name: 'Iowa', exact: true }).press('Enter')
      await page.waitForURL(origin + route + '#change')
      assert.ok(await page.locator('#change').isVisible())
      await page.goto(origin + '/electricity-generation-by-state/')
      if (javaScriptEnabled) await page.fill('#state', 'ia')
      else await page.locator('#IA summary').press('Enter')
      await page.locator('#IA a').press('Enter')
      await page.waitForURL(origin + route)
    }
    if (code === 'FL') {
      const [last, current] = records
      const article = await page.locator('main').innerText()
      for (const { comparison, rate } of [last, current]) {
        const gap = comparison[3] - comparison[2]
        assert.ok(article.includes(gap.toLocaleString('en-US') + ' GWh') ||
          article.includes(gap.toLocaleString('en-US') + ' gigawatt-hours'))
        assert.ok(article.includes('$' + (rate * 11).toFixed(2)))
      }
      if (javaScriptEnabled) {
        await page.getByRole('link', { name: 'state bill calculator' }).click()
        await page.locator('#calculator').waitFor({ state: 'visible' })
        assert.equal(await page.inputValue('#area'), 'FL')
        assert.equal(await page.locator('#price-map :checked').inputValue(), 'FL')
        await page.fill('#usage', '1,100')
        assert.equal(await page.locator('#bill-total').innerText(), '$167.31')
        assert.match(await page.locator('#bill-change').innerText(), /\$11\.77 more/)
      }
      await page.goto(origin + '/electricity-generation-by-state/')
      if (javaScriptEnabled) await page.fill('#state', 'fl')
      else await page.locator('#FL summary').press('Enter')
      await page.locator('#FL a').click()
      assert.equal(page.url(), origin + route)
    }
    if (code === 'PA') {
      if (javaScriptEnabled) {
        await page.getByRole('link', { name: 'state bill calculator' }).click()
        await page.locator('#calculator').waitFor({ state: 'visible' })
        assert.equal(await page.inputValue('#area'), code)
        assert.equal(await page.locator('#price-map :checked').inputValue(), code)
        await page.fill('#usage', '800')
        assert.equal(await page.locator('#bill-total').innerText(), '$154.32')
        assert.match(await page.locator('#bill-change').innerText(), /\$12\.16 more/)
      }
      await page.goto(origin + '/electricity-generation-by-state/')
      if (javaScriptEnabled) await page.fill('#state', 'pa')
      else await page.locator('#PA summary').press('Enter')
      await page.locator('#PA a').press('Enter')
      assert.equal(page.url(), origin + route)
    }
    if (anchor) {
      await page.goto(origin + '/us-electricity-generation/')
      await page.locator('a[href="..' + route + '#' + anchor + '"]').click()
      assert.equal(page.url(), origin + route + '#' + anchor)
      assert.ok(await page.locator('#' + anchor).isVisible())
    }
    // Open the article's suggested comparison with a keyboard on a narrow screen.
    await page.setViewportSize({ width: 320, height: 760 })
    await page.goto(origin + route)
    const destination = '/electricity-generation-by-state/#state-comparison=US,' + code + ',' + peer
    const link = page.locator('a[href*="#state-comparison="]')
    assert.equal(await link.getAttribute('href'), '..' + destination)
    await link.press('Enter')
    await page.waitForURL(origin + destination)
    if (javaScriptEnabled) {
      assert.equal(await page.locator('#compare-tab').getAttribute('aria-selected'), 'true')
      assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', code, peer])
      assert.equal(await page.locator('#mix-bars .mix-bar:visible').count(), 3)
      assert.equal(await page.locator('#mix-bars a').first().evaluate(a => a.pathname), route)
    } else {
      for (const area of [code, peer]) {
        await page.locator('#' + area + ' summary').press('Enter')
        assert.ok(await page.locator('#' + area + ' table').isVisible())
      }
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    await page.close()
  }
}
