// Run with PHP and playwright-core installed. CHROME=/path/to/chrome node --test tests/state-generation.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { join, extname } = require('node:path')
const { chromium } = require('playwright-core')

const root = join(__dirname, '..', 'public')
const route = '/electricity-generation-by-state/'
const csv = readFileSync(join(root, route, 'state-generation-2024-2025.csv'), 'utf8')
const annual = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const areas = annual.filter(([code, , year]) => code !== 'US' && year === '2025')
const widths = [320, 360, 390, 430, 520, 521, 540, 680, 681, 760, 761, 820, 1024, 1366]

// Exercise the actual header and both relative asset paths without EIA calls.
function dashboard(path) {
  return execFileSync('php', ['-r', String.raw`
    use KateMorley\Grid\Data\UsStateMap;
    use KateMorley\Grid\State\Datum;
    use KateMorley\Grid\State\UsState;
    use KateMorley\Grid\State\UsLatestView;
    use KateMorley\Grid\UI\UsUI;
    spl_autoload_register(function ($class) {
      require 'classes/' . str_replace('\\', '/', substr($class, strlen('KateMorley\\Grid\\'))) . '.php';
    });
    $latest = ['generation' => ['wind' => 1], 'time' => '2025-11-01T04'];
    $map = UsStateMap::build($latest);
    UsUI::output(new UsState($latest, $map, UsLatestView::build($latest, $map), new Datum($map, true)), $argv[1]);
  `, path], { cwd: join(__dirname, '..') })
}

