'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const run=promisify(execFile);
let rows=[], fetchedAt=0, pending;
async function headlines(cutoff=Date.now()){
  if(Date.now()-fetchedAt>600000){
    if(!pending)pending=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'news_feed.py')],{windowsHide:true,timeout:14000,maxBuffer:2e6})
      .then(({stdout})=>{rows=JSON.parse(stdout);fetchedAt=Date.now();}).catch(()=>{}).finally(()=>{pending=null;});
    await pending;
  }
  const seen=new Set();
  const items=rows.filter(row=>{
    const age=cutoff-Date.parse(row.published);
    if(age<0||age>72*3600000||seen.has(row.title))return false;
    seen.add(row.title);return true;
  }).slice(0,15);
  return {items,asOf:new Date(cutoff).toISOString(),fetchedAt:fetchedAt||null};
}
async function openingDigest(now=Date.now()){
  const day=new Date(now+19800000).toISOString().slice(0,10);
  const cutoff=Math.min(now,Date.parse(day+'T08:30:00+05:30'));
  const feed=await headlines(cutoff);
  const groups=[
    ['Policy and rates',/\b(rbi|rate|inflation|monetary|bond|rupee)\b/i,'Compare bank leadership against the broad index and check the RBI release before sizing a position.'],
    ['Global and commodity cues',/\b(global|oil|crude|fed|dollar|china|us|asia)\b/i,'Check currency and commodity exposure in the latest company disclosures.'],
    ['Earnings and exchange news',/\b(earnings|profit|result|sebi|filing|board|dividend)\b/i,'Check the dated exchange filing and whether the event falls before monthly expiry.'],
    ['Market positioning',/.+/,'Watch price and volume confirmation at the next open before treating the headline as a swing setup.']
  ];
  const used=new Set(),sections=[];
  for(const [label,pattern,implication] of groups){
    const items=feed.items.filter(n=>!used.has(n.url)&&pattern.test(n.title)).slice(0,2);
    for(const item of items)used.add(item.url);
    if(items.length)sections.push({label,implication,items});
  }
  return {asOf:feed.asOf,sections};
}
module.exports={headlines,openingDigest};
