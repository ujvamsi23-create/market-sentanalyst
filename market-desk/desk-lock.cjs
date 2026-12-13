'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');

function alive(pid) {
  if(!Number.isSafeInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);return true;}catch(error){return error.code!=='ESRCH';}
}

function acquire(dir) {
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(dir,'desk-runtime.sqlite'));
  const lock=path.join(dir,'desk.lock');
  const value=String(process.pid);
  let held=false;
  try {
    try{db.exec('BEGIN IMMEDIATE');}
    catch(error){if([5,6].includes(Number(error.errcode)&255))return null;throw error;}
    for(let retry=0;retry<3;retry++){
      try {
        fs.writeFileSync(lock,value,{flag:'wx',mode:0o600});
        held=true;
        function release(){
          process.off('exit',release);
          try{if(fs.readFileSync(lock,'utf8')===value)fs.unlinkSync(lock);}catch{}
          db.close();
        }
        process.once('exit',release);
        return release;
      } catch(error){
        if(error.code!=='EEXIST')throw error;
        let existing;
        try{existing=fs.readFileSync(lock,'utf8');}catch(readError){if(readError.code==='ENOENT')continue;throw readError;}
        if(!/^\d+$/.test(existing)||alive(Number(existing)))return null;
        try{fs.unlinkSync(lock);}catch(removeError){if(removeError.code!=='ENOENT')throw removeError;}
      }
    }
    return null;
  } finally {
    // Keep the SQLite writer lock for the lifetime of the successful lease.
    if(!held)db.close();
  }
}

module.exports={acquire,alive};
