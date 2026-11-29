"""Read dated public Indian market headlines from Google News RSS."""
import json
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse
from xml.etree import ElementTree

import requests


def headlines():
    response = requests.get(
        "https://news.google.com/rss/search",
        params={"q": "(NSE OR Nifty OR RBI OR SEBI) India markets when:3d",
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


if __name__ == "__main__":
    print(json.dumps(headlines()))
