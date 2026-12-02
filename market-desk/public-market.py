"""Refresh the public AMFI directory or NSE daily chart archive. No account data is read."""
import csv
import gzip
import io
import json
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path

import requests


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        name = temp.name
    try:
        with gzip.open(name, "wt", encoding="utf-8") as out:
            json.dump(value, out, ensure_ascii=False, separators=(",", ":"))
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def directory(path):
    url = "https://portal.amfiindia.com/spages/NAVAll.txt"
    response = requests.get(url, timeout=12)
    response.raise_for_status()
    category = amc = ""
    rows = {}
    dates = []
    for raw in response.content.decode("utf-8-sig", "replace").splitlines():
        line = raw.strip()
        if not line:
            continue
        if ";" not in line:
            if "Schemes" in line:
                category = line.partition("(")[2].rstrip(") ").strip() or line
            else:
                amc = line
            continue
        fields = [s.strip() for s in line.split(";")]
        if len(fields) < 6 or not fields[0].isdigit():
            continue
        try:
            as_of = datetime.strptime(fields[-1], "%d-%b-%Y").date().isoformat()
        except ValueError:
            continue
        rows[fields[0]] = [fields[0], " ".join(s for s in fields[3:-2] if s), amc, category, fields[4] if len(fields)>=8 else "", fields[5] if len(fields)>=8 else ""]
        dates.append(as_of)
    if len(rows) < 1000:
        raise ValueError("Incomplete AMFI directory")
    save(path, {"source": url, "asOf": max(dates), "rows": list(rows.values())})


def equities(path):
    url = "https://archives.nseindia.com/content/equities/EQUITY_L.csv"
    response = requests.get(url, timeout=12)
    response.raise_for_status()
    rows = []
    for raw in csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")), skipinitialspace=True):
        entry = {k.strip(): v.strip() for k, v in raw.items() if k and v}
        if entry.get("SERIES") in ("EQ", "BE", "BZ") and entry.get("SYMBOL") and entry.get("NAME OF COMPANY"):
            rows.append([entry["SYMBOL"], entry["NAME OF COMPANY"]])
    if len(rows)<1000:
        raise ValueError("Incomplete NSE directory")
    save(path, {"source":url, "asOf":date.today().isoformat(), "rows":rows})


def daily_report(args):
    root, session = args
    filename = root / (session.isoformat() + ".json.gz")
    if filename.exists():
        with gzip.open(filename, "rt", encoding="utf-8") as f:
            return session.isoformat(), json.load(f)
    url = "https://archives.nseindia.com/products/content/sec_bhavdata_full_" + session.strftime("%d%m%Y") + ".csv"
    try:
        response = requests.get(url, timeout=7)
        response.raise_for_status()
        records = {}
        for entry in csv.DictReader(io.StringIO(response.text), skipinitialspace=True):
            row = {k.strip(): v.strip() for k, v in entry.items() if k and v}
            if row.get("SERIES") not in ("EQ", "BE", "BZ") or row.get("DATE1") != session.strftime("%d-%b-%Y"):
                continue
            try:
                bar = [float(row[k]) for k in ("OPEN_PRICE", "HIGH_PRICE", "LOW_PRICE", "CLOSE_PRICE", "TTL_TRD_QNTY")]
            except (KeyError, ValueError):
                continue
            if min(bar[:4]) <= 0 or bar[1] < max(bar[0],bar[2],bar[3]) or bar[2] > min(bar[0],bar[3]) or bar[4]<0:
                continue
            if row["SERIES"] == "EQ" or row["SYMBOL"] not in records:
                records[row["SYMBOL"]] = bar
        if len(records) < 1000:
            return session.isoformat(), {}
        save(filename, records)
        return session.isoformat(), records
    except (requests.RequestException, ValueError):
        return session.isoformat(), {}


def archive(path, cutoff):
    target = date.fromisoformat(cutoff)
    sessions = [target-timedelta(days=i) for i in range(58) if (target-timedelta(days=i)).weekday()<5]
    histories = {}
    dates = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for label, records in pool.map(daily_report, [(path.parent / "nse-sessions", d) for d in reversed(sessions)]):
            if records:
                dates.append(label)
            for symbol, bar in records.items():
                histories.setdefault(symbol, []).append([label, *bar])
    if not dates:
        raise ValueError("No NSE daily reports available")
    save(path, {"target": cutoff, "sessions": dates, "histories": histories})


if __name__ == "__main__":
    if sys.argv[1] == "funds":
        directory(Path(sys.argv[2]))
    elif sys.argv[1] == "stocks":
        equities(Path(sys.argv[2]))
    elif sys.argv[1] == "charts":
        archive(Path(sys.argv[2]), sys.argv[3])
