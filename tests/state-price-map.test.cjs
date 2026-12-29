// Run with node --test tests/state-price-map.test.cjs, Chrome and playwright-core.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require('playwright-core')

const site = join(__dirname, '..', 'public')
const dir = 'electricity-prices-by-state'
const doc = readFileSync(join(site, dir, 'index.html'), 'utf8')
const rates = readFileSync(join(site, dir, 'residential-electricity-prices-2025.csv'), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const files = new Set(['grid.css', 'page-sections.js', 'uspowerdata-mark.webp', 'favicon.png', dir + '/prices.css', dir + '/prices.js',
  'ev/calculator.css', 'ev/calculator.js', 'ev/vehicles.json', dir + '/residential-electricity-prices-2025.csv'])
let browser
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
})
after(async () => browser?.close())

async function open(t, html = doc, javaScriptEnabled = true) {
  const page = await browser.newPage({ javaScriptEnabled })
  const errors = []
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  page.setDefaultTimeout(3000)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url())
    if (origin === 'https://fonts.googleapis.com') return route.abort()
    if (origin === 'https://test.invalid') {
      if (pathname === '/' + dir + '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      if (files.has(pathname.slice(1))) return route.fulfill({ path: join(site, pathname) })
    }
    errors.push('Unexpected request to ' + origin + pathname)
    return route.abort()
  })
  await page.goto('https://test.invalid/' + dir + '/')
  return page
}

test('map, list, legend and both annual costs agree with the download', async t => {
  const page = await open(t)
  assert.equal(rates.length, 52)
  assert.equal(await page.locator('#price-map input').count(), 51)
  assert.equal(await page.locator('#area option').count(), 52)
  assert.equal(await page.textContent('#bill-total'), '$172.30')
  for (const [code, name, price, previous] of rates) {
    if (code !== 'US') {
      const tile = page.getByRole('radio', { name: name + ' (' + code + '), ' + price + '¢ per kWh', exact: true })
      await tile.click()
      assert.equal(await page.inputValue('#area'), code)
      const tier = price < 15 ? 0 : price < 20 ? 1 : price < 25 ? 2 : 3
      assert.equal(await tile.evaluate(e => e.parentElement.className), 'tier-' + tier)
    } else {
      await page.selectOption('#area', code)
      assert.equal(await page.locator('#price-map :checked').count(), 0)
    }
    // At 1,000 kWh a rate of 17.23 cents works out to $172.30.
    const cost = rate => (Number(rate) * 10).toFixed(2)
    assert.equal(await page.textContent('#bill-total'), '$' + cost(price))
    assert.ok((await page.textContent('#bill-change')).includes('$' + cost(previous) + ' at ' + previous + '¢'))
  }
})

test('keyboard, rounding, invalid inputs and independent table filters', async t => {
  const page = await open(t)
  await page.selectOption('#area', 'AK')
  const checked = page.locator('#price-map :checked')
  assert.equal(await checked.inputValue(), 'AK')
  await checked.press('ArrowRight')
  assert.equal(await page.inputValue('#area'), 'ME')
  await checked.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'area')
  await page.fill('#state', 'unknown')
  await page.selectOption('#order', 'high')
  await page.selectOption('#area', 'NV')
  assert.equal(await page.textContent('#bill-change'), '$17.40 less vs. 2024 ($150.00 at 15.00¢/kWh).')
  for (const bad of ['', ' ', '12,3', '-1', '3.5', '1e3', '12abc', '1000000']) {
    await page.fill('#usage', bad)
    assert.equal(await page.isVisible('#estimate'), false)
    assert.equal(await page.isVisible('#usage-error'), true)
    assert.equal(await page.getAttribute('#usage', 'aria-invalid'), 'true')
  }
  await page.selectOption('#area', 'US')
  assert.equal(await page.isVisible('#estimate'), false)
  for (const [input, result] of [['0', '$0.00'], ['50', '$8.62'], [' 1,000 ', '$172.30'], ['999999', '$172,299.83']]) {
    await page.fill('#usage', input)
    assert.equal(await page.isVisible('#estimate'), true)
    assert.equal(await page.textContent('#bill-total'), result)
  }
  await page.click('#reset')
  assert.equal(await page.locator('#rates tbody tr:visible').count(), 51)
  assert.equal(await page.locator('#rates tbody tr').first().getAttribute('data-code'), 'HI')
})

test('small screens, layout breakpoints and large estimates', async t => {
  const page = await open(t)
  await page.fill('#usage', '999,999')
  await page.selectOption('#area', 'DC')
  for (const width of [320, 360, 361, 390, 511, 521, 561, 768, 852, 1366]) {
    await page.setViewportSize({ width, height: 850 })
    const problems = await page.evaluate(() => {
      const found = []
      if (document.documentElement.scrollWidth > innerWidth) found.push('horizontal scroll')
      for (const el of document.querySelectorAll('#price-map input')) {
        const box = el.getBoundingClientRect()
        if (box.width < 24 || box.height < 24 || box.left < 0 || box.right > innerWidth ||
            el.nextElementSibling.scrollWidth > el.nextElementSibling.clientWidth) found.push(el.value)
      }
      const total = document.querySelector('#bill-total')
      const line = document.createRange()
      line.selectNodeContents(total)
      if (total.scrollWidth > total.clientWidth || line.getClientRects().length !== 1) found.push('total')
      return found
    })
    assert.deepEqual(problems, [], 'width ' + width + 'px: ' + problems.join(', '))
  }
})

