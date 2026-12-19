'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createChat,gemini,symbolsFor}=require('../market-chat.cjs');
test('Gemini Pro requires explicit selection, with Flash for projects without Pro access',()=>{
  const {chooseBackup}=require('../market-chat.cjs');
  const list=['gemini-3.1-pro-preview','gemini-2.5-flash','gemini-3.1-pro-image','gemini-2.5-flash-lite']
    .map(name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']}));
  assert.equal(chooseBackup(list,false),'gemini-2.5-flash');
  assert.equal(chooseBackup(list,false,'gemini-3.1-pro-preview'),'gemini-3.1-pro-preview');
  assert.equal(chooseBackup(list,false,'gemini-3.1-pro-image'),'gemini-2.5-flash');
  assert.equal(chooseBackup(list,true),'gemini-3.1-pro-preview');
  assert.equal(chooseBackup(list.slice(1),true),'gemini-2.5-flash');
  assert.equal(chooseBackup(list.slice(0,1),false),undefined);
});
test('Gemini receives only the current question and evidence derived from it',async()=>{
  const learner={prepare:()=>({preferences:['private preference'],hints:['private feedback example'],aliases:{}}),observe:()=>null};
  const localAI={status:async()=>({ready:true,model:'local'}),generate:async(session,prompt)=>{
    assert.match(prompt,/private preference|private feedback example/);
    assert.match(prompt,/private prior answer/);
    assert.match(prompt,/INFY.*₹110/);
    throw Error('Local unavailable');
  }};
  let calls=0;
  const chat=createChat({...base,localAI,learner,backup:async({prompt,sources,preferPro})=>{
    calls++;
    assert.match(prompt,/What is its RSI\?/);
    assert.doesNotMatch(prompt,/private|Earlier turns|INFY|₹110/);
    assert.deepEqual(sources,[]);
    assert.equal(preferPro,true);
    return {blocks:[{text:'RSI | An indicator',citations:[]}],model:'gemini-3.1-pro-preview'};
  }});
  const input={question:'What is its RSI?',history:[{question:'INFY',answer:'private prior answer'}],geminiKey:key,preferPro:true};
  assert.equal((await chat(input)).provider,'gemini');
  assert.equal((await chat({...input,providerMode:'gemini'})).provider,'gemini');
  assert.equal(calls,2);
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
test('resolves mutual funds by name, possessive company names and provider routing modes',async()=>{
  const fundDir={
    lookup:(kind,code)=>({OIL:{name:'Oil India Limited'},INFY:{name:'Infosys Limited'}})[code]||null,
    find:({kind,q})=>kind==='fund'&&/hdfc/i.test(q)?{items:[{code:'119018',name:'HDFC Nifty 50 Index Fund - Direct Plan - Growth'}],total:1}:{items:[],total:0}
  };
  let seenPrompt='',geminiCalls=0;
  const localAI={status:async()=>({ready:true,model:'parallax-research:latest'}),generate:async(s,p,{sources})=>{
    seenPrompt=p;return {blocks:[{text:'Summary | Checked',citations:sources}],model:'local'};
  }};
  const chat=createChat({
    ...base,directory:fundDir,localAI,
    instrumentEvidence:async(kind,code)=>({name:'HDFC Nifty 50 Index Fund',asOf:'2026-03-10',nav:210.5,plan:'Direct',returns:{'1Y':12.4},metrics:{pe:11.2},sources:[{name:'AMFI',url:'https://www.amfiindia.com/'}]}),
    backup:async({model})=>{geminiCalls++;return {blocks:[{text:'Summary | Gemini',citations:[{title:'NSE',url:'https://www.nseindia.com/'}]}],model:model==='auto'?'gemini-4-hydrogen':model};}
  });
  const fundReply=await chat({question:'What is the NAV of HDFC Nifty 50 Index Fund?'});
  assert.equal(fundReply.provider,'local');assert.match(seenPrompt,/119018/);
  const possessive=await chat({question:"What are Oil India's valuation ratios?"});
  assert.match(possessive.blocks[0].text,/Summary/);assert.match(seenPrompt,/OIL.*11\.2/);
  const followUp=await chat({question:'What are the margins?',history:[{question:'INFY price',answer:'INFY ₹110'}]});
  assert.equal(followUp.provider,'local');assert.match(seenPrompt,/INFY/);
  await assert.rejects(chat({question:'What is RSI?',providerMode:'gemini'}),{status:400});
  const directGemini=await chat({question:'INFY price',providerMode:'gemini',geminiModel:'gemini-3.8-flash',geminiKey:key});
  assert.equal(directGemini.provider,'gemini');assert.equal(directGemini.model,'gemini-3.8-flash');assert.equal(directGemini.notice,'');assert.equal(geminiCalls,1);
  const localOnly=await createChat({...base,directory:fundDir,backup:async()=>{geminiCalls++;return response;}})({question:'INFY price',providerMode:'local',geminiKey:key});
  assert.equal(localOnly.provider,'desk');assert.equal(geminiCalls,1);assert.match(localOnly.notice,/Local-only/);
});
test('retries missing citations once and adapts prompts via chat learner',async()=>{
  const {createLearner}=require('../chat-learner.cjs');
  const learner=createLearner();
  let calls=0;
  const prompts=[];
  const localAI={
    status:async()=>({ready:true,model:'parallax-research:latest'}),
    busy:()=>false,
    generate:async(s,p,{sources})=>{
      calls++;prompts.push(p);
      if(calls===1)return {blocks:[{text:'Summary | Uncited draft',citations:[]}],model:'parallax-research:latest'};
      return {blocks:[{text:'Summary | Cited draft',citations:sources}],model:'parallax-research:latest'};
    }
  };
  const chat=createChat({...base,localAI,learner});
  const first=await chat({question:'INFY price, keep it short'},undefined,undefined,'alice');
  assert.equal(calls,2);
  assert.match(prompts[1],/IMPORTANT:/);
  assert.ok(first.turnId);
  const second=await chat({question:'INFY RSI'},undefined,undefined,'alice');
  assert.match(prompts[2],/Keep answers brief and concise/);
  assert.equal(second.learningStats.turnsObserved,2);
});
test('entry point queries supply S/R, pullback entry zone, stop-loss, target and Bank Nifty disambiguation',async()=>{
  let sentPrompt='';
  const hist=Array.from({length:30},(_,i)=>({date:`2026-11-${String((i%28)+1).padStart(2,'0')}`,close:1100+Math.sin(i/2)*40+i*1.5}));
  const bankHist=Array.from({length:30},(_,i)=>({date:`2026-11-${String((i%28)+1).padStart(2,'0')}`,close:62000+i*50}));
  const chat=createChat({
    now,
    directory:{lookup:(kind,code)=>code==='ACC'?{name:'ACC Limited'}:null},
    stockQuote:async()=>({symbol:'ACC',price:1137,asOf:'2026-12-16',source:'Exchange',url:'https://www.nseindia.com/',delivery:'Dated',history:hist}),
    indices:async()=>({indices:[{symbol:'BANKNIFTY',name:'NIFTY Bank',price:63441.05,changePct:0.2,asOf:'2026-12-16',source:'NSE',url:'https://www.nseindia.com/',delivery:'Dated',history:bankHist}]}),
    localAI:{
      status:async()=>({ready:true,model:'parallax-research:latest'}),
      generate:async(s,p,{sources})=>{sentPrompt=p;return {blocks:[{text:'Entry Zones & Technical Setup | Concrete entry and stop',citations:sources}],model:'parallax-research:latest'};}
    }
  });
  await chat({question:'what is the best entry point for acc in bank nifty rn'});
  assert.match(sentPrompt,/Pullback entry zone/);
  assert.match(sentPrompt,/invalidation stop/);
  assert.match(sentPrompt,/upside target zone/);
  assert.match(sentPrompt,/NOT a Bank Nifty constituent/);
  assert.match(sentPrompt,/NIFTY Bank/);
});

test('Simulated US quotes never become chat evidence',async()=>{
  const fake={synthetic:true,price:123456,history:[],name:'Simulation',source:'test',url:'https://finance.yahoo.com/'};
  const chat=createChat({...base,usMarket:{US_UNIVERSE:[['NVDA','NVIDIA']],stock:async()=>fake,indices:async()=>({synthetic:true,indices:[fake]})}});
  const reply=await chat({question:'NVDA price'});
  assert.doesNotMatch(JSON.stringify(reply),/123456|123,456|Simulation/);
});
