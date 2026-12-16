'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');

function row(symbol){
  return {symbol,name:symbol,sector:'Engineering',financials:[
    {year:2025,sales:100,pat:10},{year:2026,sales:120,pat:15,operatingCashFlowCr:16,roce:20}],
    quoteDate:'2026-12-11',capturedAt:'2026-12-10',borrowingsCr:20,equityCr:80,pe:17};
}

function fixture(t,late){
  t.mock.method(Date,'now',()=>Date.parse('2026-12-12T12:00:00Z'));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'parallax-large-caps-'));
  const old=process.env.DESK_PRIVATE;
  process.env.DESK_PRIVATE=dir;
  const modulePath=require.resolve('../equity-research.cjs');
  delete require.cache[modulePath];
  t.after(()=>{
    if(old===undefined)delete process.env.DESK_PRIVATE;else process.env.DESK_PRIVATE=old;
    delete require.cache[modulePath];
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const dates=[];
  for(let d=Date.parse('2026-09-21');d<=Date.parse('2026-12-11');d+=86400000){
    const day=new Date(d);
    if(day.getUTCDay()>0 && day.getUTCDay()<6)dates.push(day.toISOString().slice(0,10));
  }
  const companies={},histories={};
  for(let n=0;n<13;n++){
    const code='TEST'+String(n).padStart(2,'0');companies[code]=row(code);
    histories[code]=dates.map((day,i)=>[day,100+i*(0.1+0.014*n)+(i%2?1:-1)]);
  }
  companies.BANK={...row('BANK'),sector:'Private Sector Bank'};
  companies.GAP=row('GAP');
  companies.DEC=row('DEC');
  companies.DEC.financials.forEach(r=>{r.period='Dec '+r.year;});
  const classification={asOf:'2026-06-30',validUntil:'2026-12-31',members:Object.fromEntries(Object.keys(companies).map(s=>[s,{name:s}]))};
  const cache=path.join(dir,'public-cache'); fs.mkdirSync(cache);
  fs.writeFileSync(path.join(cache,'large-cap-fundamentals.json'),JSON.stringify({classification,companies}));
  const archive={cutoff:'2026-12-12',expected:'2026-12-11',latest:late?'2026-12-10':'2026-12-11',calendarKnown:true,sessions:dates,histories};
  // Mirror the return contract of promisified child_process.execFile.
  const mock=()=>{};
  mock[promisify.custom]=async()=>({stdout:JSON.stringify(archive)});
  require('node:child_process').execFile=mock;
  t.after(()=>{require('node:child_process').execFile=execFile;});
  const sparse=row('TEST12');
  sparse.capturedAt='2026-12-12'; delete sparse.financials.at(-1).operatingCashFlowCr;
  return {api:require(modulePath),services:{scorer:{call:async()=>({companies:[sparse]})}}};
}

test('Ranks only current qualified companies and accounts for every large cap',async t=>{
  const {api,services}=fixture(t,false);
  const result=await api.shortlist(services);
  assert.equal(result.fresh,true);assert.equal(result.items.length,10);
  assert.equal(result.items[0].symbol,'TEST12');
  assert.equal(result.eligible,13);assert.equal(result.assessed,13);
  assert.equal(result.stages['Missing official close or 50-session history'],1);
  assert.equal(result.stages['Sector requires a separate model'],1);
  assert.equal(result.stages['Fiscal calendar outside March screen'],1);
  assert.equal(Object.values(result.stages).reduce((a,b)=>a+b),result.universe);
  assert.ok(result.items.every(r=>r.quoteDate==='2026-12-11'));
});

test('Withholds standings when the expected final report is late',async t=>{
  const {api,services}=fixture(t,true);
  const result=await api.shortlist(services);
  assert.equal(result.fresh,false);assert.deepEqual(result.items,[]);
  assert.equal(result.stages['Awaiting verified session'],14);
  assert.equal(result.assessed,0);
});

test('Benchmark headlines follow the selected chart interval and shared dates',()=>{
  const vm=require('node:vm'),file=path.join(__dirname,'../public/wire.js');
  const React={useState:()=>[5,()=>{}],createElement:(type,props,...children)=>({type,props,children})};
  const wire=vm.runInNewContext(fs.readFileSync(file,'utf8')+';Wire',{React});
  const dates=['2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
  const instrument=(symbol,values)=>({symbol,name:symbol,price:values.at(-1),asOf:dates[values.length-1],
    changePct:-99,history:values.map((close,i)=>({date:dates[i],close}))});
  const market={indices:[instrument('NIFTY',[90,100,102,104,106,110]),instrument('BANKNIFTY',[500,505,510,515,520])]};
  const text=JSON.stringify(wire.Benchmarks({resource:{data:market}}));
  assert.ok(text.includes('+17.78% in view'));
  assert.ok(text.includes('+4.00% in view'));
  assert.ok(!text.includes('-99.00%'));
  assert.ok(text.includes('5 sessions'));
});

test('Index workspace uses calendar days, plotted return and index point units',()=>{
  const vm=require('node:vm'),file=path.join(__dirname,'../public/research.js');
  const row={name:'NIFTY',symbol:'NIFTY',price:110,changePct:-99,history:[
    {date:'2026-12-04',close:50},{date:'2026-12-07',close:100},{date:'2026-12-11',close:110}]};
  const React={createContext:()=>({}),useEffect:()=>{},useId:()=>1,useRef:()=>({}),useState:initial=>[
    initial==='All'?'5D':initial&&typeof initial==='object'?{data:{indices:[row]}}:initial,()=>{}],
    createElement:(type,props,...children)=>({type,props,children})};
  const chart=fs.readFileSync(path.join(__dirname,'../public/charts.js'),'utf8');
  const research=vm.runInNewContext(chart+'\n'+fs.readFileSync(file,'utf8')+';Research',{React,button:()=>null});
  const workspace=research.Indices(),tile=workspace.children[1];
  const figure=tile.type(tile.props),text=JSON.stringify(figure);
  assert.match(text,/\+10\.00% in view/);
  assert.match(text,/110\.00 pts/);
  assert.equal(figure.children[2].children[0].props['aria-valuemax'],2);
  assert.ok(!text.includes('2026-12-04'));
  assert.ok(JSON.stringify(workspace).includes('Sign in to TradingView'));
});
