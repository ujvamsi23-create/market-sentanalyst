'use strict';
const large=require('./large-cap-observations.json');
const equities=require('./equity-observations.json');
const snapshots=require('./snapshots.json');
const market=require('./market-context-data.json');
const {indicators,regression,trendline}=require('./public/equity-chart.js');

const dayMs=86400000;
const {rangeStart,periods}=require('./public/charts.js');
const chartPeriods=new Set([0,20,60,120,...periods]);
const round=n=>Number.isFinite(n)?Number(n.toFixed(4)):null;
const istDay=now=>new Date(now+19800000).toISOString().slice(0,10);
const fault=(status,message)=>Object.assign(new Error(message),{status});
const safeUrl=url=>typeof url==='string'&&url.startsWith('https://')?url:null;
const drivers=[
  {name:'Crude oil',pattern:/\b(crude|brent|wti|oil prices?)\b/i,
    near:'A sustained crude rise can pressure fuel users and support upstream producers. Check Brent and each company’s pass-through.',
    long:'Persistent import costs can affect inflation, margins and the current account. Check hedges, tariff resets and sourcing.'},
  {name:'Interest rates',pattern:/\b(repo|rbi|fed|fomc|monetary policy|interest rates?|bond yields?)\b/i,
    near:'Check the RBI decision and government bond yields. Rate surprises can move lenders, rate-sensitive equities and debt-fund NAVs.',
    long:'Funding costs, floating-rate debt, credit growth and portfolio duration determine sensitivity over multiple quarters.'},
  {name:'Indian rupee',pattern:/\b(rupee|inr|usd.inr)\b/i,
    near:'A weaker INR can raise import costs. Exporter benefits depend on hedges, invoicing currency and overseas expenses.',
    long:'Persistent FX moves can affect competitiveness and foreign-currency debt service. Verify net currency exposure in filings.'}
];

function macroContext(feed,now){
  const valid=(feed?.items||[]).filter(item=>{
    const age=now-Date.parse(item.published);
    return age>=0&&age<=3*dayMs&&item.title&&safeUrl(item.url);
  }).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  return drivers.map(({name,pattern,near,long})=>({
    name,near,long,headlines:valid.filter(item=>pattern.test(item.title)).slice(0,3)
      .map(({title,publisher,published,url})=>({title,publisher,published,url}))
  }));
}

function savedSeries(entry,kind,bars,cachedQuote){
  const {symbol}=entry;
  if(kind==='fund'){
    const fund=market.funds[symbol],snapshot=snapshots.fund[symbol];
    if(cachedQuote?.history?.length&&cachedQuote.history.at(-1).date>=(fund?.history.at(-1)?.[0]||snapshot?.history?.at(-1)?.date||'')){
      return {rows:cachedQuote.history,source:cachedQuote.source,url:safeUrl(cachedQuote.url)};
    }
    return {source:fund?'AMFI / MFAPI NAV history':snapshot?.source,
      url:fund?'https://api.mfapi.in/mf/'+symbol:safeUrl(snapshot?.url),
      rows:fund?fund.history.map(([date,close])=>({date,close})):snapshot?.history||[]};
  }
  if(kind==='us'){
    return !cachedQuote?.synthetic&&cachedQuote?.history?.length
      ?{rows:cachedQuote.history,source:cachedQuote.source||'Yahoo Finance · US Market',url:safeUrl(cachedQuote.url)}
      :{rows:[],source:null,url:null};
  }
  const stored=large.closes[symbol],snapshot=equities.stock[symbol]||snapshots.stock[symbol];
  const nse=bars(symbol),cached=cachedQuote?.history||[];
  const snapshotDate=snapshot?.history?.at(-1)?.date||'',storedDate=stored?.rows.at(-1)?.[0]||'';
  const cachedDate=cached.at(-1)?.date||'',nseDate=nse.at(-1)?.date||'';
  if(cached.length&&cachedDate>nseDate&&cachedDate>=storedDate&&cachedDate>=snapshotDate){
    return {rows:cached,source:cachedQuote.source,url:safeUrl(cachedQuote.url)};
  }
  if(nse.length&&nseDate>=storedDate&&nseDate>=snapshotDate){
    return {rows:nse,source:'NSE daily reports',url:'https://www.nseindia.com/all-reports'};
  }
  if(stored&&String(stored.rows.at(-1)?.[0])>=String(snapshot?.history?.at(-1)?.date||'')){
    return {rows:stored.rows.map(([date,close])=>({date,close})),source:'Saved Yahoo Finance closes',url:safeUrl(stored.source)};
  }
  return {rows:snapshot?.history||[],source:snapshot?.source,url:safeUrl(snapshot?.url)};
}

