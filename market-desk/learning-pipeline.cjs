'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {DatabaseSync} = require('node:sqlite');
const {createHash} = require('node:crypto');
const {solve} = require('./chat-math.cjs');
const fixtures = require('./learning-fixtures.json');

const VERSION = 1;
const MAX_CANDIDATES = 4;
const BASELINE = Object.freeze({limit:1, contextChars:2000, promptFormat:'compact', temperature:0});
const CANDIDATES = Object.freeze([
  Object.freeze({...BASELINE, limit:2}),
  Object.freeze({...BASELINE, limit:3, contextChars:4000, promptFormat:'structured'})
]);
const kinds = new Set(['quote','nav','filing','news','statistics']);
const hash = value => createHash('sha256').update(value).digest('hex');
const encode = JSON.stringify;

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value)) {
    throw new TypeError('Date must be an ISO date or timestamp with timezone');
  }
  const day = Date.parse(value.slice(0,10));
  const time = Date.parse(value);
  if (!Number.isFinite(day) || !Number.isFinite(time) || new Date(day).toISOString().slice(0,10) !== value.slice(0,10)) {
    throw new TypeError('Invalid date');
  }
  return new Date(time).toISOString();
}

function field(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new TypeError('Invalid text field');
  return value.trim();
}

function identity(value) {
  const instrument = field(value,80).toUpperCase();
  if (!/^(?:(?:NSE|BSE|NASDAQ|NYSE):[A-Z0-9][A-Z0-9.&_^-]{0,31}|AMFI:\d{5,8}|INDEX:[A-Z0-9][A-Z0-9.&_^-]{0,31})$/.test(instrument)) {
    throw new TypeError('Expected a venue-qualified symbol or AMFI scheme code');
  }
  return instrument;
}

