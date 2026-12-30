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

test('top producers and 1,000 kWh costs match both published datasets before scripts run', async t => {
  const prices = '/electricity-prices-by-state/'
  const priceFile = 'residential-electricity-prices-2025.csv'
  const rates = new Map(readFileSync(join(root, prices, priceFile), 'utf8').trim().split(/\r?\n/).slice(1)
    .map(line => line.split(',')).map(([code, name, current, prior]) => [code, { name, current, prior }]))
  const leaders = data.filter(r => !['US', 'DC'].includes(r[0])).sort((a, b) => b[3] - a[3]).slice(0, 5)
  const total = Number(data.find(r => r[0] === 'US')[3])
  const sum = leaders.reduce((n, r) => n + Number(r[3]), 0)
  const gwh = value => Number(value).toLocaleString('en-US')
  const share = value => (100 * value / total).toFixed(1) + '%'
  const cost = rate => '$' + (10 * rate).toFixed(2)
  const codes = leaders.map(row => row[0])
  const byRate = codes.slice().sort((a, b) => rates.get(a).current - rates.get(b).current)
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 820 } })
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== 'https://state.test') return handler.abort()
    return handler.fulfill({ path: join(root, u.pathname, u.pathname.endsWith('/') ? 'index.html' : '') })
  })
  for (const [path, id, file] of [
    [route, 'top-producers', 'state-generation-2024-2025.csv'],
    [prices, 'cost-per-1000-kwh', priceFile]
  ]) {
    const canonical = 'https://uspowerdata.com' + path
    await page.goto('https://state.test' + path + '#' + id)
    const entries = (await page.locator('script[type="application/ld+json"]').allTextContents())
      .map(text => JSON.parse(text)).filter(item => item['@type'] === 'Dataset')
    assert.equal(entries.length, 1)
    const [meta] = entries
    assert.ok(meta.name && meta.description)
    assert.deepEqual(meta.creator, { '@type': 'Organization', name: 'USPowerData', url: 'https://uspowerdata.com/' })
    assert.equal(meta.url, canonical)
    assert.equal(meta.temporalCoverage, '2024-01-01/2025-12-31')
    assert.deepEqual(meta.distribution, { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: canonical + file })
    assert.equal(await page.locator('main a[download]').getAttribute('href'), file)
    assert.ok(meta.isBasedOn.startsWith('https://www.eia.gov/'))
    assert.ok(await page.locator('main a[href="' + meta.isBasedOn + '"]').isVisible())
    const section = page.locator('section[aria-labelledby="' + id + '"]')
    assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth &&
      el.querySelector('table').getBoundingClientRect().right <= innerWidth))
    const rows = await section.locator('tbody tr').evaluateAll(nodes =>
      nodes.map(row => Array.from(row.cells, cell => cell.textContent)))
    const lead = await section.locator('p').first().innerText()
    if (path === route) {
      assert.deepEqual(rows, leaders.map(r => [r[1], gwh(r[3]), share(r[3])]))
      assert.ok(lead.includes(gwh(sum) + ' GWh, or ' + share(sum)))
      assert.ok(Number(leaders[0][3]) > Number(leaders[1][3]) + Number(leaders[2][3]))
      assert.ok(await section.locator('a[href="..' + prices + '#cost-per-1000-kwh"]').isVisible())
    } else {
      assert.deepEqual(rows, ['US', ...byRate].map(code => {
        const r = rates.get(code)
        return [code === 'US' ? 'U.S. average' : r.name, cost(r.prior), cost(r.current)]
      }))
      assert.ok(lead.includes(cost(rates.get(byRate.at(-1)).current - rates.get(byRate[0]).current)))
      assert.ok(await section.locator('a[href="..' + route + '#top-producers"]').isVisible())
      assert.equal(await section.locator('a[href*="#state-comparison="]').getAttribute('href'),
        '..' + route + '#state-comparison=US,' + codes.join(','))
    }
  }
})

