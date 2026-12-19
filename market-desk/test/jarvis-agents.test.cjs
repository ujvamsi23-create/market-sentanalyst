'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

const {createNseInsights}=require('../nse-insights.cjs');
const {createAutonomousDesk}=require('../autonomous-agents.cjs');
const {inspectVcs}=require('../release-status.cjs');
const {analyzeChain}=require('../public/analytics.js');

test('nseInsights parses India VIX, sector indices, FII/DII flows and NSE index option chains accurately',()=>{
  const nse=createNseInsights({});
  const idx=nse.parseIndices({data:[
    {index:'INDIA VIX',last:14.25,percentChange:-3.2,high:15.1,low:13.9},
    {index:'NIFTY 50',last:24850,percentChange:0.65,advances:34,declines:16,pe:22.4,pb:3.8},
    {index:'NIFTY BANK',last:53200,percentChange:0.9,advances:9,declines:3},
    {index:'NIFTY IT',last:42100,percentChange:1.8,advances:8,declines:2},
    {index:'NIFTY AUTO',last:23800,percentChange:-0.4,advances:5,declines:10}
  ]});
  assert.equal(idx.indiaVix.last,14.25);
  assert.match(idx.indiaVix.regime,/Normal/);
  assert.equal(idx.nifty.advances,34);
  assert.equal(idx.sectors[0].name,'IT');
  assert.equal(idx.sectors[1].name,'AUTO');

  const inst=nse.parseFiiDii([
    {category:'FII/FPI **',date:'16-Dec-2026',buyValue:'12500.5',sellValue:'11200.0',netValue:'1300.5'},
    {category:'DII **',date:'16-Dec-2026',buyValue:'9800.0',sellValue:'8900.0',netValue:'900.0'}
  ]);
  assert.equal(inst.fii.netCr,1300.5);
  assert.equal(inst.dii.netCr,900);

  const chain=nse.parseIndexOptionChain('NIFTY',{
    records:{
      timestamp:'16-Dec-2026 15:30:00',
      underlyingValue:25000,
      expiryDates:['24-Dec-2026'],
      data:[
        {expiryDate:'24-Dec-2026',strikePrice:24800,CE:{lastPrice:340,openInterest:10000},PE:{lastPrice:95,openInterest:120000}},
        {expiryDate:'24-Dec-2026',strikePrice:25000,CE:{lastPrice:210,openInterest:85000},PE:{lastPrice:185,openInterest:90000}},
        {expiryDate:'24-Dec-2026',strikePrice:25200,CE:{lastPrice:110,openInterest:150000},PE:{lastPrice:310,openInterest:8000}}
      ]
    }
  },analyzeChain);
  assert.equal(chain.symbol,'NIFTY');
  assert.equal(chain.lot,75);
  assert.equal(chain.selectedExpiry,'2026-12-24');
  assert.equal(chain.summary.dte,8);
  assert.ok(Number.isFinite(chain.summary.atmIv)&&chain.summary.atmIv>0);
  assert.equal(chain.summary.maxCallOiStrike,25200);
  assert.equal(chain.summary.maxPutOiStrike,24800);
});

test('autonomousAgents cleans corrupt caches, recommends 2%/mo options setups for stocks & indices, and builds 08:30 brief',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'desk-agents-'));
  const prevPrivate=process.env.DESK_PRIVATE;
  process.env.DESK_PRIVATE=tmp;
  t.after(()=>{
    if(prevPrivate===undefined)delete process.env.DESK_PRIVATE;else process.env.DESK_PRIVATE=prevPrivate;
    fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  });
  const cacheDir=path.join(tmp,'public-cache');
  fs.mkdirSync(cacheDir,{recursive:true});
  fs.writeFileSync(path.join(cacheDir,'valid.json'),'{"ok":true}');
  fs.writeFileSync(path.join(cacheDir,'corrupt.json'),'{bad json!!!');

  const bars=Array.from({length:55},(_,i)=>({date:`2026-10-${String((i%28)+1).padStart(2,'0')}`,close:2500+i*6}));
  const desk=createAutonomousDesk({
    shortlistFn:async()=>({fresh:true,eligible:2,assessed:20,items:[{symbol:'TCS',price:2830,return20d:8.5,rsi:59.2,setupType:'20-SMA Pullback',support:2760,resistance:2850,optionsIdea:'Bull Put Spread'}]}),
    marketContext:{indices:async()=>({indices:[{symbol:'NIFTY',price:25000,asOf:'2026-12-16',history:bars.map(b=>({...b,close:b.close*10}))},{symbol:'BANKNIFTY',price:53200,asOf:'2026-12-16',history:[]}]})}
  });

  const rep=await desk.repair({withAI:false});
  assert.equal(rep.ok,true);
  assert.equal(fs.existsSync(path.join(cacheDir,'corrupt.json')),false);
  assert.equal(fs.existsSync(path.join(cacheDir,'valid.json')),true);

  const stockRec=await desk.recommendOptions({symbol:'TCS',spot:2830,dte:20,iv:0.22,bars,targetMonthlyPct:2,askAI:false});
  assert.equal(stockRec.symbol,'TCS');
  assert.equal(stockRec.lotEstimated,true);
  assert.equal(stockRec.deliveryMarginWarning,false);
  assert.equal(stockRec.trend,'bullish');
  assert.ok(stockRec.strategies.length>=3);
  assert.ok(stockRec.strategies[0].monthlyRoiPct>0);
  assert.ok(Number.isFinite(stockRec.strategies[0].expectedValue));
  assert.ok(Number.isFinite(stockRec.strategies[0].cvar5));
  assert.equal(stockRec.playbook.blocks.length,3);

  const expiryWeekRec=await desk.recommendOptions({symbol:'TCS',spot:2830,dte:3,iv:0.22,bars,targetMonthlyPct:2,askAI:false});
  assert.equal(expiryWeekRec.deliveryMarginWarning,true);

  await assert.rejects(()=>desk.recommendOptions({symbol:'RELIANCE',askAI:false}),{status:400});

  const diagDesk=createAutonomousDesk({
    localAI:{details:async()=>({ready:true,model:'qwen3.5:4b',availableModels:['qwen3.5:4b']})}
  });
  const diag=await diagDesk.diagnose();
  assert.equal(diag.localAI.selectedModel,'qwen3.5:4b');

  const brief=await desk.getMorningBrief({withAI:false});
  assert.equal(brief.plan.actions.length,4);
  assert.match(brief.plan.actions[1].detail,/TCS/);

  const vcs=await inspectVcs();
  assert.equal(vcs.ok,true);
  assert.ok(vcs.branch&&vcs.shortSha);
});
