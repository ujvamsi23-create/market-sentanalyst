'use strict';
const {test}=require('node:test');
// Managed upgrades run these fixtures on machines with populated caches.
delete process.env.DESK_PRIVATE;
const assert=require('node:assert/strict');
const {calculateTax}=require('../public/analytics.js');
const {createUsMarket,US_UNIVERSE}=require('../us-market.cjs');
const {createAutonomousDesk}=require('../autonomous-agents.cjs');
const {rankedDecisions}=require('../decision-desk.cjs');
const {taxWorksheetRows}=require('../public/strategy-tools.js');
const {createBrokerBridges}=require('../broker-bridges.cjs');
const {verifyLicense}=require('../license-gate.cjs');
const {signLicense,generateOperatorKeypair}=require('../../tools/issue-license.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('India Resident investing in US: LTCG (>24m), Rule 115 FX gain, W-8BEN DTAA, LRS TCS & $60k Estate alert',()=>{
  const ltcg=calculateTax({
    residency:'india_resident_us',
    holdingMonths:30,
    buyUsd:10000,
    sellUsd:15000,
    dividendsUsd:400,
    buyFx:80,
    sellFx:85,
    indiaSlabPct:30,
    hasW8Ben:true,
    lrsThresholdInr:1000000,
    remittedInr:1200000
  });
  assert.equal(ltcg.isLongTerm,true);
  assert.equal(ltcg.holdingThresholdMonths,24);
  assert.equal(ltcg.costInr,800000);
  assert.equal(ltcg.proceedsInr,1275000);
  assert.equal(ltcg.capitalGainInr,475000);
  assert.equal(ltcg.fxComponentInr,50000); // 10000 * (85 - 80)
  // 475000 * 12.5% * 1.04 = 61750
  assert.equal(Math.round(ltcg.cgTaxInr),61750);
  // W-8BEN 25% of $400 * 85 = ₹8,500
  assert.equal(Math.round(ltcg.usDivWithheldInr),8500);
  // India slab 30% * 1.04 = 31.2% on ₹34,000 = ₹10,608 gross -> ₹2,108 net after $8,500 FTC
  assert.equal(Math.round(ltcg.ftcCreditInr),8500);
  assert.equal(Math.round(ltcg.indiaNetDivTaxInr),2108);
  // LRS TCS 20% above 10L on 12L = ₹40,000
  assert.equal(Math.round(ltcg.tcsInr),40000);
  assert.equal(ltcg.estateTaxAlert,false);

  const stcgAndEstate=calculateTax({
    residency:'india_resident_us',
    holdingMonths:18,
    buyUsd:50000,
    sellUsd:70000,
    dividendsUsd:0,
    buyFx:84,
    sellFx:85,
    indiaSlabPct:30,
    hasW8Ben:false
  });
  assert.equal(stcgAndEstate.isLongTerm,false);
  assert.equal(stcgAndEstate.estateTaxAlert,true);
  assert.ok(stcgAndEstate.notes.some(n=>n.includes('$60,000')));
  assert.ok(stcgAndEstate.cgTaxInr>0);
});

