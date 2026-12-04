'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const run=promisify(execFile);
const {bundledCatalogue}=require('./fund-starter.cjs');
function createFundComparison(){
  const root=path.join(process.env.DESK_PRIVATE||path.join(os.homedir(),'IndianMarketDesk'),'public-cache');
  let data=null,job=null,error='',checked=null;
  const file=path.join(root,'fund-comparison.json.gz');
  function read(){return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));}
  try{data=read();}catch{}
  function status(){return {busy:!!job,error,attemptedAt:checked,data:data||bundledCatalogue()};}
  function refresh(){
    if(!job){
      error='';checked=new Date().toISOString();
      job=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),[path.join(__dirname,'fund-comparison.py'),root],
        {windowsHide:true,timeout:900000,maxBuffer:64000}).then(()=>{data=read();}).catch(()=>{
          error='The latest comparison could not be verified. Check the publication date and retry.';
        }).finally(()=>{job=null;});
    }
    return status();
  }
  return {refresh,status};
}
module.exports={createFundComparison};