<?php

namespace KateMorley\Grid\UI;

class UsGraph {
  private const SIZE = 500;

  private const SOURCES = [
    'coal' => 'coal',
    'gas' => 'gas',
    'oil' => 'oil',
    'solar' => 'solar',
    'wind' => 'wind',
    'hydro' => 'hydro',
    'nuclear' => 'nuclear',
    'biomass' => 'biomass',
    'other' => 'others',
  ];

  public static function outputUnavailable(string $message): void {
    echo '<div class="us-unavailable-graph"><div>';
    echo htmlspecialchars($message, ENT_QUOTES, 'UTF-8');
    echo "</div></div>\n";
  }

  public static function outputTotal(
    array  $series,
    string $class,
    string $suffix,
    int    $timeStep,
    string $timeFormat,
    int    $decimalPlaces
  ): void {
    $series = self::normaliseSeries($series);

    self::output(
      $series,
      [
        $class => array_map(
          static fn ($point) => (float)($point['total'] ?? 0),
          $series
        )
      ],
      '',
      $suffix,
      $timeStep,
      $timeFormat,
      $decimalPlaces
    );
  }

  public static function outputField(
    array  $series,
    string $field,
    string $class,
    string $suffix,
    int    $timeStep,
    string $timeFormat,
    int    $decimalPlaces,
    bool   $isTransfers = false,
    string $label = 'Electricity history',
    ?string $sampleFormat = null,
    int    $maxGap = 0
  ): void {
    $series = array_values(array_filter(
      self::normaliseSeries($series),
      static fn ($point) => isset($point[$field])
    ));

    self::output(
      $series,
      [
        $class => array_map(
          static fn ($point) => (float)($point[$field] ?? 0),
          $series
        )
      ],
      '',
      $suffix,
      $timeStep,
      $timeFormat,
      $decimalPlaces,
      $isTransfers,
      $label,
      $sampleFormat,
      $maxGap
    );
  }

  public static function outputFields(
    array  $series,
    array  $fields,
    string $suffix,
    int    $timeStep,
    string $timeFormat,
    int    $decimalPlaces,
    bool   $isTransfers = false
  ): void {
    $series = array_values(array_filter(
      self::normaliseSeries($series),
      static fn ($point) => self::hasAnyField($point, array_keys($fields))
    ));
    $lines = [];

    foreach ($fields as $field => $class) {
      $values = array_map(
        static fn ($point) => (float)($point[$field] ?? 0),
        $series
      );

      if (max(array_map('abs', $values ?: [0])) > 0.00001) {
        $lines[$class] = $values;
      }
    }

    self::output(
      $series,
      $lines,
      '',
      $suffix,
      $timeStep,
      $timeFormat,
      $decimalPlaces,
      $isTransfers
    );
  }

  public static function outputSources(
    array  $series,
    string $suffix,
    int    $timeStep,
    string $timeFormat,
    int    $decimalPlaces,
    ?string $sampleFormat = null,
    int    $maxGap = 0
  ): void {
    $series = self::normaliseSeries($series);
    $lines = [];

    foreach (self::SOURCES as $source => $class) {
      $values = array_map(
        static fn ($point) => (float)($point['generation'][$source] ?? 0),
        $series
      );

      if (max($values ?: [0]) > 0.00001) {
        $lines[$class] = $values;
      }
    }

    self::output(
      $series,
      $lines,
      '',
      $suffix,
      $timeStep,
      $timeFormat,
      $decimalPlaces,
      false,
      'Generation by fuel',
      $sampleFormat,
      $maxGap
    );
  }

