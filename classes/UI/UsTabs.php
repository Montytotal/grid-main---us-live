<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\State\UsLatestView;
use KateMorley\Grid\State\UsState;

class UsTabs {
  /**
   * Panel id, tab id, title, range seconds, time-axis step, time format,
   * generation averaging seconds, generation range, operations source,
   * operations interval and operations averaging seconds.
   */
  private const PERIODS = [
    ['tab-panel-day', 'tab-day', 'Past day', 86400, 6, 'g A', 0, 'live', 'hourly', 3600, 0],
    ['tab-panel-week', 'tab-week', 'Past week', 604800, 24, 'D', 21600, 'live', 'hourly', 3600, 21600],
    ['tab-panel-year', 'tab-year', 'Past year', 31536000, 168, 'j M', 86400, 'year', 'daily', 86400, 604800],
    ['tab-panel-all', 'tab-all', 'All time', null, 168, 'Y', 86400, 'all', 'daily', 86400, 2592000],
  ];

  private const SOURCE_META = [
    'gas' => ['class' => 'gas', 'label' => 'Gas'],
    'nuclear' => ['class' => 'nuclear', 'label' => 'Nuclear'],
    'wind' => ['class' => 'wind', 'label' => 'Wind'],
    'hydro' => ['class' => 'hydro', 'label' => 'Hydroelectric'],
    'solar' => ['class' => 'solar', 'label' => 'Solar'],
    'coal' => ['class' => 'coal', 'label' => 'Coal'],
    'biomass' => ['class' => 'biomass', 'label' => 'Biomass'],
    'oil' => ['class' => 'oil', 'label' => 'Oil'],
    'other' => ['class' => 'others', 'label' => 'Other'],
  ];

  private const SOURCE_ORDER = [
    'coal',
    'gas',
    'oil',
    'solar',
    'wind',
    'hydro',
    'nuclear',
    'biomass',
    'other'
  ];

  // Keep EIA-930 codes separate, including sources grouped as Other on the plot.
  private const HOURLY_FUELS = [
    'COL' => 'coal', 'NG' => 'gas', 'OIL' => 'oil', 'SUN' => 'solar',
    'WND' => 'wind', 'WAT' => 'hydro', 'NUC' => 'nuclear', 'GEO' => 'geothermal',
    'SNB' => 'solar_with_battery', 'WNB' => 'wind_with_battery',
    'OTH' => 'other', 'UNK' => 'unknown', 'BAT' => 'battery_storage',
    'PS' => 'pumped_storage', 'OES' => 'other_storage', 'UES' => 'unknown_storage',
  ];

  public static function output(UsState $state): void {
    $history = self::getHistory($state);
    $historicalHistory = self::getHistoricalHistory($state);
?>
      <section id="history" aria-labelledby="history-heading">
        <h2 id="history-heading" class="dashboard-section-title">Electricity history</h2>
        <div role="tablist" aria-label="Select a time period">
          <button type="button" id="tab-day" role="tab" aria-label="Past day" aria-controls="tab-panel-day" aria-selected="true" data-period="past-day" tabindex="0"><span>Past </span>day</button>
          <button type="button" id="tab-week" role="tab" aria-label="Past week" aria-controls="tab-panel-week" aria-selected="false" data-period="past-week" tabindex="-1"><span>Past </span>week</button>
          <button type="button" id="tab-year" role="tab" aria-label="Past year" aria-controls="tab-panel-year" aria-selected="false" data-period="past-year" tabindex="-1"><span>Past </span>year</button>
          <button type="button" id="tab-all" role="tab" aria-label="All time" aria-controls="tab-panel-all" aria-selected="false" data-period="all-time" tabindex="-1">All<span> time</span></button>
        </div>
        <label class="history-zone" hidden>
          Chart time zone
          <select id="history-zone">
<?php foreach (UsStatus::ZONES as $name => $zone) { ?>
            <option value="<?= $zone ?>"><?= $name ?></option>
<?php } ?>
          </select>
        </label>
        <p class="history-lede">
          Each series ends at its latest usable reading. Monthly fuel data can end earlier than daily grid data.
          Gaps show missing intervals. <a href="/methodology/#downloads">Download EIA-930 and EIA-923 data</a>
        </p>
<?php

    foreach (self::PERIODS as $period) {
      $series = self::periodSeries($history, $period[3]);

      self::outputPanel(
        $period[0],
        $period[1],
        $period[2],
        $state,
        $period[3],
        self::summarySeries($series, $historicalHistory, $period[7]),
        $period[4],
        $period[5],
        $period[6],
        $period[8],
        $period[9],
        $period[10]
      );
    }

?>
      </section>
<?php
  }

