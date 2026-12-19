'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {writeJsonAtomicSync}=require('./json-cache.cjs');
const saved=require('./snapshots.json');
for(const [symbol,row] of Object.entries(require('./equity-observations.json').stock)){
 if(!saved.stock[symbol]||row.asOf>saved.stock[symbol].asOf)saved.stock[symbol]=row;
}
const active=new Map();
const fault=(status,message)=>Object.assign(Error(message),{status});
const iso=(time)=>new Date(time).toISOString().slice(0,10);
async function json(url){
 const response=await fetch(url,{signal:AbortSignal.timeout(5500),redirect:'error',headers:{'User-Agent':'IndianMarketDesk/1.0','Accept':'application/json'}});
 if(!response.ok)throw Error('Source HTTP '+response.status);
 return response.json();
}
function parseStock(symbol,payload){
 const result=payload.chart?.result?.[0],meta=result?.meta;
 if(!meta||meta.currency!=='INR'||meta.symbol!==symbol+'.NS')throw Error('Unverified instrument');
 const quote=result.indicators?.quote?.[0]||{};
 const history=(result.timestamp||[]).flatMap((ts,i)=>{
  const close=quote.close?.[i];if(!Number.isFinite(ts)||!Number.isFinite(close)||close<=0)return [];
  const open=quote.open?.[i], high=quote.high?.[i], low=quote.low?.[i], volume=quote.volume?.[i];
  const candle=[open,high,low].every(v=>Number.isFinite(v)&&v>0)&&high>=Math.max(open,close)&&low<=Math.min(open,close);
  return [{date:iso(ts*1000+19800000),close,...(candle?{open,high,low}:{}),...(Number.isFinite(volume)&&volume>=0?{volume}:{})}];
 });
 const price=meta.regularMarketPrice,time=meta.regularMarketTime;
 if(!history.length||!Number.isFinite(price)||price<=0||!Number.isFinite(time))throw Error('Incomplete market data');
 return {symbol,name:meta.longName||meta.shortName||symbol,history,price,asOf:new Date(time*1000).toISOString(),source:'Yahoo Finance · NSE quote, delay may apply',url:'https://finance.yahoo.com/quote/'+encodeURIComponent(symbol)+'.NS/'};
}
function parseFund(symbol,payload){
 if(String(payload.meta?.scheme_code)!==symbol)throw Error('Unverified scheme');
 const history=(payload.data||[]).flatMap(row=>{
  const match=/^(\d{2})-(\d{2})-(\d{4})$/.exec(row.date),close=Number(row.nav);
  return match&&Number.isFinite(close)&&close>0?[{date:[match[3],match[2],match[1]].join('-'),close}]:[];
 }).sort((a,b)=>a.date.localeCompare(b.date)).slice(-365);
 if(!history.length)throw Error('No dated NAV');
 return {symbol,name:payload.meta.scheme_name,price:history.at(-1).close,asOf:history.at(-1).date,history,source:'MFapi · published daily NAV',url:'https://api.mfapi.in/mf/'+symbol};
}
const cleanSearch=s=>String(s??'').trim().slice(0,80);
const cacheFile=(kind,key)=>path.join(process.env.DESK_PRIVATE,'public-cache',kind+'-'+crypto.createHash('sha256').update(key).digest('hex')+'.json');
async function cachedQuote(kind,symbol){
 if(!process.env.DESK_PRIVATE)return null;
 try{return JSON.parse(await fs.promises.readFile(cacheFile(kind,symbol),'utf8')).data||null;}catch{return null;}
}
async function retrieve(kind,key){
 const file=cacheFile(kind,key);
 fs.mkdirSync(path.dirname(file),{recursive:true});
 let cache;try{cache=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
 if(cache&&Date.now()-cache.checked<(kind==='stock'&&!cache.data.history.some(p=>p.open)?0:kind==='stock'?60000:3600000))return {...cache.data,delivery:'Local cache',checked:cache.checked};
 try{
  let data;
  if(kind==='stock')data=parseStock(key,await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(key)+'.NS?interval=1d&range=1y'));
  if(kind==='fund')data=parseFund(key,await json('https://api.mfapi.in/mf/'+key));
  if(kind==='search'){
   const rows=await json('https://api.mfapi.in/mf/search?q='+encodeURIComponent(key));if(!Array.isArray(rows))throw Error('Invalid scheme list');
   data={items:rows.filter(x=>Number.isInteger(x.schemeCode)&&typeof x.schemeName==='string').slice(0,60).map(x=>({code:String(x.schemeCode),name:x.schemeName}))};
  }
  const checked=Date.now();writeJsonAtomicSync(file,{data,checked});
  return {...data,delivery:'Provider response',checked};
 }catch{
  const backup=cache?.data||(kind==='search'?{items:Object.values(saved.fund).filter(x=>x.name.toLowerCase().includes(key.toLowerCase())||x.symbol===key).map(x=>({code:x.symbol,name:x.name}))}:saved[kind]?.[key]);
  let report;
  try{report=await require('./bulk.cjs').lookup(kind,key);}catch{}
  if(report&&(!backup?.asOf||report.asOf>=backup.asOf.slice(0,10))){
   if(backup?.history?.at(-1)?.date===report.asOf&&report.history)report.history=[...backup.history.slice(0,-1),...report.history];
   return report;
  }
  if(!backup)throw fault(503,'Provider unavailable. No saved observation for this instrument.');
  return {...backup,delivery:cache?'Cached · provider unavailable':'Saved snapshot · provider unavailable',checked:cache?.checked||null};
 }
}
async function handle(action,v={}){
 if(action==='health')return {ok:true};
 if(!['stock','fund','search'].includes(action))throw fault(404,'Unknown market operation.');
 const key=action==='search'?cleanSearch(v.q):String(v.symbol||'').toUpperCase();
 if(!(action==='stock'?/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(key):action==='fund'?/^\d{5,7}$/.test(key):key.length>=2))throw fault(400,'Enter a valid ticker, scheme code or search of two characters.');
 const id=action+':'+key;if(!active.has(id))active.set(id,retrieve(action,key).finally(()=>active.delete(id)));
 return active.get(id);
}
module.exports={handle,parseStock,parseFund,cachedQuote};
