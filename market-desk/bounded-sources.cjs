'use strict';

// A slow public provider must not block account or dashboard requests.
function createBoundedSources({timeoutMs=6000,now=Date.now}={}){
 const slots=new Map();
 async function read(name,load,fallback=null){
  let slot=slots.get(name);
  if(!slot){slot={value:fallback,updatedAt:null,pending:null};slots.set(name,slot);}
  if(!slot.pending){
   slot.pending=Promise.resolve().then(load).then(value=>{
    if(value!=null){slot.value=value;slot.updatedAt=new Date(now()).toISOString();}
   }).catch(()=>{}).finally(()=>{slot.pending=null;});
  }
  let timer;
  try{await Promise.race([slot.pending,new Promise(resolve=>{timer=setTimeout(resolve,timeoutMs);})]);}
  finally{clearTimeout(timer);}
  return slot.value;
 }
 function status(){return Object.fromEntries([...slots].map(([name,s])=>[name,{pending:!!s.pending,updatedAt:s.updatedAt,available:s.value!=null}]));}
 return {read,status};
}
module.exports={createBoundedSources};
