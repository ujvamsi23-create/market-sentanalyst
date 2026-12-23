'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fork, spawn, spawnSync} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');
const {setTimeout: sleep} = require('node:timers/promises');
const {privateDirectory,busy,cacheFor,cachedVersion,git} = require('./release.cjs');

const repo = path.resolve(__dirname, '..');
const windows = process.platform === 'win32';
const task = 'com.parallax.market-desk';
const state = windows ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'ParallaxMarketDesk', 'startup') :
  path.join(os.homedir(), 'Library', 'Application Support', 'ParallaxMarketDesk', 'startup');
const configFile = path.join(state, 'config.json');
const vbsFile = path.join(state, 'start.vbs');
const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${task}.plist`);
const launchDomain = windows ? null : `gui/${process.getuid()}`;
const logFile = path.join(state, 'startup.log');
const statusFile = path.join(state, 'status.json');

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function command(file, args, extraEnv = {}) {
  return spawnSync(file, args, {windowsHide: true, encoding: 'utf8', timeout: 20000,
    env: {...process.env, ...extraEnv}});
}

function checked(result) {
  if (result.status !== 0 || result.error) throw Error(result.stderr?.trim() || result.error?.message || 'Startup registration command failed.');
  return result.stdout.trim();
}

function configuration(args, previous = {}) {
  const config = {mode: previous?.mode || 'auto', private: previous?.private || privateDirectory(),
    port: previous?.port ?? process.env.DESK_PORT ?? '5173', path: process.env.PATH};
  for (const key of ['DESK_PYTHON', 'DESK_MONGOD']) if (process.env[key]) config[key] = process.env[key];
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (['--native-mongo', '--mongo', '--offline'].includes(flag)) config.mode = flag;
    else if (flag === '--private' && args[index + 1]) config.private = path.resolve(args[++index]);
    else if (flag === '--port' && args[index + 1]) config.port = args[++index];
    else throw Error(`Invalid startup option: ${flag}`);
  }
  if (!/^\d+$/.test(config.port) || Number(config.port) > 65535) throw Error('Startup port must be from 0 to 65535.');
  return config;
}

function atomic(file, contents) {
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, contents, {mode: 0o600});
  fs.renameSync(temporary, file);
}

function windowsEntry() {
  const quote = value => `"${value.replace(/"/g, '""')}"`;
  const entry = [process.execPath, __filename, 'run'].map(value => `"${value}"`).join(' ');
  // UTF-16 keeps paths with non-ASCII characters readable by Windows Script Host.
  atomic(vbsFile, Buffer.from(`\uFEFFSet launcher = CreateObject("WScript.Shell")\r\nlauncher.Run ${quote(entry)}, 0, True\r\n`, 'utf16le'));
}

function macEntry() {
  const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  fs.mkdirSync(path.dirname(plist), {recursive: true});
  atomic(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${task}</string>
<key>ProgramArguments</key><array>${[process.execPath, __filename, 'run'].map(value => `<string>${escape(value)}</string>`).join('')}</array>
<key>WorkingDirectory</key><string>${escape(repo)}</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
</dict></plist>\n`);
}

function registration(action) {
  if (windows) return checked(command('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'startup-task.ps1'), action],
    {PARALLAX_REPO: repo, PARALLAX_VBS: vbsFile}));
  const loaded = () => command('launchctl', ['print', `${launchDomain}/${task}`]).status === 0;
  if (action === 'status') return fs.existsSync(plist) ? (loaded() ? 'Registered, loaded' : 'Registered') : 'Unregistered';
  if (action === 'install' || action === 'start') {
    if (!fs.existsSync(plist)) throw Error('Install startup first.');
    if (!loaded()) return checked(command('launchctl', ['bootstrap', launchDomain, plist]));
    return action === 'start' ? checked(command('launchctl', ['kickstart', `${launchDomain}/${task}`])) : '';
  }
  if (loaded()) checked(command('launchctl', ['bootout', `${launchDomain}/${task}`]));
  fs.rmSync(plist, {force: true});
  return '';
}

async function health(privatePath) {
  const running = read(path.join(privatePath, 'running.json'));
  if (!Number.isInteger(running?.port) || running.port < 1 || running.port > 65535 || !Number.isInteger(running.pid) || running.pid <= 0) return null;
  try { process.kill(running.pid, 0); } catch { return null; }
  try {
    const result = await fetch(`http://127.0.0.1:${running.port}/health`, {signal: AbortSignal.timeout(2500)});
    const data = await result.json();
    return {running, revision: data.revision || running.revision, healthy: result.ok && data.database === running.database &&
      ['identity', 'notebook', 'scorer', 'feeds'].every(name => data.services?.[name] === true)};
  } catch { return {running, healthy: false}; }
}

