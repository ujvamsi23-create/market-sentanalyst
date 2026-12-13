"""Provider mapping and local request-handler tests; no external network required."""
import copy
import io
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import server


def financial_html():
    years = ['Mar 2020', 'Mar 2021', 'Mar 2022', 'Mar 2023', 'Mar 2024', 'Mar 2025', 'Mar 2026', 'TTM']
    def section(name, rows):
        return '<section id="' + name + '"><table><thead><tr><th></th>' + ''.join('<th>' + y + '</th>' for y in years) + '</tr></thead><tbody>' + ''.join('<tr><td>' + k + '</td>' + ''.join('<td>' + str(v) + '</td>' for v in values) + '</tr>' for k, values in rows.items()) + '</tbody></table></section>'
    ratios = ''.join('<li><span class="name">' + k + '</span><span class="number">' + v + '</span></li>' for k, v in {'Market Cap': '20,000', 'Current Price': '100', 'Stock P/E': '15'}.items())
    return '<h1>Test Company</h1><p>16 Nov - close price</p><ul id="top-ratios">' + ratios + '</ul><a href="/market/IN08/IN0801/IN080101/IN080101001/">Software</a>' + section('profit-loss', {'Sales +': [100, 120, 150, 180, 220, 260, 300, 320], 'Operating Profit': [25, 30, 37.5, 45, 55, 65, 75, 80], 'Profit before tax': [20] * 8, 'Net Profit +': [15] * 8, 'Dividend Payout %': ['40%'] * 8}) + section('balance-sheet', {'Equity Capital': [10] * 8, 'Reserves': [90] * 8, 'Borrowings +': [10] * 8}) + section('ratios', {'ROCE %': ['25%'] * 8})


class FakeHandler(server.Handler):
    def __init__(self, path='/', body=None, headers=None):
        self.path = path
        encoded = json.dumps(body or {}).encode()
        self.rfile = io.BytesIO(encoded)
        self.wfile = io.BytesIO()
        self.headers = {'Host': f'127.0.0.1:{server.PORT}', 'Content-Length': str(len(encoded)), **(headers or {})}
        self.response_headers = {}
        self.status = None

    def send_response(self, status):
        self.status = status

    def send_header(self, key, value):
        self.response_headers[key] = value

    def end_headers(self):
        pass

    def json(self):
        return json.loads(self.wfile.getvalue())


