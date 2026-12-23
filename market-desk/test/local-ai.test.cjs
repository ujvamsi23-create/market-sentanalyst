'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLocalAI:factory}=require('../local-ai.cjs');
const createLocalAI=options=>factory({freeMemory:()=>12*2**30,...options});

test('Model choice respects changing memory and releases the runner after use',async()=>{
  let time=0,gib=10,calls=0;
  const ai=createLocalAI({freeMemory:()=>gib*2**30,now:()=>time,request:async(url,o)=>{
    if(url.endsWith('/tags'))return Response.json({models:['qwen3.5:9b','parallax-research:latest','qwen3.5:2b'].map(name=>({name}))});
    calls++;assert.equal(JSON.parse(o.body).keep_alive,0);
    return Response.json({message:{content:'{"sections":[{"heading":"Example","text":"OK","sources":[]}]}' }});
  }});
  assert.equal((await ai.status()).model,'qwen3.5:9b');
  gib=6;assert.equal((await ai.status()).model,'parallax-research:latest');
  gib=4;assert.equal((await ai.status()).model,'qwen3.5:2b');
  gib=1;assert.equal((await ai.status()).ready,false);
  const session={model:'qwen3.5:2b',abort:new AbortController()};
  await assert.rejects(ai.generate(session,'hello'),/low memory/);assert.equal(calls,0);
  time+=30000;gib=6;assert.equal((await ai.status()).ready,true);
  await ai.generate(session,'hello');assert.equal(calls,1);
});

test('Research uses loopback and cites only supplied sources',async()=>{
  const requests=[];
  const ai=createLocalAI({request:async(url,options)=>{
    requests.push([url,options]);
    if(url.endsWith('/tags'))return Response.json({models:[{name:'qwen3.5:4b'},{name:'untrusted-cloud:latest'}]});
    return Response.json({message:{content:JSON.stringify({sections:[
      {heading:'Catalyst',text:'Observed move. https://invented.invalid',sources:[1,1,999]}
    ]})}});
  }});
  assert.deepEqual(await ai.status(),{ready:true,model:'qwen3.5:4b'});
  const response=await ai.generate({model:'qwen3.5:4b',abort:new AbortController()},'Fixture',
    {sources:[{url:'javascript:bad'},{title:'NSE',url:'https://www.nseindia.com/'}]});
  assert.deepEqual(response.blocks[0].citations,[{title:'NSE',url:'https://www.nseindia.com/'}]);
  assert.doesNotMatch(response.blocks[0].text,/invented/);
  assert.deepEqual(requests.map(r=>r[0]),['http://127.0.0.1:11434/api/tags','http://127.0.0.1:11434/api/chat']);
  assert.equal(requests[1][1].redirect,'error');
  assert.equal(requests[1][1].headers.Authorization,undefined);
});

test('Search drops identifiers absent from the supplied catalog',async()=>{
  const ai=createLocalAI({request:async()=>Response.json({message:{content:'{"ids":["FAKE","TCS"]}'}})});
  const result=await ai.generate({model:'qwen3.5:4b',abort:new AbortController()},'',{
    search:{query:'tata consultancy',candidates:[{code:'TCS',name:'Tata Consultancy'}]}
  });
  assert.equal(result.blocks[0].text,'IDS | TCS');
});

test('Public morning analysis requires all three sections and a citation for the catalyst',async()=>{
  const sections=[
    {heading:'Watch',text:'Check volume at the next open.',sources:[]},
    {heading:'Catalyst',text:'Observed RBI decision.',sources:[2]},
    {heading:'Impact',text:'Banks could react.',sources:[]}
  ];
  const ai=createLocalAI({request:async()=>Response.json({message:{content:JSON.stringify({sections})}})});
  const session={model:'parallax-research:latest',abort:new AbortController()};
  const context={morning:true,sources:[{title:'RBI',url:'https://www.rbi.org.in/'}]};
  await assert.rejects(ai.generate(session,'Fixture',context),{status:502});
  sections[1].sources=[1];
  const report=await ai.generate(session,'Fixture',context);
  assert.deepEqual(report.blocks.map(block=>block.text.split(' | ')[0]),['Catalyst','Impact','Watch']);
  assert.equal(report.blocks[0].citations[0].url,'https://www.rbi.org.in/');
});

test('Model settings validate bounds, switch installed models and forward inference options',async()=>{
  const calls=[];
  let gib=12;
  const ai=createLocalAI({freeMemory:()=>gib*2**30,request:async(url,options)=>{
    calls.push([url,options]);
    if(url.endsWith('/tags'))return Response.json({models:[{name:'parallax-research:latest'},{name:'qwen3.5:9b'}]});
    return Response.json({message:{content:'```json\n{"sections":[{"heading":"Summary","text":"Ready.","sources":[1]}]}\n```'}});
  }});
  const initial=await ai.details();
  assert.equal(initial.model,'qwen3.5:9b');
  assert.deepEqual(initial.availableModels,['qwen3.5:9b','parallax-research:latest']);
  assert.equal(initial.settings.numCtx,8192);
  assert.equal(initial.settings.keepAlive,'0');
  assert.throws(()=>ai.configure({numCtx:1024}),{status:400});
  assert.throws(()=>ai.configure({temperature:1.5}),{status:400});
  assert.throws(()=>ai.configure({model:'untrusted:latest'}),{status:400});
  ai.configure({model:'qwen3.5:9b',numCtx:16384,numPredict:1200,temperature:0.3,keepAlive:'15m'});
  const updated=await ai.details();
  assert.equal(updated.model,'qwen3.5:9b');
  await ai.generate({model:updated.model,abort:new AbortController()},'Check',
    {conversation:true,sources:[{title:'NSE',url:'https://www.nseindia.com/'}]});
  const payload=JSON.parse(calls.at(-1)[1].body);
  assert.equal(payload.model,'qwen3.5:9b');
  assert.equal(payload.keep_alive,'15m');
  assert.deepEqual(payload.options,{num_ctx:16384,num_predict:1200,temperature:0.3,top_p:0.85,repeat_penalty:1.08});
  await ai.generate({model:updated.model,abort:new AbortController(),temperature:0},'Promoted session');
  assert.equal(JSON.parse(calls.at(-1)[1].body).options.temperature,0);
  await ai.generate({model:updated.model,abort:new AbortController(),temperature:2},'Out of bounds');
  assert.equal(JSON.parse(calls.at(-1)[1].body).options.temperature,0.3);
  gib=11.5;
  await ai.generate({model:updated.model,abort:new AbortController()},'Check');
  assert.equal(JSON.parse(calls.at(-1)[1].body).keep_alive,0);
  gib=10.5;
  assert.equal((await ai.details()).model,'parallax-research:latest');
  await assert.rejects(ai.generate({model:updated.model,abort:new AbortController()},'Check'),{status:503,retryMs:30000});
  const reset=ai.configure({reset:true});
  assert.equal(reset.model,'auto');
  assert.equal(reset.numCtx,8192);
  assert.equal(reset.keepAlive,'0');

  ai.configure({model:'qwen3.5:9b',temperature:0.5},'alice');
  ai.configure({model:'parallax-research:latest',temperature:0.1},'bob');
  assert.equal((await ai.details(false,'alice')).model,'qwen3.5:9b');
  assert.equal((await ai.details(false,'bob')).model,'parallax-research:latest');
  assert.equal(ai.getSettings('alice').temperature,0.5);
  assert.equal(ai.getSettings('bob').temperature,0.1);
});
