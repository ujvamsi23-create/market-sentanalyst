'use strict';
const fs=require('node:fs');
const path=require('node:path');
const DeskMath=require('./public/analytics.js');
const {readJsonSync,writeJsonAtomicSync}=require('./json-cache.cjs');

const US_UNIVERSE=[
  ['AAPL','Apple Inc.','Technology',248.20],
  ['MSFT','Microsoft Corporation','Technology',446.80],
  ['NVDA','NVIDIA Corporation','Semiconductors',136.40],
  ['AMZN','Amazon.com, Inc.','Consumer Cyclical',228.60],
  ['GOOGL','Alphabet Inc.','Communication',196.10],
  ['META','Meta Platforms, Inc.','Communication',622.50],
  ['TSLA','Tesla, Inc.','Consumer Cyclical',432.90],
  ['BRK-B','Berkshire Hathaway Inc.','Financials',464.10],
  ['AVGO','Broadcom Inc.','Semiconductors',238.50],
  ['LLY','Eli Lilly and Company','Healthcare',812.00],
  ['JPM','JPMorgan Chase & Co.','Financials',242.40],
  ['V','Visa Inc.','Financials',316.80],
  ['MA','Mastercard Incorporated','Financials',532.40],
  ['NFLX','Netflix, Inc.','Communication',921.30],
  ['COST','Costco Wholesale Corporation','Consumer Defensive',988.20],
  ['AMD','Advanced Micro Devices, Inc.','Semiconductors',128.40],
  ['ADBE','Adobe Inc.','Technology',472.60],
  ['CRM','Salesforce, Inc.','Technology',354.20],
  ['PLTR','Palantir Technologies Inc.','Technology',76.40],
  ['ORCL','Oracle Corporation','Technology',176.90],
  ['COIN','Coinbase Global, Inc.','Financials',306.50],
  ['SPY','SPDR S&P 500 ETF Trust','ETF · US Large Cap',606.80],
  ['QQQ','Invesco QQQ Trust (NASDAQ 100)','ETF · US Tech',528.40],
  ['VOO','Vanguard S&P 500 ETF','ETF · US Index',558.20],
  ['VTI','Vanguard Total Stock Market ETF','ETF · Total Market',298.90],
  ['SCHD','Schwab U.S. Dividend Equity ETF','ETF · Dividend',28.40],
  ['SMH','VanEck Semiconductor ETF','ETF · Semis',256.30],
  ['GLD','SPDR Gold Shares','ETF · Commodities',246.10],
  ['TLT','iShares 20+ Year Treasury Bond ETF','ETF · Bonds',90.80],
  ['INDA','iShares MSCI India ETF (US-Domiciled)','ETF · India',55.40]
];

const US_INDEX_DEFS=[
  {symbol:'SP500',name:'S&P 500',ticker:'^GSPC',stooq:'^spx',base:6068.5,vol:0.0072,tv:'SP%3ASPX',currency:'USD',region:'US'},
  {symbol:'NASDAQ',name:'NASDAQ Composite',ticker:'^IXIC',stooq:'^ndq',base:20092.4,vol:0.0102,tv:'NASDAQ%3AIXIC',currency:'USD',region:'US'},
  {symbol:'DOW',name:'Dow Jones 30',ticker:'^DJI',stooq:'^dji',base:43980.2,vol:0.0064,tv:'DJ%3ADJI',currency:'USD',region:'US'}
];
const GLOBAL_EXTRA_INDEX_DEFS=[
  {symbol:'RUT',name:'Russell 2000',ticker:'^RUT',stooq:'^rut',base:2348.6,vol:0.0115,tv:'TVC%3ARUT',currency:'USD',region:'US'},
  {symbol:'FTSE',name:'FTSE 100 (UK)',ticker:'^FTSE',stooq:'^ukx',base:8285.4,vol:0.0065,tv:'FTSE%3AUKX',currency:'GBP',region:'Global'},
  {symbol:'NIKKEI',name:'Nikkei 225 (JP)',ticker:'^N225',stooq:'^nkx',base:39380.5,vol:0.011,tv:'TVC%3ANI225',currency:'JPY',region:'Global'}
];
const ALL_GLOBAL_INDICES=[...US_INDEX_DEFS,...GLOBAL_EXTRA_INDEX_DEFS];

