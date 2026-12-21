'use strict';
const path=require('node:path'),fs=require('node:fs'),{spawn}=require('node:child_process');
const {MongoClient}=require('mongodb');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function startNative(dir,cfg,executable){
  const dbPath=path.join(dir,'mongo-data');
  fs.mkdirSync(dbPath,{recursive:true,mode:0o700});
  const url='mongodb://127.0.0.1:'+cfg.mongoPort+'/?directConnection=true';
  // A fresh server can accept TCP connections before its first authenticated handshake completes.
  const options={serverSelectionTimeoutMS:20000,connectTimeoutMS:10000};
  const admin=(overrides={})=>new MongoClient(url,{...options,...overrides,auth:{username:'deskadmin',password:cfg.root},authSource:'admin'});
  async function provision(client){
    const args=await client.db('admin').command({getCmdLineOpts:1});
    if(path.resolve(args.parsed.storage?.dbPath||'.')!==path.resolve(dbPath))throw Error('This MongoDB port belongs to a different data directory.');
    for(const name of ['identity','notebook']){
      const db=client.db('desk_'+name);
      if(!(await db.command({usersInfo:name})).users.length){
        await db.command({createUser:name,pwd:cfg[name],roles:[{role:'readWrite',db:db.databaseName}]});
      }
    }
  }
  const prior=admin({serverSelectionTimeoutMS:1500});
  let connected=false;
  try{await prior.connect();connected=true;}catch{}
  if(connected){try{await provision(prior);}finally{await prior.close();}return async()=>{};}
  await prior.close();
  const log=path.join(dir,'mongo-start-'+process.pid+'-'+Date.now()+'.log');
  const child=spawn(executable,['--bind_ip','127.0.0.1','--port',String(cfg.mongoPort),'--auth','--dbpath',dbPath,'--logpath',log,'--setParameter','diagnosticDataCollectionEnabled=false'],{windowsHide:true,stdio:'ignore'});
  let error;child.once('error',e=>{error=e;});
  const deadline=Date.now()+300000;
  const kill=()=>{if(child.exitCode===null&&!child.killed)child.kill();};
  process.once('exit',kill);
  try{
    let ready=false;
    while(Date.now()<deadline){
      if(error||child.exitCode!==null)throw Error('Local MongoDB failed to start. Check the executable and '+log+'.');
      if(fs.existsSync(log)&&fs.readFileSync(log,'utf8').includes('Waiting for connections')){ready=true;break;}
      await wait(150);
    }
    if(!ready)throw Error('Local MongoDB startup timed out. See '+log+'.');
    const client=admin();
    try{
      try{await client.connect();}catch(e){
        if(e.code!==18)throw e;
        const first=new MongoClient(url,options);
        try{await first.connect();await first.db('admin').command({createUser:'deskadmin',pwd:cfg.root,roles:[{role:'root',db:'admin'}]});}finally{await first.close();}
        await client.close();
        const initialized=admin();
        try{await initialized.connect();await provision(initialized);}finally{await initialized.close();}
        return stop;
      }
      await provision(client);
    }finally{await client.close();}
    return stop;
  }catch(e){kill();throw e;}
  async function stop(){
    if(child.exitCode!==null)return;
    const client=admin({serverSelectionTimeoutMS:3000});
    try{await client.connect();await client.db('admin').command({shutdown:1,force:false,timeoutSecs:2},{timeoutMS:5000});}
    catch{}finally{await client.close();}
    for(let i=0;i<25&&child.exitCode===null;i++)await wait(120);
    kill();
  }
}
module.exports={startNative};
