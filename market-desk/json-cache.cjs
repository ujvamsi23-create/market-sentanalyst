'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

function readJsonSync(file,fallback=null){
  if(!file)return fallback;
  try{
    if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file,'utf8'));
  }catch{}
  return fallback;
}

function writeJsonAtomicSync(file,data,mode=0o600){
  if(!file)return false;
  const dir=path.dirname(file);
  const tmp=path.join(dir,`${path.basename(file)}.${process.pid}.${crypto.randomUUID().slice(0,8)}.tmp`);
  try{
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(tmp,JSON.stringify(data),{encoding:'utf8',mode});
    fs.renameSync(tmp,file);
    return true;
  }catch{
    return false;
  }finally{
    try{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}catch{}
  }
}

module.exports={readJsonSync,writeJsonAtomicSync};
