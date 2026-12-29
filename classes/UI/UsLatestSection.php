<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\State\UsLatestView;
use KateMorley\Grid\State\UsState;

class UsLatestSection {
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

  public static function output(UsState $state): void {
    $generation = (float)($state->view['summary']['generation'] ?? 0);

    $typeRows = UsLatestView::typeRows($state->latest['generation'] ?? []);
    $sourceRows = self::getSourceRows($state);

    if ($generation <= 0) {
      $generation = array_sum(array_map(
        fn ($row) => (float)$row['power'],
        $sourceRows
      ));
    }
?>
      <section id="latest" aria-labelledby="latest-title">
        <h2 id="latest-title" class="dashboard-section-title">Electricity generation mix</h2>
        <div class="dashboard-mix">
        <section id="generation" aria-labelledby="generation-title">
          <h3 id="generation-title">Latest reported fuel mix</h3>
<?php if ($generation > 0) { ?>
          <div class="pie-chart-container">
            <?php UsPieChart::output($sourceRows, $typeRows, $generation); ?>
          </div>
          <div class="generation-notes">
            <p>Shares use the sum of these reported fuel categories. The grid balance uses a separate EIA series.</p>
          </div>
<?php } else { ?>
          <p>Generation by fuel is unavailable.</p>
<?php } ?>
        </section>

<?php if ($generation > 0) { ?>
        <div class="dashboard-fuels">
        <section id="fossils">
          <h3>Fossil fuels<?= self::formatShare($typeRows, 'fossils', $generation) ?></h3>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['coal', 'gas', 'oil']), $generation, 'Fossil fuel generation'); ?>
        </section>

        <section id="renewables">
          <h3>Renewables<?= self::formatShare($typeRows, 'renewables', $generation) ?></h3>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['solar', 'wind', 'hydro', 'biomass']), $generation, 'Renewable electricity generation'); ?>
        </section>

        <section id="nuclear">
          <h3>Nuclear<?= self::formatShare($typeRows, 'nuclear', $generation) ?></h3>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['nuclear']), $generation, 'Nuclear electricity generation'); ?>
        </section>

        <section id="others">
          <h3>Other sources<?= self::formatShare($typeRows, 'others', $generation) ?></h3>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['others']), $generation, 'Other electricity generation sources'); ?>
        </section>
        </div>
<?php } ?>
        </div>

        <div class="dashboard-flow">
<?php self::outputStorage($state); ?>
        <section id="transfers">
          <h3>Cross-border electricity flow</h3>
<?php
    $transferData = self::getTransferData($state);

    if ($transferData['rows']) {
      self::outputTransferRows($transferData['rows']);
      self::outputTransferContext($transferData);
    } else {
      echo '          <p class="us-balance-note">No Canada/Mexico report is available for the latest matched hour. EIA publishes direct interchange reports later than the national balance; missing reports are left blank rather than treated as zero. <a href="/us-cross-border-electricity-flow/">Read the annual cross-border report</a>.</p>' . "\n";
    }
?>
        </section>
        </div>
      </section>
