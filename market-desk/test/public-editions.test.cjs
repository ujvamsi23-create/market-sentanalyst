'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createPublicEditions}=require('../public-editions.cjs');
const {createResearchSessions}=require('../gemini.cjs');
const {createMorningFeed}=require('../research-news.cjs');
const {createUpdateGate}=require('../update-gate.cjs');

test('Morning snapshots and a public edition survive restart, without later news or private session state', async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'public-edition-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const now=()=>Date.parse('2026-12-09T09:00:00+05:30');
  const today='2026-12-09';
  const item=(title,published)=>({title,url:'https://example.com/'+title,published,publisher:'Fixture'});
  const first=item('RBI','2026-12-09T07:50:00+05:30');
  const second=item('Oil','2026-12-09T08:25:00+05:30');
  const later=item('Late','2026-12-09T08:31:00+05:30');
  let reads=0,calls=0;
  function service(){
    const editions=createPublicEditions(root);
    const feed=createMorningFeed(async cutoff=>{reads++;return {items:[first,second,later],asOf:new Date(cutoff).toISOString()};},now,editions);
    const sessions=createResearchSessions({verify:async()=>true,now,opening:feed.opening,editions,
      generate:async(_,prompt)=>{calls++;assert.doesNotMatch(prompt,/"Late"/);return {blocks:[{text:'Catalyst | Fixture'}]};}});
    sessions.localSession('public',{username:'public',expires:Infinity},'fixture',true,true);
    sessions.localSession('private',{username:'private',expires:Infinity},'fixture',false);
    return {sessions,feed,editions};
  }
  const before=service();
  await before.sessions.run('public');assert.equal(calls,1);assert.equal(reads,2);
  const after=service();
  assert.equal((await after.feed.opening()).total,2);assert.equal(reads,2);
  await after.sessions.run('public');
  assert.equal(calls,1);assert.equal(after.sessions.status('private').edition,null);
  assert.deepEqual(after.editions.list(today).map(row=>row.day),[today]);
});

test('Updates defer during API activity or ongoing jobs and can release their drain',async()=>{
  let now=0,job=false;
  const gate=createUpdateGate({now:()=>now,quietMs:100,jobsIdle:async()=>!job});
  now=90;
  assert.equal(await gate.prepare(),false);
  const response=new EventEmitter();
  assert.equal(gate.enter(response),true);
  now=150;
  assert.equal(await gate.prepare(),false);
  response.emit('finish');response.emit('close');
  job=true;assert.equal(await gate.prepare(),false);
  job=false;assert.equal(await gate.prepare(),true);
  assert.equal(gate.enter(new EventEmitter()),false);
  gate.cancel();gate.activity();
  assert.equal(await gate.prepare(),false);
  now=250;
  assert.equal(await gate.prepare(),true);
});

test('A cancelled readiness probe cannot close or release a newer update drain',async()=>{
  let now=0;
  const jobs=[];
  const gate=createUpdateGate({now:()=>now,quietMs:1,jobsIdle:()=>new Promise(resolve=>jobs.push(resolve))});
  now=10;
  const old=gate.prepare();gate.cancel();
  const current=gate.prepare();
  jobs[0](true);assert.equal(await old,false);assert.equal(gate.paused(),true);
  jobs[1](false);assert.equal(await current,false);assert.equal(gate.paused(),false);
});
