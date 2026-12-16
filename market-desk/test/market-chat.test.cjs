'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createChat,gemini,symbolsFor}=require('../market-chat.cjs');
test('Gemini Pro requires explicit selection, with Flash for projects without Pro access',()=>{
  const {chooseBackup}=require('../market-chat.cjs');
  const list=['gemini-3.1-pro-preview','gemini-2.5-flash','gemini-3.1-pro-image','gemini-2.5-flash-lite']
    .map(name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']}));
  assert.equal(chooseBackup(list,false),'gemini-2.5-flash');
  assert.equal(chooseBackup(list,true),'gemini-3.1-pro-preview');
  assert.equal(chooseBackup(list.slice(1),true),'gemini-2.5-flash');
  assert.equal(chooseBackup(list.slice(0,1),false),undefined);
});
const {rangeStart}=require('../public/charts.js');
const {chartEvidence,chartRequest}=require('../decision-desk.cjs');
const now=()=>Date.parse('2026-03-10T09:00:00Z');
const directory={lookup:(kind,code)=>code==='INFY'?{name:'Infosys Limited'}:null};
const down={status:async()=>({ready:false})};
const key='only-a-test-key-value-never-save';
const response={blocks:[{text:'A | B',citations:[]}],model:'test'};
const base={now,directory,localAI:down,stockQuote:async()=>({history:[{date:'2026-03-09',close:99},{date:'2026-03-10',close:110}],asOf:'2026-03-10',price:110,source:'Exchange',url:'https://www.nseindia.com/',delivery:'Dated quote'})};
test('direct calculation never invokes local inference or an API',async()=>{
  const chat=createChat({...base,localAI:{status:()=>assert.fail()},backup:()=>assert.fail()});
  const r=await chat({question:'CAGR from 100 to 150 in 3 years',geminiKey:key});
  assert.equal(r.provider,'desk');assert.match(r.blocks[0].text,/14\.4714%/);
  await assert.rejects(chat({question:'  '}),{status:400});
});
test('explicit ticker and follow-up use dated source, never arbitrary private context',async()=>{
  assert.equal(symbolsFor('Check Infosys RSI',directory)[0].code,'INFY');
  let sent;
  const localAI={status:async()=>({ready:true,model:'local'}),generate:async(s,p,{sources})=>{
    sent=p;return {...response,blocks:[{text:'Quote | Dated',citations:sources}]};
  }};
  const chat=createChat({...base,localAI,backup:()=>assert.fail()});
  const r=await chat({question:'What is its RSI?',history:[{question:'INFY',answer:'Earlier',secret:'hidden'}],watchlist:'private',geminiKey:key});
  assert.equal(r.provider,'local');assert.match(sent,/INFY.*₹110/);assert.doesNotMatch(sent,/hidden|private|only-a-test/);
});
test('Google request is opt-in, checks session, cancels on disconnect and handles quota',async()=>{
  let count=0;
  const chat=createChat({...base,backup:async()=>{count++;throw Object.assign(Error(key),{status:429});}});
  const input={question:'What is a covered call?'};
  assert.equal((await chat(input)).provider,'desk');assert.equal(count,0);
  const c=new AbortController();c.abort();
  await assert.rejects(chat({...input,geminiKey:key},c),{name:'AbortError'});assert.equal(count,0);
  await assert.rejects(chat({...input,geminiKey:key},undefined,async()=>{throw Error('expired');}),/expired/);
  const r=await chat({...input,geminiKey:key});assert.equal(count,1);assert.match(r.notice,/quota/);assert.ok(!JSON.stringify(r).includes(key));
});
test('Gemini data is bound to numbered citations without exposing the key',async()=>{
  const sources=[{title:'NSE',url:'https://www.nseindia.com/'}];
  const request=async(url,o)=>{
    assert.equal(o.headers['x-goog-api-key'],key);assert.ok(!url.includes(key));assert.equal(o.redirect,'error');
    if(!o.body)return Response.json({models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]});
    assert.ok(!o.body.includes(key));assert.match(o.body,/NSE/);
    const text=JSON.stringify({sections:[{heading:'Result',text:'Dated evidence',sources:[1,999]}]});
    return Response.json({candidates:[{content:{parts:[{text}]}}]});
  };
  const r=await createChat({...base,backup:data=>gemini({...data,request})})({question:'INFY price',geminiKey:key});
  assert.equal(r.provider,'gemini');assert.equal(r.blocks[0].citations[0].url,sources[0].url);assert.equal(r.blocks[0].citations.length,1);
});
test('missing exchange feed and stale headlines cannot masquerade as current filings',async()=>{
  const headlines=async()=>({items:[{title:'Old',published:'2026-03-01',url:'https://example.org/old'},{title:'Market opens',publisher:'Press',published:'2026-03-10',url:'https://example.org/new'}]});
  const chat=createChat({...base,headlines,announcements:async()=>{throw Error();}});
  const r=await chat({question:'Latest NSE announcements'});
  assert.match(r.notice,/No matching official/);assert.match(r.blocks[0].text,/Press/);assert.doesNotMatch(JSON.stringify(r),/Old/);
});
test('calendar periods use the last known observation at or before cutoff in both chart and AI',()=>{
  const history=['2025-12-31','2026-01-30','2026-02-02','2026-02-27','2026-03-02'].map((date,i)=>({date,close:100+i}));
  assert.equal(rangeStart(history,'1M'),2);assert.equal(rangeStart(history,'YTD'),0);assert.equal(rangeStart(history,'1D'),3);
  assert.equal(rangeStart(history,'1Y'),-1);
  const q=chartRequest({symbol:'INFY',period:'1M'});
  assert.equal(chartEvidence(q,{history}).firstDate,'2026-02-02');
});
