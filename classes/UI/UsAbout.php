<?php

namespace KateMorley\Grid\UI;

use KateMorley\Grid\State\UsState;

class UsAbout {
  public static function output(UsState $state): void {
    $sourceLabel = htmlspecialchars(
      (string)($state->latest['source']['label'] ?? 'EIA'),
      ENT_QUOTES,
      'UTF-8'
    );
?>
        <section id="about">
          <h2>About the data</h2>
          <p>Hourly and daily <?= $sourceLabel ?> grid observations cover the Lower 48. Rooftop solar and other resources outside grid operators&rsquo; direct monitoring may be underrepresented.</p>
          <details class="read-more">
            <summary>How do national and country reports fit together?</summary>
            <p>The operating charts and averages use hours or days with a complete demand, net generation and net interchange reading. The dashboard reverses EIA&rsquo;s interchange sign so positive values indicate net imports. Preliminary reports and revisions can leave a difference between the reported balance figures.</p>
            <p>Country reports keep their own reporting hour. When a complete national balance is available for that hour, the reporting difference is the national interchange total minus the sum of the available country reports.</p>
          </details>
          <details class="read-more">
            <summary>Where does storage appear in the fuel mix?</summary>
            <p>Monthly generation includes net pumped storage in its hydroelectric series. The hourly mix displays standalone battery flow separately and includes reported solar-plus-battery and wind-plus-battery totals in Other.</p>
          </details>
        </section>
<?php
  }
}
