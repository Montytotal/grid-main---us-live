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

test('centred headers, touch targets and optional notes on every published page', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' })
  t.after(() => browser.close())
  const html = new Map([...pages, '/us/'].map(path => [path,
    ['/', '/us/'].includes(path)
      ? execFileSync('php', [join(__dirname, 'reporting-times.php'), '--page', path])
      : readFileSync(join(root, path, 'index.html'))
  ]))
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({ javaScriptEnabled, hasTouch: true, reducedMotion: 'reduce' })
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
        const nav = page.locator('header nav')
        for (const [name, dest] of [['State mix', mix], ['State prices', prices]]) {
          const link = nav.getByRole('link', { name, exact: true })
          assert.equal(await link.evaluate(a => a.pathname), dest)
          assert.equal(await link.getAttribute('aria-current'), path === dest ? 'page' : null)
        }
        const widths = javaScriptEnabled
          ? [320, 360, 390, 540, 659, 660, 719, 720, 768, 860, 959, 960, 1024, 1366]
          : [320, 1280]
        for (const width of widths) {
          await page.setViewportSize({ width, height: 820 })
          const result = await nav.evaluate(n => {
            const links = [...n.querySelectorAll('a')]
            const bounds = links.map(a => a.getBoundingClientRect())
            const rows = new Map()
            const issues = []
            const centred = r => Math.abs(r.left + r.right - document.documentElement.clientWidth) < 2
            if (!centred(bounds[0])) issues.push('logo alignment')
            for (const [i, r] of bounds.entries()) {
              const a = links[i]
              if (r.left < 0 || r.right > innerWidth || r.height < 44 || r.top < 0 || r.bottom > 235 ||
                a.scrollWidth > a.clientWidth + 1 || !a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
                issues.push(a.innerText)
              }
              if (!i) continue
              if (r.height > 50) issues.push('wrapped ' + a.innerText)
              if (!rows.has(r.y)) rows.set(r.y, [])
              rows.get(r.y).push(r)
            }
            for (const row of rows.values()) {
              if (!centred({ left: row[0].left, right: row.at(-1).right })) issues.push('row alignment')
            }
            return { issues, rows: Array.from(rows.values(), row => row.length) }
          })
          const expected = dashboard ? (width < 720 ? [3, 3] : [6]) : (width < 660 ? [2, 2] : [4])
          assert.deepEqual(result, { issues: [], rows: expected }, path + ' at ' + width + ' ' + JSON.stringify(result))
        }
        await page.setViewportSize({ width: 320, height: 760 })
        await nav.locator('.us-brand').focus()
        for (const link of await nav.locator('div a').all()) {
          await page.keyboard.press('Tab')
          assert.ok(await link.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'), path)
        }
        const notes = page.locator('details.read-more')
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
            await page.keyboard.press('Tab')
            assert.ok(await select.evaluate(el => {
              const box = el.getBoundingClientRect()
              const panel = el.closest('details').getBoundingClientRect()
              return el === document.activeElement && box.left - panel.left >= 10 && panel.right - box.right >= 10
            }))
            await page.keyboard.press('Shift+Tab')
          }
          await button.press('Space')
          assert.equal(await panel.getAttribute('open'), null)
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
