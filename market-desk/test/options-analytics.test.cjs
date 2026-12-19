'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const math = require('../public/analytics.js');

test('BSM satisfies put-call parity, handles zero expiry/vol and round-trips implied volatility', () => {
  const spot = 2500, strike = 2550, years = 30 / 365, rate = 0.07, dividend = 0.01, vol = 0.24;
  const c = math.bsGreeks({type: 'call', spot, strike, years, rate, dividend, vol});
  const p = math.bsGreeks({type: 'put', spot, strike, years, rate, dividend, vol});
  const parity = c.price - p.price - (spot * Math.exp(-dividend * years) - strike * Math.exp(-rate * years));
  assert.ok(Math.abs(parity) < 1e-8);
  assert.ok(c.delta > 0 && c.delta < 1 && p.delta < 0 && p.delta > -1);
  assert.ok(c.gamma > 0 && c.theta < 0 && c.vega > 0);

  // Zero DTE / zero vol boundary
  const atExp = math.bsGreeks({type: 'call', spot: 110, strike: 100, years: 0, vol: 0.2});
  assert.equal(atExp.price, 10);
  assert.equal(atExp.delta, 1);
  assert.equal(atExp.vega, 0);

  // IV round-trips across ITM/ATM/OTM, short DTE and high IV
  for (const [k, t, v] of [[2200, 15 / 365, 0.22], [2500, 1 / 365, 0.35], [2800, 45 / 365, 1.8]]) {
    const theo = math.bsGreeks({type: 'call', spot, strike: k, years: t, rate, vol: v}).price;
    const solved = math.impliedVol({type: 'call', spot, strike: k, years: t, rate, price: theo});
    assert.ok(Math.abs(solved - v) < 1e-4, `IV roundtrip failed for K=${k}, T=${t}, IV=${v}: got ${solved}`);
  }
  assert.equal(math.impliedVol({type: 'call', spot: 100, strike: 90, years: 0.1, rate: 0, price: 5}), null);
  assert.equal(math.impliedVol({type: 'call', spot: 100, strike: 90, years: 0.1, rate: 0, price: 105}), null);
});

test('Multi-leg expiry supports up to 8 legs, stock collars and wide wing bounds', () => {
  const condor = math.strategyPreset('iron_condor', {spot: 1000, step: 100, dte: 15, iv: 0.2});
  assert.equal(condor.length, 4);
  const res = math.expiry(condor, 1000, 10);
  assert.ok(res.chart[0].spot < 600);
  assert.ok(res.chart.at(-1).spot > 1400);

  // Stock collar: long stock at 1000, long put 900 @ 10, short call 1100 @ 10
  const collar = [
    {type: 'stock', side: 'buy', strike: 1000, premium: 0, qty: 1},
    {type: 'put', side: 'buy', strike: 900, premium: 10, qty: 1},
    {type: 'call', side: 'sell', strike: 1100, premium: 10, qty: 1}
  ];
  const cRes = math.expiry(collar, 1000, 100);
  assert.equal(cRes.best, 10000);
  assert.equal(cRes.worst, -10000);

  // Rejects 9 legs
  const nine = Array.from({length: 9}, (_, i) => ({type: 'call', side: 'buy', strike: 100 + i * 10, premium: 5, qty: 1}));
  assert.equal(math.expiry(nine, 100, 1), null);
});

