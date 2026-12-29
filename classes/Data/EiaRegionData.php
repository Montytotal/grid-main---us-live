<?php

namespace KateMorley\Grid\Data;

class EiaRegionData {
  private const PAGE_LENGTH = 5000;
  private const RESPONDENT = 'US48';
  private const TYPES = ['D', 'NG', 'TI'];
  // Hourly views cover at most a week. Even recovery leaves a week for delayed reports.
  private const SAMPLE_DAYS = 21;
  private const RECOVERY_DAYS = 14;
  private const RECOVERY_LENGTH = self::RECOVERY_DAYS * 24 * 3;

  /**
   * Fetches recent US-wide EIA hourly operating rows.
   *
   * @throws DataException If the request or response is invalid
   */
  public static function fetchSample(): array {
    $apiKey = getenv('EIA_API_KEY');

    if ($apiKey === false || $apiKey === '') {
      throw new DataException('Missing EIA API key');
    }

    $query = [
      'api_key' => $apiKey,
      'frequency' => 'hourly',
      'data' => ['value'],
      'facets' => ['respondent' => [self::RESPONDENT], 'type' => self::TYPES],
      'sort' => [['column' => 'period', 'direction' => 'desc']],
      'offset' => 0,
    ];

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

    // A row limit alone still lets EIA search the entire history before sorting.
    // Use the same UTC reference for both attempts. Daily history has its own reader.
    $now = time();
    foreach ([self::PAGE_LENGTH => self::SAMPLE_DAYS, self::RECOVERY_LENGTH => self::RECOVERY_DAYS] as $length => $days) {
      $query['start'] = gmdate('Y-m-d\TH', $now - $days * 86400);
      $query['length'] = $length;
      $url = 'https://api.eia.gov/v2/electricity/rto/region-data/data?'
        . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
      $http_response_header = [];
      $rawData = @file_get_contents($url, false, $context);
      if ($rawData !== false || $length === self::RECOVERY_LENGTH
          || !self::canRecover($http_response_header ?? [])) {
        break;
      }
      error_log('EIA US48 request failed' . EiaHttp::failureDetail($http_response_header ?? [])
        . '. Trying one smaller hourly sample.');
      sleep(2);
    }

    if ($rawData === false) {
      throw new DataException('Failed to read EIA regional operating data' . EiaHttp::failureDetail($http_response_header ?? []));
    }

    $jsonData = json_decode($rawData, true);

    if (
      !is_array($jsonData) ||
      !isset($jsonData['response']['data']) ||
      !is_array($jsonData['response']['data'])
    ) {
      throw new DataException('Missing EIA regional operating response data');
    }

    return array_map(
      fn ($row) => self::normaliseRow($row),
      $jsonData['response']['data']
    );
  }

  public static function canRecover(array $headers): bool {
    return in_array(EiaHttp::statusCode($headers), [null, 408, 500, 502, 503, 504], true);
  }

  // Do not forward arbitrary exception messages, request URLs or response bodies to CI.
  public static function balanceFailure(array $diagnostics): string {
    $error = $diagnostics['error'] ?? null;
    if ($error === null) {
      return 'No complete US48 hour for demand, generation and interchange in '
        . (int)($diagnostics['row_count'] ?? 0) . ' regional rows';
    }
    if (is_string($error) && preg_match('/^Failed to read EIA regional operating data \((HTTP [0-9]{3}|no HTTP response)\)$/D', $error, $match)) {
      return 'EIA US48 request failed (' . $match[1] . ')';
    }
    return match ($error) {
      'Missing EIA regional operating response data' => 'Invalid EIA US48 response structure',
      'Missing EIA regional row fields', 'Invalid EIA regional value' => 'Invalid EIA US48 row',
      default => 'EIA US48 processing failed',
    };
  }

  /**
   * Normalises one EIA regional row.
   *
   * @throws DataException If the row is invalid
   */
  private static function normaliseRow(array $row): array {
    if (
      !isset($row['period']) ||
      !isset($row['type']) ||
      !isset($row['value'])
    ) {
      throw new DataException('Missing EIA regional row fields');
    }

    if (!is_numeric($row['value'])) {
      throw new DataException('Invalid EIA regional value');
    }

    return [
      'time'  => (string)$row['period'],
      'type'  => (string)$row['type'],
      'value' => (float)$row['value']
    ];
  }
}