test('US Citizen / Resident: LTCG stacking, STCG ordinary brackets, 3.8% NIIT, State tax & PFIC alert',()=>{
  const ltcgNiit=calculateTax({
    residency:'us_citizen',
    filingStatus:'single',
    holdingMonths:18,
    buyUsd:20000,
    sellUsd:70000, // +$50k LTCG
    dividendsUsd:4000,
    otherIncomeUsd:180000, // MAGI = 234000 -> exceeds $200k by $34k
    qualifiedDividend:true,
    stateTaxPct:5,
    holdsIndianMfOrEtf:true
  });
  assert.equal(ltcgNiit.isLongTerm,true);
  assert.equal(ltcgNiit.holdingThresholdMonths,12);
  // Excess MAGI = 34000, NII = 54000 -> 3.8% of 34000 = $1,292
  assert.equal(Math.round(ltcgNiit.niitTax),1292);
  // State tax = 5% of $54,000 = $2,700
  assert.equal(Math.round(ltcgNiit.stateTaxUsd),2700);
  assert.equal(ltcgNiit.pficAlert,true);
  assert.ok(ltcgNiit.notes.some(n=>n.includes('PFIC')));
  // Fed LTCG stacked above 180k-15k=165k falls squarely in 15% bracket -> 50k * 15% = $7,500
  assert.equal(Math.round(ltcgNiit.fedCgTax),7500);

  const stcgMfj=calculateTax({
    residency:'us_citizen',
    filingStatus:'mfj',
    holdingMonths:6,
    buyUsd:10000,
    sellUsd:20000,
    dividendsUsd:0,
    otherIncomeUsd:90000, // MFJ below $250k NIIT
    stateTaxPct:0,
    holdsIndianMfOrEtf:false
  });
  assert.equal(stcgMfj.isLongTerm,false);
  assert.equal(stcgMfj.niitTax,0);
  assert.equal(stcgMfj.pficAlert,false);
  assert.ok(stcgMfj.fedCgTax>0);

  const zeroOther=calculateTax({
    residency:'us_citizen',
    filingStatus:'single',
    holdingMonths:18,
    buyUsd:10000,
    sellUsd:20000,
    dividendsUsd:0,
    otherIncomeUsd:0,
    stateTaxPct:0
  });
  assert.equal(zeroOther.otherIncome,0);
  assert.equal(zeroOther.fedCgTax,0);
});

test('US Market service: universe search and offline baseline indices, stock quotes & shortlist',async()=>{
  assert.ok(US_UNIVERSE.length>=25);
  const us=createUsMarket({fetchImpl:async()=>{throw new Error('offline');}});
  const hits=us.findUs({q:'NVDA'});
  assert.equal(hits.items[0].code,'NVDA');
  assert.equal(hits.items[0].kind,'us');
  assert.equal(hits.items[0].currency,'USD');

  const idx=await us.indices();
  assert.equal(idx.offline,true);
  assert.equal(idx.synthetic,true);
  assert.equal(idx.indices.length,3);
  assert.deepEqual(idx.indices.map(i=>i.symbol),['SP500','NASDAQ','DOW']);
  assert.equal(idx.usVix,null);assert.equal(idx.usdInr,null);

  const aapl=await us.stock('AAPL');
  assert.equal(aapl.symbol,'AAPL');
  assert.equal(aapl.currency,'USD');
  assert.equal(aapl.synthetic,true);
  assert.match(aapl.source,/simulated/i);
  assert.equal(us.cachedStock('AAPL'),null);
  assert.ok(aapl.history.length>=60);

  const list=await us.shortlist();
  assert.equal(list.currency,'USD');
  assert.equal(list.unavailable,true);
  assert.deepEqual(list.items,[]);
});

test('Autonomous USD options recommender formats playbook in $ without rupee symbols',async()=>{
  const us=createUsMarket({fetchImpl:async()=>{throw new Error('offline');}});
  const aapl=await us.stock('AAPL');
  const auto=createAutonomousDesk({usMarket:us});
  const rec=await auto.recommendOptions({
    symbol:'AAPL',
    spot:aapl.price,
    currency:'$',
    lotOverride:100,
    bars:aapl.history,
    nse:{indiaVix:14.5}
  });
  assert.equal(rec.currency,'$');
  assert.ok(rec.strategies.length>=2);
  const allText=rec.playbook.blocks.map(b=>b.text).join(' ');
  assert.ok(allText.includes('$'), 'Expected $ in USD playbook text');
  assert.equal(allText.includes('₹'),false,'Expected no ₹ symbol in USD playbook text');
});