function relevantDrivers(kind,exposure){
  if(!exposure)return [];
  const names=[];
  if(kind==='fund'){
    if(/debt|bond|gilt|duration|money market|banking/i.test(exposure))names.push('Interest rates');
    if(/international|global|overseas/i.test(exposure))names.push('Indian rupee');
  }else if(kind==='us'){
    if(/oil|energy|commodit/i.test(exposure))names.push('Crude oil');
    if(/financ|bank|bond|treasury|rate/i.test(exposure))names.push('Interest rates');
    if(/tech|semiconductor|communication|etf|india/i.test(exposure))names.push('Indian rupee');
  }else{
    if(/oil|gas|energy|aviation|airline|paint|chemicals/i.test(exposure))names.push('Crude oil');
    if(/bank|financial|realty|finance|capital markets/i.test(exposure))names.push('Interest rates');
    if(/technology|software|IT services|pharma|export/i.test(exposure))names.push('Indian rupee');
  }
  return names;
}

function companyEvidence(profile,today){
  const years=Array.isArray(profile?.financials)?profile.financials.filter(row=>Number.isInteger(row.year)).sort((a,b)=>a.year-b.year):[];
  const last=years.at(-1),prior=years.at(-2),asOf=profile?.financialsCapturedAt||profile?.capturedAt;
  if(!last||!asOf||asOf.slice(0,10)>today)return null;
  const pct=key=>prior?.year===last.year-1&&Number.isFinite(last[key])&&prior[key]>0?
    round(100*(last[key]/prior[key]-1)):null;
  return {year:last.year,asOf,salesChange:pct('sales'),profitChange:pct('pat'),roce:round(last.roce),
    stale:Date.parse(today)-Date.parse(asOf)>90*dayMs,url:safeUrl(profile.source)};
}

function companyHeadlines(items,now,symbol,name){
  const words=String(name||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/ +/).filter(Boolean);
  const phrase=words.length>1?words.slice(0,2).join(' '):words[0]?.length>=6?words[0]:'';
  const seen=new Set();
  return [...items].sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)).filter(item=>{
    const age=now-Date.parse(item.published),title=String(item.title||'');
    if(!(age>=0&&age<=3*dayMs&&safeUrl(item.url))||seen.has(item.url))return false;
    const found=(symbol.length>=3&&title.split(/[^A-Za-z0-9&]+/).includes(symbol))||
        (phrase&&title.toLowerCase().replace(/[^a-z0-9]+/g,' ').includes(phrase));
    if(found)seen.add(item.url);
    return found;
  }).slice(0,2).map(({title,publisher,published,url})=>({title,publisher,published,url}));
}

function valuePosition(position,observation,today){
  const positive=value=>Number.isFinite(value)&&value>0?value:null;
  const quantity=positive(position?.quantity),unitCost=positive(position?.unitCost);
  if(quantity===null&&unitCost===null)return null;
  const age=(Date.parse(today)-Date.parse(observation?.date))/dayMs;
  const price=Number.isFinite(age)&&age>=0?positive(observation.close):null;
  const value=price!==null&&quantity!==null?price*quantity:null;
  const cost=unitCost!==null&&quantity!==null?unitCost*quantity:null;
  return {quantity,unitCost,price,valuedOn:price!==null?observation.date:null,stale:price!==null&&age>7,
    value,cost,pnl:value!==null&&cost!==null?value-cost:null,
    pnlPct:unitCost!==null&&price!==null?round(100*(price/unitCost-1)):null};
}

