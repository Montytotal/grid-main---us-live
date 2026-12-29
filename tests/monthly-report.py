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
        self.assertIn(f'{4.20 * 1000 / 365:.1f} billion kWh a day', guide)
        gw = 4.20 * 1_000_000 / (365 * 24)
        self.assertIn(f'{gw:.0f} gigawatts ({gw / 1000:.3f} terawatts)', guide)
        self.assertIn(f'{totals[high] / 24_000:.0f} GW', guide)
        peak, day = max((mwh, date) for _, date, mwh, *_ in self.read() if date.startswith('2026-11-'))
        self.assertIn(f'{peak / 1000:.0f} GW on November {int(day[-2:])}', guide)

    def test_trade_guide(self):
        page = ROOT / 'public/us-cross-border-electricity-flow'
        with (page / 'us-electricity-trade-2016-2025.csv').open() as stream:
            row = next(r for r in csv.DictReader(stream) if r['year'] == '2025')
        net = int(row['us_net_imports_mwh'])
        canada = int(row['us_imports_from_canada_mwh']) - int(row['us_exports_to_canada_mwh'])
        self.assertIn(f'{canada / net:.1%} of net imports', (page / 'index.html').read_text())
        self.assertAlmostEqual(net / (4.20e9 / 365), 1, delta=0.1)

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
