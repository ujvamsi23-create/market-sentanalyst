'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createDirectory}=require('../instruments.cjs');
const {assess}=require('../patterns.cjs');
const {regression,indicators}=require('../public/equity-chart.js');
const {metrics}=require('../public/analytics.js');
test('AMFI filters combine plan, payout and scheme words and paginate all matches',()=>{
  const directory=createDirectory();
  const all=directory.find({kind:'fund',q:'Kotak banking'});
  const only=directory.find({kind:'fund',q:'banking kotak',plan:'Direct',option:'Growth'});
  assert.ok(all.total>only.total&&only.total>0);
  assert.ok(only.items.every(r=>r.plan==='Direct'&&r.option==='Growth'));
  assert.ok(only.items.some(r=>r.code==='151384'));
  const amc=directory.find({kind:'fund',q:'Kotak'});
  const next=directory.find({kind:'fund',q:'Kotak',offset:amc.next});
  assert.ok(amc.next&&next.items.length>0&&!next.items.some(r=>amc.items.some(a=>a.code===r.code)));
  assert.equal(directory.find({kind:'stock',q:'tata consultancy'}).items[0].code,'TCS');
  assert.equal(directory.find({kind:'stock',q:'TCS'}).items[0].code,'TCS');
});
test('chart indicators match Wilder RSI and the regression fits closes in session order',()=>{
  const bars=Array.from({length:60},(_,i)=>({close:100+i+Math.sin(i)*4}));
  const chart=indicators(bars);
  assert.equal(chart[13].rsi,null);
  assert.equal(chart.at(-1).rsi,metrics(bars).rsi);
  assert.ok(Math.abs(chart.at(-1).sma50-metrics(bars).sma50)<1e-10);
  const fit=regression(Array.from({length:10},(_,i)=>({close:50+i*3})));
  assert.equal(fit.slope,3);assert.equal(fit.r2,1);assert.equal(fit.deviation,0);
});
test('the scan requires current coverage and counts breakouts with volume separately',()=>{
  const data=Array.from({length:21},(_,i)=>['2026-11-'+String(i+1).padStart(2,'0'),100,103,96,101,1000]);
  data[20]=[data[20][0],103,106,102,105,1600];
  const archive={sessions:data.map(d=>d[0]),histories:{TCS:data,INFY:data.slice(1)}};
  const current=assess(archive,data.at(-1)[0],Date.parse('2026-11-22T08:00:00+05:30'));
  assert.equal(current.assessed,1);assert.equal(current.breakouts,1);assert.equal(current.volumeConfirmed,1);
  const stale=assess(archive,'2026-11-24',Date.now());
  assert.equal(stale.complete,false);assert.equal(stale.assessed,0);assert.equal(stale.items.length,0);
});
