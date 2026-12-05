<?php

namespace KateMorley\Grid\UI;

class UsTransition {
  public static function output(): void {
?>
        <section id="transition" class="data-guide">
          <h2>
            Understanding US power grid data
          </h2>
          <h3>What does the latest generation mix show?</h3>
          <p>
            Fuel mix shows the reported shares from fossil fuels, renewables, nuclear and Other. Renewables include solar, wind, hydro and separately reported biomass. Other includes geothermal and combined solar-plus-battery or wind-plus-battery figures where reported.
          </p>
          <h3>How recent is the data?</h3>
          <p>
            Grid observations come from the <a href="https://www.eia.gov/electricity/gridmonitor/">EIA Hourly Electric Grid Monitor</a>. National figures typically arrive about a day after the reporting hour. Country reports normally take another day.
          </p>
          <h3>How do the time ranges compare?</h3>
          <p>
            The day and week use hourly data. The year and all-time views use daily EIA-930 operating data and monthly <a href="https://www.eia.gov/electricity/data/eia923/">EIA-923 generation data</a>. Their end dates can differ. Gaps in the curves show missing reporting intervals.
          </p>
        </section>
<?php
  }
}
