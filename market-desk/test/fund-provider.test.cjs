'use strict';

const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createFundFacts,factsFrom}=require('../fund-provider.cjs');

const code='120403', regular='105503';
const url='https://groww.in/mutual-funds/invesco-india-mid-cap-fund-direct-growth';
const fixture={scheme_code:code,nav_date:'03-Dec-2025',plan_type:'Direct',aum:15831.37,
  expense_ratio:'0.73',base_expense_ratio:'0.47',benchmark_name:'BSE 150 MidCap Total Return Index',
  historic_fund_expense:[{as_on_date:'2025-12-02T00:00:00',expense_ratio:.73,base_expense_ratio:.47}],
  holdings:[{scheme_code:code,portfolio_date:'2025-10-30T18:30:00.000Z',company_name:'A',corpus_per:7.86},
    {scheme_code:code,portfolio_date:'2025-09-30T18:30:00.000Z',company_name:'Old',corpus_per:15},
    {scheme_code:regular,portfolio_date:'2025-10-30T18:30:00.000Z',company_name:'Wrong plan',corpus_per:25},
    {scheme_code:code,portfolio_date:'2025-10-30T18:30:00.000Z',company_name:'Invalid weight',corpus_per:105}]};

test('exact AMFI identity, portfolio date in IST and separate ratio effective dates',()=>{
  const result=factsFrom(fixture,code,url);
  assert.equal(result.portfolioDate,'2025-10-31');
  assert.deepEqual(result.holdings,[{name:'A',weightPct:7.86}]);
  assert.equal(result.totalExpenseRatioPct,.73);
  assert.equal(result.baseExpenseRatioPct,.47);
  assert.equal(result.totalExpenseDate,'2025-12-02');
  assert.equal(result.aumCr,15831.37);
  assert.equal(result.aumDate,null);
  assert.throws(()=>factsFrom(fixture,regular,url),/code mismatch/);
});

test('cold exact-code lookup coalesces and last verified facts survive a cold process offline',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'parallax-fund-test-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const requests=[];
  const sample={props:{pageProps:{mfServerSideData:fixture}}};
  const req=async target=>{
    requests.push(target);
    if(target.includes('/derived/scheme'))return {ok:true,json:async()=>({total_results:1,
      content:[{scheme_code:code,search_id:'invesco-india-mid-cap-fund-direct-growth',fund_name:'Invesco India Mid Cap Fund'}]})};
    return {ok:true,text:async()=>`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(sample)}</script>`};
  };
  const provider=createFundFacts({root,request:req});
  const results=await Promise.all([provider.get(code),provider.get(code)]);
  assert.deepEqual(results[0],results[1]);
  assert.equal(results[0].cached,false);
  assert.equal(requests.length,2);
  assert.equal(requests[1],url);
  const file=path.join(root,code+'.json');
  const old=JSON.parse(await fs.readFile(file,'utf8'));
  await fs.writeFile(file,JSON.stringify({...old,checkedAt:0}));
  const offline=createFundFacts({root,request:async()=>{throw Error('offline');}});
  const cached=await offline.get(code);
  assert.equal(cached.cached,true);
  assert.equal(cached.totalExpenseRatioPct,.73);
  assert.equal(await offline.get(regular,'Invesco India Mid Cap Fund - Regular Plan - Growth'),null);
});
