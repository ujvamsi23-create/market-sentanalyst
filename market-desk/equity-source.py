"""Public company observations and AMFI classification for the swing screen."""
import argparse
import calendar
import gzip
import importlib.util
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from io import BytesIO
import json
from pathlib import Path
import re
import sys
from urllib.parse import parse_qs, quote, urlsplit
from xml.etree import ElementTree
from zipfile import ZipFile

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / 'stock-research'))
from server import IST, SourceError, number, parse_screener, symbol, table_rows

AMFI = 'https://www.amfiindia.com/otherdata/categorisation-of-stocks'


def fetch(url):
    response = requests.get(url, timeout=(4, 9), headers={'User-Agent': 'Parallax public research/1.3'})
    response.raise_for_status()
    return response


def membership():
    index = fetch(AMFI).text
    links = re.findall(r'https://portal\.amfiindia\.com/spages/AverageMarketCapitalization(\d{1,2}(?:Jun|Dec)\d{4})\.xlsx', index, re.I)
    dates = [(datetime.strptime(label,'%d%b%Y').date(), label) for label in set(links)]
    date, label = max(pair for pair in dates if pair[0] <= datetime.now(IST).date())
    url = 'https://portal.amfiindia.com/spages/AverageMarketCapitalization'+label+'.xlsx'
    with ZipFile(BytesIO(fetch(url).content)) as archive:
        strings = [''.join(node.itertext()) for node in ElementTree.fromstring(archive.read('xl/sharedStrings.xml'))]
        sheet = ElementTree.fromstring(archive.read('xl/worksheets/sheet1.xml'))
    ranks = {}; members = {}
    for row in sheet.findall('.//{*}row'):
        fields = {}
        for cell in row.findall('{*}c'):
            value = cell.findtext('{*}v')
            if value is not None:
                fields[re.sub(r'\d+', '', cell.get('r'))] = strings[int(value)] if cell.get('t') == 's' else value
        if fields.get('K','').strip().lower() != 'large cap':
            continue
        rank = int(fields['A']); ranks[rank] = fields['C']
        ticker = fields.get('F','').strip()
        if ticker and ticker != '-':
            members[symbol(ticker)] = {'rank':rank, 'isin':fields['C'], 'name':fields['B'].strip()}
    if set(ranks) != set(range(1,101)) or len(members) < 90:
        raise ValueError('Incomplete large-cap workbook')
    end_month = 12 if date.month == 6 else 6
    end_year = date.year if date.month == 6 else date.year+1
    valid_until = datetime(end_year, end_month, calendar.monthrange(end_year,end_month)[1]).date()
    return {'asOf':date.isoformat(),'validUntil':valid_until.isoformat(),'source':url,'members':members}


def company(ticker):
    ticker = symbol(ticker)
    base = 'https://www.screener.in/company/'+quote(ticker,safe='')+'/'
    try:
        return company_page(ticker, base+'consolidated/')
    except requests.HTTPError as err:
        if err.response.status_code != 404:
            raise
    except SourceError:
        pass
    return company_page(ticker, base)


def company_page(ticker, url):
    response = fetch(url)
    soup = BeautifulSoup(response.content,'html.parser')
    tickers = {v for a in soup.select('a[href*="nseindia.com/get-quotes/equity"]') for v in parse_qs(urlsplit(a['href']).query).get('symbol',[])}
    if ticker not in tickers:
        raise ValueError('Company symbol could not be verified')
    profile = parse_screener(response.text, ticker, include_non_march=True)
    ratio = {}
    for node in soup.select('#top-ratios li'):
        label=node.select_one('.name'); value=node.select_one('.number')
        if label and value:
            ratio[label.get_text(' ',strip=True)] = number(value.get_text('',strip=True))
    cf, cfdates = table_rows(soup,'cash-flow')
    cfvalues=next((v for k,v in cf.items() if 'operating activity' in k),[])
    for row in profile['financials']:
        label = row['period']
        i = cfdates.index(label) if label in cfdates else len(cfvalues)
        row['operatingCashFlowCr'] = number(cfvalues[i]) if i<len(cfvalues) else None
    profile.update(source=response.url,accountingBasis='consolidated' if '/consolidated/' in urlsplit(response.url).path else 'standalone',roe=ratio.get('ROE'),bookValue=ratio.get('Book Value'),dividendYield=ratio.get('Dividend Yield'))
    return {key:profile.get(key) for key in ('symbol','name','sector','source','accountingBasis','capturedAt','quoteDate','marketCapCr','pe','price','equityCr','borrowingsCr','roe','bookValue','dividendYield','financials')}


def closes(ticker):
    url='https://query1.finance.yahoo.com/v8/finance/chart/'+quote(ticker+'.NS',safe='')+'?interval=1d&range=6mo'
    chart=fetch(url).json()['chart']['result'][0]
    if chart['meta'].get('symbol')!=ticker+'.NS' or chart['meta'].get('currency')!='INR':
        raise ValueError('Wrong price instrument')
    series={datetime.fromtimestamp(t,IST).date().isoformat():round(v,3) for t,v in zip(chart['timestamp'],chart['indicators']['quote'][0]['close']) if isinstance(v,(int,float)) and v>0}
    return {'source':url,'rows':list(sorted(series.items()))[-80:]}


