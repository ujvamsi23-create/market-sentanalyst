'use strict';

const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const path = require('node:path');
const {metrics: priceMetrics} = require('./public/analytics.js');
const seed = require('./large-cap-observations.json');

const run = promisify(execFile);
const day = 86400000;
const caches = new WeakMap();
const financialSector = /bank|financ|insur|broking|brokerage|asset management|lending|capital markets|depositor|investment compan|stock exchange|microfinance|wealth management/i;
const rules = [
  'Membership in the current AMFI large-cap classification. Banks, insurers and financial intermediaries require a separate balance-sheet model.',
  'Two consecutive March financial years, positive and growing sales and profits, positive operating cash flow, ROCE ≥15%, debt/equity ≤0.75 and positive P/E.',
  'At least 50 dated closes, close above its 20-session average above its 50-session average, positive 20-session return and Wilder RSI from 45 to 70.',
  'Rank by 20-session price return, then ROCE, then ticker. Show up to ten. Unadjusted daily closes can be affected by corporate actions.'
];
const ist = time => new Date(time + 330*60000).toISOString();
const age = (date,now) => (Date.parse(ist(now).slice(0,10))-Date.parse(date))/day;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const rounded = value => finite(value) ? Math.round(value*100)/100 : null;
const positive = value => finite(value) && value>0;
const ratio = (a,b) => finite(a) && positive(b) ? a/b : null;
const change = (a,b) => positive(a) && positive(b) ? (a/b-1)*100 : null;

function expectedClose(now){
  const local = new Date(ist(now));
  if(local.getUTCHours()<16)local.setUTCDate(local.getUTCDate()-1);
  while([0,6].includes(local.getUTCDay()))local.setUTCDate(local.getUTCDate()-1);
  return local.toISOString().slice(0,10);
}

function state(services){
  if(!caches.has(services))caches.set(services,{
    observations:seed, attempts:new Map(), extra:new Map(), prices:new Map(), pending:new Map()
  });
  return caches.get(services);
}

async function fetchPublic(mode,ticker){
  const args=[path.join(__dirname,'equity-source.py'),mode];
  if(ticker)args.push(ticker);
  const {stdout}=await run(process.env.DESK_PYTHON || (process.platform==='win32'?'python':'python3'),args,{
    windowsHide:true,encoding:'utf8',timeout:mode==='snapshot'?12*60000:22000,maxBuffer:8000000,
    env:{...process.env,PYTHONIOENCODING:'utf-8',PYTHONDONTWRITEBYTECODE:'1'}
  });
  return JSON.parse(stdout);
}

function publicSnapshot(store,now){
  const snapshot=store.observations;
  const samples=Object.values(snapshot.companies);
  const freshest=samples.reduce((date,p)=>p.capturedAt>date?p.capturedAt:date,'');
  if((snapshot.classification.validUntil<ist(now).slice(0,10) || age(freshest,now)>10) &&
      now-(store.attempts.get('snapshot')||0)>day){
    store.attempts.set('snapshot',now);
    fetchPublic('snapshot').then(next=>{
      if(Object.keys(next.companies).length && next.classification.asOf>=snapshot.classification.asOf){
        store.observations={classification:next.classification,
          companies:{...snapshot.companies,...next.companies},closes:{...snapshot.closes,...next.closes}};
      }
    }).catch(()=>{ /* Use dated observations while the public provider is unavailable. */ });
  }
  return snapshot;
}

function latestProfile(...rows){
  return rows.filter(row=>row?.financials?.length)
    .sort((a,b)=>(b.financialsCapturedAt||b.capturedAt||'').localeCompare(a.financialsCapturedAt||a.capturedAt||''))[0];
}

function fundamental(row){
  const annual=row?.financials||[], latest=annual.at(-1)||{}, prior=annual.at(-2)||{};
  const consecutive=latest.year===prior.year+1;
  return {latest,consecutive,salesGrowth:consecutive?change(latest.sales,prior.sales):null,
    profitGrowth:consecutive?change(latest.pat,prior.pat):null,debtEquity:ratio(row?.borrowingsCr,row?.equityCr)};
}

function quality(row,now){
  if(!row?.sector || financialSector.test(row.sector))return false;
  const {latest,salesGrowth,profitGrowth,debtEquity}=fundamental(row);
  const captureAge=age(row.financialsCapturedAt||row.capturedAt,now);
  const fiscalAge=age(latest.year+'-03-31',now);
  const valuationAge=age(row.quoteDate,now);
  return captureAge>=0 && captureAge<=90 && fiscalAge>=0 && fiscalAge<=500 && valuationAge>=0 && valuationAge<=30 &&
    positive(salesGrowth) && positive(profitGrowth) && positive(latest.operatingCashFlowCr) && latest.roce>=15 &&
    finite(debtEquity) && debtEquity>=0 && debtEquity<=0.75 && positive(row.pe);
}

