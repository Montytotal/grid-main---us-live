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
            <span>Compare states with the U.S. average and save your selection for next time.</span>
          </a>
          <a href="<?= $path ?>electricity-prices-by-state/#calculator">
            <strong>Estimate your electricity bill</strong>
            <span>Compare your usage at your state’s 2024 and 2025 rates.</span>
          </a>
          <a href="<?= $path ?>us-electricity-generation/">
            <strong>U.S. electricity generation by source</strong>
            <span>Compare the 2025 U.S. power mix with 2024 and 2015.</span>
          </a>
          <a href="<?= $path ?>november-2026-electricity-report/">
            <strong>November 2026 electricity report</strong>
            <span>Why did average demand rise across the Lower 48 while peak demand fell?</span>
          </a>
          <a href="<?= $path ?>us-electricity-demand/">
            <strong>How much electricity does the U.S. use?</strong>
            <span>See the daily average and compare household, commercial and industrial sales.</span>
          </a>
          <a href="<?= $path ?>us-cross-border-electricity-flow/">
            <strong>U.S. electricity imports and exports</strong>
            <span>Compare trade with Canada and Mexico and download ten years of data.</span>
          </a>
        </div>
        <div class="data-guide">
          <h3 id="state-profiles">State electricity profiles</h3>
          <p>Average residential price per kWh in 2025. Choose a state for its bills and power mix.</p>
          <div class="profile-rates" role="group" aria-labelledby="state-profiles">
            <a href="<?= $path ?>california-electricity/">California <span>31.35¢</span></a>
            <a href="<?= $path ?>florida-electricity/">Florida <span>15.21¢</span></a>
            <a href="<?= $path ?>illinois-electricity/">Illinois <span>17.67¢</span></a>
            <a href="<?= $path ?>new-york-electricity/">New York <span>26.39¢</span></a>
            <a href="<?= $path ?>ohio-electricity/">Ohio <span>16.90¢</span></a>
            <a href="<?= $path ?>oregon-electricity/">Oregon <span>15.46¢</span></a>
            <a href="<?= $path ?>pennsylvania-electricity/">Pennsylvania <span>19.29¢</span></a>
            <a href="<?= $path ?>texas-electricity/">Texas <span>15.40¢</span></a>
            <a href="<?= $path ?>washington-electricity/">Washington <span>13.17¢</span></a>
          </div>
          <p><a href="<?= $path ?>electricity-prices-by-state/">EIA rates for all 50 states and DC</a></p>
          <h3 id="source-guides">Generation by source in 2025</h3>
          <div class="source-guides" role="group" aria-labelledby="source-guides">
            <a href="<?= $path ?>us-solar-electricity/"><span class="solar" aria-hidden="true"></span>Solar</a>
            <a href="<?= $path ?>us-wind-electricity/"><span class="wind" aria-hidden="true"></span>Wind</a>
            <a href="<?= $path ?>us-hydropower/"><span class="hydro" aria-hidden="true"></span>Hydropower</a>
            <a href="<?= $path ?>us-nuclear-electricity/"><span class="nuclear" aria-hidden="true"></span>Nuclear</a>
            <a href="<?= $path ?>us-natural-gas-electricity/"><span class="gas" aria-hidden="true"></span>Natural gas</a>
            <a href="<?= $path ?>us-coal-electricity/"><span class="coal" aria-hidden="true"></span>Coal</a>
          </div>
          <p><a href="<?= $path ?>average-electric-bill-by-state/">Average electric bill by state</a> · <a href="<?= $path ?>methodology/">Methodology and data sources</a></p>
        </div>
      </section>
<?php
  }
}
