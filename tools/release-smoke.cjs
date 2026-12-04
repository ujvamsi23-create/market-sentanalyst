'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fork} = require('node:child_process');
const {setTimeout: sleep} = require('node:timers/promises');

async function smoke(release, python) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-smoke-'));
  const child = fork(path.join(release, 'market-desk', 'start.cjs'), ['--offline'], {
    cwd: release, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    env: {...process.env, DESK_PRIVATE: directory, DESK_PORT: '0', DESK_PYTHON: python, DESK_REVISION: 'release-smoke'}
  });
  let stderr = '', exited = false;
  child.stderr.on('data', data => { stderr = (stderr + data).slice(-2500); });
  const done = new Promise(resolve => {
    child.once('exit', () => { exited = true; resolve(); });
    child.once('error', error => { stderr = error.message; exited = true; resolve(); });
  });
  try {
    const end = Date.now() + 45000;
    while (!exited && Date.now() < end) {
      try {
        const run = JSON.parse(fs.readFileSync(path.join(directory, 'running.json'), 'utf8'));
        const response = await fetch(`http://127.0.0.1:${run.port}/health`, {signal: AbortSignal.timeout(2000)});
        const health = await response.json();
        if (response.ok && health.database === 'sqlite' && health.revision === 'release-smoke' &&
            ['identity', 'notebook', 'feeds', 'scorer'].every(service => health.services?.[service] === true)) {
          console.log('Temporary gateway passed /health with all four workers.');
          return;
        }
      } catch {}
      await sleep(200);
    }
    throw Error(`Temporary gateway failed its health check. ${stderr.trim()}`);
  } finally {
    if (child.connected) child.disconnect();
    await Promise.race([done, sleep(2000, undefined, {ref: false})]);
    if (!exited) {
      if (process.platform === 'win32') require('node:child_process').spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {windowsHide:true, stdio:'ignore', timeout:4000});
      else child.kill('SIGTERM');
      await Promise.race([done, sleep(2000, undefined, {ref: false})]);
    }
    if (!exited) child.kill('SIGKILL');
    fs.rmSync(directory, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

module.exports = {smoke};
if (require.main === module) smoke(path.resolve(process.argv[2]), process.argv[3]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
