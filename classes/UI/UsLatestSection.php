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
      <div id="latest">
        <section id="generation">
          <h2>Latest reported fuel mix</h2>
          <div class="pie-chart-container">
<?php if ($generation > 0) { ?>
            <?php UsPieChart::output($sourceRows, $typeRows, $generation); ?>
<?php } else { ?>
            <p>Generation by fuel is unavailable.</p>
<?php } ?>
          </div>
          <div class="generation-notes">
            <p>The total and percentages come from the displayed fuel categories at the generation-by-fuel observation time. The grid balance above uses a separate EIA net generation series.</p>
            <p>Other includes geothermal, EIA&rsquo;s Other category and unmapped fuel types. Fuel rows appear when the source reports a positive value.</p>
          </div>
        </section>

        <section id="fossils">
          <h2>Fossil fuels<?= self::formatShare($typeRows, 'fossils', $generation) ?></h2>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['coal', 'gas', 'oil']), $generation, 'Fossil fuel generation'); ?>
        </section>

        <section id="renewables">
          <h2>Renewables<?= self::formatShare($typeRows, 'renewables', $generation) ?></h2>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['solar', 'wind', 'hydro', 'biomass']), $generation, 'Renewable electricity generation'); ?>
        </section>

        <section id="nuclear">
          <h2>Nuclear<?= self::formatShare($typeRows, 'nuclear', $generation) ?></h2>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['nuclear']), $generation, 'Nuclear electricity generation'); ?>
        </section>

        <section id="others">
          <h2>Other sources<?= self::formatShare($typeRows, 'others', $generation) ?></h2>
<?php self::outputRows(self::getRowsByClasses($sourceRows, ['others']), $generation, 'Other electricity generation sources'); ?>
        </section>

        <section id="transfers">
          <h2>US48 net flow and country reports</h2>
<?php
    $transferData = self::getTransferData($state);

    if ($transferData['rows']) {
      self::outputTransferRows($transferData['rows']);
      self::outputTransferContext($transferData);
    } else {
      echo '          <p>Country interchange reports are unavailable.</p>' . "\n";
    }
?>
        </section>

      </div>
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
            Reported hour <?= UsStatus::time($timestamp) ?>.
            <?= $bothCountries ? '' : 'One country report is unavailable.' ?>
<?php if ($hasHeadlineBalance && !$alignedWithBalance) { ?>
            The headline balance refers to a separate reporting hour.
<?php } ?>
          </p>
          <details class="us-transfer-notes">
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
