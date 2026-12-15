'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');

const workspace = process.env.DESK_CANONICAL_REPO || path.resolve(__dirname, '..');
const codexHome = path.resolve(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
const directory = path.join(codexHome, 'parallax-recovery');
const database = path.join(directory, 'jobs.sqlite');
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const minute = 60_000;
const attemptLimit = 5;
const prompt = 'Resume the unfinished work already explicitly authorized in this session. Inspect the current state before acting, preserve completed work, and continue within the original scope. If it is already complete, verify that outcome and stop. If a decision or permission is needed, stop and report it. Do not deploy, publish, or send anything that was not authorized in this session.';

function locateSession(id) {
  const base = path.join(codexHome, 'sessions');
  const matches = fs.readdirSync(base, {recursive: true}).filter(file => path.basename(file).endsWith(`-${id}.jsonl`));
  if (matches.length !== 1) throw Error('The explicit UUID must identify one local Codex session.');
  const file = path.join(base, matches[0]);
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(65536);
    const count = fs.readSync(fd, head, 0, head.length, 0);
    const meta = JSON.parse(head.subarray(0, count).toString('utf8').split('\n')[0]).payload;
    if (meta?.id !== id || !['cli', 'exec'].includes(meta.source) || !meta.cwd ||
        fs.realpathSync(meta.cwd) !== fs.realpathSync(workspace)) {
      throw Error('Handoff requires a dedicated Codex CLI session started in this checkout.');
    }
  } finally { fs.closeSync(fd); }
  return file;
}

function sessionState(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const {size, mtimeMs} = fs.fstatSync(fd);
    const tail = Buffer.alloc(Math.min(size, 262144));
    fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    const lines = tail.toString('utf8').trimEnd().split('\n').reverse();
    const marker = lines.map(line => {
      try { const event = JSON.parse(line); return event.type === 'event_msg' ? event.payload?.type : null; } catch { return null; }
    }).find(type => ['task_started', 'turn_started', 'task_complete', 'turn_completed', 'turn_aborted', 'task_aborted'].includes(type));
    return {stamp: `${size}:${mtimeMs}`, marker};
  } finally { fs.closeSync(fd); }
}

