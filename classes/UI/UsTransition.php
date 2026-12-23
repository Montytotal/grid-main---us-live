<?php

namespace KateMorley\Grid\UI;

class UsTransition {
  public static function output(): void {
?>
        <section id="transition" class="data-guide">
          <h2>Understanding the grid</h2>
          <p>National readings from the <a href="https://www.eia.gov/electricity/gridmonitor/">EIA Hourly Electric Grid Monitor</a> typically arrive about a day after the reporting hour. Country reports normally take another day.</p>
          <details id="fuel-groups" class="read-more">
            <summary>Which fuels are grouped together?</summary>
            <p>Fossil fuels include coal, gas and oil. Renewables include solar, wind, hydro and separately reported biomass. Nuclear has its own group. Other includes geothermal and combined solar-plus-battery or wind-plus-battery figures where reported.</p>
          </details>
          <details id="reporting-periods" class="read-more">
            <summary>Why can the charts end on different dates?</summary>
            <p>The day and week use hourly data. The year and all-time views use daily EIA-930 operating data and monthly <a href="https://www.eia.gov/electricity/data/eia923/">EIA-923 generation data</a>. Each series ends at its latest available reading.</p>
          </details>
        </section>
<?php
  }
}