test('natural gas guide compares gas declines with total changes and opens both state groups', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true })
  page.setDefaultTimeout(5000)
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== 'https://state.test') return handler.abort()
    return handler.fulfill({ path: join(root, u.pathname, u.pathname.endsWith('/') ? 'index.html' : '') })
  })
  const guide = 'https://state.test/us-natural-gas-electricity/'
  await page.goto(guide)
  const prior = new Map(annual.filter(r => r[2] === '2024').map(r => [r[0], r]))
  const changes = data.filter(r => !['US', 'DC'].includes(r[0])).map(row => {
    const delta = i => Number(row[i]) - Number(prior.get(row[0])[i])
    return { code: row[0], name: row[1], gas: delta(7), total: delta(3) }
  })
  assert.equal(changes.length, 50)
  const count = changes.filter(r => r.gas < 0 && r.total > 0).length
  assert.ok((await page.locator('.overview').innerText()).includes('In ' + count + ' states'))
  const ranked = changes.sort((a, b) => a.gas - b.gas).slice(0, 5)
  const signed = n => n.toLocaleString('en-US', { signDisplay: 'always' }).replace('-', '−')
  const rows = await page.locator('.changes tbody tr').evaluateAll(nodes =>
    nodes.map(row => Array.from(row.cells, c => c.textContent)))
  assert.deepEqual(rows, ranked.map(r => [r.name, signed(r.gas), signed(r.total)]))
  const bars = await page.locator('.decline .gas').evaluateAll(nodes => nodes.map(el =>
    el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width))
  assert.equal(bars.length, 5)
  bars.forEach((width, i) => assert.ok(Math.abs(width - ranked[i].gas / ranked[0].gas) < .001))
  const groups = [ranked.map(r => r.code), ['TX', 'FL', 'PA', 'RI']]
  for (const [i, codes] of groups.entries()) {
    await page.goto(guide)
    const link = page.locator('a[href*="#state-comparison="]').nth(i)
    if (i) await link.tap()
    else await link.press('Enter')
    await page.waitForSelector('#share-table thead th')
    assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', ...codes])
  }
})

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
      for (const el of document.querySelectorAll('#mix-tabs button, #copy-comparison, .mix-row, .mix-label, .mix-bar, #mix-key, .pickers, .pickers select, .pickers button')) {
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
  const tip = page.locator('#mix-bars .mix-tip')
  const appearance = segment => segment.evaluate(async node => {
    await Promise.all(node.getAnimations().map(animation => animation.finished))
    const style = getComputedStyle(node)
    return [style.filter, style.opacity]
  })
  await gas.locator('b').hover()
  assert.equal(await tip.innerText(), 'Natural gas · 40.9%')
  assert.equal(await tip.locator('i.gas').count(), 1)
  assert.equal(await gas.getAttribute('title'), null)
  assert.deepEqual(await appearance(gas), ['brightness(1.25)', '1'])
  assert.deepEqual(await appearance(nuclear), ['none', '0.7'])
  assert.deepEqual(await appearance(otherGas), ['none', '1'])
  await nuclear.hover()
  assert.equal(await tip.innerText(), 'Nuclear · 17.7%')
  assert.deepEqual(await appearance(nuclear), ['brightness(1.25)', '1'])
  await tab.hover()
  assert.equal(await tip.count(), 0)
  assert.deepEqual(await appearance(nuclear), ['none', '1'])
  assert.deepEqual(await appearance(gas), ['none', '1'])
  // Even the thinnest positive slice is reachable without precise pointing.
  const firstBar = page.getByRole('listbox', { name: 'U.S. average generation sources' })
  await page.setViewportSize({ width: 320, height: 720 })
  for (const [key, fuel] of [['Home', 'Natural gas'], ['ArrowRight', 'Nuclear'], ['End', 'Other energy']]) {
    await firstBar.press(key)
    const selected = firstBar.locator('[aria-selected="true"]')
    assert.equal(await selected.getAttribute('data-fuel'), fuel)
    assert.equal(await firstBar.getAttribute('aria-activedescendant'), await selected.getAttribute('id'))
    assert.equal(await tip.innerText(), await selected.getAttribute('aria-label'))
    const box = await tip.boundingBox()
    const track = await firstBar.boundingBox()
    assert.ok(box.x >= track.x - 1 && box.x + box.width <= track.x + track.width + 1)
    assert.ok(box.y + box.height <= track.y)
  }
  await firstBar.press('Escape')
  assert.equal(await tip.count(), 0)
  await page.setViewportSize({ width: 1366, height: 900 })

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
      Array.from(bar.children, part => [part.dataset.fuel, parseFloat(part.style.width)])))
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

