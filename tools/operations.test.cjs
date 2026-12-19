'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {EventEmitter}=require('node:events');
const {test} = require('node:test');
const {main} = require('./release.cjs');
const {configuration, retryDelay, health, eligibleUpdate, requestUpdate} = require('./startup.cjs');
const {outcome, resetTime, sessionState} = require('./recovery.cjs');
const {create,restore}=require('./backup.cjs');
const {acquire}=require('../market-desk/desk-lock.cjs');
const {smoke}=require('./model-smoke.cjs');

test('Release check selects the configured database and exits before launching a gateway', () => {
  let selection;
  main({args: ['--native-mongo', '--check'], choose(value) {
    selection = value;
    return {sha: '1234567890123', dir: 'unused'};
  }, launch() { assert.fail('Check should not start the live gateway.'); }, log() {}});
  assert.equal(selection.mode, 'mongo');
  assert.equal(selection.rollback, false);
});

test('Managed update waits for proof of idle, ignores other gateways, and cancels a missing ACK',async()=>{
  class Child extends EventEmitter {
    connected=true;
    messages=[];
    send(message,done){this.messages.push(message);done();}
  }
  const child=new Child(),check={healthy:true,running:{pid:1001},revision:'old'};
  assert.equal(eligibleUpdate(child,2002,check,'new'),false);
  assert.equal(eligibleUpdate(child,1001,check,'old'),false);
  assert.equal(eligibleUpdate(child,1001,null,'new'),false);
  assert.equal(eligibleUpdate(child,1001,check,'new'),true);
  const busy=requestUpdate(child,101);
  child.emit('message',{type:'update-readiness',id:101,ready:false});
  assert.equal(await busy,false);
  assert.deepEqual(child.messages.at(-1),{type:'cancel-update',id:101});
  const timeout=requestUpdate(child,102,10);
  child.emit('message',{type:'update-readiness',id:101,ready:true});
  assert.equal(await timeout,false);
  assert.deepEqual(child.messages.at(-1),{type:'cancel-update',id:102});
  const idle=requestUpdate(child,103);
  child.emit('message',{type:'update-readiness',id:103,ready:true});
  assert.equal(await idle,true);
  assert.deepEqual(child.messages.at(-1),{type:'prepare-update',id:103});
});

test('Local inference smoke detects the native runner failure after model installation',async()=>{
  await assert.rejects(smoke('parallax-research',{request:async()=>({ok:false,json:async()=>({error:'runner process has terminated'})})}),/runner process has terminated/);
  await assert.rejects(smoke('parallax-research',{request:async()=>({ok:true,json:async()=>({done:true,message:{content:''}})})}),/generated text/);
  await smoke('parallax-research:latest',{request:async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(JSON.parse(options.body).model,'parallax-research:latest');
    assert.ok(options.signal);
    return {ok:true,json:async()=>({done:true,message:{content:'OK'}})};
  }});
  await smoke('qwen3.5:9b',{request:async(url,options)=>{
    assert.equal(JSON.parse(options.body).model,'qwen3.5:9b');
    return {ok:true,json:async()=>({done:true,message:{content:'OK'}})};
  }});
});

test('Backup requires a stopped Desk, checks integrity and restores only to a fresh path',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'desk-backup-test-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:100}));
  const source=path.join(temp,'source'),backup=path.join(temp,'backup'),restored=path.join(temp,'restored');
  fs.mkdirSync(path.join(source,'sqlite'),{recursive:true});
  fs.writeFileSync(path.join(source,'settings.json'),'{}');
  fs.writeFileSync(path.join(source,'sqlite','notebook.sqlite'),'fixture');
  fs.writeFileSync(path.join(source,'running.json'),'{}');
  const release=acquire(source);
  try{
    assert.equal(acquire(source),null);
    await assert.rejects(create(source,backup),/Stop the Desk/);
  }finally{release();}
  await create(source,backup);
  assert.equal(fs.existsSync(path.join(backup,'running.json')),false);
  assert.equal(fs.existsSync(path.join(backup,'desk.lock')),false);
  const destination=restore(backup,restored);
  assert.equal(destination,fs.realpathSync(restored));
  assert.equal(fs.readFileSync(path.join(restored,'sqlite','notebook.sqlite'),'utf8'),'fixture');
  assert.throws(()=>restore(backup,restored),{code:'EEXIST'});
  fs.writeFileSync(path.join(backup,'sqlite','notebook.sqlite'),'wrong');
  assert.throws(()=>restore(backup,path.join(temp,'tampered')),/integrity/);
  assert.equal(fs.existsSync(path.join(temp,'tampered')),false);
});

