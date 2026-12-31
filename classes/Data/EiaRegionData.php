<?php

namespace KateMorley\Grid\Data;

class EiaRegionData {
  private const RESPONDENT = 'US48';
  private const TYPES = ['D', 'NG', 'TI'];
  // The hourly charts need 7 days. Keep room for the 72-hour freshness
  // limit plus a day of margin even on the smaller, more patient retry.
  private const SAMPLE_DAYS = 14;
  private const RECOVERY_DAYS = 11;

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
        'header' => implode("\r\n", [
          'User-Agent: USPowerData/1.0 (+https://uspowerdata.com/contact/)',
          'Connection: close',
          'Accept: application/json'
        ])
      ]
    ]);

    // A row limit alone still lets EIA search the entire history before sorting.
    // Use the same UTC reference for both attempts. Daily history has its own reader.
    $now = time();
    $query['end'] = gmdate('Y-m-d\TH', $now);
    foreach ([[self::SAMPLE_DAYS, 20], [self::RECOVERY_DAYS, 120]] as [$days, $timeout]) {
      stream_context_set_option($context, 'http', 'timeout', $timeout);
      // Both endpoints are inclusive, with one row per type per hour.
      $hours = $days * 24;
      $query['start'] = gmdate('Y-m-d\TH', $now - ($hours - 1) * 3600);
      $query['length'] = $hours * count(self::TYPES);
      // On recovery ask for all US48 types in the bounded window. Avoid
      // remote type filtering and sorting. UsLatestOperations orders by hour.
      if ($days === self::RECOVERY_DAYS) {
        unset($query['facets']['type'], $query['sort']);
        $query['length'] = 5000;
      }
      $url = 'https://api.eia.gov/v2/electricity/rto/region-data/data?'
        . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
      $http_response_header = [];
      $started = hrtime(true);
      error_clear_last();
      $rawData = @file_get_contents($url, false, $context);
      // Stream warnings may contain credentials. Only report fixed categories.
      $elapsed = (int)round((hrtime(true) - $started) / 1e6);
      $warning = strtolower(error_get_last()['message'] ?? '');
      $category = match (true) {
        $rawData !== false => 'received',
        EiaHttp::statusCode($http_response_header ?? []) !== null => 'HTTP error',
        str_contains($warning, 'getaddrinfo') => 'DNS failure',
        str_contains($warning, 'crypto'), str_contains($warning, 'ssl') => 'TLS failure',
        str_contains($warning, 'refused') => 'connection refused',
        str_contains($warning, 'timed out') => 'timeout',
        $elapsed >= $timeout * 1000 => 'read budget reached',
        default => 'no response',
      };
      error_log("EIA US48 hourly {$days}d {$category} in {$elapsed} ms");
      if ($rawData !== false || $days === self::RECOVERY_DAYS
          || !self::canRecover($http_response_header ?? [])) {
        break;
      }
      error_log('EIA US48 request failed' . EiaHttp::failureDetail($http_response_header ?? [])
        . '. Trying the 11-day US48 window with local type filtering.');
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

    if ($days === self::RECOVERY_DAYS) {
      $rows = $jsonData['response']['data'];
      $total = $jsonData['response']['total'] ?? null;
      if (!is_numeric($total) || (float)$total !== (float)count($rows)) {
        throw new DataException('Missing EIA regional operating response data');
      }
      $selected = [];
      foreach ($rows as $row) {
        if (!is_array($row) || ($row['respondent'] ?? null) !== self::RESPONDENT
            || !is_string($row['type'] ?? null)) {
          throw new DataException('Missing EIA regional row fields');
        }
        if (in_array($row['type'], self::TYPES, true)) {
          $selected[] = self::normaliseRow($row);
        }
      }
      error_log('EIA US48 recovery returned ' . count($selected) . ' operating rows.');
      return $selected;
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