test('the table survives disabled scripts, missing rows and invalid prices', async t => {
  for (const [html, active, count] of [
    [doc, false, 51],
    [doc.replace(/<tr data-code="AL">.*?<\/tr>/, ''), true, 50],
    [doc.replace('>40.40<', '>N/A<'), true, 51]
  ]) {
    const page = await open(t, html, active)
    assert.equal(await page.isVisible('#calculator'), false)
    assert.equal(await page.isVisible('#running-cost'), false)
    assert.equal(await page.isVisible('#tools'), active)
    assert.equal(await page.locator('#rates tbody tr:visible').count(), count)
    assert.equal(await page.isVisible('a[download]'), true)
  }
})

test('calculator links preselect a known area and safely ignore invalid areas', async t => {
  const page = await open(t)
  for (const [request, area] of [['dc', 'DC'], ['invalid', 'US'], ['US', 'US']]) {
    await page.goto('https://test.invalid/' + dir + '/?state=' + request + '#calculator')
    assert.equal(await page.inputValue('#area'), area)
    assert.equal(await page.inputValue('#usage'), '1000')
    assert.equal(await page.locator('#price-map :checked').count(), area === 'US' ? 0 : 1)
  }
})

test('appliance and home charging estimates use the same state and independent comparison', async t => {
  const page = await open(t)
  await page.goto('https://test.invalid/' + dir + '/?state=NY#running-cost')
  const amounts = () => page.locator('#cost-rows dd').allTextContents()
  assert.equal(await page.inputValue('#cost-area'), 'NY')
  assert.equal(await page.inputValue('#cost-peer'), 'US')
  assert.deepEqual(await amounts(), ['$24.08', '$288.97', '$15.72', '$188.67'])
  await page.fill('#watts', '1000')
  await page.fill('#hours', '0.5')
  assert.deepEqual(await amounts(), ['$4.01', '$48.16', '$2.62', '$31.44'])
  await page.selectOption('#device', 'ev')
  await page.selectOption('#cost-peer', 'CA')
  assert.deepEqual(await amounts(), ['$79.17', '$950.04', '$94.05', '$1,128.60'])
  await page.selectOption('#cost-area', 'CA')
  assert.equal(await page.inputValue('#area'), 'CA')
  assert.equal(await page.inputValue('#price-map :checked'), 'CA')
  assert.equal(await page.inputValue('#cost-peer'), '')
  assert.deepEqual(await amounts(), ['$94.05', '$1,128.60'])
  await page.locator('#price-map input[value="TX"]').check()
  assert.equal(await page.inputValue('#cost-area'), 'TX')
  await page.fill('#miles', '0')
  assert.deepEqual(await amounts(), ['$0.00', '$0.00'])
  await page.selectOption('#device', 'appliance')
  assert.equal(await page.inputValue('#hours'), '0.5')
})

