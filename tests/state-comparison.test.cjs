// Run with Chrome and playwright-core installed. The test never contacts a live site.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { chromium } = require('playwright-core')
const root = join(__dirname, '..', 'public')
const route = '/electricity-generation-by-state/'
const url = 'https://state.test' + route
const annual = readFileSync(join(root, route, 'state-generation-2024-2025.csv'), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(row => row.split(','))
const data = annual.filter(row => row[2] === '2025')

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
  const choose = async code => {
    await page.selectOption('#add-state', code)
    await page.click('#add-area')
  }
  const setReference = async code => {
    await page.selectOption('#benchmark', code)
    await page.click('#set-reference')
  }
  const remove = name => page.getByRole('button', { name: 'Remove ' + name, exact: true }).click()
  const tab = page.getByRole('tab', { name: 'State comparison', exact: true })
  await page.goto(url)
  await page.locator('#lookup-tab').press('ArrowRight')
  assert.equal(await tab.getAttribute('aria-selected'), 'true')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'TX', 'CA'])
  assert.ok(await page.isHidden('#comparison'))
  assert.equal(await page.locator('#benchmark option').count(), 52)
  for (const width of [320, 360, 380, 381, 390, 430, 540, 680, 681, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    const layout = await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth) issues.push('document')
      for (const el of document.querySelectorAll('#mix-tabs button, .mix-row, .mix-label, .mix-bar, #mix-key, .pickers, .pickers select, .pickers button')) {
        const box = el.getBoundingClientRect()
        if (box.left < 0 || box.right > innerWidth || box.height < 20 || el.scrollWidth > el.clientWidth + 1) issues.push(el.className || el.id)
      }
      return issues
    })
    assert.deepEqual(layout, [], 'width ' + width + 'px: ' + layout)
  }
  // Target the percentage label as well as the segment behind it.
  const bars = page.locator('#mix-bars .mix-bar')
  const gas = bars.first().locator('.gas')
  const nuclear = bars.first().locator('.nuclear')
  const otherGas = bars.nth(1).locator('.gas')
  const appearance = segment => segment.evaluate(async node => {
    await Promise.all(node.getAnimations().map(animation => animation.finished))
    const style = getComputedStyle(node)
    return [style.filter, style.opacity]
  })
  await gas.locator('b').hover()
  assert.deepEqual(await appearance(gas), ['brightness(1.25)', '1'])
  assert.deepEqual(await appearance(nuclear), ['none', '0.7'])
  assert.deepEqual(await appearance(otherGas), ['none', '1'])
  await nuclear.hover()
  assert.deepEqual(await appearance(nuclear), ['brightness(1.25)', '1'])
  await tab.hover()
  assert.deepEqual(await appearance(nuclear), ['none', '1'])
  assert.deepEqual(await appearance(gas), ['none', '1'])

  // A closed select changes its value on each arrow key. Explore two options,
  // commit only the second, then remove it without reaching for the pointer.
  const picker = page.locator('#add-state')
  await picker.press('ArrowDown')
  await picker.press('ArrowDown')
  assert.equal(await picker.inputValue(), 'AK')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'TX', 'CA'])
  await picker.press('Tab')
  assert.equal(await page.locator('#add-area:focus').count(), 1)
  await page.keyboard.press('Enter')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'TX', 'CA', 'AK'])
  assert.equal(await page.locator('#add-state:focus').count(), 1)
  await page.getByRole('button', { name: 'Remove Alaska' }).press('Space')
  await page.locator('#benchmark').press('ArrowDown')
  assert.deepEqual(await headers(), ['Source', 'U.S.', 'TX', 'CA'])
  await page.locator('#benchmark').press('Home')
  assert.ok(await page.isDisabled('#set-reference'))
  assert.ok(await page.isHidden('#scroll-hint'))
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
  await page.check('#show-gwh')
  const rowFor = name => page.locator('#share-table tbody tr').filter({ hasText: name })
  assert.equal(await rowFor('Hydro').locator('td').nth(1).innerText(), 'N/A')
  assert.equal(await rowFor('Pumped storage').locator('td small').nth(2).innerText(), '−1,481 GWh')
  assert.equal(await rowFor('Other energy').locator('td small').nth(1).innerText(), '−0.34 GWh')
  await page.uncheck('#show-gwh')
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
  assert.ok(await page.isVisible('#scroll-hint'))
  const scroller = page.locator('#share-scroll')
  await scroller.press('ArrowRight')
  await page.waitForFunction(() => document.getElementById('share-scroll').scrollLeft > 0)
  await page.check('#show-gwh')
  const amounts = await page.locator('#share-table tbody tr').evaluateAll(rows => Object.fromEntries(
    rows.map(r => [r.cells[0].textContent, Array.from(r.cells).slice(1).map(c => c.querySelector('small')?.textContent ?? null)])))
  for (const [i, row] of data.entries()) {
    for (const [fuel, fields] of Object.entries(columns)) {
      const amount = fields.reduce((sum, k) => sum + Number(row[k]), 0)
      const actualGWh = amounts[fuel][i]
      if (Number.isNaN(amount)) assert.equal(actualGWh, null)
      else assert.equal(actualGWh, amount.toLocaleString('en-US').replace('-', '−') + ' GWh', row[0] + ' ' + fuel)
    }
  }
  await remove('District of Columbia')
  assert.ok(await page.isEnabled('#add-state'))
  assert.deepEqual(errors, [])
})

