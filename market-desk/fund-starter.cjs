'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const preferred=['Mid Cap','Small Cap','Flexi Cap'];
const source='https://portal.amfiindia.com/spages/NAVAll.txt';
const {bundledFundEvidence}=require('./market-context.cjs');

function starterCatalogue(master){
  const groups=new Map();
  for(const [code,name,amc,category,plan,option] of master.rows){
    if(!category||!/^\d{5,7}$/.test(String(code))||! /\bdirect\b/i.test(plan||name)||
       !/\bgrowth\b/i.test(option||name)||/\b(?:index|etfs?)\b/i.test(category+' '+name))continue;
    const equity=/^Equity Schemes?\s*-\s*(.+)$/i.exec(category);
    const normalized=equity?equity[1].replace(/\s+Fund$/i,'').trim():category.trim();
    const group=normalized.startsWith('ELSS')?'ELSS':normalized;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push({code:String(code),name,amc,navDate:null,metrics:{},categoryReturn:null,source,
      status:'unverified',failed:[],missing:['Current comparable scheme metrics'],preview:bundledFundEvidence(code)});
  }
  const sortKey=name=>preferred.includes(name)?preferred.indexOf(name):preferred.length;
  const segments=[...groups.entries()].sort((a,b)=>sortKey(a[0])-sortKey(b[0])||a[0].localeCompare(b[0]))
    .map(([name,others])=>({name,total:others.length,covered:0,unknown:others.length,average:null,ranked:[],others}));
  return {asOf:master.asOf,starter:true,segments};
}

let bundled, passive, master;
function bundledMaster(){
  return master||=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'amfi-directory.json.gz'))));
}
function bundledCatalogue(){
  if(!bundled)bundled=starterCatalogue(bundledMaster());
  return bundled;
}
function bundledPassive(){
  if(passive)return passive;
  const catalog=bundledMaster();
  const items=catalog.rows.flatMap(([code,name,amc,category,plan])=>{
    if(/fund of funds|\bfofs?\b/i.test(category+' '+name))return [];
    const kind=/\b(?:ETFs?|exchange[ -]traded fund)\b/i.test(name)?'ETF':/\bindex\b/i.test(category+' '+name)?'Index fund':null;
    return kind?[{code:String(code),name,amc,category,kind,plan:/\bdirect\b/i.test(plan||name)?'Direct':kind==='ETF'?'ETF':'Regular'}]:[];
  });
  return passive={asOf:catalog.asOf,starter:true,source,items};
}
module.exports={starterCatalogue,bundledCatalogue,bundledPassive};
