<?php

declare(strict_types=1);

namespace KateMorley\Grid\Data;

/** Builds long-range US generation summaries from monthly EIA-923 data. */
class EiaHistoricalGeneration
{
    private const PAGE_LENGTH = 5000;

    /**
     * These EIA fuel groups are mutually exclusive and together reconcile to
     * the all-fuels total. Pumped storage is included in hydro as its reported
     * (sometimes negative) net generation.
     */
    private const FUEL_MAP = [
        'COW' => 'coal',
        'NGO' => 'gas',
        'NUC' => 'nuclear',
        'SUN' => 'solar',
        'WND' => 'wind',
        'HYC' => 'hydro',
        'HPS' => 'hydro',
        'PET' => 'oil',
        'BIO' => 'biomass',
        'GEO' => 'other',
        'OTH' => 'other',
    ];

    public static function fetch(): array
    {
        $apiKey = getenv('EIA_API_KEY');

        if (!is_string($apiKey) || $apiKey === '') {
            throw new DataException('Missing EIA API key');
        }

        return self::buildFromRows(self::fetchRows($apiKey));
    }

    public static function buildFromRows(array $rows): array
    {
        $reported = [];
        $months = [];

        foreach ($rows as $row) {
            $period = (string)($row['period'] ?? '');
            $fuelType = (string)($row['fueltypeid'] ?? '');

            if (
                !preg_match('/^\d{4}-(?:0[1-9]|1[0-2])$/', $period)
                || !isset(self::FUEL_MAP[$fuelType])
                || !is_numeric($row['generation'] ?? null)
                || !is_finite((float)$row['generation'])
            ) {
                continue;
            }

            if (!isset($months[$period])) {
                $months[$period] = self::emptyGeneration();
            }

            $reported[$period][$fuelType] = ($reported[$period][$fuelType] ?? 0) + 1;
            $key = self::FUEL_MAP[$fuelType];
            $months[$period][$key] += (float)$row['generation'];
        }

        ksort($months);
        $history = [];

        foreach ($months as $period => $energy) {
            $start = \DateTimeImmutable::createFromFormat(
                '!Y-m-d',
                $period . '-01',
                new \DateTimeZone('UTC')
            );

            if (!$start) {
                continue;
            }

            $end = $start->modify('first day of next month');
            $hours = ($end->getTimestamp() - $start->getTimestamp()) / 3600;

            if ($hours <= 0) {
                continue;
            }

            // EIA reports generation in thousand MWh. Dividing by hours gives
            // average GW for the month.
            $generation = array_map(
                static fn ($value) => max(0.0, (float)$value / $hours),
                $energy
            );
            $total = array_sum($generation);

            if ($total <= 0) {
                continue;
            }

            // Keep signed GWh before the chart's zero floor. A fuel group is
            // exportable only when each component was reported exactly once.
            foreach (self::FUEL_MAP as $code => $group) {
                if (($reported[$period][$code] ?? 0) !== 1) {
                    unset($energy[$group]);
                }
            }

            $history[] = [
                'energy_gwh' => $energy,
                'time' => $period,
                'timestamp' => $start->getTimestamp(),
                'generation' => $generation,
                'total' => $total,
                'weight' => $hours,
            ];
        }

        if (!$history) {
            throw new DataException('No historical US generation rows returned');
        }

        return [
            'history' => $history,
            'start' => (string)$history[0]['time'],
            'end' => (string)$history[count($history) - 1]['time'],
            'source' => [
                'key' => 'eia-923',
                'label' => 'EIA-923',
                'detail' => 'Monthly US generation by energy source',
            ],
            'diagnostics' => [
                'row_count' => count($rows),
                'month_count' => count($history),
            ],
        ];
    }

    private static function fetchRows(string $apiKey): array
    {
        $url = 'https://api.eia.gov/v2/electricity/electric-power-operational-data/data?' . http_build_query([
            'api_key' => $apiKey,
            'frequency' => 'monthly',
            'data' => ['generation'],
            'facets' => [
                'location' => ['US'],
                'sectorid' => ['99'],
                'fueltypeid' => array_keys(self::FUEL_MAP),
            ],
            'sort' => [['column' => 'period', 'direction' => 'asc']],
            'offset' => 0,
            'length' => self::PAGE_LENGTH,
        ], '', '&', PHP_QUERY_RFC3986);
        $context = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 30,
                'header' => implode("\r\n", [
                    'User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)',
                    'Accept: application/json',
                ]),
            ],
        ]);
        $rawData = false;

        for ($attempt = 0; $attempt < 3; $attempt++) {
            if ($attempt > 0) {
                sleep($attempt);
            }

            $rawData = @file_get_contents($url, false, $context);

            if ($rawData !== false) {
                break;
            }
        }

        if ($rawData === false) {
            throw new DataException('Failed to read historical EIA generation data' . EiaHttp::failureDetail($http_response_header ?? []));
        }

        $jsonData = json_decode($rawData, true);
        $rows = $jsonData['response']['data'] ?? null;

        if (!is_array($rows)) {
            throw new DataException('Missing historical EIA generation data');
        }

        $total = (int)($jsonData['response']['total'] ?? count($rows));

        if ($total > count($rows)) {
            throw new DataException('Historical EIA generation data was truncated');
        }

        return $rows;
    }

    private static function emptyGeneration(): array
    {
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
}
