<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\Data\UsLatestOperations;
use KateMorley\Grid\State\UsState;

class UsStatus {
  public const ZONES = [
    'Eastern' => 'America/New_York',
    'Central' => 'America/Chicago',
    'Mountain' => 'America/Denver',
    'Pacific' => 'America/Los_Angeles',
  ];

  public static function output(UsState $state): void {
    $balanceTime = (int)($state->view['equation']['timestamp'] ?? 0);
    $fuelMixTime = self::timestamp((string)($state->latest['time'] ?? ''));
    self::demandChange($state, $balanceTime);
?>
          <dl class="us-observations">
<?php if ($balanceTime > 0 && $balanceTime === $fuelMixTime) { ?>
<?php self::observation('National balance and generation by fuel', 'balance', $balanceTime, true); ?>
<?php } else { ?>
<?php self::observation('National balance', 'balance', $balanceTime); ?>
<?php self::observation('Generation by fuel', 'fuel-mix', $fuelMixTime); ?>
<?php } ?>
          </dl>
<?php
  }

  private static function demandChange(UsState $state, int $balanceTime): void {
    $demand = (float)($state->view['equation']['demand'] ?? 0);
    if ($balanceTime <= 0 || $demand <= 0 || !is_finite($demand)) {
      return;
    }

    // Match elapsed hours even across a clock change or a gap in EIA reports.
    foreach ($state->latest['operations']['history'] ?? [] as $point) {
      if (($point['timestamp'] ?? null) !== $balanceTime - 86400
          || !isset($point['demand'], $point['generation'], $point['net_imports'])) {
        continue;
      }
      $previous = (float)$point['demand'];
      if ($previous <= 0 || !is_finite($previous)) {
        return;
      }

      $percent = abs($demand - $previous) * 100 / $previous;
      $change = match (true) {
        $demand === $previous => 'was unchanged',
        $percent < 0.1 => 'changed by less than 0.1%',
        default => 'was ' . number_format($percent, 1) . '% ' . ($demand > $previous ? 'higher' : 'lower'),
      };
?>
          <p class="demand-change">Demand <strong><?= $change ?></strong> compared with 24 hours earlier (<?= number_format($previous, 1) ?> GW).</p>
<?php
      return;
    }
  }

  public static function timestamp(string $value): int {
    if ($value === '') {
      return 0;
    }

    $date = date_create_immutable($value, new \DateTimeZone('UTC'));

    return $date === false ? 0 : $date->getTimestamp();
  }

  private static function observation(string $label, string $key, int $time, bool $shared = false): void {
    $staleAt = $time + UsLatestOperations::MAX_OBSERVATION_AGE;
?>
            <div>
              <dt><?= $label ?></dt>
              <dd>
<?php if ($time > 0) { ?>
                <?= self::time($time, $key) ?>
<?php if ($shared) { // Both feeds still need their own machine-readable timestamp. ?>
                <time datetime="<?= gmdate('Y-m-d\TH:i:s\Z', $time) ?>" data-observation="fuel-mix" hidden></time>
<?php } ?>
                <span class="us-observation-status" data-stale-at="<?= $staleAt ?>"<?= time() < $staleAt ? ' hidden' : '' ?>>At least 3 days old</span>
<?php } else { ?>
                <span class="us-observation-status">Unavailable</span>
<?php } ?>
              </dd>
            </div>
<?php
  }

  public static function time(int $time, ?string $observation = null): string {
    $attribute = $observation === null
      ? ''
      : ' data-observation="' . htmlspecialchars($observation, ENT_QUOTES, 'UTF-8') . '"';
    $instant = new \DateTimeImmutable('@' . $time);
    $clocks = '';

    foreach (self::ZONES as $name => $id) {
      $local = $instant->setTimezone(new \DateTimeZone($id));
      $clocks .= '<span><span>' . $name . '</span> <strong>' . $local->format('g:i A T')
        . '</strong> ' . $local->format('M j, Y') . '</span>';
    }

    return '<time datetime="' . gmdate('Y-m-d\TH:i:s\Z', $time) . '"' . $attribute
      . ' class="us-clocks">' . $clocks . '</time>';
  }

  // Hourly charts use these same zones in the selector's order. The endpoints
  // can have different offsets, even within one six-hour average.
  public static function chartLabels(int $first, ?int $last = null, string $format = 'M j, Y g:i A T'): array {
    $labels = [];
    $start = new \DateTimeImmutable('@' . $first);
    $end = $last !== null && $last !== $first ? new \DateTimeImmutable('@' . $last) : null;

    foreach (self::ZONES as $id) {
      $zone = new \DateTimeZone($id);
      $labels[] = $start->setTimezone($zone)->format($format)
        . ($end ? ' – ' . $end->setTimezone($zone)->format($format) : '');
    }

    return $labels;
  }

  public static function chartTime(int $first, ?int $last = null, string $format = 'M j, Y g:i A T'): string {
    $labels = self::chartLabels($first, $last, $format);
    return '<span data-zone-times="' . htmlspecialchars(implode('|', $labels), ENT_QUOTES, 'UTF-8')
      . '">' . htmlspecialchars($labels[0], ENT_QUOTES, 'UTF-8') . '</span>';
  }
}