function rankedDecisions(entries,{bars=()=>[],signal=()=>null,lookup=()=>null,cache=new Map(),macro=[],headlines=[],companies=large.companies,now=Date.now()}={}){
  const today=istDay(now), instruments=new Map();
  for(const entry of entries){
    if(entry.kind!=='Watchlist')continue;
    const kind=entry.instrument||(/^\d{5,7}$/.test(entry.symbol)?'fund':'stock');
    const key=kind+':'+entry.symbol;
    if(!instruments.has(key)||entry.holding)instruments.set(key,{...entry,instrument:kind});
  }
  const freshMacro=new Map(macro.filter(driver=>driver.headlines.length).map(driver=>[driver.name,driver.headlines[0]]));
  return [...instruments.values()].map(entry=>{
    const {symbol,instrument:kind}=entry,holding=entry.holding===true;
    const series=savedSeries(entry,kind,bars,cache.get(kind+':'+symbol));
    const computed=indicators(series.rows),last=computed.at(-1),lookback=computed.at(-21);
    const age=last?(Date.parse(today)-Date.parse(last.date))/dayMs:Infinity;
    const stale=!Number.isFinite(age)||age<0||age>7;
    const move=lookback&&lookback.close>0?round(100*(last.close/lookback.close-1)):null;
    const metadata=lookup(kind,symbol);
    const profile=kind==='stock'&&Object.hasOwn(companies,symbol)?companies[symbol]:null;
    const sector=kind==='stock'?profile?.sector:metadata?.category;
    const company=companyEvidence(profile,today);
    const news=(kind==='stock'||kind==='us')?companyHeadlines(headlines,now,symbol,metadata?.name||profile?.name):[];
    const setup=kind==='stock'?signal(symbol):null;
    const trigger=setup?.session===last?.date?setup?.matches?.[0]?.level:null;
    const level=round(trigger);
    let decision={priority:holding?60:20,action:'Wait for a current observation',
      reason:last?'The latest saved observation is over seven calendar days old.':'No local daily observations are available for this instrument.',
      risk:'A stale or missing price can hide a material move.',
      invalidation:'Reassess after a verified close or NAV dated within seven calendar days.'};
    if(!stale){
      if(holding&&(kind==='stock'||kind==='us')&&move!==null&&move<=-5){
        decision={priority:90,action:'Review holding risk',reason:'The saved equity close fell at least 5% over 20 sessions.',
          risk:'Check corporate actions, liquidity and whether the original thesis still holds.',
          invalidation:'Reassess if the 20-session decline narrows to less than 5% on current closes.'};
      }else if(level!==null&&level>0){
        decision={priority:holding?80:70,action:'Watch the breakout trigger',reason:'The local NSE scan found a setup on the latest saved bar ('+setup.volumeRatio+'× average volume).',
          risk:'A false break or a coming event can reverse the move.',
          invalidation:'Check whether subsequent closes hold above ₹'+level+'. A close back below it invalidates the watch.'};
      }else if(holding&&kind==='fund'&&move!==null&&move<=-5){
        decision={priority:85,action:'Review fund exposure',reason:'The saved NAV fell at least 5% over 20 observations.',
          risk:'Compare with the scheme benchmark and confirm category, duration or concentration from the latest factsheet.',
          invalidation:'Reassess once updated NAVs and the benchmark comparison explain the drawdown.'};
      }else{
        decision={priority:holding?50:30,action:holding?'Review at the next update':'Keep on watch',
          reason:kind==='fund'?'A recent NAV is available for comparison.':'The current local bars did not trigger a priority rule.',
          risk:kind==='fund'?'NAV alone omits scheme exposures and benchmark context.':'Check results dates, corporate actions and macro sensitivity.',
          invalidation:kind==='fund'?'Reassess after a factsheet change or a new drawdown.':'Reassess after a fresh setup or a material change in the 20-session move.'};
      }
    }
    if(last&&age<0)decision.reason='The saved observation is dated after today. Verify the timestamp.';
    const exposure=sector?String(sector):null;
    const related=relevantDrivers(kind,exposure).filter(driver=>freshMacro.has(driver));
    const macroEvidence=related.map(driver=>({driver,...freshMacro.get(driver)}));
    if(!stale&&related.length&&decision.priority<=50){
      decision={priority:holding?65:40,action:'Verify macro exposure',
        reason:related.join(' and ')+' made recent headlines. The instrument category suggests a way the event could matter.',
        risk:'Category is a first check. Company hedges, costs and portfolio exposures can change the actual effect.',
        invalidation:'Drop the macro flag if the latest filing or factsheet shows immaterial exposure.'};
    }
    if(!stale&&decision.priority<=65&&news.length){
      decision={priority:holding?75:55,action:'Verify company news',
        reason:'Recent public coverage mentions this company. Check the original announcement for material details.',
        risk:'A headline match can omit context, timing or the actual impact on earnings and liquidity.',
        invalidation:'Drop the news flag if the exchange filing shows no material change.'};
    }else if(!stale&&decision.priority<=50&&company&&!company.stale&&company.profitChange!==null&&company.profitChange<=-10){
      decision={priority:holding?62:38,action:'Check earnings deterioration',
        reason:'Reported annual profit declined at least 10% from the preceding financial year.',
        risk:'Verify one-off items, cash conversion and whether the next filing changes the trend.',
        invalidation:'Reassess when a newer comparable filing explains or reverses the decline.'};
    }
    const position=holding?valuePosition(entry.position,last,today):null;
    const currency=kind==='us'?'USD':'INR';
    return {symbol,kind,currency,name:metadata?.name||entry.note||symbol,holding,position,exposure,company,news,macroEvidence,...decision,
      evidence:last?{date:last.date,close:last.close,move,rsi:(kind==='stock'||kind==='us')?round(last.rsi):null,source:series.source,url:series.url}:null};
  }).sort((a,b)=>b.priority-a.priority||a.symbol.localeCompare(b.symbol)||a.kind.localeCompare(b.kind));
}

