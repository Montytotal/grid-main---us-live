<?php

declare(strict_types=1);

// Run with php tests/latest-balance.php. Uses synthetic hourly reports only.
use KateMorley\Grid\Data\UsLatestOperations;
use KateMorley\Grid\State\UsLatestView;

require __DIR__ . '/../classes/Data/UsNetFlow.php';
require __DIR__ . '/../classes/Data/UsLatestOperations.php';
require __DIR__ . '/../classes/State/UsLatestView.php';

date_default_timezone_set('UTC');

function check(bool $ok, string $message): void
{
    if (!$ok) {
        throw new RuntimeException($message);
    }
}

function national(string $time, int $demand, int $generation, int $flow): array
{
    return [
        ['time' => $time, 'type' => 'D', 'value' => $demand],
        ['time' => $time, 'type' => 'NG', 'value' => $generation],
        ['time' => $time, 'type' => 'TI', 'value' => $flow],
    ];
}

function borders(string $time): array
{
    return [
        ['time' => $time, 'neighbour' => 'canada', 'value' => 1500],
        ['time' => $time, 'neighbour' => 'mexico', 'value' => -500],
    ];
}

// Keep both complete hours inside the former three-day preference window.
$recent = gmdate('Y-m-d\TH', time() - 3600);
$earlier = gmdate('Y-m-d\TH', time() - 21 * 3600);
$partial = gmdate('Y-m-d\TH');
$rows = [
    ['time' => $partial, 'type' => 'D', 'value' => 510000],
    ...national($recent, 490000, 492000, 2000),
    ...national($earlier, 480000, 478000, -2000),
];

$ops = UsLatestOperations::buildFromRows($rows, borders($earlier));
$view = UsLatestView::build(['operations' => $ops]);
$balance = $view['equation'];
$country = $ops['latest']['country'];
check($balance['time'] === $recent, 'Delayed borders held back the complete balance');
check($balance['demand'] === 490.0 && $balance['generation'] === 492.0
    && $balance['net_imports'] === -2.0, 'Mixed hours or wrong flow sign');
check($country['time'] === $earlier && !$country['aligned_with_balance'], 'Wrong country hour');
check($country['national_net_imports'] === 2.0 && $country['reconciliation_difference'] === 1.0,
    'Country comparison used another hour');

$same = UsLatestOperations::buildFromRows(array_reverse($rows), borders($recent))['latest'];
check($same['country']['aligned_with_balance'] && $same['country']['reconciliation_difference'] === -3.0,
    'Same-hour comparison failed');

$one = UsLatestOperations::buildFromRows($rows, [borders($earlier)[0]])['latest'];
check(!$one['country']['both_countries'] && !$one['country']['aligned_with_balance']
    && $one['country']['reconciliation_difference'] === 0.5, 'Incorrect partial country report');

$unmatched = UsLatestOperations::buildFromRows($rows, borders($partial))['latest'];
check($unmatched['balance']['time'] === $recent && !$unmatched['country']['aligned_with_balance']
    && !isset($unmatched['country']['national_net_imports'])
    && !isset($unmatched['country']['reconciliation_difference']), 'Reconciled unrelated hours');

$zero = UsLatestOperations::buildFromRows(national($recent, 470000, 470000, 0))['latest'];
check($zero['balance']['net_imports'] === 0.0 && !$zero['country'], 'Lost zero flow or invented a country');

foreach ([0, 1, 2] as $missing) {
    $incomplete = national($recent, 470000, 470000, 0);
    unset($incomplete[$missing]);
    $result = UsLatestOperations::buildFromRows($incomplete, borders($recent))['latest'];
    check(!$result['balance'] && !$result['country']['aligned_with_balance'], 'Incomplete national balance');
}

echo "Passed latest-balance selection, signs, reconciliation and missing reports.\n";
require __DIR__ . '/region-recovery.php';
