'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLocalAI}=require('../local-ai.cjs');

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