  private static function outputPanel(
    string  $id,
    string  $labelledBy,
    string  $title,
    UsState $state,
    ?int    $seconds,
    array   $summarySeries,
    int     $timeStep,
    string  $timeFormat,
    int     $averageSeconds,
    string  $operationSource,
    int     $operationInterval,
    int     $operationAverageSeconds
  ): void {
    $generationSeries = $summarySeries;
    $generationMap = self::averageGeneration($generationSeries);
    $generation = array_sum($generationMap);
    $hasGeneration = $generationSeries && $generation > 0;
    $sourceRows = self::getSourceRows($generationMap);
    $typeRows = UsLatestView::typeRows($generationMap);
    $balanceSeries = self::balanceSeries($state, $operationSource, $seconds);
    $equation = self::averageBalanceSummary($balanceSeries);
    $graphSeries = self::averageFuelSeries(
      $generationSeries,
      $averageSeconds
    );
    $operationSeries = self::averageOperationSeries(
      $balanceSeries,
      $operationAverageSeconds
    );
    $daily = $operationSource === 'daily';
    $operationDate = $daily ? 'j M Y' : null;
    $generationDate = $daily ? 'M Y' : null;
    $operationGap = max($operationInterval, $operationAverageSeconds);
    $generationGap = $daily ? 32 * 86400 : max(3600, $averageSeconds);
?>
        <div id="<?= $id ?>" role="tabpanel" aria-labelledby="<?= $labelledBy ?>" tabindex="0"<?= $labelledBy === 'tab-day' ? '' : ' hidden' ?>>
          <div class="us-history-overview">
<?php if ($hasGeneration) { ?>
            <div class="us-history-pie">
              <h3>Average generation mix</h3>
<?php UsPieChart::output($sourceRows, $typeRows, $generation); ?>
            </div>
<?php } ?>
            <div class="us-history-balance">
              <h3>Average grid balance</h3>
<?php UsEquation::output($state, $equation); ?>
<?php
  if ($balanceSeries) {
    self::outputOperationCoverage($balanceSeries, $operationInterval, $seconds);
  }
?>
            </div>
          </div>
          <div class="us-history-plots">
<?php if ($operationSeries) { ?>
            <div class="us-history-demand">
              <h3>Demand</h3>
<?php
    UsGraph::outputField(
      $operationSeries,
      'demand',
      'demand',
      'GW',
      $timeStep,
      $timeFormat,
      1,
      false,
      'Electricity demand',
      $operationDate,
      $operationGap
    );
    if (!$daily && $seconds !== null) {
      self::outputDemandRange($balanceSeries, $seconds, $operationAverageSeconds);
    }
?>
            </div>
<?php } ?>
            <div class="us-history-generation">
              <h3>Generation by fuel over time</h3>
<?php
  if ($hasGeneration) {
    UsGraph::outputSources($graphSeries, 'GW', $timeStep, $timeFormat, 2, $generationDate, $generationGap);
    self::outputGenerationCoverage($generationSeries, $daily);
    self::outputFuelDownload($state, $generationSeries, $seconds, $daily);
  } else {
    UsGraph::outputUnavailable('Generation history is unavailable for this period');
  }
?>
            </div>
<?php if ($operationSeries) { ?>
            <div class="us-history-flow">
              <h3>Net cross-border flow</h3>
<?php
    UsGraph::outputField(
      $operationSeries,
      'net_imports',
      'transfers',
      'GW',
      $timeStep,
      $timeFormat,
      1,
      true,
      'Net cross-border flow',
      $operationDate,
      $operationGap
    );
?>
              <p class="transfer-coverage">Above zero indicates net imports. Below zero indicates net exports.</p>
            </div>
<?php } ?>
          </div>
<?php if ($hasGeneration) { ?>
          <div class="us-history-sources">
            <div>
              <h3>Generation by type</h3>
<?php self::outputRows($typeRows, $generation, $title . ' generation by type'); ?>
            </div>
            <div>
              <h3>Generation by source</h3>
<?php self::outputRows($sourceRows, $generation, $title . ' generation by source'); ?>
            </div>
          </div>
<?php } ?>
        </div>
<?php
  }

