'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const net=require('node:net');
const {acquire}=require('../market-desk/desk-lock.cjs');
const {privateDirectory}=require('./release.cjs');

const manifestName='desk-backup.json';
const roots=['settings.json','sqlite','mongo-data','scorer/market-data.json'];
const inside=(parent,child)=>{const rel=path.relative(parent,child);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));};

function safeDestination(source, destination){
  const absolute=path.resolve(destination);
  const dest=path.join(fs.realpathSync(path.dirname(absolute)),path.basename(absolute));
  if(inside(source,dest)||inside(dest,source)||inside(path.resolve(__dirname,'..'),dest))throw Error('Choose a new directory outside the Desk data and source checkout.');
  return dest;
}

function inventory(source){
  const files=[];
  function walk(parts){
    const file=path.join(source,...parts);
    const status=fs.lstatSync(file,{throwIfNoEntry:false});
    if(!status)return;
    if(status.isDirectory()){
      for(const entry of fs.readdirSync(file).sort())walk([...parts,entry]);
    }else if(status.isFile())files.push(parts.join('/'));
    else throw Error('Backup data contains a filesystem link or special file.');
  }
  const scorer=fs.lstatSync(path.join(source,'scorer'),{throwIfNoEntry:false});
  if(scorer&&!scorer.isDirectory())throw Error('The scorer data directory is a filesystem link or special file.');
  for(const root of roots)walk(root.split('/'));
  if(!files.includes('settings.json')||!files.some(file=>file.startsWith('sqlite/')||file.startsWith('mongo-data/'))){
    throw Error('The folder does not contain the Desk settings and a local database.');
  }
  return files;
}

function hash(file){
  const fd=fs.openSync(file,'r');
  const digest=crypto.createHash('sha256');
  const buffer=Buffer.alloc(256*1024);
  try{let length;while((length=fs.readSync(fd,buffer))>0)digest.update(buffer.subarray(0,length));}
  finally{fs.closeSync(fd);}
  return digest.digest('hex');
}

function copy(source,dest,files){
  fs.mkdirSync(dest,{mode:0o700});
  const hashes={};
  for(const file of files){
    const output=path.join(dest,file);
    fs.mkdirSync(path.dirname(output),{recursive:true,mode:0o700});
    fs.copyFileSync(path.join(source,file),output,fs.constants.COPYFILE_EXCL);
    fs.chmodSync(output,0o600);
    hashes[file]=hash(output);
  }
  return hashes;
}

function listening(port){
  if(!Number.isInteger(port)||port<1||port>65535)return false;
  return new Promise((resolve,reject)=>{
    const socket=net.connect(port,'127.0.0.1');
    socket.setTimeout(2000);
    socket.once('connect',()=>{socket.destroy();resolve(true);});
    socket.once('error',error=>{if(error.code==='ECONNREFUSED')resolve(false);else reject(Error('Could not confirm that the private MongoDB is stopped.'));});
    socket.once('timeout',()=>{socket.destroy();reject(Error('Could not confirm that the private MongoDB is stopped.'));});
  });
}

async function create(source,destination,{readSettings=require('../market-desk/vault.cjs').read}={}){
  source=fs.realpathSync(source);
  const dest=safeDestination(source,destination);
  const release=acquire(source);
  if(!release)throw Error('Stop the Desk and its startup supervisor before taking a backup.');
  try {
    const files=inventory(source);
    const settings=readSettings(path.join(source,'settings.json'));
    if(settings.mongoBackend==='docker')throw Error('Docker MongoDB uses a separate volume. Take a protected backup of that volume along with the Desk settings.');
    if(files.includes('mongo-data/mongod.lock')&&fs.statSync(path.join(source,'mongo-data','mongod.lock')).size){
      throw Error('Native MongoDB must be cleanly stopped before taking a backup.');
    }
    if(await listening(settings.mongoPort))throw Error('Native MongoDB is still listening. Stop it before taking a backup.');
    const hashes=copy(source,dest,files);
    fs.writeFileSync(path.join(dest,manifestName),JSON.stringify({version:1,created:new Date().toISOString(),hashes},null,2),{flag:'wx',mode:0o600});
    return dest;
  } finally {release();}
}

function restore(source,destination){
  source=fs.realpathSync(source);
  const dest=safeDestination(source,destination);
  const marker=path.join(source,manifestName);
  if(!fs.lstatSync(marker,{throwIfNoEntry:false})?.isFile())throw Error('The backup is incomplete or has no integrity manifest.');
  const manifest=JSON.parse(fs.readFileSync(marker,'utf8'));
  const files=inventory(source);
  if(manifest.version!==1||Object.keys(manifest.hashes||{}).length!==files.length||
     files.some(file=>manifest.hashes[file]!==hash(path.join(source,file))))throw Error('Backup integrity verification failed.');
  copy(source,dest,files);
  return dest;
}

async function main([action,...args]){
  let folder;
  if(args[0]==='--private'&&args[1]){folder=args[1];args=args.slice(2);}
  const result=action==='create'&&args.length===1?await create(folder||privateDirectory(),args[0]):
    action==='restore'&&!folder&&args.length===2?restore(args[0],args[1]):null;
  if(!result)throw Error('Usage: node tools/backup.cjs create [--private PATH] NEW_BACKUP_DIR | restore BACKUP_DIR NEW_PRIVATE_DIR');
  console.log(`${action==='create'?'Created verified backup':'Restored verified backup'} at ${result}`);
}

module.exports={create,restore};
if(require.main===module)main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
