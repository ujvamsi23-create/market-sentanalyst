'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

function loadContext(t, fetchImpl) {
  const prevPrivate = process.env.DESK_PRIVATE;
  delete process.env.DESK_PRIVATE;
  t.after(() => { if (prevPrivate === undefined) delete process.env.DESK_PRIVATE; else process.env.DESK_PRIVATE = prevPrivate; });
  t.mock.method(globalThis, 'fetch', fetchImpl);
  delete require.cache[require.resolve('../market-context.cjs')];
  return require('../market-context.cjs');
}

test('Index outage preserves two real, separately identified price histories', async t => {
  const api = loadContext(t, async () => { throw Error('offline'); });
  const {indices} = await api.indices();
  assert.deepEqual(indices.map(r => r.symbol), ['NIFTY', 'BANKNIFTY']);
  assert.deepEqual(indices.map(r => r.price), [25607.2, 63040.9]);
  for (const row of indices) {
    assert.equal(row.history.length, 62);
    assert.equal(row.asOf, '2026-11-27');
    assert.match(row.delivery, /snapshot/i);
    assert.ok(row.googleFinanceUrl.includes('INDEXNSE'));
  }
});

test('Wrong instrument identity from an index provider falls back to the corresponding snapshot', async t => {
  const api = loadContext(t, async () => ({ok:true, json:async () => ({
    chart:{result:[{meta:{symbol:'^OTHER',currency:'INR',instrumentType:'INDEX'},timestamp:[1,2],
      indicators:{quote:[{close:[123,456]}]}}]}
  })}));
  assert.ok((await api.indices()).indices.every(row => row.delivery === 'Dated bundled snapshot'));
});

test('Bundled fund facts retain a different timestamp from NAV, with complete dated growth windows', async t => {
  const api = loadContext(t, async () => { throw Error('offline'); });
  const profile = await api.fundProfile('119018');
  assert.equal(profile.factsDate, '2026-10-31');
  assert.equal(profile.asOf, '2026-11-27');
  assert.equal(profile.expenseRatioPct, 0.99);
  assert.equal(profile.holdings.length, 10);
  assert.equal(profile.returns.find(r => r.label === '5Y CAGR').valuePct, 12.57);
  assert.ok(profile.risk.volatilityPct > 0);
  assert.ok(profile.risk.maxDrawdownPct < 0);
});

test('Fund windows preserve missing observations and omit annualized volatility across a large gap', async t => {
  const api = loadContext(t, async () => { throw Error('offline'); });
  const rows = [{date:'2025-01-02',close:100},{date:'2025-01-04',close:80},
    {date:'2025-01-04',close:90},{date:'2025-03-04',close:99}];
  const profile = await api.fundProfile('123456', {symbol:'123456',name:'IDCW option',history:rows});
  assert.equal(profile.risk.volatilityPct, null);
  assert.equal(profile.risk.maxDrawdownPct, -10);
  assert.equal(profile.risk.observations, 3);
  assert.equal(profile.returns.find(r => r.label === '1M').valuePct, null);
  assert.equal(profile.benchmark, null);
  assert.ok(profile.gaps.some(r => r.includes('distributions')));
  await assert.rejects(api.fundProfile('119018',{symbol:'118955'}), {status:400});
});

test('Concurrent requests coalesce the same fund lookup', async t => {
  let hits = 0;
  const api = loadContext(t, async url => {
    if (!url.includes('api.mfapi.in')) throw Error('scheme publisher offline');
    hits++;
    return {ok:true,json:async () => ({meta:{scheme_code:123456,fund_house:'Example AMC'},
      data:[{date:'05-01-2025',nav:'110'},{date:'05-12-2024',nav:'100'}]})};
  });
  const [profile] = await Promise.all([api.fundProfile('123456'),api.fundProfile('123456')]);
  assert.equal(hits, 1);
  assert.equal(profile.amc, 'Example AMC');
  assert.equal(profile.returns.find(r => r.label === '1M').valuePct, 10);
});