  private static function output(
    array  $series,
    array  $lines,
    string $prefix,
    string $suffix,
    int    $timeStep,
    string $timeFormat,
    int    $decimalPlaces,
    bool   $isTransfers = false,
    string $label = 'Electricity history',
    ?string $sampleFormat = null,
    int    $maxGap = 0
  ): void {
    if (!$series || !$lines) {
      self::outputUnavailable('No US history is available yet');
      return;
    }

    [$minimum, $maximum, $step] = self::getAxis($lines);
    $positions = self::timePositions($series);

    echo '<div class="graph" tabindex="0" role="group" data-chart-label="';
    echo htmlspecialchars($label, ENT_QUOTES, 'UTF-8');
    echo '" aria-label="';
    echo htmlspecialchars($label . '. Use the arrow keys to inspect reported values.', ENT_QUOTES, 'UTF-8');
    echo '" data-chart-series="';
    echo htmlspecialchars(implode(' ', array_keys($lines)), ENT_QUOTES, 'UTF-8');
    echo '" data-prefix="';
    echo htmlspecialchars($prefix, ENT_QUOTES, 'UTF-8');
    echo '" data-suffix="';
    echo htmlspecialchars($suffix, ENT_QUOTES, 'UTF-8');
    if ($isTransfers) {
      echo '" data-transfers="true';
    }
    echo '">';

    self::outputValueAxis($minimum, $maximum, $step, $prefix, $suffix);
    // A fixed date format is only supplied for daily and monthly records.
    self::outputTimeAxis($series, $positions, $timeStep, $timeFormat, $sampleFormat === null);
    echo '<span class="visually-hidden us-chart-summary" role="status"></span>';

    echo '<svg aria-hidden="true" viewBox="0 0 ';
    echo self::SIZE;
    echo ' ';
    echo self::SIZE;
    echo '" width="';
    echo self::SIZE;
    echo '" height="';
    echo self::SIZE;
    echo '" preserveAspectRatio="none">';

    self::outputLines($series, $positions, $lines, $minimum, $maximum - $minimum, $maxGap);
    self::outputOverlay($series, $positions, $lines, $sampleFormat, $decimalPlaces);

    echo "</svg></div>\n";
  }

  private static function normaliseSeries(array $series): array {
    $series = array_values(array_filter(
      $series,
      static fn ($point) => isset($point['timestamp'])
    ));

    return $series;
  }

  private static function timePositions(array $series): array {
    $first = (int)$series[0]['timestamp'];
    $last = (int)$series[count($series) - 1]['timestamp'];

    if ($last <= $first) {
      return array_fill(0, count($series), self::SIZE / 2);
    }

    return array_map(
      static fn ($point) => 8 + (self::SIZE - 16) * ((int)$point['timestamp'] - $first) / ($last - $first),
      $series
    );
  }

  private static function hasAnyField(array $point, array $fields): bool {
    foreach ($fields as $field) {
      if (isset($point[$field])) {
        return true;
      }
    }

    return false;
  }

  private static function getAxis(array $lines): array {
    $values = [0];

    foreach ($lines as $line) {
      $values = array_merge($values, $line);
    }

    $minimum = min($values);
    $maximum = max($values);
    $range = max(1, $maximum - $minimum);

    if ($range > 2000) {
      $step = 500;
    } elseif ($range > 1000) {
      $step = 200;
    } elseif ($range > 500) {
      $step = 100;
    } elseif ($range > 200) {
      $step = 50;
    } elseif ($range > 100) {
      $step = 20;
    } elseif ($range > 50) {
      $step = 10;
    } elseif ($range > 20) {
      $step = 5;
    } elseif ($range > 10) {
      $step = 2;
    } else {
      $step = 1;
    }

    $bottom = (int)($step * floor($minimum / $step));
    $top = (int)($step * ceil($maximum / $step));

    return [$bottom, $top === $bottom ? $bottom + $step : $top, $step];
  }

  private static function outputValueAxis(
    int    $minimum,
    int    $maximum,
    int    $step,
    string $prefix,
    string $suffix
  ): void {
    echo '<div>';

    for ($label = $maximum; $label >= $minimum; $label -= $step) {
      $zeroClass = $label === 0 ? ' class="axis-zero-label"' : '';

      echo '<div' . $zeroClass . '>';
      if ($label < 0) {
        echo '&minus;';
      }
      echo $prefix;
      echo number_format(abs($label));
      echo $suffix;
      echo '</div><div' . ($label === 0 ? ' class="axis-zero-line"' : '') . '></div>';
    }

    echo '</div>';
  }

