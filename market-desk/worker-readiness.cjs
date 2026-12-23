'use strict';

const { performance } = require('node:perf_hooks');
const { setTimeout: sleep } = require('node:timers/promises');

async function waitForWorkers(services, {
 timeoutMs = 120_000,
 now = () => performance.now(),
 wait = sleep,
} = {}) {
 const deadline = now() + timeoutMs;
 const entries = Object.entries(services);
 while (true) {
  const pending = entries.filter(([, service]) => !service.ready()).map(([name]) => name);
  if (!pending.length) return;
  const remaining = deadline - now();
  if (remaining <= 0) {
   throw Error(`Services did not become ready within ${timeoutMs / 1000}s: ${pending.join(', ')}. Check the startup log for these services and retry.`);
  }
  await wait(Math.min(100, remaining));
 }
}

module.exports = { waitForWorkers };
