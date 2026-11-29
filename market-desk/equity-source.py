"""Public company observations and AMFI classification for the swing screen."""
import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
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
    url = 'https://www.screener.in/company/'+quote(ticker,safe='')+'/consolidated/'
    response = fetch(url)
    soup = BeautifulSoup(response.content,'html.parser')
    tickers = {v for a in soup.select('a[href*="nseindia.com/get-quotes/equity"]') for v in parse_qs(urlsplit(a['href']).query).get('symbol',[])}
    if ticker not in tickers:
        raise ValueError('Company symbol could not be verified')
    profile = parse_screener(response.text, ticker)
    ratio = {}
    for node in soup.select('#top-ratios li'):
        label=node.select_one('.name'); value=node.select_one('.number')
        if label and value:
            ratio[label.get_text(' ',strip=True)] = number(value.get_text('',strip=True))
    cf, cfdates = table_rows(soup,'cash-flow')
    cfvalues=next((v for k,v in cf.items() if 'operating activity' in k),[])
    for row in profile['financials']:
        label = 'Mar '+str(row['year'])
        i = cfdates.index(label) if label in cfdates else len(cfvalues)
        row['operatingCashFlowCr'] = number(cfvalues[i]) if i<len(cfvalues) else None
    profile.update(roe=ratio.get('ROE'),bookValue=ratio.get('Book Value'),dividendYield=ratio.get('Dividend Yield'))
    return {key:profile.get(key) for key in ('symbol','name','sector','source','capturedAt','quoteDate','marketCapCr','pe','price','equityCr','borrowingsCr','roe','bookValue','dividendYield','financials')}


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


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('mode',choices=['membership','company','snapshot'])
    parser.add_argument('ticker',nargs='?')
    args=parser.parse_args()
    if args.mode=='snapshot':
        payload=build_snapshot()
    elif args.mode=='membership':
        payload=membership()
    else:
        payload=company(args.ticker)
    print(json.dumps(payload,allow_nan=False,separators=(',',':')))