function chartRequest(body){
  const {symbol,period,anchors=[],through}=body||{};
  if(typeof symbol!=='string'||!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(symbol)||!chartPeriods.has(period)||
      !Array.isArray(anchors)||anchors.length>2||new Set(anchors).size!==anchors.length||
      anchors.some(date=>typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))||
      (through!==undefined&&(typeof through!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(through)))){
    throw fault(400,'Choose an equity, a chart period and up to two different highlighted sessions.');
  }
  return {symbol,period,anchors,through};
}

function chartEvidence({symbol,period,anchors,through},quote){
  if(quote.synthetic)throw fault(422,'Chart analysis needs published prices. Only a simulation is available.');
  const usd=quote.currency==='USD';
  let history=quote.history;
  if(through!==undefined){
    const index=history.findIndex(row=>row.date===through);
    if(index<0)throw fault(422,'The chart observations changed. Reload the ticker and try again.');
    history=history.slice(0,index+1);
  }
  const computed=indicators(history);
  const start=typeof period==='string'?rangeStart(computed,period):Math.max(0,computed.length-(period||computed.length));
  if(start<0)throw fault(422,'This period needs more dated observations.');
  const rows=computed.slice(start);
  if(rows.length<2)throw fault(422,'At least two dated closes are needed for chart research.');
  const fit=regression(rows),last=rows.at(-1),first=rows[0];
  const highlight=anchors.map(date=>{
    const row=rows.find(r=>r.date===date);
    if(!row)throw fault(422,'A highlighted date falls outside the selected chart period.');
    const {close,rsi,volume}=row;
    return {date,close,rsi:round(rsi),volume:round(volume)};
  });
  const drawn=trendline(rows,anchors);
  const signal=quote.signal;
  const pattern=Array.isArray(signal?.matches)&&rows.some(row=>row.date===signal.session)?{session:signal.session,volumeRatio:signal.volumeRatio,
    matches:signal.matches.filter(item=>Number.isFinite(item.level)).map(({name,level})=>({name,level}))}:null;
  return {symbol,currency:usd?'USD':'INR',period:period||'All',sessions:rows.length,firstDate:first.date,lastDate:last.date,
    firstClose:first.close,lastClose:last.close,returnPct:round(100*(last.close/first.close-1)),rsi14:round(last.rsi),
    sma20:round(last.sma20),sma50:round(last.sma50),[usd?'slopeUsdPerSession':'slopeInrPerSession']:round(fit.slope),rSquared:round(fit.r2),
    [usd?'residualDeviationUsd':'residualDeviationInr']:round(fit.deviation),highlight,
    drawnTrend:drawn?{from:drawn.from.date,to:drawn.to.date,sessionsBetween:drawn.end-drawn.start,[usd?'slopeUsdPerSession':'slopeInrPerSession']:round(drawn.slope)}:null,
    pattern,source:quote.source,url:safeUrl(quote.url)};
}

