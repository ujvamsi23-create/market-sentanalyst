'use strict';
process.env.POWERSHELL_TELEMETRY_OPTOUT='1';
process.env.DOTNET_CLI_TELEMETRY_OPTOUT='1';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {gateway}=require('./gateway.cjs'),{worker}=require('./workers.cjs');
const {waitForWorkers}=require('./worker-readiness.cjs');
const privateDir=path.resolve(process.env.DESK_PRIVATE||path.join(process.env.LOCALAPPDATA||os.homedir(),'IndianMarketDesk'));
process.env.DESK_PRIVATE=privateDir;
const settingsPath=path.join(privateDir,'settings.json');
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));});});}
async function settings(){
 fs.mkdirSync(privateDir,{recursive:true,mode:0o700});
 if(!fs.existsSync(settingsPath)){
  const rand=()=>crypto.randomBytes(32).toString('hex');
  const initial={noteKey:rand(),root:rand(),identity:rand(),notebook:rand(),mongoPort:await freePort(),identityFormat:2};
  require('./vault.cjs').write(settingsPath,initial,true);
 }
 return require('./vault.cjs').read(settingsPath);
}
function getPort(value='5173'){
 if(!/^\d+$/.test(value)||Number(value)>65535)throw Error('DESK_PORT must be a whole number from 0 to 65535.');
 return Number(value);
}
async function main(){
 const requestedPort=getPort(process.env.DESK_PORT);
 const runFile=path.join(privateDir,'running.json');
 if(!require('./desk-lock.cjs').acquire(privateDir)){
  let info={};try{info=JSON.parse(fs.readFileSync(runFile));}catch{}
  if(info.pid&&require('./desk-lock.cjs').alive(info.pid)&&requestedPort&&info.port!==requestedPort)throw Error('The desk already runs on port '+info.port+'. Stop that instance before starting on '+requestedPort+'.');
  console.log('Desk already running, starting, or being backed up.');return;
 }
 const cfg=await settings(),mode=process.argv.includes('--offline')?'sqlite':'mongo';
 const accountKey=crypto.hkdfSync('sha256',Buffer.from(cfg.identity,'hex'),Buffer.alloc(0),Buffer.from('desk-account-records'),32);
 const authKey=Buffer.from(accountKey).toString('hex');
 if(cfg.identityFormat!==2){
  const file=path.join(privateDir,'sqlite','identity.sqlite');
  if(fs.existsSync(file)){
   const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(file);
   try{db.exec('BEGIN IMMEDIATE');const convert=db.prepare('UPDATE records SET value=? WHERE id=?');
    const cipher=require('./services.cjs').notebookCipher(Buffer.from(authKey,'hex'));
    for(const row of db.prepare('SELECT id,value FROM records').all()){
     const value=JSON.parse(row.value);if(value.iv&&value.tag&&value.data){cipher.decrypt(row.id,value);continue;}
     convert.run(JSON.stringify(cipher.encrypt(row.id,value)),row.id);
    }
    db.exec('COMMIT');
   }finally{db.close();}
  }
  cfg.identityFormat=2;require('./vault.cjs').write(settingsPath,cfg);
 }
 let stopMongo=async()=>{};
 if(mode==='mongo'){
  require.resolve('mongodb');
  const native=process.argv.includes('--native-mongo')||cfg.mongoBackend==='native';
  if(native&&cfg.mongoBackend==='docker')throw Error('This installation already uses its Docker database. Use its MongoDB launcher.');
  if(native){
   const executable=process.env.DESK_MONGOD||cfg.mongodPath||'mongod';
   stopMongo=await require('./native-mongo.cjs').startNative(privateDir,cfg,executable);
   cfg.mongodPath=executable;
  }else{
  const docker=spawnSync('docker',['compose','up','-d','--wait','--wait-timeout','90'],{cwd:__dirname,env:{...process.env,DESK_MONGO_PORT:String(cfg.mongoPort),DB_ROOT:cfg.root,IDENTITY_PASS:cfg.identity,NOTEBOOK_PASS:cfg.notebook},stdio:'inherit',windowsHide:true,timeout:150000});
  if(docker.status!==0)throw Error('MongoDB did not start. Check Docker Desktop or use the offline launcher.');
  }
  await require('./migrate.cjs').migrate(privateDir,cfg);
  cfg.mongoBackend=native?'native':'docker';require('./vault.cjs').write(settingsPath,cfg);
 }
 const base=Object.fromEntries(Object.entries(process.env).filter(([k])=>['PATH','SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PROGRAMFILES','PATHEXT','DESK_PYTHON','POWERSHELL_TELEMETRY_OPTOUT','DOTNET_CLI_TELEMETRY_OPTOUT'].includes(k.toUpperCase())));
 Object.assign(base,{DESK_PRIVATE:privateDir,DESK_DB:mode,DESK_MONGO_PORT:String(cfg.mongoPort),PYTHONIOENCODING:'utf-8',PYTHONDONTWRITEBYTECODE:'1',NODE_NO_WARNINGS:'1'});
 const services={};
 const close=()=>Object.values(services).forEach(s=>s.close());
 let stopping=false;const stop=async(exitCode=0)=>{if(stopping)return;stopping=true;close();try{await stopMongo();}finally{process.exit(exitCode);}};
 const stopOnSignal=()=>stop();
 process.on('exit',close);process.on('SIGINT',stopOnSignal);process.on('SIGTERM',stopOnSignal);
 if(process.send){
  if(!process.connected)return stop();
  process.on('disconnect',stopOnSignal);
 }
 let checks;
 try{
  for(const name of ['identity','notebook','feeds','scorer'])services[name]=worker(name,{...base,...(['identity','notebook'].includes(name)?{DESK_DB_PASSWORD:cfg[name]}:{}),...(name==='identity'?{DESK_AUTH_KEY:authKey}:{}),...(name==='notebook'?{DESK_NOTE_KEY:cfg.noteKey}:{})});
  await waitForWorkers(services);
  checks=Object.fromEntries(await Promise.all(Object.entries(services).map(async([k,s])=>[k,await s.call('health')])));
 }catch(error){
  console.error(error.message);
  return stop(1);
 }
 const learningKey=crypto.createHmac('sha256',Buffer.from(cfg.noteKey,'hex')).update('parallax/chat-learning/v1').digest();
 const app=gateway(services,mode,require('./services.cjs').notebookCipher(learningKey));
 let updateRequest;
 if(process.connected)process.on('message',async message=>{
  if(message?.type==='cancel-update'&&message.id===updateRequest){
   updateRequest=null;app.locals.cancelUpdate?.();return;
  }
  if(message?.type!=='prepare-update'||!Number.isSafeInteger(message.id))return;
  if(updateRequest!=null){
   process.send({type:'update-readiness',id:message.id,ready:false},()=>{});
   return;
  }
  updateRequest=message.id;
  let ready=false;
  try{ready=await app.locals.prepareUpdate?.()===true;}catch{}
  if(!process.connected||updateRequest!==message.id)return;
  if(!ready){updateRequest=null;app.locals.cancelUpdate?.();}
  process.send({type:'update-readiness',id:message.id,ready},()=>{});
 });
 const server=await new Promise((resolve,reject)=>{
  const listener=app.listen(requestedPort,'127.0.0.1',()=>resolve(listener));
  listener.once('error',err=>reject(err.code==='EADDRINUSE'?Error('Local port '+requestedPort+' is already in use. Close the other listener or set DESK_PORT to another port.'):err));
 });
 const port=server.address().port,url='http://127.0.0.1:'+port+'/';
 fs.writeFileSync(runFile,JSON.stringify({url,port,pid:process.pid,database:mode,revision:process.env.DESK_REVISION||null,started:new Date().toISOString(),checks},null,2),{mode:0o600});
 console.log('Indian Market Desk is listening at '+url+'\nDatabase: '+mode+'\nServices: '+Object.keys(checks).join(', ')+'\nPrivate data: '+privateDir);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exit(1);});
module.exports={settings,getPort};