test('tapping a fuel moves the highlight and tapping outside clears it', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(5000)
  await page.route('https://**', route => route.abort())
  for (const path of ['new-york-electricity', 'electricity-generation-by-state']) {
    await page.goto('file://' + join(root, path, 'index.html') + '#state-comparison')
    const bar = page.locator('.mix-bar').first()
    await bar.locator('.gas').tap()
    assert.equal(await bar.locator('.gas.is-tapped').count(), 1)
    await bar.locator('.nuclear').tap()
    assert.equal(await page.locator('.mix-bar .is-tapped').count(), 1)
    assert.equal(await bar.locator('.nuclear.is-tapped').count(), 1)
    await page.locator('h1').tap()
    assert.equal(await page.locator('.mix-bar .is-tapped').count(), 0)
  }
})

test('wind guide ranks states by output and links to the advertised comparisons', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true })
  page.setDefaultTimeout(5000)
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== 'https://state.test') return handler.abort()
    const path = u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname
    return handler.fulfill({ path: join(root, path) })
  })
  const guide = 'https://state.test/us-wind-electricity/'
  await page.goto(guide)
  // Columns 3 and 14 are total utility-scale generation and wind in GWh.
  const previous = new Map(annual.filter(r => r[2] === '2024').map(r => [r[0], Number(r[14])]))
  const leaders = data.filter(r => r[0] !== 'US').sort((a, b) => b[14] - a[14]).slice(0, 5)
  const expected = leaders.map(r => {
    const wind = Number(r[14])
    const change = wind - previous.get(r[0])
    return [r[1], wind.toLocaleString('en-US'), change.toLocaleString('en-US', { signDisplay: 'always' }).replace('-', '−'),
      (100 * wind / Number(r[3])).toFixed(1) + '%']
  })
  assert.deepEqual(await page.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    Array.from(row.cells, cell => cell.textContent))), expected)
  for (const [i, codes] of [['TX', 'WY'], ['IA', 'SD', 'TX']].entries()) {
    await page.goto(guide)
    await page.locator('a[href*="#state-comparison="]').nth(i).tap()
    await page.waitForSelector('#share-table thead th')
    assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', ...codes])
  }
})

