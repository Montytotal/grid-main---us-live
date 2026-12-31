<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\Data\EiaCarbonIntensity;
use KateMorley\Grid\Data\EiaResidentialPrice;
use KateMorley\Grid\State\UsState;

class UsUI {
  public static function output(
    UsState $state,
    string $assetPath = '../'
  ): void {
    $sourceLabel = htmlspecialchars(
      (string)($state->latest['source']['label'] ?? 'EIA'),
      ENT_QUOTES,
      'UTF-8'
    );

    $path = htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8');
    $isCanonicalHome = $assetPath === './';

?>
<!DOCTYPE html>
<html lang="en-US">
  <head>
    <meta charset="utf-8">
    <title>U.S. Power Grid Data – Hourly Demand &amp; Generation | USPowerData</title>
    <meta
      name="description"
      content="Track hourly electricity demand in GW, generation by fuel and imports for the Lower 48. Download <?= $sourceLabel ?> data and compare state electricity prices."
    >
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="canonical" href="https://uspowerdata.com/">
    <meta property="og:type" content="website">
    <meta property="og:locale" content="en_US">
    <meta property="og:site_name" content="USPowerData">
    <meta property="og:title" content="U.S. Power Grid Data – Hourly Demand &amp; Generation | USPowerData">
    <meta
      property="og:description"
      content="Track hourly electricity demand in GW, generation by fuel and imports for the Lower 48. Download EIA data and compare state electricity prices."
    >
    <meta property="og:url" content="https://uspowerdata.com/">
    <meta property="og:image" content="https://uspowerdata.com/uspowerdata-logo.png">
    <meta property="og:image:width" content="1774">
    <meta property="og:image:height" content="887">
    <meta property="og:image:alt" content="USPowerData logo">
    <meta name="twitter:image:alt" content="USPowerData logo">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="U.S. Power Grid Data – Hourly Demand &amp; Generation | USPowerData">
    <meta name="twitter:description" content="Track hourly electricity demand, generation by fuel and imports for the Lower 48.">
    <meta name="twitter:image" content="https://uspowerdata.com/uspowerdata-logo.png">
<?php if ($isCanonicalHome) { ?>
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "USPowerData",
        "alternateName": "US Power Data",
        "url": "https://uspowerdata.com/",
        "description": "U.S. Lower 48 electricity data covering reported generation by source, demand, fuel mix, net cross-border flow and historical trends.",
        "inLanguage": "en-US"
      }
    </script>
<?php } ?>
    <link
      rel="stylesheet"
      href="<?= $path ?>grid.css?<?= filemtime(__DIR__ . '/../../public/grid.css') ?>"
      type="text/css"
    >
    <link rel="stylesheet" href="<?= $path ?>dashboard.css?<?= filemtime(__DIR__ . '/../../public/dashboard.css') ?>">
    <link rel="icon" href="<?= $path ?>favicon.png" type="image/png">
    <link rel="icon" href="<?= $path ?>favicon.svg?<?= floor(time() / 300) ?>" type="image/svg+xml">
    <script
      src="<?= $path ?>grid.js?<?= filemtime(__DIR__ . '/../../public/grid.js') ?>"
      defer
    ></script>
    <script
      src="<?= $path ?>dashboard-selection.js?<?= filemtime(__DIR__ . '/../../public/dashboard-selection.js') ?>"
      defer
    ></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}

      gtag('consent', 'default', {
        'analytics_storage': 'granted'
      });

      gtag('consent', 'default', {
        'ad_storage': 'denied',
        'ad_user_data': 'denied',
        'ad_personalization': 'denied',
        'analytics_storage': 'denied',
        'wait_for_update': 500,
        'region': [
          'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
          'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
          'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO',
          'GB', 'CH'
        ]
      });
    </script>
<?php UsAds::outputHeadScript(); ?>
    <!-- Google tag (gtag.js) -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-DDT6043DWS"></script>
    <script>
      gtag('js', new Date());
      gtag('config', 'G-DDT6043DWS');
    </script>
  </head>
  <body class="us-grid us-dashboard">
    <a class="dashboard-skip" href="#main-content">Skip to dashboard</a>
<?php UsNavigation::output($assetPath, '', [
  'status' => 'Demand and balance',
  'latest' => 'Fuel mix',
  'storage' => 'Battery storage',
  'transfers' => 'Cross-border flow',
  'ercot' => 'Texas grid (ERCOT)',
  'history' => 'Trends',
  'prices' => 'Prices & CO₂',
  'explore' => 'Tools and guides',
  'transition' => 'Understanding the grid',
  'about' => 'About the data',
]); ?>
    <div class="us-site-layout">
      <main id="main-content">
        <div class="dashboard-intro">
          <h1>U.S. power grid data</h1>
          <p>Hourly electricity data for the Lower 48. EIA usually reports demand first and generation the next day.</p>
        </div>

        <section id="status" aria-label="Electricity demand and grid balance">
<?php UsStatus::output($state); ?>
          <div class="grid-tools">
            <a href="<?= $path ?>us-electricity-demand/">U.S. electricity use</a>
            <a href="<?= $path ?>electricity-generation-by-state/#state-comparison">Compare state mixes</a>
            <a href="<?= $path ?>electricity-prices-by-state/#calculator">Estimate my bill</a>
            <a href="<?= $path ?>methodology/#downloads">Download EIA data (CSV)</a>
          </div>
        </section>