test('AI Desk rankedDecisions supports US holdings with USD valuation & currency flag',async()=>{
  const us=createUsMarket({fetchImpl:async()=>{throw new Error('offline');}});
  const nvda=await us.stock('NVDA');
  const today=Date.parse(nvda.asOf+'T12:00:00Z');
  const cache=new Map([['us:NVDA',{...nvda,synthetic:false}]]);
  const items=rankedDecisions([
    {kind:'Watchlist',instrument:'us',symbol:'NVDA',note:'NVIDIA Corporation',holding:true,position:{quantity:10,unitCost:100}}
  ],{
    cache,
    lookup:(k,sym)=>k==='us'&&sym==='NVDA'?{code:'NVDA',name:'NVIDIA Corporation',category:'Semiconductors',kind:'us'}:null,
    now:today
  });
  assert.equal(items.length,1);
  assert.equal(items[0].symbol,'NVDA');
  assert.equal(items[0].kind,'us');
  assert.equal(items[0].currency,'USD');
  assert.equal(items[0].position.value,+(nvda.price*10).toFixed(4));
  assert.ok(items[0].evidence.rsi!=null);
});

test('Indian & Global index catalog keeps Indian defaults and Stooq keyless CSV fallback works',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('offline fixture');});
  const mc=require('../market-context.cjs');
  const defs=await mc.indices();
  assert.deepEqual(defs.indices.map(i=>i.symbol),['NIFTY','BANKNIFTY']);
  const cat=mc.listIndianCatalog();
  assert.ok(cat.some(c=>c.symbol==='SENSEX'));
  assert.ok(cat.some(c=>c.symbol==='NIFTYIT'));
  const sensex=await mc.indexBySymbol('SENSEX');
  assert.equal(sensex.symbol,'SENSEX');
  assert.equal(sensex.synthetic,true);
  assert.equal(sensex.currency,'INR');
  assert.ok(sensex.history.length>=20);

  const csv=[
    'Date,Open,High,Low,Close,Volume',
    '2026-12-10,6000,6050,5990,6040,1000000',
    '2026-12-11,6040,6080,6030,6075,1100000'
  ].join('\n');
  const usStooq=createUsMarket({fetchImpl:async(url)=>{
    if(String(url).includes('yahoo'))throw new Error('Yahoo unavailable');
    if(String(url).includes('stooq'))return new Response(csv,{status:200,headers:{'Content-Type':'text/csv'}});
    throw new Error('unexpected url');
  }});
  const rut=await usStooq.indexBySymbol('RUT');
  assert.equal(rut.symbol,'RUT');
  assert.equal(rut.price,6075);
  assert.match(rut.source,/Stooq/i);
  assert.ok(usStooq.listIndexCatalog().some(x=>x.symbol==='FTSE'));
});

test('India Domestic tax mode defaults cleanly with Sec 112A exemption and STCG 20% + Cess',()=>{
  const ltcg=calculateTax({buyInr:500000,sellInr:725000,holdingMonths:18,dividendsInr:10000,indiaSlabPct:30});
  assert.equal(ltcg.residency,'india_domestic');
  assert.equal(ltcg.isLongTerm,true);
  assert.equal(ltcg.ltcgExemptionUsedInr,125000);
  assert.equal(ltcg.taxableGainInr,100000);
  // 100000 * 12.5% * 1.04 = ₹13,000
  assert.equal(Math.round(ltcg.cgTaxInr),13000);
  // 10000 * 30% * 1.04 = ₹3,120
  assert.equal(Math.round(ltcg.divTaxInr),3120);
  assert.equal(Math.round(ltcg.totalFinalTaxInr),16120);

  const stcg=calculateTax({residency:'india_domestic',buyInr:100000,sellInr:150000,holdingMonths:8});
  assert.equal(stcg.isLongTerm,false);
  assert.equal(stcg.ltcgExemptionUsedInr,0);
  // 50000 * 20% * 1.04 = ₹10,400
  assert.equal(Math.round(stcg.cgTaxInr),10400);
});

