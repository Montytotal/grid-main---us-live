<?php

declare(strict_types=1);

namespace KateMorley\Grid\UI;

use KateMorley\Grid\Data\ErcotFuelMix;

final class UsErcot
{
    private const SOURCE = 'https://www.ercot.com/gridmktinfo/dashboards/fuelmix';

    public static function output(array $snapshot, string $path): void
    {
        $now = $snapshot['current'] ?? null;
        $prior = $snapshot['previous'] ?? null;
?>
        <section id="ercot" aria-labelledby="ercot-title">
          <h2 id="ercot-title" class="dashboard-section-title">Texas grid snapshot · ERCOT</h2>
<?php if (!$now) { ?>
          <p>No recent complete reading. <a href="<?= self::SOURCE ?>">Check ERCOT’s fuel mix</a> for the region covering most of Texas.</p>
<?php } else {
    $staleAt = $now['time'] + ErcotFuelMix::MAX_AGE;
    $both = $now['mw']['Wind'] + $now['mw']['Solar'];
    $storage = $now['storage'];
    $sources = $now['mw'];
    arsort($sources, SORT_NUMERIC);
?>
          <p>ERCOT serves most of Texas. We take a snapshot at each site update. <a href="<?= self::SOURCE ?>">ERCOT’s five-minute data</a> may be newer.</p>
          <?= UsStatus::time($now['time']) ?>
          <span class="us-observation-status" data-stale-at="<?= $staleAt ?>"<?= time() < $staleAt ? ' hidden' : '' ?>>This snapshot is at least 90 minutes old.</span>
          <div class="ercot-stats">
            <div>Wind and solar together
              <strong><?= self::power($both) ?></strong>
<?php if ($prior) {
    $delta = $both - ($prior['mw']['Wind'] + $prior['mw']['Solar']);
?>
              <span><?= abs($delta) < 5 ? 'Within 5 MW of' : self::power(abs($delta)) . ($delta > 0 ? ' above' : ' below') ?> an hour earlier</span>
<?php } ?>
            </div>
            <div>Battery storage
              <strong><?= self::power(abs($storage)) ?></strong>
              <span><?= $storage < 0 ? 'Net charging from the grid' : ($storage > 0 ? 'Net discharge to the grid' : 'No net flow') ?></span>
            </div>
          </div>
          <details id="ercot-sources" class="read-more">
            <summary><?= $prior ? 'Compare output by source with an hour earlier' : 'See output by source' ?></summary>
            <table>
              <caption>Megawatts, rounded to the nearest MW</caption>
              <thead><tr><th scope="col">Source</th><th scope="col">Snapshot</th><?php if ($prior) { ?><th scope="col">1 h earlier</th><?php } ?></tr></thead>
              <tbody>
<?php foreach ($sources as $name => $value) { ?>
                <tr>
                  <th scope="row"><?= $name ?><span aria-hidden="true" style="width:<?= round(100 * max(0, $value) / max($sources), 2) ?>%"></span></th>
                  <td><?= number_format($value) ?></td>
<?php if ($prior) { ?>
                  <td><?= number_format($prior['mw'][$name]) ?></td>
<?php } ?>
                </tr>
<?php } ?>
              </tbody>
              <tfoot><tr><th scope="row">Net storage</th><td><?= number_format($storage) ?></td><?php if ($prior) { ?><td><?= number_format($prior['storage']) ?></td><?php } ?></tr></tfoot>
            </table>
            <p>Negative storage means charging. <a href="<?= $path ?>methodology/#ercot-method">How we compare readings</a> · <a href="<?= $path ?>texas-electricity/#mix">Annual statewide mix</a></p>
          </details>
<?php } ?>
        </section>
<?php
    }

    private static function power(float $mw): string
    {
        return abs($mw) < 1000
            ? (abs($mw) > 0 && abs($mw) < 0.5 ? ($mw < 0 ? '−' : '') . '&lt;1' : number_format($mw)) . ' MW'
            : number_format($mw / 1000, 2) . ' GW';
    }
}