  private static function getHistory(UsState $state): array {
    $history = $state->latest['history'] ?? [];

    if (!$history) {
      return self::latestSeries($state);
    }

    usort(
      $history,
      static fn ($a, $b) => ((int)$a['timestamp']) <=> ((int)$b['timestamp'])
    );

    return $history;
  }

  private static function latestSeries(UsState $state): array {
    $timestamp = UsStatus::timestamp((string)($state->latest['time'] ?? ''));

    if ($timestamp <= 0) {
      return [];
    }

    $generation = array_map(
      static fn ($value) => max(0.0, (float)$value),
      $state->latest['generation'] ?? []
    );

    return [[
      'time' => (string)($state->latest['time'] ?? ''),
      'timestamp' => $timestamp,
      'generation' => $generation,
      'total' => array_sum($generation),
    ]];
  }

  private static function balanceSeries(UsState $state, string $source, ?int $seconds): array {
    $complete = self::completeSeries(
      self::getOperationHistory($state, $source),
      ['demand', 'generation', 'net_imports']
    );
    return self::periodSeries($complete, $seconds);
  }

  /** Also publish the dashboard's inline weekly balance as a linkable file. */
  public static function historyDownloads(UsState $state): array {
    $files = self::dailyDownloads($state) + self::generationDownloads($state);
    $week = self::balanceSeries($state, 'hourly', 604800);
    if ($week) {
      $files['data/us48-eia930-balance-past-week.csv'] =
        self::balanceCsv($week, self::coverage($week, 3600, 604800), 3600);
    }
    return $files;
  }

  /** Build links from this run only. An older build may have had more files. */
  public static function downloadGuide(string $html, array $files): string {
    return preg_replace_callback(
      '~(<dd data-csv="([a-z0-9-]+\.csv)" data-label="([a-z0-9-]+)">).*?</dd>~s',
      static function (array $match) use ($files): string {
        [, $start, $name, $label] = $match;
        $csv = $files['data/' . $name] ?? '';
        if ($csv === '') {
          return $start . 'CSV unavailable</dd>';
        }
        // Each feed can end at a different hour, date or month.
        $rows = explode("\n", rtrim($csv));
        $end = explode(',', end($rows), 2)[0];
        $through = htmlspecialchars(str_replace(['T', ':00Z'], [' ', ' UTC'], $end), ENT_QUOTES);
        $version = hash('crc32b', $csv);
        return $start . '<small>Through ' . $through . '</small>'
          . '<a id="get-' . $label . '" aria-labelledby="get-' . $label . ' ' . $label . '"'
          . ' href="../data/' . $name . '?v=' . $version . '" download="' . $name . '">Download CSV</a></dd>';
      },
      $html
    );
  }

