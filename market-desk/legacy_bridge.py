"""Expose the existing research engine to the local gateway over standard I/O."""
import json
import os
import shutil
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path(__file__).resolve().parent.parent / 'stock-research'
sys.path.insert(0, str(root))
import server as app

data_dir = Path(os.environ['DESK_PRIVATE']) / 'scorer'
data_dir.mkdir(exist_ok=True, parents=True)
app.STATE = data_dir / 'market-data.json'
app.CACHE = data_dir / 'cache'
if not app.STATE.exists():
    shutil.copyfile(root / 'market-data.json', app.STATE)
from seed_scorer import merge
if merge(app.load_data()):
    app.save()

def dispatch(action, body):
    if action == 'health':
        return {'ok': True, 'universe': len(app.load_data()['universe'])}
    if action == 'status':
        with app.JOB_LOCK:
            return {'csrfToken': app.TOKEN, 'job': dict(app.JOB), 'dateIST': app.today(), 'service': 'Stock Research'}
    if action == 'dataset':
        with app.LOCK:
            snapshot = json.loads(json.dumps(app.load_data()))
            app.add_peers(snapshot)
            return snapshot
    if action == 'diagnose':
        return app.diagnose()
    if action == 'nse-tools':
        return {'tools': app.NSEClient(body.get('server','live')).tools()}
    if body.pop('_token', '') != app.TOKEN:
        raise ValueError('Refresh the scorer page and retry.')
    if action == 'score':
        return app.refresh_company(body.get('symbol', ''))
    if action == 'scan':
        tickers = body.get('symbols', app.load_data()['universe'])
        if not isinstance(tickers, list):
            raise ValueError('Expected ticker list')
        return app.start_scan(tickers)
    if action == 'stop':
        app.STOP.set()
        return {'message': 'Stop requested.'}
    if action == 'universe':
        return app.refresh_universe()
    if action == 'nse-call':
        client = app.NSEClient(body.get('server', 'live'))
        tool, args = body.get('tool'), body.get('arguments', {})
        if tool not in {x['name'] for x in client.tools()} or not isinstance(args, dict):
            raise ValueError('Choose a discovered tool and valid arguments.')
        return client.rpc('tools/call', {'name': tool, 'arguments': args})
    raise ValueError('Unknown action')

output_lock = threading.Lock()

def respond(message):
    try:
        result = {'value': dispatch(message['action'], message.get('value') or {})}
    except Exception as exc:
        result = {'error': str(exc)[:500], 'status': 400 if isinstance(exc, ValueError) else 502}
    with output_lock:
        print(json.dumps({'id': message['id'], **result}, allow_nan=False), flush=True)

print(json.dumps({'ready': True}), flush=True)
with ThreadPoolExecutor(max_workers=4) as pool:
    for line in sys.stdin:
        message = json.loads(line)
        if message['action'] == 'score':
            pool.submit(respond, message)
        else:
            respond(message)