function decisionBrief(items,asOf){
  const compact=items.slice(0,4).map(row=>({
    symbol:row.symbol,kind:row.kind,currency:row.currency,holding:row.holding,exposure:row.exposure,reason:row.reason,
    risk:row.risk,reassessWhen:row.invalidation,
    position:row.position?.valuedOn?{date:row.position.valuedOn,stale:row.position.stale,pnlPct:row.position.pnlPct}:null,
    observation:row.evidence&&{date:row.evidence.date,close:row.evidence.close,periodChangePct:row.evidence.move,rsi:row.evidence.rsi},
    company:row.company&&{year:row.company.year,asOf:row.company.asOf,salesChange:row.company.salesChange,
      profitChange:row.company.profitChange,roce:row.company.roce,stale:row.company.stale},
    news:[...row.news,...row.macroEvidence].slice(0,2).map(({title,published})=>({title:String(title).slice(0,120),published}))
  }));
  const sources=items.slice(0,4).flatMap(row=>[
    {title:row.symbol+' local market observations',url:row.evidence?.url},
    {title:row.symbol+' annual company evidence',url:row.company?.url},
    ...[...row.news,...row.macroEvidence].slice(0,2)
  ].filter(source=>source.url));
  const prompt='At '+asOf+', give a concise ranked research review for this local account. Follow the supplied order and use each exact symbol as the section heading. State whether it is a holding or watchlist candidate. Give a conditional next step for each, name the main risk and when to reassess. Use only supplied dated evidence. A headline is a lead; describe material impact conditionally. A supplied position return is an unrealized percentage at its stated observation date. Never infer position size, cost basis, weights, or trading intent. Write at most 55 words per section. Observations: '+JSON.stringify(compact);
  return {prompt,sources,scope:compact.map(row=>row.symbol)};
}

function summarizePortfolio(items,usdInr=null){
  const fx=Number.isFinite(usdInr)&&usdInr>0?usdInr:null;
  const held=(items||[]).filter(i=>i.holding);
  const bucket=()=>({count:0,valuedCount:0,value:0,cost:0,hasCost:true});
  const inr=bucket(),usd=bucket();
  const byExposure=new Map();
  let totalCombinedVal=0,totalCombinedCost=0,hasAllCosts=true;
  for(const item of held){
    const isUsd=item.kind==='us'||item.currency==='USD';
    const b=isUsd?usd:inr;
    b.count++;
    const val=item.position?.value,cost=item.position?.cost;
    if(Number.isFinite(val)&&val>0){
      b.valuedCount++;
      b.value+=val;
      const inrVal=isUsd?val*fx:val;
      totalCombinedVal+=inrVal;
      const label=item.exposure||(isUsd?'US Equity':item.kind==='fund'?'Mutual Fund':'Indian Equity');
      byExposure.set(label,(byExposure.get(label)||0)+inrVal);
      if(Number.isFinite(cost)&&cost>0){
        b.cost+=cost;
        totalCombinedCost+=isUsd?cost*fx:cost;
      }else{
        b.hasCost=false;
        hasAllCosts=false;
      }
    }
  }
  const finalize=b=>({
    count:b.count,valuedCount:b.valuedCount,
    value:b.valuedCount?round(b.value):null,
    cost:b.valuedCount&&b.hasCost?round(b.cost):null,
    pnl:b.valuedCount&&b.hasCost?round(b.value-b.cost):null,
    pnlPct:b.valuedCount&&b.hasCost&&b.cost>0?round(100*(b.value/b.cost-1)):null
  });
  const valuedTotal=inr.valuedCount+usd.valuedCount;
  const canConvert=!usd.valuedCount||fx!==null;
  const allocation=canConvert&&totalCombinedVal>0
    ?[...byExposure.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,v])=>({name,weightPct:round(100*v/totalCombinedVal)}))
    :[];
  return {
    holdingsCount:held.length,
    valuedCount:valuedTotal,
    usdInr:round(fx),
    inr:finalize(inr),
    usd:finalize(usd),
    combinedInr:canConvert&&valuedTotal?{
      value:round(totalCombinedVal),
      cost:hasAllCosts?round(totalCombinedCost):null,
      pnl:hasAllCosts?round(totalCombinedVal-totalCombinedCost):null,
      pnlPct:hasAllCosts&&totalCombinedCost>0?round(100*(totalCombinedVal/totalCombinedCost-1)):null
    }:null,
    allocation
  };
}

module.exports={rankedDecisions,macroContext,chartRequest,chartEvidence,decisionBrief,valuePosition,summarizePortfolio};
