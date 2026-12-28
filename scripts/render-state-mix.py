#!/usr/bin/env python3
"""Rebuild the searchable tables offline from EIA Electric Power Annual 3.7–3.22.

Run python3 scripts/render-state-mix.py --write after editing the CSV or profiles.
Without --write, verify the published markup. Never fetch data during deployment.
"""
import argparse
import csv
from decimal import Decimal, ROUND_HALF_UP
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'public'
DIR = ROOT / 'electricity-generation-by-state'
CODES = set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY US'.split())
PROFILES = {
    'CA': 'california-electricity', 'FL': 'florida-electricity', 'IL': 'illinois-electricity',
    'IA': 'iowa-electricity',
    'NY': 'new-york-electricity', 'OH': 'ohio-electricity', 'OR': 'oregon-electricity',
    'PA': 'pennsylvania-electricity', 'TX': 'texas-electricity', 'WA': 'washington-electricity',
}
# Source table columns to combine. Hydro excludes pumped storage.
SOURCES = {
    'Natural gas': ['natural_gas'],
    'Nuclear': ['nuclear'],
    'Coal': ['coal'],
    'Wind': ['wind'],
    'Solar': ['utility_scale_solar_pv', 'solar_thermal'],
    'Hydro': ['conventional_hydro'],
    'Petroleum': ['petroleum_liquids', 'petroleum_coke'],
    'Biomass': ['biomass'],
    'Geothermal': ['geothermal'],
    'Other fossil gas': ['other_fossil_gas'],
    'Other energy': ['other_energy_sources'],
    'Pumped storage': ['net_pumped_storage'],
}


def read_data():
    data = {}
    with (DIR / 'state-generation-2024-2025.csv').open(encoding='utf8', newline='') as stream:
        for row in csv.DictReader(stream):
            code, year = row.pop('area'), row.pop('year')
            name = row.pop('state')
            if code not in CODES or year not in ('2024', '2025') or not name:
                raise ValueError(f'Unexpected area or year {code} {year}')
            area = data.setdefault(code, {'name': name})
            if year in area or name != area['name']:
                raise ValueError(f'Duplicate or inconsistent area {code} {year}')
            record = {}
            for column, value in row.items():
                if value == 'NM' and (code, year, column) == ('RI', '2025', 'conventional_hydro_gwh'):
                    record[column] = None
                else:
                    record[column] = Decimal(value)
                    if not record[column].is_finite():
                        raise ValueError(f'Invalid value {code} {year} {column}')
            total = record['utility_scale_net_gwh']
            if total <= 0 or record['estimated_small_scale_solar_pv_gwh'] < 0:
                raise ValueError(f'Invalid total or small solar estimate {code} {year}')
            mix = {}
            for source, columns in SOURCES.items():
                values = [record[key + '_gwh'] for key in columns]
                mix[source] = None if None in values else sum(values)
            # The published subtotal is a cross-check only. Never count it twice.
            green = sum(mix[key] for key in ('Wind', 'Solar', 'Biomass', 'Geothermal'))
            if abs(green - record['non_hydro_renewables_gwh']) > 3:
                raise ValueError(f'Check renewable components {code} {year}')
            if None not in mix.values() and abs(sum(mix.values()) - total) > 4:
                raise ValueError(f'Check source total {code} {year}')
            area[year] = total, mix
    if set(data) != CODES or any(len(area) != 3 for area in data.values()):
        raise ValueError('Expected both years for all 50 states, DC and the U.S.')
    return data


def percent(amount, total):
    if amount is None:
        return 'N/A'
    value = amount * 100 / total
    if 0 < abs(value) < Decimal('0.1'):
        return '&lt;0.1%' if value > 0 else f'−{abs(value):.1g}%'
    return f"{value.quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)}%".replace('-', '−')


def render(code, area):
    name = escape(area['name'])
    total, mix = area['2025']
    prior, old_mix = area['2024']
    order = sorted(mix, key=lambda key: (mix[key] is not None, mix[key]), reverse=True)
    top = order[0]
    lines = [
        f'<details id="{code}" data-total="{total}">',
        f'<summary><strong>{name}</strong> <span>{top}</span> <b style="--share:{percent(mix[top], total)}">{percent(mix[top], total)}</b></summary>',
        f'<p>Net generation in 2025 was <strong>{total:,} GWh</strong>, compared with {prior:,} GWh in 2024.</p>',
        f'<table aria-label="{name} utility-scale net generation and annual shares">',
        '<thead><tr><th scope="col">Source</th><th scope="col">2025 GWh</th><th scope="col">2025 share</th><th scope="col">2024 share</th></tr></thead>',
        '<tbody>',
    ]
    for key in order:
        amount = mix[key]
        if amount == 0 and old_mix[key] == 0:
            continue
        gwh = f'{amount:,}'.replace('-', '−') if amount is not None else 'N/A'
        lines.append(f'<tr><th scope="row">{key}</th><td>{gwh}</td>'
                     f'<td>{percent(amount, total)}</td><td>{percent(old_mix[key], prior)}</td></tr>')
    lines.append('</tbody></table>')
    if None in mix.values():
        lines.append('<p>2025 hydro is unavailable. EIA marks this figure as not meaningful.</p>')
    if code in PROFILES:
        slug = PROFILES[code]
        if not (ROOT / slug / 'index.html').is_file():
            raise ValueError(f'Missing profile for {code}')
        lines.append(f'<p><a href="../{slug}/">Explore {name} electricity prices, bills and generation</a></p>')
    lines.append('</details>')
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    data = read_data()
    path = DIR / 'index.html'
    html = path.read_text(encoding='utf8')
    for marker, codes in [('states', sorted(CODES - {'US'}, key=lambda c: data[c]['name'])), ('national', ['US'])]:
        start = f'<!-- {marker} -->'
        end = f'<!-- end {marker} -->'
        if html.count(start) != 1 or html.count(end) != 1 or html.index(start) >= html.index(end):
            raise ValueError(f'Missing or ambiguous {marker} section')
        tables = '\n'.join(render(code, data[code]) for code in codes)
        html = html.split(start)[0] + start + '\n' + tables + '\n' + end + html.split(end)[1]
    if args.write:
        path.write_text(html, encoding='utf8')
    elif path.read_text(encoding='utf8') != html:
        raise ValueError('Tables differ from the CSV. Rebuild with --write and review the diff.')
    print('Checked both years, 50 states, DC and U.S. totals.')


if __name__ == '__main__':
    main()