  private static function outputTimeAxis(
    array  $series,
    array  $positions,
    int    $step,
    string $format,
    bool   $hourly
  ): void {
    $count = count($series);
    $step = min($step, max(1, (int)floor($count / 4)));
    $offset = (int)ceil($step / 2);

    echo '<div class="us-chart-time-axis" aria-hidden="true">';

    foreach ($series as $index => $point) {
      if (($index + $offset) % $step === 0) {
        echo '<div style="left:';
        echo number_format(100 * $positions[$index] / self::SIZE, 2, '.', '');
        echo '%">';
        echo $hourly
          ? UsStatus::chartTime((int)$point['timestamp'], null, $format)
          : htmlspecialchars(gmdate($format, (int)$point['timestamp']), ENT_QUOTES, 'UTF-8');
        echo '</div>';
      }
    }

    echo '</div>';
  }

  private static function outputLines(
    array $series,
    array $positions,
    array $lines,
    int   $minimum,
    int   $range,
    int   $maxGap
  ): void {
    foreach ($lines as $class => $values) {
      $points = [];

      foreach ($values as $index => $value) {
        if ($index > 0 && $maxGap > 0 && $series[$index]['timestamp'] - $series[$index - 1]['timestamp'] > $maxGap) {
          self::outputLineSegment($class, $points);
          $points = [];
        }

        $points[] = [round($positions[$index], 2), round(self::SIZE * (1 - ($value - $minimum) / $range), 2)];
      }

      self::outputLineSegment($class, $points);
    }
  }

  private static function outputLineSegment(string $class, array $points): void {
    $class = htmlspecialchars($class, ENT_QUOTES, 'UTF-8');

    if (count($points) === 1) {
      [$x, $y] = $points[0];
      echo "<circle class=\"$class\" cx=\"$x\" cy=\"$y\" r=\"4\" fill=\"currentColor\"/>";
    } else {
      $coordinates = implode(' ', array_map(static fn ($point) => implode(',', $point), $points));
      echo "<polyline class=\"$class\" points=\"$coordinates\"/>";
    }
  }

  private static function outputOverlay(
    array  $series,
    array  $positions,
    array  $lines,
    ?string $timeFormat,
    int    $decimalPlaces
  ): void {
    $width = count($series);
    $classes = array_keys($lines);

    foreach ($series as $index => $point) {
      $left = $index === 0 ? 0 : ($positions[$index - 1] + $positions[$index]) / 2;
      $right = $index === $width - 1 ? self::SIZE : ($positions[$index] + $positions[$index + 1]) / 2;
      $first = (int)($point['first_timestamp'] ?? $point['timestamp']);
      $last = (int)($point['last_timestamp'] ?? $first);
      $labels = $timeFormat === null ? UsStatus::chartLabels($first, $last) : [];
      $time = $labels[0] ?? gmdate($timeFormat, $first);
      if (!$labels && $last !== $first) {
        $time .= ' – ' . gmdate($timeFormat, $last);
      }

      echo '<rect x="';
      echo round($left, 2);
      echo '" y="0" width="';
      echo round($right - $left, 2);
      echo '" height="';
      echo self::SIZE;
      if ($labels) {
        echo '" data-utc-start="', gmdate('Y-m-d\TH:i:s\Z', $first);
        echo '" data-utc-end="', gmdate('Y-m-d\TH:i:s\Z', $last);
        echo '" data-zone-times="';
        echo htmlspecialchars(implode('|', $labels), ENT_QUOTES, 'UTF-8');
      }
      echo '" data-time="';
      echo htmlspecialchars($time, ENT_QUOTES, 'UTF-8');
      echo '" data-values="';
      echo implode(' ', array_map(
        static fn ($class) => number_format(
          (float)$lines[$class][$index],
          $decimalPlaces
        ),
        $classes
      ));
      echo '"/>';
    }
  }
}
