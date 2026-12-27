<?php

declare(strict_types=1);

// Run with php tests/reporting-times.php. --page emits a local browser fixture.
use KateMorley\Grid\Data\UsStateMap;
use KateMorley\Grid\State\Datum;
use KateMorley\Grid\State\UsLatestView;
use KateMorley\Grid\State\UsState;
use KateMorley\Grid\UI\UsStatus;
use KateMorley\Grid\UI\UsTabs;
use KateMorley\Grid\UI\UsUI;

spl_autoload_register(static function (string $class): void {
    $path = str_replace('\\', '/', substr($class, strlen('KateMorley\\Grid\\')));
    require __DIR__ . '/../classes/' . $path . '.php';
});
date_default_timezone_set('UTC');

function check(bool $condition, string $message): void {
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function sample(int $hour): UsState {
    $fuel = ['wind' => 58, 'gas' => 200, 'coal' => 77, 'hydro' => 48, 'nuclear' => 97];
    $balance = ['demand' => 482, 'generation' => 480, 'net_imports' => 2];
    $latest = [
        'time' => gmdate('Y-m-d\TH', $hour),
        'generation' => $fuel,
        'battery_storage' => -2.0,
        'operations' => ['latest' => [
            'balance' => ['timestamp' => $hour] + $balance,
            'country' => ['timestamp' => $hour - 3600, 'values' => ['canada' => 2]],
        ]],
    ];
    for ($i = 167; $i >= 0; --$i) {
        $time = ['timestamp' => $hour - $i * 3600];
        $latest['history'][] = $time + ['generation' => $fuel];
        $latest['operations']['history'][] = $time + $balance;
    }
    for ($i = 11; $i >= 0; --$i) {
        $time = ['timestamp' => strtotime("2026-01-01 -$i months")];
        $latest['historical_generation']['history'][] = $time + ['generation' => $fuel];
        $latest['historical_operations']['history'][] = $time + $balance;
    }
    $map = UsStateMap::build($latest);
    return new UsState($latest, $map, UsLatestView::build($latest, $map), new Datum($map, true));
}

function statusHtml(UsState $state): string {
    ob_start();
    UsStatus::output($state);
    return ob_get_clean();
}

if (($argv[1] ?? '') === '--page') {
    UsUI::output(sample(strtotime('2026-11-01T06:00:00Z')), ($argv[2] ?? '') === '/us/' ? '../' : './');
    exit;
}

$winter = strtotime('2026-01-01T06:00:00Z');
$summer = strtotime('2026-07-01T05:00:00Z');
check(UsStatus::chartLabels($winter) === [
    'Jan 1, 2026 1:00 AM EST', 'Jan 1, 2026 12:00 AM CST',
    'Dec 31, 2025 11:00 PM MST', 'Dec 31, 2025 10:00 PM PST',
], 'New Year crosses a date and year boundary');
check(UsStatus::chartLabels($summer) === [
    'Jul 1, 2026 1:00 AM EDT', 'Jul 1, 2026 12:00 AM CDT',
    'Jun 30, 2026 11:00 PM MDT', 'Jun 30, 2026 10:00 PM PDT',
], 'Summer time or date is incorrect');
foreach (['E', 'C', 'M', 'P'] as $i => $zone) {
    $spring = strtotime('2026-03-08T06:00:00Z') + 3600 * $i;
    $fall = strtotime('2026-11-01T05:00:00Z') + 3600 * $i;
    check(UsStatus::chartLabels($spring, $spring + 3600)[$i] ===
        "Mar 8, 2026 1:00 AM {$zone}ST – Mar 8, 2026 3:00 AM {$zone}DT", "Spring gap in $zone");
    check(UsStatus::chartLabels($fall, $fall + 3600)[$i] ===
        "Nov 1, 2026 1:00 AM {$zone}DT – Nov 1, 2026 1:00 AM {$zone}ST", "Repeated hour in $zone");
}

$state = sample($winter);
$html = statusHtml($state);
check(substr_count($html, 'class="us-clocks"') === 1, 'Duplicate clocks for a shared hour');
foreach (['balance', 'fuel-mix'] as $feed) {
    check(substr_count($html, 'datetime="2026-01-01T06:00:00Z" data-observation="' . $feed . '"') === 1,
        "Lost UTC marker for $feed");
}
check(str_contains($html, 'data-stale-at="' . ($winter + 72 * 3600) . '"'), 'Wrong age threshold');
$state->latest['time'] = '2026-07-01T05';
$html = statusHtml($state);
check(substr_count($html, 'class="us-clocks"') === 2 && substr_count($html, 'data-stale-at=') === 2
    && str_contains($html, '10:00 PM PST</strong> Dec 31, 2025')
    && str_contains($html, '10:00 PM PDT</strong> Jun 30, 2026'), 'Different hours merged or mislabelled');
$state->latest['time'] = '';
$html = statusHtml($state);
check(str_contains($html, 'Unavailable') && !str_contains($html, 'data-observation="fuel-mix"'),
    'Missing time displayed as an observation');
echo "Passed four local calendars, both DST transitions, distinct, shared and missing readings.\n";

// Export the same complete hours as the balance card. The newest partial
// report must not shift the window, and an incomplete hour is not zero.
function balanceDownloads(UsState $state): array {
    ob_start();
    UsTabs::output($state);
    $html = ob_get_clean();
    preg_match_all('/href="data:text\/csv;charset=utf-8;base64,([^"]+)"/', $html, $matches);
    return array_map(static fn ($data) => explode("\r\n", rtrim(base64_decode($data, true))), $matches[1]);
}

$state = sample($winter);
$state->latest['operations']['history'] = [
    ['timestamp' => $winter + 3600, 'demand' => 500],
    ['timestamp' => $winter, 'demand' => 480.125, 'generation' => 482.375, 'net_imports' => -2.25],
    ['timestamp' => $winter - 3600, 'demand' => 481, 'generation' => 481],
    ['timestamp' => $winter - 10800, 'demand' => 472, 'generation' => 472, 'net_imports' => -0.0],
];
$downloads = balanceDownloads($state);
check(count($downloads) === 2, 'Only day and week should offer hourly CSVs');
foreach ([24, 168] as $i => $hours) {
    $lines = $downloads[$i];
    check(count($lines) === $hours + 1, 'Incorrect CSV window');
    check($lines[0] === 'hour_ending_utc,demand_gw,net_generation_gw,net_imports_gw', 'CSV units');
    for ($row = 1; $row <= $hours; $row++) {
        $time = gmdate('Y-m-d\TH:i:s\Z', $winter - ($hours - $row) * 3600);
        $values = match ($hours - $row) {
            0 => '480.125,482.375,-2.25',
            3 => '472,472,0',
            default => ',,',
        };
        check($lines[$row] === "$time,$values", "Unexpected balance at $time in $hours-hour CSV");
    }
}
$state->latest['operations']['history'] = [['timestamp' => $winter, 'demand' => 400]];
check(balanceDownloads($state) === [], 'No download without at least one complete hour');
echo "Passed hourly CSV coverage, missing hours, precision, zero and export signs.\n";