  /** Separate assets keep the daily history out of both dashboard HTML files. */
  public static function dailyDownloads(UsState $state): array {
    $files = [];
    foreach (self::PERIODS as $period) {
      [, , , $seconds, , , , , $source, $interval] = $period;
      if ($source !== 'daily') {
        continue;
      }
      $series = self::balanceSeries($state, $source, $seconds);
      if ($series) {
        $coverage = self::coverage($series, $interval, $seconds);
        $files[self::dailyPath($seconds)] = self::balanceCsv($series, $coverage, $interval);
      }
    }
    return $files;
  }

  private static function dailyPath(?int $seconds): string {
    return 'data/us48-eia930-' . ($seconds === null ? 'all-time' : 'past-year') . '.csv';
  }

  private static function getOperationHistory(
    UsState $state,
    string  $source
  ): array {
    $history = $source === 'daily'
      ? ($state->latest['historical_operations']['history'] ?? [])
      : ($state->latest['operations']['history'] ?? []);

    if (!is_array($history)) {
      return [];
    }

    $history = array_values(array_filter(
      $history,
      static fn ($point) => isset($point['timestamp'])
    ));

    usort(
      $history,
      static fn ($a, $b) => ((int)$a['timestamp']) <=> ((int)$b['timestamp'])
    );

    return $history;
  }

  private static function completeSeries(array $history, array $fields): array {
    return array_values(array_filter(
      $history,
      static function ($point) use ($fields): bool {
        if (!isset($point['timestamp'])) {
          return false;
        }

        foreach ($fields as $field) {
          if (!isset($point[$field])) {
            return false;
          }
        }

        return true;
      }
    ));
  }

  private static function averageBalanceSummary(array $series): array {
    $series = self::completeSeries(
      $series,
      ['demand', 'generation', 'net_imports']
    );

    if (!$series) {
      return [];
    }

    $sums = [
      'demand' => 0.0,
      'generation' => 0.0,
      'net_imports' => 0.0,
    ];

    foreach ($series as $point) {
      foreach ($sums as $field => $sum) {
        $sums[$field] += (float)$point[$field];
      }
    }

    $count = count($series);

    return array_map(
      static fn ($sum) => $sum / $count,
      $sums
    );
  }

  // Use the original hours even when the chart groups them into averages.
  private static function outputDemandRange(array $series, int $seconds, int $averageSeconds): void {
    if (!$series || count($series) !== intdiv($seconds, 3600)) {
      return;
    }

    $high = $low = $series[0];
    $first = (int)$series[0]['timestamp'];
    foreach ($series as $index => $hour) {
      $gw = $hour['demand'];
      if ((int)$hour['timestamp'] !== $first + 3600 * $index
          || !is_numeric($gw) || !is_finite((float)$gw) || $gw <= 0) {
        return;
      }
      if ($gw > $high['demand']) {
        $high = $hour;
      }
      if ($gw < $low['demand']) {
        $low = $hour;
      }
    }
?>
              <p class="demand-range">
<?php foreach (['Hourly peak' => $high, 'Hourly low' => $low] as $label => $hour) { ?>
                <span><strong><?= $label ?> <?= number_format($hour['demand'], 1) ?> GW</strong>
                  <?= UsStatus::chartTime((int)$hour['timestamp'], null, 'M j, g A T') ?></span>
<?php } ?>
<?php if ($averageSeconds > 3600) { ?>
                <small>Each chart point averages up to <?= intdiv($averageSeconds, 3600) ?> hours.</small>
<?php } ?>
              </p>
<?php
  }

