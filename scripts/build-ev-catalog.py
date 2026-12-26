"""Build the EV picker from FuelEconomy.gov's unzipped vehicles.csv.

Run python3 scripts/build-ev-catalog.py vehicles.csv after downloading the
all-model-years file from https://www.fueleconomy.gov/feg/download.shtml.
The initial snapshot was read from a public archive of that CSV during maintenance:
https://raw.githubusercontent.com/Himanshu-1333/Automotive-fuel-efficiency-analysis/ba0e082cf649a38a4130982bbb271db238a6f154/vehicles.csv
Review changes before publishing. The dashboard build never needs this feed.
"""
import csv
import json
import sys
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / 'public/ev/vehicles.json'


def catalog(source):
    with source.open(encoding='utf-8-sig', newline='') as stream:
        cars = [row for row in csv.DictReader(stream)
                if row['fuelType1'] == 'Electricity' and not row['fuelType2']]
    if len(cars) < 1600 or len({row['id'] for row in cars}) != len(cars):
        raise ValueError('Incomplete vehicle file or duplicate EPA IDs')
    names = Counter((r['make'], r['model'], r['year']) for r in cars)
    vehicles = []
    for row in cars:
        make, model, year = row['make'], row['model'], row['year']
        base = row['baseModel'] or model
        if not make or not model or not year.isdigit():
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


if __name__ == '__main__':
    records = catalog(Path(sys.argv[1]))
    lines = [json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in records]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text('[\n' + ',\n'.join(lines) + '\n]\n', encoding='utf-8')
    print(f'{len(records)} ratings across {len({r[0] for r in records})} makes')
