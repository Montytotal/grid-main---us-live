// Static pages use explicit opt-in before loading Google Analytics.
// No analytics request, cookie or storage is created until the visitor chooses Allow.
(() => {
  if (location.origin !== 'https://uspowerdata.com' ||
      document.body.classList.contains('us-dashboard')) return

  const key = 'uspowerdata.analyticsConsent'
  const measurementId = 'G-DDT6043DWS'
  const footer = document.querySelector('footer')
  if (!footer) return
  let loaded = false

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
    } catch {
      // A full or blocked storage area should leave measurement off.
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
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId
    document.head.append(tag)
    window.gtag('js', new Date())
    window.gtag('config', measurementId)
  }

  const panel = document.createElement('details')
  panel.className = 'site-analytics-choice'
  const summary = document.createElement('summary')
  summary.textContent = 'Analytics choices'
  const copy = document.createElement('p')
  copy.textContent = 'Allow anonymous, aggregate visit measurement to help improve USPowerData. It stays off until you choose Allow and can be withdrawn here.'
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
    const choice = readChoice()
    status.textContent = choice === 'granted'
      ? 'Analytics is enabled on this browser.'
      : choice === 'denied'
        ? 'Analytics is disabled on this browser.'
        : 'Analytics is off until you choose.'
    if (choice === 'granted') loadAnalytics()
  }

  allow.addEventListener('click', () => {
    writeChoice('granted')
    render()
  })
  deny.addEventListener('click', () => {
    writeChoice('denied')
    render()
  })
  render()
})()
