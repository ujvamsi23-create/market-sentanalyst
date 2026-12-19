'use strict';

const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const path = require('node:path');
const fs = require('node:fs');
const {metrics: priceMetrics} = require('./public/analytics.js');
const {scoreCompanyPresets} = require('./scorer-presets.cjs');
const seed = require('./large-cap-observations.json');

const run = promisify(execFile);
const day = 86400000;
const caches = new WeakMap();
const financialSector = /bank|financ|insur|broking|brokerage|asset management|lending|capital markets|depositor|investment compan|stock exchange|exchange and data platform|microfinance|wealth management/i;
const rules = [
  'Membership in the current AMFI large-cap classification. Banks, insurers and financial intermediaries require a separate balance-sheet model.',
  'Two consecutive March financial years, positive and growing sales and profits, positive operating cash flow, ROCE ≥15%, debt/equity ≤0.75 and positive P/E.',
  'A final NSE close for the latest completed session and a dated close for each of the last 50 exchange sessions. Historical prices use official archives and dated provider observations.',
  'Close above its 20-session average above its 50-session average, positive 20-session return and Wilder RSI from 45 to 70.',
  'Rank by 20-session price return, then ROCE, then ticker. Show up to ten. Unadjusted daily closes can be affected by corporate actions.'
];
const ist = time => new Date(time + 330*60000).toISOString();
const age = (date,now) => (Date.parse(ist(now).slice(0,10))-Date.parse(date))/day;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const rounded = value => finite(value) ? Math.round(value*100)/100 : null;
const positive = value => finite(value) && value>0;
const ratio = (a,b) => finite(a) && positive(b) ? a/b : null;
const change = (a,b) => positive(a) && positive(b) ? (a/b-1)*100 : null;

function state(services){
  if(!caches.has(services))caches.set(services,{
    observations:readSnapshot(), attempts:new Map(), extra:new Map(), pending:new Map()
  });
  return caches.get(services);
}

async function fetchPublic(mode,ticker){
  const args=[path.join(__dirname,'equity-source.py'),mode];
  if(ticker)args.push(ticker);
  const {stdout}=await run(process.env.DESK_PYTHON || (process.platform==='win32'?'python':'python3'),args,{
    windowsHide:true,encoding:'utf8',timeout:mode==='history'?240000:mode==='session'?150000:22000,maxBuffer:8000000,
    env:{...process.env,PYTHONIOENCODING:'utf-8',PYTHONDONTWRITEBYTECODE:'1'}
  });
  return JSON.parse(stdout);
}

function cacheFile(){
  return process.env.DESK_PRIVATE && path.join(process.env.DESK_PRIVATE,'public-cache','large-cap-fundamentals.json');
}

function readSnapshot(){
  const file=cacheFile();
  if(file)try{
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    if(saved.classification?.members && saved.classification.asOf>=seed.classification.asOf && saved.companies){
      return {classification:saved.classification,companies:{...seed.companies,...saved.companies},closes:seed.closes};
    }
  }catch{}
  return seed;
}

function persist(store){
  const file=cacheFile();
  if(!file)return;
  const {classification,companies}=store.observations;
  try{
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const temp=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(temp,JSON.stringify({classification,companies}));
    fs.renameSync(temp,file);
  }catch{ /* In-memory observations remain available when disk storage fails. */ }
}

function lookupProfile(store,ticker){
  if(store.pending.has(ticker))return store.pending.get(ticker);
  store.attempts.set('company:'+ticker,Date.now());
  const task=fetchPublic('company',ticker).then(row=>{
    if(row?.symbol!==ticker || !row.financials?.length || !row.capturedAt)return null;
    if(store.extra.size>=250)store.extra.delete(store.extra.keys().next().value);
    store.extra.set(ticker,row);
    if(store.observations.classification.members[ticker]){
      const old=store.observations;
      store.observations={...old,companies:{...old.companies,[ticker]:latestProfile(row,old.companies[ticker])}};
      persist(store);
    }
    return row;
  }).catch(()=>null).finally(()=>store.pending.delete(ticker));
  store.pending.set(ticker,task);
  return task;
}

