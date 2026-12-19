'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile);
const read=file=>JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
const normalize=value=>String(value||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
const facetKeys=['plan','option','category','amc'];
const fallback=require('../stock-research/market-data.json');
const stockMaster={asOf:fallback.universeDate,rows:fallback.companies.map(r=>[r.symbol,r.name||r.symbol])};
function catalog(data,kind){
  const items=data.rows.map(([code,name,amc='',category='',planText='',optionText=''])=>{
    const plan=/\bdirect\b/i.test(planText||name)?'Direct':/\bregular\b/i.test(planText||name)?'Regular':'Other';
    const option=/idcw|income distribution|dividend/i.test(optionText||name)?'IDCW':/\bgrowth\b/i.test(optionText||name)?'Growth':'Other';
    return {code,name,amc,category,plan,option,kind,text:normalize([code,name,amc,category,planText,optionText].join(' ')),title:normalize(name)};
  });
  return {items,byCode:new Map(items.map(({text,title,...row})=>[row.code,row])),asOf:data.asOf,categories:[...new Set(items.map(r=>r.category).filter(Boolean))].sort(),amcs:[...new Set(items.map(r=>r.amc).filter(Boolean))].sort()};
}
function search(data,params){
  const q=normalize(String(params.q||'').slice(0,120)),words=q.split(' ').filter(Boolean);
  const codes=new Set(String(params.codes||'').split(',').slice(0,25));
  const filters=facetKeys.filter(k=>params[k]);
  const facets=Object.fromEntries(facetKeys.map(k=>[k,new Map()]));
  const hits=[];
  for(const r of data.items){
    if(codes.size>1||!codes.has('')){if(!codes.has(r.code))continue;}
    if(!words.every(w=>r.text.includes(w)))continue;
    const misses=filters.filter(k=>r[k]!==params[k]);
    for(const key of misses.length===0?facetKeys:misses.length===1?misses:[]){
      if(r[key])facets[key].set(r[key],(facets[key].get(r[key])||0)+1);
    }
    if(misses.length)continue;
    const symbol=normalize(r.code);
    const score=symbol===q?0:r.title===q?1:symbol.startsWith(q)?2:r.title.startsWith(q)?3:r.title.includes(q)?4:5;
    hits.push({r,score});
  }
  hits.sort((a,b)=>a.score-b.score||a.r.name.localeCompare(b.r.name)||a.r.code.localeCompare(b.r.code));
  const offset=Math.max(0,Math.min(hits.length,parseInt(String(params.offset),10)||0)),end=offset+40;
  const options=Object.fromEntries(facetKeys.map(k=>[k,[...facets[k]].sort(([a],[b])=>a.localeCompare(b)).map(([value,count])=>({value,count}))]));
  return {items:hits.slice(offset,end).map(({r:{text,title,...row}})=>row),total:hits.length,next:end<hits.length?end:null,
    asOf:data.asOf,categories:data.categories,amcs:data.amcs,facets:options};
}
function createDirectory(){
  const seeded={stock:stockMaster,fund:read(path.join(__dirname,'amfi-directory.json.gz'))};
  const data={},last={};
  const root=process.env.DESK_PRIVATE&&path.join(process.env.DESK_PRIVATE,'public-cache');
  for(const kind of ['stock','fund']){
    const file=root&&path.join(root,'directory-'+kind+'.json.gz');
    let initial=seeded[kind];
    if(file){try{initial=read(file);last[kind]=fs.statSync(file).mtimeMs;}catch{}}
    data[kind]=catalog(initial,kind);
  }
  function refresh(){
    if(!root)return;
    for(const kind of ['stock','fund']){
      if(Date.now()-(last[kind]||0)<86400000)continue;
      last[kind]=Date.now();
      const file=path.join(root,'directory-'+kind+'.json.gz');
      run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'public-market.py'),kind==='fund'?'funds':'stocks',file],{windowsHide:true,timeout:25000})
        .then(()=>{data[kind]=catalog(read(file),kind);}).catch(()=>{last[kind]=Date.now()-86400000+3600000;});
    }
  }
  function find(params){
    if(!['stock','fund'].includes(params.kind))throw Object.assign(Error('Choose equities or funds.'),{status:400});
    return search(data[params.kind],params);
  }
  function resolveCompany(question){
    const terms=' '+normalize(String(question||'').replace(/['’]s\b/gi,''))+' ';
    let best=null,length=0;
    for(const row of data.stock.items){
      const name=row.title.replace(/ (?:limited|ltd)$/,'');
      if(name.length<5||name.length<length||!terms.includes(' '+name+' '))continue;
      best=name.length===length?null:row;
      length=name.length;
    }
    return best;
  }
  return {find,refresh,resolveCompany,lookup:(kind,code)=>data[kind]?.byCode.get(code)};
}
module.exports={createDirectory,catalog,search};
