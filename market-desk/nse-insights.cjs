'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {readJsonSync,writeJsonAtomicSync}=require('./json-cache.cjs');

const NSE_HEADERS={
  'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept':'application/json, text/plain, */*',
  'Accept-Language':'en-IN,en-US;q=0.9,en;q=0.8',
  'Referer':'https://www.nseindia.com/',
  'Cache-Control':'no-cache'
};

function createNseInsights({cacheDir,patterns,marketContext,shortlistFn,fetchImpl=globalThis.fetch,now=Date.now}={}){
  const dir=()=>cacheDir||(process.env.DESK_PRIVATE?path.join(process.env.DESK_PRIVATE,'public-cache'):null);
  const cacheFile=name=>dir()?path.join(dir(),name):null;
  let cookieJar='',cookieAt=0,inflight=null;
  const chainInflight=new Map();

  function readJson(file){
    return readJsonSync(file,null);
  }
  function writeJson(file,data){
    writeJsonAtomicSync(file,data);
  }

  async function nseGet(endpoint){
    if(typeof fetchImpl!=='function')throw Error('Fetch unavailable');
    if(!cookieJar||now()-cookieAt>240000){
      const res=await fetchImpl('https://www.nseindia.com/',{headers:{...NSE_HEADERS,Accept:'text/html,application/xhtml+xml'},signal:AbortSignal.timeout(8000)});
      const setCookie=typeof res.headers?.getSetCookie==='function'?res.headers.getSetCookie():(res.headers?.get('set-cookie')?[res.headers.get('set-cookie')]:[]);
      const cookies=setCookie.map(c=>String(c).split(';')[0]).filter(Boolean);
      if(cookies.length){cookieJar=cookies.join('; ');cookieAt=now();}
    }
    const headers={...NSE_HEADERS,...(cookieJar?{Cookie:cookieJar}:{})};
    const res=await fetchImpl('https://www.nseindia.com'+endpoint,{headers,signal:AbortSignal.timeout(9000)});
    if(!res.ok)throw Object.assign(Error('NSE status '+res.status),{status:res.status});
    return res.json();
  }

  function parseIndices(payload){
    const list=Array.isArray(payload?.data)?payload.data:[];
    const pick=name=>list.find(r=>String(r.index||'').toUpperCase()===name.toUpperCase());
    const vixRow=pick('INDIA VIX');
    const nifty=pick('NIFTY 50');
    const bank=pick('NIFTY BANK');
    const sectorNames=['NIFTY IT','NIFTY AUTO','NIFTY PHARMA','NIFTY FMCG','NIFTY METAL','NIFTY PSU BANK','NIFTY REALTY','NIFTY ENERGY','NIFTY FIN SERVICE','NIFTY MIDCAP 100'];
    const sectors=sectorNames.map(n=>pick(n)).filter(Boolean).map(r=>({
      name:r.index.replace(/^NIFTY\s+/,''),
      last:Number(r.last),
      changePct:Number(r.percentChange),
      advances:Number(r.advances)||0,
      declines:Number(r.declines)||0
    })).filter(r=>Number.isFinite(r.last)&&Number.isFinite(r.changePct)).sort((a,b)=>b.changePct-a.changePct);
    const vixVal=vixRow?Number(vixRow.last):null;
    const vixRegime=!Number.isFinite(vixVal)?null:vixVal<13?'Calm (<13)':vixVal<=17?'Normal (13–17)':vixVal<=22?'Elevated (17–22)':'High Vol (>22)';
    const adv=nifty?Number(nifty.advances):null,dec=nifty?Number(nifty.declines):null;
    return {
      indiaVix:Number.isFinite(vixVal)?{last:vixVal,changePct:Number(vixRow.percentChange)||0,high:Number(vixRow.high)||null,low:Number(vixRow.low)||null,regime:vixRegime}:null,
      nifty:{last:Number(nifty?.last)||null,changePct:Number(nifty?.percentChange)||null,advances:Number.isFinite(adv)?adv:null,declines:Number.isFinite(dec)?dec:null,pe:Number(nifty?.pe)||null,pb:Number(nifty?.pb)||null},
      bankNifty:{last:Number(bank?.last)||null,changePct:Number(bank?.percentChange)||null},
      sectors
    };
  }

  function parseFiiDii(payload){
    const rows=Array.isArray(payload)?payload:Array.isArray(payload?.data)?payload.data:[];
    const row=kind=>rows.find(r=>String(r.category||'').toUpperCase().includes(kind));
    const fii=row('FII'),dii=row('DII');
    if(!fii&&!dii)return null;
    const clean=r=>r?{date:r.date||null,buyCr:Number(r.buyValue)||0,sellCr:Number(r.sellValue)||0,netCr:Number(r.netValue)||0}:null;
    return {date:fii?.date||dii?.date||null,fii:clean(fii),dii:clean(dii)};
  }

  function parseIndexOptionChain(symbol,payload,analyzeChain){
    const rec=payload?.records;
    if(!rec||!Array.isArray(rec.data)||!rec.data.length)return null;
    const spot=Number(rec.underlyingValue);
    const expiries=Array.isArray(rec.expiryDates)?rec.expiryDates:[];
    const selectedRaw=expiries[0];
    const toIso=s=>{
      const m=/^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(String(s||''));
      if(!m)return /^\d{4}-\d{2}-\d{2}$/.test(String(s||''))?s:null;
      const mon={jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'}[m[2].toLowerCase()];
      return mon?`${m[3]}-${mon}-${m[1]}`:null;
    };
    const defaultLot=symbol==='BANKNIFTY'?30:symbol==='FINNIFTY'?65:75;
    let lot=defaultLot;
    const contracts=[];
    for(const item of rec.data){
      const expIso=toIso(item.expiryDate);
      const strike=Number(item.strikePrice);
      if(!expIso||!Number.isFinite(strike))continue;
      const itemLot=Number(item.CE?.marketLot||item.PE?.marketLot);
      if(Number.isInteger(itemLot)&&itemLot>0)lot=itemLot;
      if(item.CE){
        const c=item.CE;
        contracts.push({expiry:expIso,side:'CE',strike,lot:Number.isInteger(Number(c.marketLot))&&Number(c.marketLot)>0?Number(c.marketLot):lot,close:Number.isFinite(Number(c.lastPrice))&&Number(c.lastPrice)>0?Number(c.lastPrice):null,trades:Number(c.totalTradedVolume)||0,interest:Number(c.openInterest)||0});
      }
      if(item.PE){
        const p=item.PE;
        contracts.push({expiry:expIso,side:'PE',strike,lot:Number.isInteger(Number(p.marketLot))&&Number(p.marketLot)>0?Number(p.marketLot):lot,close:Number.isFinite(Number(p.lastPrice))&&Number(p.lastPrice)>0?Number(p.lastPrice):null,trades:Number(p.totalTradedVolume)||0,interest:Number(p.openInterest)||0});
      }
    }
    const isoExpiries=[...new Set(contracts.map(c=>c.expiry))].sort();
    const asOf=toIso(String(rec.timestamp||'').split(' ')[0])||new Date(now()).toISOString().slice(0,10);
    const summary=typeof analyzeChain==='function'&&isoExpiries[0]?analyzeChain(contracts,spot,isoExpiries[0],0.07,asOf):null;
    return {symbol,asOf,selectedExpiry:isoExpiries[0]||selectedRaw||null,expiries:isoExpiries,spot,lot,contracts,summary,source:'nse-live'};
  }

  function localDerivedBreadth(idxData,shortlistData){
    const adv=shortlistData?.items?.filter(x=>x.return20d>0).length??0;
    const totalAssessed=shortlistData?.assessed??0;
    const idx=idxData?.indices||[];
    const nRow=idx.find(i=>i.symbol==='NIFTY'),bRow=idx.find(i=>i.symbol==='BANKNIFTY');
    let barsAdv=0,barsDec=0;
    if(patterns&&typeof patterns.bars==='function'){
      for(const sym of ['TCS','INFY','RELIANCE','HDFCBANK','ICICIBANK','SBIN','LT','MARUTI','AXISBANK','BHARTIARTL','KOTAKBANK','ITC','SUNPHARMA','WIPRO']){
        const b=patterns.bars(sym);
        if(b&&b.length>=2){
          if(b.at(-1).close>=b.at(-2).close)barsAdv++;else barsDec++;
        }
      }
    }
    return {
      shortlistQualified:shortlistData?.eligible||0,
      shortlistAssessed:totalAssessed,
      sampleAdvances:barsAdv||adv,
      sampleDeclines:barsDec,
      niftySpot:nRow?.price||null,
      niftyAsOf:nRow?.asOf||null,
      bankNiftySpot:bRow?.price||null,
      bankNiftyAsOf:bRow?.asOf||null
    };
  }

  async function insights({refresh=false}={}){
    const file=cacheFile('nse-insights.json');
    const cached=readJson(file);
    if(!refresh&&cached&&now()-Date.parse(cached.checkedAt||0)<300000)return cached;
    if(inflight)return inflight;
    inflight=(async()=>{
      const [idxData,shortData]=await Promise.all([
        marketContext?.indices?marketContext.indices().catch(()=>null):null,
        typeof shortlistFn==='function'?shortlistFn().catch(()=>null):null
      ]);
      const localBreadth=localDerivedBreadth(idxData,shortData);
      try{
        const [allIdx,fiiDiiRaw,niftyChainRaw,bankChainRaw]=await Promise.all([
          nseGet('/api/allIndices'),
          nseGet('/api/fiidiiTradeReact').catch(()=>null),
          nseGet('/api/option-chain-indices?symbol=NIFTY').catch(()=>null),
          nseGet('/api/option-chain-indices?symbol=BANKNIFTY').catch(()=>null)
        ]);
        const idxStats=parseIndices(allIdx);
        const inst=fiiDiiRaw?parseFiiDii(fiiDiiRaw):null;
        const {analyzeChain}=require('./public/analytics.js');
        const niftyChain=niftyChainRaw?parseIndexOptionChain('NIFTY',niftyChainRaw,analyzeChain):null;
        const bankChain=bankChainRaw?parseIndexOptionChain('BANKNIFTY',bankChainRaw,analyzeChain):null;
        if(niftyChain)writeJson(cacheFile('nse-index-chain-NIFTY.json'),{...niftyChain,checkedAt:new Date(now()).toISOString()});
        if(bankChain)writeJson(cacheFile('nse-index-chain-BANKNIFTY.json'),{...bankChain,checkedAt:new Date(now()).toISOString()});
        const result={
          source:'nse-live',
          checkedAt:new Date(now()).toISOString(),
          indiaVix:idxStats.indiaVix,
          nifty:idxStats.nifty,
          bankNifty:idxStats.bankNifty,
          sectors:idxStats.sectors,
          fiiDii:inst,
          indexOptions:{
            NIFTY:niftyChain?{spot:niftyChain.spot,expiry:niftyChain.selectedExpiry,pcr:niftyChain.summary?.oiPcr,atmIv:niftyChain.summary?.atmIv!=null?+(niftyChain.summary.atmIv*100).toFixed(2):null,maxPain:niftyChain.summary?.maxPain,callWall:niftyChain.summary?.maxCallOiStrike,putWall:niftyChain.summary?.maxPutOiStrike}:null,
            BANKNIFTY:bankChain?{spot:bankChain.spot,expiry:bankChain.selectedExpiry,pcr:bankChain.summary?.oiPcr,atmIv:bankChain.summary?.atmIv!=null?+(bankChain.summary.atmIv*100).toFixed(2):null,maxPain:bankChain.summary?.maxPain,callWall:bankChain.summary?.maxCallOiStrike,putWall:bankChain.summary?.maxPutOiStrike}:null
          },
          localBreadth
        };
        writeJson(file,result);
        return result;
      }catch(err){
        if(cached)return {...cached,source:'nse-cached',staleReason:err.message,localBreadth,recheckedAt:new Date(now()).toISOString()};
        return {
          source:'offline-derived',
          checkedAt:new Date(now()).toISOString(),
          staleReason:err.message,
          indiaVix:null,
          nifty:{last:localBreadth.niftySpot,changePct:null,advances:localBreadth.sampleAdvances,declines:localBreadth.sampleDeclines},
          bankNifty:{last:localBreadth.bankNiftySpot,changePct:null},
          sectors:[],
          fiiDii:null,
          indexOptions:{NIFTY:null,BANKNIFTY:null},
          localBreadth
        };
      }
    })().finally(()=>{inflight=null;});
    return inflight;
  }

  async function indexChain(symbol='NIFTY'){
    const sym=String(symbol||'NIFTY').trim().toUpperCase();
    if(!['NIFTY','BANKNIFTY','FINNIFTY'].includes(sym))throw Object.assign(Error('Supported index chains: NIFTY, BANKNIFTY, FINNIFTY.'),{status:400});
    const file=cacheFile('nse-index-chain-'+sym+'.json');
    const cached=readJson(file);
    if(cached&&now()-Date.parse(cached.checkedAt||0)<300000)return cached;
    if(chainInflight.has(sym))return chainInflight.get(sym);
    const p=(async()=>{
      try{
        const raw=await nseGet('/api/option-chain-indices?symbol='+encodeURIComponent(sym));
        const {analyzeChain}=require('./public/analytics.js');
        const parsed=parseIndexOptionChain(sym,raw,analyzeChain);
        if(parsed){
          const out={...parsed,checkedAt:new Date(now()).toISOString()};
          writeJson(file,out);
          return out;
        }
      }catch{}
      if(cached)return {...cached,source:'nse-cached'};
      let idxRow=marketContext?.indexBySymbol?await marketContext.indexBySymbol(sym).catch(()=>null):null;
      if(!idxRow&&marketContext?.indices){
        const idxData=await marketContext.indices().catch(()=>null);
        idxRow=idxData?.indices?.find(r=>r.symbol===sym)||null;
      }
      const spot=idxRow?.synthetic?null:idxRow?.price;
      if(!spot)throw Object.assign(Error('No published index price available.'),{status:503});
      return {
        symbol:sym,asOf:idxRow?.asOf||new Date(now()).toISOString().slice(0,10),
        selectedExpiry:null,expiries:[],spot,lot:null,contracts:[],summary:null,
        source:'offline-spot-only',
        sourceNote:'Live NSE index chain unavailable offline; preset legs use verified index spot & BSM pricing.'
      };
    })().finally(()=>chainInflight.delete(sym));
    chainInflight.set(sym,p);
    return p;
  }

  return {insights,indexChain,parseIndices,parseFiiDii,parseIndexOptionChain};
}

module.exports={createNseInsights};