function publicSnapshot(store,now){
  const snapshot=store.observations;
  if(!process.env.DESK_PRIVATE)return snapshot;
  if(snapshot.classification.validUntil<ist(now).slice(0,10) && !store.membershipTask &&
      now-(store.attempts.get('membership')||0)>3600000){
    store.attempts.set('membership',now);
    store.membershipTask=fetchPublic('membership').then(next=>{
      if(next.asOf>store.observations.classification.asOf){
        store.observations={...store.observations,classification:next};
        persist(store);
      }
    }).catch(()=>{}).finally(()=>{store.membershipTask=null;});
  }
  if(!store.fundamentalTask){
    const needed=Object.keys(snapshot.classification.members).filter(code=>{
      const row=snapshot.companies[code];
      const stale=!row?.financials?.length || !finite(row.financials.at(-1)?.operatingCashFlowCr) ||
        !(age(row.financialsCapturedAt||row.capturedAt,now)>=0 && age(row.financialsCapturedAt||row.capturedAt,now)<=7);
      return stale && now-(store.attempts.get('company:'+code)||0)>day;
    }).sort((a,b)=>(snapshot.companies[a]?.capturedAt||'').localeCompare(snapshot.companies[b]?.capturedAt||''));
    if(needed.length){
      const worker=async()=>{
        while(needed.length && store.pending.size<4){
          const symbol=needed.shift();
          await lookupProfile(store,symbol);
        }
      };
      store.fundamentalTask=Promise.all([worker(),worker(),worker()]).finally(()=>{store.fundamentalTask=null;});
    }
  }
  return store.observations;
}

async function marketSession(store,now){
  const cutoff=ist(now).slice(11,16)>='15:30' ? ist(now).slice(0,10) : ist(now-day).slice(0,10);
  if(!store.sessionTask && (store.sessionCutoff!==cutoff || now-(store.sessionAttempt||0)>5*60000)){
    store.sessionCutoff=cutoff;
    store.sessionAttempt=now;
    store.sessionTask=fetchPublic('session').then(row=>{store.exchange=row;}).catch(()=>{})
      .finally(()=>{store.sessionTask=null;});
  }
  if(!store.exchange && store.sessionTask){
    let timer;
    try{await Promise.race([store.sessionTask,new Promise(resolve=>{timer=setTimeout(resolve,2500);})]);}
    finally{clearTimeout(timer);}
  }
  const row=store.exchange;
  const verified=!!(row?.latest && row.calendarKnown && row.cutoff===cutoff && row.latest===row.expected);
  return {row,verified};
}
function latestProfile(...rows){
  const now=Date.now();
  // The general scorer also supplies companies, but its narrower statement
  // schema omits operating cash flow. Retain the richer same-period evidence,
  // while backfilling missing historical annual prices/dividends from companion rows.
  const captured=r=>r.financialsCapturedAt||r.capturedAt||'';
  const recentCashFlow=r=>finite(r.financials.at(-1).operatingCashFlowCr) &&
    age(captured(r),now)>=0 && age(captured(r),now)<=90 && age(r.quoteDate,now)>=0 && age(r.quoteDate,now)<=30;
  const sorted=rows.filter(row=>row?.financials?.length).sort((a,b)=>
    b.financials.at(-1).year-a.financials.at(-1).year ||
    Number(recentCashFlow(b))-Number(recentCashFlow(a)) || captured(b).localeCompare(captured(a)));
  const top=sorted[0];
  if(!top||sorted.length<2)return top;
  const merged={...top,financials:top.financials.map(r=>({...r}))};
  const byYear=new Map(merged.financials.map(r=>[r.year,r]));
  for(const extra of sorted.slice(1)){
    for(const key of ['marketCapCr','equityCr','borrowingsCr','pe','peerPe','price','quoteDate','roe','bookValue','dividendYield']){
      if(merged[key]==null&&extra[key]!=null)merged[key]=extra[key];
    }
    const sameBasis=!merged.accountingBasis||!extra.accountingBasis||merged.accountingBasis===extra.accountingBasis;
    for(const row of extra.financials){
      const existing=byYear.get(row.year);
      if(existing){
        for(const field of sameBasis?['sales','pat','opm','roce','tax','dividend','price','operatingCashFlowCr']:['price']){
          if(existing[field]==null&&finite(row[field]))existing[field]=row[field];
        }
      }else if(sameBasis){
        const clone={...row};
        byYear.set(row.year,clone);
      }
    }
  }
  merged.financials=[...byYear.values()].sort((a,b)=>a.year-b.year);
  return merged;
}

