'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const {openStore}=require('./store.cjs');
const kdf=promisify(crypto.scrypt);
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
function fail(status,message){throw Object.assign(Error(message),{status});}
async function passwordKey(password,salt){return kdf(password,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024});}
async function identity(){
 const raw=await openStore('identity');
 const cipher=notebookCipher(Buffer.from(process.env.DESK_AUTH_KEY,'hex'));
 const store={
   async get(id){const box=await raw.get(id);return box?cipher.decrypt(id,box):undefined;},
   put:(id,value)=>raw.put(id,cipher.encrypt(id,value)),
   expiring:(id,value,expires)=>raw.expiring(id,cipher.encrypt(id,value),expires),
   remove:raw.remove,prune:raw.prune
 };
 const dummySalt=crypto.randomBytes(16).toString('hex');
 const sessionKey=token=>'s:'+digest(token||'');
 let cleanAt=0;
 return async(action,v)=>{
   if(Date.now()>cleanAt){await store.prune();cleanAt=Date.now()+600000;}
   if(action==='health')return {ok:true,database:process.env.DESK_DB};
   if(action==='logout'){await store.remove(sessionKey(v.token));return {ok:true};}
   if(action==='me'||action==='revoke'){
     const s=await store.get(sessionKey(v.token));if(!s||s.expires<=Date.now())fail(401,'Sign in to continue.');
     const u=await store.get('u:'+s.username);if(!u||u.generation!==s.generation)fail(401,'Session expired.');
     if(action==='revoke'){u.generation++;await store.put('u:'+s.username,u);return {ok:true};}
     return {username:s.username,login:s.login,previousLogin:s.previousLogin,expires:s.expires,logins:u.history};
   }
   if(!['register','login'].includes(action))fail(404,'Unknown account operation.');
   if(typeof v.username!=='string'||!/^[-a-zA-Z0-9_.]{3,40}$/.test(v.username)||typeof v.password!=='string'||v.password.length>256)fail(400,'Enter a valid username and password.');
   const username=v.username.toLowerCase(),key='u:'+username,limit='t:'+username,now=Date.now();
   const recent=await store.get(limit);if(recent?.until>now&&recent.n>=8)fail(429,'Too many attempts. Try again in 15 minutes.');
   let u=await store.get(key);
   if(action==='register'){
     if(v.password.length<12)fail(400,'Use a password of at least 12 characters.');
     if(u)fail(409,'Username already exists.');
     const salt=crypto.randomBytes(16).toString('hex');
     u={salt,hash:(await passwordKey(v.password,salt)).toString('hex'),generation:1,history:[],created:now};
   }else{
     const derived=await passwordKey(v.password,u?.salt||dummySalt);
     if(!u||!crypto.timingSafeEqual(Buffer.from(u.hash,'hex'),derived)){
       const until=recent?.until>now?recent.until:now+900000;
       await store.expiring(limit,{n:recent?.until>now?recent.n+1:1,until},until);fail(401,'Invalid username or password.');
     }
   }
   const previousLogin=u.history[0]??null;u.history=[now,...u.history].slice(0,12);
   await store.put(key,u);await store.remove(limit);
   const token=crypto.randomBytes(32).toString('hex'),expires=now+(v.remember===true?30*86400000:8*3600000);
   const session={username,generation:u.generation,previousLogin,login:now,expires};
   await store.expiring(sessionKey(token),session,expires);
   return {...session,token,logins:u.history};
 };
}
function notebookCipher(key){
 function encrypt(user,book){
   const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(user));
   const data=Buffer.concat([cipher.update(JSON.stringify(book),'utf8'),cipher.final()]);
   return {iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')};
 }
 function decrypt(user,box){
   const decoder=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(box.iv,'base64'));decoder.setAAD(Buffer.from(user));decoder.setAuthTag(Buffer.from(box.tag,'base64'));
   return JSON.parse(Buffer.concat([decoder.update(Buffer.from(box.data,'base64')),decoder.final()]).toString('utf8'));
 }
 return {encrypt,decrypt};
}
async function notebook(){
 const store=await openStore('notebook'),cipher=notebookCipher(Buffer.from(process.env.DESK_NOTE_KEY,'hex'));
 const changes=new Map();
 async function edit(action,v){
   if(action==='health')return {ok:true,database:process.env.DESK_DB};
   const user=v.owner;if(typeof user!=='string'||!user)fail(403,'Account required.');
   const box=await store.get(user),book=box?cipher.decrypt(user,box):{entries:[],home:'Stocks',revision:0};
   if(action==='list')return book;
   if(action==='save'){
     if(!['Watchlist','Journal'].includes(v.kind)||typeof v.symbol!=='string'||!/^[-A-Z0-9&_.]{1,32}$/.test(v.symbol)||typeof v.note!=='string'||v.note.length>3000)fail(400,'Check the ticker and note.');
     const targetKind=v.instrument||(/^\d{5,7}$/.test(v.symbol)?'fund':'stock');
     if(v.kind==='Watchlist'&&book.entries.some(e=>e.kind==='Watchlist'&&e.symbol===v.symbol&&(e.instrument||(/^\d{5,7}$/.test(e.symbol)?'fund':'stock'))===targetKind))return book;
     if(book.entries.length>=1000)fail(400,'This account has 1,000 entries. Export or remove older entries.');
     book.entries.unshift({id:crypto.randomUUID(),kind:v.kind,symbol:v.symbol,...(['fund','stock','us'].includes(v.instrument)?{instrument:v.instrument}:{}),note:v.note,when:Date.now()});
   }else if(action==='remove'){book.entries=book.entries.filter(e=>e.id!==v.id);}
   else if(action==='holding'||action==='position'){
     if((action==='holding'&&typeof v.holding!=='boolean')||typeof v.id!=='string')fail(400,'Choose whether you hold this instrument.');
     const entry=book.entries.find(e=>e.id===v.id&&e.kind==='Watchlist');
     if(!entry)fail(404,'Watchlist entry not found.');
     if(action==='holding')entry.holding=v.holding;
     else{
       const fund=entry.instrument?entry.instrument==='fund':/^\d{5,7}$/.test(entry.symbol);
       const {quantity,unitCost}=v;
       const valid=value=>value===null||(typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=1e12);
       if(!valid(quantity)||!valid(unitCost)||(quantity!==null&&!fund&&!Number.isInteger(quantity)))fail(400,
         'Enter positive quantities and average costs. Equity quantities must be whole shares.');
       if(quantity===null&&unitCost===null)delete entry.position;
       else{entry.holding=true;entry.position={quantity,unitCost};}
     }
   }
   else if(action==='preference'){if(!['Morning','AIDesk','Stocks','Funds','Swing','US','Options','Calculator','Watchlist','Notebook','Scorer','Account'].includes(v.home))fail(400,'Unknown section.');book.home=v.home;}
   else fail(404,'Unknown notebook action.');
   book.revision++;await store.put(user,cipher.encrypt(user,book));return book;
 }
 const fn=async(action,v)=>{
   if(action==='health'||action==='list')return edit(action,v);
   const user=v.owner;
   const pending=(changes.get(user)||Promise.resolve()).catch(()=>{}).then(()=>edit(action,v));
   changes.set(user,pending);
   try{return await pending;}finally{if(changes.get(user)===pending)changes.delete(user);}
 };
 fn.close=()=>store.close();
 return fn;
}
async function boot(){
 const role=process.argv[2];
 const handle=role==='identity'?await identity():role==='notebook'?await notebook():require('./feeds.cjs').handle;
 let queue=Promise.resolve();
 process.on('message',m=>{
   const run=async()=>{try{const value=await handle(m.action,m.value);process.send({id:m.id,value});}catch(e){process.send({id:m.id,error:e.status?e.message:'Service request failed.',status:e.status||503});}};
   if(role==='feeds')void run();else queue=queue.then(run,run);
 });
 process.on('disconnect',()=>process.exit(0));process.send({ready:true});
}
module.exports={notebookCipher,identity,notebook};if(require.main===module)boot().catch(e=>{console.error('Service startup failed:',e.name,e.code||'');process.exit(1);});