function retryDelay(failures) {
  return 15000 * 2 ** Math.min(failures, 4);
}

function launchMode(config) {
  return config.mode==='auto'?(read(path.join(config.private,'running.json'))?.database==='mongo'?'--mongo':'--offline'):config.mode;
}

function verifiedSupervisor(canonical, config) {
  const cache=cacheFor(canonical,config.private);
  const candidate=cachedVersion(cache,launchMode(config)==='--offline'?'sqlite':'mongo');
  if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate?.sha))return null;
  const base=git(canonical,['rev-parse','HEAD^{commit}']);
  if(candidate.sha===base)return null;
  git(canonical,['merge-base','--is-ancestor',base,candidate.sha]);
  const directory=fs.realpathSync(candidate.dir);
  if(path.dirname(directory)!==fs.realpathSync(cache)||
    git(directory,['rev-parse','HEAD^{commit}'])!==candidate.sha||
    git(directory,['status','--porcelain','--untracked-files=all','--','tools']))return null;
  const file=path.join(directory,'tools','startup.cjs');
  if(!fs.existsSync(file)||fs.realpathSync(file)!==file)return null;
  return {file,revision:candidate.sha};
}

function runSupervisor() {
  const config=read(configFile);
  if(!config)return;
  try{
    const candidate=verifiedSupervisor(repo,config);
    if(candidate){
      const next=require(candidate.file);
      if(next.supervisorProtocol===1){
        fs.appendFileSync(logFile,`${new Date().toISOString()} Using verified supervisor ${candidate.revision.slice(0,12)}.\n`,{mode:0o600});
        return next.supervise({config,canonical:repo});
      }
    }
  }catch(error){fs.appendFileSync(logFile,`${new Date().toISOString()} Retaining canonical supervisor: ${error.message}\n`,{mode:0o600});}
  return supervise({config,canonical:repo});
}

function eligibleUpdate(child, ownedPid, check, candidate) {
  return Boolean(child?.connected && check?.healthy && ownedPid === check.running.pid &&
    check.revision && candidate && candidate !== check.revision);
}

function requestUpdate(child, id, timeout=3500) {
  return new Promise(resolve=>{
    let settled=false;
    function finish(ready) {
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      child.off('message',respond);
      child.off('disconnect',disconnect);
      if(!ready&&child.connected)child.send({type:'cancel-update',id},()=>{});
      resolve(ready);
    }
    function respond(message) {
      if(message?.type==='update-readiness'&&message.id===id)finish(message.ready===true);
    }
    const disconnect=()=>finish(false);
    const timer=setTimeout(disconnect,timeout);
    child.on('message',respond);
    child.once('disconnect',disconnect);
    child.send({type:'prepare-update',id},error=>{if(error)finish(false);});
  });
}

