"""Build the EV picker from FuelEconomy.gov's unzipped vehicles.csv.

Download the all-model-years file from https://www.fueleconomy.gov/feg/download.shtml.
Compare without writing: python3 scripts/build-ev-catalog.py --check vehicles.csv
Refresh after review: python3 scripts/build-ev-catalog.py vehicles.csv
The initial snapshot was read from a public archive of that CSV during maintenance:
https://raw.githubusercontent.com/Himanshu-1333/Automotive-fuel-efficiency-analysis/ba0e082cf649a38a4130982bbb271db238a6f154/vehicles.csv
Review changes before publishing. The dashboard build never needs this feed.
"""
import argparse
import csv
import json
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / 'public/ev/vehicles.json'


def catalog(source):
    with source.open(encoding='utf-8-sig', newline='') as stream:
        rows = csv.DictReader(stream)
        required = {'fuelType1', 'fuelType2', 'id', 'make', 'model', 'baseModel', 'year', 'range', 'combE'}
        if not required.issubset(rows.fieldnames or []):
            raise ValueError('Expected FuelEconomy.gov vehicles.csv. Check for a maintenance page.')
        cars = [row for row in rows
                if row['fuelType1'] == 'Electricity' and not row['fuelType2']]
    if len(cars) < 1600 or len({row['id'] for row in cars}) != len(cars):
        raise ValueError('Incomplete vehicle file or duplicate EPA IDs')
    names = Counter((r['make'], r['model'], r['year']) for r in cars)
    vehicles = []
    for row in cars:
        make, model, year = row['make'], row['model'], row['year']
        base = row['baseModel'] or model
        if not row['id'].isdigit() or not make.strip() or not model.strip() or not year.isdigit():
            raise ValueError(f"Invalid vehicle {row['id']}")
        # Some official variants share a name and year but have different ranges.
        if names[make, model, year] > 1:
            model += f" ({int(row['range'])} mi range)"
        rate = Decimal(row['combE']).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)
        if not 0 < rate <= 500:
            raise ValueError(f"Invalid combined kWh/100 miles for {row['id']}")
        vehicles.append([make, base, int(year), model, float(rate)])
    if len({tuple(row[:4]) for row in vehicles}) != len(cars):
        raise ValueError('Ambiguous vehicle options')
    return sorted(vehicles)


def check(records, current):
    # Compare exactly what readers select and see, including range disambiguation.
    old = {tuple(row[:4]): row[4] for row in current}
    new = {tuple(row[:4]): row[4] for row in records}
    if len(old) != len(current):
        raise ValueError('Duplicate vehicle in the checked-in catalog')
    missing = old.keys() - new.keys()
    added = new.keys() - old.keys()
    changed = {key for key in old.keys() & new.keys() if old[key] != new[key]}
    matched = len(old) - len(missing) - len(changed)
    print(f'{matched}/{len(old)} ratings match, {len(changed)} changed, '
          f'{len(missing)} missing from source, {len(added)} new in source')
    for key in sorted(missing | added | changed)[:12]:
        print(f'{key}: catalog={old.get(key)}, source={new.get(key)}')
    return not (missing or added or changed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--check', action='store_true', help='Compare only, never update the catalog')
    args = parser.parse_args()
    records = catalog(args.source)
    if args.check:
        if not check(records, json.loads(OUTPUT.read_text(encoding='utf-8'))):
            raise SystemExit('Review the source differences before updating vehicles.json.')
        return
    lines = [json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in records]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text('[\n' + ',\n'.join(lines) + '\n]\n', encoding='utf-8')
    print(f'{len(records)} ratings across {len({r[0] for r in records})} makes')


if __name__ == '__main__':
    main()
