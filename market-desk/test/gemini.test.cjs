'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createResearchSessions,clock}=require('../gemini.cjs');
const day=Date.parse('2026-11-30T08:00:00+05:30');
function harness(){
  let now=day-60000;
  const calls=[];
  const sessions=createResearchSessions({now:()=>now,verify:async()=>true,choose:async()=>'fixture',news:async()=>({items:[]}),
    generate:async(s,prompt)=>{calls.push([s.user,prompt]);return {blocks:[{text:'Fixture '+s.user}],suggestions:[]};}});
  const connect=(id,user,auto=true)=>sessions.connect(id,{username:user,expires:day+86400000},'test-only-placeholder-key',auto);
  return {sessions,calls,connect,time:value=>{now=value;}};
}
test('IST collection and edition are separate, idempotent and private to each session',async()=>{
  const {sessions,calls,connect,time}=harness();
  await connect('s1','alice');await connect('s2','bob',false);
  await sessions.tick();assert.equal(calls.length,0);
  time(day);await Promise.all([sessions.tick(),sessions.tick()]);
  assert.equal(calls.length,1);assert.ok(sessions.status('s1').brief);
  assert.equal(sessions.status('s2').brief,null);
  time(day+30*60000);await sessions.tick();await sessions.tick();assert.equal(calls.length,2);
  assert.ok(sessions.status('s1').edition);
  assert.equal(JSON.stringify(sessions.status('s1')).includes('placeholder-key'),false);
  assert.equal(clock(day).minutes,480);
  await connect('s3','alice');sessions.forget('s1','alice',true);
  assert.equal(sessions.status('s3').connected,false);assert.equal(sessions.status('s2').connected,true);
  time(day+86400001);assert.equal(sessions.status('s2').connected,false);
});
test('late connection catches up, logout cancels in-flight work',async()=>{
  const {sessions,calls,connect,time}=harness();time(day+3600000);
  await connect('s','late');await sessions.tick();assert.ok(sessions.status('s').edition);assert.equal(calls.length,2);
  const wait={};const slow=createResearchSessions({verify:async()=>true,choose:async()=> 'fixture',
    generate:async()=>new Promise(resolve=>wait.done=resolve)});
  await slow.connect('k',{username:'alice',expires:Date.now()+60000},'test-only-placeholder-key',false);
  const result=slow.explain('k','stock','TCS');slow.forget('k');wait.done({});
  await assert.rejects(result,/Session ended/);assert.deepEqual(slow.status('k'),{connected:false});
});


test('real adapter uses header authentication, stateless search and grounded citations',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push({url,options});
    const payload=url.includes('/models?')?{models:[{name:'models/gemini-4-hydrogen'}]}:
      {steps:[{type:'model_output',content:[{type:'text',text:'Public observation.',annotations:[{type:'url_citation',url:'https://www.nseindia.com/',title:'NSE',end_index:18}]}]}]};
    return new Response(JSON.stringify(payload),{status:200});
  });
  const s=createResearchSessions({verify:async()=>true});const secret='fixture-only-key-not-for-production';
  await s.connect('a',{username:'alice',expires:Date.now()+60000},secret,false);
  const result=await s.explain('a','stock','TCS',async()=>({metric:'Public metric'}));
  assert.equal(result.blocks[0].citations[0].title,'NSE');
  const request=requests[1];const body=JSON.parse(request.options.body);
  assert.equal(request.options.headers['x-goog-api-key'],secret);
  assert.equal(body.store,false);assert.equal(body.tools[0].type,'google_search');assert.match(body.input,/Public metric/);
  assert.ok(!JSON.stringify([body,request.url,result,s.status('a')]).includes(secret));
  assert.equal(s.status('b').connected,false);
});