test('coal guide separates majority shares from the largest annual gains', async t => {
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
  const guide = 'https://state.test/us-coal-electricity/'
  await page.goto(guide)
  const previous = new Map(annual.filter(r => r[2] === '2024').map(r => [r[0], Number(r[4])]))
  const gain = r => Number(r[4]) - previous.get(r[0])
  const share = r => 100 * Number(r[4]) / Number(r[3])
  const states = data.filter(r => !['US', 'DC'].includes(r[0]))
  const majority = states.filter(r => share(r) > 50).sort((a, b) => share(b) - share(a))
  const leaders = states.sort((a, b) => gain(b) - gain(a)).slice(0, 5)
  const total = leaders.reduce((sum, row) => sum + gain(row), 0)
  const fraction = 100 * total / gain(data.find(r => r[0] === 'US'))
  const growth = await page.locator('section[aria-labelledby="growth"]').innerText()
  assert.ok(growth.includes(total.toLocaleString('en-US') + ' GWh'))
  assert.ok(growth.includes(fraction.toFixed(1) + '%'))
  const rows = await page.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    Array.from(row.cells, cell => cell.textContent)))
  assert.deepEqual(rows, majority.map(r => [r[1], Number(r[4]).toLocaleString('en-US'), share(r).toFixed(1) + '%']))
  const widths = await page.locator('.share-track .coal').evaluateAll(bars =>
    bars.map(b => 100 * b.getBoundingClientRect().width / b.parentElement.getBoundingClientRect().width))
  assert.equal(widths.length, majority.length)
  widths.forEach((width, i) => assert.ok(Math.abs(width - share(majority[i])) < 0.1))
  for (const [i, group] of [majority, leaders].entries()) {
    await page.goto(guide)
    const link = page.locator('a[href*="#state-comparison="]').nth(i)
    if (i) await link.tap()
    else await link.press('Enter')
    await page.waitForSelector('#share-table thead th')
    assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', ...group.map(r => r[0])])
  }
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
    const tip = page.locator('#mix-bars .mix-tip')
    await bar.locator('.gas').tap()
    assert.equal(await bar.locator('.gas.is-tapped').count(), 1)
    if (path === 'electricity-generation-by-state') assert.equal(await tip.innerText(), 'Natural gas · 40.9%')
    await bar.locator('.nuclear').tap()
    assert.equal(await page.locator('.mix-bar .is-tapped').count(), 1)
    assert.equal(await bar.locator('.nuclear.is-tapped').count(), 1)
    if (path === 'electricity-generation-by-state') {
      assert.equal(await tip.innerText(), 'Nuclear · 17.7%')
      const texas = page.locator('.mix-bar').nth(1).locator('.gas')
      await texas.tap()
      assert.equal(await tip.innerText(), await texas.getAttribute('aria-label'))
      assert.equal(await bar.locator('.is-tapped').count(), 0)
    }
    await page.locator('h1').tap()
    assert.equal(await page.locator('.mix-bar .is-tapped').count(), 0)
    assert.equal(await tip.count(), 0)
  }
})

test('wind guide ranks states by output and links to the advertised comparisons',
  t => checkGuide(t, 'wind', 14, [['TX', 'WY'], ['IA', 'SD', 'TX']]))

