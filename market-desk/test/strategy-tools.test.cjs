'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const {monthlyPlan,project}=require('../public/strategy-tools.js');

test('Covered monthly calls include stock cost, delivery, downside and capped upside',()=>{
  const call={mode:'ACC',spot:100,basis:95,strike:110,premium:5,lot:10,lots:2,available:15};
  const result=monthlyPlan(call);
  assert.deepEqual([result.shares,result.credit,result.collateral,result.shortfall],[20,100,20,5]);
  assert.deepEqual([result.maxPnl,result.maxLoss,result.breakEven],[400,1800,90]);
  assert.equal(result.rows.find(r=>r.spot===90).pnl,0);
  const underwater=monthlyPlan({...call,basis:120});
  assert.equal(underwater.maxPnl,-100);
  assert.equal(underwater.breakEven,null);
  assert.equal(monthlyPlan({...call,available:15.5}),null);
});

test('Cash-backed monthly puts reserve the full strike and report gross expiry exposure',()=>{
  const put={mode:'CCP',spot:100,strike:95,premium:5,lot:10,lots:2,available:1800};
  const result=monthlyPlan(put);
  assert.deepEqual([result.credit,result.collateral,result.shortfall],[100,1900,100]);
  assert.deepEqual([result.maxPnl,result.maxLoss,result.breakEven],[100,1800,90]);
  assert.equal(result.rows.find(r=>r.spot===0).pnl,-1800);
  assert.equal(monthlyPlan({...put,premium:''}),null);
  assert.equal(monthlyPlan({...put,lot:0}),null);
});

test('Investment adds deposits at month-end and permits negative returns',()=>{
  const input={type:'investment',principal:1000,monthly:100,rate:12,years:1};
  const model=project(input);
  const expected=1000*(1.01**12)+100*((1.01**12)-1)/.01;
  assert.ok(Math.abs(model.balance-expected)<1e-7);
  assert.equal(model.paid,2200);
  assert.equal(project({...input,rate:0}).balance,2200);
  assert.ok(project({...input,rate:-12}).interest<0);
  assert.equal(project({...input,years:0}),null);
});

test('Loan balance amortizes to zero and handles interest-free financing',()=>{
  const input={type:'loan',principal:120000,monthly:0,rate:0,years:2};
  const model=project(input);
  assert.deepEqual(model.rows.map(r=>r.balance),[120000,60000,0]);
  assert.deepEqual([model.emi,model.paid,model.interest],[5000,120000,0]);
  const withInterest=project({...input,rate:9});
  assert.ok(withInterest.emi>5000 && withInterest.rows[1].balance>60000);
  assert.ok(Math.abs(withInterest.interest+120000-24*withInterest.emi)<1e-8);
  assert.equal(project({...input,rate:-1}),null);
});