function synthSeries(seedKey,endPrice,days=90,vol=0.012,nowMs=Date.now()){
  let h=2166136261;
  for(let i=0;i<seedKey.length;i++){h^=seedKey.charCodeAt(i);h=Math.imul(h,16777619);}
  const rand=()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return ((h>>>0)%10000)/10000;};
  const out=[];
  let px=endPrice*(1-(rand()-0.35)*0.12);
  const now=new Date(nowMs);
  const dates=[];
  for(let d=0;dates.length<days&&d<days*2;d++){
    const dt=new Date(now.getTime()-d*86400000);
    const day=dt.getUTCDay();
    if(day===0||day===6)continue;
    dates.push(dt.toISOString().slice(0,10));
  }
  dates.reverse();
  const drift=(endPrice/px-1)/Math.max(1,dates.length-1);
  for(let i=0;i<dates.length;i++){
    const shock=(rand()-0.48)*vol*1.9;
    px=i===dates.length-1?endPrice:Math.max(1,px*(1+drift+shock));
    const span=Math.max(0.003,vol*0.9);
    const high=+(px*(1+span*rand())).toFixed(2);
    const low=+(px*(1-span*rand())).toFixed(2);
    const open=+((low+high)/2+(rand()-0.5)*(high-low)*0.4).toFixed(2);
    out.push({date:dates[i],open,high:Math.max(high,px,open),low:Math.min(low,px,open),close:+px.toFixed(2),volume:Math.round(4e6+rand()*18e6)});
  }
  return out;
}

