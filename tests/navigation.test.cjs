// Run with PHP, playwright-core and Chrome. No live site or analytics requests.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright-core')
const root = join(__dirname, '..', 'public')
const sitemap = readFileSync(join(root, 'sitemap.xml'), 'utf8')
const pages = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), m => new URL(m[1]).pathname)
const origin = 'https://navigation.test'
const mix = '/electricity-generation-by-state/'
const prices = '/electricity-prices-by-state/'
const articles = [
  '/us-solar-electricity/', '/us-wind-electricity/', '/us-hydropower/', '/us-nuclear-electricity/',
  '/us-natural-gas-electricity/', '/us-coal-electricity/', '/november-2026-electricity-report/',
  '/average-electric-bill-by-state/'
]

test('search metadata and related articles match the static pages and sitemap', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ javaScriptEnabled: false })
  await page.route('**/*', route => route.abort())
  const seen = new Set()
  assert.equal(new Set(pages).size, pages.length)
  for (const path of [...pages, '/us/']) {
    const dashboard = path === '/' || path === '/us/'
    const html = dashboard
      ? execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', path], { encoding: 'utf8' })
      : readFileSync(join(root, path, 'index.html'), 'utf8')
    const info = await page.evaluate(({ html, path }) => {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const attr = (selector, name) => Array.from(doc.querySelectorAll(selector), n => n.getAttribute(name))
      return {
        canonical: attr('link[rel="canonical"]', 'href'),
        description: attr('meta[name="description"]', 'content'),
        robots: attr('meta[name="robots"]', 'content'),
        title: doc.title,
        heading: doc.querySelector('h1')?.textContent.trim(),
        crawlable: attr('a[href]:not([rel~="nofollow"])', 'href')
          .map(href => new URL(href, 'https://uspowerdata.com' + path).href),
        data: Array.from(doc.querySelectorAll('script[type="application/ld+json"]'), n => JSON.parse(n.textContent)),
        links: attr('main a[href]', 'href').map(href => new URL(href, 'https://uspowerdata.com' + path).href)
      }
    }, { html, path })
    const canonical = 'https://uspowerdata.com' + (dashboard ? '/' : path)
    assert.deepEqual(info.canonical, [canonical], path)
    assert.ok(info.title && info.description.length === 1 && info.description[0].trim(), path)
    assert.doesNotMatch(info.robots.join(' '), /\b(noindex|none)\b/i, path)
    if (dashboard || info.data.some(item => item['@type'] === 'Dataset')) {
      assert.ok(info.crawlable.includes('https://uspowerdata.com/methodology/#data-use'), path)
    }
    if (path === '/methodology/') {
      assert.match(html, /id="data-use"[^>]*>.*EIA does not endorse this site/)
      for (const link of ['https://www.eia.gov/about/copyrights_reuse.php',
        'https://www.eia.gov/opendata/terms-of-service.php', 'https://uspowerdata.com/terms/#data']) {
        assert.ok(info.links.includes(link), link)
      }
    }
    if (dashboard) {
      // The rendered HTML must lead to the public pages without running any script.
      for (const route of pages.filter(page => page !== '/')) {
        assert.ok(info.crawlable.includes('https://uspowerdata.com' + route), path + ' missing ' + route)
      }
    }
    if (path !== '/us/') {
      assert.ok(!seen.has(info.title), path)
      seen.add(info.title)
    }
    if (path === '/average-electric-bill-by-state/') {
      assert.ok(info.links.includes('https://uspowerdata.com/us-electricity-demand/#sectors'))
      const datasets = info.data.filter(item => item['@type'] === 'Dataset')
      assert.equal(datasets.length, 1)
      const [bills] = datasets
      assert.equal(bills.url, canonical)
      assert.equal(bills.temporalCoverage, '2024-01-01/2025-12-31')
      assert.deepEqual(bills.creator, { '@type': 'Organization', name: 'USPowerData', url: 'https://uspowerdata.com/' })
      assert.equal(bills.isBasedOn, 'https://www.eia.gov/electricity/data/state/')
      assert.ok(info.links.includes(bills.isBasedOn))
      assert.deepEqual(bills.distribution, {
        '@type': 'DataDownload', encodingFormat: 'text/csv',
        contentUrl: canonical + 'residential-bills-2024-2025.csv'
      })
      assert.ok(info.links.includes(bills.distribution.contentUrl))
      for (const profile of pages.filter(p => p.endsWith('-electricity/') && !p.startsWith('/us-'))) {
        assert.ok(info.crawlable.includes('https://uspowerdata.com' + profile), profile)
      }
    }
    if (!articles.includes(path)) continue
    const entries = info.data.filter(item => item['@type'] === 'Article')
    assert.equal(entries.length, 1, path)
    const [article] = entries
    assert.equal(article.headline, info.heading, path)
    assert.equal(article.description, info.description[0], path)
    assert.equal(article.mainEntityOfPage, canonical, path)
    const breadcrumbs = info.data.filter(item => item['@type'] === 'BreadcrumbList')
    assert.equal(breadcrumbs.length, 1, path)
    assert.deepEqual(breadcrumbs[0].itemListElement.map(item => [
      item['@type'], item.position, item.name, item.item
    ]), [
      ['ListItem', 1, 'USPowerData', 'https://uspowerdata.com/'],
      ['ListItem', 2, info.heading, canonical]
    ], path)
    const sources = info.links.filter(url => url.startsWith('https://www.eia.gov/'))
    assert.ok(sources.length, path)
    assert.deepEqual(article.citation, [...new Set(sources)], path)
    const related = info.links.map(url => new URL(url)).filter(u =>
      u.origin === 'https://uspowerdata.com' && u.pathname !== path && articles.includes(u.pathname))
    assert.ok(related.length, path)
    for (const { pathname, hash } of related) {
      const target = readFileSync(join(root, pathname, 'index.html'), 'utf8')
      assert.ok(hash && target.includes('id="' + hash.slice(1) + '"'), pathname + hash)
    }
  }
  for (const path of articles) assert.ok(pages.includes(path), path)
})