function fundamental(row){
  const annual=row?.financials||[], latest=annual.at(-1)||{}, prior=annual.at(-2)||{};
  const consecutive=latest.year===prior.year+1 && (latest.period||'Mar').slice(0,3)===(prior.period||'Mar').slice(0,3);
  return {latest,consecutive,salesGrowth:consecutive?change(latest.sales,prior.sales):null,
    profitGrowth:consecutive?change(latest.pat,prior.pat):null,debtEquity:ratio(row?.borrowingsCr,row?.equityCr)};
}

function qualityStage(row,now){
  if(!row?.financials?.length)return 'Missing financial history';
  if(!row.sector)return 'Missing sector';
  if(financialSector.test(row.sector))return 'Sector requires a separate model';
  const {latest,consecutive,salesGrowth,profitGrowth,debtEquity}=fundamental(row);
  if(row.financials.slice(-2).some(r=>r.period && !r.period.startsWith('Mar ')))
    return 'Fiscal calendar outside March screen';
  const captureAge=age(row.financialsCapturedAt||row.capturedAt,now);
  const fiscalAge=age(latest.year+'-03-31',now),valuationAge=age(row.quoteDate,now);
  if(!(captureAge>=0 && captureAge<=90 && fiscalAge>=0 && fiscalAge<=500 && valuationAge>=0 && valuationAge<=30))
    return 'Stale or undated financial evidence';
  if(!consecutive || ![latest.operatingCashFlowCr,latest.roce,debtEquity,row.pe].every(finite) ||
      !row.financials.slice(-2).every(y=>finite(y.sales)&&finite(y.pat)))return 'Incomplete fundamentals';
  if(!(positive(salesGrowth) && positive(profitGrowth) && positive(latest.operatingCashFlowCr) && latest.roce>=15 &&
       debtEquity>=0 && debtEquity<=0.75 && positive(row.pe)))return 'Fundamental thresholds failed';
  return 'Passed fundamentals';
}
function quality(row,now){return qualityStage(row,now)==='Passed fundamentals';}
function swing(rows,target){
  const ordered=rows.filter(r=>positive(r.close) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date<=target);
  if(ordered.length<50 || ordered.at(-1).date!==target)return null;
  const tail=ordered.slice(-50);
  if(tail.some((r,i)=>i && (r.date<=tail[i-1].date || Date.parse(r.date)-Date.parse(tail[i-1].date)>8*day ||
    Math.abs(r.close/tail[i-1].close-1)>.35)))return null;
  const {last,sma20,sma50,rsi}=priceMetrics(ordered);
  const return20d=change(last,ordered.at(-21).close);
  const recent20=ordered.slice(-20).map(r=>r.close);
  const support=Math.min(...recent20.slice(-15)),resistance=Math.max(...recent20);
  const sma20DistPct=sma20?change(last,sma20):0,sma50DistPct=sma50?change(last,sma50):0;
  const stopLoss=Math.min(sma20||last*0.97,support)*0.988;
  const targetPrice=last+(last-stopLoss)*2;
  const setupType=last/resistance>=0.992?'Breakout Watch':sma20DistPct<=2.2?'20-SMA Pullback':rsi>=60?'Momentum Leader':'Trend Continuation';
  const optionsIdea=sma20DistPct<=3&&rsi<63?'Bull Put Spread':'Covered Call';
  return {price:last,quoteDate:target,return20d,rsi,sma20,sma50,sma20DistPct,sma50DistPct,support,resistance,stopLoss,targetPrice,setupType,optionsIdea,
    passes:last>sma20 && sma20>sma50 && return20d>0 && rsi>=45 && rsi<=70};
}

