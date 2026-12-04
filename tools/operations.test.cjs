'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {main} = require('./release.cjs');
const {configuration, retryDelay, health} = require('./startup.cjs');
const {outcome, resetTime, sessionState} = require('./recovery.cjs');

test('Release check selects the configured database and exits before launching a gateway', () => {
  let selection;
  main({args: ['--native-mongo', '--check'], choose(value) {
    selection = value;
    return {sha: '1234567890123', dir: 'unused'};
  }, launch() { assert.fail('Check should not start the live gateway.'); }, log() {}});
  assert.equal(selection.mode, 'mongo');
  assert.equal(selection.rollback, false);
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
