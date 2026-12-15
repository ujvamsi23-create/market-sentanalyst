'use strict';
const path=require('node:path'),{fork,spawn}=require('node:child_process'),readline=require('node:readline');
function worker(role,env){
 const pending=new Map();let proc,next=0,up=false,closed=false,timer,delay=500;
 function receive(msg){
  if(msg.ready){up=true;delay=500;return;}
  const item=pending.get(msg.id);if(!item)return;clearTimeout(item.timer);pending.delete(msg.id);
  if(msg.error)item.reject(Object.assign(Error(msg.error),{status:msg.status||503}));else item.resolve(msg.value);
 }
 function run(){
  const legacy=role==='scorer';
  const child=legacy?spawn(env.DESK_PYTHON||'python',['-u',path.join(__dirname,'legacy_bridge.py')],{env,windowsHide:true,stdio:['pipe','pipe','inherit']}):fork(path.join(__dirname,'services.cjs'),[role],{env,windowsHide:true,stdio:['ignore','ignore','inherit','ipc']});
  proc=child;
  if(legacy){readline.createInterface({input:child.stdout}).on('line',line=>{try{receive(JSON.parse(line));}catch{}});child.stdin.on('error',()=>{});}
  else child.on('message',receive);
  function lost(){if(proc!==child)return;proc=null;up=false;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Object.assign(Error(role+' service restarted.'),{status:503}));}pending.clear();if(!closed){timer=setTimeout(run,delay);delay=Math.min(10000,delay*2);}}
  child.once('error',lost);child.once('exit',lost);
 }
 run();
 return {ready:()=>up,close(){closed=true;clearTimeout(timer);if(proc)proc.kill();},call(action,value={}){
  if(!up||pending.size>=100)return Promise.reject(Object.assign(Error(role+' service is busy or starting.'),{status:503}));
  // Account creation and sign-in may compete for memory with the local AI runner.
  const passwordCheck=role==='identity'&&(action==='register'||action==='login');
  const timeout=role==='scorer'?90000:passwordCheck?45000:15000;
  return new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(Object.assign(Error(role+' service timed out.'),{status:504}));},timeout);
   pending.set(id,{resolve,reject,timer});const msg={id,action,value};
   try{if(role==='scorer')proc.stdin.write(JSON.stringify(msg)+'\n');else proc.send(msg);}catch(err){clearTimeout(timer);pending.delete(id);reject(err);}
  });
 }};
}
module.exports={worker};
