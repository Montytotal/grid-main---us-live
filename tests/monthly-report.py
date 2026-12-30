"""Offline checks for published US48 data and the workbook reader. No Excel dependency."""
import csv
import re
import runpy
import unittest
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / 'public/november-2026-electricity-report'
DEMAND = ROOT / 'public/us-electricity-demand'
END_USE_MWH = 4_295_315_108  # Electric Power Annual, Table 2.2, Total Electric Industry, 2025.
reader = runpy.run_path(str(ROOT / 'scripts/extract-us48-month.py'))
month = datetime(2026, 11, 1)


class NovemberReport(unittest.TestCase):
    def setUp(self):
        self.hourly = [['Region', 'UTC time', 'Local date', 'Time zone', *reader['FIELDS']]]
        totals = defaultdict(lambda: [0] * 5)
        with (REPORT / 'us48-november-2025-2026.csv').open() as stream:
            rows = csv.reader(stream)
            self.assertEqual(tuple(next(rows)), reader['OUTPUT'])
            self.rows = list(rows)
        for stamp, date, *values in self.rows:
            end = datetime.strptime(stamp, '%Y-%m-%dT%H:%M:%SZ')
            day = datetime.fromisoformat(date)
            numbers = list(map(int, values))
            self.hourly.append(['US48', end, day, 'Eastern', *numbers])
            for i, value in enumerate(numbers):
                totals[day][i] += value
        self.daily = [['Region', 'Local date', 'Time zone', *reader['FIELDS']]]
        self.daily.extend(['US48', day, 'Eastern', *values] for day, values in totals.items())

    def read(self):
        return reader['extract'](month, iter(self.hourly), iter(self.daily))

    def test_calendar_and_report(self):
        rows = self.read()
        self.assertEqual([list(map(str, row)) for row in rows], self.rows)
        counts = Counter(r[1] for r in rows)
        self.assertEqual(len(counts), 60)
        self.assertEqual(sorted(d for d in counts if counts[d] == 25), ['2025-11-02', '2026-11-01'])
        html = (REPORT / 'index.html').read_text()
        totals, bands = [], []
        for year in ('2025', '2026'):
            period = [r for r in rows if r[1].startswith(year)]
            self.assertEqual(len(period), 721)
            peak = max(period, key=lambda r: r[2])
            self.assertIn(f'datetime="{peak[0]}"', html)
            self.assertIn(f'{peak[2] / 1000:.1f} GW', html)
            self.assertIn(f'{sum(r[2] for r in period) / 721000:.1f} GW', html)
            demand = [r[2] for r in period]
            bands.append([sum(low <= n < high for n in demand) for low, high in
                          [(0, 400000), (400000, 450000), (450000, 500000), (500000, float('inf'))]])
            totals.append([sum(row[i] for row in period) * (-1 if i == 4 else 1) for i in (2, 3, 5, 6, 4)])
        actual = re.findall(r'<td>(\d+)<span class="track".*?width: ([\d.]+)%', html)
        expected = [n for pair in zip(*bands) for n in pair]
        self.assertEqual([(int(n), float(w) * 4) for n, w in actual], [(n, n) for n in expected])
        for a, b in zip(*totals):
            delta = f'{(b-a)/1e6:+.2f}'.replace('-', '−')
            self.assertIn(f'<td>{a/1e6:.2f}</td><td>{b/1e6:.2f}</td><td>{delta}</td>', html)

    def test_incomplete_or_corrupt_input(self):
        for column, value in [(0, 'OTHER'), (1, self.hourly[2][1]), (2, self.hourly[33][2]),
                              (3, 'Pacific'), (4, None), (5, 0), (6, ''), (7, 0), (8, 0)]:
            with self.subTest(column=column):
                original = self.hourly[1][column]
                self.hourly[1][column] = value
                with self.assertRaises(ValueError):
                    self.read()
                self.hourly[1][column] = original

    def test_demand_guide(self):
        totals = Counter()
        for _, date, mwh, *_ in self.read():
            if date.startswith('2026-11-'):
                totals[date] += mwh
        self.assertEqual(len(totals), 30)
        guide = (ROOT / 'public/us-electricity-demand/index.html').read_text()
        table = guide.split('id="daily-range"', 1)[1].split('</table>', 1)[0]
        low, high = min(totals, key=totals.get), max(totals, key=totals.get)
        self.assertEqual(re.findall(r'<th scope="row">([^<]+)</th><td>([\d.]+)</td>', table), [
            (f'Low · Nov {int(low[-2:])}', f'{totals[low] / 1e6:.2f}'),
            ('Daily average', f'{sum(totals.values()) / len(totals) / 1e6:.2f}'),
            (f'High · Nov {int(high[-2:])}', f'{totals[high] / 1e6:.2f}'),
        ])
        self.assertIn(f'{(totals[high] / totals[low] - 1):.0%} above', guide)
        self.assertIn(f'{END_USE_MWH / 1e6 / 365:.2f} billion kWh a day', guide)
        gw = END_USE_MWH / 1000 / (365 * 24)
        self.assertIn(f'{gw:.0f} gigawatts ({gw / 1000:.3f} terawatts)', guide)
        self.assertIn(f'{totals[high] / 24_000:.0f} GW', guide)
        peak, day = max((mwh, date) for _, date, mwh, *_ in self.read() if date.startswith('2026-11-'))
        self.assertIn(f'{peak / 1000:.0f} GW on November {int(day[-2:])}', guide)

    def test_sector_totals_and_shares(self):
        guide = (DEMAND / 'index.html').read_text()
        name = 'us-electricity-by-sector-2015-2025.csv'
        self.assertIn(f'href="{name}" download', guide)
        with (DEMAND / name).open() as stream:
            rows = [{k: int(v) for k, v in rec.items()} for rec in csv.DictReader(stream)]
        self.assertEqual([r['year'] for r in rows], list(range(2015, 2026)))
        sectors = ('residential', 'commercial', 'industrial', 'transportation')
        for row in rows:
            sales = sum(row[s + '_mwh'] for s in sectors)
            self.assertEqual(sales, row['retail_sales_mwh'])
            self.assertEqual(sales + row['direct_use_mwh'] + row['solar_direct_use_mwh'], row['total_end_use_mwh'])
        current = rows[-1]
        self.assertEqual(current['total_end_use_mwh'], END_USE_MWH)
        retail = current['retail_sales_mwh']
        self.assertEqual(retail, 4_079_909_354)
        for field in ('retail_sales_mwh', 'direct_use_mwh', 'solar_direct_use_mwh', 'total_end_use_mwh'):
            self.assertIn(f'{current[field] / 1e6:,.2f} TWh', guide)
        table = guide.split('id="sector-table"', 1)[1].split('</table>', 1)[0]
        bars = re.findall(r'--share: ([\d.]+%)', guide)
        self.assertEqual(len(bars), len(sectors))
        for key, bar in zip(sectors, bars):
            amount = current[key + '_mwh']
            self.assertEqual(bar, f'{amount / retail:.2%}')
            self.assertIn(f'{key.title()}</th><td>{amount / 1e6:,.2f}</td><td>{bar}</td>', table)
        for amount in [current['residential_mwh'], current['commercial_mwh'] + current['industrial_mwh']]:
            self.assertIn(f'<strong>{amount / retail:.1%}</strong>', guide)
        with (ROOT / 'public/average-electric-bill-by-state/residential-bills-2024-2025.csv').open() as stream:
            bills = {int(r['year']): int(r['residential_sales_mwh']) for r in csv.DictReader(stream) if r['area_code'] == 'US'}
        for row in rows[-2:]:
            self.assertEqual(row['residential_mwh'], bills[row['year']])
            self.assertIn(f"{(row['residential_mwh'] - row['commercial_mwh']) / 1e6:.2f} billion", guide)
        # EIA Electric Power Monthly, Table 5.1, thousand MWh. Keep the months separate.
        self.assertIn(f'{169637 / 415229:.1%} of retail electricity in July 2026', guide)
        self.assertIn(f'{110902 / 332263:.1%} in October', guide)

    def test_trade_guide(self):
        page = ROOT / 'public/us-cross-border-electricity-flow'
        with (page / 'us-electricity-trade-2016-2025.csv').open() as stream:
            row = next(r for r in csv.DictReader(stream) if r['year'] == '2025')
        net = int(row['us_net_imports_mwh'])
        canada = int(row['us_imports_from_canada_mwh']) - int(row['us_exports_to_canada_mwh'])
        self.assertIn(f'{canada / net:.1%} of net imports', (page / 'index.html').read_text())
        self.assertIn(f'{END_USE_MWH / 1e6 / 365:.2f} billion kWh', (page / 'index.html').read_text())
        self.assertAlmostEqual(net / (END_USE_MWH / 365), 1, delta=0.1)

    def test_incomplete_or_duplicate_days(self):
        self.daily.append(self.daily[1])
        with self.assertRaisesRegex(ValueError, 'daily total'):
            self.read()
        self.daily.pop()
        self.daily.pop()
        with self.assertRaisesRegex(ValueError, 'Incomplete daily'):
            self.read()

    def test_missing_hour(self):
        self.hourly.pop()
        with self.assertRaisesRegex(ValueError, 'Incomplete hourly'):
            self.read()


if __name__ == '__main__':
    unittest.main()
