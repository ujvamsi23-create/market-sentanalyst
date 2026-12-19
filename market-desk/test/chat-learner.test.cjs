'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createLearner} = require('../chat-learner.cjs');
const {classify} = require('../chat-intent.cjs');

test('Learns style preferences, entity aliases, intent weights and examples per user', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-learner-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const directory = {lookup: (kind, code) => code === 'ETERNAL' ? {name: 'Eternal Limited'} : null};
  const learner = createLearner({root: dir});

  const first = learner.observe({
    user: 'alice',
    question: 'Keep it short, Zomato means ETERNAL',
    intent: 'quote',
    resolvedSymbols: [{kind: 'stock', code: 'ETERNAL', name: 'Eternal Limited'}],
    report: {provider: 'local', model: 'parallax-research:latest', blocks: [{text: 'Price | ₹240', citations: [{title: 'NSE', url: 'https://www.nseindia.com/'}]}]},
    directory
  });
  assert.ok(first.turnId);
  assert.equal(first.stats.turnsObserved, 1);
  assert.equal(first.stats.aliasCount, 1);

  const preparedAlice = learner.prepare('alice', 'Check Zomato');
  assert.equal(preparedAlice.aliases.ZOMATO.code, 'ETERNAL');
  assert.ok(preparedAlice.preferences.some(p => /concise/i.test(p)));
  assert.equal(classify('Check Zomato', preparedAlice.onlineCounts), 'quote');

  // Strict per-user isolation: bob sees none of alice's learned preferences or aliases.
  const preparedBob = learner.prepare('bob', 'Check Zomato');
  assert.equal(Object.keys(preparedBob.aliases).length, 0);
  assert.equal(preparedBob.preferences.length, 0);

  // Explicit feedback updates exemplar rating.
  const fb = learner.feedback({user: 'alice', turnId: first.turnId, rating: 'corrected', correction: 'Use bullet points'});
  assert.equal(fb.stats.correctedCount, 1);
  assert.ok(fb.preferences.some(p => /bullet/i.test(p)));
  assert.equal(fs.existsSync(path.join(dir, 'chat-training.jsonl')), false);
  assert.equal(createLearner({root:dir}).status('alice').stats.correctedCount, 1);

  // Pause and reset controls.
  const paused = learner.configure('alice', {enabled: false});
  assert.equal(paused.enabled, false);
  assert.throws(()=>learner.feedback({user:'alice',rating:'helpful',question:'secret'}),{status:409});
  const reset = learner.configure('alice', {reset: true});
  assert.equal(reset.stats.turnsObserved, 0);
  assert.equal(reset.aliases.length, 0);
  const saved=createLearner({root:dir}).status('alice');
  assert.equal(saved.enabled,false);
  assert.deepEqual(saved.exemplars,[]);
});

test('Account examples are encrypted at rest and bound to the account', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-encrypted-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const cipher=require('../services.cjs').notebookCipher(require('node:crypto').randomBytes(32));
  const learner=createLearner({root,cipher});
  learner.feedback({user:'alice',question:'private text',answer:'private reply',rating:'helpful'});
  const dir=path.join(root,'chat-learning'),file=path.join(dir,fs.readdirSync(dir)[0]);
  const saved=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(saved,/private text|private reply/);
  assert.equal(createLearner({root,cipher}).status('alice').exemplars[0].question,'private text');
  assert.throws(()=>cipher.decrypt('bob',JSON.parse(saved)));
});
