const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { runInNewContext } = require('node:vm')
const path = require('node:path')

const source = readFileSync(path.join(__dirname, '../public/dashboard-selection.js'), 'utf8')
const origin = 'https://uspowerdata.com'

function dashboard(site = origin, isDashboard = true, withSettings = true) {
  const listeners = new Set()
  const events = []
  let openSettings
  const settings = {
    hidden: true, isConnected: true,
    addEventListener(type, fn) {
      assert.equal(type, 'click')
      openSettings = fn
    }
  }
  const notice = { hidden: true }
  const fc = {
    callbackQueue: [],
    ConsentModePurposeStatusEnum: { GRANTED: 1 },
    showRevocationMessage() {},
    getGoogleConsentModeValues: () => ({ analyticsStoragePurposeConsentStatus: 1 })
  }
  const window = { googlefc: fc, gtag: (...args) => events.push(args) }
  const navigator = {}
  const document = {
    body: { classList: { contains: name => isDashboard && name === 'us-dashboard' } },
    getElementById: id => id === 'dashboard-privacy' ? (withSettings ? settings : null) : notice,
    addEventListener(type, fn) {
      assert.equal(type, 'click')
      listeners.add(fn)
    },
    removeEventListener(type, fn) {
      assert.equal(type, 'click')
      listeners.delete(fn)
    }
  }
  runInNewContext(source, { window, navigator, document, location: { origin: site } })
  const ready = () => fc.callbackQueue.forEach(callback => callback.CONSENT_MODE_DATA_READY())
  function click(href = '/us-electricity-demand/', overrides = {}, download = false) {
    const link = new URL(href, site)
    link.hasAttribute = name => name === 'download' && download
    const target = { closest: selector => selector === 'main a[href], nav.site-pages a[href]' ? link : null }
    for (const listener of listeners) listener({ isTrusted: true, button: 0, target, ...overrides })
  }
  return { window, navigator, fc, click, ready, events, settings, notice, change: () => openSettings() }
}

test('each allowed destination sends one event with only fixed fields', () => {
  const d = dashboard()
  d.click()
  d.ready()
  d.ready()
  for (const [url, type, id] of [
    ['/us-electricity-demand/', 'guide', 'demand'],
    ['/us-electricity-generation/', 'guide', 'generation'],
    ['/us-cross-border-electricity-flow/', 'guide', 'electricity_trade'],
    ['/comed-hourly-pricing/', 'tool', 'comed_planner'],
    ['/electricity-generation-by-state/', 'tool', 'state_mix'],
    ['/electricity-generation-by-state/#state-comparison', 'tool', 'state_comparison'],
    ['/electricity-prices-by-state/', 'tool', 'state_prices'],
    ['/electricity-prices-by-state/#calculator', 'tool', 'bill_calculator'],
    ['/us-solar-electricity/', 'guide', 'solar'],
    ['/us-wind-electricity/', 'guide', 'wind'],
    ['/us-hydropower/', 'guide', 'hydropower'],
    ['/us-nuclear-electricity/', 'guide', 'nuclear'],
    ['/us-natural-gas-electricity/', 'guide', 'natural_gas'],
    ['/us-coal-electricity/', 'guide', 'coal'],
    ['/november-2026-electricity-report/', 'report', 'electricity_2026_11'],
    ['/methodology/', 'guide', 'methodology'],
    ['/methodology/#downloads', 'guide', 'download_guide']
  ]) {
    d.click(url)
    assert.deepEqual(JSON.parse(JSON.stringify(d.events)), [
      ['event', 'select_content', { send_to: 'G-DDT6043DWS', content_type: type, content_id: id,
        page_location: origin + '/', page_referrer: '' }]
    ])
    d.events.length = 0
  }
})

test('an explicit current analytics grant is required, including after withdrawal', () => {
  const d = dashboard()
  d.ready()
  for (const value of [0, 2, 3, 4, undefined, null, true, '1']) {
    d.fc.getGoogleConsentModeValues = () => ({ analyticsStoragePurposeConsentStatus: value })
    d.click('/electricity-prices-by-state/#calculator')
  }
  assert.equal(d.events.length, 0)
  d.fc.ConsentModePurposeStatusEnum = { CONSENT_MODE_PURPOSE_STATUS_GRANTED: 1 }
  d.fc.getGoogleConsentModeValues = () => ({ analyticsStoragePurposeConsentStatus: 1 })
  d.click('/us-wind-electricity/')
  d.fc.getGoogleConsentModeValues = () => ({ analyticsStoragePurposeConsentStatus: 2 })
  d.click('/us-wind-electricity/')
  assert.equal(d.events.length, 1)
})