test('bills match the EIA inputs and a state lookup opens the right calculator', async t => {
  const path = '/average-electric-bill-by-state/'
  const csv = readFileSync(join(root, path, 'residential-bills-2024-2025.csv'), 'utf8')
  const records = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
  assert.equal(records.length, 104)
  const pricesCsv = readFileSync(join(root, prices, 'residential-electricity-prices-2025.csv'), 'utf8')
  const rates = pricesCsv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true })
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.origin !== origin) return route.abort()
    return route.fulfill({ path: join(root, u.pathname, u.pathname.endsWith('/') ? 'index.html' : '') })
  })
  await page.goto(origin + path)
  const table = await page.locator('#averages tbody tr').evaluateAll(rows => rows.map(row =>
    [row.dataset.code, Array.from(row.cells, cell => cell.textContent)]))
  assert.equal(table.length, 52)
  const data = new Map(table)
  for (const [code, area, rate, previous] of rates) {
    const inputs = records.filter(r => r[0] === code)
    assert.deepEqual(inputs.map(r => r[2]), ['2024', '2025'])
    const [before, after] = inputs.map(([, name, year, revenue, sales, count, cents, kwh, bill]) => {
      assert.equal(name, area)
      assert.equal(cents, year === '2025' ? rate : previous)
      assert.ok(+revenue > 0 && +sales > 0 && +count > 0)
      assert.equal((sales * 1000 / count / 12).toFixed(0), kwh)
      const monthly = revenue * 1000 / count / 12
      assert.equal(monthly.toFixed(2), bill)
      return monthly
    })
    assert.deepEqual(data.get(code), [
      (code === 'US' ? 'U.S. average' : area) + rate + '¢/kWh',
      '$' + after.toFixed(2), Number(inputs[1][7]).toLocaleString('en-US'),
      (after < before ? '−$' : '+$') + Math.abs(after - before).toFixed(2)
    ])
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const rows = page.locator('#averages tbody tr:visible')
  const profiles = await page.locator('#averages tbody th a').evaluateAll(links =>
    links.map(a => [a.querySelector('span').textContent, a.pathname, a.getBoundingClientRect().height]))
  assert.ok(profiles.length > 0)
  for (const [name, target, height] of profiles) {
    assert.equal(target, '/' + name.toLowerCase().replaceAll(' ', '-') + '-electricity/')
    assert.ok(pages.includes(target) && height >= 44)
    await page.fill('#find', name)
    assert.equal(await rows.count(), 2)
    assert.equal(await rows.last().locator('th a span').textContent(), name)
  }
  await page.locator('#averages tbody th a:visible').tap()
  await page.waitForURL(origin + profiles.at(-1)[1])
  await page.goto(origin + path)
  await page.fill('#find', '')
  for (const [sort, code] of [['high', 'HI'], ['low', 'NM'], ['rise', 'DC'], ['fall', 'NV'], ['name', 'AL']]) {
    await page.selectOption('#sort', sort)
    assert.equal(await rows.nth(1).getAttribute('data-code'), code)
  }
  for (const [query, code] of [['D.C.', 'DC'], ['Washington, D.C.', 'DC'], ['ks', 'KS'], ['Kansas', 'KS'], ['Virginia', 'VA']]) {
    await page.fill('#find', query)
    assert.equal(await rows.count(), 2, query)
    assert.equal(await rows.last().getAttribute('data-code'), code)
  }
  await page.fill('#find', 'unknown')
  assert.equal(await rows.count(), 1)
  assert.match(await page.textContent('#matches'), /No state/)
  assert.doesNotMatch(await page.getAttribute('#estimate', 'href'), /state=/)
  await page.fill('#find', 'texas')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.ok(await page.locator('#estimate').evaluate(link => link === document.activeElement))
  await page.keyboard.press('Enter')
  await page.waitForURL(origin + prices + '?state=TX#calculator')
  assert.equal(await page.inputValue('#area'), 'TX')
})

