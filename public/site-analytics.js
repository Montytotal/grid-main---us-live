// Static pages use explicit opt-in before loading Google Analytics.
// Remember the choice locally. Only an explicit grant can load the analytics tag.
(() => {
  if (location.origin !== 'https://uspowerdata.com' ||
      document.body.classList.contains('us-dashboard')) return

  const key = 'uspowerdata.analyticsConsent'
  const measurementId = 'G-DDT6043DWS'
  const footer = document.querySelector('footer')
  if (!footer) return
  let loaded = false
  let active = false
  let storageFailed = false

  function readChoice() {
    try {
      const value = localStorage.getItem(key)
      return value === 'granted' || value === 'denied' ? value : ''
    } catch {
      return ''
    }
  }

  function writeChoice(value) {
    try {
      localStorage.setItem(key, value)
      storageFailed = readChoice() !== value
    } catch {
      storageFailed = true
    }
    if (storageFailed) {
      // A failed refusal must not fall back to a previously saved grant.
      try { localStorage.removeItem(key) } catch { /* Storage is blocked. */ }
    }
  }

  function loadAnalytics() {
    if (loaded) return
    loaded = true
    window.dataLayer = window.dataLayer || []
    window.gtag = window.gtag || function gtag() {
      window.dataLayer.push(arguments)
    }
    window.gtag('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    })
    window.gtag('consent', 'update', { analytics_storage: 'granted' })
    const tag = document.createElement('script')
    tag.async = true
    tag.referrerPolicy = 'no-referrer'
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId
    document.head.append(tag)
    // Exclude state codes, comparison fragments, link parameters and referring paths.
    let referrer = ''
    try {
      const previous = new URL(document.referrer)
      if (['http:', 'https:'].includes(previous.protocol)) referrer = previous.origin + '/'
    } catch { /* No referring page. */ }
    window.gtag('js', new Date())
    window.gtag('config', measurementId, {
      page_location: location.origin + location.pathname,
      page_referrer: referrer,
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    })
  }

  const panel = document.createElement('details')
  panel.className = 'site-analytics-choice'
  const summary = document.createElement('summary')
  summary.textContent = 'Analytics choices'
  const copy = document.createElement('p')
  copy.textContent = 'Google Analytics can use cookies and receive page addresses and device details to measure visits to guides and tools. It stays off until you allow it. You can withdraw here. '
  const privacy = document.createElement('a')
  privacy.href = '/privacy/#analytics'
  privacy.textContent = 'How analytics works'
  copy.append(privacy)
  const allow = document.createElement('button')
  allow.type = 'button'
  allow.textContent = 'Allow analytics'
  const deny = document.createElement('button')
  deny.type = 'button'
  deny.textContent = 'Decline analytics'
  const status = document.createElement('p')
  status.className = 'site-analytics-status'
  status.setAttribute('role', 'status')
  panel.append(summary, copy, allow, deny, status)
  footer.append(panel)

  function render() {
    const signal = window.navigator?.globalPrivacyControl || window.navigator?.doNotTrack === '1' || window.doNotTrack === '1'
    const choice = readChoice()
    const enabled = !signal && !storageFailed && choice === 'granted'
    // Disable the tag before updating consent, including while its script is in flight.
    window['ga-disable-' + measurementId] = !enabled
    if (loaded && enabled !== active) {
      window.gtag('consent', 'update', { analytics_storage: enabled ? 'granted' : 'denied' })
    }
    active = enabled
    if (enabled) loadAnalytics()
    allow.disabled = Boolean(signal)
    if (storageFailed) status.textContent = 'Analytics is off on this page. Your choice could not be saved.'
    else if (signal) status.textContent = 'Analytics is off because of your browser’s privacy signal.'
    else if (enabled) status.textContent = 'Analytics is enabled for guides and tools.'
    else if (choice === 'denied') status.textContent = 'Analytics is disabled for guides and tools.'
    else status.textContent = 'Analytics is off until you choose.'
  }

  allow.addEventListener('click', () => {
    writeChoice('granted')
    render()
  })
  deny.addEventListener('click', () => {
    writeChoice('denied')
    render()
  })
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) render()
  })
  window.addEventListener('pageshow', render)
  render()
})()