test('nuclear guide ranks states, scales their shares and restores both comparisons',
  t => checkGuide(t, 'nuclear', 9, [['IL', 'PA', 'SC', 'GA', 'NC'], ['NH', 'SC', 'IL']]))

async function checkGuide(t, source, column, comparisons) {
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
  const guide = 'https://state.test/us-' + source + '-electricity/'
  await page.goto(guide)
  // Column 3 is total utility-scale generation in GWh.
  const previous = new Map(annual.filter(r => r[2] === '2024').map(r => [r[0], Number(r[column])]))
  const leaders = data.filter(r => r[0] !== 'US').sort((a, b) => b[column] - a[column]).slice(0, 5)
  const expected = leaders.map(r => {
    const output = Number(r[column])
    const change = output - previous.get(r[0])
    return [r[1], output.toLocaleString('en-US'), change.toLocaleString('en-US', { signDisplay: 'always' }).replace('-', '−'),
      (100 * output / Number(r[3])).toFixed(1) + '%']
  })
  assert.deepEqual(await page.locator('tbody tr').evaluateAll(rows => rows.map(row =>
    Array.from(row.cells, cell => cell.textContent))), expected)
  if (source === 'nuclear') {
    const widths = await page.locator('.share-track .nuclear').evaluateAll(bars =>
      bars.map(bar => 100 * bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width))
    assert.equal(widths.length, expected.length)
    widths.forEach((width, i) => assert.ok(Math.abs(width - parseFloat(expected[i][3])) < 0.1))
  }
  for (const [i, codes] of comparisons.entries()) {
    await page.goto(guide)
    await page.locator('a[href*="#state-comparison="]').nth(i).tap()
    await page.waitForSelector('#share-table thead th')
    assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', ...codes])
  }
}

test('copy only the current states, reopen with the right reference and fall back if copying is blocked', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 320, height: 760 } })
  page.setDefaultTimeout(5000)
  const site = 'https://uspowerdata.com'
  const requests = []
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== site) return handler.abort()
    requests.push(u.pathname)
    return handler.fulfill({ path: join(root, u.pathname, u.pathname === route ? 'index.html' : '') })
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async writeText(link) { window.copiedLink = link }
    } })
  })
  await page.goto(site + route + '?omit=private#state-comparison=tx,US,ZZ,PA,TX')
  const copy = page.getByRole('button', { name: 'Copy link to this comparison' })
  const manual = page.locator('#manual-comparison input')
  assert.ok((await copy.boundingBox()).height >= 44)
  const before = requests.length
  await copy.press('Enter')
  assert.equal(await copy.innerText(), 'Link copied')
  assert.deepEqual(requests.slice(before).filter(p => !p.endsWith('favicon.png')), [])
  const copied = await page.evaluate(() => window.copiedLink)
  assert.equal(copied, site + route + '#state-comparison=TX,US,PA')
  await page.goto(copied)
  assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'TX', 'U.S.', 'PA'])
  assert.equal(await page.inputValue('#benchmark'), 'TX')
  await page.selectOption('#add-state', 'OH')
  await page.locator('#add-area').tap()
  await copy.tap()
  assert.equal(await page.evaluate(() => window.copiedLink), copied + ',OH')
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error('Denied') } })
  await copy.tap()
  await manual.waitFor()
  assert.equal(await manual.inputValue(), copied + ',OH')
  assert.ok(await manual.evaluate(el => el.readOnly && document.activeElement === el &&
    el.selectionStart === 0 && el.selectionEnd === el.value.length && document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('button', { name: 'Remove Ohio' }).tap()
  assert.ok(await manual.isHidden())
  await page.evaluate(() => { delete navigator.clipboard
    Object.defineProperty(navigator, 'clipboard', { value: undefined }) })
  await copy.press('Enter')
  assert.equal(await manual.inputValue(), copied)
  assert.equal(await page.evaluate(() => localStorage.length), 0)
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