test('Startup preserves an existing database and port and caps server retry delays', async () => {
  const previous = {private: os.tmpdir(), mode: '--native-mongo', port: '8142'};
  assert.deepEqual(configuration([], previous).private, previous.private);
  assert.equal(configuration([], previous).mode, '--native-mongo');
  assert.equal(configuration([], previous).port, '8142');
  assert.equal(configuration(['--offline', '--port', '1234'], previous).mode, '--offline');
  assert.throws(() => configuration(['--port', '65536'], previous), /port/);
  assert.deepEqual([0, 1, 4, 9].map(retryDelay), [15000, 30000, 240000, 240000]);
  assert.equal(await health(path.join(os.tmpdir(), 'no-test-desk-here')), null);
});

test('Recovery honors provider resets, retries only recoverable failures and skips completed turns', () => {
  const now = Date.parse('2026-12-04T05:00:00Z');
  const reset = Date.parse('2026-12-04T05:15:00Z');
  assert.equal(resetTime(`{"resets_at":${reset / 1000}}`, now), reset);
  assert.equal(resetTime('Rate limit. Retry-After: 90', now), now + 90000);
  assert.equal(resetTime('Try again at 2026-12-04T05:15:00Z', now), reset);
  assert.equal(outcome({detail: `Usage limit. Try again at 2026-12-04T05:15:00Z`, code: 1}, now, 1).due, reset);
  assert.equal(outcome({detail: 'connection reset', code: 1}, now, 1).due, now + 120000);
  assert.equal(outcome({detail: 'connection reset', code: 1, startedCommand: true}, now, 1).status, 'held');
  assert.equal(outcome({detail: 'request failed: 503', code: 1}, now, 5).status, 'held');
  assert.equal(outcome({detail: 'sign in required', code: 1}, now, 1).status, 'held');
  assert.equal(outcome({detail: '', code: 0, completed: true}, now, 1).status, 'completed');
});

test('Recovery detects recorded active turns and intervening session writes', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-recovery-test-'));
  t.after(() => fs.rmSync(directory, {force: true, recursive: true}));
  const file = path.join(directory, 'test.jsonl');
  fs.writeFileSync(file, '{"type":"event_msg","payload":{"type":"task_started"}}\n');
  const active = sessionState(file);
  assert.equal(active.marker, 'task_started');
  fs.appendFileSync(file, '{"type":"event_msg","payload":{"type":"task_complete"}}\n');
  const terminal = sessionState(file);
  assert.equal(terminal.marker, 'task_complete');
  assert.notEqual(terminal.stamp, active.stamp);
});

test('Self-training builds a Modelfile with bundled examples only, excluding private chat', async t => {
  const {runSelfTrain} = require('./self-train.cjs');
  const {createLearner} = require('../market-desk/chat-learner.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-self-train-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const learner = createLearner({root: dir});
  learner.feedback({user: 'alice', question: 'Check INFY', answer: 'INFY closed at ₹1,520.', rating: 'helpful'});
  const result = await runSelfTrain({privateDir: dir, applyOllama: false});
  assert.equal(result.ok, true);
  assert.equal(result.exemplarsUsed, require('./self-train.cjs').domainExamples.length);
  const text = fs.readFileSync(result.modelfilePath, 'utf8');
  assert.match(text, /FROM qwen3\.5:4b/);
  assert.doesNotMatch(text, /Check INFY/);
});