test('FINNIFTY indexChain offline fallback and options recommender resolve spot and lot 65',async()=>{
  const mc=require('../market-context.cjs');
  const {createNseInsights}=require('../nse-insights.cjs');
  const fin={symbol:'FINNIFTY',price:22000,history:[],asOf:'2026-12-10'};
  const nse=createNseInsights({marketContext:{indexBySymbol:async()=>fin},fetchImpl:async()=>{throw new Error('offline');}});
  const chain=await nse.indexChain('FINNIFTY');
  assert.equal(chain.symbol,'FINNIFTY');
  assert.ok(chain.spot>0);
  assert.equal(chain.spot,fin.price);
  const auto=createAutonomousDesk({nseInsights:nse});
  const rec=await auto.recommendOptions({symbol:'FINNIFTY',spot:fin.price,bars:fin.history});
  assert.equal(rec.symbol,'FINNIFTY');
  assert.equal(rec.currency,'₹');
  assert.ok(rec.strategies.length>=2);
  assert.equal(rec.strategies[0].lot,65);
});

test('US charts use USD and reject simulations in evidence and holdings',()=>{
  const {chartEvidence}=require('../decision-desk.cjs');
  const quote={currency:'USD',history:[{date:'2026-12-01',close:10},{date:'2026-12-02',close:12}]};
  const req={symbol:'NVDA',anchors:[],period:0};
  assert.equal(chartEvidence(req,quote).slopeUsdPerSession,2);
  quote.synthetic=true;
  assert.throws(()=>chartEvidence(req,quote),{status:422});
  const [row]=rankedDecisions([{symbol:'NVDA',instrument:'us',kind:'Watchlist',holding:true,position:{quantity:2,unitCost:5}}],{cache:new Map([['us:NVDA',quote]])});
  assert.equal(row.evidence,null);
  assert.equal(row.position.value,null);
});

test('Tax worksheet rows cover India Domestic, India->US DTAA/LRS, and US Citizen IRS/PFIC breakdowns',()=>{
  const dom=taxWorksheetRows(calculateTax({buyInr:100000,sellInr:150000,holdingMonths:14}));
  assert.ok(dom.some(([k])=>k==='Sec 112A Exemption Applied'));
  const nri=taxWorksheetRows(calculateTax({residency:'india_resident_us',buyUsd:10000,sellUsd:70000,holdingMonths:30,dividendsUsd:200,buyFx:82,sellFx:85,indiaSlabPct:30,remittedInr:1200000}));
  assert.ok(nri.some(([k,v])=>k==='US Estate Tax Exposure Alert'&&v.includes('TRIGGERED')));
  const usc=taxWorksheetRows(calculateTax({residency:'us_citizen',buyUsd:10000,sellUsd:40000,holdingMonths:16,otherIncomeUsd:210000,holdsIndianMfOrEtf:true}));
  assert.ok(usc.some(([k,v])=>k==='IRS Form 8621 PFIC Alert'&&v==='TRIGGERED'));
});

test('Broker bridges mask DPAPI-saved keys, gate plans, and prefer authorized Alpaca US bars',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'desk-broker-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4,retryDelay:150}));
  const bridges=createBrokerBridges({privateDir:tmp});
  assert.equal(bridges.status().plan.id,'free');
  const st=bridges.configure({
    plan:'nri_tax_pro',
    licenseKey:'PRLX-FOUNDING-9988',
    provider:'alpaca',
    credentials:{apiKey:'PK1234567890ABCD',apiSecret:'SECRET_XYZ_9876'}
  });
  assert.equal(st.plan.id,'nri_tax_pro');
  assert.equal(st.licenseMasked,'••••9988');
  const alp=st.providers.find(p=>p.id==='alpaca');
  assert.equal(alp.configured,true);
  assert.equal(alp.masked.apiKey,'••••ABCD');
  assert.equal(alp.masked.apiSecret,'••••9876');

  const us=createUsMarket({
    brokerBridges:bridges,
    fetchImpl:async(url,opts)=>{
      if(String(url).includes('data.alpaca.markets')){
        assert.equal(opts.headers['APCA-API-KEY-ID'],'PK1234567890ABCD');
        return new Response(JSON.stringify({
          bars:[
            {t:'2026-12-14T05:00:00Z',o:135,h:138,l:134,c:137.5,v:2000000},
            {t:'2026-12-15T05:00:00Z',o:137,h:141,l:136.5,c:140.25,v:2500000}
          ]
        }),{status:200,headers:{'Content-Type':'application/json'}});
      }
      throw new Error('Should use authorized Alpaca feed first');
    }
  });
  const quote=await us.stock('NVDA');
  assert.equal(quote.price,140.25);
  assert.match(quote.source,/Alpaca Markets/i);
  assert.match(quote.delivery,/Authorized BYO feed/i);
  const cleared=bridges.configure({provider:'alpaca',clear:true});
  assert.equal(cleared.providers.find(p=>p.id==='alpaca').configured,false);
});

