"""Extract a month and the same month one year earlier from EIA's US48 workbook.

Offline editorial tool only. Requires openpyxl and a current time zone database.
Source https://www.eia.gov/electricity/gridmonitor/knownissues/xls/Region_US48.xlsx
Example: python3 scripts/extract-us48-month.py Region_US48.xlsx 2026-11 > candidate.csv
Review the candidate against the dated report before publishing. Do not overwrite
a published snapshot automatically, as EIA can revise earlier observations.
"""
import argparse
import csv
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

EASTERN = ZoneInfo('America/New_York')
HOUR = timedelta(hours=1)
FIELDS = ('Demand', 'Net generation', 'Total interchange', 'NG: NG', 'NG: COL')
OUTPUT = ('hour_end_utc', 'report_date_eastern', 'demand_mwh', 'net_generation_mwh',
          'total_interchange_mwh', 'natural_gas_mwh', 'coal_mwh')


def intervals(month):
    """Key by hour ending UTC so both occurrences of a repeated hour survive."""
    start = month.replace(tzinfo=EASTERN)
    stop = (start + timedelta(days=32)).replace(day=1)
    hour = start.astimezone(timezone.utc)
    while hour < stop.astimezone(timezone.utc):
        yield hour + HOUR, hour.astimezone(EASTERN).date()
        hour += HOUR


def select(rows, dates, hourly):
    header = list(next(rows))
    columns = ['Region', 'Local date', 'Time zone', *FIELDS]
    if hourly:
        columns.append('UTC time')
    if any(header.count(name) != 1 for name in columns):
        raise ValueError('Unexpected EIA workbook columns')
    indices = [header.index(name) for name in columns]
    for row in rows:
        local = row[indices[1]]
        if not isinstance(local, datetime) or local.date() not in dates:
            continue
        region, _, zone, *values = (row[i] for i in indices)
        if region != 'US48' or zone != 'Eastern':
            raise ValueError(f'Unexpected region or time zone on {local.date()}')
        key = local.date()
        if hourly:
            end = values.pop()
            if not isinstance(end, datetime) or end.tzinfo is not None:
                raise ValueError(f'Invalid UTC hour on {key}')
            key = end.replace(tzinfo=timezone.utc)
        if any(type(value) is not int for value in values) or min(values[:2]) <= 0:
            raise ValueError(f'Missing or invalid value at {key}')
        yield key, local.date(), values


def extract(month, hourly, daily):
    expected = dict(intervals(month.replace(year=month.year - 1)))
    expected.update(intervals(month))
    dates = set(expected.values())
    records = {}
    totals = defaultdict(lambda: [0] * len(FIELDS))
    for end, day, values in select(hourly, dates, True):
        if end in records or expected.get(end) != day:
            raise ValueError(f'Duplicate or misaligned hour ending {end}')
        records[end] = values
        for i, value in enumerate(values):
            totals[day][i] += value
    if records.keys() != expected.keys():
        raise ValueError('Incomplete hourly series')
    for day, _, values in select(daily, dates, False):
        if totals.pop(day, None) != values:
            raise ValueError(f'Duplicate or inconsistent daily total on {day}')
    if totals:
        raise ValueError('Incomplete daily series')
    return [(end.strftime('%Y-%m-%dT%H:%M:%SZ'), day.isoformat(), *records[end])
            for end, day in expected.items()]


if __name__ == '__main__':
    from openpyxl import load_workbook

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workbook')
    parser.add_argument('month', type=lambda s: datetime.strptime(s, '%Y-%m'))
    args = parser.parse_args()
    book = load_workbook(args.workbook, read_only=True, data_only=True)
    try:
        result = extract(args.month, book['Published Hourly Data'].values,
                         book['Published Daily Data'].values)
    finally:
        book.close()
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(OUTPUT)
    writer.writerows(result)