class ProviderTests(unittest.TestCase):
    def test_numeric_mapping(self):
        self.assertEqual(server.number('1,234.50%'), 1234.5)
        self.assertIsNone(server.number('N/A'))
        self.assertIsNone(server.number('nan'))

    def test_equity_master_filters_instruments_and_duplicates(self):
        text = 'SYMBOL, NAME OF COMPANY, SERIES, ISIN NUMBER\nTCS,Tata,EQ,INE1\nTCS,Tata,EQ,INE1\nTEST,Test,BE,INE2\nETF,Fund,MF,INF1\n'
        result = server.parse_master(text)
        self.assertEqual([r['symbol'] for r in result], ['TCS', 'TEST'])

    def test_bad_master_is_rejected(self):
        with self.assertRaises(server.SourceError):
            server.parse_master('<html>Access denied</html>')

    def test_public_financial_mapping(self):
        c = server.parse_screener(financial_html(), 'TEST', '2026-11-16')
        self.assertEqual(len(c['financials']), 7)
        self.assertEqual(c['financials'][-1]['year'], 2026)
        self.assertEqual(c['financials'][-1]['tax'], 5)
        self.assertEqual(c['financials'][-1]['dividend'], 6)
        self.assertEqual(c['financials'][-1]['opm'], 25)
        self.assertEqual(c['equityCr'], 100)
        self.assertEqual(c['borrowingsCr'], 10)
        self.assertEqual(c['sector'], 'Software')
        self.assertEqual(c['quoteDate'], '2026-11-16')

    def test_december_statements_opt_in_preserves_period_and_score_calendar(self):
        html = financial_html().replace('Mar 20', 'Dec 20')
        with self.assertRaises(server.SourceError):
            server.parse_screener(html, 'TEST', '2027-01-10')
        profile = server.parse_screener(html, 'TEST', '2027-01-10', include_non_march=True)
        self.assertEqual(profile['financials'][-1]['period'], 'Dec 2026')
        self.assertEqual(profile['financials'][-1]['roce'], 25)
        self.assertEqual(profile['equityCr'], 100)

    def test_missing_quote_date_is_never_assigned_today(self):
        c = server.parse_screener(financial_html().replace('16 Nov - close price', 'Quote'), 'TEST', '2026-11-16')
        self.assertIsNone(c['quoteDate'])

    def test_missing_payout_stays_missing(self):
        c = server.parse_screener(financial_html().replace('Dividend Payout %', 'Unknown field'), 'TEST', '2026-11-16')
        self.assertIsNone(c['financials'][-1]['dividend'])

    def test_challenge_or_login_is_not_parsed_as_financials(self):
        with self.assertRaises(server.SourceError):
            server.parse_screener('<h1>Please login</h1>', 'TEST')

    def test_windows_certificate_transport_fallback_uses_bounded_https(self):
        url = 'https://www.screener.in/company/WSTCSTPAPR/consolidated/'
        curl_result = server.subprocess.CompletedProcess(['curl.exe'], 0, stdout=financial_html().encode())
        with patch.object(server.sys, 'platform', 'win32'), patch.object(server.requests, 'get', side_effect=server.requests.exceptions.SSLError), patch.object(server.subprocess, 'run', return_value=curl_result) as curl:
            self.assertIn('profit-loss', server.get(url))
        self.assertEqual(curl.call_args.args[0][-3:], ['=https', '--', url])
        self.assertEqual(curl.call_args.kwargs['timeout'], 17)

    def test_yahoo_quote_uses_market_timestamp(self):
        ts = int(datetime(2026, 3, 1, tzinfo=server.IST).timestamp())
        payload = {'chart': {'result': [{'meta': {'regularMarketTime': ts, 'regularMarketPrice': 100, 'currency': 'INR'}, 'timestamp': [ts], 'indicators': {'quote': [{'close': [90]}]}}]}}
        q = server.parse_yahoo_chart(payload)
        self.assertEqual(q['quoteDate'], '2026-03-01')
        self.assertEqual(q['annual'][2026], 90)
        payload['chart']['result'][0]['meta'].pop('regularMarketTime')
        self.assertIsNone(server.parse_yahoo_chart(payload)['quoteDate'])

    def test_yahoo_provider_error(self):
        with self.assertRaises(server.SourceError):
            server.parse_yahoo_chart({'chart': {'error': {'description': 'not found'}}})

    def test_peers_exclude_self_and_require_three_same_sector(self):
        c = lambda s, pe: {'symbol': s, 'sector': 'IT', 'pe': pe, 'capturedAt': server.today()}
        d = {'companies': [c('A', 100), c('B', 10), c('C', 20), c('D', 30), {'symbol': 'E', 'sector': 'Bank', 'pe': 1, 'capturedAt': server.today()}]}
        server.add_peers(d)
        self.assertEqual(d['companies'][0]['peerPe'], 20)
        self.assertEqual(d['companies'][0]['peerCount'], 3)
        d['companies'].pop(3)
        server.add_peers(d)
        self.assertIsNone(d['companies'][0]['peerPe'])

    def test_symbol_path_injection_rejected(self):
        for s in ['../secret', 'TCS?url=evil', 'TCS/anything']:
            with self.assertRaises(ValueError):
                server.symbol(s)

    def test_failed_refresh_preserves_old_evidence_date(self):
        old = {'symbol': 'TCS', 'capturedAt': '2020-01-01', 'financials': [{'year': 2020, 'price': 100}], 'price': 100}
        with patch.object(server, 'load_data', return_value={'companies': [old]}), patch.object(server, 'get', side_effect=server.SourceError('DNS unavailable')):
            c = server.fetch_company('TCS')
        self.assertEqual(c['capturedAt'], '2020-01-01')
        self.assertEqual(len(c['providerErrors']), 2)

    def test_score_route_persists_real_history_and_keeps_values_on_partial_refresh(self):
        dataset = {'companies': [], 'universe': ['TCS'], 'asOf': '2026-11-16'}
        token = {'X-Research-Token': server.TOKEN}
        provider = lambda url, **_: financial_html() if 'screener.in' in url else '{}'
        ticker = 'WSTCSTPAPR'
        with tempfile.TemporaryDirectory() as temp, patch.object(server, 'STATE', Path(temp) / 'state.json'), patch.object(server, 'DATA', dataset):
            with patch.object(server, 'get', side_effect=provider):
                h = FakeHandler('/api/score', {'symbol': ticker}, token)
                h.do_POST()
                self.assertEqual(h.status, 200)
                first = h.json()['company']
            self.assertEqual(first['symbol'], ticker)
            self.assertEqual(first['marketCapCr'], 20000)
            self.assertEqual(len(first['financials']), 7)
            self.assertIn('/WSTCSTPAPR/consolidated/', first['source'])
            self.assertIn(ticker, json.loads(server.STATE.read_text(encoding='utf-8'))['universe'])
            with patch.object(server, 'get', side_effect=lambda url, **_: provider(url).replace('ROCE %', 'Unavailable').replace('20,000', '--')):
                partial = server.refresh_company(ticker)['company']
            self.assertEqual(partial['marketCapCr'], 20000)
            self.assertEqual(partial['financials'][-1]['roce'], 25)
            self.assertIn('roce', partial['retainedFields'])
            with patch.object(server, 'get', side_effect=server.SourceError('Provider offline')):
                cached = server.refresh_company(ticker)['company']
            self.assertEqual(cached['financialRefresh'], 'cached')
            self.assertEqual(cached['financials'], partial['financials'])

    def test_overlapping_score_calls_share_a_fetch(self):
        dataset = {'companies': [], 'universe': [], 'asOf': '2026-11-16'}
        ticker = 'WSTCSTPAPR'
        acquired, release = threading.Event(), threading.Event()
        def fetch(_):
            acquired.set()
            self.assertTrue(release.wait(3))
            return {'symbol': ticker, 'financials': [{'year': 2026}]}
        with patch.object(server, 'DATA', dataset), patch.object(server, 'atomic_json'), patch.object(server, 'fetch_company', side_effect=fetch) as provider:
            with ThreadPoolExecutor(max_workers=2) as pool:
                first = pool.submit(server.refresh_company, ticker)
                self.assertTrue(acquired.wait(3))
                entry = server.ACTIVE_COMPANIES[ticker]
                awaited = threading.Event()
                original = entry.result
                def wait_for_existing():
                    awaited.set()
                    return original(3)
                with patch.object(entry, 'result', side_effect=wait_for_existing):
                    second = pool.submit(server.refresh_company, ticker)
                    self.assertTrue(awaited.wait(3))
                    release.set()
                    self.assertEqual(first.result(3), second.result(3))
            provider.assert_called_once_with(ticker)

    def test_security_host_and_token_checks(self):
        h = FakeHandler('/api/status', headers={'Host': 'evil.example'})
        h.do_GET()
        self.assertEqual(h.status, 403)
        h = FakeHandler('/api/scan', {'symbols': ['TCS']})
        h.do_POST()
        self.assertEqual(h.status, 403)

    def test_status_and_root_handlers(self):
        h = FakeHandler('/api/status')
        h.do_GET()
        self.assertEqual(h.status, 200)
        self.assertEqual(h.json()['csrfToken'], server.TOKEN)
        h = FakeHandler('/')
        h.do_GET()
        self.assertEqual(h.status, 200)
        self.assertIn(b'Parallax | Signal lab', h.wfile.getvalue())
        self.assertEqual(h.response_headers['X-Frame-Options'], 'DENY')

    def test_cross_origin_mutation_rejected(self):
        h = FakeHandler('/api/scan', {'symbols': ['TCS']}, {'X-Research-Token': server.TOKEN, 'Origin': 'https://evil.example'})
        h.do_POST()
        self.assertEqual(h.status, 403)

    def test_provider_failure_returns_error_without_false_success(self):
        with patch.object(server, 'refresh_universe', side_effect=server.SourceError('DNS failure')):
            h = FakeHandler('/api/universe', headers={'X-Research-Token': server.TOKEN})
            h.do_POST()
        self.assertEqual(h.status, 502)
        self.assertEqual(h.json()['error'], 'DNS failure')

    def test_private_server_files_are_not_served(self):
        h = FakeHandler('/server.py')
        h.do_GET()
        self.assertEqual(h.status, 404)

    def test_scan_routes_to_worker(self):
        with patch.object(server, 'start_scan', return_value={'running': True}) as start:
            h = FakeHandler('/api/scan', {'symbols': ['TCS']}, {'X-Research-Token': server.TOKEN})
            h.do_POST()
            self.assertEqual(h.status, 200)
            start.assert_called_once_with(['TCS'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
