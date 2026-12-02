'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const {promisify}=require('node:util'),{execFile}=require('node:child_process');
const {expectedClose,quality}=require('./equity-research.cjs');
const seed=require('./large-cap-observations.json');
const run=promisify(execFile);
const dateIST=t=>new Date(t+19800000).toISOString().slice(0,10);
function assess(archive,session,now){
  const universe=new Set([...require('../stock-research/market-data.json').universe,...Object.keys(archive?.histories||{})]);
  const fresh=archive?.sessions.at(-1)===session;
  const days=archive?.sessions.slice(-21)||[];
  const ready=fresh&&days.length===21;
  let assessed=0,breakouts=0,volumeConfirmed=0;
  const items=[];
  if(ready)for(const symbol of universe){
    const rows=archive.histories[symbol]?.slice(-21);
    if(!rows||rows.length!==21||rows.some((r,i)=>r[0]!==days[i]||(i&&Math.abs(r[4]/rows[i-1][4]-1)>.35)))continue;
    assessed++;
    const current=rows.at(-1),prior=rows.slice(0,-1),resistance=Math.max(...prior.map(r=>r[2]));
    if(current[4]<=resistance)continue;
    breakouts++;
    const average=prior.reduce((n,r)=>n+r[5],0)/20,volumeRatio=average>0?current[5]/average:0;
    if(volumeRatio<1.5)continue;
    volumeConfirmed++;
    const company=seed.companies[symbol],date=dateIST(now);
    if(!seed.classification.members[symbol]||date>seed.classification.validUntil||date<seed.classification.asOf||!quality(company,now))continue;
    items.push({symbol,name:company.name,close:current[4],resistance,volumeRatio:Math.round(volumeRatio*100)/100});
  }
  items.sort((a,b)=>b.volumeRatio-a.volumeRatio||a.symbol.localeCompare(b.symbol));
  return {session,latest:archive?.sessions.at(-1)||null,universe:universe.size,assessed,breakouts,volumeConfirmed,items,
    source:'https://www.nseindia.com/all-reports',complete:ready};
}
function createPatterns(){
  const root=process.env.DESK_PRIVATE&&path.join(process.env.DESK_PRIVATE,'public-cache');
  const file=root&&path.join(root,'nse-charts.json.gz');
  const read=()=>JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  let archive,job,nextTry=0,lastDay='',result;
  try{if(file)archive=read();}catch{}
  function tick(now=Date.now()){
    const day=dateIST(now),start=Date.parse(day+'T08:00:00+05:30'),target=expectedClose(start);
    if(!result||result.session!==target||lastDay!==day){result=assess(archive,target,start);lastDay=day;}
    if(now<start||!file||job||result.complete||now<nextTry)return;
    nextTry=now+3600000;
    job=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'public-market.py'),'charts',file,target],{windowsHide:true,timeout:210000})
      .then(()=>{archive=read();if(lastDay===day)result=assess(archive,target,start);}).catch(()=>{}).finally(()=>{job=null;});
  }
  function status(){tick();return {...result,busy:!!job,day:lastDay};}
  function bars(symbol){return (archive?.histories[symbol]||[]).map(([date,open,high,low,close,volume])=>({date,open,high,low,close,volume}));}
  return {tick,status,bars};
}
module.exports={createPatterns,assess};
