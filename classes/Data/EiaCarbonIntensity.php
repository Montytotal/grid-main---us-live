<?php

declare(strict_types=1);

namespace KateMorley\Grid\Data;

/** Published annual U.S. electricity generation CO2 emissions rate. */
class EiaCarbonIntensity {
  public const SOURCE_URL = 'https://www.eia.gov/opendata/browser/electricity/state-electricity-profiles/summary?data=carbon-dioxide-lbs%3B&facets=stateID%3B&frequency=annual&stateID=US%3B';

  private const POUNDS_PER_MWH_TO_GRAMS_PER_KWH = 0.45359237;

  /** @return array{year: string, grams_per_kwh: float}|null */
  public static function fetch(): ?array {
    $apiKey = getenv('EIA_API_KEY');
    if (!$apiKey) {
      return null;
    }

    $query = http_build_query([
      'api_key' => $apiKey,
      'frequency' => 'annual',
      'data' => ['carbon-dioxide-lbs'],
      'facets' => ['stateID' => ['US']],
      'sort' => [['column' => 'period', 'direction' => 'desc']],
      'length' => 5,
    ], '', '&', PHP_QUERY_RFC3986);
    $context = stream_context_create(['http' => [
      'timeout' => 6,
      'header' => "User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)\r\nAccept: application/json",
    ]]);
    $response = @file_get_contents(
      'https://api.eia.gov/v2/electricity/state-electricity-profiles/summary/data?' . $query,
      false,
      $context
    );
    $decoded = $response === false ? null : json_decode($response, true);
    $rows = $decoded['response']['data'] ?? [];
    if (!is_array($rows)) {
      return null;
    }

    $currentYear = gmdate('Y');
    $latest = null;
    foreach ($rows as $row) {
      $year = $row['period'] ?? null;
      $rate = $row['carbon-dioxide-lbs'] ?? null;
      if (is_string($year) && preg_match('/^\d{4}$/D', $year)
        && $year >= '2008' && $year <= $currentYear
        && is_numeric($rate) && is_finite((float)$rate) && $rate > 0
        && ($row['stateID'] ?? null) === 'US'
        && ($row['carbon-dioxide-lbs-units'] ?? null) === 'pounds per megawatthour'
        && ($latest === null || $year > $latest['year'])) {
        $latest = [
          'year' => $year,
          'grams_per_kwh' => (float)$rate * self::POUNDS_PER_MWH_TO_GRAMS_PER_KWH,
        ];
      }
    }

    return $latest;
  }
}
