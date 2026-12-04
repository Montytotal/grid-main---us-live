<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\Data\UsLatestOperations;
use KateMorley\Grid\State\UsState;

class UsStatus {
  public static function output(UsState $state): void {
    $balanceTime = (int)($state->view['equation']['timestamp'] ?? 0);
    $fuelMixTime = self::timestamp((string)($state->latest['time'] ?? ''));
?>
          <dl class="us-observations">
<?php self::observation('National balance', 'balance', $balanceTime); ?>
<?php self::observation('Generation by fuel', 'fuel-mix', $fuelMixTime); ?>
          </dl>
<?php
  }

  public static function timestamp(string $value): int {
    if ($value === '') {
      return 0;
    }

    $date = date_create_immutable($value, new \DateTimeZone('UTC'));

    return $date === false ? 0 : $date->getTimestamp();
  }

  private static function observation(string $label, string $key, int $time): void {
    $staleAt = $time + UsLatestOperations::MAX_OBSERVATION_AGE;
?>
            <div>
              <dt><?= $label ?></dt>
              <dd>
<?php if ($time > 0) { ?>
                <?= self::time($time, $key) ?>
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

    return (
      '<time datetime="'
      . gmdate('Y-m-d\TH:i:s\Z', $time)
      . '"'
      . $attribute
      . '>'
      . gmdate('j M Y, ', $time)
      . gmdate('g:i', $time)
      . '<abbr>'
      . gmdate('a', $time)
      . ' UTC'
      . '</abbr></time>'
    );
  }
}
