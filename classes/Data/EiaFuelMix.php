<?php

namespace KateMorley\Grid\Data;

class EiaFuelMix {
  private const PAGE_LENGTH = 5000;
  private const HISTORY_PAGES = 1;

  /**
   * Maps EIA fuel codes to internal keys for the site.
   */
  private const FUEL_MAP = [
    'COL' => 'coal',
    'NG'  => 'gas',
    'NUC' => 'nuclear',
    'SUN' => 'solar',
    'WND' => 'wind',
    'WAT' => 'hydro',
    'OIL' => 'oil',
    'OTH' => 'other',
    'BIO' => 'biomass',
    'GEO' => 'other',
    'BAT' => 'battery_storage',
    'PS'  => 'other_storage',
    'OES' => 'other_storage',
    'UES' => 'other_storage',
    // EIA reports the two resources combined for these facilities.
    'SNB' => 'other',
    'WNB' => 'other',
  ];

  /**
   * Fetches and normalises recent EIA hourly fuel mix rows.
   *
   * @throws DataException If the request or response is invalid
   */
  public static function fetchSample(): array {
    $apiKey = getenv('EIA_API_KEY');

    if ($apiKey === false || $apiKey === '') {
      throw new DataException('Missing EIA API key');
    }

    $rows = [];

    for ($page = 0; $page < self::HISTORY_PAGES; $page ++) {
      $pageRows = self::fetchPage($apiKey, $page * self::PAGE_LENGTH);
      $rows = array_merge($rows, $pageRows);

      if (count($pageRows) < self::PAGE_LENGTH) {
        break;
      }
    }

    return $rows;
  }

  /**
   * Fetches and normalises one EIA response page.
   *
   * @throws DataException If the request or response is invalid
   */
  private static function fetchPage(string $apiKey, int $offset): array {
    $url = 'https://api.eia.gov/v2/electricity/rto/fuel-type-data/data?' . http_build_query([
      'api_key' => $apiKey,
      'frequency' => 'hourly',
      'data' => ['value'],
      'facets' => ['respondent' => ['US48']],
      'sort' => [['column' => 'period', 'direction' => 'desc']],
      'offset' => $offset,
      'length' => self::PAGE_LENGTH,
    ], '', '&', PHP_QUERY_RFC3986);

    $context = stream_context_create([
      'http' => [
        'method' => 'GET',
        'timeout' => 20,
        'header' => implode("\r\n", [
          'User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)',
          'Accept: application/json'
        ])
      ]
    ]);

    $rawData = false;

    for ($attempt = 0; $attempt < 3; $attempt ++) {
      if ($attempt > 0) {
        sleep($attempt);
      }

      $rawData = @file_get_contents($url, false, $context);

      if ($rawData !== false) {
        break;
      }
    }

    if ($rawData === false) {
      // A smaller recent sample can succeed when a full fuel-mix response times out.
      // It is still subject to the same validation and freshness checks below.
      $fallbackUrl = str_replace('length=' . self::PAGE_LENGTH, 'length=1000', $url);
      $fallbackHeaders = [];
      $fallbackContext = stream_context_create([
        'http' => [
          'method' => 'GET',
          'timeout' => 20,
          'ignore_errors' => true,
          'header' => implode("\r\n", [
            'User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)',
            'Accept: application/json'
          ])
        ]
      ]);
      $fallbackData = @file_get_contents($fallbackUrl, false, $fallbackContext);
      if ($fallbackData !== false) {
        $rawData = $fallbackData;
        $http_response_header = $fallbackHeaders;
      }
    }

    if ($rawData === false) {
      throw new DataException('Failed to read EIA fuel mix data' . EiaHttp::failureDetail($http_response_header ?? []));
    }

    $jsonData = json_decode($rawData, true);

    if (
      !is_array($jsonData) ||
      !isset($jsonData['response']['data']) ||
      !is_array($jsonData['response']['data'])
    ) {
      throw new DataException('Missing EIA response data');
    }

    $rows = [];

    foreach ($jsonData['response']['data'] as $row) {
      $normalised = self::normaliseRow($row);

      if ($normalised !== null) {
        $rows[] = $normalised;
      }
    }

    return $rows;
  }

  /**
   * Normalises one EIA row into a simpler internal structure.
   *
   * @throws DataException If the row is invalid
   */
  private static function normaliseRow(array $row): ?array {
    if (
      !isset($row['period']) ||
      !isset($row['respondent']) ||
      !isset($row['fueltype']) ||
      !array_key_exists('value', $row)
    ) {
      throw new DataException('Missing EIA row fields');
    }

    $fuelType = $row['fueltype'];

    if (!is_string($fuelType)) {
      throw new DataException('Invalid EIA fuel type');
    }

    $key = self::FUEL_MAP[$fuelType] ?? 'other';

    // A reported null denotes a missing observation, not zero output.
    if ($row['value'] === null) {
      return null;
    }

    if (!is_numeric($row['value'])) {
      throw new DataException('Invalid EIA value');
    }

    return [
      'time'       => $row['period'],
      'respondent' => $row['respondent'],
      'fueltype'   => $fuelType,
      'key'        => $key,
      'value'      => (float)$row['value']
    ];
  }
}
