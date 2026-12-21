<?php

declare(strict_types=1);

namespace KateMorley\Grid\Data;

/** Monthly U.S. residential average retail prices in cents per kWh. */
class EiaResidentialPrice {
  public const SOURCE_URL = 'https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=table_5_06_a';

  public static function fetch(): ?array {
    $apiKey = getenv('EIA_API_KEY');
    if (!$apiKey) {
      return null;
    }

    $query = http_build_query([
      'api_key' => $apiKey,
      'frequency' => 'monthly',
      'data' => ['price'],
      'facets' => ['stateid' => ['US'], 'sectorid' => ['RES']],
      'sort' => [['column' => 'period', 'direction' => 'desc']],
      'length' => 18,
    ], '', '&', PHP_QUERY_RFC3986);
    $context = stream_context_create(['http' => [
      'timeout' => 6,
      'header' => "User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)\r\nAccept: application/json",
    ]]);
    $response = @file_get_contents(
      'https://api.eia.gov/v2/electricity/retail-sales/data?' . $query,
      false,
      $context
    );
    $decoded = $response === false ? null : json_decode($response, true);
    $rows = $decoded['response']['data'] ?? [];
    if (!is_array($rows)) {
      return null;
    }

    $monthly = [];
    foreach ($rows as $row) {
      $period = $row['period'] ?? '';
      $price = $row['price'] ?? null;
      if (is_string($period) && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $period)
        && is_numeric($price) && is_finite((float)$price) && $price > 0
        && ($row['stateid'] ?? null) === 'US' && ($row['sectorid'] ?? null) === 'RES'
        && ($row['price-units'] ?? null) === 'cents per kilowatt-hour') {
        $monthly[$period] = (float)$price;
      }
    }
    if (!$monthly) {
      return null;
    }

    krsort($monthly, SORT_STRING);
    $period = array_key_first($monthly);
    $month = new \DateTimeImmutable($period . '-01', new \DateTimeZone('UTC'));
    $price = $monthly[$period];
    $previous = $monthly[$month->modify('-1 year')->format('Y-m')] ?? null;

    return [
      'period' => $period,
      'price' => $price,
      'year_change' => $previous === null ? null : 100 * ($price - $previous) / $previous,
    ];
  }
}