test('a regional tag default or ad consent cannot enable selections, even after reload', () => {
  for (const value of [0, 2, 3, 4, undefined, null, true, '1']) {
    const d = dashboard()
    d.window.dataLayer = [['consent', 'default', { analytics_storage: 'granted' }]]
    d.fc.getGoogleConsentModeValues = () => ({
      adStoragePurposeConsentStatus: 1, analyticsStoragePurposeConsentStatus: value
    })
    d.ready()
    d.click('/electricity-generation-by-state/#state-comparison')
    assert.ok(d.settings.hidden)
    assert.equal(d.events.length, 0)
  }
})

test('missing or removed privacy controls stop selection reporting', () => {
  const d = dashboard(origin, true, false)
  d.ready()
  d.click()
  assert.equal(d.events.length, 0)
  const noProvider = dashboard()
  delete noProvider.fc.showRevocationMessage
  noProvider.ready()
  noProvider.click()
  assert.ok(noProvider.settings.hidden)
  assert.equal(noProvider.events.length, 0)
  const active = dashboard()
  active.ready()
  active.settings.isConnected = false
  active.click()
  active.settings.isConnected = true
  delete active.fc.showRevocationMessage
  active.click()
  assert.equal(active.events.length, 0)
})

test('opening settings stops reporting immediately, including if Google is blocked', () => {
  for (const blocked of [false, true]) {
    const d = dashboard()
    let calls = 0
    d.fc.showRevocationMessage = () => {
      calls++
      d.click()
      if (blocked) throw new Error('blocked')
    }
    d.ready()
    assert.equal(d.settings.hidden, false)
    d.click()
    d.change()
    d.ready()
    d.click('/electricity-prices-by-state/')
    assert.equal(calls, 1)
    assert.equal(d.events.length, 1)
    assert.equal(d.notice.hidden, !blocked)
    if (blocked) assert.match(d.notice.textContent, /paused on this page/)
  }
})

test('missing, incomplete and blocked providers leave links alone', () => {
  const d = dashboard()
  d.ready()
  d.fc.getGoogleConsentModeValues = () => { throw new Error('blocked') }
  d.click()
  d.fc.getGoogleConsentModeValues = () => ({})
  delete d.fc.ConsentModePurposeStatusEnum
  d.click()
  delete d.window.googlefc
  d.click()
  assert.equal(d.events.length, 0)
  const noTag = dashboard()
  noTag.ready()
  delete noTag.window.gtag
  noTag.click()
  noTag.window.gtag = () => { throw new Error('blocked') }
  noTag.click()
  assert.equal(noTag.events.length, 0)
})

test('privacy signals, cancelled and synthetic clicks, and unrelated links are ignored', () => {
  const d = dashboard()
  d.ready()
  d.navigator.globalPrivacyControl = true
  d.click()
  d.navigator.globalPrivacyControl = false
  d.navigator.doNotTrack = '1'
  d.click()
  d.navigator.doNotTrack = '0'
  d.window.doNotTrack = '1'
  d.click('/us-wind-electricity/')
  d.window.doNotTrack = '0'
  for (const override of [{ button: 1 }, { defaultPrevented: true }, { isTrusted: false }, { target: {} }]) {
    d.click(undefined, override)
  }
  d.click('https://example.com/us-electricity-demand/')
  d.click('#history')
  assert.equal(d.events.length, 0)
})

test('downloads, private links and unrecognised fragments never produce events', () => {
  const d = dashboard()
  d.ready()
  d.click('/methodology/#downloads', {}, true)
  for (const href of [
    '/privacy/', '/', '/california-electricity/', '/data/hourly.csv',
    '/electricity-prices-by-state/?state=CA#calculator',
    '/electricity-generation-by-state/#state-comparison=US,TX',
    '/electricity-generation-by-state/#lookup',
    '/comed-hourly-pricing/?private=omit#ignore',
    '/methodology/#other', '/us-wind-electricity/?q=private',
    'https://reader@uspowerdata.com/us-electricity-demand/'
  ]) d.click(href)
  assert.equal(d.events.length, 0)
})

test('other sites and non-dashboard pages stay inactive', () => {
  for (const d of [dashboard('https://example.com'), dashboard(origin, false)]) {
    d.ready()
    d.click()
    assert.equal(d.fc.callbackQueue.length, 0)
    assert.equal(d.events.length, 0)
  }
})
