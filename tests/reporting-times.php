<?php

declare(strict_types=1);

// Run with php tests/reporting-times.php. --page emits a local browser fixture.
use KateMorley\Grid\Data\EiaHistoricalGeneration;
use KateMorley\Grid\Data\ErcotFuelMix;
use KateMorley\Grid\Data\UsLatestGeneration;
use KateMorley\Grid\Data\UsLatestOperations;
use KateMorley\Grid\Data\UsStateMap;
use KateMorley\Grid\State\Datum;
use KateMorley\Grid\State\UsLatestView;
use KateMorley\Grid\State\UsState;
use KateMorley\Grid\UI\UsLatestSection;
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
        $latest['hourly_energy_mwh'][gmdate('Y-m-d\TH', $time['timestamp'])] = [
            'COL' => 77000, 'NG' => 200000, 'NUC' => 97000, 'WND' => 58000, 'WAT' => 48000, 'BAT' => -2000,
        ];
        $latest['operations']['history'][] = $time + $balance;
    }
    for ($i = 11; $i >= 0; --$i) {
        $time = ['timestamp' => strtotime("2026-01-01 -$i months")];
        $hours = (int)gmdate('t', $time['timestamp']) * 24;
        $latest['historical_generation']['history'][] = $time + [
            'generation' => $fuel,
            'energy_gwh' => array_map(static fn ($gw) => $gw * $hours, $fuel),
        ];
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

function earlyReading(int $hour, int $lead = 12): UsState {
    $balance = $hour - $lead * 3600;
    $state = sample($balance);
    $latest = &$state->latest;
    $rows = [];
    foreach (['D' => 482000, 'NG' => 480000, 'TI' => -2000] as $type => $value) {
        $rows[] = ['time' => gmdate('Y-m-d\TH', $balance), 'type' => $type, 'value' => $value];
    }
    // A later forecast must never be shown as actual demand. The comparison
    // hour has no generation or interchange, so it cannot enter the balance.
    $rows[] = ['time' => gmdate('Y-m-d\TH', $hour + 3600), 'type' => 'DF', 'value' => 619000];
    $rows[] = ['time' => gmdate('Y-m-d\TH', $hour), 'type' => 'D', 'value' => 525000];
    $rows[] = ['time' => gmdate('Y-m-d\TH', $hour - 86400), 'type' => 'D', 'value' => 500000];
    $latest['operations'] = UsLatestOperations::buildFromRows($rows);
    $state->view = UsLatestView::build($latest);
    return $state;
}

function ercotStamp(int $ts): string {
    return (new DateTimeImmutable('@' . $ts))->setTimezone(new DateTimeZone('America/Chicago'))->format('Y-m-d H:i:sO');
}

function ercotRow(float $solar, float $storage = -1250): array {
    $mix = ['Natural Gas' => 14800, 'Wind' => 8020, 'Solar' => $solar, 'Nuclear' => 5117,
        'Coal and Lignite' => 4540, 'Other' => 0, 'Hydro' => 0.003, 'Power Storage' => $storage,
        'Power Storage Charging' => min(0, $storage), 'Power Storage Discharging' => max(0, $storage)];
    return array_map(static fn ($gen) => ['gen' => $gen, 'hsl' => 85000], $mix);
}

$hour = intdiv(time(), 3600) * 3600 - 3600;
if (($argv[1] ?? '') === '--early-page') {
    $fixture = earlyReading($hour);
    $now = intdiv(time(), 300) * 300;
    $fixture->latest['ercot'] = ErcotFuelMix::snapshot([[
        ercotStamp($now) => ercotRow(27000), ercotStamp($now - 3600) => ercotRow(26000, 250),
    ]], time());
    UsUI::output($fixture, ($argv[2] ?? '') === '/us/' ? '../' : './');
    exit;
}

if (in_array($argv[1] ?? '', ['--history-csv', '--downloads'], true)) {
    $fixture = sample(strtotime('2026-11-01T06:00:00Z'));
    $files = UsTabs::historyDownloads($fixture);
    echo $argv[1] === '--downloads'
        ? UsTabs::downloadGuide(file_get_contents(__DIR__ . '/../public/methodology/index.html'), $files)
        : json_encode($files, JSON_THROW_ON_ERROR);
    exit;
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

// Compare the displayed balance, even when the fuel mix ends at a different hour.
$repeatedHour = strtotime('2026-11-01T06:00:00Z');
$state = sample($repeatedHour);
$state->latest['time'] = '2026-11-01T07';
$state->latest['operations']['history'] = [
    ['timestamp' => $repeatedHour - 23 * 3600, 'demand' => 100, 'generation' => 100, 'net_imports' => 0],
    ['timestamp' => $repeatedHour - 25 * 3600, 'demand' => 200, 'generation' => 200, 'net_imports' => 0],
];
check(!str_contains(statusHtml($state), 'demand-change'), 'A nearby hour cannot fill a gap');
$prior = ['timestamp' => $repeatedHour - 86400, 'generation' => 400, 'net_imports' => 0];
foreach ([[400, '20.5% higher'], [500, '3.6% lower'], [482, 'unchanged'], [481.99, 'less than 0.1%']] as [$gw, $expected]) {
    $state->latest['operations']['history'][2] = $prior + ['demand' => $gw];
    $detail = statusHtml($state);
    check(str_contains($detail, $expected) && str_contains($detail, '24 hours earlier (' . number_format($gw, 1) . ' GW)'),
        'Wrong demand comparison for ' . $gw);
}
foreach ([$prior, $prior + ['demand' => 0], ['timestamp' => $repeatedHour - 86400, 'demand' => 400]] as $point) {
    $state->latest['operations']['history'][2] = $point;
    check(!str_contains(statusHtml($state), 'demand-change'), 'Used an invalid comparison hour');
}
$state->latest['operations']['history'][2] = $prior + ['demand' => 400];
$state->view['equation'] = [];
check(!str_contains(statusHtml($state), 'demand-change'), 'No current balance to compare');
echo "Passed demand comparisons across a clock change and missing hours.\n";

$early = earlyReading($hour);
$html = statusHtml($early);
check(str_contains($html, '525.0 <span>GW</span>') && str_contains($html, '12 hours after the grid balance')
    && str_contains($html, '5.0% higher') && substr_count($html, '24 hours earlier') === 1,
    'Independent demand or exact comparison missing');
check(str_contains($html, 'datetime="' . gmdate('Y-m-d\TH:i:s\Z', $hour) . '" data-observation="demand"')
    && str_contains($html, 'datetime="' . gmdate('Y-m-d\TH:i:s\Z', $hour - 43200) . '" data-observation="balance"')
    && str_contains($html, '482.0<abbr>GW</abbr>') && !str_contains($html, '619.0'),
    'Forecast or partial hour replaced the balance');
check(str_contains(statusHtml(earlyReading($hour, 1)), '1 hour after the grid balance'), 'Single hour lead');
$early->latest['operations']['history'][0]['timestamp'] += 3600;
check(!str_contains(statusHtml($early), 'demand-change'), 'Demand borrowed a neighboring hour');
foreach ([$hour - 43200, $hour - 46800, $hour + 7200, $hour - 60] as $invalid) {
    $early->latest['operations']['latest']['demand']['timestamp'] = $invalid;
    check(!str_contains(statusHtml($early), 'demand-update'), 'Unusable demand time shown');
}
$early->latest['operations']['latest']['demand']['timestamp'] = $hour;
foreach ([null, 0, -5, 'missing', INF, NAN] as $invalid) {
    $early->latest['operations']['latest']['demand']['value'] = $invalid;
    check(!str_contains(statusHtml($early), 'demand-update'), 'Unusable demand value shown');
}
check(!str_contains(statusHtml(earlyReading($hour - 72 * 3600)), 'demand-update'), 'Expired demand shown');
echo "Passed separate hourly demand, exact comparisons, forecast exclusion and fallback.\n";

function demandRanges(UsState $state): array {
    ob_start();
    UsTabs::output($state);
    preg_match_all('~<p class="demand-range">(.*?)</p>~s', ob_get_clean(), $matches);
    return array_map(static fn ($html) => preg_replace('/\s+/', ' ', strip_tags($html)), $matches[1]);
}

$state = sample($repeatedHour);
$hours = &$state->latest['operations']['history'];
$hours[143]['demand'] = 570; // Just outside the last day.
$hours[166]['demand'] = 532.18;
$hours[167]['demand'] = 410.12;
$ranges = demandRanges($state);
check(count($ranges) === 2, 'Only hourly panels should show demand extremes');
check(str_contains($ranges[0], 'Hourly peak 532.2 GW Nov 1, 1 AM EDT')
    && str_contains($ranges[0], 'Hourly low 410.1 GW Nov 1, 1 AM EST'), 'Repeated hour or day boundary');
check(str_contains($ranges[1], 'Hourly peak 570.0 GW') && str_contains($ranges[1], 'up to 6 hours'),
    'Weekly peak must use original hourly readings');
unset($hours[10]);
check(demandRanges($state) === [$ranges[0]], 'Week with a gap must not hide a complete day');
$hours[146]['demand'] = 0;
check(!demandRanges($state), 'Invalid demand cannot be the low');
$hours[146] = $hours[145];
check(!demandRanges($state), 'Duplicate hour must not fill a gap');
unset($hours);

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

// A genuine zero, a missing country and an empty report are different states.
$state = sample($winter);
foreach ([['canada' => 0, 'mexico' => -1], ['canada' => 2], []] as $values) {
    $state->latest['operations']['latest']['country'] = [
        'timestamp' => $winter, 'values' => $values, 'both_countries' => count($values) === 2,
    ];
    ob_start();
    UsLatestSection::output($state);
    $transfers = explode('<section id="transfers">', ob_get_clean())[1];
    check(str_contains($transfers, 'transfer-table') === (bool)$values, 'Unexpected flow table');
    check(str_contains($transfers, 'One country report is unavailable') === (count($values) === 1),
        'Partial report label');
    check(str_contains($transfers, 'does not mean zero') === !$values, 'Missing data shown as zero');
    check(str_contains($transfers, 'href="/us-cross-border-electricity-flow/"') === !$values,
        'Annual trade fallback link');
    if (count($values) === 2) {
        check(str_contains($transfers, 'Canada</th><td>0.00') && str_contains($transfers, 'Mexico</th>'),
            'Genuine zero or second country dropped');
    }
}
echo "Passed complete, partial and missing hourly country reports.\n";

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
$weekly = 'data/us48-eia930-balance-past-week.csv';
$files = UsTabs::historyDownloads($state);
check($files[$weekly] === implode("\r\n", $downloads[1]) . "\r\n", 'Guide and inline CSV must be identical');
$template = file_get_contents(__DIR__ . '/../public/methodology/index.html');
$guide = UsTabs::downloadGuide($template, $files);
check(substr_count($guide, 'href="../data/') === 4, 'Missing guide links');
check(str_contains($guide, 'Through 2026-01-01 06:00 UTC'), 'Show the latest complete balance hour');
check(UsTabs::downloadGuide($guide, $files) === $guide, 'Repeated builds must be stable');
check(UsTabs::downloadGuide($guide, []) === $template, 'Delete stale links and dates if feeds are missing');
unset($files[$weekly]);
$partial = UsTabs::downloadGuide($guide, $files);
check(substr_count($partial, 'href="../data/') === 3 && !str_contains($partial, 'href="../' . $weekly),
    'Hide only the missing download');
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
check(!isset(UsTabs::historyDownloads($state)[$weekly]), 'Skip the weekly file without a complete hour');
echo "Passed hourly CSV coverage, missing hours, precision, zero and export signs.\n";

// Calendar labels remain in the EIA reporting zone across leap days and DST.
$daily = &$state->latest['historical_operations']['history'];
$daily = [
    ['timestamp' => strtotime('2025-03-01'), 'demand' => 470],
    ['timestamp' => strtotime('2025-02-28'), 'demand' => 471.5, 'generation' => 472, 'net_imports' => -0.5],
    ['timestamp' => strtotime('2024-03-10'), 'demand' => 460, 'generation' => 460, 'net_imports' => -0.0],
    ['timestamp' => strtotime('2024-03-02'), 'generation' => 470],
    ['timestamp' => strtotime('2024-02-29'), 'demand' => 450, 'generation' => 449, 'net_imports' => 1],
];
$files = UsTabs::dailyDownloads($state);
$year = explode("\r\n", trim($files['data/us48-eia930-past-year.csv']));
$all = explode("\r\n", trim($files['data/us48-eia930-all-time.csv']));
check($year[0] === 'date_arizona,avg_demand_gw,avg_net_generation_gw,avg_net_imports_gw', 'Daily units');
check(count($all) === 367 && $all[1] === '2024-02-29,450,449,1', 'Lost leap day');
check(count($year) === 366 && array_slice($all, 2) === array_slice($year, 1), 'Wrong trailing 365 days');
check($year[1] === '2024-03-01,,,' && $year[2] === '2024-03-02,,,', 'Missing or partial daily data');
check($year[10] === '2024-03-10,460,460,0' && $year[365] === '2025-02-28,471.5,472,-0.5', 'Daily date or sign');
$daily = [['timestamp' => $winter, 'demand' => 400]];
check(UsTabs::dailyDownloads($state) === [], 'No daily files without a complete reading');
ob_start();
UsTabs::output($state);
check(!str_contains(ob_get_clean(), 'Download daily CSV'), 'Download links without daily files');
echo "Passed daily files, leap day, coverage, missing values and net exports.\n";

// EIA-923 reports thousand MWh (GWh). Chart averages alone lose both
// negative energy and the difference between missing and reported zero.
function generationRows(string $period, array $values): array {
    $rows = [];
    foreach ($values as $code => $value) {
        $rows[] = ['period' => $period, 'fueltypeid' => $code, 'generation' => $value];
    }
    return $rows;
}
$monthly = EiaHistoricalGeneration::buildFromRows(array_merge(
    generationRows('2024-03', ['COW' => 744, 'HYC' => 5, 'HPS' => null, 'GEO' => 4, 'OTH' => 2, 'BIO' => 'NA']),
    generationRows('2024-02', ['WND' => '1392', 'SUN' => '0', 'HYC' => 5, 'HPS' => -6.25, 'OTH' => 2]),
    generationRows('2024-03', ['PET' => 2]),
    generationRows('2024-03', ['PET' => 2, 'NGO' => '1e999']),
    generationRows('2024-13', ['WND' => 9])
))['history'];
check(count($monthly) === 2 && $monthly[0]['generation']['wind'] == 2 && $monthly[1]['generation']['coal'] == 1,
    'Leap February or March GW calculation');
check($monthly[0]['energy_gwh'] === ['solar' => 0.0, 'wind' => 1392.0, 'hydro' => -1.25]
    && $monthly[0]['generation']['hydro'] == 0, 'Lost signed hydro, zero solar or incomplete Other');
check($monthly[1]['energy_gwh'] === ['coal' => 744.0, 'other' => 6.0], 'Missing, duplicate or invalid fuels');
echo "Passed monthly energy, hours, zero, signs and incomplete groups.\n";

// Both exports follow the chart's published months even with a missing month.
$history = &$state->latest['historical_generation']['history'];
$history = $monthly;
for ($i = 0; $i < 11; ++$i) {
    $month = gmdate('Y-m', strtotime("2024-05-01 +$i months"));
    $history[] = EiaHistoricalGeneration::buildFromRows(generationRows($month, ['NGO' => 1.25]))['history'][0];
}
$history = array_reverse($history);
$files = UsTabs::generationDownloads($state);
$year = explode("\r\n", trim($files['data/us-eia923-generation-past-year.csv']));
$all = explode("\r\n", trim($files['data/us-eia923-generation-all-time.csv']));
check($year[0] === 'month,hours,coal_gwh,gas_gwh,oil_gwh,solar_gwh,wind_gwh,hydro_gwh,nuclear_gwh,biomass_gwh,other_gwh',
    'Monthly column order or units');
check(count($all) === 15 && count($year) === 14 && array_slice($all, 2) === array_slice($year, 1),
    'Expected the same last 12 published months plus the gap');
check($all[1] === '2024-02,696,,,,0,1392,-1.25,,,' && $year[1] === '2024-03,744,744,,,,,,,,6',
    'Leap month, signs, zero or incomplete fuel groups');
check($year[2] === '2024-04,720,,,,,,,,,' && end($year) === '2025-03,744,,1.25,,,,,,,', 'Missing month or end date');
foreach ([[], [['energy_gwh' => []] + $monthly[0]]] as $example) {
    $history = $example;
    check(count(UsTabs::generationDownloads($state)) === 2, 'Only hourly files without usable monthly data');
    ob_start();
    UsTabs::output($state);
    check(!str_contains(ob_get_clean(), 'Download monthly CSV'), 'Monthly link without a file');
}
echo "Passed monthly CSV periods, column order, calendar gaps and unavailable history.\n";

// Keep original hourly MWh separate from the chart's nonnegative GW groups.
function fuelRow(string $time, string $fueltype, string $key, ?float $value): array {
    return ['respondent' => 'US48'] + compact('time', 'fueltype', 'key', 'value');
}
$end = '2026-11-01T06';
$fuel = UsLatestGeneration::buildFromRows([
    fuelRow('2026-11-01T07', 'NG', 'gas', 1), // Too few fuels to advance the window.
    fuelRow($end, 'NG', 'gas', 2345.5),
    fuelRow($end, 'WND', 'wind', 0),
    fuelRow($end, 'OIL', 'oil', null),
    fuelRow($end, 'OTH', 'other', -4),
    fuelRow($end, 'GEO', 'other', 850),
    fuelRow($end, 'SNB', 'other', 105),
    fuelRow($end, 'BAT', 'battery_storage', -1200),
    fuelRow($end, 'PS', 'other_storage', 2050),
    fuelRow('2026-11-01T05', 'NG', 'gas', 500),
    fuelRow('2026-11-01T05', 'COL', 'coal', 700),
    fuelRow('2026-11-01T05', 'COL', 'coal', 700),
    ['respondent' => 'OTHER'] + fuelRow($end, 'SUN', 'solar', 300),
]);
check($fuel['time'] === $end && $fuel['generation']['other'] == 0.955
    && $fuel['battery_storage'] == -1.2, 'Changed the plotted generation or battery flow');
$state->latest = $fuel;
$files = UsTabs::generationDownloads($state);
$day = explode("\r\n", trim($files['data/us48-eia930-generation-past-day.csv']));
$week = explode("\r\n", trim($files['data/us48-eia930-generation-past-week.csv']));
check(count($day) === 25 && count($week) === 169 && array_slice($day, 1) === array_slice($week, -24),
    'Expected the same last 24 hours');
check($day[0] === 'hour_ending_utc,coal_mwh,gas_mwh,oil_mwh,solar_mwh,wind_mwh,hydro_mwh,nuclear_mwh,'
    . 'geothermal_mwh,solar_with_battery_mwh,wind_with_battery_mwh,other_mwh,unknown_mwh,'
    . 'battery_storage_mwh,pumped_storage_mwh,other_storage_mwh,unknown_storage_mwh', 'Hourly fuel units');
check($day[22] === '2026-11-01T04:00:00Z' . str_repeat(',', 16), 'Missing hour should be blank');
check($day[23] === '2026-11-01T05:00:00Z,,500' . str_repeat(',', 14), 'Duplicate coal reading');
check($day[24] === '2026-11-01T06:00:00Z,,2345.5,,,0,,,850,105,,-4,,-1200,2050,,', 'Fuel or storage changed');
unset($state->latest['hourly_energy_mwh']);
check(UsTabs::generationDownloads($state) === [], 'No CSV from rounded or zero-filled graph data');
ob_start();
UsTabs::output($state);
check(!str_contains(ob_get_clean(), 'Download hourly fuel CSV'), 'Hourly link with no file');
echo "Passed hourly fuels, gaps, duplicate readings, repeated hour and signed storage.\n";

// Public ERCOT timestamps use local offsets. A repeated 1:30 AM can be an hour apart.
$instant = strtotime('2026-11-01T07:30:00Z');
$current = ercotRow(27000);
$earlier = ercotRow(26000, 250);
$days = [
    '2026-11-01' => [
        '2026-11-01 01:30:00-0600' => $current,
        '2026-11-01 01:30:00-0500' => $earlier,
        '2026-11-01 01:40:00-0600' => ercotRow(95000),
        '2026-11-01 01:35:00-0600' => ['Wind' => ['gen' => 1]],
    ],
];
$pair = ErcotFuelMix::snapshot($days, $instant + 320);
check($pair['current']['time'] === $instant && $pair['previous']['time'] === $instant - 3600,
    'ERCOT dates, order, incomplete or future observations');
check(count($pair['current']['mw']) === 7 && $pair['current']['mw']['Solar'] === 27000.0
    && $pair['current']['mw']['Other'] === 0.0 && $pair['current']['storage'] === -1250.0
    && $pair['previous']['storage'] === 250.0, 'ERCOT capacity or duplicate storage included');
$single = [[ercotStamp($instant) => $current]];
check(ErcotFuelMix::snapshot($single, $instant)['previous'] === null, 'Invented previous comparison');
check(ErcotFuelMix::snapshot($single, $instant + 5400) === [], 'Expired regional reading');
foreach ([null, 'unknown', false, INF, NAN] as $invalid) {
    $bad = $current;
    $bad['Wind']['gen'] = $invalid;
    check(ErcotFuelMix::snapshot([[ercotStamp($instant) => $bad]], $instant) === [], 'Invalid wind reading');
}
check(ErcotFuelMix::snapshot([[], false, [ercotStamp($instant) => array_diff_key($current, ['Other' => 1]),
    '2026-11-01 01:30:00' => $current, '2026-11-01 01:30:00-0700' => $current]], $instant) === [],
    'Partial, ambiguous or invalid zone');
$midnight = strtotime('2026-12-30T06:10:01Z');
foreach ([3599, 3300] as $difference) {
    $cross = ErcotFuelMix::snapshot([
        [ercotStamp($midnight - $difference) => $earlier], [ercotStamp($midnight) => $current]
    ], $midnight);
    check(($cross['previous'] !== null) === ($difference === 3599), 'Comparing across midnight or a gap');
}
echo "Passed ERCOT generation, battery signs, gaps, DST, midnight and freshness checks.\n";
