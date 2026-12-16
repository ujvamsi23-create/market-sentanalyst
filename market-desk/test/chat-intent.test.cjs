'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const data = require('../../tools/chat-examples.cjs');
const {classify} = require('../chat-intent.cjs');

test('classifies common Indian market questions offline', () => {
  const questions = {
    'Latest market news for India': 'news',
    'TCS share price': 'quote',
    'Show me the 200-day moving average for LT': 'technical',
    'What are the fundamentals of TCS?': 'fundamental',
    'Can you explain CAGR?': 'education',
    'What is a SIP?': 'education',
    'Calculate 15% of 7,500': 'math',
    '35 + 25': 'math',
    'What is the latest RBI repo rate?': 'macro',
    'What is the NAV of UTI Nifty 50 Index Fund?': 'fund',
    'What is the current NIFTY 50?': 'index'
  };
  for (const [question, intent] of Object.entries(questions)) {
    assert.equal(classify(question), intent, question);
  }
});

test('returns a general education intent for input without recognizable signals', () => {
  for (const input of ['', null, undefined, 123, 'hello', '🦋']) {
    assert.equal(classify(input), 'education');
  }
});

test('achieves at least 75% accuracy on questions excluded from training', () => {
  const train = new Set(Object.values(data).flatMap(({train}) => train.map(text => text.toLowerCase())));
  let correct = 0;
  let count = 0;
  for (const [label, {test: heldOut}] of Object.entries(data)) {
    for (const question of heldOut) {
      assert.equal(train.has(question.toLowerCase()), false, question);
      if (classify(question) === label) correct++;
      count++;
    }
  }
  assert.ok(correct / count >= 0.75, 'Held-out results: ' + correct + '/' + count);
});
