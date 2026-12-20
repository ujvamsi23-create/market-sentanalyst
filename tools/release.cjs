'use strict';
process.env.POWERSHELL_TELEMETRY_OPTOUT='1';
process.env.DOTNET_CLI_TELEMETRY_OPTOUT='1';
process.env.PIP_NO_INPUT='1';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {fork,spawnSync} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');
const root = path.resolve(__dirname, '..');

function command(file, args, cwd, options = {}) {
  const result = spawnSync(file, args, {cwd, encoding:'utf8', windowsHide:true, timeout:120000, ...options});
  if (result.error || result.status !== 0) {
    const detail = (result.stderr || '').trim().split('\n').slice(-2).join(' ');
    throw Error(path.basename(file)+' failed. '+(detail || result.error?.message || 'See the preceding output.'));
  }
  return (result.stdout || '').trim();
}
const git = (repo, args) => command('git', args, repo, {timeout:25000, env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}});
const busy = error => [5, 6].includes(Number(error.errcode) & 255);
const usable = entry => !!(entry && fs.existsSync(path.join(entry.dir, 'market-desk', 'start.cjs')));
function savedVersion(db, mode) {
  const row = db.prepare('SELECT state FROM versions WHERE mode=?').get(mode);
  return row ? JSON.parse(row.state) : {};
}
function cacheFor(repo,local) {
  return path.join(local,'releases',crypto.createHash('sha256').update(fs.realpathSync(repo)).digest('hex').slice(0,12));
}
function cachedVersion(cache,mode) {
  const file=path.join(cache,'versions.sqlite');
  if(!fs.existsSync(file))return null;
  const db=new DatabaseSync(file,{readOnly:true});
  try{db.exec('PRAGMA busy_timeout=500');return savedVersion(db,mode).active||null;}
  finally{db.close();}
}
function sameDependencies(a,b){
  return ['package.json','package-lock.json'].every(file=>{
    const read=dir=>fs.existsSync(path.join(dir,file))?fs.readFileSync(path.join(dir,file),'utf8').replace(/\r\n/g,'\n'):null;
    return read(a)===read(b);
  });
}
function pythonFor(release){
  return path.join(release,'market-desk','.venv',process.platform==='win32'?'Scripts':'bin',process.platform==='win32'?'python.exe':'python');
}
function prepare(release, source, mode, previous){
  const desk=path.join(release,'market-desk');
  const donor=[previous,source].filter(Boolean).map(p=>path.join(p,'market-desk')).find(dir=>
    sameDependencies(desk,dir) && ['express',...(mode==='mongo'?['mongodb']:[])].every(pkg=>fs.existsSync(path.join(dir,'node_modules',pkg,'package.json'))));
  if(donor){
    fs.cpSync(path.join(donor,'node_modules'),path.join(desk,'node_modules'),{recursive:true});
  }else{
    const action=fs.existsSync(path.join(desk,'package-lock.json'))?'ci':'install';
    const args=[action,'--ignore-scripts','--no-fund','--no-audit','--fetch-retries=1','--fetch-timeout=20000'];
    if(process.platform==='win32')command(process.env.ComSpec||'cmd.exe',['/d','/c','npm.cmd',...args],desk,{stdio:'inherit',timeout:180000});
    else command('npm',args,desk,{stdio:'inherit',timeout:180000});
  }
  command(process.env.DESK_PYTHON||process.env.PYTHON||(process.platform==='win32'?'python':'python3'),
    ['-m','venv','--system-site-packages',path.join(desk,'.venv')],desk,{stdio:'inherit'});
  const python=pythonFor(release);
  command(python,['-m','pip','install','--disable-pip-version-check','--retries','0','--timeout','15','-r',path.join(release,'stock-research','requirements.txt')],desk,{stdio:'inherit'});
  const {DESK_PRIVATE: _unusedPrivate, ...baseEnv} = process.env;
  const env = {...baseEnv, DESK_PYTHON: python, PYTHONDONTWRITEBYTECODE: '1'};
  const suite=fs.readdirSync(path.join(desk,'test')).filter(name=>name.endsWith('.test.cjs')).sort();
  command(process.execPath,['--test',...suite.map(name=>path.join(desk,'test',name))],release,{stdio:'inherit',env});
  command(python,['-m','unittest','-q','test_server'],path.join(release,'stock-research'),{stdio:'inherit',env});
  if(fs.readdirSync(path.join(desk,'test')).some(name=>/^test_.*\.py$/.test(name)))
    command(python,['-m','unittest','discover','-q','-s',path.join(desk,'test'),'-p','test_*.py'],desk,{stdio:'inherit',env});
  command(process.execPath,['test_ui.cjs'],path.join(release,'stock-research'),{stdio:'inherit',env});
  command(process.execPath,['tests.cjs'],path.join(release,'stock-research'),{stdio:'inherit',env});
  command(process.execPath,[path.join(__dirname,'release-smoke.cjs'),release,python],release,{stdio:'inherit',env,timeout:65000});
}
function select({repo,cache,mode,rollback=false,testedOnly=false,checkOnly=false,verify=prepare,log=console.log,onIssue=()=>{}}){
  fs.mkdirSync(cache,{recursive:true});
  const db=new DatabaseSync(path.join(cache,'versions.sqlite'));
  try{
    db.exec('PRAGMA busy_timeout=5000');
    if(testedOnly){
      const current=savedVersion(db,mode).active;
      if(!usable(current))throw Error('There is no tested version available to launch.');
      return current;
    }
    try{db.exec('CREATE TABLE IF NOT EXISTS versions(mode TEXT PRIMARY KEY, state TEXT NOT NULL); BEGIN IMMEDIATE');}
    catch(error){
      if(!busy(error))throw error;
      if(!rollback&&!checkOnly){
        const current=savedVersion(db,mode).active;
        if(usable(current)){log('Release verification is in progress. Launching the last tested version.');return current;}
      }
      throw Error('Release verification is already in progress. Retry shortly.',{cause:error});
    }
    const s=savedVersion(db,mode);
    const save=()=>db.prepare('INSERT OR REPLACE INTO versions VALUES(?,?)').run(mode,JSON.stringify(s));
    if(rollback){
      if(!usable(s.previous))throw Error('This device has no previous tested version.');
      s.blocked=s.active.sha;s.active=s.previous;s.previous=null;save();db.exec('COMMIT');return s.active;
    }
    const head=git(repo,['rev-parse','--verify','HEAD^{commit}']);
    let target=head;
    try{
      if(git(repo,['status','--porcelain','--untracked-files=no']))throw Error('The source checkout has local edits.');
      git(repo,['-c','credential.helper=','fetch','--quiet','--no-tags','origin','refs/heads/main:refs/desk/available']);
      target=git(repo,['rev-parse','refs/desk/available^{commit}']);
      try {
        git(repo,['merge-base','--is-ancestor',head,target]);
        if(s.active)git(repo,['merge-base','--is-ancestor',s.active.sha,target]);
      } catch {
        git(repo,['merge-base','--is-ancestor',target,head]);
        if(s.active)git(repo,['merge-base','--is-ancestor',s.active.sha,head]);
        target=head;
      }
    }catch(e){onIssue('fetch');log('Using the last local version. '+e.message);target=usable(s.active)?s.active.sha:head;}
    if(usable(s.active)&&(s.active.sha===target||s.blocked===target)){db.exec('COMMIT');return s.active;}
    function stage(sha){
      const dir=path.join(cache,mode+'-'+sha.slice(0,10)+'-'+crypto.randomBytes(3).toString('hex'));
      git(repo,['worktree','add','--quiet','--detach',dir,sha]);
      try{verify(dir,repo,mode,s.active?.dir);return {sha,dir};}
      catch(e){try{git(repo,['worktree','remove','--force',dir]);}catch{}throw e;}
    }
    let candidate;
    try{candidate=stage(target);}
    catch(e){
      onIssue('verification');
      log('Release checks failed. '+e.message);
      if(usable(s.active)){db.exec('COMMIT');return s.active;}
      if(target===head)throw e;
      candidate=stage(head);
    }
    s.previous=usable(s.active)?s.active:null;s.active=candidate;s.blocked=null;save();db.exec('COMMIT');
    return candidate;
  }finally{db.close();}
}
function privateDirectory(){
  if(process.env.DESK_PRIVATE)return path.resolve(process.env.DESK_PRIVATE);
  if(process.platform==='win32'&&fs.existsSync('C:/workspace/IndianMarketDesk-private/settings.json'))return 'C:/workspace/IndianMarketDesk-private';
  return path.join(process.env.LOCALAPPDATA||os.homedir(),'IndianMarketDesk');
}
function main({args=process.argv.slice(2),choose=select,launch=fork,log=console.log,repo=process.env.DESK_CANONICAL_REPO||root}={}){
  const mode=args.includes('--mongo')||args.includes('--native-mongo')?'mongo':'sqlite';
  const local=privateDirectory();
  const cache=cacheFor(repo,local);
  let issue;
  const release=choose({repo,cache,mode,rollback:args.includes('--rollback'),testedOnly:args.includes('--launch-tested'),checkOnly:args.includes('--check'),onIssue:value=>{issue=value;}});
  log('Selected '+release.sha.slice(0,12)+' ('+mode+').');
  if(args.includes('--check')){
    if(process.connected)process.send({type:'selected-release',revision:release.sha,issue},()=>{if(process.connected)process.disconnect();});
    return;
  }
  const file=path.join(release.dir,'market-desk','start.cjs');
  const child=launch(file,mode==='sqlite'?['--offline']:args.includes('--native-mongo')?['--native-mongo']:[],{
    stdio:['ignore','inherit','inherit','ipc'],env:{...process.env,DESK_PRIVATE:local,DESK_PYTHON:pythonFor(release.dir),DESK_REVISION:release.sha}});
  if(process.connected){
    process.send({type:'gateway-started',gatewayPid:child.pid,revision:release.sha});
    process.on('message',message=>{if(child.connected&&['prepare-update','cancel-update'].includes(message?.type))child.send(message,()=>{});});
    child.on('message',message=>{if(process.connected&&message?.type==='update-readiness')process.send(message,()=>{});});
  }
  const stop=()=>{if(child.connected)child.disconnect();};
  if(process.send){
    if(process.connected)process.on('disconnect',stop);
    else stop();
  }
  process.on('SIGTERM',stop);
  process.on('SIGINT',stop);
  child.once('error',error=>{console.error(error.message);process.exitCode=1;});
  child.once('exit',(status)=>{process.exitCode=status??1;if(process.connected)process.disconnect();});
}
module.exports={main,select,prepare,privateDirectory,busy,cacheFor,cachedVersion,git};
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
