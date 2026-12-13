'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const {promisify}=require('node:util'),{execFile}=require('node:child_process');
const {quality}=require('./equity-research.cjs');
const seed=require('./large-cap-observations.json');
const listings=require('../stock-research/market-data.json').universe;
const run=promisify(execFile);
const dateIST=t=>new Date(t+19800000).toISOString().slice(0,10);
const models=[
  {id:'range',name:'20-session high',rule:'Close above the highest high of the previous 20 sessions.'},
  {id:'inside',name:'Inside day',rule:'A daily high and low strictly inside the preceding candle, followed by a close above the enclosing candle’s high.'},
  {id:'nr7',name:'Narrow range (NR7)',rule:'A strictly narrower high–low range than each of the previous six sessions, followed by a close above its high.'}
];
function validBars(rows,days){
  return rows.length===21&&rows.every(([date,open,high,low,close,volume],i)=>
    date===days[i]&&[open,high,low,close,volume].every(Number.isFinite)&&low>0&&volume>=0&&
    high>=Math.max(open,close)&&low<=Math.min(open,close)&&(!i||Math.abs(close/rows[i-1][4]-1)<=.35));
}
function detect(rows){
  const prior=rows.slice(0,-1),current=rows.at(-1),previous=prior.at(-1),mother=prior.at(-2);
  const close=current[4],high=Math.max(...prior.map(b=>b[2])),matches=[];
  if(close>high)matches.push({id:'range',level:high,start:prior[0][0]});
  if(previous[2]<mother[2]&&previous[3]>mother[3]&&close>mother[2])
    matches.push({id:'inside',level:mother[2],start:mother[0]});
  const width=b=>b[2]-b[3];
  if(width(previous)>0&&prior.slice(-7,-1).every(b=>width(b)>width(previous))&&close>previous[2])
    matches.push({id:'nr7',level:previous[2],start:previous[0]});
  return matches;
}
function assess(archive,through,now,snapshot=seed){
  const expected=archive?.through===through?archive.expectedSessions:null;
  const days=expected?.slice(-21)||[],session=days.at(-1)||null;
  const reports=new Set(archive?.sessions||[]);
  const missing=days.filter(d=>!reports.has(d));
  const ready=days.length===21&&!missing.length&&days.every((d,i)=>d<=through&&(!i||d>days[i-1]));
  const universe=new Set([...listings,...Object.keys(archive?.histories||{})]);
  const counts=Object.fromEntries(models.map(m=>[m.id,0])),items=[];
  let assessed=0,triggered=0,volumeConfirmed=0;
  const today=dateIST(now),cls=snapshot.classification;
  const classificationCurrent=cls.asOf<=today&&today<=cls.validUntil;
  if(ready)for(const symbol of universe){
    const rows=archive.histories[symbol]?.filter(b=>b[0]<=session).slice(-21)||[];
    if(!validBars(rows,days))continue;
    assessed++;
    const matches=detect(rows);
    if(!matches.length)continue;
    triggered++;
    const current=rows.at(-1),average=rows.slice(0,-1).reduce((n,r)=>n+r[5],0)/20;
    const volumeRatio=average>0?current[5]/average:0;
    for(const m of matches)counts[m.id]++;
    if(volumeRatio<1.5)continue;
    volumeConfirmed++;
    const company=snapshot.companies[symbol];
    if(!classificationCurrent||!cls.members[symbol]||!quality(company,now)||company.quoteDate>session||
      (company.financialsCapturedAt||company.capturedAt)>session)continue;
    items.push({symbol,name:company.name,session,close:current[4],volume:current[5],averageVolume:average,
      volumeRatio:Math.round(volumeRatio*100)/100,matches,closes:rows.map(b=>b[4])});
  }
  items.sort((a,b)=>b.volumeRatio-a.volumeRatio||a.symbol.localeCompare(b.symbol));
  return {session,through,latest:archive?.sessions?.at(-1)||null,missingSessions:missing,universe:universe.size,assessed,triggered,
    breakouts:counts.range,volumeConfirmed,models:models.map(m=>({...m,count:counts[m.id]})),classificationCurrent,items,
    source:'https://www.nseindia.com/all-reports',complete:ready};
}
function createPatterns(snapshotFor=()=>seed){
  const root=process.env.DESK_PRIVATE&&path.join(process.env.DESK_PRIVATE,'public-cache');
  const file=root&&path.join(root,'nse-charts.json.gz');
  const read=()=>JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  let archive,job,nextTry=0,lastDay='',result,usedSnapshot;
  try{if(file)archive=read();}catch{}
  function tick(now=Date.now()){
    const day=dateIST(now),start=Date.parse(day+'T08:00:00+05:30'),through=dateIST(start-86400000);
    const snapshot=snapshotFor(now);
    if(lastDay!==day||snapshot!==usedSnapshot){
      if(lastDay!==day)nextTry=0;
      lastDay=day;usedSnapshot=snapshot;result=assess(archive,through,start,snapshot);
    }
    if(now<start||!file||job||result.complete||now<nextTry)return;
    nextTry=now+3600000;
    job=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'public-market.py'),'charts',file,through],{windowsHide:true,timeout:210000})
      .then(()=>{archive=read();if(lastDay===day)result=assess(archive,through,start,usedSnapshot);})
      .catch(()=>{}).finally(()=>{job=null;});
  }
  function status(){tick();return {...result,busy:!!job,day:lastDay};}
  function signal(symbol){
    const report=status(),item=report.items.find(r=>r.symbol===symbol);
    return item?{...item,matches:item.matches.map(m=>({...m,name:models.find(x=>x.id===m.id).name}))}:null;
  }
  function bars(symbol){return (archive?.histories[symbol]||[]).map(([date,open,high,low,close,volume])=>({date,open,high,low,close,volume}));}
  return {tick,status,bars,signal,busy:()=>!!job};
}
module.exports={createPatterns,assess,detect};
