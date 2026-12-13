"""Local-only Indian stock research service. No accounts, keys or trading actions.

Run: python server.py --open
External data: NSE equity master / optional official MCP; Yahoo chart;
Screener public consolidated annual tables (not an official API).
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import os
import re
import secrets
import statistics
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent
STATE = ROOT / 'market-data.json'
CACHE = ROOT / 'cache'
IST = timezone(timedelta(hours=5, minutes=30))
NSE_MASTER = 'https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv'
MCP_URLS = {'live': 'https://mcp.nseindia.in/cmmkt/mcp', 'history': 'https://mcp.nseindia.in/bhavcopy/cm/mcp'}
TOKEN = secrets.token_urlsafe(24)
LOCK = threading.RLock()
ACTIVE_COMPANIES = {}
JOB_LOCK = threading.Lock()
STOP = threading.Event()
JOB = {'running': False, 'done': 0, 'total': 0, 'errors': [], 'message': 'Ready', 'current': None}
PORT = 8771
DATA = None
USER_AGENT = 'StockResearchPersonal/2.0 (educational local dashboard)'


def today():
    return datetime.now(IST).date().isoformat()


def now():
    return datetime.now(timezone.utc).isoformat()


def number(text):
    if text is None:
        return None
    text = str(text).replace(',', '').replace('%', '').replace('₹', '').replace('\u2212', '-').strip()
    if not re.fullmatch(r'-?\d+(?:\.\d+)?', text):
        return None
    value = float(text)
    return value if math.isfinite(value) else None


def symbol(value):
    value = str(value).strip().upper()
    if not re.fullmatch(r'[A-Z0-9&_.-]{1,32}', value):
        raise ValueError('Invalid NSE ticker')
    return value


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), encoding='utf-8')
    temp.replace(path)


def load_data():
    global DATA
    with LOCK:
        if DATA is None:
            p = STATE if STATE.exists() else ROOT / 'stock-universe.json'
            DATA = json.loads(p.read_text(encoding='utf-8-sig'))
        return DATA


def save():
    with LOCK:
        atomic_json(STATE, load_data())


class SourceError(Exception):
    pass


def get(url, ttl=0):
    """Fixed-provider requests only. HTTP failures are never cached as successes."""
    import hashlib
    key = hashlib.sha256(url.encode()).hexdigest()
    path = CACHE / (key + '.json')
    if ttl and path.exists():
        cached = json.loads(path.read_text(encoding='utf-8'))
        if time.time() - cached['saved'] < ttl:
            return cached['text']
    try:
        r = requests.get(url, headers={'User-Agent': USER_AGENT, 'Accept': '*/*'}, timeout=(6, 15))
        r.raise_for_status()
        content = r.content
    except requests.exceptions.SSLError as exc:
        if sys.platform != 'win32':
            raise SourceError(f'{urllib.parse.urlsplit(url).hostname}: certificate or TLS connection unavailable') from exc
        # Windows curl uses the OS TLS provider and certificate store.
        try:
            curl = str(Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'curl.exe')
            content = subprocess.run([curl, '--fail', '--silent', '--show-error', '--connect-timeout', '6',
                                      '--max-time', '15', '--max-filesize', '15000000', '--user-agent', USER_AGENT,
                                      '--proto', '=https', '--', url], check=True, timeout=17, capture_output=True,
                                     creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)).stdout
        except (OSError, subprocess.SubprocessError) as fallback:
            raise SourceError(f'{urllib.parse.urlsplit(url).hostname}: TLS connection unavailable') from fallback
    except requests.RequestException as exc:
        raise SourceError(f'{urllib.parse.urlsplit(url).hostname}: {type(exc).__name__}: {exc}') from exc
    if len(content) > 15_000_000:
        raise SourceError('Provider response exceeds size limit')
    text = content.decode('utf-8-sig', errors='replace')
    if ttl:
        atomic_json(path, {'saved': time.time(), 'url': url, 'text': text})
    return text


def parse_master(text):
    rows = list(csv.DictReader(io.StringIO(text)))
    result = []
    seen = set()
    for raw in rows:
        row = {str(k).strip().upper(): str(v).strip() for k, v in raw.items()}
        if row.get('SERIES') not in ('EQ', 'BE', 'BZ'):
            continue
        try:
            s = symbol(row.get('SYMBOL', ''))
        except ValueError:
            continue
        if s not in seen:
            result.append({'symbol': s, 'name': row.get('NAME OF COMPANY', s), 'series': row['SERIES'], 'isin': row.get('ISIN NUMBER')})
            seen.add(s)
    if not result:
        raise SourceError('Equity-master CSV did not contain supported NSE equity rows')
    return result


def refresh_universe():
    rows = parse_master(get(NSE_MASTER, ttl=86400))
    # Guard against a provider error page or truncated security master.
    if len(rows) < 1000:
        raise SourceError(f'Unexpectedly small NSE master ({len(rows)}); previous universe retained')
    with LOCK:
        d = load_data()
        existing = {c['symbol']: c for c in d['companies']}
        d['universe'] = [r['symbol'] for r in rows]
        d['companies'] = [dict(r, **{k: v for k, v in existing.get(r['symbol'], {}).items() if k not in r}) for r in rows]
        for c in d['companies']:
            c.setdefault('financials', [])
        d.update(asOf=today(), universeSource=NSE_MASTER, universeDate=today(), universeScope='NSE equity master; EQ, BE, BZ; excludes BSE-only and SME master')
        save()
    return {'count': len(rows), 'source': NSE_MASTER, 'retrievedAt': now()}


def table_rows(soup, section):
    parent = soup.find(id=section)
    table = parent.find('table') if parent else None
    if not table:
        return {}, []
    header = [x.get_text(' ', strip=True) for x in table.select('thead tr th')]
    rows = {}
    for tr in table.select('tbody tr'):
        cells = [x.get_text(' ', strip=True) for x in tr.find_all(['td', 'th'], recursive=False)]
        if len(cells) > 1:
            label = re.sub(r'\s+', ' ', cells[0]).replace('+', '').strip().lower()
            rows[label] = cells[1:]
    return rows, header[1:]


def parse_screener(html, ticker, captured=None, *, include_non_march=False):
    captured = captured or today()
    soup = BeautifulSoup(html, 'html.parser')
    pl, dates = table_rows(soup, 'profit-loss')
    bs, bsdates = table_rows(soup, 'balance-sheet')
    ratios, rdates = table_rows(soup, 'ratios')
    if not dates or not pl:
        raise SourceError('Public annual financial table unavailable; login/challenge pages are not bypassed')
    def cell(rows, labels, index):
        for label in labels:
            a = rows.get(label)
            if a is not None and index < len(a):
                return number(a[index])
        return None
    history = []
    for i, date in enumerate(dates):
        # The legacy score uses only March year ends. Research profiles can
        # display the fiscal period actually printed on each annual statement.
        match = re.fullmatch(r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})', date)
        if not match or (not include_non_march and match[1] != 'Mar'):
            continue
        sales = cell(pl, ['sales', 'revenue'], i)
        pat = cell(pl, ['net profit'], i)
        pbt = cell(pl, ['profit before tax'], i)
        op = cell(pl, ['operating profit'], i)
        payout = cell(pl, ['dividend payout %'], i)
        j = rdates.index(date) if date in rdates else None
        history.append({'year': int(match[2]), 'sales': sales, 'pat': pat,
                        'opm': 100 * op / sales if op is not None and sales and sales > 0 else cell(pl, ['opm %'], i),
                        'roce': cell(ratios, ['roce %'], j) if j is not None else None,
                        'tax': pbt - pat if pbt is not None and pat is not None else None,
                        'dividend': pat * payout / 100 if pat is not None and payout is not None else None,
                        'price': None})
        if include_non_march:
            history[-1]['period'] = date
    if not history:
        raise SourceError('No March financial year ends; this screen requires a separate fiscal-calendar mapping')
    top = {}
    for li in soup.select('#top-ratios li'):
        name = li.select_one('.name')
        value = li.select_one('.number')
        if name and value:
            top[re.sub(r'\s+', ' ', name.get_text(' ', strip=True)).lower()] = number(value.get_text('', strip=True))
    sector_links = [a for a in soup.select('a[href]') if re.fullmatch(r'/market/(?:[A-Z0-9]+/)+', a.get('href', ''))]
    sector = sector_links[-1].get_text(' ', strip=True) if sector_links else None
    quote_date = None
    # Date taken from the visible quote label, never assigned the retrieval date.
    text = soup.get_text(' ', strip=True)
    date_match = re.search(r'(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s+(20\d{2}))?\s*[-–]?\s*(?:close price|\d{1,2}:\d{2})', text, re.I)
    if date_match:
        day, month, year = date_match.groups()
        dt = datetime.strptime(f'{day} {month} {year or captured[:4]}', '%d %b %Y').date()
        if not year and dt.isoformat() > captured:
            dt = dt.replace(year=dt.year - 1)
        quote_date = dt.isoformat()
    latest_date = history[-1].get('period', 'Mar ' + str(history[-1]['year']))
    i = bsdates.index(latest_date) if latest_date in bsdates else None
    capital = cell(bs, ['equity capital', 'share capital'], i) if i is not None else None
    reserves = cell(bs, ['reserves'], i) if i is not None else None
    heading = soup.find('h1')
    return {'symbol': ticker, 'name': heading.get_text(' ', strip=True) if heading else ticker,
            'sector': sector, 'source': f'https://www.screener.in/company/{urllib.parse.quote(ticker, safe="")}/consolidated/',
            'capturedAt': captured, 'financialsCapturedAt': captured, 'financials': history[-10:],
            'marketCapCr': top.get('market cap'), 'price': top.get('current price'), 'pe': top.get('stock p/e'),
            'equityCr': capital + reserves if capital is not None and reserves is not None else None,
            'borrowingsCr': cell(bs, ['borrowings'], i) if i is not None else None,
            'quoteDate': quote_date, 'quoteSource': 'Screener public quote; delayed; visible date',
            'accountingBasis': 'consolidated', 'dividendBasis': 'PAT × reported payout; approximation',
            'taxBasis': 'PBT minus PAT; accounting tax expense, not cash tax',
            'roceBasis': 'Screener reported annual ROCE; may differ from original tool',
            'peerPe': None, 'peerCount': 0}


def parse_yahoo_chart(payload):
    chart = payload.get('chart', {})
    if chart.get('error') or not chart.get('result'):
        raise SourceError('Yahoo chart has no usable result')
    r = chart['result'][0]
    meta = r.get('meta', {})
    quote_time = meta.get('regularMarketTime')
    date = datetime.fromtimestamp(quote_time, IST).date().isoformat() if isinstance(quote_time, (int, float)) else None
    quote_timestamp = datetime.fromtimestamp(quote_time, timezone.utc).isoformat() if isinstance(quote_time, (int, float)) else None
    quotes = r.get('indicators', {}).get('quote', [{}])[0].get('close', [])
    annual = {}
    for ts, value in zip(r.get('timestamp', []), quotes):
        dt = datetime.fromtimestamp(ts, IST)
        if dt.month == 3 and isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
            annual[dt.year] = value
    price = meta.get('regularMarketPrice')
    if not isinstance(price, (int, float)) or not math.isfinite(price) or price <= 0:
        price = None
    return {'price': price, 'quoteDate': date, 'quoteTimestamp': quote_timestamp,
            'currency': meta.get('currency'), 'annual': annual}


def fetch_company(ticker):
    ticker = symbol(ticker)
    with LOCK:
        old = next((dict(c) for c in load_data()['companies'] if c['symbol'] == ticker), {})
    errors = []
    base = None
    try:
        url = f'https://www.screener.in/company/{urllib.parse.quote(ticker, safe="")}/consolidated/'
        base = parse_screener(get(url, ttl=3600), ticker)
    except (SourceError, ValueError) as exc:
        errors.append(str(exc))
    if base is None:
        if not old.get('financials'):
            raise SourceError('; '.join(errors) or 'No annual financial history returned')
        base = {**old, 'financials': [dict(r) for r in old['financials']]}
    base['financialRefresh'] = 'cached' if errors else 'public'
    try:
        url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + urllib.parse.quote(ticker + '.NS', safe='') + '?range=10y&interval=1mo'
        y = parse_yahoo_chart(json.loads(get(url, ttl=180)))
        if y['currency'] != 'INR':
            raise SourceError('Yahoo response currency is not INR')
        if y['price'] and y['quoteDate']:
            prev = base.get('price')
            if prev and prev > 0:
                factor = y['price'] / prev
                for key in ('pe', 'marketCapCr'):
                    if isinstance(base.get(key), (int, float)):
                        base[key] *= factor
            base.update(price=y['price'], quoteDate=y['quoteDate'], quoteTimestamp=y['quoteTimestamp'],
                        quoteSource='Yahoo chart (unofficial, potentially delayed)', quoteCapturedAt=today())
        for row in base.get('financials', []):
            if row['year'] in y['annual']:
                row['price'] = y['annual'][row['year']]
        base['priceHistorySource'] = 'Yahoo monthly March close; adjustment basis must be checked against corporate actions'
    except (SourceError, ValueError, KeyError) as exc:
        errors.append(str(exc))
    retained = set()
    previous = {r['year']: r for r in old.get('financials', [])}
    for row in base.get('financials', []):
        old_row = previous.get(row['year'], {})
        if base.get('accountingBasis') and old.get('accountingBasis') and base['accountingBasis'] != old['accountingBasis']:
            old_row = {key: value for key, value in old_row.items() if key in ('year', 'price')}
        for key, value in old_row.items():
            if value is not None and row.get(key) is None:
                row[key] = value
                retained.add(key)
    if not base.get('accountingBasis') or not old.get('accountingBasis') or base['accountingBasis'] == old['accountingBasis']:
        years = {r['year'] for r in base.get('financials', [])}
        additional = [r for year, r in previous.items() if year not in years]
        if additional:
            retained.add('annual observations')
            base['financials'] = sorted([*base['financials'], *additional], key=lambda row: row['year'])
    for key in ('marketCapCr', 'equityCr', 'borrowingsCr', 'pe', 'priceHistorySource'):
        if base.get(key) is None and old.get(key) is not None:
            base[key] = old[key]
            retained.add(key)
    if (base.get('price') is None or not base.get('quoteDate')) and old.get('price') is not None and old.get('quoteDate'):
        for key in ('price', 'quoteDate', 'quoteTimestamp', 'quoteSource', 'quoteCapturedAt'):
            base[key] = old.get(key)
        retained.add('dated quote')
    if not base.get('financials'):
        raise SourceError('; '.join(errors) or 'No annual financial history returned')
    # The date of old evidence is never advanced after a failed provider refresh.
    base['lastRefreshAttempt'] = now()
    base['providerErrors'] = errors
    base['retainedFields'] = sorted(retained)
    return base


def refresh_company(value):
    if not isinstance(value, str):
        raise ValueError('Enter an NSE ticker')
    ticker = symbol(value)
    with LOCK:
        active = ACTIVE_COMPANIES.get(ticker)
        if active is None:
            ACTIVE_COMPANIES[ticker] = Future()
            current = ACTIVE_COMPANIES[ticker]
    if active is not None:
        return active.result()
    try:
        company = fetch_company(ticker)
        with LOCK:
            dataset = load_data()
            snapshot = {**dataset, 'companies': [dict(c) for c in dataset['companies']], 'universe': list(dataset['universe'])}
            old = next((c for c in snapshot['companies'] if c['symbol'] == ticker), None)
            if old is not None:
                old.update(company)
                company = old
            else:
                snapshot['companies'].append(company)
            if ticker not in snapshot['universe']:
                snapshot['universe'].append(ticker)
            snapshot['asOf'] = today()
            add_peers(snapshot)
            atomic_json(STATE, snapshot)
            dataset.update(snapshot)
            result = {'company': dict(company), 'asOf': snapshot['asOf']}
        current.set_result(result)
        return result
    except Exception as exc:
        current.set_exception(exc)
        raise
    finally:
        with LOCK:
            ACTIVE_COMPANIES.pop(ticker, None)


def add_peers(d):
    for company in d['companies']:
        sector = company.get('sector')
        peers = [c['pe'] for c in d['companies'] if c['symbol'] != company['symbol'] and sector and
                 c.get('sector') == sector and c.get('capturedAt') == today() and
                 isinstance(c.get('pe'), (int, float)) and c['pe'] > 0]
        company['peerCount'] = len(peers)
        company['peerPe'] = statistics.median(peers) if len(peers) >= 3 else None
        company['peerPeBasis'] = 'Median positive P/E of at least 3 other same-taxonomy-sector companies captured today; loaded coverage only'


def scan_worker(tickers):
    consecutive_errors = 0
    try:
        for ticker in tickers:
            if STOP.is_set():
                break
            with JOB_LOCK:
                JOB['current'] = ticker
            try:
                c = refresh_company(ticker)['company']
                if c.get('providerErrors'):
                    with JOB_LOCK:
                        JOB['errors'].append({'symbol': ticker, 'error': '; '.join(c['providerErrors'])})
                    consecutive_errors += 1
                else:
                    consecutive_errors = 0
            except Exception as exc:
                consecutive_errors += 1
                with JOB_LOCK:
                    JOB['errors'].append({'symbol': ticker, 'error': str(exc)})
            with JOB_LOCK:
                JOB['done'] += 1
            if consecutive_errors >= 3:
                with JOB_LOCK:
                    JOB['message'] = 'Paused after 3 consecutive provider failures. Check connectivity and source availability.'
                break
            if STOP.wait(2):
                break
        else:
            with JOB_LOCK:
                JOB['message'] = 'Refresh completed. Check coverage and individual source errors.'
    finally:
        with JOB_LOCK:
            if STOP.is_set():
                JOB['message'] = 'Refresh stopped; completed records retained.'
            JOB.update(running=False, current=None)


def start_scan(tickers):
    tickers = list(dict.fromkeys(symbol(s) for s in tickers))
    if not tickers:
        raise ValueError('Select at least one symbol')
    with JOB_LOCK:
        if JOB['running']:
            raise ValueError('A refresh is already running')
        STOP.clear()
        JOB.update(running=True, done=0, total=len(tickers), errors=[], message='Refreshing providers; two-second spacing', current=None)
    threading.Thread(target=scan_worker, args=(tickers,), daemon=True).start()
    return dict(JOB)


class NSEClient:
    """Minimal streamable-HTTP MCP read-only client; discover schemas at runtime."""
    def __init__(self, kind):
        if kind not in MCP_URLS:
            raise ValueError('Unknown NSE server')
        self.url = MCP_URLS[kind]
        self.session = requests.Session()
        self.headers = {'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json', 'User-Agent': USER_AGENT}
        self.counter = 0

    def rpc(self, method, params=None, notification=False):
        self.counter += 1
        body = {'jsonrpc': '2.0', 'method': method}
        if params is not None:
            body['params'] = params
        if not notification:
            body['id'] = self.counter
        try:
            response = self.session.post(self.url, json=body, headers=self.headers, timeout=(6, 20))
            response.raise_for_status()
        except requests.RequestException as exc:
            raise SourceError(f'NSE MCP connection failed: {exc}') from exc
        sid = response.headers.get('Mcp-Session-Id')
        if sid:
            self.headers['Mcp-Session-Id'] = sid
        if notification or not response.content:
            return {}
        if 'text/event-stream' in response.headers.get('Content-Type', ''):
            messages = []
            for chunk in re.split(r'\r?\n\r?\n', response.text):
                lines = [line[5:].lstrip() for line in chunk.splitlines() if line.startswith('data:')]
                if lines:
                    try:
                        messages.append(json.loads('\n'.join(lines)))
                    except ValueError:
                        pass
            result = next((m for m in messages if m.get('id') == self.counter), None)
            if result is None:
                raise SourceError('NSE MCP returned no matching response')
        else:
            result = response.json()
        if result.get('error'):
            raise SourceError('NSE MCP: ' + str(result['error']))
        return result.get('result', {})

    def initialize(self):
        response = self.rpc('initialize', {'protocolVersion': '2024-11-05', 'capabilities': {}, 'clientInfo': {'name': 'stock-research-local', 'version': '2.0'}})
        self.headers['MCP-Protocol-Version'] = response.get('protocolVersion', '2024-11-05')
        self.rpc('notifications/initialized', notification=True)

    def tools(self):
        self.initialize()
        result, cursor = [], None
        for _ in range(20):
            page = self.rpc('tools/list', {'cursor': cursor} if cursor else {})
            result.extend(page.get('tools', []))
            cursor = page.get('nextCursor')
            if not cursor:
                return result
        raise SourceError('NSE tool pagination exceeded limit')


def diagnose():
    targets = [('NSE security master', NSE_MASTER), ('Yahoo quote/history', 'https://query1.finance.yahoo.com/v8/finance/chart/TCS.NS?range=5d&interval=1d'), ('Screener financials', 'https://www.screener.in/company/TCS/consolidated/')]
    def probe(item):
        name, url = item
        start = time.monotonic()
        try:
            text = get(url)
            if name.startswith('NSE'):
                count = len(parse_master(text))
                if count < 1000:
                    raise SourceError('Truncated master')
                detail = f'{count} equity symbols'
            elif name.startswith('Yahoo'):
                q = parse_yahoo_chart(json.loads(text))
                if not q['price'] or not q['quoteDate']:
                    raise SourceError('No dated quote')
                detail = f"Provider quote dated {q['quoteDate']}; may be delayed"
            else:
                c = parse_screener(text, 'TCS')
                detail = f"{len(c['financials'])} annual rows; public HTML, not API"
            return {'source': name, 'ok': True, 'detail': detail, 'seconds': round(time.monotonic() - start, 2)}
        except Exception as exc:
            return {'source': name, 'ok': False, 'detail': str(exc), 'seconds': round(time.monotonic() - start, 2)}
    with ThreadPoolExecutor(max_workers=3) as pool:
        return {'checkedAt': now(), 'sources': list(pool.map(probe, targets))}


class Handler(BaseHTTPRequestHandler):
    server_version = 'StockResearch/2.0'
    def allowed(self):
        return self.headers.get('Host') in (f'127.0.0.1:{PORT}', f'localhost:{PORT}')

    def respond(self, body, status=200, content_type='application/json; charset=utf-8'):
        payload = json.dumps(body, ensure_ascii=False, allow_nan=False).encode('utf-8') if not isinstance(body, bytes) else body
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if not self.allowed():
            return self.respond({'error': 'Invalid host'}, 403)
        route = urllib.parse.urlsplit(self.path)
        try:
            if route.path == '/api/status':
                with JOB_LOCK:
                    job = dict(JOB)
                return self.respond({'service': 'Stock Research', 'version': '2.0', 'csrfToken': TOKEN, 'job': job, 'dateIST': today(), 'mode': 'No-key public feeds; delayed; connectivity must be checked'})
            if route.path == '/api/dataset':
                with LOCK:
                    return self.respond(load_data())
            if route.path == '/api/diagnose':
                return self.respond(diagnose())
            if route.path == '/api/nse-tools':
                kind = urllib.parse.parse_qs(route.query).get('server', ['live'])[0]
                return self.respond({'server': kind, 'tools': NSEClient(kind).tools()})
            files = {'/': 'stock-scorer.html', '/stock-scorer.html': 'stock-scorer.html', '/rulebook.md': 'rulebook.md', '/README.md': 'README.md', '/stock-universe.json': 'stock-universe.json'}
            if route.path not in files:
                return self.respond({'error': 'Not found'}, 404)
            name = files[route.path]
            content_type = 'text/html; charset=utf-8' if name.endswith('.html') else 'application/json' if name.endswith('.json') else 'text/plain; charset=utf-8'
            return self.respond((ROOT / name).read_bytes(), content_type=content_type)
        except Exception as exc:
            return self.respond({'error': str(exc)}, 502)

    def do_POST(self):
        if not self.allowed() or self.headers.get('X-Research-Token') != TOKEN:
            return self.respond({'error': 'Unauthorized local request'}, 403)
        origin = self.headers.get('Origin')
        if origin and origin not in (f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}'):
            return self.respond({'error': 'Cross-origin request rejected'}, 403)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size < 0 or size > 1_000_000:
                return self.respond({'error': 'Request too large'}, 413)
            body = json.loads(self.rfile.read(size) or b'{}')
            if self.path == '/api/universe':
                return self.respond(refresh_universe())
            if self.path == '/api/score':
                return self.respond(refresh_company(body.get('symbol', '')))
            if self.path == '/api/scan':
                tickers = body.get('symbols')
                if tickers is None:
                    with LOCK:
                        tickers = list(load_data()['universe'])
                if not isinstance(tickers, list):
                    raise ValueError('symbols must be an array')
                return self.respond(start_scan(tickers))
            if self.path == '/api/stop':
                STOP.set()
                return self.respond({'message': 'Stop requested. Current provider call may take up to 21 seconds.'})
            if self.path == '/api/nse-call':
                client = NSEClient(body.get('server', 'live'))
                available = {t['name']: t for t in client.tools()}
                name = body.get('tool')
                if name not in available:
                    raise ValueError('Choose a currently discovered NSE tool')
                arguments = body.get('arguments', {})
                if not isinstance(arguments, dict):
                    raise ValueError('Tool arguments must be an object')
                return self.respond(client.rpc('tools/call', {'name': name, 'arguments': arguments}))
            return self.respond({'error': 'Not found'}, 404)
        except ValueError as exc:
            return self.respond({'error': str(exc)}, 400)
        except Exception as exc:
            return self.respond({'error': str(exc)}, 502)


def main():
    global PORT
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8771)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    PORT = args.port
    load_data()
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    url = f'http://127.0.0.1:{PORT}/'
    print(f'Stock Research ready: {url}', flush=True)
    print('Read-only public data. No accounts, brokerage connections or trades.', flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        STOP.set()
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