  private static function outputOperationCoverage(
    array $series,
    int   $interval,
    ?int  $seconds
  ): void {
    $coverage = self::coverage($series, $interval, $seconds);
    $daily = $interval >= 86400;
?>
            <p class="operation-coverage">
              EIA-930 coverage: <?= number_format($coverage['reported']) ?> of <?= number_format($coverage['expected']) ?> <?= $daily ? 'days' : 'hours' ?>.
<?php if ($daily) { ?>
              <?= gmdate('j M Y', $coverage['first']) ?>&ndash;<?= gmdate('j M Y', $coverage['last']) ?>.
<?php } else { ?>
              <?= UsStatus::chartTime($coverage['first'], $coverage['last']) ?>.
<?php } ?>
            </p>
<?php
    if ($daily) {
      $id = $seconds === null ? 'all' : 'year';
      $path = self::dailyPath($seconds);
      $file = basename($path);
      $href = '/' . $path . '?v=' . $coverage['last'] . '-' . $coverage['reported'];
    } else {
      // Keep the smaller 24/168-hour snapshots embedded as before.
      $id = $coverage['expected'];
      $end = gmdate('Ymd\THi\Z', $coverage['last']);
      $file = "us48-eia930-balance-{$id}h-{$end}.csv";
      $href = 'data:text/csv;charset=utf-8;base64,' . base64_encode(self::balanceCsv($series, $coverage, $interval));
    }
?>
              <div class="balance-download">
<?php self::downloadLink($daily ? 'daily' : 'hourly', $file, $href, "balance-csv-$id"); ?>
                <p id="balance-csv-<?= $id ?>">
<?php if ($daily) { ?>
                  Lower 48 daily averages in GW. Dates follow Arizona time (UTC−7).
<?php } else { ?>
                  Lower 48 grid balance in GW by hour ending in UTC.
<?php } ?>
                  Negative net imports mean net exports.
<?php if ($coverage['reported'] < $coverage['expected']) { ?>
                  <?= $daily ? 'Days' : 'Hours' ?> without a complete balance have blank values.
<?php } ?>
                </p>
              </div>
<?php
  }

  private static function downloadLink(string $frequency, string $file, string $href, string $description): void {
?>
                <a class="dashboard-button" download="<?= $file ?>" href="<?= $href ?>"
                   aria-describedby="<?= $description ?>">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
                  </svg>
                  Download <?= $frequency ?> CSV
                </a>
<?php
  }

  private static function balanceCsv(array $series, array $coverage, int $interval): string {
    // Daily timestamps are calendar labels in EIA's Arizona reporting zone.
    // Use their original date, never convert midnight UTC to the previous day.
    $daily = $interval === 86400;
    $format = $daily ? 'Y-m-d' : 'Y-m-d\TH:i:s\Z';
    $csv = $daily
      ? "date_arizona,avg_demand_gw,avg_net_generation_gw,avg_net_imports_gw\r\n"
      : "hour_ending_utc,demand_gw,net_generation_gw,net_imports_gw\r\n";
    $points = array_column($series, null, 'timestamp');
    for ($time = $coverage['first']; $time <= $coverage['last']; $time += $interval) {
      $point = $points[$time] ?? null;
      $csv .= gmdate($format, $time) . ',';
      $csv .= $point === null ? ',,' : implode(',', [
        (float)$point['demand'],
        (float)$point['generation'],
        (float)$point['net_imports'] + 0.0, // Normalize negative zero after reversing EIA interchange.
      ]);
      $csv .= "\r\n";
    }
    return $csv;
  }

  public static function generationDownloads(UsState $state): array {
    $hours = self::getHistory($state);
    $months = self::getHistoricalHistory($state);
    $files = [];
    foreach (self::PERIODS as $period) {
      [, , , $seconds, , , , $range] = $period;
      $monthly = $range !== 'live';
      $series = $monthly
        ? self::summarySeries([], $months, $range)
        : self::periodSeries($hours, $seconds);
      $csv = self::fuelCsv($state, $series, $seconds, $monthly);
      if ($csv !== null) {
        $files[self::fuelPath($seconds, $monthly)] = $csv;
      }
    }
    return $files;
  }

  private static function fuelPath(?int $seconds, bool $monthly): string {
    if ($monthly) {
      return 'data/us-eia923-generation-' . ($seconds === null ? 'all-time' : 'past-year') . '.csv';
    }
    return 'data/us48-eia930-generation-' . ($seconds === 86400 ? 'past-day' : 'past-week') . '.csv';
  }

