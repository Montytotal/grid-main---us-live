<?php

declare(strict_types=1);

use KateMorley\Grid\Data\EiaRegionData;
use KateMorley\Grid\Environment;
use KateMorley\Grid\State\UsState;
use KateMorley\Grid\UI\Favicon;
use KateMorley\Grid\UI\UsAds;
use KateMorley\Grid\UI\UsTabs;
use KateMorley\Grid\UI\UsUI;

spl_autoload_register(static function (string $class): void {
  $prefix = 'KateMorley\\Grid\\';

  if (str_starts_with($class, $prefix)) {
    $classPath = str_replace('\\', '/', substr($class, strlen($prefix)));
    require __DIR__ . '/classes/' . $classPath . '.php';
  }
});

function renderUsPage(UsState $state, string $assetPath): string {
  ob_start();

  try {
    UsUI::output($state, $assetPath);

    return (string)ob_get_contents();
  } finally {
    ob_end_clean();
  }
}

function writeUsArtifact(string $path, string $content): void {
  $directory = dirname($path);

  if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
    throw new RuntimeException('Cannot create directory for ' . basename($path));
  }

  $tempPath = tempnam($directory, '.build-');

  if ($tempPath === false) {
    throw new RuntimeException('Cannot create temporary file for ' . basename($path));
  }

  try {
    if (file_put_contents($tempPath, $content) !== strlen($content)
        || !chmod($tempPath, 0644)
        || !rename($tempPath, $path)) {
      throw new RuntimeException('Cannot write ' . $path);
    }
  } finally {
    if (is_file($tempPath)) {
      unlink($tempPath);
    }
  }

  echo 'Wrote ' . substr($path, strlen(__DIR__) + 1) . PHP_EOL;
}

try {
  $environmentPath = __DIR__ . '/.env';

  if (is_file($environmentPath)) {
    Environment::load($environmentPath);
  }

  if (trim((string)getenv('EIA_API_KEY')) === '') {
    throw new RuntimeException('Set EIA_API_KEY before building the U.S. site.');
  }

  $state = UsState::build();
  if (empty($state->latest['operations']['latest']['balance'])) {
    $diagnostics = $state->latest['operations']['diagnostics'] ?? [];
    fwrite(STDERR, EiaRegionData::balanceFailure($diagnostics) . PHP_EOL);
  }
  $downloads = UsTabs::historyDownloads($state);
  $artifacts = [
    'index.html' => renderUsPage($state, './'),
    'us/index.html' => renderUsPage($state, '../'),
    'favicon.svg' => Favicon::create($state->datum->types),
    'methodology/index.html' => UsTabs::downloadGuide(
      file_get_contents(__DIR__ . '/public/methodology/index.html'), $downloads
    ),
  ] + $downloads;
  $ads = UsAds::adsTxt();

  if ($ads !== null) {
    $artifacts['ads.txt'] = $ads;
  }

  foreach ($artifacts as $file => $content) {
    writeUsArtifact(__DIR__ . '/public/' . $file, $content);
  }
} catch (Throwable $exception) {
  fwrite(STDERR, 'U.S. site build failed. ' . $exception->getMessage() . PHP_EOL);
  exit(1);
}
