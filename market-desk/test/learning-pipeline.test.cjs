'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {createLearningPipeline} = require('../learning-pipeline.cjs');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'parallax-learning-'));
  t.after(() => fs.rmSync(directory,{recursive:true,force:true}));
  const open = () => createLearningPipeline({directory,now:() => Date.parse('2026-02-20')});
  return {learning:open(),open};
}

const observation = {
  provider:'Exchange fixture',instrument:'NSE:XYZ',url:'https://exchange.example/quote/XYZ',
  kind:'quote',observedAt:'2026-02-10',fetchedAt:'2026-02-11',currency:'INR',
  adjustmentPolicy:'Unadjusted close',usageRights:'Public factual observation, local only',
  content:'Exchange close 122 INR',simulated:false
};

test('ingests idempotently and preserves point-in-time revisions',async t => {
  const {learning,open} = fixture(t);
  assert.equal((await learning.ingest([observation])).added,1);
  assert.equal((await learning.ingest([observation])).added,0);
  const revised = {...observation,fetchedAt:'2026-02-14',content:'Exchange close 123 INR'};
  const outcomes = await Promise.all([learning.ingest([revised]),open().ingest([revised])]);
  assert.equal(outcomes.reduce((sum,result) => sum + result.added,0),1);
  const old = await open().retrieve({instrument:'NSE:XYZ',asOf:'2026-02-12'});
  const latest = await open().retrieve({instrument:'NSE:XYZ'});
  assert.equal(old[0].content,observation.content);
  assert.equal(latest[0].content,revised.content);
  assert.match(latest[0].contentHash,/^[0-9a-f]{64}$/);
  assert.notEqual(latest[0].contentHash,old[0].contentHash);
  assert.equal((await open().status()).dataset.revision,2);
  assert.deepEqual(await learning.retrieve({instrument:'BSE:XYZ'}),[]);
  assert.deepEqual(await learning.retrieve({instrument:'NSE:XYZ',maxAgeDays:3}),[]);
});

test('rejects a mixed batch without writing partial or simulated records',async t => {
  const {learning} = fixture(t);
  for (const invalid of [
    {simulated:true},{observedAt:'2026-02-30'},{observedAt:'2026-02-12'},
    {publishedAt:'2026-02-12'},{fetchedAt:'2026-02-21'},
    {instrument:'XYZ'},{usageRights:''},{url:'https://user:password@example.com'}
  ]) await assert.rejects(learning.ingest([observation,{...observation,...invalid}]),TypeError);
  assert.equal((await learning.status()).dataset.records,0);
});

test('evaluates in shadow and promotes only a persisted eligible candidate',async t => {
  const {learning,open} = fixture(t);
  const active = (await learning.status()).active;
  const run = await learning.evaluate({candidates:[active.settings,{...active.settings,limit:2}]});
  assert.equal(run.mode,'deterministic-fixtures');
  assert.equal(run.baseline.inferenceMs,null);
  assert.equal(run.candidates[0].eligible,false);
  assert.equal(run.candidates[1].eligible,true);
  assert.equal(run.candidates[1].metrics.passed,run.baseline.passed+1);
  assert.deepEqual((await open().status()).active,active);
  await assert.rejects(open().promote(run.id,0),/no eligible improvement/);
  assert.equal((await open().promote(run.id,1)).settings.limit,2);
  await assert.rejects(open().promote(run.id,1),/current configuration/);
  assert.deepEqual(await open().rollback(),active);
  assert.equal((await learning.status()).previous,null);
});