  private static function fuelCsv(UsState $state, array $series, ?int $seconds, bool $monthly): ?string {
    if ($monthly) {
      return self::monthlyCsv($series);
    }
    $energy = $state->latest['hourly_energy_mwh'] ?? [];
    if (!$series || !$energy) {
      return null;
    }

    // End at the chart's latest usable fuel hour, even if another feed is newer.
    $window = self::coverage($series, 3600, $seconds);
    $csv = 'hour_ending_utc,' . implode('_mwh,', self::HOURLY_FUELS) . "_mwh\r\n";
    $reported = false;
    for ($hour = $window['first']; $hour <= $window['last']; $hour += 3600) {
      $time = gmdate('Y-m-d\TH', $hour);
      $row = [$time . ':00:00Z'];
      foreach (array_keys(self::HOURLY_FUELS) as $code) {
        $value = $energy[$time][$code] ?? null;
        $row[] = $value ?? '';
        $reported = $reported || $value !== null;
      }
      $csv .= implode(',', $row) . "\r\n";
    }
    return $reported ? $csv : null;
  }

  private static function monthlyCsv(array $series): ?string {
    if (!array_filter(array_column($series, 'energy_gwh'))) {
      return null;
    }
    $csv = 'month,hours,' . implode('_gwh,', self::SOURCE_ORDER) . "_gwh\r\n";
    $points = array_column($series, 'energy_gwh', 'timestamp');
    $time = (int)$series[0]['timestamp'];
    $last = (int)$series[count($series) - 1]['timestamp'];
    // Month starts are UTC calendar labels. Include gaps and leap February.
    while ($time <= $last) {
      $hours = (int)gmdate('t', $time) * 24;
      $row = [gmdate('Y-m', $time), $hours];
      foreach (self::SOURCE_ORDER as $fuel) {
        $row[] = $points[$time][$fuel] ?? '';
      }
      $csv .= implode(',', $row) . "\r\n";
      $time += $hours * 3600;
    }
    return $csv;
  }

  private static function outputFuelDownload(UsState $state, array $series, ?int $seconds, bool $monthly): void {
    $csv = self::fuelCsv($state, $series, $seconds, $monthly);
    if ($csv === null) {
      return;
    }
    $path = self::fuelPath($seconds, $monthly);
    $id = $monthly
      ? ($seconds === null ? 'fuel-csv-all' : 'fuel-csv-year')
      : ($seconds === 86400 ? 'fuel-csv-day' : 'fuel-csv-week');
    // Revisions may leave the reporting window unchanged.
    $href = '/' . $path . '?v=' . hash('crc32b', $csv);
?>
              <div class="fuel-download">
<?php self::downloadLink($monthly ? 'monthly' : 'hourly fuel', basename($path), $href, $id); ?>
                <p id="<?= $id ?>">
<?php if ($monthly) { ?>
                  U.S. net generation by fuel in GWh. Divide by each month’s hours for average GW.
                  Hydro includes net pumped storage. Blanks mean missing or incomplete data.
<?php } else { ?>
                  Lower 48 net generation in MWh by hour ending in UTC. Blanks mean unavailable.
                  Negative battery values show charging. The chart groups sources and clips negative values at zero.
                  The fuel sum can differ from total net generation reported in the grid balance.
<?php if ($seconds === 604800) { ?>
                  The chart averages six-hour blocks.
<?php } ?>
<?php } ?>
                </p>
              </div>
<?php
  }

  private static function outputGenerationCoverage(array $series, bool $monthly): void {
    $first = (int)$series[0]['timestamp'];
    $last = (int)$series[count($series) - 1]['timestamp'];
?>
            <p class="operation-coverage">
<?php if ($monthly) { ?>
              EIA-923 monthly U.S. generation, <?= gmdate('M Y', $first) ?>&ndash;<?= gmdate('M Y', $last) ?>.
<?php } else { ?>
              EIA-930 hourly fuel mix, <?= UsStatus::chartTime($first, $last) ?>.
<?php } ?>
            </p>
<?php
  }