function resetTime(detail, now) {
  const raw = detail.match(/(?:resets?_at|resetAt|retry_at)["']?\s*[:=]\s*["']?([\w:.+\-]+)/i)?.[1] ||
    detail.match(/(?:try again at|reset at|retry at)\s+(\d{4}-\d\d-\d\d[T ][\d:.]+(?:Z|[+-]\d\d:?\d\d))/i)?.[1];
  if (raw) {
    const time = /^\d{10,13}$/.test(raw) ? Number(raw) * (raw.length <= 10 ? 1000 : 1) : Date.parse(raw);
    if (time > now) return time;
  }
  const retry = detail.match(/retry[_-]after["']?\s*[:=]\s*["']?(\d+)(?!\d)/i)?.[1];
  if (retry && Number(retry) > 0) return now + Number(retry) * 1000;
  const local = detail.match(/(?:try again at|reset at)\s+(\d{1,2}):(\d\d)\s*(AM|PM)\b/i);
  if (local && Number(local[1]) >= 1 && Number(local[1]) <= 12 && Number(local[2]) <= 59) {
    const time = new Date(now);
    time.setHours(Number(local[1]) % 12 + (local[3].toLowerCase() === 'pm' ? 12 : 0), Number(local[2]), 0, 0);
    if (time.getTime() <= now) time.setDate(time.getDate() + 1);
    return time.getTime();
  }
  return null;
}

function outcome(result, now, attempts) {
  if (result.completed && result.code === 0) return {status: 'completed', reason: 'Codex reported a completed turn.'};
  if (result.timeout) return {status: 'held', reason: 'Attempt timed out. Inspect the session before reserving further work.'};
  if (result.startedCommand) return {status: 'held', reason: 'The incomplete turn began shell work. Inspect its effects before resuming.'};
  const limited = /usage limit|rate.limit|quota|resource_exhausted|\b429\b/i.test(result.detail);
  const offline = /offline|connection (?:closed|reset|refused|timed out)|could not resolve|network|service unavailable|overloaded|\b50[0234]\b|unexpected.*disconnect/i.test(result.detail);
  if ((limited || offline) && attempts < attemptLimit) {
    return {status: 'waiting', due: (limited && resetTime(result.detail, now)) || now + (limited ? 30 : 2 ** attempts) * minute,
      reason: limited ? 'Provider limit. Waiting to retry.' : 'Network or server unavailable. Waiting to retry.'};
  }
  return {status: 'held', reason: limited || offline ? 'Automatic attempts exhausted.' : 'Codex did not complete. Review the session and CLI access.'};
}

function runCodex(id) {
  return new Promise(resolve => {
    const args = ['exec', '--sandbox', 'workspace-write', '-c', 'approval_policy="never"',
      '-c', 'sandbox_workspace_write.writable_roots=[]', '-c', 'sandbox_workspace_write.network_access=false',
      'resume', '--json', id, '-'];
    const child = spawn('codex', args, {cwd: workspace, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']});
    let detail = '', buffer = '', completed = false, timeout = false, startedCommand = false;
    const append = message => { detail = (detail + '\n' + message).slice(-16384); };
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop().slice(-65536);
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if (event.type === 'turn.completed') completed = true;
          if (event.item?.type === 'command_execution' || event.item?.type === 'file_change' || event.item?.type === 'mcp_tool_call') startedCommand = true;
          if (['error', 'turn.failed'].includes(event.type)) append(JSON.stringify(event));
        } catch {}
      }
    });
    child.stderr.setEncoding('utf8').on('data', append);
    const timer = setTimeout(() => { timeout = true; child.kill(); }, 20 * minute);
    child.once('error', error => append(error.message));
    child.once('close', code => { clearTimeout(timer); resolve({code, detail, completed, timeout, startedCommand}); });
  });
}

function open() {
  fs.mkdirSync(directory, {recursive: true, mode: 0o700});
  const db = new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, repo TEXT NOT NULL, file TEXT NOT NULL, stamp TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL, due INTEGER NOT NULL, reason TEXT NOT NULL)');
  return db;
}

async function main([action, id, consent]) {
  if (action === 'run' && !fs.existsSync(database)) return;
  const db = open();
  try {
    if (action === 'enroll') {
      if (!uuid.test(id) || consent !== '--closed-and-reserved') throw Error('Use an explicit UUID and confirm the dedicated Codex CLI session is closed and reserved to recovery.');
      id = id.toLowerCase();
      const file = locateSession(id);
      const session = sessionState(file);
      if (!['task_complete', 'turn_completed', 'task_aborted', 'turn_aborted'].includes(session.marker)) throw Error('No terminal session event was found. Close the active session or let its turn finish before enrolling.');
      const write = db.prepare('INSERT OR IGNORE INTO jobs VALUES(?,?,?,?,?,0,?,?)').run(id, workspace, file, session.stamp, 'queued', Date.now() + minute, 'Reserved for recovery.');
      if (!write.changes) throw Error('That UUID has already been enrolled. Existing and completed jobs are preserved.');
      console.log(`Queued ${id}.`);
    } else if (action === 'status') {
      for (const job of db.prepare('SELECT id,status,attempts,due,reason FROM jobs WHERE repo=? ORDER BY due').all(workspace)) {
        console.log(`${job.id}  ${job.status}  ${job.attempts} attempt(s)${job.due ? `  next ${new Date(job.due).toISOString()}` : ''}  ${job.reason}`);
      }
    } else if (action === 'cancel') {
      if (!uuid.test(id)) throw Error('Use an explicit UUID.');
      const write = db.prepare("UPDATE jobs SET status='cancelled',due=0,reason='Cancelled by the operator.' WHERE id=? AND repo=? AND status IN ('queued','waiting','held')").run(id.toLowerCase(), workspace);
      if (!write.changes) throw Error('The job is running, already terminal, or unknown.');
    } else if (action === 'abandon') {
      if (!uuid.test(id) || consent !== '--inspected-and-closed') throw Error('Inspect the interrupted job and confirm its Codex session has stopped.');
      const write = db.prepare("UPDATE jobs SET status='cancelled',due=0,reason='Interrupted job closed by the operator.' WHERE id=? AND repo=? AND status='running'").run(id.toLowerCase(), workspace);
      if (!write.changes) throw Error('There is no interrupted running job for that UUID.');
    } else if (action === 'run') {
      const job = db.prepare("SELECT * FROM jobs WHERE repo=? AND status IN ('queued','waiting') AND due<=? ORDER BY due LIMIT 1").get(workspace, Date.now());
      if (!job) return;
      const claim = db.prepare("UPDATE jobs SET status='running', attempts=attempts+1,due=0,reason='Attempt in progress. If interrupted, inspect the session.' WHERE id=? AND status=? AND due=?").run(job.id, job.status, job.due);
      if (!claim.changes) return;
      let result;
      let stamp = job.stamp;
      try {
        if (sessionState(job.file).stamp !== stamp) throw Error('The reserved session changed outside this runner.');
        result = outcome(await runCodex(job.id), Date.now(), job.attempts + 1);
        stamp = sessionState(job.file).stamp;
      } catch {
        result = {status: 'held', reason: 'The reserved session changed or became unavailable. Inspect it before continuing.'};
      }
      db.prepare("UPDATE jobs SET status=?,due=?,reason=?,stamp=? WHERE id=? AND status='running'").run(result.status, result.due || 0, result.reason, stamp, job.id);
    } else throw Error('Usage: node tools/recovery.cjs enroll UUID --closed-and-reserved | status | run | cancel UUID | abandon UUID --inspected-and-closed');
  } finally { db.close(); }
}

module.exports = {outcome, resetTime, sessionState};
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