test('learning routes require matching accounts and isolate preset promotion',async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'parallax-learning-routes-'));
  const before = process.env.DESK_PRIVATE;
  process.env.DESK_PRIVATE = directory;
  const sessions = new Map([['a'.repeat(64),'alice'],['b'.repeat(64),'bob']]);
  const app = require('../gateway.cjs').gateway({identity:{call:async(action,{token})=>{
    if (action !== 'me' || !sessions.has(token)) throw Object.assign(new Error('Sign in'),{status:401});
    return {username:sessions.get(token),expires:Date.now()+60000};
  }}},'sqlite');
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    await new Promise(resolve => server.close(resolve));
    if(before===undefined)delete process.env.DESK_PRIVATE;
    else process.env.DESK_PRIVATE=before;
    fs.rmSync(directory,{recursive:true,force:true});
  });
  const origin = 'http://127.0.0.1:'+server.address().port;
  const request = (route,{user='alice',token='a'.repeat(64),body}={}) => fetch(origin+'/api/ai/learning/'+route,{
    method:body?'POST':'GET',headers:{Origin:origin,'X-Desk-User':user,
      Cookie:'desk_sid='+token,'Content-Type':'application/json'},body:body&&JSON.stringify(body)
  });
  assert.equal((await request('status',{token:''})).status,401);
  assert.equal((await request('status',{user:'bob'})).status,409);
  const learning = createLearningPipeline({directory:path.join(directory,'market-learning','public')});
  await learning.ingest([observation]);
  const evaluated = await (await request('evaluate',{body:{}})).json();
  assert.equal(evaluated.active.runId,null);
  assert.equal(evaluated.latestRun.mode,'deterministic-fixtures');
  const body = {runId:evaluated.latestRun.id,candidateIndex:0};
  const promoted = await (await request('promote',{body})).json();
  assert.equal(promoted.active.runId,body.runId);
  const bob = {user:'bob',token:'b'.repeat(64)};
  const other = await (await request('status',bob)).json();
  assert.equal(other.dataset.records,1);
  assert.equal(other.active.runId,null);
  assert.equal(other.latestRun,null);
  assert.equal((await request('promote',{...bob,body})).status,409);
  const rolledBack = await (await request('rollback',{body:{}})).json();
  assert.equal(rolledBack.active.runId,null);
});

test('promoted stored observations only enter local chat prompts',async()=>{
  const {createChat} = require('../market-chat.cjs');
  let localCalls=0,backupCalls=0;
  const retrieved=[];
  const chat = createChat({
    localAI:{status:async()=>({ready:true,model:'fixture'}),generate:async(session,prompt,{sources})=>{
      localCalls++;
      assert.equal(session.temperature,0);
      assert.match(prompt,/stored fixture marker/);
      assert.equal(sources[0].url,'https://exchange.example/archive');
      throw new Error('Simulated local model failure');
    }},
    directory:{lookup:()=>null},indices:async()=>({indices:[]}),headlines:async()=>({items:[]}),
    evidenceLearning:()=>({
      status:async()=>({active:{runId:'activated',settings:{limit:2,contextChars:2000,promptFormat:'compact',temperature:0}}}),
      retrieve:async options=>{
        retrieved.push(options.instrument);
        assert.equal(options.maxAgeDays,3);
        assert.ok(['INDEX:NIFTY','INDEX:BANKNIFTY'].includes(options.instrument));
        return [{...observation,instrument:options.instrument,id:'fixture-id',url:'https://exchange.example/archive',content:'stored fixture marker'}];
      }
    }),
    backup:async({prompt,sources})=>{
      backupCalls++;
      assert.doesNotMatch(prompt,/stored fixture marker|fixture-id/);
      assert.deepEqual(sources,[]);
      return {blocks:[{text:'NIFTY | No observation',citations:[]}]};
    }
  });
  const input={question:'Where is NIFTY trading?',geminiKey:'only-a-test-key-value-never-save'};
  assert.equal((await chat(input)).provider,'gemini');
  assert.equal((await chat({...input,providerMode:'gemini'})).provider,'gemini');
  assert.equal((await chat({...input,question:'Where is Nifty Bank trading?'})).provider,'gemini');
  assert.deepEqual(retrieved,['INDEX:NIFTY','INDEX:BANKNIFTY']);
  assert.equal(localCalls,2);
  assert.equal(backupCalls,3);
});

test('Indian observation dates use the exchange day without leaking later revisions',async t=>{
  const {learning}=fixture(t);
  await learning.ingest([{...observation,fetchedAt:'2026-02-09T19:00:00Z'}]);
  const read=asOf=>learning.retrieve({instrument:observation.instrument,asOf});
  assert.equal((await read('2026-02-09')).length,0);
  assert.equal((await read('2026-02-10')).length,1);
  assert.equal((await read('2026-02-09T18:59:59Z')).length,0);
});
