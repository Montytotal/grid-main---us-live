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
          <p>
            This is a best-effort public view of <?= $sourceLabel ?> electricity data, not a real-time operational dashboard, live grid telemetry, or a complete national accounting of electricity flows.
          </p>
          <p>
            The past-day and past-week views align EIA-930 US48 demand, net generation, and total net interchange hour by hour before averaging the selected period. EIA records positive interchange as an outflow and negative interchange as an inflow; this site reverses that sign so positive cross-border flow means net imports and negative flow means net exports.
          </p>
          <p>
            The headline cross-border value is read directly from EIA's US48 total-net-interchange field; this site does not calculate it by subtracting generation from demand. Under EIA's sign convention, demand is normally derived as net generation minus total net interchange&mdash;equivalent here to net generation plus net imports. Preliminary reports, revisions, missing values, and aggregation procedures mean the displayed figures may not reconcile exactly.
          </p>
          <p>
            National generation and total interchange normally arrive about one day after the reporting hour. Checked direct-pair interchange with Canada and Mexico normally arrives about two days after operation. The headline and country card share a complete reporting hour when possible. If that hour is unavailable, or is at least three days old and a newer complete balance exists, the headline uses the newest complete national balance. The country card keeps its own reporting time.
          </p>
          <p>
            The EIA-930 data used here cover the Lower 48 states and are supplied by balancing authorities. They do not provide a complete picture of every US electric system, and reported generation can exclude distributed resources, including rooftop solar, or resources that a balancing authority does not directly monitor.
          </p>
          <p>
            The past-year and all-time demand, net-generation, and net-flow figures use the EIA-930 daily US48 series, which begins on 1 January 2019. Daily energy is converted to average power, and the site displays how many reporting days are present; missing days are omitted rather than estimated. A fixed-offset Arizona reporting day is used to avoid daylight-saving days of unequal length. This only sets the daily aggregation boundary.
          </p>
          <p>
            The past-year and all-time generation pies, source tables, and generation graphs use monthly EIA-923 US generation data. The past year means the latest 12 published months, while all time begins with the available series in 2001. EIA-923 is published several months in arrears. These generation-mix sections therefore cover different dates from the EIA-930 operational equation, demand graph, and net-flow graph, and should not be read as one perfectly aligned energy balance.
          </p>
          <p>
            Canada and Mexico are the foreign-country aggregates available for the Lower 48 border. Their rows come from EIA direct-interchange reports and are never invented or forced to equal the national figure. For a timestamp-aligned card, the US48 total is EIA&rsquo;s separately reported total net interchange, and the reporting / reconciliation row is simply that total minus the available country rows; it is not an estimate for another country. Different submissions, anomaly handling, revisions, missing reports, and accounting discrepancies can create this difference.
          </p>
          <p>
            Fossil fuels include coal, natural gas and oil. Renewables include solar, wind, hydroelectric and biomass when EIA reports it separately. Nuclear has its own group. <em>Other</em> includes geothermal, EIA&rsquo;s Other group and any unmapped fuel types. Percentages use the sum of the displayed fuels. The dashboard sets negative generation values to zero before display.
          </p>
          <p>
            Monthly hydroelectric history includes EIA&rsquo;s reported net pumped-storage generation. The national dashboard omits standalone storage charging and discharge, wholesale prices, and carbon-intensity figures.
          </p>
          <p>
            Values may change as the EIA revises data, corrects reporting issues, updates respondent coverage, or categorises fuel types differently over time. Use official grid-operator and EIA data for operational, safety-critical, or market decisions.
          </p>
          <p>
            This is an independent project and is not affiliated with, endorsed by, or officially connected with the EIA or any grid operator.
          </p>
        </section>
<?php
  }
}