function observation(raw, now) {
  if (!raw || raw.simulated !== false || !kinds.has(raw.kind)) throw new TypeError('Expected a non-simulated public observation');
  const provider = field(raw.provider,80);
  const instrument = identity(raw.instrument);
  const url = new URL(field(raw.url,1024));
  if (url.protocol !== 'https:' || url.username || url.password) throw new TypeError('Expected a public HTTPS source');
  url.hash = '';
  const indian = /^(NSE|BSE|AMFI|INDEX):/.test(instrument);
  const observedAt = date(indian && raw.observedAt?.length === 10 ? raw.observedAt+'T00:00:00+05:30' : raw.observedAt);
  const publishedAt = raw.publishedAt == null ? null : date(raw.publishedAt);
  const fetchedAt = date(raw.fetchedAt);
  if (observedAt > fetchedAt || publishedAt > fetchedAt || Date.parse(fetchedAt) > now) throw new TypeError('Future-dated public evidence');
  const currency = field(raw.currency,3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new TypeError('Expected a currency code');
  const content = field(raw.content,8000);
  const contentHash = hash(content);
  const record = {provider,instrument,url:url.href,kind:raw.kind,observedAt,publishedAt,currency,
    adjustmentPolicy:field(raw.adjustmentPolicy,160),usageRights:field(raw.usageRights,240),contentHash};
  return {...record,id:hash(encode(record)),fetchedAt,content,simulated:false};
}

function config(input) {
  const {limit,contextChars,promptFormat,temperature} = input;
  if (!Number.isInteger(limit) || limit < 1 || limit > 8 ||
      !Number.isInteger(contextChars) || contextChars < 256 || contextChars > 8000 ||
      !['compact','structured'].includes(promptFormat) ||
      !Number.isFinite(temperature) || temperature < 0 || temperature > 0.3) throw new TypeError('Invalid candidate configuration');
  return {limit,contextChars,promptFormat,temperature};
}

const terms = str => new Set((str || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
function select(records, {instrument,asOf,query,maxAgeDays,limit,contextChars = Infinity}) {
  const input = terms(query);
  const overlap = record => [...terms(record.content)].filter(word => input.has(word)).length;
  const revisions = new Map();
  for (const record of records) {
    if (record.instrument !== instrument || record.observedAt > asOf || record.publishedAt > asOf ||
        record.fetchedAt > asOf || record.simulated !== false ||
        (Date.parse(asOf) - Date.parse(record.observedAt)) / 86400000 > (maxAgeDays ?? Infinity)) continue;
    const key = record.kind === 'news' ? encode([record.provider,record.contentHash]) : encode([record.provider,record.url,record.kind,record.observedAt]);
    const existing = revisions.get(key);
    if (!existing || record.fetchedAt > existing.fetchedAt || (record.fetchedAt === existing.fetchedAt && record.id.localeCompare(existing.id) > 0)) {
      revisions.set(key,record);
    }
  }
  const result = [];
  let remaining = contextChars;
  const ranked = [...revisions.values()].sort((a,b) => overlap(b) - overlap(a) || b.observedAt.localeCompare(a.observedAt) || a.id.localeCompare(b.id));
  for (const record of ranked) {
    if (result.length === limit) break;
    if (record.content.length > remaining) continue;
    result.push(record);
    remaining -= record.content.length;
  }
  return result;
}

async function score(cases, settings, infer, deadline) {
  const checks = [];
  let inferenceMs = 0;
  let failures = 0;
  let peakRssBytes = process.memoryUsage().rss;
  for (const test of cases) {
    if (Date.now() >= deadline) throw new Error('Evaluation time budget exhausted');
    const result = select(test.records, {...test,...settings,asOf:date(test.asOf)});
    const ids = result.map(record => record.id);
    const calculator = test.calculation ? solve(test.calculation.query) : null;
    const excludedEvidence = (test.excluded || []).some(id => ids.includes(id));
    const evidence = test.expected.every(id => ids.includes(id)) && !excludedEvidence;
    const arithmetic = test.calculation ? (calculator?.text || '').startsWith(test.calculation.expected) : null;
    const abstention = test.abstain ? result.length === 0 : null;
    let inference = null;
    let forbiddenOutput = false;
    if (infer) {
      const started = performance.now();
      const timeout = AbortSignal.timeout(Math.min(60000, Math.max(1,deadline - Date.now())));
      try {
        const answer = await Promise.race([
          Promise.resolve().then(() => infer({question:test.query,evidence:result,calculator,settings,signal:timeout})),
          new Promise((_,reject) => timeout.addEventListener('abort',() => reject(timeout.reason),{once:true}))
        ]);
        forbiddenOutput = Boolean(answer && test.forbiddenOutput &&
          encode(answer).toLowerCase().includes(test.forbiddenOutput.toLowerCase()));
        inference = Boolean(answer && Array.isArray(answer.citations) && typeof answer.abstained === 'boolean' &&
          answer.abstained === Boolean(test.abstain) && answer.citations.every(id => ids.includes(id)) &&
          test.expected.every(id => answer.citations.includes(id)) &&
          (!test.calculation || answer.calculation === test.calculation.expected) && !forbiddenOutput);
      } catch {
        failures++;
        inference = false;
      }
      inferenceMs += performance.now() - started;
    }
    peakRssBytes = Math.max(peakRssBytes,process.memoryUsage().rss);
    checks.push({id:test.id,evidence,arithmetic,abstention,inference,excludedEvidence,forbiddenOutput,
      passed:evidence && arithmetic !== false && abstention !== false && inference !== false});
  }
  return {total:checks.length,passed:checks.filter(test => test.passed).length,checks,
    inferenceMs:infer ? Math.round(inferenceMs) : null,failures,peakEvaluatorRssBytes:peakRssBytes};
}

function eligible(baseline, candidate) {
  return candidate.passed > baseline.passed && candidate.failures <= baseline.failures &&
    baseline.checks.every((check,index) => {
      const next = candidate.checks[index];
      return (!check.passed || next.passed) && next.arithmetic !== false && next.abstention !== false &&
        !next.excludedEvidence && !next.forbiddenOutput;
    });
}

function createLearningPipeline({directory, evidenceDirectory = directory, now = Date.now} = {}) {
  if (!directory) throw new TypeError('Learning directory is required');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  fs.mkdirSync(evidenceDirectory,{recursive:true,mode:0o700});
  const filename = path.join(directory,'public-learning.sqlite');
  const evidenceFile = path.join(evidenceDirectory,'public-learning.sqlite');
  function database(work, write = false, file = filename) {
    const db = new DatabaseSync(file);
    try {
      db.exec('PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL');
      db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
      const result = work(db);
      db.exec('COMMIT');
      return result;
    } finally {
      db.close();
    }
  }
  database(db => db.exec(`
    CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, payload TEXT NOT NULL);
  `),true);
  const evidenceDatabase = (work,write) => database(work,write,evidenceFile);
  evidenceDatabase(db => db.exec(`
    CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY, instrument TEXT NOT NULL, payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS records_instrument ON records(instrument);
    CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `),true);
  const read = (db,key) => JSON.parse(db.prepare('SELECT value FROM state WHERE key=?').get(key)?.value ?? 'null');
  const write = (db,key,value) => db.prepare('INSERT OR REPLACE INTO state VALUES(?,?)').run(key,encode(value));
  const active = db => read(db,'active') || {settings:BASELINE,runId:null};
  const dataset = db => {
    const row = db.prepare('SELECT count(*) AS count FROM records').get();
    return {schemaVersion:VERSION,revision:read(db,'revision') || 0,records:row.count,fetchedAt:read(db,'fetchedAt')};
  };
  let running = false;
  const evaluationCases = cases => cases.map(test => ({...test,records:test.records.map(record => ({
    ...record,simulated:record.simulated === true,observedAt:date(record.observedAt),
    publishedAt:record.publishedAt ? date(record.publishedAt) : null,
    fetchedAt:date(record.fetchedAt),contentHash:hash(record.content)
  }))}));
  return {
    async ingest(records) {
      if (!Array.isArray(records) || records.length > 1000) throw new TypeError('Expected at most 1000 observations');
      const accepted = records.map(record => observation(record,now()));
      return evidenceDatabase(db => {
        const insert = db.prepare('INSERT OR IGNORE INTO records VALUES(?,?,?)');
        let added = 0;
        let fetchedAt = read(db,'fetchedAt');
        for (const record of accepted) {
          added += insert.run(record.id,record.instrument,encode(record)).changes;
          if (!fetchedAt || fetchedAt < record.fetchedAt) fetchedAt = record.fetchedAt;
        }
        if (added) {
          write(db,'revision',(read(db,'revision') || 0) + 1);
          write(db,'fetchedAt',fetchedAt);
        }
        return {added,dataset:dataset(db)};
      },true);
    },
    async retrieve({instrument, asOf = new Date(now()).toISOString(), query, limit, maxAgeDays}) {
      const key = identity(instrument);
      const settings = database(active).settings;
      return evidenceDatabase(db => {
        const count = limit ?? settings.limit;
        if (!Number.isInteger(count) || count < 1 || count > 20) throw new TypeError('Invalid retrieval limit');
        const rows = db.prepare('SELECT payload FROM records WHERE instrument=?').all(key);
        return select(rows.map(row => JSON.parse(row.payload)),{
          ...settings,instrument:key,asOf:date(asOf?.length===10 ? asOf+'T23:59:59.999'+(/^(NSE|BSE|AMFI|INDEX):/.test(key)?'+05:30':'Z') : asOf),query,limit:count,maxAgeDays
        });
      });
    },
    async status() {
      const evidence = evidenceDatabase(dataset);
      return database(db => ({dataset:evidence,active:active(db),previous:read(db,'previous'),
        latestRun:read(db,'latestRun'),holdoutVersion:fixtures.version,running}));
    },
    async evaluate({candidates = CANDIDATES, infer} = {}) {
      if (!Array.isArray(candidates) || candidates.length < 1 || candidates.length > MAX_CANDIDATES) throw new TypeError('Invalid candidate batch');
      const settings = candidates.map(config);
      if (infer !== undefined && typeof infer !== 'function') throw new TypeError('Invalid local inference hook');
      if (running) throw new Error('An evaluation is running');
      running = true;
      try {
        const snapshot = database(db => {
          if (infer) {
            const day = new Date(now()+19800000).toISOString().slice(0,10);
            const budget = read(db,'inferenceBudget');
            if (budget?.day === day && (!budget.leaseUntil || budget.leaseUntil>now())) throw new Error('Daily local inference budget exhausted');
            if (os.freemem() < 1024 ** 3) throw new Error('Insufficient free memory for local inference');
            write(db,'inferenceBudget',{day,leaseUntil:now()+600000});
          }
          return {active:active(db)};
        },Boolean(infer));
        snapshot.dataset = evidenceDatabase(dataset);
        const cases = evaluationCases(fixtures.holdout);
        const tuning = evaluationCases(fixtures.tuning);
        const startedAt = new Date(now()).toISOString();
        const deadline = Date.now() + (infer ? 540000 : 120000);
        const baseline = await score(cases,snapshot.active.settings,infer,deadline);
        const results = [];
        for (const candidate of settings) {
          const tuningMetrics = await score(tuning,candidate,null,deadline);
          const metrics = await score(cases,candidate,infer,deadline);
          results.push({settings:candidate,tuningMetrics,metrics,eligible:eligible(baseline,metrics)});
        }
        const run = {startedAt,holdoutVersion:fixtures.version,holdoutHash:hash(encode(fixtures.holdout)),
          mode:infer ? 'local-inference-and-fixtures':'deterministic-fixtures',...snapshot,baseline,candidates:results,
          hardware:{platform:os.platform(),arch:os.arch(),logicalCpus:os.cpus().length,totalMemoryBytes:os.totalmem()}};
        run.id = hash(encode(run));
        database(db => {
          db.prepare('INSERT OR IGNORE INTO runs VALUES(?,?)').run(run.id,encode(run));
          write(db,'latestRun',run);
          if (infer) {
            const completed = [baseline,...results.map(r=>r.metrics)].some(m=>m.failures<m.total);
            write(db,'inferenceBudget',completed ? {day:new Date(now()+19800000).toISOString().slice(0,10)} : null);
          }
        },true);
        return run;
      } finally {
        running = false;
      }
    },
    async promote(runId,candidateIndex) {
      return database(db => {
        const match = db.prepare('SELECT payload FROM runs WHERE id=?').get(runId);
        const run = match && JSON.parse(match.payload);
        const candidate = Number.isSafeInteger(candidateIndex) && run?.candidates[candidateIndex];
        const current = active(db);
        if (!candidate?.eligible || run.holdoutHash !== hash(encode(fixtures.holdout)) ||
            encode(run.active) !== encode(current) || !eligible(run.baseline,candidate.metrics)) {
          throw new Error('Candidate has no eligible improvement against the current configuration');
        }
        const next = {settings:candidate.settings,runId:run.id};
        write(db,'previous',current);
        write(db,'active',next);
        return next;
      },true);
    },
    async rollback() {
      return database(db => {
        const previous = read(db,'previous');
        if (!previous) throw new Error('No previous learning configuration');
        write(db,'active',previous);
        write(db,'previous',null);
        return previous;
      },true);
    }
  };
}

module.exports = {createLearningPipeline};
