'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile);
const read=file=>JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
const normalize=value=>String(value||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
const fallback=require('../stock-research/market-data.json');
const stockMaster={asOf:fallback.universeDate,rows:fallback.companies.map(r=>[r.symbol,r.name||r.symbol])};
function catalog(data,kind){
  const items=data.rows.map(([code,name,amc='',category='',planText='',optionText=''])=>{
    const plan=/\bdirect\b/i.test(planText||name)?'Direct':/\bregular\b/i.test(planText||name)?'Regular':'Other';
    const option=/idcw|income distribution|dividend/i.test(optionText||name)?'IDCW':/\bgrowth\b/i.test(optionText||name)?'Growth':'Other';
    return {code,name,amc,category,plan,option,kind,text:normalize([code,name,amc,category,planText,optionText].join(' ')),title:normalize(name)};
  });
  return {items,asOf:data.asOf,categories:[...new Set(items.map(r=>r.category).filter(Boolean))].sort(),amcs:[...new Set(items.map(r=>r.amc).filter(Boolean))].sort()};
}
function search(data,params){
  const q=normalize(String(params.q||'').slice(0,120)),words=q.split(' ').filter(Boolean);
  const codes=new Set(String(params.codes||'').split(',').slice(0,25));
  const filters=['plan','option','category','amc'].filter(k=>params[k]);
  const hits=[];
  for(const r of data.items){
    if(filters.some(k=>r[k]!==params[k]))continue;
    if(codes.size>1||!codes.has('')){if(!codes.has(r.code))continue;}
    if(!words.every(w=>r.text.includes(w)))continue;
    const symbol=normalize(r.code);
    const score=symbol===q?0:r.title===q?1:symbol.startsWith(q)?2:r.title.startsWith(q)?3:r.title.includes(q)?4:5;
    hits.push({r,score});
  }
  hits.sort((a,b)=>a.score-b.score||a.r.name.localeCompare(b.r.name)||a.r.code.localeCompare(b.r.code));
  const offset=Math.max(0,Math.min(hits.length,parseInt(String(params.offset),10)||0)),end=offset+40;
  return {items:hits.slice(offset,end).map(({r:{text,title,...row}})=>row),total:hits.length,next:end<hits.length?end:null,asOf:data.asOf,categories:data.categories,amcs:data.amcs};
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
  return {find,refresh};
}
module.exports={createDirectory,catalog,search};