<?php UsAds::outputSlot('top'); ?>
<?php UsLatestSection::output($state); ?>
<?php UsErcot::output($state->latest['ercot'] ?? [], $path); ?>
<?php UsTabs::output($state); ?>
<?php self::outputPrices($state, $assetPath); ?>
<?php UsGuides::output($assetPath); ?>
<?php UsAds::outputSlot('mid'); ?>
      <div class="columns dashboard-explainers">
<?php UsTransition::output(); ?>
<?php UsAbout::output($state); ?>
      </div>

      </main>

<?php if (UsAds::hasSlot('left')) { ?>
      <aside class="us-ad-rail us-ad-rail-left" aria-label="Advertisement">
<?php UsAds::outputSlot('left'); ?>
      </aside>
<?php } ?>

<?php if (UsAds::hasSlot('right')) { ?>
      <aside class="us-ad-rail us-ad-rail-right" aria-label="Advertisement">
<?php UsAds::outputSlot('right'); ?>
      </aside>
<?php } ?>
    </div>

    <footer id="us-footer">
      <div>
        <p>&copy; 2026 USPowerData. Independent analysis of U.S. Energy Information Administration (EIA) data. EIA does not endorse this site. <a href="<?= $path ?>methodology/#data-use">Data credits and reuse</a></p>
        <nav aria-label="Footer">
          <a href="#latest">Latest generation</a>
          <a href="#history">Historical trends</a>
          <a href="<?= $path ?>about/">About USPowerData</a>
          <a href="<?= $path ?>methodology/">Methodology</a>
          <a href="<?= $path ?>contact/">Contact</a>
          <a href="<?= $path ?>terms/">Terms</a>
          <a href="<?= $path ?>privacy/">Privacy &amp; cookies</a>
        </nav>
        <button id="dashboard-privacy" type="button" hidden>Change privacy choices</button>
        <p id="dashboard-privacy-status" role="status" hidden></p>
      </div>
    </footer>

    <dialog>
      <h2>Chart details</h2>
      <form method="dialog"><button aria-label="Close chart details"><svg viewBox="0 0 30 30" aria-hidden="true"><path d="M6,6 24,24"/><path d="M6,24 24,6"/></svg></button></form>
      <div></div>
    </dialog>
  </body>
</html>
<?php
  }

  private static function outputPrices(UsState $state, string $assetPath): void {
    $data = $state->latest['retail_price'] ?? null;
    $carbon = $state->latest['carbon_intensity'] ?? null;
    $path = htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8');
?>
        <section id="prices" aria-labelledby="dashboard-prices-heading">
          <h2 id="dashboard-prices-heading" class="dashboard-section-title">Electricity prices and emissions</h2>
          <div class="dashboard-price-grid">
            <div class="dashboard-retail-price">
              <h3>U.S. residential average</h3>
<?php if ($data !== null) {
      $month = new \DateTimeImmutable($data['period'] . '-01', new \DateTimeZone('UTC'));
      $change = $data['year_change'];
?>
              <p class="dashboard-price-value"><?= number_format($data['price'], 2) ?><span>¢/kWh</span></p>
              <p class="dashboard-price-period"><time datetime="<?= $month->format('Y-m') ?>"><?= $month->format('F Y') ?></time><?php if ($change !== null) { ?> · <?= abs($change) < 0.05 ? 'Flat' : sprintf('%+.1f%%', $change) ?> year over year<?php } ?></p>
<?php } else { ?>
              <p class="dashboard-price-period">The latest monthly figure is unavailable.</p>
<?php } ?>
              <p>Monthly U.S. residential rate from the <a href="<?= EiaResidentialPrice::SOURCE_URL ?>">EIA price table</a>.</p>
              <p>Compare 2025 <a href="<?= $path ?>electricity-prices-by-state/">rates per kWh</a> and <a href="<?= $path ?>average-electric-bill-by-state/">average electric bills by state</a>.</p>
            </div>
            <div id="carbon-intensity" class="dashboard-carbon-intensity">
              <h3>U.S. grid carbon intensity</h3>
<?php if ($carbon !== null) { ?>
              <p class="dashboard-price-value"><?= number_format($carbon['grams_per_kwh']) ?><span>g CO₂/kWh</span></p>
              <p class="dashboard-price-period"><time datetime="<?= $carbon['year'] ?>"><?= $carbon['year'] ?></time> annual generation average</p>
<?php } else { ?>
              <p class="dashboard-price-period">The latest annual figure is unavailable.</p>
<?php } ?>
              <p>EIA estimates the annual average CO₂ emitted per unit of electricity generated nationwide. <a href="<?= EiaCarbonIntensity::SOURCE_URL ?>">See the EIA emissions data</a>.</p>
            </div>
            <div class="dashboard-comed-link">
              <h3>ComEd Hourly Pricing</h3>
              <p>Compare hours for EV charging or appliances using ComEd’s hourly prices in northern Illinois.</p>
              <a class="dashboard-button" href="<?= $path ?>comed-hourly-pricing/">Open the ComEd planner</a>
            </div>
          </div>
        </section>
<?php
  }
}