<?php
  }

  private static function outputStorage(UsState $state): void {
    $value = $state->latest['battery_storage'] ?? null;
    $timestamp = UsStatus::timestamp((string)($state->latest['time'] ?? ''));
    $readings = [];

    foreach ($state->latest['history'] ?? [] as $point) {
      $hour = (int)($point['timestamp'] ?? 0);
      $reading = $point['battery_storage'] ?? null;

      if ($hour > $timestamp - 86400 && $hour <= $timestamp && is_numeric($reading)) {
        $readings[$hour] = (float)$reading;
      }
    }
?>
        <section id="storage">
          <h3>Battery storage</h3>
<?php if (is_numeric($value) && $timestamp > 0) { ?>
          <p class="us-storage-reading"><?= $value > 0 ? '+' : '' ?><?= Value::formatPower((float)$value) ?> <abbr>GW</abbr></p>
          <p class="us-storage-note"><?= $value > 0 ? 'Net discharging' : ($value < 0 ? 'Net charging' : 'No net battery flow') ?> during the fuel-mix hour</p>
          <?= UsStatus::time($timestamp) ?>

<?php } else { ?>
          <p class="us-storage-note">EIA has no battery reading for this fuel-mix hour.</p>
<?php } ?>
          <p class="us-storage-note">EIA-930 battery flow, shown separately from generation by fuel.</p>
<?php if (count($readings) >= 18) { ?>
          <p class="us-storage-note">
            EIA reported <?= count($readings) ?> of the last 24 hours. Peak charging was <?= Value::formatPower(max(0.0, -min($readings))) ?> GW and peak discharging was <?= Value::formatPower(max(0.0, max($readings))) ?> GW.
          </p>
<?php } ?>
        </section>
<?php
  }

  private static function getSourceRows(UsState $state): array {
    $meta = [
      'gas' => [
        'class' => 'gas',
        'label' => 'Gas'
      ],
      'nuclear' => [
        'class' => 'nuclear',
        'label' => 'Nuclear'
      ],
      'wind' => [
        'class' => 'wind',
        'label' => 'Wind'
      ],
      'hydro' => [
        'class' => 'hydro',
        'label' => 'Hydroelectric'
      ],
      'solar' => [
        'class' => 'solar',
        'label' => 'Solar'
      ],
      'coal' => [
        'class' => 'coal',
        'label' => 'Coal'
      ],
      'biomass' => [
        'class' => 'biomass',
        'label' => 'Biomass'
      ],
      'oil' => [
        'class' => 'oil',
        'label' => 'Oil'
      ],
      'other' => [
        'class' => 'others',
        'label' => 'Other'
      ]
    ];

    $rows = [];

    $generation = $state->latest['generation'] ?? [];

    foreach (self::SOURCE_ORDER as $key) {
      $power = max(0.0, (float)($generation[$key] ?? 0));

      if ($power < 0.00001) {
        continue;
      }

      $rows[] = [
        'class' => $meta[$key]['class'] ?? 'others',
        'label' => $meta[$key]['label'] ?? ucfirst((string)$key),
        'power' => $power
      ];
    }

    return $rows;
  }

  private static function getRowsByClasses(array $rows, array $classes): array {
    return array_values(array_filter(
      $rows,
      fn ($row) => in_array($row['class'], $classes, true)
    ));
  }

  private static function formatShare(array $rows, string $class, float $generation): string {
    foreach ($rows as $row) {
      if ($row['class'] === $class) {
        return ' <span class="us-generation-share">' . self::formatGenerationPercentage($row['power'], $generation) . '%</span>';
      }
    }

    return '';
  }

  private static function outputRows(
    array  $rows,
    float  $generation,
    string $caption
  ): void {
    if (!$rows) {
      echo '          <p class="us-balance-note">No positive values in this snapshot.</p>' . "\n";
      return;
    }
?>
          <table class="sources">
            <caption class="visually-hidden"><?= htmlspecialchars($caption, ENT_QUOTES, 'UTF-8') ?></caption>
            <thead><tr><td></td><th scope="col">Source</th><th scope="col">GW</th><th scope="col">Share</th></tr></thead>
            <tbody>
<?php

    foreach ($rows as $row) {
      echo '            <tr><td class="';
      echo htmlspecialchars($row['class'], ENT_QUOTES, 'UTF-8');
      echo '"></td><th scope="row">';
      echo htmlspecialchars($row['label'], ENT_QUOTES, 'UTF-8');
      echo '</th><td>';

      echo Value::formatPower((float)$row['power']);
      echo '</td><td>';
      echo self::formatGenerationPercentage((float)$row['power'], $generation);
      echo "</td></tr>\n";
    }

?>
            </tbody>
          </table>
<?php
  }

  private static function getTransferData(UsState $state): array {
    $snapshot = $state->latest['operations']['latest']['country'] ?? [];
    $values = is_array($snapshot['values'] ?? null)
      ? $snapshot['values']
      : [];
    $rows = [];

    foreach ([
      'canada' => ['class' => 'canada', 'label' => 'Canada'],
      'mexico' => ['class' => 'mexico', 'label' => 'Mexico'],
    ] as $field => $meta) {
      if (!isset($values[$field])) {
        continue;
      }

      $rows[] = [
        'class' => $meta['class'],
        'label' => $meta['label'],
        'power' => (float)$values[$field],
      ];
    }

    if (isset($snapshot['reconciliation_difference'])) {
      $rows[] = [
        'class' => 'transfers',
        'label' => ($snapshot['both_countries'] ?? false)
          ? 'Reporting / reconciliation difference'
          : 'Unallocated / reporting difference',
        'power' => (float)$snapshot['reconciliation_difference'],
      ];
    }

    if (isset($snapshot['national_net_imports'])) {
      $rows[] = [
        'class' => 'transfers',
        'label' => 'US48 reported net flow',
        'power' => (float)$snapshot['national_net_imports'],
        'is_total' => true,
      ];
    }

    return [
      'rows' => $rows,
      'timestamp' => (int)($snapshot['timestamp'] ?? 0),
      'both_countries' => (bool)($snapshot['both_countries'] ?? false),
      'national_same_hour' => isset($snapshot['national_net_imports']),
      'aligned_with_balance' => (bool)($snapshot['aligned_with_balance'] ?? false),
      'has_headline_balance' => (int)($state->view['equation']['timestamp'] ?? 0) > 0,
    ];
  }

  private static function outputTransferRows(array $rows): void {
?>
          <table class="sources transfer-table">
            <caption class="visually-hidden">Timestamp-aligned US48 net flow and reported country components</caption>
            <thead><tr><td></td><th scope="col">Report</th><th scope="col">GW</th><th scope="col">Direction</th></tr></thead>
            <tbody>
<?php

    foreach ($rows as $row) {
      $power = (float)$row['power'];

      echo '            <tr';
      echo !empty($row['is_total']) ? ' class="transfer-total"' : '';
      echo '><td class="';
      echo htmlspecialchars($row['class'], ENT_QUOTES, 'UTF-8');
      echo '"></td><th scope="row">';
      echo htmlspecialchars($row['label'], ENT_QUOTES, 'UTF-8');
      echo '</th><td>';
      echo Value::formatPower(abs($power));
      echo '</td><td>';
      echo abs($power) < 0.00001
        ? 'no net flow'
        : ($power > 0 ? 'import' : 'export');
      echo "</td></tr>\n";
    }

?>
            </tbody>
          </table>
<?php
  }

  private static function outputTransferContext(array $transferData): void {
    $timestamp = (int)($transferData['timestamp'] ?? 0);

    if ($timestamp <= 0) {
      return;
    }

    $bothCountries = (bool)($transferData['both_countries'] ?? false);
    $nationalSameHour = (bool)($transferData['national_same_hour'] ?? false);
    $alignedWithBalance = (bool)($transferData['aligned_with_balance'] ?? false);
    $hasHeadlineBalance = (bool)$transferData['has_headline_balance'];
?>
          <p class="transfer-reporting-time">
            Reported hour
            <?= UsStatus::time($timestamp) ?>
            <?= $bothCountries ? '' : 'One country report is unavailable.' ?>
<?php if ($hasHeadlineBalance && !$alignedWithBalance) { ?>
            The headline balance refers to a separate reporting hour.
<?php } ?>
          </p>
          <details id="country-notes" class="us-transfer-notes read-more">
            <summary>How to read the country reports</summary>
            <p>
              EIA reports national net interchange and direct flows with Canada and Mexico separately. Revisions, different reporting schedules, and missing submissions can leave a difference between the two series.
<?php if ($nationalSameHour) { ?>
              The national total above covers this hour. The reporting difference is that total minus the sum of the available country reports.
<?php } ?>
            </p>
          </details>
<?php
  }

  private static function formatGenerationPercentage(float $value, float $generation): string {
    if ($generation <= 0) {
      return Value::formatPercentage(0);
    }

    return Value::formatPercentage($value / $generation);
  }
}
