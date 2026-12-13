'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const exec=promisify(execFile);
const valid=/^[A-Z0-9][A-Z0-9&._-]{0,31}$/;
const fault=(status,message)=>Object.assign(Error(message),{status});
function createOptionsChain({root=process.env.DESK_PRIVATE,now=Date.now,run=exec}={}){
  const file=root&&path.join(root,'public-cache','nse-stock-options.json.gz');
  let snapshot,job,next=0;
  function saved(){
    if(!file)return;
    try{
      const data=JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
      const today=new Date(now()+19800000).toISOString().slice(0,10);
      if(/^\d{4}-\d{2}-\d{2}$/.test(data.asOf)&&data.asOf<=today&&(!snapshot||data.asOf>=snapshot.asOf)&&
        data.source?.startsWith('https://archives.nseindia.com/content/fo/')&&data.symbols)
        snapshot=data;
    }catch{}
  }
  saved();
  async function get(symbol){
    if(!valid.test(symbol))throw fault(400,'Choose a listed stock ticker.');
    const local=new Date(now()+19800000);
    const today=local.toISOString().slice(0,10);
    if(local.getUTCHours()<16)local.setUTCDate(local.getUTCDate()-1);
    const cutoff=local.toISOString().slice(0,10);
    if(file&&now()>=next&&(!snapshot||snapshot.asOf!==cutoff)){
      if(!job){
        next=now()+20*60000;
        job=run(process.env.DESK_PYTHON||(process.platform==='win32'?'python':'python3'),
          [path.join(__dirname,'options-chain.py'),file,cutoff],{windowsHide:true,timeout:90000})
          .then(saved,()=>undefined).finally(()=>{job=null;});
      }
      if(!snapshot)await job;
    }
    if(!snapshot)throw fault(503,'The exchange report is unavailable. Manual planning is available.');
    const data=Object.hasOwn(snapshot.symbols,symbol)?snapshot.symbols[symbol]:null;
    const contracts=(data?.contracts||[]).filter(row=>row[0]>=today).map(row=>{
      const [expiry,side,strike,lot,close,trades,interest]=row;
      return {expiry,side,strike,lot,close,trades,interest};
    }).sort((a,b)=>a.expiry.localeCompare(b.expiry)||a.strike-b.strike||a.side.localeCompare(b.side));
    return {symbol,asOf:snapshot.asOf,source:snapshot.source,spot:data?.spot??null,contracts,refreshing:!!job};
  }
  return {get,busy:()=>!!job};
}
module.exports={createOptionsChain};
