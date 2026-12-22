// Count deliberate dashboard selections only after an explicit analytics grant.
// No new tags, storage, or event queue for clicks made before consent.
(() => {
  if (location.origin !== 'https://uspowerdata.com' || !document.body.classList.contains('us-dashboard')) return

  const destinations = new Map([
    ['/us-electricity-generation/', ['guide', 'generation']],
    ['/us-electricity-demand/', ['guide', 'demand']],
    ['/us-cross-border-electricity-flow/', ['guide', 'electricity_trade']],
    ['/comed-hourly-pricing/', ['tool', 'comed_planner']]
  ])

  function reportSelection(event) {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return

    const link = event.target.closest?.('main a[href]')
    if (!link || link.origin !== location.origin || !destinations.has(link.pathname)) return

    try {
      // Read the current choice each time so withdrawal takes effect on this page.
      const fc = window.googlefc
      const status = fc.ConsentModePurposeStatusEnum
      const grant = status?.GRANTED ?? status?.CONSENT_MODE_PURPOSE_STATUS_GRANTED
      if (typeof grant !== 'number' || grant <= 0 ||
          fc.getGoogleConsentModeValues()?.analyticsStoragePurposeConsentStatus !== grant) return

      const [type, id] = destinations.get(link.pathname)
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
