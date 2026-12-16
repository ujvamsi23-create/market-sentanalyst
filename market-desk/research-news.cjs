'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const run=promisify(execFile);
function headlineFeed(mode){
 let rows=[],fetchedAt=0,pending,retryAt=0;
 return async function headlines(cutoff=Date.now(),minFetch=0){
  if(Date.now()>=retryAt&&(Date.now()-fetchedAt>600000||fetchedAt<minFetch)){
    if(!pending)pending=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'news_feed.py'),...(mode?[mode]:[])],{windowsHide:true,timeout:14000,maxBuffer:2e6})
      .then(({stdout})=>{rows=JSON.parse(stdout);fetchedAt=Date.now();}).catch(()=>{retryAt=Date.now()+60000;}).finally(()=>{pending=null;});
    await pending;
  }
  const seen=new Set();
  const items=rows.filter(row=>{
    const age=cutoff-Date.parse(row.published);
    if(!Number.isFinite(age)||age<0||age>72*3600000||seen.has(row.title))return false;
    seen.add(row.title);return true;
  }).slice(0,mode==='announcements'?1000:mode?45:15);
  return {items,asOf:new Date(cutoff).toISOString(),fetchedAt:fetchedAt||null};
 };
}
const headlines=headlineFeed(),macroHeadlines=headlineFeed('macro'),announcements=headlineFeed('announcements');
const topics=[
  ['Policy and rates',/\b(rbi|rates?|inflation|monetary|bonds?|rupee)\b/i,'Compare bank leadership with the broad index. Verify the policy date and decision.'],
  ['Global markets',/\b(global|oil|crude|fed|dollar|china|us|asia|commodity)\b/i,'Check the rupee and input-cost exposure of the companies on your watchlist.'],
  ['Corporate events',/\b(earnings|profits?|results?|sebi|filings?|board|dividend)\b/i,'Check the exchange filing and the event date against monthly expiry.'],
  ['Market positioning',/.*/,'Look for price and volume confirmation when the market opens.']
];
function digest(feed){
  const groups=topics.map(([label,,implication])=>({label,implication,items:[]}));
  for(const item of feed.items)groups[topics.findIndex(([,pattern])=>pattern.test(item.title))].items.push(item);
  return {asOf:feed.asOf,sections:groups.filter(g=>g.items.length),total:feed.items.length};
}
function morningDigest(date,early,final){
  const start=Date.parse(date+'T08:00:00+05:30'),edition=start+1800000;
  const eligible=(feed,cutoff)=>(feed?.items||[]).filter(item=>Date.parse(item.published)<=cutoff);
  const collected=eligible(early,start),completed=eligible(final,edition);
  const items=[...new Map([...collected,...completed].map(item=>[item.url,item])).values()]
    .sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  return {...digest({asOf:new Date(final?edition:start).toISOString(),items}),
    collectedAt:collected.length?early.fetchedAt||early.asOf:null,editionSourcesReady:!!completed.length};
}
function savedMorning(date,editions){
  return morningDigest(date,editions.read(date,'collection'),editions.read(date,'news'));
}
function createMorningFeed(read=headlines,now=Date.now,editions){
  let day='',stages;
  async function stage(cache,key,cutoff,date){
    const slot=cache[key]||={};
    const kind=key==='edition'?'news':key;
    slot.feed ||= editions?.read(date,kind);
    if(slot.feed?.items.length||now()<slot.retryAt)return slot.feed;
    if(!slot.pending)slot.pending=Promise.resolve().then(()=>read(cutoff,cutoff)).then(feed=>{
      const items=feed.items.filter(item=>Date.parse(item.published)<=cutoff);
      slot.feed={...feed,items};slot.retryAt=now()+300000;
      if(items.length)editions?.put(date,kind,slot.feed);
      return slot.feed;
    }).catch(()=>{
      slot.retryAt=now()+60000;
      return slot.feed;
    }).finally(()=>{slot.pending=null;});
    return slot.pending;
  }
  async function opening(time=now()){
    const date=new Date(time+19800000).toISOString().slice(0,10);
    if(date!==day){day=date;stages={};}
    const cache=stages,start=Date.parse(date+'T08:00:00+05:30'),edition=start+1800000;
    if(time<start)return {...digest(await read(time)),phase:'preview',collectedAt:null};
    const early=await stage(cache,'collection',start,date);
    const final=time>=edition?await stage(cache,'edition',edition,date):null;
    return {...morningDigest(date,early,final),phase:time>=edition?'edition':'collection'};
  }
  function tick(){
    const time=now(),mins=new Date(time+19800000).toISOString().slice(11,16);
    if(mins>='08:00')return opening(time);
  }
  return {opening,tick};
}
const morning=createMorningFeed();
module.exports={headlines,macroHeadlines,announcements,openingDigest:morning.opening,tickMorning:morning.tick,createMorningFeed,savedMorning};
