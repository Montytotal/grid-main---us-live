<?php

declare(strict_types=1);

namespace KateMorley\Grid\Data;

/** Public ERCOT dashboard observations, independent of the EIA national balance. */
final class ErcotFuelMix
{
    private const URL = 'https://www.ercot.com/api/1/services/read/dashboards/fuel-mix.json';
    private const BYTE_LIMIT = 4194304;

    public static function read(): array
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
        return is_array($json['data'] ?? null) ? $json['data'] : [];
    }
}