def build_snapshot():
    universe=membership()
    def retrieve(ticker):
        try:
            profile=company(ticker)
        except (ValueError,TypeError,KeyError,IndexError,SourceError,requests.RequestException):
            profile=None
        try:
            chart=closes(ticker)
        except (ValueError,TypeError,KeyError,IndexError,SourceError,requests.RequestException):
            chart=None
        return ticker,profile,chart
    with ThreadPoolExecutor(max_workers=3) as executor:
        rows=list(executor.map(retrieve,universe['members']))
    return {'classification':universe,'companies':{s:p for s,p,_ in rows if p},'closes':{s:c for s,_,c in rows if c}}


def session(backfill=False, *, market=None, cache=None, now=None):
    """Confirm final closes from dated exchange reports, including weekend sessions."""

    if market is None:
        spec = importlib.util.spec_from_file_location('parallax_public_market', ROOT / 'public-market.py')
        market = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(market)
    if cache is None:
        cache = Path(os.environ['DESK_PRIVATE']) / 'public-cache'
    now = now or datetime.now(IST)
    cutoff = now.date() if (now.hour, now.minute) >= (15, 30) else now.date() - timedelta(days=1)
    dates = [cutoff - timedelta(days=i) for i in reversed(range(110))]
    closed = set()
    special = set(market.SPECIAL_SESSIONS)
    known = set()
    for year in sorted({d.year for d in dates}):
        file = cache / ('nse-cm-holidays-' + str(year) + '.json.gz')
        if not file.exists() or now.timestamp() - file.stat().st_mtime > 86400:
            market.trading_days(cache, max(d for d in dates if d.year == year))
        try:
            with gzip.open(file, 'rt', encoding='utf8') as handle:
                holidays = json.load(handle)
            if isinstance(holidays,dict) and holidays and all(k.startswith(str(year)+'-') and isinstance(v,str) for k,v in holidays.items()):
                known.add(year)
                closed.update(holidays)
                special.update(k for k,v in holidays.items() if 'laxmi pujan' in v.lower() and '*' in v)
        except (OSError, ValueError, EOFError):
            pass
    scheduled = [d.isoformat() for d in dates if d.isoformat() in special or
                 (d.weekday() < 5 and d.isoformat() not in closed)]
    report_dir = cache/'nse-sessions'
    latest = None
    for d in reversed(dates[-12:]):
        label, ticks = market.daily_report((report_dir,d))
        if ticks:
            latest = label
            break
    if backfill and latest:
        required = [d for d in dates if d.isoformat() <= latest and d.isoformat() in scheduled][-50:]
        # daily_report validates existing files and replaces truncated caches.
        with ThreadPoolExecutor(max_workers=3) as pool:
            for _ in pool.map(market.daily_report, ((report_dir,d) for d in required)):
                pass
    verified = set()
    histories = {}
    # Keep only the official closing observations for this screen. Share the
    # existing NSE cache with the chart service, without copying the full exchange universe.
    seed = json.loads((ROOT/'large-cap-observations.json').read_text('utf8'))
    members = set(seed['classification']['members'])
    refreshed = cache/'large-cap-fundamentals.json'
    if refreshed.exists():
        try:
            members.update(json.loads(refreshed.read_text('utf8'))['classification']['members'])
        except (OSError,ValueError,KeyError):
            pass
    for d in dates:
        label=d.isoformat()
        filename=report_dir/(label+'.json.gz')
        if not filename.exists():
            continue
        try:
            with gzip.open(filename,'rt',encoding='utf8') as handle:
                records=json.load(handle)
            if not isinstance(records,dict) or len(records)<1000:
                continue
            verified.add(label)
            for code in members & records.keys():
                bar=records[code]
                if isinstance(bar,list) and len(bar)==5 and isinstance(bar[3],(int,float)) and bar[3]>0:
                    histories.setdefault(code,[]).append([label,bar[3]])
        except (OSError,ValueError,EOFError):
            continue
    if verified:
        latest=max(verified)
    expected=sorted(set(scheduled)|verified)
    return {'cutoff':cutoff.isoformat(),'expected':expected[-1] if cutoff.year in known and expected else None,
            'latest':latest,'calendarKnown':cutoff.year in known and len(expected)>=50 and all(int(d[:4]) in known for d in expected[-50:]),
            'sessions':expected,'histories':histories,'checkedAt':now.isoformat(),
            'calendarSource':market.HOLIDAY_SOURCE+'?type=trading',
            'archiveSource':('https://archives.nseindia.com/products/content/sec_bhavdata_full_'+
                             ''.join(reversed(latest.split('-')))+'.csv') if latest else None}

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('mode',choices=['membership','company','snapshot','session','history'])
    parser.add_argument('ticker',nargs='?')
    args=parser.parse_args()
    if args.mode in ('session','history'):
        payload=session(backfill=args.mode=='history')
    elif args.mode=='snapshot':
        payload=build_snapshot()
    elif args.mode=='membership':
        payload=membership()
    else:
        payload=company(args.ticker)
    print(json.dumps(payload,allow_nan=False,separators=(',',':')))