function swing(rows,target){
  const ordered=rows.filter(r=>positive(r.close) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date<=target);
  if(ordered.length<50 || ordered.at(-1).date!==target)return null;
  const tail=ordered.slice(-50);
  if(tail.some((r,i)=>i && (r.date<=tail[i-1].date || Date.parse(r.date)-Date.parse(tail[i-1].date)>8*day ||
    Math.abs(r.close/tail[i-1].close-1)>.35)))return null;
  const {last,sma20,sma50,rsi}=priceMetrics(ordered);
  const return20d=change(last,ordered.at(-21).close);
  return {price:last,quoteDate:target,return20d,rsi,sma20,sma50,
    passes:last>sma20 && sma20>sma50 && return20d>0 && rsi>=45 && rsi<=70};
}

async function readDataset(services,store,now){
  if(!store.dataset || now-store.dataset.when>300000){
    if(!store.datasetTask)store.datasetTask=services.scorer.call('dataset').then(d=>{
      store.dataset={when:Date.now(),companies:new Map(d.companies.map(c=>[c.symbol,c]))};
    }).catch(()=>{}).finally(()=>{store.datasetTask=null;});
    await store.datasetTask;
  }
  return store.dataset?.companies || new Map();
}

function history(quote,seedChart){
  const results=new Map((seedChart?.rows||[]).map(([date,close])=>[date,close]));
  for(const row of quote?.history||[])if(positive(row.close))results.set(row.date,row.close);
  return Array.from(results,([date,close])=>({date,close})).sort((a,b)=>a.date.localeCompare(b.date));
}

async function shortlist(services){
  const now=Date.now(),store=state(services),snap=publicSnapshot(store,now),classification=snap.classification;
  const target=expectedClose(now), today=ist(now).slice(0,10), members=Object.keys(classification.members);
  const freshClassification=classification.asOf<=today && today<=classification.validUntil;
  const base={asOf:today,universe:members.length,assessed:0,eligible:0,items:[],rules,source:classification.source,
    classificationDate:classification.asOf,priceSession:target};
  if(!freshClassification)return {...base,coverageNote:'Awaiting an updated AMFI classification. Check again after the public list refreshes.'};
  const dataset=await readDataset(services,store,now);
  const profiles=members.map(ticker=>latestProfile(store.extra.get(ticker),snap.companies[ticker],dataset.get(ticker))).filter(Boolean);
  const qualified=profiles.filter(p=>quality(p,now));
  const candidates=[]; let assessed=0; const missing=[];
  for(const profile of qualified){
    const ticker=profile.symbol,chart=snap.closes[ticker],quote=store.prices.get(ticker);
    const metrics=swing(history(quote,chart),target);
    if(!metrics){missing.push(ticker);continue;}
    assessed++;
    if(!metrics.passes)continue;
    const {latest,debtEquity}=fundamental(profile);
    candidates.push({symbol:ticker,name:profile.name,price:metrics.price,quoteDate:target,return20d:rounded(metrics.return20d),
      rsi:rounded(metrics.rsi),roce:rounded(latest.roce),debtEquity:rounded(debtEquity),
      reason:'Rising earnings and positive operating cash flow; close above both rising-order moving averages.'});
  }
  const refresh=missing.filter(ticker=>now-(store.attempts.get('quote:'+ticker)||0)>900000);
  if(refresh.length && !store.priceTask){
    store.priceTask=(async()=>{
      for(let i=0;i<refresh.length;i+=4){
        await Promise.all(refresh.slice(i,i+4).map(async ticker=>{
          store.attempts.set('quote:'+ticker,Date.now());
          try{const quote=await services.feeds.call('stock',{symbol:ticker});store.prices.set(ticker,quote);}catch{}
        }));
      }
    })().finally(()=>{store.priceTask=null;});
  }
  candidates.sort((a,b)=>b.return20d-a.return20d || b.roce-a.roce || a.symbol.localeCompare(b.symbol));
  return {...base,assessed,eligible:candidates.length,items:candidates.slice(0,10),
    coverageNote:profiles.length+' financial profiles / '+members.length+' NSE-listed AMFI large caps. '+qualified.length+
      ' meet the fundamental gates; '+assessed+' have a usable close for '+target+'. '+
      (store.priceTask?'Price refresh running. Reopen or refresh the screen shortly. ':'')+
      'The last completed weekday is required. Exchange holidays can leave the screen empty.'};
}

