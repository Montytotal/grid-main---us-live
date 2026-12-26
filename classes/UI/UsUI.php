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

    $isCanonicalHome = $assetPath === './';

?>
<!DOCTYPE html>
<html lang="en-US">
  <head>
    <meta charset="utf-8">
    <title>USPowerData | U.S. Electricity Grid, Generation &amp; Demand Data</title>
    <meta
      name="description"
      content="Explore reported U.S. Lower 48 electricity demand, generation by fuel and cross-border power flows using <?= $sourceLabel ?> data."
    >
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="canonical" href="https://uspowerdata.com/">
    <meta property="og:type" content="website">
    <meta property="og:locale" content="en_US">
    <meta property="og:site_name" content="USPowerData">
    <meta property="og:title" content="U.S. Electricity Grid, Generation &amp; Demand Data | USPowerData">
    <meta
      property="og:description"
      content="Explore reported U.S. Lower 48 electricity demand, generation by fuel and cross-border power flows using EIA data."
    >
    <meta property="og:url" content="https://uspowerdata.com/">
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
      href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>grid.css?<?= filemtime(__DIR__ . '/../../public/grid.css') ?>"
      type="text/css"
    >
    <link rel="stylesheet" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>dashboard.css?<?= filemtime(__DIR__ . '/../../public/dashboard.css') ?>">
    <link rel="icon" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>favicon.png" type="image/png">
    <link rel="icon" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>favicon.svg?<?= floor(time() / 300) ?>" type="image/svg+xml">
    <script
      src="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>grid.js?<?= filemtime(__DIR__ . '/../../public/grid.js') ?>"
      defer
    ></script>
    <script
      src="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>dashboard-selection.js?<?= filemtime(__DIR__ . '/../../public/dashboard-selection.js') ?>"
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
    <link rel="stylesheet" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>ev/calculator.css?v=20261226">
    <script defer src="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>ev/calculator.js?v=20261226"></script>
  </head>
  <body class="us-grid us-dashboard">
    <a class="dashboard-skip" href="#main-content">Skip to dashboard</a>
    <header aria-label="Site">
      <nav class="dashboard-nav" aria-label="Primary">
        <a
          class="dashboard-brand us-brand"
          href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>"
          aria-label="USPowerData home"
        >
          <img
            class="us-brand-mark"
            src="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>uspowerdata-mark.webp"
            width="192"
            height="128"
            alt=""
          >
          <span>USPower<span class="us-brand-accent">Data</span></span>
        </a>
        <div class="dashboard-nav-links">
          <a class="nav-fuel" href="#latest">Fuel mix</a>
          <a class="nav-mix" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>electricity-generation-by-state/">State mix</a>
          <a class="nav-rates" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>electricity-prices-by-state/">State prices</a>
          <a class="nav-trends" href="#history">Trends</a>
          <a class="nav-prices" href="#prices">Prices &amp; CO₂</a>
          <a class="nav-book" href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>methodology/">Methodology</a>
        </div>
      </nav>
    </header>
    <div class="us-site-layout">
      <main id="main-content">
        <div class="dashboard-intro">
          <h1>U.S. electricity grid</h1>
          <p>See how the Lower 48 generates and uses electricity. EIA grid readings typically arrive one to two days after the reporting hour.</p>
        </div>

        <section id="status" aria-labelledby="dashboard-balance-heading">
          <h2 id="dashboard-balance-heading">Latest grid balance</h2>
<?php UsEquation::output($state); ?>
<?php UsStatus::output($state); ?>
        </section>

<?php UsAds::outputSlot('top'); ?>
<?php UsLatestSection::output($state); ?>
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
        <p>&copy; 2026 USPowerData. Independent website using third-party energy data.</p>
        <nav aria-label="Footer">
          <a href="#latest">Latest generation</a>
          <a href="#history">Historical trends</a>
          <a href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>about/">About USPowerData</a>
          <a href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>methodology/">Methodology</a>
          <a href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>contact/">Contact</a>
          <a href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>terms/">Terms</a>
          <a href="<?= htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8') ?>privacy/">Privacy &amp; cookies</a>
        </nav>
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
              <p>EIA publishes a monthly average based on residential retail sales across the United States. <a href="<?= EiaResidentialPrice::SOURCE_URL ?>">See the EIA price table</a>.</p>
              <p><a href="<?= $path ?>electricity-prices-by-state/">Compare 2025 residential prices by state</a></p>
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
