"""Join passive AMFI plans to dated market disclosures by AMFI code or ISIN."""
import csv
import gzip
import importlib
import io
import json
import re
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import requests

public = importlib.import_module("public-market")
funds = importlib.import_module("fund-comparison")
NSE_REPORTS = "https://www.nseindia.com/all-reports"
NSE_ARCHIVE = "https://archives.nseindia.com/content/cm/"
GROWW = "https://groww.in/mutual-funds/"


def passive_kind(category, name):
    # Fund-of-funds may invest in ETFs but are not exchange-traded or index schemes themselves.
    if re.search(r"fund of funds|\bfofs?\b", category + " " + name, re.I):
        return None
    if re.search(r"\b(?:ETFs?|exchange[ -]traded fund)\b", name, re.I):
        return "ETF"
    if re.search(r"\bindex\b", category + " " + name, re.I):
        return "Index fund"
    return None


def read(path, fallback):
    try:
        with gzip.open(path, "rt", encoding="utf8") as f:
            return json.load(f)
    except (OSError, ValueError, EOFError):
        return fallback


def bounded(call, fallback):
    try:
        return call()
    except (requests.RequestException, ValueError, KeyError, OSError, TypeError, zipfile.BadZipFile):
        return fallback


def market_rows(content, session, wanted):
    archive = zipfile.ZipFile(io.BytesIO(content))
    rows = csv.DictReader(io.TextIOWrapper(archive.open(archive.namelist()[0]), encoding="utf-8-sig"))
    if not {"ISIN", "TradDt", "TckrSymb", "TtlTrfVal", "TtlTradgVol"}.issubset(rows.fieldnames or []):
        raise ValueError("Invalid NSE report")
    quotes = {}
    for r in rows:
        if r["TradDt"] != session:
            raise ValueError("NSE date mismatch")
        code = r["ISIN"]
        if code not in wanted or r.get("SsnId") not in (None, "", "F1"):
            continue
        value, volume = funds.numeric(r["TtlTrfVal"]), funds.numeric(r["TtlTradgVol"])
        ticker = r["TckrSymb"]
        if value is None or volume is None or min(value, volume) < 0 or not ticker:
            continue
        result = quotes.setdefault(code, {"ticker": ticker, "volume": 0, "turnoverCr": 0, "asOf": session})
        if ticker != result["ticker"]:
            raise ValueError("Non-unique NSE ISIN")
        result["volume"] += int(volume)
        result["turnoverCr"] += value / 1e7
    return quotes


def recent_nse(as_of, wanted):
    end = datetime.fromisoformat(as_of).date()
    days = [end-timedelta(days=i) for i in range(7)]
    def report(day):
        if day.weekday() > 4:
            return None
        url = NSE_ARCHIVE+f"BhavCopy_NSE_CM_0_0_0_{day:%Y%m%d}_F_0000.csv.zip"
        response = requests.get(url, timeout=(4, 8))
        response.raise_for_status()
        rows = market_rows(response.content, day.isoformat(), wanted)
        if rows:
            return {"asOf": day.isoformat(), "url": url, "rows": rows}
    for day in days:
        result = bounded(lambda: report(day), None)
        if result:
            return result
    return None


def catalogue(master, snapshot, exchange, prior, observed):
    items = []
    for code, name, amc, category, plan, option, nav_date, nav, structure in master["rows"]:
        if structure != "Open Ended Schemes":
            continue
        kind = passive_kind(category, name)
        if not kind:
            continue
        info = snapshot.get(code, {})
        slug = info.get("search_id")
        given, official = funds.numeric(info.get("nav")), funds.numeric(nav)
        in_window = 0 <= (observed.date()-datetime.fromisoformat(nav_date).date()).days <= 7
        matches = slug and in_window and given is not None and official is not None and abs(given-official)<=max(.00011,official*.00002)
        figures = None
        if matches:
            aum, expense = funds.numeric(info.get("aum")), funds.numeric(info.get("expense_ratio"))
            figures = {"aumCr": aum if aum is not None and aum > 0 else None,
                       "expensePct": expense if expense is not None and 0 <= expense <= 100 else None,
                       "checkedAt": observed.isoformat(), "navDate": nav_date, "url": GROWW+quote(slug,safe="-")}
        previous = prior.get(code, {})
        if not figures:
            figures = previous.get("figures")
        matched = [exchange["rows"][isin] for isin in master.get("isins", {}).get(code, []) if exchange and isin in exchange["rows"]]
        if kind == "ETF" and len(matched) == 1:
            liquidity = {**matched[0], "url": exchange["url"]}
        else:
            liquidity = previous.get("liquidity") if kind == "ETF" else None
        items.append({"code": code,"name": name,"amc": amc,"kind": kind,"navDate": nav_date,
                      "category": category,"plan": "Direct" if re.search(r"\bdirect\b", plan or name, re.I) else
                      "Regular" if kind != "ETF" else "ETF", "nav": official,"figures": figures,"liquidity": liquidity})
    return sorted(items,key=lambda r:(r["name"].lower(),r["code"]))


def update(root):
    target = root / "passive-funds.json.gz"
    previous = read(target,{})
    directory = root / "passive-funds-amfi.json.gz"
    public.directory(directory)
    master = read(directory,{})
    if master["asOf"] < previous.get("asOf", ""):
        raise ValueError("Older AMFI publication")
    wanted = {isin for row in master["rows"] if passive_kind(row[3],row[1]) == "ETF" for isin in master.get("isins",{}).get(row[0],[])}
    with ThreadPoolExecutor(max_workers=2) as pool:
        quotes = pool.submit(recent_nse,master["asOf"],wanted)
        provider = pool.submit(bounded,lambda: funds.pages(active_only=False),{})
        exchange, detail = quotes.result(),provider.result()
    observed = datetime.now(funds.IST)
    items = catalogue(master,detail,exchange,{r["code"]:r for r in previous.get("items",[])},observed)
    if not items:
        raise ValueError("Missing AMFI passive catalogue")
    public.save(target,{"items":items,"asOf":master["asOf"],"checkedAt":observed.isoformat(),
                        "nseDate":exchange["asOf"] if exchange else previous.get("nseDate"),
                        "nseSource":NSE_REPORTS,"source":master["source"],"providerAvailable":bool(detail),"nseAvailable":bool(exchange)})


if __name__ == "__main__":
    update(Path(sys.argv[1]))
