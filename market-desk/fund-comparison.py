"""Compare published active equity Direct Growth plans using their AMFI identifiers."""
import gzip
import importlib
import json
import math
import re
import sys
import threading
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import quote

import requests
from bs4 import BeautifulSoup, SoupStrainer

public = importlib.import_module("public-market")
IST = timezone(timedelta(hours=5, minutes=30))
LIST = "https://groww.in/v1/api/search/v1/derived/scheme"
PAGE = "https://groww.in/mutual-funds/"
RULES = ("AUM", "Age", "Expense ratio", "Sortino", "Alpha", "Category return")
PRIORITY = ("Mid Cap", "Small Cap", "Flexi Cap")


def numeric(value):
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (TypeError, ValueError):
        return None


def group_for(category):
    match = re.fullmatch(r"Equity Schemes?\s*-\s*(.+)", category, re.I)
    if not match:
        return category.strip()
    group = re.sub(r"\s+Fund$", "", match[1], flags=re.I).strip()
    return "ELSS" if group.startswith("ELSS") else group


def pages(active_only=True):
    items = {}
    page = 0
    size = 500
    while True:
        response = requests.get(LIST, params={"doc_type":"scheme","page":page,"size":size}, timeout=15)
        response.raise_for_status()
        data = response.json()
        rows = data["content"]
        for row in rows:
            if not active_only or (row.get("plan_type")=="Direct" and row.get("scheme_type")=="Growth"):
                items[str(row["scheme_code"])] = row
        page += 1
        if page * size >= int(data["total_results"]):
            return items
        if not rows or page>50:
            raise ValueError("Incomplete scheme directory")


def age_ok(inception, as_of):
    if not inception:
        return None
    born = date.fromisoformat(inception)
    anniversary = born.replace(year=born.year+5, day=28 if born.month==2 and born.day==29 else born.day)
    return date.fromisoformat(as_of)>anniversary


def classify(row, average):
    metrics = row["metrics"]
    def gate(key, compare):
        value = metrics.get(key)
        return None if value is None else compare(value)
    checks = [gate("aum",lambda v:v>500), age_ok(metrics.get("inception"),row["navDate"]),
              gate("ter",lambda v:v<1),gate("sortino",lambda v:v>0.01),gate("alpha",lambda v:v>1),
              gate("return3y",lambda v:v>average) if average is not None else None]
    row["failed"] = [name for name,v in zip(RULES,checks) if v is False]
    row["missing"] = [name for name,v in zip(RULES,checks) if v is None]
    return "excluded" if row["failed"] else "unverified" if row["missing"] else "qualified"


def detail(record, cache, stop):
    code, slug, signature = record
    prior = cache.get(code,{})
    same=prior.get("signature")==signature
    headers={"If-None-Match":prior["etag"]} if same and prior.get("etag") else {}
    if stop.is_set():
        return {}
    try:
        response = requests.get(PAGE+quote(slug,safe="-"), headers=headers,timeout=(4,8))
        if response.status_code==304 and same:
            return prior
        if response.status_code==429:
            stop.set()
        response.raise_for_status()
        tag = BeautifulSoup(response.content,"html.parser",parse_only=SCRIPT_ONLY).find("script",id="__NEXT_DATA__")
        fund = json.loads(tag.string)["props"]["pageProps"]["mfServerSideData"]
        stats = next(v for v in fund["return_stats"] if str(v["scheme_code"])==code)
        nav_date = datetime.strptime(fund["nav_date"],"%d-%b-%Y").date().isoformat()
        if str(fund["scheme_code"])!=code or nav_date!=signature[0]:
            return {}
        launch = fund.get("allotment_date") or fund.get("launch_date")
        try:
            inception = date.fromisoformat(launch[:10]).isoformat()
        except (TypeError, ValueError):
            inception = datetime.strptime(launch,"%d-%b-%Y").date().isoformat() if launch else None
        return {"day":datetime.now(IST).date().isoformat(),"signature":signature,"etag":response.headers.get("ETag"),"inception":inception,
                "sortino":numeric(stats.get("sortino_ratio")),"alpha":numeric(stats.get("alpha")),
                "benchmark":fund.get("benchmark_name") or fund.get("benchmark")}
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError, StopIteration):
        return {}


SCRIPT_ONLY = SoupStrainer("script",id="__NEXT_DATA__")


def comparison_date(rows):
    """Use the largest matched date cohort, preferring the newer date for ties."""
    cohorts = Counter(row["navDate"] for row in rows if row["metrics"]["return3y"] is not None)
    if not cohorts:
        return None
    return max(cohorts, key=lambda day: (cohorts[day], day))


