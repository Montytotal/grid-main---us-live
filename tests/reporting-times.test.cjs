// Run with PHP, playwright-core and CHROME=/path/to/chrome node --test tests/reporting-times.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { readFile } = require('node:fs/promises')
const { createServer } = require('node:http')
const { join } = require('node:path')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..', 'public')
const times = ['1:00 AM EST', '1:00 AM CDT', '12:00 AM MDT', '11:00 PM PDT']
const zones = ['Eastern', 'Central', 'Mountain', 'Pacific']

async function downloadBalance(page, hours, touch) {
  const link = page.getByRole('link', { name: 'Download hourly CSV', exact: true })
  const [file] = await Promise.all([page.waitForEvent('download'), touch ? link.tap() : link.press('Enter')])
  assert.equal(file.suggestedFilename(), 'us48-eia930-balance-' + hours + 'h-20261101T0600Z.csv')
  const rows = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n')
  assert.equal(rows.length, hours + 1)
  assert.deepEqual(rows.slice(-2), ['2026-11-01T05:00:00Z,482,480,2', '2026-11-01T06:00:00Z,482,480,2'])
}

test('Local readings and charts survive tab changes and refreshes', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const files = JSON.parse(execFileSync('php', [join(__dirname, 'reporting-times.php'), '--history-csv']))
  const annual = [
    'electricity-generation-by-state/state-generation-2024-2025.csv',
    'electricity-prices-by-state/residential-electricity-prices-2025.csv',
    'average-electric-bill-by-state/residential-bills-2024-2025.csv',
    'us-electricity-demand/us-electricity-by-sector-2015-2025.csv',
    'us-cross-border-electricity-flow/us-electricity-trade-2016-2025.csv'
  ]
  for (const path of annual) files[path] = await readFile(join(root, path), 'utf8')
  // Chrome's native download manager requests the CSV outside page routing.
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname.slice(1)
    if (!Object.hasOwn(files, path)) return response.writeHead(404).end()
    response.writeHead(200, { 'Content-Type': 'text/csv' }).end(files[path])
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  await t.test('download guide has dated, keyboard and touch accessible files without scripts', async () => {
    const path = '/methodology/'
    const html = execFileSync('php', [join(__dirname, 'reporting-times.php'), '--downloads'])
    const page = await browser.newPage({ javaScriptEnabled: false, hasTouch: true })
    page.setDefaultTimeout(5000)
    await page.route('**/*', route => {
      const u = new URL(route.request().url())
      if (u.origin !== origin) return route.abort()
      if (u.pathname === path) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      if (Object.hasOwn(files, u.pathname.slice(1))) return route.continue()
      if (u.pathname === '/grid.css') return route.fulfill({ path: join(root, 'grid.css') })
      return route.abort()
    })
    await page.goto(origin + path + '#downloads')
    const data = page.locator('main')
    const links = data.locator('#rolling-files').getByRole('link', { name: /^Download CSV / })
    assert.equal(await links.count(), 4)
    assert.deepEqual(await data.locator('dd small').allTextContents(), [
      'Through 2026-11-01 06:00 UTC', 'Through 2026-11-01 06:00 UTC', 'Through 2026-01-01', 'Through 2026-01'
    ])
    for (const width of [1366, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 810 })
      assert.ok(await data.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
        [...el.querySelectorAll('.grid-files a')].every(a => {
          const r = a.getBoundingClientRect()
          return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && a.scrollWidth <= a.clientWidth + 1
        })), 'Download controls at ' + width)
    }
    for (let i = 0; i < 4; ++i) {
      const link = links.nth(i)
      const name = await link.getAttribute('download')
      const [file] = await Promise.all([page.waitForEvent('download'), i % 2 ? link.tap() : link.press('Enter')])
      assert.equal(file.suggestedFilename(), name)
      assert.equal(await readFile(await file.path(), 'utf8'), files['data/' + name])
    }
    const annualLinks = page.locator('#annual-files').getByRole('link', { name: /^Download CSV / })
    assert.equal(await annualLinks.count(), annual.length)
    for (const [i, path] of annual.entries()) {
      const link = annualLinks.nth(i)
      assert.equal(await link.evaluate(a => a.pathname), '/' + path)
      const [file] = await Promise.all([page.waitForEvent('download'), i % 2 ? link.tap() : link.press('Enter')])
      assert.equal(file.suggestedFilename(), path.split('/').pop())
      assert.equal(await readFile(await file.path(), 'utf8'), files[path])
      if (i < 3) assert.match(files[path], /TX,Texas,/)
    }
    await page.close()
  })
  for (const [route, javaScriptEnabled] of [['/', true], ['/us/', false]]) {
    const render = mode => execFileSync('php', [join(__dirname, 'reporting-times.php'), mode, route], { encoding: 'utf8' })
    let html = render('--page')
    const page = await browser.newPage({ javaScriptEnabled, timezoneId: 'Asia/Tokyo', hasTouch: true })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    // Keep all analytics, fonts and other external requests offline.
    await page.route('**/*', handler => {
      const url = new URL(handler.request().url())
      if (url.origin !== origin) return handler.abort()
      if (url.pathname === route) return handler.fulfill({ contentType: 'text/html', body: html })
      if (url.pathname === '/us-electricity-demand/') return handler.fulfill({ path: join(root, url.pathname, 'index.html') })
      if (url.pathname.startsWith('/data/')) return handler.continue()
      if (['/grid.css', '/page-sections.js', '/dashboard.css', '/grid.js', '/uspowerdata-mark.webp'].includes(url.pathname)) {
        return handler.fulfill({ path: join(root, url.pathname) })
      }
      return handler.abort()
    })
    await page.goto(origin + route)
    for (const period of ['day', 'week']) {
      const name = 'us48-eia930-generation-past-' + period + '.csv'
      const href = await page.locator('#tab-panel-' + period + ' .fuel-download a').evaluate(a => a.href)
      assert.equal(new URL(href).pathname, '/data/' + name)
      assert.ok(files['data/' + name])
    }
    for (const period of ['past-year', 'all-time']) {
      for (const prefix of ['us48-eia930-', 'us-eia923-generation-']) {
        const filename = prefix + period + '.csv'
        const link = page.locator('a[download="' + filename + '"]')
        assert.equal(new URL(await link.evaluate(a => a.href)).pathname, '/data/' + filename)
        assert.ok(files['data/' + filename])
      }
    }
    const zone = page.getByLabel('Chart time zone')
    assert.equal(await zone.isVisible(), javaScriptEnabled)
    assert.equal(await page.locator('.demand-range').count(), 2)
    assert.deepEqual(await page.locator('#tab-panel-day .demand-range strong').allTextContents(),
      ['Hourly peak 482.0 GW', 'Hourly low 482.0 GW'])
    for (const id of ['status', 'storage', 'transfers']) {
      const clocks = page.locator('#' + id + ' .us-clocks')
      assert.deepEqual(await clocks.locator('span > span').allTextContents(), zones)
      assert.equal(await clocks.getAttribute('datetime'), id === 'transfers' ? '2026-11-01T05:00:00Z' : '2026-11-01T06:00:00Z')
      if (id !== 'transfers') assert.deepEqual(await clocks.locator('strong').allTextContents(), times)
      assert.match(await clocks.locator('span').last().evaluate(el => el.parentElement.textContent), /Oct 31, 2026/)
    }
    for (const width of [320, 360, 390, 540, 541, 619, 620, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 850 })
      const problems = await page.evaluate(() => {
        const issues = []
        if (document.documentElement.scrollWidth > innerWidth) issues.push('page overflow')
        for (const node of document.querySelectorAll('.us-clocks > span, .us-clocks strong, #history-zone, #tab-panel-day .balance-download a, #tab-panel-day .demand-range')) {
          const rect = node.getBoundingClientRect()
          if (rect.left < 0 || rect.right > innerWidth || node.scrollWidth > node.clientWidth + 1) issues.push(node.innerText)
          if (node.matches('a') && rect.height < 44) issues.push('small download target')
        }
        const columns = new Set([...document.querySelectorAll('#status .us-clocks > span')].map(n => n.offsetLeft))
        if (columns.size !== (innerWidth < 620 ? 2 : 4)) issues.push('wrong column count')
        return issues
      })
      assert.deepEqual(problems, [], 'width ' + width + ': ' + problems.join(', '))
    }
    await downloadBalance(page, 24, false)
    if (javaScriptEnabled) {
      await page.setViewportSize({ width: 320, height: 760 })
      const graph = page.locator('#tab-panel-day .us-history-demand .graph')
      const summary = graph.locator('.us-chart-summary')
      await page.mouse.move(0, 0)
      await graph.focus()
      assert.match(await summary.textContent(), /1:00 AM EST/)
      await graph.press('ArrowLeft')
      assert.match(await summary.textContent(), /1:00 AM EDT/)
      await graph.press('End')
      // A repeated wall-clock hour still represents two distinct source hours.
      const points = graph.locator('rect[data-time]')
      assert.equal(await points.nth(-2).getAttribute('data-utc-start'), '2026-11-01T05:00:00Z')
      assert.equal(await points.last().getAttribute('data-utc-start'), '2026-11-01T06:00:00Z')
      for (const [i, label] of zones.entries()) {
        await zone.selectOption({ label })
        for (const period of ['day', 'week']) {
          await page.locator('#tab-' + period).click()
          const panel = page.locator('#tab-panel-' + period)
          const plotted = await panel.locator('rect[data-time]').count()
          assert.ok(plotted > 24)
          const source = panel.locator('.us-history-demand rect[data-time]').last()
          assert.equal(await source.getAttribute('data-utc-end'), '2026-11-01T06:00:00Z')
          assert.ok((await source.getAttribute('data-time')).includes(times[i]))
          const labels = await panel.locator('[data-zone-times]').evaluateAll((nodes, i) =>
            nodes.every(n => (n.dataset.time ?? n.textContent) === n.dataset.zoneTimes.split('|')[i]), i)
          assert.ok(labels)
          assert.equal(await panel.locator('.demand-range [data-zone-times]').count(), 2)
          assert.equal(await panel.locator('.operation-coverage [data-zone-times]').count(), 2)
          assert.ok((await panel.locator('.operation-coverage').first().textContent()).includes(times[i]))
          if (label === 'Pacific') {
            const fuel = panel.getByRole('link', { name: 'Download hourly fuel CSV', exact: true })
            const box = await fuel.boundingBox()
            assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 320)
            const description = await fuel.getAttribute('aria-describedby')
            assert.match(await panel.locator('#' + description).textContent(), /MWh.*UTC.*Blanks[\s\S]*charging/)
            const [csv] = await Promise.all([page.waitForEvent('download'), period === 'day' ? fuel.tap() : fuel.press('Enter')])
            const name = 'us48-eia930-generation-past-' + period + '.csv'
            assert.equal(csv.suggestedFilename(), name)
            assert.equal(await readFile(await csv.path(), 'utf8'), files['data/' + name])
          }
        }
      }
      for (const period of ['year', 'all']) {
        await page.locator('#tab-' + period).click()
        assert.equal(await zone.isVisible(), false)
        const panel = page.locator('#tab-panel-' + period)
        assert.equal(await panel.locator('[data-zone-times]').count(), 0)
        assert.match(await panel.locator('.us-history-generation .operation-coverage').textContent(), /Jan 2026/)
        const link = panel.getByRole('link', { name: 'Download daily CSV', exact: true })
        const box = await link.boundingBox()
        assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 320)
        assert.match(await panel.locator('.balance-download p').textContent(), /Arizona time.*UTC−7/)
        const [file] = await Promise.all([page.waitForEvent('download'), period === 'year' ? link.tap() : link.press('Enter')])
        const filename = 'us48-eia930-' + (period === 'year' ? 'past-year' : 'all-time') + '.csv'
        assert.equal(file.suggestedFilename(), filename)
        assert.equal(await readFile(await file.path(), 'utf8'), files['data/' + filename])

        const fuel = panel.getByRole('link', { name: 'Download monthly CSV', exact: true })
        const bounds = await fuel.boundingBox()
        assert.ok(bounds.height >= 44 && bounds.x >= 0 && bounds.x + bounds.width <= 320)
        const description = await fuel.getAttribute('aria-describedby')
        assert.match(await panel.locator('#' + description).textContent(), /U.S. net generation.*GWh[\s\S]*pumped storage.*Blanks/)
        const [csv] = await Promise.all([page.waitForEvent('download'), period === 'year' ? fuel.press('Enter') : fuel.tap()])
        const name = 'us-eia923-generation-' + (period === 'year' ? 'past-year' : 'all-time') + '.csv'
        assert.equal(csv.suggestedFilename(), name)
        assert.equal(await readFile(await csv.path(), 'utf8'), files['data/' + name])
      }
      await page.locator('#fuel-groups summary').press('Enter')
      await page.locator('#country-notes summary').press('Enter')
      await page.locator('#tab-day').click()
      await page.evaluate(() => {
        document.querySelector('#country-notes p').remove()
        document.querySelector('#tab-panel-day .operation-coverage').remove()
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await page.waitForSelector('#tab-panel-day .us-history-balance .operation-coverage')
      assert.ok(await page.locator('#country-notes[open] p').isVisible())
      assert.ok(await page.locator('#fuel-groups[open] p').isVisible())
      assert.equal(await page.locator('#reporting-periods[open]').count(), 0)
      await page.mouse.move(0, 0)
      await graph.focus()
      assert.match(await summary.textContent(), /Oct 31, 2026 11:00 PM PDT/)
      assert.equal(await graph.locator('svg + div').isVisible(), true)
      const week = page.locator('#tab-panel-week .us-history-generation .graph')
      await page.locator('#tab-week').click()
      await downloadBalance(page, 168, true)
      // Focusing an offscreen chart scrolls it under the last pointer position.
      // Start at a known sample, independent of prior pointer inspection.
      await page.mouse.move(0, 0)
      await week.focus()
      await week.press('End')
      await week.press('ArrowLeft')
      const key = week.locator('svg + div')
      assert.match(await key.textContent(), /Oct 31, 2026 5:00 PM PDT – Oct 31, 2026 10:00 PM PDT/)
      assert.ok(await key.evaluate(n => n.scrollWidth <= n.clientWidth + 1
        && n.getBoundingClientRect().right <= innerWidth), 'Week chart key exceeds phone width')
      const expand = page.getByRole('button', { name: 'Expand Generation by fuel' })
      const plot = week.locator('svg').first()
      const inlinePlot = await plot.boundingBox()
      await expand.press('Enter')
      const view = page.getByRole('dialog', { name: /Generation by fuel/ })
      const expanded = view.getByRole('group', { name: /Generation by fuel/ })
      await expanded.press('Home')
      const expandedPlot = await expanded.locator('svg').boundingBox()
      const readout = await expanded.locator('svg + div').boundingBox()
      assert.ok(expandedPlot.height > inlinePlot.height && expandedPlot.width > inlinePlot.width)
      assert.ok(readout.y >= expandedPlot.y + expandedPlot.height, 'Readings cover the phone plot')
      assert.match(await view.locator('small').textContent(), /Past week.*Pacific time/)
      assert.equal(await expanded.locator('rect[data-active]').getAttribute('data-time'),
        await week.locator('rect[data-time]').first().getAttribute('data-time'))
      await expanded.press('Escape')
      await view.waitFor({ state: 'detached' })
      assert.ok(await expand.evaluate(el => el === document.activeElement))
      assert.equal(await page.locator('[data-observation]').count(), 2)
      assert.equal(await page.locator('[data-stale-at]:visible').count(), 1)
    }
    const regional = page.locator('#ercot')
    assert.match(await regional.innerText(), /No recent complete reading/)
    assert.equal(await regional.locator('time, table').count(), 0)
    assert.equal(await regional.locator('a').getAttribute('href'), 'https://www.ercot.com/gridmktinfo/dashboards/fuelmix')
    html = render('--early-page')
    await page.goto(origin + route)
    const demand = page.locator('#status .demand-update')
    assert.equal(await demand.locator('.demand-reading').innerText(), '525.0 GW')
    assert.deepEqual(await demand.locator('.us-clocks > span > span').allTextContents(), zones)
    assert.deepEqual(await page.locator('#status .us-equation dd').allTextContents(), ['482.0GW', '480.0GW', '2.0GW'])
    const instant = async name => Date.parse(await page.locator('[data-observation="' + name + '"]').getAttribute('datetime'))
    assert.equal(await instant('demand') - await instant('balance'), 12 * 3600000)
    assert.equal(await instant('fuel-mix'), await instant('balance'))
    assert.equal(await page.locator('#status .demand-change').count(), 1)
    const toggle = regional.locator('summary')
    assert.deepEqual(await regional.locator('.us-clocks > span > span').allTextContents(), zones)
    assert.deepEqual(await regional.locator('.ercot-stats strong').allTextContents(), ['35.02 GW', '1.25 GW'])
    assert.match(await regional.innerText(), /1.00 GW above an hour earlier/)
    assert.match(await regional.innerText(), /Net charging/)
    await toggle.press('Enter')
    assert.equal(await regional.locator('tbody tr').count(), 7)
    assert.deepEqual(await regional.locator('tbody tr:first-child td').allTextContents(), ['27,000', '26,000'])
    assert.deepEqual(await regional.locator('tfoot td').allTextContents(), ['-1,250', '250'])
    assert.equal(await regional.locator('a[href$="#mix"]').evaluate(a => a.pathname), '/texas-electricity/')
    for (const width of [1366, 940, 768, 620, 390, 320]) {
      await page.setViewportSize({ width, height: 800 })
      assert.ok(await regional.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        [...el.querySelectorAll('summary, table, .us-clocks > span, .ercot-stats > div')].every(n =>
          n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= innerWidth)),
        'Regional readings overflow at ' + width)
    }
    await toggle.tap()
    assert.equal(await regional.locator('table').isVisible(), false)
    await toggle.tap()
    assert.equal(await regional.locator('table').isVisible(), true)
    await demand.locator('h2').click()
    if (javaScriptEnabled) {
      await page.evaluate(() => {
        document.activeElement.blur()
        const warning = document.querySelector('#ercot [data-stale-at]')
        warning.dataset.staleAt = '1'
        showStaleObservations()
      })
      assert.equal(await regional.locator('.us-observation-status').isVisible(), true)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await regional.locator('[data-stale-at="1"]').waitFor({ state: 'detached' })
      assert.equal(await regional.locator('table').isVisible(), true)
      assert.equal(await regional.locator('.us-observation-status').isVisible(), false)
    }
    for (const width of [1366, 940, 768, 620, 390, 320]) {
      await page.setViewportSize({ width, height: 800 })
      assert.ok(await demand.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
        [...el.querySelectorAll('p, h2, .us-clocks > span')].every(n => n.scrollWidth <= n.clientWidth + 1)),
        'Newer demand overflow at ' + width)
    }
    if (javaScriptEnabled) {
      html = render('--page')
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await demand.waitFor({ state: 'detached' })
      assert.match(await regional.innerText(), /No recent complete reading/)
      assert.equal(await regional.locator('table').count(), 0)
      assert.equal(await page.locator('#status .demand-change').count(), 1)
    }
    const guide = page.locator('.grid-tools a[href$="us-electricity-demand/"]')
    if (javaScriptEnabled) await guide.press('Enter')
    else await guide.tap()
    await page.waitForURL(origin + '/us-electricity-demand/')
    assert.deepEqual(errors, [])
    await page.close()
  }
})
