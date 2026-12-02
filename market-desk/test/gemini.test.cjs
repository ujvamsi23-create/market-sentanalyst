'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createResearchSessions,clock}=require('../gemini.cjs');
const day=Date.parse('2026-11-30T08:00:00+05:30');
function harness(){
  let now=day-60000;
  const calls=[];
  const sessions=createResearchSessions({now:()=>now,verify:async()=>true,choose:async()=>'fixture',opening:async()=>({sections:[]}),
    generate:async(s,prompt)=>{calls.push([s.user,prompt]);return {blocks:[{text:'Fixture '+s.user}],suggestions:[]};}});
  const connect=(id,user,auto=true)=>sessions.connect(id,{username:user,expires:day+86400000},'test-only-placeholder-key',auto);
  return {sessions,calls,connect,time:value=>{now=value;}};
}
test('IST collection and edition are separate, idempotent and private to each session',async()=>{
  const {sessions,calls,connect,time}=harness();
  await connect('s1','alice');await connect('s2','bob',false);
  await sessions.tick();assert.equal(calls.length,0);
  time(day);await Promise.all([sessions.tick(),sessions.tick()]);
  assert.equal(calls.length,0);assert.equal(sessions.status('s1').edition,null);
  assert.equal(sessions.status('s2').edition,null);
  time(day+30*60000);await sessions.tick();await sessions.tick();assert.equal(calls.length,1);
  assert.ok(sessions.status('s1').edition);
  assert.equal(JSON.stringify(sessions.status('s1')).includes('placeholder-key'),false);
  assert.equal(clock(day).minutes,480);
  await connect('s3','alice');sessions.forget('s1','alice',true);
  assert.equal(sessions.status('s3').connected,false);assert.equal(sessions.status('s2').connected,true);
  time(day+86400001);assert.equal(sessions.status('s2').connected,false);
});
test('late connection catches up, logout cancels in-flight work',async()=>{
  const {sessions,calls,connect,time}=harness();time(day+3600000);
  await connect('s','late');await sessions.tick();assert.ok(sessions.status('s').edition);assert.equal(calls.length,1);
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

test('one daily edition per session with catch-up, quota backoff and next-day rollover',async()=>{
  let now=day+1800000,attempts=0;
  const sessions=createResearchSessions({now:()=>now,verify:async()=>true,choose:async()=>'fixture',opening:async()=>({sections:[]}),
    generate:async()=>{if(++attempts===1)throw Object.assign(Error('Quota reached'),{status:429,retryMs:3600000});return {blocks:[],suggestions:[]};}});
  await sessions.connect('s',{username:'one',expires:now+3*86400000},'test-only-placeholder-key',false);
  await sessions.tick();assert.equal(attempts,0);
  sessions.schedule('s',true);await sessions.tick();
  assert.equal(sessions.status('s').retryAt,now+3600000);
  now+=3599999;await sessions.run('s',true);await sessions.tick();assert.equal(attempts,1);
  now++;await sessions.tick();assert.ok(sessions.status('s').edition);assert.equal(attempts,2);
  await sessions.run('s',true);assert.equal(attempts,2);
  now=day+86400000;await sessions.tick();assert.equal(sessions.status('s').edition,null);
  now+=1800000;await Promise.all([sessions.tick(),sessions.tick()]);assert.equal(attempts,3);
});
test('morning feed snapshots both cutoffs, counts unique sources per topic and advances daily',async()=>{
  const {createMorningFeed}=require('../research-news.cjs');
  let now=day;const cutoffs=[];
  const morning=createMorningFeed(async cutoff=>{
    cutoffs.push(cutoff);
    const rows=[{title:'RBI bond decision',url:'a',published:new Date(day-1000).toISOString()}];
    if(cutoff>day)rows.push({title:'Oil markets',url:'b',published:new Date(day+10000).toISOString()});
    return {items:rows,asOf:new Date(cutoff).toISOString()};
  },()=>now);
  await Promise.all([morning.tick(),morning.tick()]);
  const first=await morning.opening();assert.equal(first.total,1);assert.equal(first.phase,'collection');
  now+=3600000;const final=await morning.opening();await morning.tick();
  assert.deepEqual(cutoffs,[day,day+1800000]);assert.equal(final.total,2);assert.deepEqual(final.sections.map(s=>s.items.length),[1,1]);
  now+=86400000;await morning.tick();assert.deepEqual(cutoffs.slice(2),[day+86400000,day+86400000+1800000]);
});

test('Gemini search returns only directory identifiers and scan reviews once per connected session',async()=>{
  const at=day+60000,calls=[];
  const sessions=createResearchSessions({now:()=>at,verify:async()=>true,choose:async()=>'fixture',
    generate:async(s,prompt)=>{calls.push(prompt);return {blocks:[{text:'IDS | INFY, FAKE\nTERMS | Infosys'}]};}});
  await sessions.connect('a',{username:'alice',expires:at+86400000},'test-only-placeholder-key',true);
  const result=await sessions.resolveSearch('a','stock','infosys',() => ({items:[{code:'INFY'}],total:1}));
  assert.deepEqual(result,{codes:['INFY'],terms:'Infosys'});
  const scan={day:'2026-11-30',complete:true,session:'2026-11-27',items:[{symbol:'TCS'}]};
  await Promise.all([sessions.tick(scan),sessions.tick(scan)]);await sessions.tick(scan);
  assert.equal(calls.length,2);assert.match(calls[1],/TCS/);
  assert.ok(sessions.status('a').patternReport);
  assert.equal(sessions.status('b').connected,false);
});
