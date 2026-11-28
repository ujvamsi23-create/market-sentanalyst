'use strict';
// Use the same HTML scoring and CSV export functions that the desktop page runs.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'../stock-research'),elements=new Map();
const element=id=>({value:id==='rankLevel'?'moderate':id==='statusFilter'?'All':'',classList:{toggle(){}},addEventListener(){},click(){}});
const ctx={structuredClone,Intl,Date,Map,Set,Blob,URL,setTimeout,document:{getElementById(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id);},querySelectorAll(){return [];},addEventListener(){},createElement:element},localStorage:{getItem(){return null;},setItem(){}}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root,'stock-scorer.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
const possible=[process.env.DESK_PRIVATE,process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'IndianMarketDesk'),'C:/workspace/IndianMarketDesk-private'].filter(Boolean).map(d=>path.join(d,'scorer','market-data.json'));
const source=process.argv[2]||possible.find(p=>fs.existsSync(p))||path.join(root,'market-data.json'),dest=process.argv[3]||path.join(__dirname,'current-screen.csv');
const prepare="import sys,json;from pathlib import Path;from seed_scorer import merge;sys.path.insert(0,str(Path.cwd().parent/'stock-research'));from server import add_peers;d=json.loads(Path(sys.argv[1]).read_text('utf-8-sig'));merge(d);add_peers(d);print(json.dumps(d))";
const normalized=require('node:child_process').spawnSync(process.env.DESK_PYTHON||'python',['-c',prepare,path.resolve(source)],{cwd:__dirname,encoding:'utf8',maxBuffer:60*1024*1024,windowsHide:true});
if(normalized.status!==0)throw Error('Could not prepare the dated scorer dataset. Verify the scorer Python dependencies.');
ctx.snapshot=JSON.parse(normalized.stdout);
ctx.record=(file,body)=>fs.writeFileSync(dest,body);
const results=vm.runInContext("data=validate(snapshot); renderRanking();download=record;$('export').onclick();lastResults.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{})",ctx);
console.log(JSON.stringify({date:vm.runInContext('today()',ctx),universe:ctx.snapshot.universe.length,status:results,dest}));
