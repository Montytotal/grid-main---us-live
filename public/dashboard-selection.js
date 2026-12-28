// Count deliberate dashboard selections only after an explicit analytics grant.
// No new tags, storage, or event queue for clicks made before consent.
(() => {
  if (location.origin !== 'https://uspowerdata.com' || !document.body.classList.contains('us-dashboard')) return
  const settings = document.getElementById('dashboard-privacy')
  if (!settings) return

  // Only exact public links. Never build a label from link text, input or URL data.
  const destinations = new Map([
    ['/us-electricity-generation/', ['guide', 'generation']],
    ['/us-electricity-demand/', ['guide', 'demand']],
    ['/us-cross-border-electricity-flow/', ['guide', 'electricity_trade']],
    ['/us-solar-electricity/', ['guide', 'solar']],
    ['/us-wind-electricity/', ['guide', 'wind']],
    ['/us-hydropower/', ['guide', 'hydropower']],
    ['/us-nuclear-electricity/', ['guide', 'nuclear']],
    ['/us-natural-gas-electricity/', ['guide', 'natural_gas']],
    ['/us-coal-electricity/', ['guide', 'coal']],
    ['/november-2026-electricity-report/', ['report', 'electricity_2026_11']],
    ['/methodology/', ['guide', 'methodology']],
    ['/methodology/#downloads', ['guide', 'download_guide']],
    ['/electricity-generation-by-state/', ['tool', 'state_mix']],
    ['/electricity-generation-by-state/#state-comparison', ['tool', 'state_comparison']],
    ['/electricity-prices-by-state/', ['tool', 'state_prices']],
    ['/electricity-prices-by-state/#calculator', ['tool', 'bill_calculator']],
    ['/comed-hourly-pricing/', ['tool', 'comed_planner']]
  ])

  // A regional tag default, an unconfigured purpose or an absent withdrawal
  // mechanism cannot authorise these events. Read the current choice on every click.
  function hasConsent() {
    try {
      const fc = window.googlefc
      const status = fc.ConsentModePurposeStatusEnum
      const grant = status?.CONSENT_MODE_PURPOSE_STATUS_GRANTED ?? status?.GRANTED
      return typeof fc.showRevocationMessage === 'function' &&
        Number.isInteger(grant) && grant > 0 &&
        fc.getGoogleConsentModeValues()?.analyticsStoragePurposeConsentStatus === grant
    } catch {
      return false
    }
  }

  function reportSelection(event) {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return

    const link = event.target.closest?.('main a[href], nav.site-pages a[href]')
    if (!link || link.origin !== location.origin || link.hasAttribute('download') ||
        link.search || link.username || link.password) return
    const destination = destinations.get(link.pathname + link.hash)
    if (!destination || settings.hidden || !settings.isConnected || !hasConsent()) return

    try {
      const [type, id] = destination
      window.gtag?.('event', 'select_content', {
        send_to: 'G-DDT6043DWS',
        content_type: type,
        content_id: id,
        page_location: location.origin + '/',
        page_referrer: ''
      })
    } catch {
      // Consent and analytics providers may be blocked. Leave navigation alone.
    }
  }

  function changeChoices() {
    // Stop immediately, even if the dialog is blocked or the old grant is cached.
    document.removeEventListener('click', reportSelection)
    try {
      window.googlefc.showRevocationMessage()
    } catch {
      const notice = document.getElementById('dashboard-privacy-status')
      notice.hidden = false
      notice.textContent = 'Link reporting is paused on this page. Google’s settings could not open. See Privacy & cookies for other options.'
    }
  }

  try {
    const fc = window.googlefc = window.googlefc || {}
    fc.callbackQueue = fc.callbackQueue || []
    fc.callbackQueue.push({
      CONSENT_MODE_DATA_READY() {
        if (!settings.hidden || !hasConsent()) return
        settings.addEventListener('click', changeChoices)
        settings.hidden = false
        document.addEventListener('click', reportSelection)
      }
    })
  } catch {
    // A blocked consent script must never prevent navigation.
  }
})()
