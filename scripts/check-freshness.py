#!/usr/bin/env python3
"""Check the age of the EIA observations rendered on USPowerData."""

import argparse
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.request import urlopen


REQUIRED = {"balance", "fuel-mix"}
OBSERVATIONS = REQUIRED | {"demand"}
MAX_AGE = timedelta(hours=72)


class ObservationTimes(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.values = {}
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag != "time":
            return
        attrs = dict(attrs)
        name = attrs.get("data-observation")
        if name not in OBSERVATIONS:
            return
        if name in self.values:
            raise ValueError(f"{name}: duplicate observation")
        value = attrs.get("datetime") or ""
        try:
            timestamp = datetime.fromisoformat(value)
        except ValueError as error:
            raise ValueError(f"{name}: invalid observation timestamp {value!r}") from error
        if timestamp.tzinfo is None:
            raise ValueError(f"{name}: observation timestamp is missing a UTC offset")
        self.values[name] = timestamp


def read_page(source):
    if source.startswith("https://"):
        with urlopen(source, timeout=30) as response:
            return response.read().decode("utf-8")
    return Path(source).read_text(encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("page", nargs="?", default="https://uspowerdata.com/")
    expected = parser.add_mutually_exclusive_group()
    expected.add_argument("--match", help="Require the timestamps to match this generated page")
    expected.add_argument("--expect", help="Require these JSON-encoded observation timestamps")
    parser.add_argument("--json", action="store_true", help="Print just the validated timestamps as JSON")
    args = parser.parse_args()

    try:
        values = ObservationTimes(read_page(args.page)).values
        now = datetime.now(timezone.utc)
        for name in sorted(REQUIRED | values.keys()):
            if name not in values:
                raise ValueError(f"{name}: observation is unavailable")
            timestamp = values[name]
            age = now - timestamp
            if age < -timedelta(minutes=5) or age >= MAX_AGE:
                raise ValueError(f"{name}: observation outside freshness limit ({timestamp.isoformat()})")
            if not args.json:
                print(f"{name}: {timestamp.isoformat()} ({age.total_seconds() / 3600:.1f} hours old)")
        if "demand" in values and values["demand"] <= values["balance"]:
            raise ValueError("Separate demand must be newer than the complete balance")
        if args.match and values != ObservationTimes(read_page(args.match)).values:
            raise ValueError("Published observation times differ from the generated page")
        timestamps = {name: value.isoformat() for name, value in sorted(values.items())}
        if args.expect is not None and timestamps != json.loads(args.expect):
            raise ValueError("Published observation times differ from the generated page")
        if args.json:
            print(json.dumps(timestamps))
    except (OSError, ValueError) as error:
        parser.exit(1, f"Freshness check failed: {error}\n")


if __name__ == "__main__":
    main()
