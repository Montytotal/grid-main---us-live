// Run with Chrome and playwright-core installed. The test never contacts a live site.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { chromium } = require('playwright-core')
const root = join(__dirname, '..', 'public')
const route = '/electricity-generation-by-state/'
const url = 'https://state.test' + route
const data = readFileSync(join(root, route, 'state-generation-2024-2025.csv'), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(row => row.split(',')).filter(row => row[2] === '2025')

test('compare state profiles, change the reference, restore a link and check every source', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== 'https://state.test') return handler.abort()
    const file = u.pathname === route ? route + 'index.html' : u.pathname
    return handler.fulfill({ path: join(root, file) })
  })
  const headers = () => page.locator('#share-table thead th').allTextContents()
  const choose = code => page.selectOption('#add-state', code)
  const setReference = code => page.selectOption('#benchmark', code)
  const remove = name => page.getByRole('button', { name: 'Remove ' + name, exact: true }).click()
  const tab = page.getByRole('tab', { name: 'State comparison', exact: true })
  await page.goto(url)
  await page.locator('#lookup-tab').press('ArrowRight')
  assert.equal(await tab.getAttribute('aria-selected'), 'true')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'TX', 'CA'])
  assert.ok(await page.isHidden('#comparison'))
  assert.equal(await page.locator('#benchmark option').count(), 52)
  for (const width of [320, 360, 380, 381, 390, 430, 540, 680, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('document')
      for (const el of document.querySelectorAll('#mix-tabs button, .mix-row, .mix-label, .mix-bar, #mix-key, .pickers, .pickers select')) {
        const box = el.getBoundingClientRect()
        if (box.left < 0 || box.right > innerWidth || box.height < 20 || el.scrollWidth > el.clientWidth + 1) issues.push(el.className || el.id)
      }
      return issues
    })
    assert.deepEqual(layout, [], 'width ' + width + 'px: ' + layout)
  }
  await choose('IL')
  await choose('DC')
  await setReference('CA')
  assert.deepEqual(await headers(), ['Source', 'CA', 'TX', 'IL', 'DC'])
  // Inspect the option itself. A role-based disabled check can resolve to the
  // enclosing select, which must remain enabled for all the other states.
  const texas = page.locator('#add-state option[value="TX"]')
  assert.ok(await texas.evaluate(option => option.matches(':disabled')))
  assert.ok(await page.isEnabled('#add-state'))
  await remove('Texas')
  assert.ok(await texas.evaluate(option => option.matches(':enabled')))
  assert.ok(await page.getByRole('button', { name: 'Remove Illinois' }).evaluate(b => b === document.activeElement))
  assert.deepEqual(await headers(), ['Source', 'CA', 'IL', 'DC'])
  await page.reload()
  assert.deepEqual(await headers(), ['Source', 'CA', 'IL', 'DC'])
  assert.equal(await page.locator('#mix-bars a').first().getAttribute('href').then(h => new URL(h, url).pathname), '/california-electricity/')
  await tab.press('Home')
  await page.locator('#state').fill('TX')
  await page.getByRole('button', { name: 'Compare Texas', exact: true }).click()
  assert.deepEqual(await headers(), ['Source', 'CA', 'IL', 'DC', 'TX'])
  await page.locator('#lookup-tab').click()
  assert.equal(await page.inputValue('#state'), 'TX')
  await page.goto(url + '#state-comparison=US,ZZ,ri,VA,VA')
  await page.waitForSelector('#mix-bars small')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'RI', 'VA'])
  assert.match(await page.locator('#mix-bars small').textContent(), /Hydro unavailable/)
  await remove('Rhode Island')
  await remove('Virginia')
  assert.ok(await page.isVisible('#one-area'))
  await choose('TX')
  await setReference('TX')
  assert.deepEqual(await headers(), ['Source', 'TX', 'U.S.'])

  // Cross-check against unrounded EIA inputs, independent of the lookup DOM.
  const columns = {
    'Natural gas': [7], Nuclear: [9], Coal: [4], Wind: [14], Solar: [17, 18],
    Hydro: [10], Biomass: [15], Geothermal: [16], Petroleum: [5, 6],
    'Other fossil gas': [8], 'Other energy': [13], 'Pumped storage': [12]
  }
  assert.equal(data.length, 52)
  const expected = data.map(row => Object.fromEntries(Object.entries(columns).map(([fuel, fields]) =>
    [fuel, fields.reduce((sum, k) => sum + Number(row[k]), 0) / Number(row[3]) * 100])))
  const scale = Math.max(100, ...expected.map(r => Object.values(r).reduce((s, n) => n > 0 ? s + n : s, 0)))
  await page.goto(url + '#state-comparison=' + data.map(r => r[0]).join(','))
  await page.waitForSelector('#mix-bars .mix-row:nth-child(52)')
  const actual = await page.evaluate(() => ({
    rows: Object.fromEntries(Array.from(document.querySelectorAll('#share-table tbody tr'), r =>
      [r.cells[0].textContent, Array.from(r.cells).slice(1).map(c => c.textContent)])),
    bars: Array.from(document.querySelectorAll('.mix-bar'), bar => Object.fromEntries(
      Array.from(bar.children, part => [part.title.split(' · ')[0], parseFloat(part.style.width)])))
  }))
  for (const [i, record] of expected.entries()) {
    for (const [fuel, pct] of Object.entries(record)) {
      const value = actual.rows[fuel][i]
      if (Number.isNaN(pct)) assert.equal(value, 'N/A')
      else if (pct > 0 && pct < .1) assert.equal(value, '<0.1%')
      else assert.ok(Math.abs(parseFloat(value.replace('−', '-')) - pct) < .050001, data[i][0] + ' ' + fuel)
      if (pct > 0) assert.ok(Math.abs(actual.bars[i][fuel] - 100 * pct / scale) < .0001)
      else assert.equal(actual.bars[i][fuel], undefined)
    }
  }
  assert.ok(await page.isDisabled('#add-state'))
  await page.setViewportSize({ width: 320, height: 720 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await remove('District of Columbia')
  assert.ok(await page.isEnabled('#add-state'))
  assert.deepEqual(errors, [])
})
