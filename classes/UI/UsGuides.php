<?php

namespace KateMorley\Grid\UI;

class UsGuides {
  public static function output(string $assetPath): void {
    $path = htmlspecialchars($assetPath, ENT_QUOTES, 'UTF-8');
?>
      <section id="explore" class="data-directory">
        <h2>Tools and data guides</h2>
        <div class="data-directory-links">
          <a href="<?= $path ?>electricity-generation-by-state/#state-comparison">
            <strong>Compare state power mixes</strong>
            <span>See how each state generated electricity in 2025 alongside the U.S. average.</span>
          </a>
          <a href="<?= $path ?>electricity-prices-by-state/#calculator">
            <strong>Estimate your electricity bill</strong>
            <span>Enter your monthly usage and compare costs at your state’s 2024 and 2025 rates.</span>
          </a>
          <a href="<?= $path ?>us-electricity-generation/">
            <strong>U.S. electricity generation by source</strong>
            <span>Compare the 2025 U.S. power mix with 2024 and 2015.</span>
          </a>
          <a href="<?= $path ?>us-solar-electricity/">
            <strong>Solar power by state</strong>
            <span>Find out which states led in solar output and which relied on it most in 2025.</span>
          </a>
          <a href="<?= $path ?>us-electricity-demand/">
            <strong>U.S. electricity demand data</strong>
            <span>Learn how the Lower 48 demand series and national balance work.</span>
          </a>
          <a href="<?= $path ?>us-cross-border-electricity-flow/">
            <strong>U.S. electricity imports and exports</strong>
            <span>Compare trade with Canada and Mexico and download ten years of data.</span>
          </a>
        </div>
        <p><a href="<?= $path ?>methodology/">Methodology and data sources</a></p>
      </section>
<?php
  }
}