test('running costs reject impossible hours and missing inputs, and fit narrow screens', async t => {
  const page = await open(t)
  for (const [mode, field, invalid] of [
    ['appliance', 'watts', '-1'], ['appliance', 'hours', '24.01'],
    ['ev', 'miles', ''], ['ev', 'intensity', '0'], ['ev', 'intensity', '501']
  ]) {
    await page.selectOption('#device', mode)
    await page.fill('#' + field, invalid)
    assert.equal(await page.isVisible('#cost-results'), false)
    assert.equal(await page.getAttribute('#' + field, 'aria-invalid'), 'true')
    await page.fill('#' + field, '10')
    assert.equal(await page.isVisible('#cost-results'), true)
  }
  await page.selectOption('#cost-area', 'DC')
  await page.selectOption('#cost-peer', 'HI')
  for (const width of [320, 390, 441, 850, 851, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
})

test('EV prices follow a linked state, vehicle, driving preset and home/public split', async t => {
  const page = await open(t)
  assert.equal(await page.locator('#ev-make').count(), 0)
  await page.goto('https://test.invalid/' + dir + '/?state=NY#ev-charging')
  await page.waitForSelector('#ev-output')
  const costs = () => page.locator('#ev-amounts strong').allTextContents()
  const consumption = () => page.locator('#ev-amounts small').allTextContents()
  assert.equal(await page.inputValue('#ev-area'), 'NY')
  assert.equal(await page.inputValue('#ev-peer'), 'US')
  await page.selectOption('#ev-make', 'Tesla')
  assert.equal(await page.isVisible('#ev-output'), false)
  await page.selectOption('#ev-model', 'Model 3')
  await page.selectOption('#ev-year', '2023')
  await page.selectOption('#ev-version', 'Model 3 Performance AWD')
  assert.equal(await page.inputValue('#ev-efficiency'), '30')
  assert.match(await page.textContent('#ev-rating'), /^2023 Tesla Model 3 Performance AWD /)
  assert.deepEqual(await consumption(), ['300 kWh', '3,600 kWh'])
  assert.deepEqual(await costs(), ['$79.17', '$950.04'])
  assert.match(await page.textContent('#ev-comparison'), /\$51\.69\/month/)
  for (const [miles, use] of [['500', '150'], ['1500', '450']]) {
    await page.check('[name="ev-driving"][value="' + miles + '"]')
    assert.equal((await consumption())[0], use + ' kWh')
  }
  await page.fill('#ev-miles', '800')
  assert.ok(await page.isChecked('[name="ev-driving"][value="custom"]'))
  await page.fill('#ev-home', '75')
  assert.equal(await page.isVisible('#ev-output'), false)
  await page.fill('#ev-public', '40')
  await page.fill('#ev-custom', '20')
  assert.deepEqual(await costs(), ['$60.00', '$720.00'])
  assert.match(await page.textContent('#ev-split'), /180 kWh at home and 60 kWh/)
  await page.fill('#ev-home', '0')
  assert.deepEqual(await costs(), ['$96.00', '$1,152.00'])
  assert.equal(await page.isVisible('#ev-comparison'), false)
  await page.fill('#ev-home', '101')
  assert.equal(await page.isVisible('#ev-output'), false)
  await page.fill('#ev-home', '100')
  await page.fill('#ev-custom', '0')
  assert.deepEqual(await costs(), ['$0.00', '$0.00'])
  await page.locator('#ev-tab').press('ArrowLeft')
  assert.equal(await page.isVisible('#calculator'), true)
  await page.selectOption('#area', 'CA')
  await page.locator('#price-overview-tab').press('End')
  assert.equal(await page.inputValue('#ev-area'), 'CA')
  assert.equal(await page.inputValue('#ev-miles'), '800')
  for (const width of [320, 390, 790, 820, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.locator('.section-trigger').click()
  await page.locator('#page-drawer a[href="#running-cost"]').click()
  await page.waitForSelector('#running-cost')
  assert.equal(await page.isVisible('#ev-charging'), false)
})

test('manual EV estimates work without either local dataset', async t => {
  const page = await open(t)
  await page.route('**/vehicles.json', route => route.abort())
  await page.route('**/*.csv', route => route.fulfill({ body: 'invalid' }))
  await page.click('#ev-tab')
  await page.getByText(/Vehicle ratings unavailable/).waitFor()
  await page.getByText(/State rates unavailable/).waitFor()
  assert.equal(await page.isVisible('#ev-output'), false)
  await page.fill('#ev-efficiency', '25')
  await page.fill('#ev-custom', '16')
  assert.deepEqual(await page.locator('#ev-amounts strong').allTextContents(), ['$40.00', '$480.00'])
  await page.fill('#ev-efficiency', '0')
  assert.equal(await page.isVisible('#ev-output'), false)
})

test('EV comparison isolates home costs and respects public-only charging', async t => {
  const page = await open(t)
  await page.goto('https://test.invalid/' + dir + '/?state=NY#ev-charging')
  await page.waitForSelector('#ev-output')
  const description = () => page.textContent('#ev-comparison')
  assert.match(await description(), /\$329\.76 less per year/)
  await page.fill('#ev-home', '50')
  await page.fill('#ev-public', '40')
  assert.match(await description(), /\$164\.88 less per year/)
  await page.fill('#ev-custom', '17.23')
  assert.match(await description(), /the same yearly cost/)
  await page.fill('#ev-custom', '0')
  assert.match(await description(), /\$310\.14 more per year/)
  await page.fill('#ev-home', '0')
  assert.ok(await page.isDisabled('#ev-peer'))
  assert.ok(await page.isHidden('#ev-comparison'))
  await page.fill('#ev-home', '100')
  assert.equal(await page.inputValue('#ev-peer'), 'US')
  assert.ok(await page.isEnabled('#ev-peer'))
  assert.match(await description(), /\$620\.28 more per year/)
})

test('long EV versions remain readable and clear on return to manual entry', async t => {
  const page = await open(t)
  const data = JSON.parse(readFileSync(join(site, 'ev/vehicles.json'), 'utf8'))
  const [make, model, year, version, rate] = data.reduce((a, b) => a[3].length > b[3].length ? a : b)
  await page.click('#ev-tab')
  await page.fill('#ev-efficiency', '26.4')
  for (const [key, value] of Object.entries({ make, model, year, version })) {
    await page.selectOption('#ev-' + key, String(value))
  }
  assert.equal(await page.inputValue('#ev-efficiency'), String(rate))
  const note = page.locator('#ev-rating')
  assert.ok((await note.innerText()).includes([year, make, version].join(' ')))
  for (const width of [320, 791, 1366]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await note.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.selectOption('#ev-make', '')
  assert.ok(!(await note.innerText()).includes(version))
  assert.equal(await page.inputValue('#ev-efficiency'), '26.4')
})
