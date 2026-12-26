// Run with PHP, playwright-core and CHROME=/path/to/chrome node --test tests/reporting-times.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..', 'public')
const origin = 'https://dashboard.test'
const times = ['1:00 AM EST', '1:00 AM CDT', '12:00 AM MDT', '11:00 PM PDT']
const zones = ['Eastern', 'Central', 'Mountain', 'Pacific']

test('Local readings and charts survive tab changes and refreshes', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  for (const [route, javaScriptEnabled] of [['/', true], ['/us/', false]]) {
    const html = execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', route], { encoding: 'utf8' })
    const page = await browser.newPage({ javaScriptEnabled, timezoneId: 'Asia/Tokyo' })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    // Keep all analytics, fonts and other external requests offline.
    await page.route('**/*', handler => {
      const url = new URL(handler.request().url())
      if (url.origin !== origin) return handler.abort()
      if (url.pathname === route) return handler.fulfill({ contentType: 'text/html', body: html })
      if (['/grid.css', '/dashboard.css', '/grid.js', '/uspowerdata-mark.webp'].includes(url.pathname)) {
        return handler.fulfill({ path: join(root, url.pathname) })
      }
      return handler.abort()
    })
    await page.goto(origin + route)
    const zone = page.getByLabel('Chart time zone')
    assert.equal(await zone.isVisible(), javaScriptEnabled)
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
        for (const node of document.querySelectorAll('.us-clocks > span, .us-clocks strong, #history-zone')) {
          const rect = node.getBoundingClientRect()
          if (rect.left < 0 || rect.right > innerWidth || node.scrollWidth > node.clientWidth + 1) issues.push(node.innerText)
        }
        const columns = new Set([...document.querySelectorAll('#status .us-clocks > span')].map(n => n.offsetLeft))
        if (columns.size !== (innerWidth < 620 ? 2 : 4)) issues.push('wrong column count')
        return issues
      })
      assert.deepEqual(problems, [], 'width ' + width + ': ' + problems.join(', '))
    }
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
          assert.equal(await panel.locator('.operation-coverage [data-zone-times]').count(), 2)
          assert.ok((await panel.locator('.operation-coverage').first().textContent()).includes(times[i]))
        }
      }
      for (const period of ['year', 'all']) {
        await page.locator('#tab-' + period).click()
        assert.equal(await zone.isVisible(), false)
        const panel = page.locator('#tab-panel-' + period)
        assert.equal(await panel.locator('[data-zone-times]').count(), 0)
        assert.match(await panel.locator('.us-history-generation .operation-coverage').textContent(), /Jan 2026/)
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
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('both dashboards support EV deep links, touch presets and keyboard tabs', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  for (const route of ['/', '/us/']) {
    const html = execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', route])
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 320, height: 800 } })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    await page.route('**/*', handler => {
      const url = new URL(handler.request().url())
      if (url.origin !== origin || url.pathname === '/favicon.svg') return handler.abort()
      if (url.pathname === route) return handler.fulfill({ contentType: 'text/html', body: html })
      return handler.fulfill({ path: join(root, url.pathname) })
    })
    await page.goto(origin + route + '?state=NY#ev-charging')
    await page.waitForSelector('#ev-output')
    await page.getByText(/battery EV ratings/).waitFor()
    assert.equal(await page.inputValue('#ev-area'), 'NY')
    await page.locator('[name="ev-driving"][value="500"]').tap()
    assert.deepEqual(await page.locator('#ev-amounts small').allTextContents(), ['150 kWh', '1,800 kWh'])
    for (const width of [320, 390, 790, 791, 850, 1366]) {
      await page.setViewportSize({ width, height: 850 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await page.locator('#ev-tab').press('Home')
    assert.ok(await page.isVisible('.dashboard-price-grid'))
    assert.equal(new URL(page.url()).hash, '#prices')
    await page.locator('#price-overview-tab').press('ArrowRight')
    assert.equal(await page.inputValue('#ev-miles'), '500')
    assert.ok(await page.isVisible('#ev-output'))
    await page.locator('.nav-prices').tap()
    await page.waitForSelector('.dashboard-price-grid')
    assert.deepEqual(errors, [])
    await page.close()
  }
})
