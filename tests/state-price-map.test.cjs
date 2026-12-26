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
const files = new Set(['grid.css', 'uspowerdata-mark.webp', 'favicon.png', dir + '/prices.css', dir + '/prices.js'])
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
