<?php

namespace KateMorley\Grid\Data;

/** Safe HTTP diagnostics for EIA requests. Never include URLs or response bodies. */
class EiaHttp {
  public static function statusCode(array $headers): ?int {
    $status = null;

    foreach ($headers as $header) {
      if (preg_match('/^HTTP\/\S+\s+(\d{3})\b/', $header, $matches)) {
        $status = (int)$matches[1];
      }
    }

    return $status;
  }

  public static function failureDetail(array $headers): string {
    $status = self::statusCode($headers);
    return $status === null
      ? ' (no HTTP response)'
      : ' (HTTP ' . $status . ')';
  }
}
