// Count deliberate dashboard selections only after an explicit analytics grant.
// No new tags, storage, or event queue for clicks made before consent.
(() => {
  if (location.origin !== 'https://uspowerdata.com' || !document.body.classList.contains('us-dashboard')) return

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

  function reportSelection(event) {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return

    const link = event.target.closest?.('main a[href], nav.site-pages a[href]')
    if (!link || link.origin !== location.origin || link.hasAttribute('download') ||
        link.search || link.username || link.password) return
    const destination = destinations.get(link.pathname + link.hash)
    if (!destination) return

    try {
      // Read the current choice each time so withdrawal takes effect on this page.
      const fc = window.googlefc
      const status = fc.ConsentModePurposeStatusEnum
      const grant = status?.CONSENT_MODE_PURPOSE_STATUS_GRANTED ?? status?.GRANTED
      if (!Number.isInteger(grant) || grant <= 0 ||
          fc.getGoogleConsentModeValues()?.analyticsStoragePurposeConsentStatus !== grant) return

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

  const fc = window.googlefc = window.googlefc || {}
  fc.callbackQueue = fc.callbackQueue || []
  fc.callbackQueue.push({
    CONSENT_MODE_DATA_READY() {
      document.addEventListener('click', reportSelection)
    }
  })
})()