test('centred headers, touch targets and optional notes on every published page', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const html = new Map([...pages, '/us/'].map(path => [path,
    ['/', '/us/'].includes(path)
      ? execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', path])
      : readFileSync(join(root, path, 'index.html'))
  ]))
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({ javaScriptEnabled, viewport: { width: 320, height: 820 }, hasTouch: true, reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', route => {
      const u = new URL(route.request().url())
      if (u.origin !== origin) return route.abort()
      if (html.has(u.pathname)) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.get(u.pathname) })
      // update-us.php builds the dynamic favicon from real data, outside this fixture.
      if (u.pathname === '/favicon.svg') return route.abort()
      return route.fulfill({ path: join(root, u.pathname) })
    })
    for (const path of html.keys()) {
      await t.test(path + (javaScriptEnabled ? ' with scripts' : ' without scripts'), async () => {
        await page.goto(origin + path)
        const dashboard = path === '/' || path === '/us/'
        const nav = page.getByRole('navigation', { name: 'Primary', exact: true })
        const destinations = { Dashboard: '/', 'State mix': mix, 'State prices': prices, Methodology: '/methodology/' }
        assert.deepEqual(await nav.locator('a').allTextContents(), Object.keys(destinations))
        for (const [name, dest] of Object.entries(destinations)) {
          const link = nav.getByRole('link', { name, exact: true })
          assert.equal(await link.evaluate(a => a.href), origin + dest)
          assert.equal(await link.getAttribute('aria-current'), (dashboard ? '/' : path) === dest ? 'page' : null)
        }
        const sections = page.locator('.section-links')
        assert.equal(await sections.isVisible(), false)
        const jumps = await sections.locator('a').evaluateAll(nodes => nodes.map(a => ({
          hash: a.hash, local: a.getAttribute('href').startsWith('#'),
          exists: a.hash === '#top' || Boolean(document.getElementById(a.hash.slice(1)))
        })))
        assert.ok(jumps.length >= 3 && jumps.every(j => j.local && j.exists), JSON.stringify(jumps))
        assert.equal(new Set(jumps.map(j => j.hash)).size, jumps.length)
        if (dashboard) {
          assert.deepEqual(await page.locator('.grid-tools a').evaluateAll(nodes => nodes.map(a => a.href)), [
            origin + '/us-electricity-demand/', origin + mix + '#state-comparison', origin + prices + '#calculator',
            origin + '/methodology/#downloads'
          ])
          const rates = readFileSync(join(root, prices, 'residential-electricity-prices-2025.csv'), 'utf8')
            .trim().split(/\r?\n/).slice(1).map(row => row.split(','))
          const profiles = await page.locator('.profile-rates a').evaluateAll(links =>
            links.map(a => [a.pathname, a.textContent.trim()]))
          assert.ok(profiles.length > 0)
          for (const [route, label] of profiles) {
            const rate = rates.find(([, name]) => '/' + name.toLowerCase().replaceAll(' ', '-') + '-electricity/' === route)
            assert.ok(rate && pages.includes(route), route)
            assert.equal(label, rate[1] + ' ' + rate[2] + '¢', route)
          }
          const urls = await page.locator('#explore a').evaluateAll(links => links.map(a => a.href))
          for (const guide of articles) {
            assert.ok(html.has(guide) && urls.includes(origin + guide), path + ' missing ' + guide)
          }
        }
        const widths = javaScriptEnabled
          ? [320, 360, 390, 540, 670, 671, 719, 720, 768, 860, 959, 960, 1024, 1366]
          : [320, 1280]
        for (const width of widths) {
          await page.setViewportSize({ width, height: 820 })
          const result = await nav.evaluate(n => {
            const links = [document.querySelector('.us-brand'), ...n.querySelectorAll('a')]
            const trigger = document.querySelector('.section-trigger')
            const rect = trigger.getBoundingClientRect()
            const bounds = links.map(a => a.getBoundingClientRect())
            const rows = new Map()
            const issues = []
            for (const item of document.querySelectorAll('#sector-mix, #sector-table, #sector-file')) {
              const b = item.getBoundingClientRect()
              if (b.left < 0 || b.right > innerWidth || item.scrollWidth > item.clientWidth + 1 ||
                (item.matches('a') && b.height < 44)) issues.push(item.id)
            }
            for (const a of document.querySelectorAll('#explore .source-guides a, .grid-tools a, .profile-rates a')) {
              const r = a.getBoundingClientRect()
              if (r.height < 44 || r.left < 0 || r.right > innerWidth || a.scrollWidth > a.clientWidth + 1)
                issues.push('dashboard link ' + a.innerText)
            }
            const centred = r => Math.abs(r.left + r.right - document.documentElement.clientWidth) < 2
            if (rect.left < 0 || rect.right > bounds[0].left || rect.width < 44 || rect.height < 44 ||
              !trigger.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) issues.push('trigger')
            if (!centred(bounds[0])) issues.push('logo alignment')
            for (const [i, r] of bounds.entries()) {
              const a = links[i]
              if (r.left < 0 || r.right > innerWidth || r.height < 44 || r.top < 0 || r.bottom > 235 ||
                a.scrollWidth > a.clientWidth + 1 || !a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
                issues.push(a.innerText)
              }
              if (!i) continue
              if (r.height > 58) issues.push('wrapped ' + a.innerText)
              if (!rows.has(r.y)) rows.set(r.y, [])
              rows.get(r.y).push(r)
            }
            for (const row of rows.values()) {
              if (!centred({ left: row[0].left, right: row.at(-1).right })) issues.push('row alignment')
            }
            return { issues, rows: Array.from(rows.values(), row => row.length) }
          })
          const expected = [4]
          assert.deepEqual(result, { issues: [], rows: expected }, path + ' at ' + width + ' ' + JSON.stringify(result))
        }
        await page.setViewportSize({ width: 320, height: 760 })
        const trigger = page.locator('.section-trigger')
        await trigger.press('Enter')
        assert.ok(await sections.isVisible())
        if (javaScriptEnabled) {
          assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
          await page.keyboard.press('Escape')
          await page.waitForSelector('.page-drawer', { state: 'hidden' })
          assert.ok(await trigger.evaluate(el => document.activeElement === el))
        } else {
          await trigger.press('Space')
        }
        await page.locator('.us-brand').focus()
        for (const link of await nav.locator('a').all()) {
          await page.keyboard.press('Tab')
          assert.ok(await link.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'), path)
        }
        // The saved controls live in the inactive comparison tab. Exercise them
        // in state-comparison.test.cjs and keep every editorial note checked here.
        if (path === mix) assert.equal(await page.locator('#saved-comparisons').isVisible(), false)
        const notes = page.locator('details.read-more:not(#saved-comparisons)')
        if (!['/privacy/', '/terms/'].includes(path)) assert.ok(await notes.count(), path)
        assert.equal(await notes.locator('a[download], [data-observation], .mix-bar, .graph, [role="alert"]').count(), 0)
        for (const panel of await notes.all()) {
          const button = panel.locator('summary')
          assert.equal(await panel.getAttribute('open'), null)
          await button.press('Enter')
          assert.ok(await panel.locator(':scope > :nth-child(2)').isVisible(), path)
          assert.ok(await button.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'))
          assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), path + ' ' + await button.innerText())
          const select = panel.locator('#comed-price-kind')
          if (await select.count()) {
            // Wait for the native disclosure to render the control before testing tab order.
            await select.waitFor({ state: 'visible' })
            await page.keyboard.press('Tab')
            const layout = await select.evaluate(el => {
              const box = el.getBoundingClientRect()
              const panel = el.closest('details').getBoundingClientRect()
              const active = document.activeElement
              return { focused: active === el, active: active.id || active.tagName,
                left: box.left - panel.left, right: panel.right - box.right }
            })
            assert.ok(layout.focused, path + ' Tab reached ' + layout.active + ' instead of the price selector')
            assert.ok(layout.left >= 10 && layout.right >= 10, path + ' price selector margins ' + JSON.stringify(layout))
            await page.keyboard.press('Shift+Tab')
          }
          await button.press('Space')
          assert.equal(await panel.getAttribute('open'), null)
        }
        if (path === '/us-electricity-demand/') {
          const chart = page.locator('#sector-mix')
          const widths = await chart.evaluate(el => [...el.children].map(b => b.getBoundingClientRect().width / el.getBoundingClientRect().width))
          const shares = await page.locator('#sector-table tbody td:last-child').allTextContents()
          assert.equal(shares.length, 4)
          assert.ok(shares.every((s, i) => Math.abs(parseFloat(s) / 100 - widths[i]) < .001))
          await page.locator('.daily-use a[href="#sectors"]').tap()
          await page.waitForURL(origin + path + '#sectors')
          await page.locator('#sector-file').focus()
          assert.ok(await page.locator('#sector-file').evaluate(el => el === document.activeElement && el.hasAttribute('download')))
        }
        if (path === '/methodology/') {
          const first = notes.first().locator('summary')
          await first.tap()
          assert.ok(await notes.first().locator('p').first().isVisible())
          await first.tap()
          assert.equal(await notes.first().getAttribute('open'), null)
        }
      })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('both dashboards count only consented link choices and provide a keyboard and touch withdrawal route', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const site = 'https://uspowerdata.com'
  for (const path of ['/', '/us/']) {
    const html = execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', path])
    const page = await browser.newPage({
      viewport: { width: path === '/' ? 320 : 1280, height: 760 }, hasTouch: true, reducedMotion: 'reduce'
    })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    // The production origin is required by the script. Fulfil local fixtures only.
    await page.route('**/*', route => {
      const u = new URL(route.request().url())
      if (u.origin !== site) return route.abort()
      if (u.pathname === path) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      if (!['/grid.css', '/dashboard.css', '/grid.js', '/page-sections.js', '/dashboard-selection.js'].includes(u.pathname)) return route.abort()
      return route.fulfill({ path: join(root, u.pathname) })
    })
    await page.goto(site + path + '?private=omit#prices')
    const choices = page.getByRole('button', { name: 'Change privacy choices' })
    const selections = () => page.evaluate(() => window.dataLayer
      .filter(call => call[0] === 'event' && call[1] === 'select_content')
      .map(call => call[2]))
    await page.evaluate(() => {
      // Block navigation after the document click listener, leaving the links intact.
      window.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault() })
      Object.assign(window.googlefc, {
        ConsentModePurposeStatusEnum: { GRANTED: 1 },
        getGoogleConsentModeValues: () => ({ analyticsStoragePurposeConsentStatus: 1 }),
        showRevocationMessage: () => { window.settingsOpened = true }
      })
    })
    assert.ok(await choices.isHidden())
    await page.locator('.nav-mix').tap()
    await page.locator('.grid-tools a[href$="us-electricity-demand/"]').press('Enter')
    await page.locator('.grid-tools a[href$="#downloads"]').tap()
    assert.deepEqual(await selections(), [])
    await page.evaluate(() => window.googlefc.callbackQueue.forEach(c => c.CONSENT_MODE_DATA_READY()))
    await page.locator('.grid-tools a[href$="us-electricity-demand/"]').tap()
    await page.locator('.grid-tools a[href$="#state-comparison"]').press('Enter')
    await page.locator('.grid-tools a[href$="#calculator"]').tap()
    await page.locator('.grid-tools a[href$="#downloads"]').press('Enter')
    await page.locator('.nav-mix').press('Enter')
    await page.locator('#explore a[href$="#state-comparison"] strong').tap()
    await page.locator('.nav-rates').tap()
    await page.locator('#explore a[href$="#calculator"]').press('Enter')
    await page.locator('#explore a[href$="us-wind-electricity/"]').tap()
    await page.locator('#explore a[href$="november-2026-electricity-report/"]').press('Enter')
    await page.locator('.nav-book').tap()
    await page.locator('footer a[href$="methodology/"]').press('Enter')
    const events = await selections()
    assert.deepEqual(events.map(e => e.content_id), [
      'demand', 'state_comparison', 'bill_calculator', 'download_guide',
      'state_mix', 'state_comparison', 'state_prices', 'bill_calculator', 'wind', 'electricity_2026_11', 'methodology'
    ])
    assert.ok(events.every(e => e.page_location === site + '/' && e.page_referrer === ''))
    const box = await choices.boundingBox()
    assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= page.viewportSize().width)
    if (path === '/') await choices.tap()
    else await choices.press('Enter')
    assert.ok(await page.evaluate(() => window.settingsOpened))
    await page.locator('.nav-mix').tap()
    assert.deepEqual(await selections(), events)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('section drawer handles keyboard, touch, fragment history and state views', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true, reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const html = execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', '/'])
  await page.route('**/*', handler => {
    const u = new URL(handler.request().url())
    if (u.origin !== origin || u.pathname === '/favicon.svg') return handler.abort()
    if (u.pathname === '/') return handler.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
    return handler.fulfill({ path: join(root, u.pathname, u.pathname.endsWith('/') ? 'index.html' : '') })
  })
  const trigger = page.getByRole('button', { name: 'Sections', exact: true })
  const drawer = page.locator('#page-drawer')
  const go = async (label, id) => {
    await trigger.tap()
    await drawer.getByRole('link', { name: label, exact: true }).tap()
    await page.waitForFunction(key => document.activeElement.id === key, id)
    assert.ok(await drawer.isHidden())
    const offset = await page.locator('#' + id).evaluate(el =>
      el.getBoundingClientRect().top - document.querySelector('.site-masthead').getBoundingClientRect().bottom)
    assert.ok(offset >= -1, label + ' covered by masthead')
  }
  await page.goto(origin + '/')
  await trigger.press('Enter')
  assert.ok(await drawer.evaluate(el => el.matches(':modal') && el.contains(document.activeElement)))
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.waitForURL(origin + '/#status')
  await go('Trends', 'history')
  await trigger.tap()
  assert.equal(await drawer.locator('[aria-current="location"]').textContent(), 'Trends')
  await page.touchscreen.tap(355, 280)
  assert.ok(await drawer.isHidden())
  await go('Prices & CO₂', 'prices')
  await page.goBack()
  await page.waitForURL(origin + '/#history')
  await trigger.tap()
  await drawer.getByRole('link', { name: 'Back to top' }).tap()
  await page.waitForFunction(() => window.scrollY === 0)
  await page.goto(origin + mix + '#state-comparison=US,WA,OR')
  await go('State lookup', 'lookup-tab')
  await go('State comparison', 'compare-tab')
  assert.equal(new URL(page.url()).hash, '#state-comparison=US,WA,OR')
  assert.deepEqual(await page.locator('#share-table thead th').allTextContents(), ['Source', 'U.S.', 'WA', 'OR'])
  await page.goto(origin + prices + '?state=OH')
  await go('Appliance and EV costs', 'running-cost')
  await go('Map and bill calculator', 'calculator')
  assert.equal(await page.inputValue('#area'), 'OH')
  await page.goto(origin + '/washington-electricity/')
  await go('Get data', 'data')
  assert.ok(await page.locator('#data a[download]').isVisible())
  await page.setViewportSize({ width: 1024, height: 768 })
  await trigger.click()
  assert.ok(await drawer.locator('a[href="#data"]').isVisible())
  await drawer.getByRole('button', { name: 'Close sections' }).click()
  assert.ok(await trigger.evaluate(el => document.activeElement === el))
  assert.deepEqual(errors, [])
})