test('saved comparisons are local, opt-in and independent of the active link', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 320, height: 800 }, hasTouch: true })
  const errors = []
  const requests = []
  await context.route('**/*', handler => {
    const request = handler.request()
    const u = new URL(request.url())
    requests.push({ method: request.method(), url: u.href, body: request.postData(), referrer: request.headers().referer })
    if (u.origin !== 'https://state.test') return handler.abort()
    return handler.fulfill({ path: join(root, u.pathname, u.pathname === route ? 'index.html' : '') })
  })
  const key = 'uspowerdata:state-mix:v1'
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const store = window.localStorage
    window.accesses = 0
    Object.defineProperty(window, 'localStorage', { get() { window.accesses++; return store } })
    window.gtag = () => { throw new Error('Unexpected analytics') }
  })
  const box = page.locator('#saved-comparisons')
  const summary = box.locator('summary')
  const save = page.locator('#save-mix')
  const clear = page.locator('#clear-saved')
  const status = page.locator('#saved-status')
  const stored = () => page.evaluate(k => localStorage.getItem(k), key)
  const active = () => page.locator('#share-table thead th').allTextContents()
  const rows = page.locator('#saved-list li')
  const openPanel = async () => {
    await summary.press('Enter')
    await page.waitForFunction(() => document.getElementById('save-codes').textContent !== '')
  }

  await page.goto(url + '#state-comparison=VA,RI,US,DC')
  await page.check('#show-gwh')
  assert.equal(await page.evaluate(() => window.accesses), 0)
  assert.equal(await box.getAttribute('open'), null)
  await openPanel()
  assert.equal(await stored(), null)
  const before = requests.length
  await save.press('Enter')
  assert.equal(await stored(), '["VA,RI,US,DC"]')
  assert.equal(await save.getAttribute('aria-disabled'), 'true')
  await save.press('Enter')
  assert.equal(await rows.count(), 1)
  assert.deepEqual(requests.slice(before), [], 'Saving alone should not make any requests')
  await page.selectOption('#add-state', 'TX')
  await page.locator('#add-area').tap()
  assert.equal(await stored(), '["VA,RI,US,DC"]')
  await save.tap()
  assert.equal(await stored(), '["VA,RI,US,DC,TX","VA,RI,US,DC"]')
  // Add changes the URL fragment. Full Chrome can re-request the document
  // icon on same-document navigation. Check the exact request, including that
  // no comparison appears in a query, request body or referring URL.
  const afterAdd = requests.slice(before)
  for (const request of afterAdd) {
    assert.equal(request.url, 'https://state.test/favicon.png')
    assert.equal(request.method, 'GET')
    assert.equal(request.body, null)
    assert.ok(!request.referrer || request.referrer === url)
  }
  t.diagnostic('Save alone made no requests. Static favicon GETs after changing the comparison URL: ' + afterAdd.length)
  await page.reload()
  assert.equal(await page.evaluate(() => window.accesses), 0)
  await page.goto(url + '#state-comparison=US,NY')
  assert.deepEqual(await active(), ['Source', 'U.S.', 'NY'])
  await openPanel()
  await rows.nth(1).waitFor()
  for (const width of [320, 390, 540, 541, 768, 1366]) {
    await page.setViewportSize({ width, height: 810 })
    assert.ok(await box.evaluate(el => document.documentElement.scrollWidth <= innerWidth &&
      [...el.querySelectorAll('summary, button')].every(button => {
        const rect = button.getBoundingClientRect()
        return rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth && button.scrollWidth <= button.clientWidth + 1
      })), 'Saved controls at ' + width)
  }
  await rows.nth(1).locator('button').first().press('Enter')
  assert.equal(await box.getAttribute('open'), null)
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  assert.equal(new URL(page.url()).hash, '#state-comparison=VA,RI,US,DC')
  assert.deepEqual(await active(), ['Source', 'VA', 'RI', 'U.S.', 'DC'])
  assert.equal(await page.inputValue('#benchmark'), 'VA')
  assert.match(await page.locator('#mix-bars small').textContent(), /Hydro unavailable/)
  await page.check('#show-gwh')
  assert.match(await page.locator('#share-table').innerText(), /−1,481 GWh/)
  await summary.tap()
  await rows.first().getByRole('button', { name: /Remove saved/ }).tap()
  assert.equal(await stored(), '["VA,RI,US,DC"]')
  assert.equal(await rows.count(), 1)
  await page.evaluate(() => localStorage.setItem('unrelated', 'keep'))
  page.once('dialog', d => d.dismiss())
  await clear.press('Enter')
  assert.equal(await rows.count(), 1)
  page.once('dialog', d => d.accept())
  await clear.tap()
  assert.equal(await stored(), null)
  assert.equal(await page.evaluate(() => localStorage.getItem('unrelated')), 'keep')
  assert.ok(await save.evaluate(el => el === document.activeElement))
  assert.deepEqual(await active(), ['Source', 'VA', 'RI', 'U.S.', 'DC'])

  // A second tab updates the collection without replacing the visible chart.
  const other = await context.newPage()
  other.setDefaultTimeout(4000)
  await other.goto(url + '#state-comparison=CA,NY')
  await other.locator('#saved-comparisons summary').click()
  await other.locator('#save-mix').click()
  await rows.first().waitFor()
  assert.equal(await stored(), '["CA,NY"]')
  assert.equal(await page.inputValue('#benchmark'), 'VA')
  await save.press('Enter')
  assert.equal(await stored(), '["VA,RI,US,DC","CA,NY"]')
  await other.close()

  // Never insert unknown text into the page or silently overwrite damaged data.
  for (const value of ['{', '["VA,VA"]', '["US,<img>"]', '[null]']) {
    await page.evaluate(([k, value]) => localStorage.setItem(k, value), [key, value])
    await page.reload()
    await openPanel()
    assert.match(await status.innerText(), /could not be read/)
    assert.equal(await save.isDisabled(), true)
    assert.equal(await rows.count(), 0)
    assert.equal(await stored(), value)
  }
  page.once('dialog', d => d.accept())
  await clear.click()
  assert.equal(await stored(), null)
  assert.equal(await save.isEnabled(), true)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
  })
  await save.click()
  assert.match(await status.innerText(), /bookmark/i)
  assert.equal(await rows.count(), 0)
  assert.equal(await stored(), null)
  await page.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'getItem', { value() { throw new DOMException('Denied', 'SecurityError') } })
  })
  await page.reload()
  await openPanel()
  assert.match(await status.innerText(), /storage is unavailable/i)
  assert.equal(await save.isDisabled(), true)
  await page.selectOption('#add-state', 'NY')
  await page.locator('#add-area').click()
  assert.equal(new URL(page.url()).hash, '#state-comparison=VA,RI,US,DC,NY')
  await page.locator('#compare-tab').press('Home')
  await page.fill('#state', 'DC')
  assert.equal(await page.locator('#DC').isVisible(), true)
  assert.deepEqual(errors, [])
})
