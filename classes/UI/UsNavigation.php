<?php

namespace KateMorley\Grid\UI;

final class UsNavigation {
  private const PAGES = [
    '' => ['grid', 'Dashboard'],
    'electricity-generation-by-state/' => ['mix', 'State mix'],
    'electricity-prices-by-state/' => ['rates', 'State prices'],
    'methodology/' => ['book', 'Methodology'],
  ];

  // The anchors work without scripts. The drawer enhances the native disclosure.
  public static function output(string $root, string $page, array $sections): void {
    $root = htmlspecialchars($root, ENT_QUOTES, 'UTF-8');
?>
    <header class="site-masthead" aria-label="Site">
      <details class="section-menu">
        <summary class="section-trigger">Sections</summary>
        <div class="section-links" role="navigation" aria-label="On this page">
<?php foreach ($sections as $id => $label) { ?>
          <a href="#<?= htmlspecialchars($id, ENT_QUOTES, 'UTF-8') ?>"><?= htmlspecialchars($label, ENT_QUOTES, 'UTF-8') ?></a>
<?php } ?>
          <a href="#top">Back to top</a>
        </div>
      </details>
      <a class="us-brand" href="<?= $root ?>" aria-label="USPowerData home"><img class="us-brand-mark" src="<?= $root ?>uspowerdata-mark.webp" width="192" height="128" alt=""><span>USPower<span class="us-brand-accent">Data</span></span></a>
    </header>
    <nav class="site-pages" aria-label="Primary">
<?php foreach (self::PAGES as $path => [$icon, $label]) { ?>
      <a class="nav-<?= $icon ?>" href="<?= $root . $path ?>"<?= $path === $page ? ' aria-current="page"' : '' ?>><?= $label ?></a>
<?php } ?>
    </nav>
    <script defer src="<?= $root ?>page-sections.js?v=20261226-1"></script>
<?php if ($page !== '') { ?>
    <script defer src="<?= $root ?>site-analytics.js?v=20261229-2"></script>
<?php } ?>
<?php
  }
}