def compare(root):
    root.mkdir(parents=True,exist_ok=True)
    directory = root/"fund-comparison-directory.json.gz"
    public.directory(directory)
    with gzip.open(directory,"rt",encoding="utf8") as f:
        master=json.load(f)
    snapshot=pages()
    groups={}
    passive={}
    today=datetime.now(IST).date()
    for code,name,amc,category,plan,option,nav_date,nav,structure in master["rows"]:
        group=group_for(category)
        if structure!="Open Ended Schemes":
            continue
        if re.search(r"\b(?:index|etfs?)\b", category+" "+name, re.I):
            passive[category]=passive.get(category,0)+1
            continue
        if not group or not re.search(r"\bdirect\b",plan or name,re.I) or not re.search(r"\bgrowth\b",option or name,re.I):
            continue
        info=snapshot.get(code,{})
        # Some liquid funds publish weekend NAVs. Each category has its own comparable date cohort.
        fresh=0 <= (today-date.fromisoformat(nav_date)).days <= 7
        slug=info.get("search_id","")
        listed_nav=numeric(info.get("nav"))
        official_nav=numeric(nav)
        usable=fresh and bool(slug) and listed_nav is not None and official_nav is not None and abs(listed_nav-official_nav)<=max(0.00011,official_nav*0.00002)
        metrics={k:numeric(info.get(field)) if usable else None for k,field in
                 [("aum","aum"),("ter","expense_ratio"),("return3y","return3y")]}
        groups.setdefault(group,[]).append({"code":code,"name":name,"amc":amc,"navDate":nav_date,
            "metrics":metrics,"slug":slug,"source":PAGE+quote(slug,safe="-") if slug else None})
    cache_file=root/"fund-comparison-facts.json.gz"
    try:
        with gzip.open(cache_file,"rt",encoding="utf8") as f:
            cache=json.load(f)
    except (ValueError,OSError,EOFError):
        cache={}
    tasks={}
    dates={}
    ordered = sorted(groups,key=lambda g:(PRIORITY.index(g) if g in PRIORITY else len(PRIORITY),g))
    for group in ordered:
        rows=groups[group]
        tasks[group]=[]
        selected=comparison_date(rows)
        dates[group]=selected
        for row in rows:
            if row["navDate"]!=selected:
                row["metrics"]={key:None for key in row["metrics"]}
        values=[r["metrics"]["return3y"] for r in rows if r["metrics"]["return3y"] is not None]
        average=sum(values)/len(values) if values else None
        for row in rows:
            row["categoryReturn"]=average
            if classify(row,average)=="unverified" and row["slug"] and row["metrics"]["return3y"] is not None:
                m=row["metrics"]
                tasks[group].append((row["code"],row["slug"],[row["navDate"],m["aum"],m["ter"],m["return3y"]]))
    if not any(dates.values()):
        raise ValueError("No current matched return data")
    stop=threading.Event()
    facts={}
    completed=set()

    def save(name, pending=False):
        segments=[]
        for group in ordered:
            rows=[]
            for original in groups[group]:
                row={key:value for key,value in original.items() if key!="slug"}
                entry=facts.get(row["code"],{})
                row["metrics"]={**row["metrics"],**{k:entry.get(k) for k in ("inception","sortino","alpha")}}
                row["benchmark"]=entry.get("benchmark")
                row["status"]=classify(row,row["categoryReturn"])
                rows.append(row)
            passed=sorted((r for r in rows if r["status"]=="qualified"),key=lambda r:(-r["metrics"]["return3y"],-r["metrics"]["alpha"],-r["metrics"]["sortino"],r["metrics"]["ter"],r["code"]))
            rest=sorted((r for r in rows if r["status"]!="qualified"),key=lambda r:r["name"])
            segments.append({"name":group,"asOf":dates[group],"total":len(rows),"covered":sum(r["metrics"]["return3y"] is not None for r in rows),
                             "unknown":sum(r["status"]=="unverified" for r in rows),"average":rows[0]["categoryReturn"],
                             "ranked":passed,"others":rest,"pending":pending and group not in completed})
        public.save(root/name,{"asOf":max(day for day in dates.values() if day),"checkedAt":datetime.now(timezone.utc).isoformat(),
                    "universe":len(master["rows"]),"passive":passive,"segments":segments,"rateLimited":stop.is_set(),"progress":pending})

    progress="fund-comparison-progress.json.gz"
    save(progress,True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for group in PRIORITY:
            if group not in tasks:
                continue
            batch=tasks[group]
            facts.update(zip((t[0] for t in batch),pool.map(lambda t:detail(t,cache,stop),batch)))
            completed.add(group)
            save(progress,True)
        rest=[task for group in ordered if group not in completed for task in tasks[group]]
        facts.update(zip((t[0] for t in rest),pool.map(lambda t:detail(t,cache,stop),rest)))
    cache.update({code:entry for code,entry in facts.items() if entry})
    public.save(cache_file,cache)
    save("fund-comparison.json.gz")


if __name__=="__main__":
    compare(Path(sys.argv[1]))