test('Ed25519 license gate signs, verifies offline entitlements, and rejects tampered or expired tokens',()=>{
  const {publicKeyPem,privateKeyPem}=generateOperatorKeypair();
  const baseNow=Date.UTC(2026,11,19,12,0,0);
  const token=signLicense({
    privateKeyPem,plan:'nri_tax_pro',holder:'founder@parallax.in',days:365,seats:2,now:baseNow
  });
  const ok=verifyLicense(token,{publicKeyPem,now:baseNow+86400000});
  assert.equal(ok.valid,true);
  assert.equal(ok.plan,'nri_tax_pro');
  assert.equal(ok.holder,'founder@parallax.in');
  assert.equal(ok.seats,2);

  // Tamper signature
  const tampered=token.slice(0,-4)+'AAAA';
  assert.equal(verifyLicense(tampered,{publicKeyPem,now:baseNow}).valid,false);

  // Expired check
  const expired=verifyLicense(token,{publicKeyPem,now:baseNow+400*86400000});
  assert.equal(expired.valid,false);
  assert.equal(expired.expired,true);

  // Broker bridges auto-activates signed PRLX1 entitlement and blocks invalid PRLX1 token
  const bridges=createBrokerBridges({publicKeyPem,now:()=>baseNow});
  const st=bridges.configure({licenseKey:token});
  assert.equal(st.plan.id,'nri_tax_pro');
  assert.equal(st.licenseInfo.valid,true);
  assert.equal(st.licenseInfo.holder,'founder@parallax.in');
  assert.throws(()=>bridges.configure({licenseKey:tampered}),{status:400});
});

test('Broker bridges fetch authorized Zerodha Kite NSE quotes into a dated OHLC bar',async()=>{
  const bridges=createBrokerBridges({
    fetchImpl:async(url,opts)=>{
      assert.match(String(url),/api\.kite\.trade\/quote\?i=NSE%3ATCS/);
      assert.equal(opts.headers['X-Kite-Version'],'3');
      assert.equal(opts.headers.Authorization,'token KITEKEY123:ACCESSTOKEN999');
      return new Response(JSON.stringify({
        status:'success',
        data:{
          'NSE:TCS':{
            last_price:3912.45,
            volume:1420500,
            timestamp:'2026-12-19 15:29:59',
            ohlc:{open:3880,high:3925,low:3871.2,close:3875}
          }
        }
      }),{status:200,headers:{'Content-Type':'application/json'}});
    }
  });
  bridges.configure({provider:'zerodha',credentials:{apiKey:'KITEKEY123',accessToken:'ACCESSTOKEN999'}});
  const q=await bridges.fetchIndianQuote('TCS');
  assert.equal(q.symbol,'TCS');
  assert.equal(q.price,3912.45);
  assert.equal(q.asOf,'2026-12-19');
  assert.equal(q.bar.open,3880);
  assert.equal(q.bar.high,3925);
  assert.equal(q.bar.low,3871.2);
  assert.match(q.delivery,/Zerodha Kite · Authorized BYO feed/i);
});
