'use strict';
const fs=require('node:fs'),path=require('node:path');
const amfi='https://portal.amfiindia.com/spages/NAVAll.txt',recent=new Map(),requests=new Map();
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function day(value){
 const m=/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(value),idx=m?months.findIndex(x=>x.toLowerCase()===m[2].toLowerCase()):-1;
 if(idx<0)return null;const valueISO=m[3]+'-'+String(idx+1).padStart(2,'0')+'-'+m[1].padStart(2,'0');
 const time=Date.parse(valueISO+'T00:00:00Z');return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===valueISO?valueISO:null;
}
function parseAMFI(text){
 const records=Object.create(null);
 for(const line of text.split(/\r?\n/)){
  const f=line.split(';').map(c=>c.trim());if(f.length<6||!/^\d{5,7}$/.test(f[0]))continue;
  const asOf=day(f.at(-1)),price=Number(f.at(-2));if(!asOf||!Number.isFinite(price)||price<=0)continue;
  records[f[0]]={name:f.slice(3,-2).filter(Boolean).join(' · '),price,asOf};
 }
 return records;
}
function parseNSE(text,expected){
 const [head,...lines]=text.trim().split(/\r?\n/),names=head.replace(/^\uFEFF/,'').split(',').map(x=>x.trim().toUpperCase());
 const columns=['SYMBOL','SERIES','DATE1','CLOSE_PRICE'].map(k=>names.indexOf(k));if(columns.includes(-1))throw Error('Unrecognised NSE report format.');
 const records=Object.create(null);
 for(const line of lines){const parts=line.split(','),[symbol,series,date,close]=columns.map(k=>parts[k]?.trim()),asOf=day(date||''),price=Number(close);
  if(!['EQ','BE','BZ'].includes(series)||!symbol||asOf!==expected||!Number.isFinite(price)||price<=0)continue;
  if(!records[symbol]||series==='EQ')records[symbol]={name:symbol,price,asOf};
 }
 return records;
}
async function download(url,signal){
 const response=await fetch(url,{signal,redirect:'error',headers:{'User-Agent':'IndianMarketDesk/1.0','Accept':'text/plain,text/csv,*/*'}});
 if(!response.ok)throw Object.assign(Error('Report unavailable'),{status:response.status});
 if(Number(response.headers?.get('content-length'))>12_000_000)throw Error('Report too large');
 let size=0;const buffers=[];for await(const chunk of response.body){size+=chunk.length;if(size>12_000_000)throw Error('Report too large');buffers.push(chunk);}return Buffer.concat(buffers).toString('utf8');
}
async function refresh(kind){
 const signal=AbortSignal.timeout(5500),checked=Date.now();
 if(kind==='fund'){const records=parseAMFI(await download(amfi,signal));if(Object.keys(records).length<100)throw Error('Incomplete AMFI file');return {records,source:'AMFI · published NAV report',url:amfi,checked};}
 const todayIST=new Date(checked+330*60000).toISOString().slice(0,10);
 for(let i=0;i<8;i++){
  const date=new Date(Date.parse(todayIST+'T00:00:00Z')-i*86400000);if([0,6].includes(date.getUTCDay()))continue;
  const d=date.toISOString().slice(0,10),url='https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_'+d.split('-').reverse().join('')+'.csv';
  try{const records=parseNSE(await download(url,signal),d);if(Object.keys(records).length<100)continue;return {records,source:'NSE · daily security-wise close',url,checked};}
  catch(e){if(![403,404].includes(e.status))throw e;}
 }
 throw Error('No recent NSE file');
}
async function report(kind){
 const key=process.env.DESK_PRIVATE+'|'+kind;
 if(requests.has(key))return requests.get(key);
 const work=(async()=>{
  const dir=path.join(process.env.DESK_PRIVATE,'public-cache');fs.mkdirSync(dir,{recursive:true});
  const file=path.join(dir,'report-'+kind+'.json');let cache=recent.get(key);
  if(!cache){try{cache=JSON.parse(fs.readFileSync(file,'utf8'));recent.set(key,cache);}catch{}}
  if(cache&&Date.now()-cache.checked<1800000)return {...cache,delivery:'Cached public report'};
  try{const loaded=await refresh(kind);fs.writeFileSync(file+'.tmp',JSON.stringify(loaded));fs.renameSync(file+'.tmp',file);recent.set(key,loaded);return {...loaded,delivery:'Provider report'};}
  catch(e){if(cache)return {...cache,delivery:'Cached report · provider unavailable'};throw e;}
 })();
 requests.set(key,work);try{return await work;}finally{requests.delete(key);}
}
async function lookup(action,key){
 const bundle=await report(action==='stock'?'stock':'fund'),meta={delivery:bundle.delivery,checked:bundle.checked,source:bundle.source,url:bundle.url};
 if(action==='search')return {...meta,items:Object.entries(bundle.records).filter(([code,x])=>code===key||x.name.toLowerCase().includes(key.toLowerCase())).slice(0,60).map(([code,x])=>({code,name:x.name}))};
 const row=Object.hasOwn(bundle.records,key)?bundle.records[key]:null;
 return row?{...meta,...row,symbol:key,history:[{date:row.asOf,close:row.price}]}:null;
}
module.exports={lookup,parseAMFI,parseNSE};
