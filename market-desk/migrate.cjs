'use strict';
const fs=require('node:fs'),path=require('node:path');
async function migrate(privateDir,cfg){
 const folder=path.join(privateDir,'sqlite'),roles=['identity','notebook'];
 if(!roles.some(r=>fs.existsSync(path.join(folder,r+'.sqlite'))))return;
 const {MongoClient}=require('mongodb'),{DatabaseSync}=require('node:sqlite'),targets=[];
 try{
  for(const role of roles){
   const name='desk_'+role,uri='mongodb://'+role+':'+encodeURIComponent(cfg[role])+'@127.0.0.1:'+cfg.mongoPort+'/'+name;
   const client=new MongoClient(uri,{serverSelectionTimeoutMS:15000}),db=client.db(name);
   const target={role,client,records:db.collection('records'),marker:db.collection('migration')};targets.push(target);
   await client.connect();target.state=await target.marker.findOne({_id:'sqlite-v1'});
   if(!target.state&&await target.records.findOne({},{projection:{_id:1}})){
    console.log('Existing MongoDB workspace found. The previous SQLite workspace stays accessible in offline mode.');return;
   }
  }
  if(targets.every(t=>t.state?.done))return;
  for(const t of targets)await t.marker.updateOne({_id:'sqlite-v1'},{$setOnInsert:{started:new Date()}},{upsert:true});
  for(const t of targets){
   if(t.state?.done)continue;
   const file=path.join(folder,t.role+'.sqlite');
   if(fs.existsSync(file)){
    const source=new DatabaseSync(file,{readOnly:true});let batch=[];
    const flush=async()=>{if(batch.length){await t.records.bulkWrite(batch,{ordered:true});batch=[];}};
    try{for(const row of source.prepare('SELECT id,value,expires FROM records').iterate()){
     if(t.role==='identity'&&!row.id.startsWith('u:'))continue;
     const record={value:JSON.parse(row.value)};if(row.expires!=null)record.expires=row.expires;
     batch.push({updateOne:{filter:{_id:row.id},update:{$setOnInsert:record},upsert:true}});
     if(batch.length===200)await flush();
    }await flush();}finally{source.close();}
   }
   await t.marker.updateOne({_id:'sqlite-v1'},{$set:{done:true,finished:new Date()}});
  }
  console.log('Offline accounts and notebooks have been copied to MongoDB. Sign in to create a new session.');
 }finally{await Promise.allSettled(targets.map(t=>t.client.close()));}
}
module.exports={migrate};
