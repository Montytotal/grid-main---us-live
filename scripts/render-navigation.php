<?php
// Add id="..." data-jump="Short label" to a static page's section or heading.
// Run php scripts/render-navigation.php --write to refresh the shared menu.
use KateMorley\Grid\UI\UsNavigation;

require __DIR__ . '/../classes/UI/UsNavigation.php';
$public = __DIR__ . '/../public/';
$write = in_array('--write', $argv, true);
preg_match_all('~<loc>https://uspowerdata\.com/([^<]+/)</loc>~', file_get_contents($public . 'sitemap.xml'), $routes);
foreach ($routes[1] as $route) {
    $path = $public . $route . 'index.html';
    $html = file_get_contents($path);
    preg_match_all('~\bid="([a-z0-9-]+)" data-jump="([^"]+)"~', $html, $matches, PREG_SET_ORDER);
    $links = [];
    foreach ($matches as [, $id, $label]) {
        if (isset($links[$id])) {
            throw new RuntimeException("Duplicate section $id in $route");
        }
        $links[$id] = html_entity_decode($label, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
    if (!$links) {
        throw new RuntimeException("Missing section links for $route");
    }
    ob_start();
    UsNavigation::output('../', $route, $links);
    $header = ob_get_clean();
    $updated = preg_replace_callback('~^    <header [^>]+>.*?(?=^    <main\b)~ms', fn() => $header, $html, 1, $count);
    if ($count !== 1) {
        throw new RuntimeException("Missing page header for $route");
    }
    if ($updated !== $html) {
        if (!$write) {
            throw new RuntimeException("Stale header for $route. Run php scripts/render-navigation.php --write");
        }
        file_put_contents($path, $updated);
    }
}
echo 'Checked section menus for ' . count($routes[1]) . " static pages.\n";
