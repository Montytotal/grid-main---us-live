const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInNewContext } = require('node:vm')

const source = readFileSync(join(__dirname, '../public/site-analytics.js'), 'utf8')
const sitemap = readFileSync(join(__dirname, '../public/sitemap.xml'), 'utf8')
const pages = Array.from(sitemap.matchAll(/<loc>https:\/\/uspowerdata\.com\/([^<]+)<\/loc>/g), m => m[1])

function page(initial = '', storageWorks = true, navigator = {}) {
  const storage = new Map(initial ? [['uspowerdata.analyticsConsent', initial]] : [])
  const head = { appended: [] }
  const footer = { children: [], append(...nodes) { this.children.push(...nodes) } }
  const document = {
    body: { classList: { contains: () => false } },
    head: { append(node) { head.appended.push(node) } },
    querySelector: selector => selector === 'footer' ? footer : null,
    createElement: tag => {
      const node = {
        tagName: tag.toUpperCase(), hidden: false, children: [], listeners: {},
        append(...children) { this.children.push(...children) },
        addEventListener(type, fn) { this.listeners[type] = fn },
        setAttribute() {}
      }
      return node
    }
  }
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    removeItem: key => storage.delete(key),
    setItem: (key, value) => {
      if (!storageWorks) throw new Error('blocked')
      storage.set(key, value)
    }
  }
  const events = {}
  const window = { dataLayer: [], navigator, addEventListener(type, fn) { events[type] = fn } }
  runInNewContext(source, {
    location: { origin: 'https://uspowerdata.com' },
    document, localStorage, window
  })
  const panel = footer.children[0]
  const controls = panel?.children.filter(node => node.tagName === 'BUTTON') ?? []
  const disabled = () => window['ga-disable-G-DDT6043DWS']
  const consent = () => window.dataLayer.filter(entry => entry[0] === 'consent').at(-1)?.[2].analytics_storage
  return { storage, head, footer, panel, allow: controls[0], deny: controls[1], disabled, consent, events }
}

test('all sitemap pages include the shared static analytics control', () => {
  assert.equal(pages.length, 27)
  for (const route of pages) {
    const html = readFileSync(join(__dirname, '../public', route, 'index.html'), 'utf8')
    assert.equal((html.match(/site-analytics\.js\?v=20261229-1/g) || []).length, 1, route)
  }
})

test('analytics stays off until Allow, and Decline withdraws it', () => {
  const first = page()
  assert.equal(first.head.appended.length, 0)
  assert.equal(first.disabled(), true)
  assert.equal(first.consent(), undefined)
  assert.match(first.panel.children.at(-1).textContent, /off until/)
  first.allow.listeners.click()
  assert.equal(first.storage.get('uspowerdata.analyticsConsent'), 'granted')
  assert.equal(first.head.appended.length, 1)
  assert.equal(first.head.appended[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-DDT6043DWS')

  const withdrawn = page('granted')
  assert.equal(withdrawn.head.appended.length, 1)
  assert.equal(withdrawn.disabled(), false)
  withdrawn.deny.listeners.click()
  assert.equal(withdrawn.disabled(), true)
  assert.equal(withdrawn.consent(), 'denied')
  assert.equal(withdrawn.storage.get('uspowerdata.analyticsConsent'), 'denied')
  assert.match(withdrawn.panel.children.at(-1).textContent, /disabled/)
  withdrawn.allow.listeners.click()
  assert.equal(withdrawn.disabled(), false)
  assert.equal(withdrawn.consent(), 'granted')
  assert.equal(withdrawn.head.appended.length, 1)
})

test('Decline and blocked storage keep analytics off', () => {
  const declined = page('denied')
  assert.equal(declined.head.appended.length, 0)
  assert.match(declined.panel.children.at(-1).textContent, /disabled/)

  const blocked = page('', false)
  blocked.allow.listeners.click()
  assert.equal(blocked.head.appended.length, 0)
  assert.match(blocked.panel.children.at(-1).textContent, /could not be saved/)

  const full = page('granted', false)
  full.deny.listeners.click()
  assert.equal(full.disabled(), true)
  assert.equal(full.consent(), 'denied')
  assert.equal(full.storage.size, 0)
})

test('browser privacy signals, cross-tab withdrawal and restored pages override a saved grant', () => {
  for (const signal of [{ globalPrivacyControl: true }, { doNotTrack: '1' }]) {
    const privatePage = page('granted', true, signal)
    assert.equal(privatePage.head.appended.length, 0)
    assert.equal(privatePage.allow.disabled, true)
  }
  for (const [event, key] of [['storage', 'uspowerdata.analyticsConsent'], ['storage', null], ['pageshow', null]]) {
    const other = page('granted')
    other.storage.clear()
    other.events[event]({ key })
    assert.equal(other.disabled(), true)
    assert.equal(other.consent(), 'denied')
  }
})