async function supervise({config=read(configFile),canonical=repo}={}) {
  if (!config) return;
  const log = new DatabaseSync(path.join(state, 'supervisor.sqlite'));
  try { log.exec('BEGIN IMMEDIATE'); } catch (error) { log.close(); if (busy(error)) return; throw error; }
  let startupAt=Date.now();
  let child, failures = 0, unhealthy = 0, stop = false, gatewayPid, checkingRelease = false, recovering = false;
  let candidate, launchTested = false, updateId = 0, updateInProgress = false;
  let releaseIssue;
  let nextReleaseCheck = Date.now() + 600_000;
  let nextActivation = 0;
  const shutdown = () => { stop = true; if (child?.connected) child.disconnect(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  function report(message) {
    if (!child && fs.existsSync(logFile) && fs.statSync(logFile).size > 262144) fs.renameSync(logFile, `${logFile}.previous`);
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`, {mode: 0o600});
  }
  function status(phase, detail, retryAt) {
    try { atomic(statusFile,JSON.stringify({pid:process.pid,phase,detail,retryAt,updated:Date.now()})); }
    catch(error){report(`Could not write launcher status: ${error.message}`);}
  }
  async function wait(milliseconds) {
    const deadline = Date.now() + milliseconds;
    while (!stop && fs.existsSync(configFile) && Date.now() < deadline) await sleep(Math.min(2000, deadline - Date.now()));
  }
  function background(file, args, env, done) {
    const output = fs.openSync(logFile, 'a', 0o600);
    try {
      const childProcess = spawn(process.execPath, [path.join(__dirname, file), ...args], {cwd: canonical, windowsHide: true, env, stdio: ['ignore', output, output]});
      childProcess.once('close', done);
      childProcess.once('error', error => report(`Unable to start ${file}: ${error.message}`));
    } finally { fs.closeSync(output); }
  }
  function checkRelease(mode, env) {
    const output=fs.openSync(logFile,'a',0o600);
    try {
      const checker=fork(path.join(__dirname,'release.cjs'),[mode,'--check'],{cwd:canonical,windowsHide:true,env,stdio:['ignore',output,output,'ipc']});
      checker.on('message',message=>{
        if(message?.type!=='selected-release')return;
        candidate=message.revision;
        releaseIssue=message.issue;
      });
      checker.once('error',error=>report(`Release check failed: ${error.message}`));
      checker.once('close',code=>{
        checkingRelease=false;
        if(code!==0)releaseIssue='interrupted';
        nextReleaseCheck=Date.now()+(code===0?30*60_000:60_000);
      });
    } finally {fs.closeSync(output);}
  }
  const env = {...process.env, PATH: config.path || process.env.PATH, DESK_PRIVATE: config.private, DESK_PORT: config.port,
    DESK_MANAGED:'1',DESK_CANONICAL_REPO:canonical,GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never', PIP_NO_INPUT: '1', NODE_NO_WARNINGS: '1'};
  for (const key of ['DESK_PYTHON', 'DESK_MONGOD']) if (config[key]) env[key] = config[key];
  try {
    while (!stop && fs.existsSync(configFile)) {
      const check = await health(config.private);
      const mode=launchMode(config);
      if (!recovering) {
        recovering = true;
        background('recovery.cjs', ['run'], env, () => { recovering = false; });
      }
      if (check?.healthy) {
        failures = 0;
        unhealthy = 0;
        const updateStatus={fetch:'The source could not be refreshed. The last tested release is available.',
          verification:'An update did not pass verification. The last tested release remains available.',
          interrupted:'The release check was interrupted and will retry.'};
        status('ready',checkingRelease?'Checking for a tested release.':candidate&&candidate!==check.revision?'A tested update is waiting for an idle window.':updateStatus[releaseIssue]||'Gateway ready.');
        if (!checkingRelease && Date.now() >= nextReleaseCheck) {
          checkingRelease = true;
          checkRelease(mode,env);
        }
        if(!updateInProgress&&Date.now()>=nextActivation&&eligibleUpdate(child,gatewayPid,check,candidate)){
          nextActivation=Date.now()+60000;
          if(await requestUpdate(child,++updateId)){
            updateInProgress=true;
            launchTested=true;
            status('updating','Activating the tested release during an idle window.');
            if(child?.connected)child.disconnect();
          }
        }
        await wait(updateInProgress?1000:15000);
        continue;
      }
      if (child) {
        status(updateInProgress?'updating':'starting',updateInProgress?'Waiting for the idle gateway to stop.':'Waiting for the gateway and service workers.');
        if (gatewayPid && Date.now()-startupAt>480000 && ++unhealthy === 5) {
          report('Gateway health checks failed repeatedly. Restarting the supervised launch.');
          if (child.connected) child.disconnect();
        }
        await wait(15000);
        continue;
      }
      if (check) { status('waiting','Another gateway is using this private data directory.');await wait(15000); continue; }
      updateInProgress=false;
      const started = Date.now();startupAt=started;
      const output = fs.openSync(logFile, 'a', 0o600);
      try { child = fork(path.join(__dirname, 'release.cjs'), launchTested?[mode,'--launch-tested']:[mode], {cwd: canonical, windowsHide: true, env, stdio: ['ignore', output, output, 'ipc']}); }
      finally { fs.closeSync(output); }
      launchTested=false;
      child.on('message', message => { if(message.type==='gateway-started')gatewayPid=message.gatewayPid; });
      const completed = new Promise(resolve => {
        child.once('exit', resolve);
        child.once('error', () => resolve(null));
      });
      completed.then(code => {
        child = null;
        gatewayPid = null;
        if (!stop) report(`Supervised launch exited (${code ?? 'interrupted'}) after ${Math.round((Date.now() - started) / 1000)} s.`);
      });
      unhealthy = 0;
      const delay=retryDelay(failures++);
      status('starting','Selecting a tested release and starting the gateway.',Date.now()+delay);
      await Promise.race([completed,wait(delay)]);
      if(!child&&!updateInProgress){
        status('retrying','Gateway exited before becoming ready. Retrying automatically.',Date.now()+delay);
        await wait(delay);
      }
    }
  } finally { shutdown(); log.close(); }
}

async function main([action, ...args]) {
  if (!windows && process.platform !== 'darwin') throw Error('Login startup is supported on Windows and macOS.');
  if (action === 'run') return runSupervisor();
  if (action === 'install') {
    const config = configuration(args, read(configFile));
    fs.mkdirSync(state, {recursive: true, mode: 0o700});
    if (windows) windowsEntry(); else macEntry();
    atomic(configFile, JSON.stringify(config, null, 2));
    registration('install');
    console.log('Registered Parallax Market Desk for this user’s login.');
  } else if (action === 'remove') {
    registration(action);
    fs.rmSync(configFile, {force: true});
    console.log('Removed Parallax Market Desk login startup.');
  } else if (action === 'status') {
    const config = read(configFile);
    const check = await health(config?.private || privateDirectory());
    console.log(`${registration(action)}. Gateway ${check?.healthy ? `healthy on http://127.0.0.1:${check.running.port}/${check.revision?` (${check.revision.slice(0,12)})`:''}` : 'has no healthy listener'}.`);
    const progress=read(statusFile);
    if(progress&&Date.now()-progress.updated<5*60_000)console.log(`${progress.detail}${progress.retryAt?` Next retry by ${new Date(progress.retryAt).toLocaleTimeString()}.`:''}`);
  } else if (action === 'url') {
    const config = read(configFile);
    const check = await health(config?.private || privateDirectory());
    console.log(check?.healthy ? `http://127.0.0.1:${check.running.port}/` : config?.port === '0' ? 'the URL shown by startup status' : `http://127.0.0.1:${config?.port || 5173}/`);
  } else if (action === 'start') {
    registration(action);
    console.log('Requested the registered launcher.');
  } else throw Error('Usage: node tools/startup.cjs install|status|start|remove [--offline|--native-mongo|--mongo] [--private PATH] [--port PORT]');
}

module.exports = {configuration, retryDelay, health, eligibleUpdate, requestUpdate, verifiedSupervisor, supervise, supervisorProtocol:1};
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
