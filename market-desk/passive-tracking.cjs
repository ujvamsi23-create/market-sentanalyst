'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
const AMFI='https://www.amfiindia.com', SOURCE=AMFI+'/otherdata/tracking-error';
const clean=value=>String(value??'').trim();
const key=value=>clean(value).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,'');
const scheme=value=>key(clean(value).replace(/\s+(?:direct|regular)\s+plan\b.*/i,''));
const fmt=(ms)=>new Date(ms).toLocaleDateString('en-GB',{timeZone:'UTC',month:'short',day:'2-digit',year:'numeric'}).replaceAll(' ','-');
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function utc(value){
  const text=clean(value),parts=/^(\d{2})-([a-z]{3})-(\d{4})$/i.exec(text);
  const month=parts&&months.indexOf(parts[2].toLowerCase())+1;
  const iso=parts?`${parts[3]}-${String(month).padStart(2,'0')}-${parts[1]}`:text;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
  const time=Date.parse(iso);
  return Number.isFinite(time)&&new Date(time).toISOString().startsWith(iso+'T')?iso:null;
}
const rangeDays=86400000;
function options(html){
  const raw=[...html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g)].map(m=>JSON.parse(m[1])[1]).find(x=>x.includes('initialMutualFunds'));
  const data=raw&&JSON.parse(raw.slice(raw.indexOf(':')+1))[3];
  if(!data?.initialMutualFunds?.length||!data?.initialMonthOptions?.length)throw Error('AMFI disclosure directory unavailable');
  return {houses:data.initialMutualFunds.map(r=>[key(r.mfName),clean(r.mfId)]),months:data.initialMonthOptions.map(r=>r.Month_Date)};
}
function unique(rows,name){
  const same=rows.filter(r=>scheme(r.Scheme_Name)===name);
  return same.length===1?same[0]:null;
}
function extract(row,error,difference){
  const name=scheme(row.name),e=unique(error,name),d=unique(difference,name);
  const direct=row.plan==='Direct', number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
  const singleETF=row.kind==='ETF';
  const unpredictability=number(e?.[direct?'DirectPercent':'RegularPercent']??(singleETF&&direct?e?.RegularPercent:null));
  const differencePeriods=[['1Y','Y1'],['3Y','Y3'],['5Y','Y5'],['10Y','Y10'],['Since launch','ReturnLaunch']].flatMap(([label,field])=>{
    const value=number(d?.[field+(direct?'_D':'_R')]??(singleETF&&direct?d?.[field+'_R']:null));
    return value===null?[]:[{label,value}];
  });
  return {benchmark:clean(e?.Benchmark)||clean(d?.Benchmark)||null,source:SOURCE,
    trackingError:unpredictability!==null&&unpredictability>=0&&utc(e.date)?{value:unpredictability,asOf:utc(e.date)}:null,
    trackingDifference:differencePeriods.length&&utc(d.date)?{periods:differencePeriods,asOf:utc(d.date)}:null};
}
function createTracking({root=path.join(process.env.DESK_PRIVATE||path.join(os.homedir(),'IndianMarketDesk'),'public-cache','passive-tracking'),request=(...args)=>fetch(...args)}={}){
  let registry=null,registryJob=null;
  const jobs=new Map();
  async function get(url){const r=await request(url,{signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('AMFI disclosures unavailable');return r;}
  async function registryFor(){
    if(registry&&Date.now()<registry.expires)return registry.value;
    if(!registryJob)registryJob=get(SOURCE).then(r=>r.text()).then(options).then(value=>{registry={value,expires:Date.now()+rangeDays};return value;})
      .catch(()=>registry?.value).finally(()=>{registryJob=null;});
    return registryJob;
  }
  async function loadHouse(amc,asOf){
    const file=path.join(root,key(amc)+'.json');
    let prior={error:[],difference:[]};
    try{prior=JSON.parse(await fs.readFile(file,'utf8'));}catch{}
    if(prior.target===asOf&&Date.now()-prior.checkedAt<3600000)return prior;
    const menus=await registryFor();
    const id=menus?.houses.find(([name])=>name===key(amc))?.[1];
    if(!id)return prior;
    async function rows(kind,date){
      const query=new URLSearchParams({MF_ID:id,[kind==='error-data'?'strdt':'date']:date});
      const {data}=await (await get(`${AMFI}/api/tracking-${kind}?${query}`)).json();
      return Array.isArray(data)?data.filter(r=>String(r.mfId)===id&&utc(r.date)===utc(date)):[];
    }
    async function errors(){
      for(const i of [0,1,2,3,4]){
        const ms=Date.parse(asOf)-rangeDays*i;
        if([0,6].includes(new Date(ms).getUTCDay()))continue;
        const r=await rows('error-data',fmt(ms).toLowerCase());
        if(r.length)return r;
      }
      return [];
    }
    const date=menus.months[0];
    const results=await Promise.allSettled([errors(),prior.month===date&&prior.difference.length?prior.difference:rows('difference',date)]);
    const error=results[0].value?.length?results[0].value:prior.error;
    const difference=results[1].value?.length?results[1].value:prior.difference;
    const next={target:asOf,checkedAt:Date.now(),month:results[1].value?.length?date:prior.month,error,difference};
    const temp=path.join(root,randomUUID()+'.tmp');
    try{await fs.mkdir(root,{recursive:true});await fs.writeFile(temp,JSON.stringify(next));await fs.rename(temp,file);}catch{}
    finally{await fs.rm(temp,{force:true}).catch(()=>{});}
    return next;
  }
  async function find(row,asOf){
    const id=[row.amc,asOf].join('/');
    if(!jobs.has(id))jobs.set(id,loadHouse(row.amc,asOf).finally(()=>jobs.delete(id)));
    const report=await jobs.get(id);
    return extract(row,report.error,report.difference);
  }
  return {find};
}
module.exports={createTracking,extract,options};
