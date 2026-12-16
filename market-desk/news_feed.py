"""Read dated public Indian market headlines from Google News RSS."""
import json
import sys
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse
from xml.etree import ElementTree

import requests


def headlines(query):
    response = requests.get(
        "https://news.google.com/rss/search",
        params={"q": query,
                "hl": "en-IN", "gl": "IN", "ceid": "IN:en"},
        timeout=8,
    )
    response.raise_for_status()
    rows = []
    for item in ElementTree.fromstring(response.content).findall("./channel/item"):
        url = item.findtext("link", "")
        if urlparse(url).hostname != "news.google.com":
            continue
        try:
            published = parsedate_to_datetime(item.findtext("pubDate", "")).astimezone(timezone.utc)
        except (ValueError, TypeError):
            continue
        publisher = item.findtext("source", "")
        title = item.findtext("title", "").removesuffix(" - " + publisher)
        if title and published <= datetime.now(timezone.utc):
            rows.append(dict(title=title, publisher=publisher, url=url, published=published.isoformat()))
    return sorted(rows, key=lambda row: row["published"], reverse=True)


def announcements():
    response = requests.get("https://www.nseindia.com/api/corporate-announcements",
                            params={"index": "equities"}, timeout=6)
    response.raise_for_status()
    rows = []
    for item in response.json():
        try:
            dated = datetime.strptime(item["an_dt"], "%d-%b-%Y %H:%M:%S").replace(
                tzinfo=timezone(timedelta(hours=5, minutes=30)))
            title = f'{item["symbol"]} · {item["sm_name"]} · {item["desc"]}'
            link = item.get("attchmntFile") or ""
            if urlparse(link).hostname not in {"nsearchives.nseindia.com", "archives.nseindia.com", "www.nseindia.com"} or not link.startswith("https://"):
                continue
        except (TypeError, KeyError, ValueError):
            continue
        rows.append(dict(title=title, publisher="NSE filing", url=link, published=dated.isoformat()))
    return sorted(rows, key=lambda row: row["published"], reverse=True)[:1000]


if __name__ == "__main__":
    if sys.argv[1:] == ["announcements"]:
        print(json.dumps(announcements()))
        sys.exit(0)
    query = "(NSE OR Nifty OR RBI OR SEBI) India markets when:3d"
    if sys.argv[1:] == ["macro"]:
        query = "(Brent OR crude OR repo OR RBI OR FOMC OR rupee OR INR OR bond yields) India markets when:3d"
    print(json.dumps(headlines(query)))
