<?php

declare(strict_types=1);

namespace KateMorley\Grid\Data;

/** Public ERCOT dashboard observations, independent of the EIA national balance. */
final class ErcotFuelMix
{
    private const URL = 'https://www.ercot.com/api/1/services/read/dashboards/fuel-mix.json';
    private const BYTE_LIMIT = 4194304;

    public const MAX_AGE = 90 * 60;
    private const SOURCES = ['Natural Gas', 'Wind', 'Solar', 'Nuclear', 'Coal and Lignite', 'Hydro', 'Other', 'Power Storage'];

    public static function fetch(): array
    {
        $context = stream_context_create(['http' => [
            'timeout' => 6,
            'follow_location' => 0,
            'header' => "Accept: application/json\r\nConnection: close\r\nUser-Agent: USPowerData/1.0 (+https://uspowerdata.com/)",
        ]]);
        $body = @file_get_contents(self::URL, false, $context, 0, self::BYTE_LIMIT + 1);
        if ($body === false || strlen($body) > self::BYTE_LIMIT) {
            return [];
        }
        $json = json_decode($body, true, 16);
        return is_array($json['data'] ?? null) ? self::snapshot($json['data'], time()) : [];
    }

    /** Use only complete, simultaneous output readings in MW. Never use capacity or sum storage twice. */
    public static function snapshot(array $days, int $now): array
    {
        $central = new \DateTimeZone('America/Chicago');
        $readings = [];
        foreach ($days as $intervals) {
            if (!is_array($intervals)) {
                continue;
            }
            foreach ($intervals as $stamp => $row) {
                if (!is_array($row) || !is_string($stamp)
                    || !preg_match('/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d-0[56]00$/D', $stamp)) {
                    continue;
                }
                $date = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:sO', $stamp);
                if (!$date || $date->setTimezone($central)->format('Y-m-d H:i:sO') !== $stamp) {
                    continue;
                }
                $time = $date->getTimestamp();
                if ($time > $now || $now - $time > self::MAX_AGE + 3660) {
                    continue;
                }
                $mw = [];
                foreach (self::SOURCES as $fuel) {
                    $value = $row[$fuel]['gen'] ?? null;
                    if (!is_numeric($value) || !is_finite((float)$value)) {
                        continue 2;
                    }
                    $mw[$fuel] = (float)$value;
                }
                $storage = $mw['Power Storage'];
                unset($mw['Power Storage']);
                if (array_sum($mw) > 0) {
                    $readings[$time] = compact('time', 'mw', 'storage');
                }
            }
        }

        if (!$readings) {
            return [];
        }
        krsort($readings, SORT_NUMERIC);
        $current = reset($readings);
        if ($now - $current['time'] >= self::MAX_AGE) {
            return [];
        }
        // Source timestamps sometimes drift by seconds. Compare elapsed UTC time, including over DST.
        $previous = null;
        foreach ($readings as $reading) {
            if (abs($current['time'] - $reading['time'] - 3600) <= 30) {
                $previous = $reading;
                break;
            }
        }
        return compact('current', 'previous');
    }
}