  private static function coverage(array $series, int $interval, ?int $seconds): array {
    $timestamps = array_values(array_unique(array_map(
      static fn ($point) => (int)$point['timestamp'],
      $series
    )));
    sort($timestamps);

    $first = min($timestamps);
    $last = max($timestamps);
    $expected = $seconds === null
      ? (int)floor(($last - $first) / $interval) + 1
      : (int)floor($seconds / $interval);

    return [
      'first' => $last - ($expected - 1) * $interval,
      'last' => $last,
      'expected' => $expected,
      'reported' => count($timestamps),
    ];
  }

  private static function getHistoricalHistory(UsState $state): array {
    $history = $state->latest['historical_generation']['history'] ?? [];

    if (!is_array($history)) {
      return [];
    }

    $history = array_values(array_filter(
      $history,
      static fn ($point) => isset($point['timestamp'], $point['generation'])
    ));

    usort(
      $history,
      static fn ($a, $b) => ((int)$a['timestamp']) <=> ((int)$b['timestamp'])
    );

    return $history;
  }

  private static function summarySeries(
    array  $liveSeries,
    array  $historicalSeries,
    string $range
  ): array {
    if ($range === 'live') {
      return $liveSeries;
    }

    if (!$historicalSeries) {
      return [];
    }

    if ($range === 'year') {
      return array_slice($historicalSeries, -12);
    }

    return $historicalSeries;
  }

  private static function averageFuelSeries(array $series, int $seconds): array {
    if ($seconds <= 0 || count($series) < 2) {
      return $series;
    }

    $buckets = [];

    foreach ($series as $point) {
      $timestamp = (int)($point['timestamp'] ?? 0);

      if ($timestamp <= 0) {
        continue;
      }

      $bucket = (int)(floor($timestamp / $seconds) * $seconds);

      if (!isset($buckets[$bucket])) {
        $buckets[$bucket] = [
          'timestamp' => $bucket,
          'first_timestamp' => $timestamp,
          'generation' => self::emptyGeneration(),
          'count' => 0,
        ];
      }

      foreach ($buckets[$bucket]['generation'] as $key => $value) {
        $buckets[$bucket]['generation'][$key] += max(
          0.0,
          (float)($point['generation'][$key] ?? 0)
        );
      }

      $buckets[$bucket]['last_timestamp'] = $timestamp;
      $buckets[$bucket]['count'] ++;
    }

    ksort($buckets);

    $averages = [];

    foreach ($buckets as $bucket) {
      $count = max(1, (int)$bucket['count']);

      foreach ($bucket['generation'] as $key => $value) {
        $bucket['generation'][$key] = $value / $count;
      }

      $bucket['total'] = array_sum($bucket['generation']);
      unset($bucket['count']);
      $averages[] = $bucket;
    }

    return $averages ?: $series;
  }

