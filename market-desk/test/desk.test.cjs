'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {worker}=require('../workers.cjs'),{gateway}=require('../gateway.cjs'),{notebookCipher}=require('../services.cjs');
const {metrics,expiry,position}=require('../public/analytics.js'),{parseFund,parseStock}=require('../feeds.cjs');
test('Daily indicators, cash sizing and multi-leg expiry',()=>{
 assert.equal(metrics(Array.from({length:50},(_,i)=>({close:i+1}))).sma50,25.5);
 assert.equal(metrics(Array.from({length:15},()=>({close:100}))).rsi,50);
 assert.equal(metrics(Array.from({length:15},(_,i)=>({close:10+i}))).rsi,100);
 assert.equal(position(100000,1,1000,970).qty,33);assert.equal(position(10000,1,100,100),null);
 const call={type:'call',side:'buy',qty:1,strike:100,premium:7},leg2={...call,side:'sell',strike:110,premium:3};
 const r=expiry([call,leg2],100,50);assert.equal(r.best,300);assert.equal(r.worst,-200);assert.deepEqual(r.roots,[104]);
 assert.equal(expiry([{...call,side:'sell'}],100,1).worst,-Infinity);
 assert.equal(expiry([{...call,type:'put'}],100,1).best,93);assert.equal(expiry([call],100,0),null);
});
test('Market adapters retain source dates, prices and scheme identities',()=>{
 const payload={meta:{scheme_code:119018,scheme_name:'Fixture fund'},data:[{date:'20-11-2026',nav:'10.25'},{date:'19-11-2026',nav:'10.1'}]};
 const data=parseFund('119018',payload);assert.equal(data.price,10.25);assert.equal(data.asOf,'2026-11-20');assert.throws(()=>parseFund('118955',payload));
 const quote={chart:{result:[{meta:{symbol:'TCS.NS',currency:'INR',regularMarketPrice:150,regularMarketTime:1700000000},timestamp:[1699900000,1700000000],indicators:{quote:[{close:[140,149]}]}}]}};
 assert.equal(parseStock('TCS',quote).price,150);assert.throws(()=>parseStock('INFY',quote));
});
test('Notebook encryption verifies content and owner',()=>{
 const c=notebookCipher(crypto.randomBytes(32)),box=c.encrypt('alice',{note:'private'});
 assert.deepEqual(c.decrypt('alice',box),{note:'private'});assert.throws(()=>c.decrypt('bob',box));assert.throws(()=>c.decrypt('alice',{...box,tag:Buffer.alloc(16).toString('base64')}));
});
test('Official daily reports recognise both AMFI layouts and NSE dated ordinary equities',()=>{
 const {parseAMFI,parseNSE}=require('../bulk.cjs');
 const rows=parseAMFI('119018;ISIN;-;HDFC;Direct;Growth;1298.5710;20-Nov-2026\n118955;ISIN;-;Older layout;19.95;19-Nov-2026\n119999;ISIN;-;Invalid;10;31-Feb-2026');
 assert.equal(rows['119018'].name,'HDFC · Direct · Growth');assert.equal(rows['118955'].price,19.95);assert.equal(rows['119999'],undefined);
 const file='SYMBOL, SERIES, DATE1, CLOSE_PRICE\nTCS, EQ, 20-Nov-2026, 2376.2\nFUND, XX, 20-Nov-2026, 99';
 assert.equal(parseNSE(file,'2026-11-20').TCS.price,2376.2);assert.equal(Object.keys(parseNSE(file,'2026-11-19')).length,0);
});
test('Provider outage returns identifiable dated observations and explicit gaps',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-feeds-'));const oldRoot=process.env.DESK_PRIVATE,original=global.fetch;process.env.DESK_PRIVATE=root;global.fetch=async()=>{throw Error('fixture offline');};
 try{
  const {handle}=require('../feeds.cjs');const s=await handle('stock',{symbol:'TCS'});assert.match(s.delivery,/snapshot/);assert.ok(s.history.length>=30);
  const f=await handle('fund',{symbol:'119018'});assert.match(f.delivery,/snapshot/);assert.ok(f.history.length>=20);assert.equal(f.price,f.history.at(-1).close);assert.equal(f.asOf,f.history.at(-1).date);assert.equal((await handle('search',{q:'HDFC'})).items.length,2);
  await assert.rejects(handle('stock',{symbol:'UNSEEN'}),{status:503});
  global.fetch=async()=>({ok:true,json:async()=>({meta:{scheme_code:119018,scheme_name:'test'},data:[{date:'21-11-2026',nav:'11'}]})});
  assert.equal((await handle('fund',{symbol:'119018'})).delivery,'Provider response');
  assert.equal((await handle('fund',{symbol:'119018'})).delivery,'Local cache');
 }finally{global.fetch=original;if(oldRoot)process.env.DESK_PRIVATE=oldRoot;else delete process.env.DESK_PRIVATE;fs.rmSync(root,{recursive:true,force:true});}
});
test('Gateway, separate workers, persistent accounts, isolation, revocation and scorer',{timeout:180000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desk-test-')),env={...process.env,DESK_PRIVATE:dir,DESK_DB:'sqlite',DESK_NOTE_KEY:crypto.randomBytes(32).toString('hex'),DESK_AUTH_KEY:crypto.randomBytes(32).toString('hex'),NODE_NO_WARNINGS:'1',PYTHONDONTWRITEBYTECODE:'1',PYTHONIOENCODING:'utf-8'};
 const workers={};const start=k=>{workers[k]=worker(k,env);};
 for(const role of ['identity','notebook','feeds','scorer'])start(role);
 const pipe=process.platform==='win32'?'//./pipe/desk-test-'+crypto.randomUUID():path.join(dir,'test.sock'),app=gateway(workers,'sqlite'),server=http.createServer(app);
 t.after(async()=>{for(const w of Object.values(workers))w.close();await new Promise(r=>server.close(r));await new Promise(r=>setTimeout(r,200));fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100});});
 async function wait(){const end=Date.now()+120000;while(!Object.values(workers).every(w=>w.ready())&&Date.now()<end)await new Promise(r=>setTimeout(r,50));assert.ok(Object.values(workers).every(w=>w.ready()));}
 await wait();await new Promise((resolve,reject)=>server.listen(pipe,resolve).once('error',reject));
 function request(route,body,cookie,headers={}){
  return new Promise((resolve,reject)=>{const req=http.request({socketPath:pipe,path:route,method:body?'POST':'GET',headers:{host:'127.0.0.1:5001',...(body?{origin:'http://127.0.0.1:5001','content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...headers}},res=>{
   const parts=[];res.on('data',p=>parts.push(p));res.on('end',()=>{const raw=Buffer.concat(parts).toString();resolve({status:res.statusCode,body:res.headers['content-type']?.includes('application/json')?JSON.parse(raw):raw,cookie:res.headers['set-cookie']?.[0]});});
  });req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
 }
 assert.equal((await request('/health')).status,200);assert.equal((await request('/api/book')).status,401);
 assert.match((await request('/')).body,/Parallax/);
 for(const file of ['app.js','react-runtime.js','analytics.js','desk.css'])assert.equal((await request('/assets/'+file)).status,200);
 const cred={username:'alice',password:crypto.randomBytes(18).toString('hex'),remember:true};
 assert.equal((await request('/api/register',cred,null,{origin:'http://unrelated.invalid'})).status,403);
 assert.equal((await request('/api/register',cred,null,{host:'untrusted.invalid:5001'})).status,403);
 const a=await request('/api/register',cred);assert.equal(a.status,200);assert.match(a.cookie,/HttpOnly/);assert.match(a.cookie,/SameSite=Strict/);assert.match(a.cookie,/Max-Age=/);
 const aCookie=a.cookie.split(';')[0];assert.equal(a.body.previousLogin,null);assert.equal(a.body.token,undefined);
 assert.equal((await request('/api/ai/chat',{question:'2+2'},aCookie,{'X-Desk-User':'bob'})).status,409);
 const aiSession=await request('/api/ai/session',null,aCookie,{'X-Desk-User':'alice'});
 assert.equal(aiSession.status,200);assert.equal(aiSession.body.settings.numCtx,8192);assert.ok(aiSession.body.geminiModels.includes('gemini-4-hydrogen'));
 assert.equal((await request('/api/ai/settings',{numCtx:512},aCookie,{'X-Desk-User':'alice'})).status,400);
 const aiSaved=await request('/api/ai/settings',{numCtx:4096,temperature:0.3,keepAlive:'15m'},aCookie,{'X-Desk-User':'alice'});
 assert.equal(aiSaved.status,200);assert.equal(aiSaved.body.settings.numCtx,4096);assert.equal(aiSaved.body.settings.temperature,0.3);
 assert.equal((await request('/api/ai/settings',{reset:true},aCookie,{'X-Desk-User':'alice'})).body.settings.numCtx,8192);
 const calc=await request('/api/ai/chat',{question:'2+2'},aCookie,{'X-Desk-User':'alice'});
 assert.equal(calc.status,200);assert.equal(calc.body.model,'Local calculator');assert.ok(calc.body.turnId);
 const fb=await request('/api/ai/chat/feedback',{user:'bob',turnId:calc.body.turnId,rating:'helpful'},aCookie,{'X-Desk-User':'alice'});
 assert.equal(fb.status,200);assert.equal(fb.body.learning.stats.helpfulCount,1);
 const b=await request('/api/register',{...cred,username:'bob'});assert.equal(b.status,200);const bCookie=b.cookie.split(';')[0];
 const bSession=await request('/api/ai/session',null,bCookie,{'X-Desk-User':'bob'});
 assert.equal(bSession.body.learning.stats.turnsObserved,0);
 assert.equal(bSession.body.learning.stats.helpfulCount,0);
 assert.equal((await request('/api/ai/learning',{reset:true},aCookie,{'X-Desk-User':'alice'})).body.learning.stats.turnsObserved,0);
 assert.equal((await request('/api/book/save',{kind:'Journal',symbol:'TCS',note:'test-only thesis',owner:'bob'},aCookie)).body.entries[0].symbol,'TCS');
 const saved=await request('/api/book/save',{kind:'Watchlist',symbol:'INFY',note:'Offline watchlist',instrument:'stock'},aCookie);
 assert.equal(saved.body.entries[0].instrument,'stock');
 const duplicate=await request('/api/book/save',{kind:'Watchlist',symbol:'INFY',note:'Duplicate',instrument:'stock'},aCookie);
 assert.equal(duplicate.body.entries.filter(e=>e.kind==='Watchlist').length,1);
 const id=saved.body.entries[0].id;
 assert.equal((await request('/api/book/holding',{id,holding:true},bCookie)).status,404);
 assert.equal((await request('/api/book/holding',{id,holding:'true'},aCookie)).status,400);
 const concurrent=await Promise.all([request('/api/book/holding',{id,holding:true},aCookie),request('/api/book/preference',{home:'AIDesk'},aCookie)]);
 assert.ok(concurrent.every(r=>r.status===200));
 assert.equal((await request('/api/book/position',{id,quantity:2.5,unitCost:150},aCookie)).status,400);
 assert.equal((await request('/api/book/position',{id,quantity:2,unitCost:150},bCookie)).status,404);
 const position=await request('/api/book/position',{id,quantity:8,unitCost:150},aCookie);
 assert.deepEqual(position.body.entries.find(e=>e.id===id).position,{quantity:8,unitCost:150});
 const held=(await request('/api/book',null,aCookie)).body;
 assert.equal(held.home,'AIDesk');assert.equal(held.entries.find(e=>e.id===id).holding,true);
 assert.equal((await request('/api/ai/decision-desk',null,aCookie,{'X-Desk-User':'bob'})).status,409);
 assert.equal((await request('/api/book',null,bCookie)).body.entries.length,0);assert.equal((await request('/api/book/preference',{home:'Swing'},aCookie)).body.home,'Swing');
 const scorer=await request('/scorer/',null,aCookie);assert.match(scorer.body,/fetch\('\/scorer'\+path/);assert.match(scorer.body,/desk-alice-stock-research/);assert.match((await request('/scorer/rulebook.md',null,aCookie)).body,/Rulebook/);
 assert.ok((await request('/scorer/api/dataset',null,aCookie)).body.universe.length>1000);
 assert.ok((await request('/scorer/api/status',null,aCookie)).body.csrfToken);
 assert.notEqual((await request('/scorer/api/stop',{},aCookie)).status,200);
 const scorerStatus=(await request('/scorer/api/status',null,aCookie)).body;
 assert.equal((await request('/scorer/api/score',{symbol:'WSTCSTPAPR'})).status,401);
 assert.match((await request('/scorer/api/score',{symbol:'WSTCSTPAPR'},aCookie)).body.error,/Refresh the scorer page/);
 assert.match((await request('/scorer/api/score',{symbol:'invalid/ticker'},aCookie,{'X-Research-Token':scorerStatus.csrfToken})).body.error,/Invalid NSE ticker/);
 const next=await request('/api/login',cred);assert.equal(next.body.previousLogin,a.body.login);const newer=next.cookie.split(';')[0];
 workers.identity.close();workers.notebook.close();await new Promise(r=>setTimeout(r,200));start('identity');start('notebook');await wait();
 assert.equal((await request('/api/me',null,newer)).body.username,'alice');const recovered=(await request('/api/book',null,newer)).body;assert.equal(recovered.home,'Swing');assert.equal(recovered.entries.find(e=>e.kind==='Journal').note,'test-only thesis');assert.equal(recovered.entries.find(e=>e.kind==='Watchlist').symbol,'INFY');assert.equal(recovered.entries.find(e=>e.kind==='Watchlist').holding,true);assert.deepEqual(recovered.entries.find(e=>e.kind==='Watchlist').position,{quantity:8,unitCost:150});
 assert.equal((await request('/api/revoke',{},newer)).status,200);assert.equal((await request('/api/me',null,aCookie)).status,401);assert.equal((await request('/api/me',null,newer)).status,401);
 assert.equal((await request('/api/logout',{},bCookie)).status,200);assert.equal((await request('/api/me',null,bCookie)).status,401);
});

test('AI desk sorts fresh holdings, links public macro evidence and gates stale or missing observations',()=>{
 const {rankedDecisions,macroContext}=require('../decision-desk.cjs');
 const now=Date.parse('2026-12-04T08:00:00+05:30');
 const dated=(time,title,suffix)=>({published:new Date(time).toISOString(),title,url:'https://example.com/'+suffix});
 const macro=macroContext({items:[
   dated(now-86400000,'RBI bond yields update','rbi'),
   dated(now-4*86400000,'Brent oil prices update','old'),
   dated(now+86400000,'INR moves','future')
 ]},now);
 assert.deepEqual(macro.map(d=>d.headlines.length),[0,1,0]);
 const make=(symbol,holding,instrument='stock')=>({kind:'Watchlist',symbol,holding,instrument,note:symbol});
 const datedCloses=Array.from({length:21},(_,i)=>({date:'2026-11-'+String(i+8).padStart(2,'0'),close:120-i}));
 const entries=[make('HDFCBANK',false),make('PRICELESS',true),make('TCS',true),make('119018',false,'fund'),{kind:'Journal',symbol:'PRIVATE',note:'Private thesis'}];
 const list=rankedDecisions(entries,{
   bars:s=>s==='TCS'?datedCloses:[],
   cache:new Map([['stock:HDFCBANK',{history:[{date:'2026-11-30',close:100}],source:'NSE'}]]),
   now,macro
 });
 assert.deepEqual(list.map(r=>r.symbol),['TCS','PRICELESS','HDFCBANK','119018']);
 assert.equal(list[0].action,'Review holding risk');
 assert.equal(list[1].evidence,null);
 assert.equal(list[2].action,'Verify macro exposure');
 assert.equal(list[2].macroEvidence[0].url,'https://example.com/rbi');
 assert.doesNotMatch(JSON.stringify(list),/Private thesis/);
 assert.equal(rankedDecisions(entries,{now:now+20*86400000})[0].action,'Wait for a current observation');
});

test('A local ranked review bundles dated company facts and news while omitting private notes and weight assumptions',()=>{
  const {rankedDecisions,decisionBrief}=require('../decision-desk.cjs');
  const now=Date.parse('2026-12-04T13:00:00Z'),published='2026-12-04T11:00:00Z';
  const row={kind:'Watchlist',symbol:'TCS',instrument:'stock',holding:true,note:'PRIVATE-THESIS'};
  const stock={symbol:'TCS',name:'Tata Consultancy Services',source:'https://example.com/filing',capturedAt:'2026-11-29',
    financials:[{year:2025,sales:100,pat:20},{year:2026,sales:110,pat:10,roce:12}]};
  const headlines=[{title:'TCS publishes a quarterly update',url:'https://example.com/news',published},
    {title:'Unrelated title',url:'https://example.com/elsewhere',published}];
  const list=rankedDecisions([row],{now,bars:()=>[{date:'2026-12-03',close:15}],companies:{TCS:stock},headlines});
  assert.equal(list[0].company.profitChange,-50);
  assert.equal(list[0].news.length,1);
  assert.equal(list[0].holding,true);
  assert.equal(list[0].action,'Verify company news');
  const result=decisionBrief(list,new Date(now).toISOString());
  assert.deepEqual(result.scope,['TCS']);
  assert.match(result.prompt,/"profitChange":-50/);
  assert.match(result.prompt,/"holding":true/);
  assert.doesNotMatch(result.prompt,/PRIVATE-THESIS|Unrelated title/);
  assert.ok(result.sources.some(s=>s.url==='https://example.com/filing'));
});

test('Portfolio valuation preserves observation dates, optional cost basis and private local model scope',()=>{
 const {valuePosition,decisionBrief}=require('../decision-desk.cjs');
 const observation={date:'2026-12-01',close:150};
 const position=valuePosition({quantity:2.5,unitCost:120},observation,'2026-12-14');
 assert.deepEqual(position,{quantity:2.5,unitCost:120,price:150,valuedOn:'2026-12-01',stale:true,value:375,cost:300,pnl:75,pnlPct:25});
 assert.equal(valuePosition({quantity:2},observation,'2026-12-02').pnl,null);
 assert.equal(valuePosition({unitCost:120},observation,'2026-12-02').value,null);
 assert.equal(valuePosition({quantity:2,unitCost:120},observation,'2026-11-30').value,null);
 assert.equal(valuePosition(undefined,observation,'2026-12-02'),null);
 const report=decisionBrief([{symbol:'TCS',kind:'stock',holding:true,position,news:[],macroEvidence:[]}],'2026-12-14');
 assert.match(report.prompt,/"pnlPct":25/);
 assert.doesNotMatch(report.prompt,/"quantity"|"unitCost"|"cost":300/);

 const {summarizePortfolio}=require('../decision-desk.cjs');
 const summary=summarizePortfolio([
  {symbol:'TCS',kind:'stock',currency:'INR',holding:true,exposure:'IT services',position:{value:10000,cost:8000}},
  {symbol:'NVDA',kind:'us',currency:'USD',holding:true,exposure:'Semiconductors',position:{value:200,cost:100}},
  {symbol:'INFY',kind:'stock',currency:'INR',holding:false,exposure:'IT services',position:null}
 ],85);
 assert.equal(summarizePortfolio([{kind:'us',holding:true,position:{value:200}}]).combinedInr,null);
 assert.equal(summary.holdingsCount,2);
 assert.equal(summary.valuedCount,2);
 assert.equal(summary.inr.value,10000);
 assert.equal(summary.usd.value,200);
 assert.equal(summary.combinedInr.value,27000);
 assert.equal(summary.combinedInr.cost,16500);
 assert.equal(summary.combinedInr.pnl,10500);
 assert.equal(summary.allocation[0].name,'Semiconductors');
});

test('Notebook Watchlist deduplicates by (instrument, symbol) across NSE and US',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desk-nb-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:150}));
 const prev={DESK_PRIVATE:process.env.DESK_PRIVATE,DESK_DB:process.env.DESK_DB,DESK_NOTE_KEY:process.env.DESK_NOTE_KEY};
 process.env.DESK_PRIVATE=dir;process.env.DESK_DB='sqlite';process.env.DESK_NOTE_KEY=crypto.randomBytes(32).toString('hex');
 t.after(()=>{for(const [k,v] of Object.entries(prev))if(v===undefined)delete process.env[k];else process.env[k]=v;});
 const {notebook}=require('../services.cjs');
 const nb=await notebook();
 try{
  await nb('save',{owner:'alice',kind:'Watchlist',symbol:'V',instrument:'stock',note:'NSE V'});
  await nb('save',{owner:'alice',kind:'Watchlist',symbol:'V',instrument:'us',note:'Visa US'});
  const book=await nb('save',{owner:'alice',kind:'Watchlist',symbol:'V',instrument:'us',note:'Duplicate US'});
  assert.equal(book.entries.length,2);
 }finally{
  nb.close();
 }
});
