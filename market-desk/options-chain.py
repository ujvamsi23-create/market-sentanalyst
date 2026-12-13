"""Read published end-of-day stock option contracts from the NSE UDiFF archive."""
import csv
import importlib
import io
import math
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zipfile import BadZipFile, ZipFile

import requests

save = importlib.import_module("public-market").save
IST = timezone(timedelta(hours=5, minutes=30))
ARCHIVE = "https://archives.nseindia.com/content/fo/"


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else None
    except (ValueError, TypeError):
        return None


def parse(payload, session):
    with ZipFile(io.BytesIO(payload)) as archive:
        reports = [f for f in archive.infolist() if f.filename.lower().endswith(".csv")]
        if len(reports) != 1 or reports[0].file_size > 45_000_000:
            raise ValueError("Unexpected NSE derivatives report")
        with archive.open(reports[0]) as stream:
            reader = csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig"))
            records = {}
            for row in reader:
                if (row.get("TradDt") != session or row.get("FinInstrmTp") != "STO"
                        or row.get("Sgmt") != "FO" or row.get("Src") != "NSE"):
                    continue
                symbol = row.get("TckrSymb", "")
                side = row.get("OptnTp")
                expiry = row.get("FininstrmActlXpryDt") or row.get("XpryDt", "")
                if not re.fullmatch(r"[A-Z0-9][A-Z0-9&._-]{0,31}", symbol) or side not in ("PE", "CE"):
                    continue
                try:
                    if date.fromisoformat(expiry).isoformat() < session:
                        continue
                except ValueError:
                    continue
                strike, lot = (number(row.get(k)) for k in ("StrkPric", "NewBrdLotQty"))
                if not strike or not lot or not lot.is_integer():
                    continue
                trades = number(row.get("TtlNbOfTxsExctd"))
                close = number(row.get("ClsPric")) if trades else None
                spot = number(row.get("UndrlygPric"))
                interest = number(row.get("OpnIntrst"))
                symbol_data = records.setdefault(symbol, {"spot": None, "contracts": []})
                if spot and not symbol_data["spot"]:
                    symbol_data["spot"] = spot
                symbol_data["contracts"].append([expiry, side, strike, int(lot), close if close else None, trades, interest])
            return records


def refresh(file, cutoff):
    for days_ago in range(8):
        day = cutoff - timedelta(days=days_ago)
        name = f"BhavCopy_NSE_FO_0_0_0_{day:%Y%m%d}_F_0000.csv.zip"
        url = ARCHIVE + name
        try:
            response = requests.get(url, timeout=(4, 7))
            response.raise_for_status()
            if len(response.content) > 8_000_000:
                continue
            as_of = day.isoformat()
            data = parse(response.content, as_of)
            if len(data) >= 50:
                save(file, {"asOf": as_of, "source": url, "symbols": data})
                return
        except (requests.RequestException, BadZipFile, ValueError, UnicodeError, OSError):
            continue
    raise ValueError("No recent verified NSE derivatives report")


if __name__ == "__main__":
    refresh(Path(sys.argv[1]), date.fromisoformat(sys.argv[2]))
