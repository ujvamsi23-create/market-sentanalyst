'use strict';

const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
const origin='https://groww.in';
const pageRoot=origin+'/mutual-funds/';
const directoryURL=origin+'/v1/api/search/v1/derived/scheme';
const day=86400000;
const month={Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12'};
const clean=value=>typeof value==='string'?value.trim():'';
function date(value){
  const text=clean(value);
  const bits=/^(\d{2})-([A-Z][a-z]{2})-(\d{4})$/.exec(text);
  const iso=bits?`${bits[3]}-${month[bits[2]]}-${bits[1]}`:text;
  if(!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(iso))return null;
  const time=Date.parse(iso.includes('T')&&!/(?:Z|[+-]\d{2}:\d{2})$/.test(iso)?iso+'+05:30':iso);
  if(!Number.isFinite(time))return null;
  const local=new Date(time+19800000).toISOString().slice(0,10);
  return local<=new Date(Date.now()+19800000).toISOString().slice(0,10)?local:null;
}
function measured(value,maximum=Infinity){
  if(typeof value!=='number'&&(!clean(value)||!/^\d+(?:\.\d+)?$/.test(clean(value))))return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&n<=maximum?n:null;
}
function factsFrom(page,code,url){
  if(String(page?.scheme_code)!==code)throw Error('Public scheme code mismatch');
  const portfolio=(Array.isArray(page.holdings)?page.holdings:[]).flatMap(row=>{
    if(String(row?.scheme_code)!==code)return [];
    const asOf=date(row.portfolio_date),name=clean(row.company_name),weightPct=measured(row.corpus_per,100);
    return asOf&&name&&weightPct>0?[{asOf,name,weightPct}]:[];
  });
  const portfolioDate=portfolio.map(row=>row.asOf).sort().at(-1)||null;
  const holdings=portfolio.filter(row=>row.asOf===portfolioDate).sort((a,b)=>b.weightPct-a.weightPct).slice(0,10)
    .map(({name,weightPct})=>({name,weightPct}));
  const totalExpenseRatioPct=measured(page.expense_ratio,100),baseExpenseRatioPct=measured(page.base_expense_ratio,100);
  const expenses=(Array.isArray(page.historic_fund_expense)?page.historic_fund_expense:[]).reduce((result,row)=>{
    const asOf=date(row?.as_on_date);
    if(!asOf)return result;
    if(totalExpenseRatioPct!==null&&measured(row.expense_ratio,100)===totalExpenseRatioPct&&asOf>result.total)result.total=asOf;
    if(baseExpenseRatioPct!==null&&measured(row.base_expense_ratio,100)===baseExpenseRatioPct&&asOf>result.base)result.base=asOf;
    return result;
  },{total:'',base:''});
  const plan=clean(page.plan_type)||null, navDate=date(page.nav_date);
  const result={code,url,plan,navDate,portfolioDate,holdings,benchmark:clean(page.benchmark_name)||clean(page.benchmark)||null,
    aumCr:measured(page.aum),aumDate:date(page.aum_date||page.aum_as_on_date),totalExpenseRatioPct,baseExpenseRatioPct,
    totalExpenseDate:expenses.total||null,baseExpenseDate:expenses.base||null,amc:clean(page.fund_house)||null,
    inception:date(page.allotment_date||page.launch_date),checkedAt:Date.now()};
  if(!navDate||!(result.holdings.length||result.benchmark||result.aumCr!==null||totalExpenseRatioPct!==null||baseExpenseRatioPct!==null))throw Error('Incomplete scheme data');
  return result;
}
const slugify=value=>clean(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
function candidateSlugs(code,name,rows){
  const normalize=label=>slugify(label).replace(/-(?:direct|regular)(?:-plan)?-.*$/,'').replace(/-(?:growth|idcw|dividend)(?:-option)?(?:-.*)?$/,'');
  const exact=rows.find(row=>row.code===code);
  const near=rows.find(row=>row.name&&normalize(row.name)===normalize(name));
  if(exact?.slug)return [exact.slug];
  const base=normalize(name);
  if(!base||base===code)return [];
  const option=/\b(?:idcw|dividend)\b/i.test(name)?'idcw':/\bgrowth\b/i.test(name)?'growth':'';
  if(!option)return [];
  const plan=/\bdirect\b/i.test(name)?'direct':'regular';
  const listedBase=normalize(near?.name)||base;
  return [...new Set([`${listedBase}-${plan}-${option}`,`${listedBase}-${option}`,`${base}-${plan}-${option}`,`${base}-${option}`])];
}
function createFundFacts({root=path.join(process.env.DESK_PRIVATE||path.join(process.env.LOCALAPPDATA||os.homedir(),'IndianMarketDesk'),'public-cache','scheme-facts'),request=(...args)=>fetch(...args)}={}){
  const inFlight=new Map(), memory=new Map();
  let directoryJob, directoryCache;
  async function read(file){try{return JSON.parse(await fs.readFile(path.join(root,file),'utf8'));}catch{return null;}}
  async function save(file,value){
    const temp=path.join(root,randomUUID()+'.tmp');
    try{await fs.mkdir(root,{recursive:true});await fs.writeFile(temp,JSON.stringify(value));await fs.rename(temp,path.join(root,file));}
    finally{await fs.rm(temp,{force:true}).catch(()=>{});}
  }
  async function get(url){
    const response=await request(url,{signal:AbortSignal.timeout(6500),redirect:'error'});
    if(!response.ok)throw Error('Scheme publisher unavailable');
    return response;
  }
  async function rows(){
    directoryCache ||= await read('directory.json');
    if(Date.now()-(directoryCache?.checkedAt||0)<day)return directoryCache.rows;
    if(!directoryJob)directoryJob=(async()=>{
      async function page(n){return (await get(directoryURL+'?doc_type=scheme&size=500&page='+n)).json();}
      const first=await page(0),total=Number(first.total_results);
      if(!Number.isInteger(total)||total<1||total>20000)throw Error('Invalid provider directory size');
      const blocks=await Promise.all(Array.from({length:Math.ceil(total/500)-1},(_,i)=>page(i+1)));
      const entries=[first,...blocks].flatMap(p=>p.content);
      if(entries.length!==total)throw Error('Partial provider directory');
      const rows=entries.flatMap(r=>/^\d{5,7}$/.test(String(r?.scheme_code))&&clean(r.search_id)?[
        {code:String(r.scheme_code),slug:r.search_id,name:clean(r.fund_name)||clean(r.scheme_name)}]:[]);
      directoryCache={rows,checkedAt:Date.now()};
      await save('directory.json',directoryCache).catch(()=>{});
      return rows;
    })().catch(()=>directoryCache?.rows||[]).finally(()=>{directoryJob=null;});
    return directoryJob;
  }
  async function find(code,name){
    const prior=memory.get(code)||await read(code+'.json');
    const cache=prior?.code===code&&typeof prior.url==='string'&&prior.url.startsWith(pageRoot)?prior:null;
    if(cache&&Date.now()-cache.checkedAt<day)return {...cache,cached:true};
    const links=cache?[decodeURIComponent(cache.url.slice(pageRoot.length)),...candidateSlugs(code,name,[])]:candidateSlugs(code,name,await rows());
    async function load(slug){
      const url=pageRoot+encodeURIComponent(slug);
      const markup=await (await get(url)).text();
      const json=/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]+?)<\/script>/i.exec(markup)?.[1];
      if(!json)throw Error('Published scheme data unavailable');
      return factsFrom(JSON.parse(json).props?.pageProps?.mfServerSideData,code,url);
    }
    try{
      const record=await Promise.any([...new Set(links)].map(load));
      memory.set(code,record);
      if(memory.size>64)memory.delete(memory.keys().next().value);
      await save(code+'.json',record).catch(()=>{});
      return {...record,cached:false};
    }catch{return cache?{...cache,cached:true}:null;}
  }
  return {get(code,name){
    if(!/^\d{5,7}$/.test(code))return Promise.resolve(null);
    if(!inFlight.has(code))inFlight.set(code,find(code,name).finally(()=>inFlight.delete(code)));
    return inFlight.get(code);
  }};
}

module.exports={createFundFacts,factsFrom,candidateSlugs};
