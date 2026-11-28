"""Merge the five verified market observations into older rows, preserving financial evidence."""
import json
import statistics
from pathlib import Path

def merge(data):
    evidence = json.loads((Path(__file__).parent / 'equity-observations.json').read_text('utf8'))
    capture = evidence['captured']
    changed = []
    for row in data['companies']:
        observation = evidence['equity'].get(row['symbol'])
        if not observation or not row.get('financials'):
            continue
        if (row.get('capturedAt') or '') >= capture or (row.get('quoteDate') or '') > observation['quoteDate']:
            continue
        row.setdefault('financialsCapturedAt', row.get('capturedAt'))
        row.update({k: observation[k] for k in ('price', 'pe', 'marketCapCr', 'quoteDate', 'quoteTimestamp')})
        row.update(capturedAt=capture, valuationCapturedAt=capture, valuationSource=observation['source'],
                   quoteSource='Stock Analysis / S&P Global, delayed · '+observation['source'])
        changed.append(row)
    for row in changed:
        peers = [p['pe'] for p in data['companies'] if p['symbol'] != row['symbol'] and p.get('sector') == row.get('sector')
                 and p.get('capturedAt') == capture and isinstance(p.get('pe'), (int, float)) and p['pe'] > 0]
        row.update(peerCount=len(peers), peerPe=statistics.median(peers) if len(peers) >= 3 else None,
                   peerPeBasis='Median of other same-sector positive P/Es collected '+capture)
    if changed:
        data['asOf'] = max(data.get('asOf', ''), capture)
    return bool(changed)
