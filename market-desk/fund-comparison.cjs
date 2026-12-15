'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile);
const {bundledCatalogue}=require('./fund-starter.cjs');
const RECHECK=6*3600000, RETRY=30*60000;
function createFundComparison({name='fund-comparison',fallback=bundledCatalogue,launch=run,now=Date.now}={}){
  const root=path.join(process.env.DESK_PRIVATE||path.join(os.homedir(),'IndianMarketDesk'),'public-cache');
  let data=null,job=null,error='',checked=null,next=0;
  const file=path.join(root,name+'.json.gz');
  const progressFile=path.join(root,name+'-progress.json.gz');
  let start=0;
  function read(target=file){return JSON.parse(zlib.gunzipSync(fs.readFileSync(target)));}
  try{data=read();next=(Date.parse(data.checkedAt)||0)+RECHECK;}catch{}
  function status(){
    let progress=null;
    if(!data&&job&&name==='fund-comparison')try{
      if(fs.statSync(progressFile).mtimeMs>=start-1000)progress=read(progressFile);
    }catch{}
    return {busy:!!job,error,attemptedAt:checked,data:data||progress||fallback()};
  }
  function refresh(){
    if(!job){
      error='';start=Date.now();checked=new Date(now()).toISOString();next=now()+RECHECK;
      job=launch(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,name+'.py'),root],
        {windowsHide:true,timeout:900000,maxBuffer:64000}).then(()=>{data=read();}).catch(()=>{
          next=now()+RETRY;error='The latest publications could not be verified. The desk will retry automatically.';
        }).finally(()=>{job=null;});
    }
    return status();
  }
  function tick(){if(now()>=next)return refresh();return status();}
  return {refresh,status,tick};
}
module.exports={createFundComparison};