test('State mix is usable from both dashboard routes, with and without scripts', async t => {
  assert.equal(areas.length, 51)
  const dashboards = { '/': dashboard('./'), '/us/': dashboard('../') }
  const types = { '.csv': 'text/csv', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' }
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    const file = join(root, path, path.endsWith('/') ? 'index.html' : '')
    try {
      const mime = types[extname(file)]
      if (!mime) return res.writeHead(404).end()
      const bytes = dashboards[path] ?? readFileSync(file)
      res.writeHead(200, { 'Content-Type': mime }).end(bytes)
    } catch { res.writeHead(404).end() }
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({ javaScriptEnabled })
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    page.setDefaultTimeout(6000)
    await page.route('https://**', handler => handler.abort())
    await page.goto(origin + (javaScriptEnabled ? '/' : '/us/'))
    const link = page.getByRole('link', { name: 'State mix', exact: true })
    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 })
      assert.ok(await link.isVisible())
      const ok = await page.locator('header .us-brand, .site-pages a').evaluateAll(nodes => nodes.every(n => {
        const rect = n.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.height >= 32 && rect.top >= 0 && rect.bottom < 240
      }))
      assert.ok(ok, 'Header at ' + width)
    }
    await link.click()
    // Navigation can commit before the deferred search script has executed.
    await page.waitForLoadState('load')
    assert.deepEqual(errors, [])
    assert.equal(page.url(), origin + route)
    assert.equal(await page.locator('#states details').count(), 51)
    assert.equal(await page.locator('#tools').isVisible(), javaScriptEnabled,
      'Search controls after page load, JS enabled = ' + javaScriptEnabled)
    await page.locator('#IL summary').press('Enter')
    assert.ok(await page.locator('#IL table').isVisible())
    assert.equal(await page.locator('#IL a').getAttribute('href'), '../illinois-electricity/')
    assert.match(await page.locator('#IL tbody tr').first().textContent(), /Nuclear97,67050.9%53.6%/)
    assert.match(await page.locator('#RI table').textContent(), /HydroN\/AN\/A/)
    assert.match(await page.locator('#VA table').textContent(), /Pumped storage−1,481/)
    await page.locator('details').evaluateAll(nodes => nodes.forEach(n => { n.open = true }))
    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 })
      const issues = await page.evaluate(() => {
        const result = []
        if (document.documentElement.scrollWidth > innerWidth) result.push('page overflow')
        for (const node of document.querySelectorAll('table, summary, #tools input, #tools select, #reset')) {
          const r = node.getBoundingClientRect()
          if (r.left < 0 || r.right > innerWidth || node.scrollWidth > node.clientWidth + 1) {
            result.push([node.closest('details')?.id, node.tagName, r.right, node.scrollWidth, node.clientWidth])
          }
        }
        return result.slice(0, 4)
      })
      assert.deepEqual(issues, [], 'width ' + width + ' ' + JSON.stringify(issues))
    }
    const download = page.waitForEvent('download')
    await page.locator('[download]').click()
    assert.equal(readFileSync(await (await download).path(), 'utf8'), csv)
    if (javaScriptEnabled) {
      const input = page.getByRole('searchbox')
      for (const [code, name] of [...areas, ['DC', 'Washington, D.C.']]) {
        for (const value of [name, ' ' + code.toLowerCase() + ' ']) {
          await input.fill(value)
          assert.deepEqual(await page.locator('#states details:visible').evaluateAll(nodes => nodes.map(n => [n.id, n.open])), [[code, true]])
        }
      }
      await input.fill('carolina')
      assert.equal(await page.locator('#states details:visible').count(), 2)
      await input.fill('ZZ')
      assert.ok(await page.locator('#empty').isVisible())
      await page.locator('#reset').click()
      assert.equal(await page.locator('#state:focus').count(), 1)
      const rankings = {
        'Natural gas': [7], Nuclear: [9], Coal: [4], Wind: [14], Solar: [17, 18],
        Hydro: [10], Petroleum: [5, 6], Biomass: [15], Geothermal: [16]
      }
      for (const [source, columns] of Object.entries(rankings)) {
        await page.locator('#source-choice').selectOption({ label: source })
        const expected = areas.map(row => {
          const gwh = columns.reduce((n, index) => n + Number(row[index]), 0)
          return [row[0], Number.isFinite(gwh) ? gwh / Number(row[3]) : -1]
        }).sort((a, b) => b[1] - a[1])
        const actual = await page.locator('#states summary').evaluateAll(nodes => nodes.map(n =>
          [n.parentElement.id, n.querySelector('span').textContent, n.querySelector('b').textContent]))
        assert.deepEqual(actual.map(a => a[0]), expected.map(e => e[0]), source)
        for (const [i, [, label, value]] of actual.entries()) {
          assert.equal(label, source)
          const percent = expected[i][1] * 100
          if (percent < 0) assert.equal(value, 'N/A')
          else if (percent > 0 && percent < 0.1) assert.equal(value, '<0.1%')
          else assert.ok(Math.abs(parseFloat(value) - percent) <= 0.050001)
        }
      }
      await page.locator('#reset').click()
      assert.equal(await page.locator('#states details').first().getAttribute('id'), 'AL')
      await input.fill('tx')
    } else {
      // The width checks expanded every state. Start from the initial collapsed table.
      await page.goto(origin + route)
      assert.equal(await page.locator('#TX[open]').count(), 0)
      await page.locator('#TX summary').press('Enter')
    }
    const texas = page.locator('#TX[open] a')
    await texas.waitFor({ state: 'visible' })
    assert.equal(await texas.getAttribute('href'), '../texas-electricity/')
    await texas.click()
    await page.waitForLoadState('load')
    assert.equal(page.url(), origin + '/texas-electricity/')
    assert.equal(await page.locator('h1').innerText(), 'Texas electricity in 2025')
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('hydropower keeps signed changes, missing data and pumped storage distinct', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 820 }, hasTouch: true })
  page.setDefaultTimeout(5000)
  const origin = 'https://hydro.test'
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== origin) return handler.abort()
    return handler.fulfill({ path: join(root, u.pathname, u.pathname.endsWith('/') ? 'index.html' : '') })
  })
  const guide = origin + '/us-hydropower/'
  await page.goto(guide)
  // EIA columns 3, 10 and 12 are total generation, conventional hydro and net pumped storage.
  const hydro = row => Number(row[10])
  const share = row => hydro(row) / Number(row[3])
  const prior = new Map(annual.filter(r => r[2] === '2024').map(r => [r[0], hydro(r)]))
  const change = r => hydro(r) - prior.get(r[0])
  const us = annual.find(r => r[0] === 'US' && r[2] === '2025')
  const states = areas.filter(r => r[0] !== 'DC' && Number.isFinite(hydro(r)))
  assert.equal(states.length, 49)
  const top = states.sort((a, b) => hydro(b) - hydro(a)).slice(0, 4)
  const byShare = states.sort((a, b) => share(b) - share(a)).slice(0, 5)
  const rest = f => f(us) - top.reduce((sum, row) => sum + f(row), 0)
  const expected = top.map(r => [r[1], hydro(r), change(r)])
  expected.push(['Rest of U.S.', rest(hydro), rest(change)], ['U.S. total', hydro(us), change(us)])
  const format = (n, signDisplay = 'auto') => n.toLocaleString('en-US', { signDisplay }).replace('-', '−')
  const rows = await page.locator('.annual tbody tr, .annual tfoot tr').evaluateAll(trs =>
    trs.map(row => Array.from(row.cells, cell => cell.textContent)))
  assert.deepEqual(rows, expected.map(([name, output, delta]) => [name, format(output), format(delta, 'always')]))
  const bars = await page.locator('.swing .hydro').evaluateAll(nodes => nodes.map(node => {
    const bar = node.getBoundingClientRect()
    const track = node.parentElement.getBoundingClientRect()
    const zero = track.left + track.width / 2
    return [bar.left - zero, bar.right - zero].map(x => x * 8000 / track.width)
  }))
  assert.equal(bars.length, expected.length)
  bars.forEach(([left, right], i) => {
    const delta = expected[i][2]
    assert.ok(Math.abs(left - Math.min(0, delta)) < 3 && Math.abs(right - Math.max(0, delta)) < 3)
  })
  assert.match(await page.locator('section[aria-labelledby="changes"]').innerText(), /Rhode Island.*NM/)
  const storage = await page.locator('section[aria-labelledby="storage"]').innerText()
  assert.ok(storage.includes(format(Number(us[12])) + ' GWh'))
  assert.ok(storage.includes(format(hydro(us) + Number(us[12])) + ' GWh'))
  for (const [i, group] of [top, byShare].entries()) {
    await page.goto(guide)
    const link = page.locator('a[href*="#state-comparison="]').nth(i)
    if (i) await link.tap()
    else await link.press('Enter')
    await page.waitForSelector('#share-table thead th')
    assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', ...group.map(r => r[0])])
  }
})