async function equity(symbol,services){
  const ticker=String(symbol||'').trim().toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9.&_-]{0,31}$/.test(ticker))throw Object.assign(Error('Enter a valid NSE ticker.'),{status:400});
  const now=Date.now(),store=state(services),snap=publicSnapshot(store,now);
  const dataset=await readDataset(services,store,now);
  let profile=latestProfile(store.extra.get(ticker),snap.companies[ticker],dataset.get(ticker));
  const date=profile?.financialsCapturedAt || profile?.capturedAt;
  if((!profile||age(date,now)>1) && (store.pending.has(ticker) || (store.pending.size<4 && now-(store.attempts.get('company:'+ticker)||0)>3600000))){
    if(!store.pending.has(ticker)){
      store.attempts.set('company:'+ticker,now);
      store.pending.set(ticker,fetchPublic('company',ticker).then(row=>{
        if(store.extra.size>=250)store.extra.delete(store.extra.keys().next().value);
        store.extra.set(ticker,row);return row;
      }).catch(()=>null).finally(()=>store.pending.delete(ticker)));
    }
    profile=latestProfile(await store.pending.get(ticker),profile);
  }
  const cl=snap.classification,dayIST=ist(now).slice(0,10);
  const member=cl.members[ticker],largeCap=cl.validUntil>=dayIST && cl.asOf<=dayIST ? !!member:null;
  const empty={symbol:ticker,name:member?.name||ticker,sector:null,asOf:null,source:null,largeCap,metrics:[],financials:[],inferences:[],
    sources:[{label:'AMFI classification · '+cl.asOf,url:cl.source}],coverageNote:'No verified annual company financials are available for this ticker.'};
  if(!profile)return empty;
  const {latest,salesGrowth,profitGrowth,debtEquity}=fundamental(profile);
  const data=[['Market cap',profile.marketCapCr,'₹ crore'],['P/E',profile.pe,'×'],['Book value',profile.bookValue,'₹/share'],
    ['P/B',ratio(profile.price,profile.bookValue),'×'],['Dividend yield',profile.dividendYield,'%'],['ROE',profile.roe,'%'],
    ['Sales',latest.sales,'₹ crore'],['Net profit',latest.pat,'₹ crore'],['Operating margin',latest.opm,'%'],['ROCE',latest.roce,'%'],
    ['Sales YoY',salesGrowth,'%'],['Net profit YoY',profitGrowth,'%'],['Operating cash flow',latest.operatingCashFlowCr,'₹ crore'],
    ['Borrowings',profile.borrowingsCr,'₹ crore'],['Equity',profile.equityCr,'₹ crore'],['Debt/equity',debtEquity,'×']];
  const inferences=[];
  if(finite(salesGrowth)&&finite(profitGrowth))inferences.push('FY '+latest.year+' sales changed '+rounded(salesGrowth)+'% and profit changed '+rounded(profitGrowth)+'% year on year.');
  if(positive(latest.pat)&&finite(latest.operatingCashFlowCr))inferences.push('Operating cash flow covered '+rounded(100*latest.operatingCashFlowCr/latest.pat)+'% of reported annual profit.');
  if(financialSector.test(profile.sector||''))inferences.push('Financial-sector issuer. Assess asset quality, provisioning and regulatory capital separately; the industrial quality screen excludes this sector.');
  else inferences.push(quality(profile,now)?'Passes the fundamental gates. A current price trend must also qualify for the swing shortlist.':'The financial evidence does not clear every fundamental gate for the swing shortlist.');
  return {...empty,name:profile.name||ticker,sector:profile.sector,asOf:profile.financialsCapturedAt||profile.capturedAt,
    source:profile.source,metrics:data.map(([label,value,unit])=>({label,value:rounded(value),unit})),
    financials:profile.financials,inferences,sources:[{label:'Company financials',url:profile.source},...empty.sources],
    coverageNote:'Financial statements through March '+latest.year+'. Valuation quote dated '+(profile.quoteDate||'unknown')+'. Blank fields indicate unavailable evidence.'};
}

function scanFundamentals(services,now){return publicSnapshot(state(services),now);}
module.exports={shortlist,equity,expectedClose,quality,swing,scanFundamentals};