test('Chain analytics compute PCR, Max Pain, OI walls and ATM IV safely', () => {
  const contracts = [
    {expiry: '2026-12-31', side: 'CE', strike: 950, lot: 100, close: 62, trades: 20, interest: 1000},
    {expiry: '2026-12-31', side: 'PE', strike: 950, lot: 100, close: 8, trades: 40, interest: 5000},
    {expiry: '2026-12-31', side: 'CE', strike: 1000, lot: 100, close: 24, trades: 100, interest: 3000},
    {expiry: '2026-12-31', side: 'PE', strike: 1000, lot: 100, close: 20, trades: 90, interest: 3000},
    {expiry: '2026-12-31', side: 'CE', strike: 1050, lot: 100, close: 7, trades: 50, interest: 6000},
    {expiry: '2026-12-31', side: 'PE', strike: 1050, lot: 100, close: 58, trades: 10, interest: 1000}
  ];
  const chain = math.analyzeChain(contracts, 1000, '2026-12-31', 0.07, '2026-12-16');
  assert.equal(chain.dte, 15);
  assert.equal(chain.atmStrike, 1000);
  assert.equal(chain.atmStraddle, 44);
  assert.equal(chain.maxCallOiStrike, 1050);
  assert.equal(chain.maxPutOiStrike, 950);
  assert.equal(chain.maxPain, 1000);
  assert.ok(Math.abs(chain.oiPcr - 0.9) < 1e-6);
  assert.ok(chain.atmIv > 0.05 && chain.atmIv < 1);

  const emptyChain = math.analyzeChain([{expiry: '2026-12-31', side: 'CE', strike: 1000, lot: 100, close: null, trades: 0, interest: 0}], 1000, '2026-12-31', 0.07, '2026-12-16');
  assert.equal(emptyChain.oiPcr, null);
  assert.equal(emptyChain.atmIv, null);
  assert.equal(emptyChain.maxPain, null);
});

test('Strategy simulation computes POP, net-of-charges shift, margin and ROI', () => {
  const spread = [
    {type: 'call', side: 'buy', strike: 1000, premium: 30, qty: 1, active: true},
    {type: 'call', side: 'sell', strike: 1050, premium: 10, qty: 1, active: true}
  ];
  const gross = math.simulateStrategy(spread, {spot: 1000, lot: 100, dte: 15, iv: 0.25, netOfCharges: false});
  const net = math.simulateStrategy(spread, {spot: 1000, lot: 100, dte: 15, iv: 0.25, netOfCharges: true});
  assert.equal(gross.netCashflow, -2000);
  assert.equal(gross.best, 3000);
  assert.equal(gross.worst, -2000);
  assert.ok(gross.pop > 0 && gross.pop < 1);
  assert.ok(net.charges.total > 40);
  assert.ok(net.best < gross.best && net.worst < gross.worst);
  assert.ok(net.roots[0] > gross.roots[0]);
  assert.equal(gross.margin.kind, 'hedged-span');

  const custom = math.simulateStrategy(spread, {spot: 1000, lot: 100, dte: 15, iv: 0.25, customMargin: 10000});
  assert.equal(custom.margin.kind, 'custom');
  assert.equal(custom.margin.roiPct, 30);

  // 0-DTE chain handling & intraday stock charges
  const zeroDte = math.analyzeChain([
    {expiry: '2026-12-16', side: 'CE', strike: 1000, lot: 100, close: 6, trades: 10, interest: 500},
    {expiry: '2026-12-16', side: 'PE', strike: 1000, lot: 100, close: 5, trades: 10, interest: 500}
  ], 1000, '2026-12-16', 0.07, '2026-12-16');
  assert.equal(zeroDte.dte, 0);
  assert.ok(Number.isFinite(zeroDte.atmIv) && zeroDte.atmIv > 0);

  const stockIntra = math.nseCharges([{type: 'stock', side: 'buy', strike: 1000, premium: 0, qty: 1, active: true}], 1000, 100, {mode: 'squareoff', brokeragePerOrder: 20});
  assert.equal(stockIntra.stt, 25); // 0.025% of 100,000
  assert.ok(stockIntra.sebiIpft > 0);

  // Expected value & 5% CVaR tail risk + dividend sensitivity
  assert.ok(Number.isFinite(gross.ev));
  assert.ok(Number.isFinite(gross.cvar5) && gross.cvar5 <= gross.ev);
  const withDiv = math.simulateStrategy(spread, {spot: 1000, lot: 100, dte: 30, iv: 0.25, dividend: 0.04});
  const noDiv = math.simulateStrategy(spread, {spot: 1000, lot: 100, dte: 30, iv: 0.25, dividend: 0});
  assert.ok(withDiv.greeks.delta < noDiv.greeks.delta);
});