  private static function averageOperationSeries(
    array $series,
    int   $seconds
  ): array {
    if ($seconds <= 0 || count($series) < 2) {
      return $series;
    }

    $fields = [
      'demand',
      'generation',
      'net_imports',
      'interchange',
      'canada',
      'mexico',
    ];
    $buckets = [];

    foreach ($series as $point) {
      $timestamp = (int)($point['timestamp'] ?? 0);

      if ($timestamp <= 0) {
        continue;
      }

      $bucket = (int)(floor($timestamp / $seconds) * $seconds);

      if (!isset($buckets[$bucket])) {
        $buckets[$bucket] = [
          'timestamp' => $bucket,
          'first_timestamp' => $timestamp,
          'sums' => [],
          'counts' => [],
        ];
      }

      $buckets[$bucket]['last_timestamp'] = $timestamp;
      foreach ($fields as $field) {
        if (!isset($point[$field])) {
          continue;
        }

        $buckets[$bucket]['sums'][$field] =
          ($buckets[$bucket]['sums'][$field] ?? 0)
          + (float)$point[$field];
        $buckets[$bucket]['counts'][$field] =
          ($buckets[$bucket]['counts'][$field] ?? 0) + 1;
      }
    }

    ksort($buckets);

    $averages = [];

    foreach ($buckets as $bucket) {
      $point = [
        'timestamp' => (int)$bucket['timestamp'],
        'first_timestamp' => (int)$bucket['first_timestamp'],
        'last_timestamp' => (int)$bucket['last_timestamp'],
      ];

      foreach ($bucket['sums'] as $field => $sum) {
        $point[$field] = $sum / max(1, (int)$bucket['counts'][$field]);
      }

      if ($bucket['sums']) {
        $averages[] = $point;
      }
    }

    return $averages ?: $series;
  }

  private static function periodSeries(array $history, ?int $seconds): array {
    if (!$history || $seconds === null) {
      return $history;
    }

    $latest = max(array_map(
      static fn ($point) => (int)$point['timestamp'],
      $history
    ));
    $cutoff = $latest - $seconds;
    $series = array_values(array_filter(
      $history,
      static fn ($point) => (int)$point['timestamp'] > $cutoff
    ));

    return $series ?: $history;
  }

  private static function averageGeneration(array $series): array {
    $generation = self::emptyGeneration();
    $totalWeight = 0.0;

    foreach ($series as $point) {
      $weight = max(0.0, (float)($point['weight'] ?? 1));

      if ($weight <= 0) {
        continue;
      }

      foreach ($generation as $key => $value) {
        $generation[$key] += max(0.0, (float)(
          $point['generation'][$key] ?? 0
        )) * $weight;
      }

      $totalWeight += $weight;
    }

    $totalWeight = max(1.0, $totalWeight);

    foreach ($generation as $key => $value) {
      $generation[$key] = $value / $totalWeight;
    }

    return $generation;
  }

  private static function emptyGeneration(): array {
    return [
      'coal' => 0.0,
      'gas' => 0.0,
      'nuclear' => 0.0,
      'solar' => 0.0,
      'wind' => 0.0,
      'hydro' => 0.0,
      'oil' => 0.0,
      'biomass' => 0.0,
      'other' => 0.0,
    ];
  }

  private static function getSourceRows(array $generation): array {
    $rows = [];

    foreach (self::SOURCE_ORDER as $key) {
      $power = max(0.0, (float)($generation[$key] ?? 0));

      if ($power < 0.00001) {
        continue;
      }

      $rows[] = [
        'class' => self::SOURCE_META[$key]['class'] ?? 'others',
        'label' => self::SOURCE_META[$key]['label'] ?? ucfirst((string)$key),
        'power' => $power
      ];
    }

    return $rows;
  }

  private static function outputRows(
    array  $rows,
    float  $generation,
    string $caption
  ): void {
?>
            <table class="sources">
              <caption class="visually-hidden"><?= htmlspecialchars($caption, ENT_QUOTES, 'UTF-8') ?></caption>
              <thead><tr><td></td><th scope="col">Source</th><th scope="col">GW</th><th scope="col">Share</th></tr></thead>
              <tbody>
<?php

    foreach ($rows as $row) {
      echo '              <tr><td class="';
      echo htmlspecialchars($row['class'], ENT_QUOTES, 'UTF-8');
      echo '"></td><th scope="row">';
      echo htmlspecialchars($row['label'], ENT_QUOTES, 'UTF-8');
      echo '</th><td>';
      echo Value::formatPower((float)$row['power']);
      echo '</td><td>';
      echo Value::formatPercentage($generation > 0 ? ((float)$row['power'] / $generation) : 0);
      echo "</td></tr>\n";
    }

?>
              </tbody>
            </table>
<?php
  }
}