function createUsMarket({cacheDir,fetchImpl=globalThis.fetch,now=Date.now,brokerBridges=null}={}){
  const dir=()=>cacheDir||(process.env.DESK_PRIVATE?path.join(process.env.DESK_PRIVATE,'public-cache'):null);
  const cacheFile=name=>dir()?path.join(dir(),name):null;
  const inflight=new Map();

  function readCache(name,ttl=300000){
    const f=cacheFile(name);
    const row=readJsonSync(f,null);
    if(!row)return null;
    if(now()-row.checked<ttl)return {...row.data,delivery:'US local cache'};
    return row?.data?{...row.data,delivery:'US cached · offline fallback',stale:true}:null;
  }
  function writeCache(name,data){
    const f=cacheFile(name);
    if(f)writeJsonAtomicSync(f,{data,checked:now()});
  }
  function cachedStock(symbol){
    const sym=String(symbol||'').trim().toUpperCase();
    if(!/^[A-Z][A-Z0-9.-]{0,10}$/.test(sym))return null;
    return readJsonSync(cacheFile('us-stock-'+sym+'.json'),null)?.data||null;
  }

  async function yahooChart(ticker,expectedCurrency='USD',allowIndex=false){
    const url='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(ticker)+'?interval=1d&range=1y';
    const res=await fetchImpl(url,{signal:AbortSignal.timeout(5500),redirect:'error',headers:{'User-Agent':'Parallax-US-Markets/1.0',Accept:'application/json'}});
    if(!res.ok)throw Error('US provider HTTP '+res.status);
    const payload=await res.json();
    const result=payload.chart?.result?.[0],meta=result?.meta;
    if(!meta||meta.symbol!==ticker||(expectedCurrency&&meta.currency!==expectedCurrency))throw Error('Unverified US instrument');
    if(allowIndex&&meta.instrumentType!=='INDEX')throw Error('Unverified US index');
    const q=result.indicators?.quote?.[0]||{};
    const history=(result.timestamp||[]).flatMap((ts,i)=>{
      const close=q.close?.[i];
      if(!Number.isFinite(ts)||!Number.isFinite(close)||close<=0)return [];
      const open=q.open?.[i],high=q.high?.[i],low=q.low?.[i],vol=q.volume?.[i];
      const hasBar=[open,high,low].every(v=>Number.isFinite(v)&&v>0);
      return [{date:new Date(ts*1000+(meta.gmtoffset||0)*1000).toISOString().slice(0,10),close:+close.toFixed(2),...(hasBar?{open:+open.toFixed(2),high:+high.toFixed(2),low:+low.toFixed(2)}:{}),...(Number.isFinite(vol)&&vol>=0?{volume:Math.round(vol)}:{})}];
    });
    if(history.length<2)throw Error('Incomplete US series');
    const price=history.at(-1).close;
    return {
      symbol:ticker,name:meta.longName||meta.shortName||ticker,price,
      asOf:history.at(-1).date,history,currency:meta.currency||'USD',
      source:'Yahoo Finance · Public keyless feed',
      url:'https://finance.yahoo.com/quote/'+encodeURIComponent(ticker)+'/'
    };
  }

  async function stooqChart(stooqTicker,displaySymbol,name,currency='USD'){
    const url='https://stooq.com/q/d/l/?s='+encodeURIComponent(stooqTicker)+'&i=d';
    const res=await fetchImpl(url,{signal:AbortSignal.timeout(5500),redirect:'error',headers:{'User-Agent':'Parallax-Open-Market/1.0',Accept:'text/csv'}});
    if(!res.ok)throw Error('Stooq HTTP '+res.status);
    const csv=await res.text();
    const lines=csv.trim().split(/\r?\n/).slice(1);
    const history=[];
    for(const line of lines.slice(-260)){
      const [date,o,h,l,c,v]=line.split(',');
      const close=Number(c);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(close)||close<=0)continue;
      const open=Number(o),high=Number(h),low=Number(l),vol=Number(v);
      const hasBar=[open,high,low].every(n=>Number.isFinite(n)&&n>0);
      history.push({date,close:+close.toFixed(2),...(hasBar?{open:+open.toFixed(2),high:+high.toFixed(2),low:+low.toFixed(2)}:{}),...(Number.isFinite(vol)&&vol>=0?{volume:Math.round(vol)}:{})});
    }
    if(history.length<2)throw Error('Incomplete Stooq series');
    return {
      symbol:displaySymbol,name:name||displaySymbol,price:history.at(-1).close,
      asOf:history.at(-1).date,history,currency,
      source:'Stooq · Free Open EOD CSV',
      url:'https://stooq.com/q/?s='+encodeURIComponent(stooqTicker)
    };
  }

  async function alpacaChart(sym,name,bridge){
    const creds=bridge?.credentials?.('alpaca');
    if(!creds)throw Error('Alpaca credentials not configured');
    const start=new Date(now()-365*86400000).toISOString().slice(0,10);
    const url='https://data.alpaca.markets/v2/stocks/'+encodeURIComponent(sym)+'/bars?timeframe=1Day&limit=365&adjustment=split&start='+start;
    const res=await fetchImpl(url,{signal:AbortSignal.timeout(5500),redirect:'error',headers:{
      'APCA-API-KEY-ID':creds.apiKey,'APCA-API-SECRET-KEY':creds.apiSecret,Accept:'application/json'
    }});
    if(!res.ok)throw Error('Alpaca HTTP '+res.status);
    const payload=await res.json();
    const history=(payload.bars||[]).flatMap(b=>{
      const close=Number(b?.c),date=String(b?.t||'').slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(close)||close<=0)return [];
      const open=Number(b?.o),high=Number(b?.h),low=Number(b?.l),vol=Number(b?.v);
      const hasBar=[open,high,low].every(n=>Number.isFinite(n)&&n>0);
      return [{date,close:+close.toFixed(2),...(hasBar?{open:+open.toFixed(2),high:+high.toFixed(2),low:+low.toFixed(2)}:{}),...(Number.isFinite(vol)&&vol>=0?{volume:Math.round(vol)}:{})}];
    });
    if(history.length<2)throw Error('Incomplete Alpaca series');
    return {
      symbol:sym,name:name||sym,price:history.at(-1).close,asOf:history.at(-1).date,history,currency:'USD',
      source:'Alpaca Markets · Authorized BYO feed',
      url:'https://app.alpaca.markets/'
    };
  }

  function findUs({q='',offset=0}={}){
    const norm=String(q||'').trim().toUpperCase();
    const hits=US_UNIVERSE.filter(([sym,name,sector])=>!norm||sym.includes(norm)||name.toUpperCase().includes(norm)||sector.toUpperCase().includes(norm));
    const sliced=hits.slice(offset,offset+40);
    return {
      items:sliced.map(([code,name,category])=>({code,name,category,kind:'us',currency:'USD'})),
      total:hits.length,
      next:offset+40<hits.length?offset+40:null,
      market:'US'
    };
  }

  async function stock(symbol,bridge=brokerBridges){
    const sym=String(symbol||'AAPL').trim().toUpperCase();
    if(!/^[A-Z][A-Z0-9.-]{0,10}$/.test(sym))throw Object.assign(Error('Enter a valid US ticker (e.g. AAPL, NVDA, SPY).'),{status:400});
    // Licensed bars bypass both the shared cache and shared in-flight requests.
    if(bridge?.credentials?.('alpaca')){
      try{
        const row=await alpacaChart(sym,US_UNIVERSE.find(([code])=>code===sym)?.[1]||sym,bridge);
        return {...row,delivery:row.source};
      }catch{ /* Continue with keyless data. */ }
    }
    const cacheName='us-stock-'+sym+'.json';
    const hit=readCache(cacheName,120000);
    if(hit&&!hit.stale)return hit;
    if(inflight.has(sym))return inflight.get(sym);
    const p=(async()=>{
      try{
        const displayName=US_UNIVERSE.find(([code])=>code===sym)?.[1]||sym;
        const live=await yahooChart(sym,'USD',false)
          .catch(()=>stooqChart(sym.toLowerCase()+'.us',sym,displayName,'USD'));
        const out={...live,currency:'USD',delivery:(live.source||'Yahoo Finance')+(live.source?.includes('Alpaca')?'':' · Free public feed')};
        writeCache(cacheName,out);
        return out;
      }catch{
        if(hit)return hit;
        const meta=US_UNIVERSE.find(([code])=>code===sym);
        if(!meta)throw Object.assign(Error('US provider unavailable and no bundled snapshot for '+sym+'.'),{status:503});
        const hist=synthSeries(sym,meta[3],90,sym.startsWith('SPY')||sym.startsWith('V')?0.008:0.015,now());
        return {
          symbol:sym,name:meta[1],category:meta[2],currency:'USD',synthetic:true,
          price:hist.at(-1).close,asOf:hist.at(-1).date,history:hist,
          delivery:'Offline simulated baseline · not live market data',
          source:'Offline simulated baseline (Yahoo Finance unavailable)',
          url:'https://finance.yahoo.com/quote/'+encodeURIComponent(sym)+'/'
        };
      }
    })().finally(()=>inflight.delete(sym));
    inflight.set(sym,p);
    return p;
  }

  async function indices(){
    const cacheName='us-indices.json';
    const hit=readCache(cacheName,180000);
    if(hit&&!hit.stale)return hit;
    try{
      const rows=await Promise.all(US_INDEX_DEFS.map(async d=>{
        const live=await yahooChart(d.ticker,'USD',true);
        const prev=live.history.at(-2)?.close||live.price;
        return {
          symbol:d.symbol,name:d.name,price:live.price,asOf:live.asOf,
          changePct:+((live.price/prev-1)*100).toFixed(2),
          history:live.history,currency:'USD',delivery:'Yahoo Finance · US index',
          source:live.source,url:live.url,tradingViewUrl:'https://www.tradingview.com/chart/?symbol='+d.tv,
          googleFinanceUrl:'https://www.google.com/finance/quote/'+encodeURIComponent(d.symbol==='SP500'?'.INX:INDEXSP':d.symbol==='NASDAQ'?'.IXIC:INDEXNASDAQ':'.DJI:INDEXDJX')
        };
      }));
      let usVix=null,usdInr=null;
      try{usVix=(await yahooChart('^VIX','USD',true)).price;}catch{}
      try{usdInr=(await yahooChart('USDINR=X','INR',false)).price;}catch{}
      const out={indices:rows,usVix,usdInr,checkedAt:new Date(now()).toISOString()};
      writeCache(cacheName,out);
      return out;
    }catch{
      if(hit)return hit;
      const rows=US_INDEX_DEFS.map(d=>{
        const history=synthSeries(d.symbol,d.base,90,d.vol,now());
        const prev=history.at(-2)?.close||d.base;
        return {
          symbol:d.symbol,name:d.name,price:history.at(-1).close,asOf:history.at(-1).date,
          changePct:+((history.at(-1).close/prev-1)*100).toFixed(2),
          history,currency:'USD',synthetic:true,delivery:'Offline simulated index baseline · not live market data',
          source:'Offline simulated baseline (Yahoo Finance unavailable)',
          url:'https://finance.yahoo.com/quote/'+encodeURIComponent(d.ticker)+'/',
          tradingViewUrl:'https://www.tradingview.com/chart/?symbol='+d.tv,
          googleFinanceUrl:'https://www.google.com/finance/quote/'+encodeURIComponent(d.symbol==='SP500'?'.INX:INDEXSP':d.symbol==='NASDAQ'?'.IXIC:INDEXNASDAQ':'.DJI:INDEXDJX')
        };
      });
      return {indices:rows,usVix:null,usdInr:null,checkedAt:new Date(now()).toISOString(),offline:true,synthetic:true};
    }
  }

  async function shortlist(){
    const picks=US_UNIVERSE.slice(0,14);
    const quotes=await Promise.all(picks.map(([sym])=>stock(sym).catch(()=>null)));
    const ranked=[];
    for(const q of quotes){
      if(!q?.history?.length||q.synthetic||q.stale)continue;
      const ind=DeskMath.seriesIndicators(q.history);
      const last=ind.at(-1)||{};
      const m=DeskMath.metrics(q.history);
      const sr=DeskMath.supportResistance(q.history.slice(-45),4);
      const prev20=q.history.length>=21?q.history.at(-21).close:q.history[0].close;
      const ret20d=prev20?(q.price/prev20-1)*100:0;
      const s1=sr.supports[0]?.price??q.price*0.95;
      const r1=sr.resistances[0]?.price??q.price*1.05;
      const stopLoss=Math.min(m.sma20||q.price*0.97,s1)*0.985;
      const targetPrice=Math.max(r1,q.price+(q.price-stopLoss)*1.8);
      const setupType=m.sma20&&q.price>m.sma20&&(m.sma50?m.sma20>=m.sma50:true)
        ?(q.price/r1>=0.99?'Breakout Watch':'20-SMA Uptrend')
        :(m.rsi!=null&&m.rsi<38?'Oversold Bounce':'Range Setup');
      const optionsIdea=ret20d>0&&m.rsi<65?'Bull Put Spread':'Covered Call';
      ranked.push({
        symbol:q.symbol,name:q.name,category:q.category,price:+q.price.toFixed(2),synthetic:!!q.synthetic,
        quoteDate:q.asOf,return20d:+ret20d.toFixed(2),rsi:m.rsi!=null?+m.rsi.toFixed(1):null,
        sma20:m.sma20?+m.sma20.toFixed(2):null,macd:last.macd!=null?+last.macd.toFixed(2):null,
        support:+s1.toFixed(2),resistance:+r1.toFixed(2),
        stopLoss:+stopLoss.toFixed(2),targetPrice:+targetPrice.toFixed(2),
        setupType,optionsIdea,
        reason:`${setupType}: ${m.sma20?((q.price/m.sma20-1)*100).toFixed(1)+'% vs 20-SMA ($'+m.sma20.toFixed(1)+'), ':''}S/R $${s1.toFixed(1)} / $${r1.toFixed(1)}`
      });
    }
    ranked.sort((a,b)=>b.return20d-a.return20d);
    return {asOf:new Date(now()).toISOString().slice(0,10),currency:'USD',universe:picks.length,assessed:ranked.length,unavailable:!ranked.length,items:ranked.slice(0,10)};
  }

  async function indexBySymbol(symbol){
    const sym=String(symbol||'SP500').trim().toUpperCase();
    const d=ALL_GLOBAL_INDICES.find(x=>x.symbol===sym);
    if(!d)throw Object.assign(Error('Unknown global index symbol: '+sym),{status:400});
    const cacheName='us-index-'+sym+'.json';
    const hit=readCache(cacheName,180000);
    if(hit&&!hit.stale)return hit;
    try{
      const live=await yahooChart(d.ticker,d.currency||'USD',true).catch(()=>d.stooq?stooqChart(d.stooq,d.symbol,d.name,d.currency||'USD'):Promise.reject(Error('No fallback')));
      const prev=live.history.at(-2)?.close||live.price;
      const row={
        symbol:d.symbol,name:d.name,price:live.price,asOf:live.asOf,
        changePct:+((live.price/prev-1)*100).toFixed(2),
        history:live.history,currency:d.currency||'USD',region:d.region||'US',delivery:(live.source||'Yahoo Finance')+' · Free index feed',
        source:live.source,url:live.url,tradingViewUrl:'https://www.tradingview.com/chart/?symbol='+d.tv,
        googleFinanceUrl:'https://www.google.com/finance/quote/'+encodeURIComponent(d.symbol==='SP500'?'.INX:INDEXSP':d.symbol==='NASDAQ'?'.IXIC:INDEXNASDAQ':d.symbol==='DOW'?'.DJI:INDEXDJX':d.symbol)
      };
      writeCache(cacheName,row);
      return row;
    }catch{
      if(hit)return hit;
      const history=synthSeries(d.symbol,d.base,90,d.vol,now());
      const prev=history.at(-2)?.close||d.base;
      return {
        symbol:d.symbol,name:d.name,price:history.at(-1).close,asOf:history.at(-1).date,
        changePct:+((history.at(-1).close/prev-1)*100).toFixed(2),
        history,currency:d.currency||'USD',region:d.region||'US',synthetic:true,
        delivery:'Offline simulated index baseline · not live market data',
        source:'Offline simulated baseline (free providers offline)',
        url:'https://finance.yahoo.com/quote/'+encodeURIComponent(d.ticker)+'/',
        tradingViewUrl:'https://www.tradingview.com/chart/?symbol='+d.tv,
        googleFinanceUrl:'https://www.google.com/finance/quote/'+encodeURIComponent(d.symbol)
      };
    }
  }

  function listIndexCatalog(){
    return ALL_GLOBAL_INDICES.map(({symbol,name,region,currency})=>({symbol,name,region,currency}));
  }

  function cachedFx(){
    const row=readCache('us-indices.json',24*3600000);
    return row&&!row.stale&&!row.synthetic?row.usdInr:null;
  }
  return {findUs,stock,cachedStock,cachedFx,indices,indexBySymbol,listIndexCatalog,shortlist,US_UNIVERSE};
}

module.exports={createUsMarket,US_UNIVERSE};
