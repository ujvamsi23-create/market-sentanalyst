'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { waitForWorkers } = require('../worker-readiness.cjs');

test('waits for a worker that takes longer than 30 seconds to start', async () => {
 let elapsed = 0;
 await waitForWorkers({
  identity: { ready: () => true },
  scorer: { ready: () => elapsed >= 45_000 },
 }, {
  now: () => elapsed,
  wait: async ms => { elapsed += ms; },
 });
 assert.equal(elapsed, 45_000);
});

test('startup timeout identifies the services that are still pending', async () => {
 let elapsed = 0;
 await assert.rejects(waitForWorkers({
  identity: { ready: () => true },
  notebook: { ready: () => elapsed >= 119_900 },
  scorer: { ready: () => false },
  feeds: { ready: () => false },
 }, {
  now: () => elapsed,
  wait: async ms => { elapsed += ms; },
 }), /within 120s: scorer, feeds\. Check the startup log/);
 assert.equal(elapsed, 120_000);
});