async function readDataset(services,store,now,force=false){
  if(!store.dataset || force || now-store.dataset.when>300000){
    if(!store.datasetTask)store.datasetTask=services.scorer.call('dataset').then(d=>{
      store.dataset={when:Date.now(),companies:new Map((d?.companies||[]).map(c=>[c.symbol,c]))};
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
  const today=ist(now).slice(0,10),members=Object.keys(classification.members);
  const [session,dataset]=await Promise.all([marketSession(store,now),readDataset(services,store,now)]);
  const report=session.row,target=report?.latest||null;
  const classificationCurrent=classification.asOf<=today && today<=classification.validUntil;
  const stages=Object.fromEntries(['Classification expired','Missing financial history','Missing sector','Sector requires a separate model',
    'Fiscal calendar outside March screen','Stale or undated financial evidence','Incomplete fundamentals','Fundamental thresholds failed',
    'Awaiting verified session','Missing official close or 50-session history','Swing thresholds failed','Qualified'].map(k=>[k,0]));
  let fundamentalsPassed=0,assessed=0;
  const candidates=[],missing=[],days=(report?.sessions||[]).filter(d=>d<=target).slice(-50);
  for(const code of members){
    if(!classificationCurrent){stages['Classification expired']++;continue;}
    const profile=latestProfile(store.extra.get(code),snap.companies[code],dataset.get(code));
    const stage=qualityStage(profile,now);
    if(stage!=='Passed fundamentals'){stages[stage]++;continue;}
    fundamentalsPassed++;
    if(!session.verified){stages['Awaiting verified session']++;continue;}
    const official=report.histories[code]||[],observed=history(null,snap.closes[code]);
    // The verified exchange close overrides quote-provider bars for the same session.
    const merged=history({history:official.map(([date,close])=>({date,close}))},
      {rows:observed.map(({date,close})=>[date,close])});
    const tail=merged.filter(r=>r.date<=target).slice(-50);
    const current=official.at(-1)?.[0]===target && days.length===50 &&
      tail.length===50 && tail.every((r,i)=>r.date===days[i]);
    const metrics=current?swing(merged,target):null;
    if(!metrics){stages['Missing official close or 50-session history']++;missing.push(code);continue;}
    assessed++;
    if(!metrics.passes){stages['Swing thresholds failed']++;continue;}
    const {latest,debtEquity}=fundamental(profile);
    const reason=`${metrics.setupType}: +${rounded(metrics.sma20DistPct)}% above 20-SMA (₹${rounded(metrics.sma20)}), S/R ₹${rounded(metrics.support)} / ₹${rounded(metrics.resistance)} · ROCE ${rounded(latest.roce)}%.`;
    candidates.push({symbol:code,name:profile.name,price:metrics.price,quoteDate:target,return20d:rounded(metrics.return20d),
      rsi:rounded(metrics.rsi),roce:rounded(latest.roce),debtEquity:rounded(debtEquity),
      sma20:rounded(metrics.sma20),sma50:rounded(metrics.sma50),sma20DistPct:rounded(metrics.sma20DistPct),
      support:rounded(metrics.support),resistance:rounded(metrics.resistance),
      stopLoss:rounded(metrics.stopLoss),targetPrice:rounded(metrics.targetPrice),
      setupType:metrics.setupType,optionsIdea:metrics.optionsIdea,reason});
    stages.Qualified++;
  }
  if(missing.length && !store.priceTask && now-(store.attempts.get('archive:'+target)||0)>900000){
    store.attempts.set('archive:'+target,now);
    // One exchange report fills all tickers for that day, also on a fresh installation.
    store.priceTask=fetchPublic('history').then(row=>{
      if(row.cutoff===store.sessionCutoff)store.exchange=row;
    }).catch(()=>{}).finally(()=>{store.priceTask=null;});
  }
  candidates.sort((a,b)=>b.return20d-a.return20d || b.roce-a.roce || a.symbol.localeCompare(b.symbol));
  let coverageNote='Each candidate cleared the financial and price rules using the published NSE close.';
  if(!classificationCurrent)coverageNote='Waiting for the latest AMFI classification.';
  else if(!session.verified)coverageNote=report?.latest && report?.expected && report.latest<report.expected ?
    'The expected session’s final exchange report is pending.' : 'Awaiting confirmation of the exchange calendar and final daily close.';
  return {asOf:today,universe:members.length,assessed,eligible:candidates.length,items:candidates.slice(0,10),rules,
    source:classification.source,classificationDate:classification.asOf,priceSession:target,
    expectedSession:report?.expected||null,archiveSource:report?.archiveSource||null,calendarSource:report?.calendarSource||null,
    checkedAt:report?.checkedAt||null,fresh:session.verified,refreshing:!!(store.priceTask||store.fundamentalTask||store.sessionTask),
    stages,fundamentalsPassed,coverageNote};
}

async function scorerLookup(services,ticker){
  try{
    const status=await services?.scorer?.call('status');
    if(!status?.csrfToken)return null;
    const res=await services.scorer.call('score',{symbol:ticker,_token:status.csrfToken});
    return res?.company||null;
  }catch{return null;}
}

async function equity(symbol,services){
  const ticker=String(symbol||'').trim().toUpperCase();
  if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(ticker))throw Object.assign(Error('Enter a valid NSE ticker.'),{status:400});
  const now=Date.now(),store=state(services),snap=publicSnapshot(store,now);
  let dataset=await readDataset(services,store,now);
  let dsRow=dataset.get(ticker);
  if(!dsRow?.financials?.length && store.dataset && now-(store.datasetRefreshAt||0)>5000){
    store.datasetRefreshAt=now;
    dataset=await readDataset(services,store,now,true);
    dsRow=dataset.get(ticker);
  }
  let profile=latestProfile(store.extra.get(ticker),snap.companies[ticker],dsRow);
  const date=profile?.financialsCapturedAt || profile?.capturedAt;
  if((!profile||age(date,now)>1) && (store.pending.has(ticker) || (store.pending.size<4 && now-(store.attempts.get('company:'+ticker)||0)>3600000))){
    profile=latestProfile(await lookupProfile(store,ticker),profile);
  }
  if((!profile||!profile.financials?.length) && now-(store.attempts.get('scorer:'+ticker)||0)>300000){
    store.attempts.set('scorer:'+ticker,now);
    const scoredRow=await scorerLookup(services,ticker);
    if(scoredRow?.financials?.length){
      if(store.extra.size>=250)store.extra.delete(store.extra.keys().next().value);
      store.extra.set(ticker,scoredRow);
      profile=latestProfile(scoredRow,profile);
    }
  }
  const cl=snap.classification,dayIST=ist(now).slice(0,10);
  const member=cl.members[ticker],largeCap=cl.validUntil>=dayIST && cl.asOf<=dayIST ? !!member:null;
  const empty={symbol:ticker,name:member?.name||ticker,sector:null,asOf:null,source:null,largeCap,metrics:[],financials:[],inferences:[],presetScores:null,
    sources:[{label:'AMFI classification · '+cl.asOf,url:cl.source}],coverageNote:'No verified annual company financials are available for this ticker.'};
  if(!profile)return empty;
  const {latest,salesGrowth,profitGrowth,debtEquity}=fundamental(profile);
  const presetScores=scoreCompanyPresets(profile,{asOf:profile.financialsCapturedAt||profile.capturedAt,refDate:dayIST});
  const data=[['Market cap',profile.marketCapCr,'₹ crore'],['P/E',profile.pe,'×'],['Book value',profile.bookValue,'₹/share'],
    ['P/B',ratio(profile.price,profile.bookValue),'×'],['Dividend yield',profile.dividendYield,'%'],['ROE',profile.roe,'%'],
    ['Sales',latest.sales,'₹ crore'],['Net profit',latest.pat,'₹ crore'],['Operating margin',latest.opm,'%'],['ROCE',latest.roce,'%'],
    ['Sales YoY',salesGrowth,'%'],['Net profit YoY',profitGrowth,'%'],['Operating cash flow',latest.operatingCashFlowCr,'₹ crore'],
    ['Borrowings',profile.borrowingsCr,'₹ crore'],['Equity',profile.equityCr,'₹ crore'],['Debt/equity',debtEquity,'×']];
  const inferences=[];
  if(finite(salesGrowth)&&finite(profitGrowth))inferences.push('For the year ending '+(latest.period||'Mar '+latest.year)+', sales changed '+rounded(salesGrowth)+'% and profit changed '+rounded(profitGrowth)+'% year on year.');
  if(positive(latest.pat)&&finite(latest.operatingCashFlowCr))inferences.push('Operating cash flow covered '+rounded(100*latest.operatingCashFlowCr/latest.pat)+'% of reported annual profit.');
  if(financialSector.test(profile.sector||''))inferences.push('Financial-sector issuer. Assess asset quality, provisioning and regulatory capital separately; the industrial quality screen excludes this sector.');
  else inferences.push(quality(profile,now)?'Passes the fundamental gates. A current price trend must also qualify for the swing shortlist.':'The financial evidence does not clear every fundamental gate for the swing shortlist.');
  if(presetScores?.summaryText)inferences.push(presetScores.summaryText);
  return {...empty,name:profile.name||ticker,sector:profile.sector,asOf:profile.financialsCapturedAt||profile.capturedAt,
    source:profile.source,metrics:data.map(([label,value,unit])=>({label,value:rounded(value),unit})),
    financials:profile.financials,inferences,presetScores,sources:[{label:'Company financials',url:profile.source},...empty.sources],
    coverageNote:(profile.accountingBasis==='standalone'?'Standalone':'Consolidated')+' financial statements through '+(latest.period||'Mar '+latest.year)+'. Valuation quote dated '+(profile.quoteDate||'unknown')+'. Blank fields indicate unavailable evidence.'};
}

function scanFundamentals(services,now){return publicSnapshot(state(services),now);}
function warmEquityResearch(services){
  if(!process.env.DESK_PRIVATE)return;
  const store=state(services),now=Date.now(),local=ist(now);
  const cutoff=(local.slice(11,16)>='15:30'?local:ist(now-day)).slice(0,10);
  if(store.warming || (store.warmCutoff===cutoff && now<(store.nextWarm||0)))return;
  store.warmCutoff=cutoff;
  store.nextWarm=now+15*60000;
  store.warming=shortlist(services).then(result=>{
    if(result.fresh && result.assessed>0)store.nextWarm=Date.now()+4*3600000;
  }).catch(()=>{}).finally(()=>{store.warming=null;});
}
function equityResearchBusy(services){
  const store=caches.get(services);
  return !!(store && (store.warming || store.pending.size || store.priceTask || store.fundamentalTask || store.membershipTask || store.sessionTask));
}
module.exports={shortlist,equity,quality,swing,scanFundamentals,equityResearchBusy,warmEquityResearch};
