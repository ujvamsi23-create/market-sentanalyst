'use strict';
const express=require('express'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const legacy=path.resolve(__dirname,'../stock-research'),assets=path.join(__dirname,'public');
function gateway(services,mode,learningCipher){
 const app=express();app.disable('x-powered-by');
 const api=(fn)=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).catch(next);
 const localAI=require('./local-ai.cjs').createLocalAI();
 const publicAI=Symbol('public morning research');
 const {createResearchSessions,clock}=require('./gemini.cjs');
 const {createMorningFeed,macroHeadlines,headlines}=require('./research-news.cjs');
 const marketContext=require('./market-context.cjs');
 const {createLearningPipeline}=require('./learning-pipeline.cjs');
 const collectionSources=require('./bounded-sources.cjs').createBoundedSources();
 const pipelineRoot=process.env.DESK_PRIVATE&&path.join(process.env.DESK_PRIVATE,'market-learning');
 const evidenceDirectory=pipelineRoot&&path.join(pipelineRoot,'public');
 const accountPipelines=new Map();
 const collectedSourceVersion={};
 let publicPipeline, pipelineRunning=false, collecting=false;
 let collection={state:'waiting',lastAttemptAt:null,lastSuccessAt:null,nextRetryAt:null};
 function accountPipeline(user){
  if(!pipelineRoot)return null;
  const key=createHash('sha256').update(user).digest('hex');
  if(!accountPipelines.has(key)){
   if(accountPipelines.size>=32)accountPipelines.delete(accountPipelines.keys().next().value);
   accountPipelines.set(key,createLearningPipeline({directory:path.join(pipelineRoot,'accounts',key),evidenceDirectory}));
  }
  return accountPipelines.get(key);
 }
 async function learningStatus(user){
  if(!pipelineRoot)return {available:false};
  try{return {available:true,...await accountPipeline(user).status(),collection};}
  catch{return {available:false,collection,error:'The local evidence store is unavailable.'};}
 }
 async function collectPublicEvidence(){
  const now=Date.now(), day=clock(now).day;
  if(!pipelineRoot||collecting||Date.parse(collection.nextRetryAt)>now)return;
  collecting=true;
  collection={...collection,state:'collecting',lastAttemptAt:new Date(now).toISOString()};
  let available=false, partial=false;
  try{
   publicPipeline||=createLearningPipeline({directory:evidenceDirectory});
   const [indexFeed,newsFeed]=await Promise.all([
    collectionSources.read('indices',async()=>({value:await marketContext.indices(),completedAt:new Date().toISOString()})),
    collectionSources.read('news',async()=>({value:await headlines(),completedAt:new Date().toISOString()}))
   ]);
   const market=indexFeed?.completedAt!==collectedSourceVersion.indices?indexFeed?.value:null;
   const news=newsFeed?.completedAt!==collectedSourceVersion.news?newsFeed?.value:null;
   const fetchedAt=indexFeed?.completedAt;
   const quotes=(market?.indices||[]).filter(row=>row.synthetic===false&&
    row.delivery?.startsWith('Public provider')&&Number.isFinite(row.price)&&row.currency==='INR')
    .map(row=>({provider:'Yahoo Finance',instrument:'INDEX:'+row.symbol,
     url:row.url,observedAt:row.asOf,fetchedAt,currency:'INR',kind:'quote',simulated:false,
     adjustmentPolicy:'Provider daily close field, latest session may be provisional',
     usageRights:'Local factual reference only; provider redistribution and training rights unverified',
     content:row.name+' index level '+row.price+' points on '+row.asOf+' (latest session may be provisional).'}));
   const articles=(news?.items||[]).slice(0,15).flatMap(row=>{
    if(typeof row.title!=='string'||!row.title.trim()||typeof row.publisher!=='string'||row.publisher.length>60||
       !/^https:\/\/news\.google\.com\//.test(row.url)||!Number.isFinite(Date.parse(row.published))||
       !Number.isFinite(news.fetchedAt))return [];
    const instrument=/\b(?:bank\s*nifty|nifty\s*bank)\b/i.test(row.title)?'INDEX:BANKNIFTY':
     /\bnifty\b/i.test(row.title)?'INDEX:NIFTY':null;
    if(!instrument)return [];
    return [{provider:'Google News RSS · '+(row.publisher||'Unknown publisher'),instrument,url:row.url,
     observedAt:new Date(row.published).toISOString(),publishedAt:new Date(row.published).toISOString(),
     fetchedAt:new Date(news.fetchedAt).toISOString(),currency:'INR',kind:'news',simulated:false,
     adjustmentPolicy:'Not applicable to headlines',usageRights:'RSS headline and reference only; redistribution and training rights unverified',
     content:row.title.trim().slice(0,400)}];
   });
   const results=await Promise.allSettled([...quotes,...articles].map(record=>publicPipeline.ingest([record])));
   available=results.some(result=>result.status==='fulfilled');
   partial=quotes.length<2||!news?.fetchedAt||results.some(result=>result.status==='rejected');
   if(market&&results.slice(0,quotes.length).every(result=>result.status==='fulfilled'))collectedSourceVersion.indices=fetchedAt;
   if(news&&results.slice(quotes.length).every(result=>result.status==='fulfilled'))collectedSourceVersion.news=newsFeed.completedAt;
  }catch{}
  finally{
   const afterClose=Date.parse(day+'T16:15:00+05:30');
   const nextDaily=afterClose>Date.now()?afterClose:afterClose+86400000;
   collection={...collection,state:available?(partial?'partial':'ready'):'retrying',
    lastSuccessAt:available?new Date().toISOString():collection.lastSuccessAt,
    nextRetryAt:new Date(partial||!available?Date.now()+60*60000:nextDaily).toISOString()};
   collecting=false;
  }
 }
 const editions=require('./public-editions.cjs').createPublicEditions(process.env.DESK_PRIVATE&&path.join(process.env.DESK_PRIVATE,'public-cache'));
 const {tick:tickMorning,opening:openingDigest}=createMorningFeed(headlines,Date.now,editions);
 const research=createResearchSessions({
  verify:t=>t===publicAI?true:services.identity.call('me',{token:t}),generate:localAI.generate,opening:openingDigest,editions
 });
 async function modelSession(token,user){
  const status=await localAI.status(user?.username);
  if(!status.ready)return status;
  research.localSession(publicAI,{username:'public morning research',expires:Infinity},status.model,true,true);
  if(user)research.localSession(token,user,status.model);
  return status;
 }
 async function requireModel(req){
  const status=await modelSession(token(req),req.user);
  if(!status.ready)throw Object.assign(Error(status.message),{status:503});
  return token(req);
 }
 async function aiStatus(force=false,sid,user){
  const status=await localAI.details(force,user?.username);
  if(status.ready){
   research.localSession(publicAI,{username:'public morning research',expires:Infinity},status.model,true,true);
   if(user)research.localSession(sid,user,status.model);
  }
  const day=clock(Date.now()).day;
  return {day,edition:editions.read(day,'edition'),patternReport:editions.read(day,'patternReport'),
   ...research.status(publicAI),...status,connected:status.ready,auto:true,geminiModels,
   ...(user?{learning:learner.status(user.username),pipeline:await learningStatus(user.username)}:{})};
 }
 const {createReleaseMonitor,inspectVcs,createCheckpoint}=require('./release-status.cjs');
 const releaseStatus=createReleaseMonitor();
 const {rankedDecisions,macroContext,chartRequest,chartEvidence,decisionBrief,summarizePortfolio}=require('./decision-desk.cjs');
 const {cachedQuote}=require('./feeds.cjs');
 const directory=require('./instruments.cjs').createDirectory();
 const {scanFundamentals,equityResearchBusy,warmEquityResearch}=require('./equity-research.cjs');
 const {createFundComparison}=require('./fund-comparison.cjs');
 const fundComparison=createFundComparison();
 const passiveFunds=createFundComparison({name:'passive-funds',fallback:require('./fund-starter.cjs').bundledPassive});
 const passiveTracking=require('./passive-tracking.cjs').createTracking();
 const optionsChain=require('./options-chain.cjs').createOptionsChain();
 const patterns=require('./patterns.cjs').createPatterns(now=>scanFundamentals(services,now));
 const brokerSessions=new Map();
 const usMarket=require('./us-market.cjs').createUsMarket();
 function brokerFor(req){
  const sid=token(req);
  if(!brokerSessions.has(sid))brokerSessions.set(sid,{owner:req.user.username,expires:req.user.expires,bridge:require('./broker-bridges.cjs').createBrokerBridges()});
  return brokerSessions.get(sid).bridge;
 }
 const clearExpired=setInterval(()=>{for(const [sid,b] of brokerSessions)if(b.expires<=Date.now())brokerSessions.delete(sid);},60000);
 clearExpired.unref();
 const nseInsights=require('./nse-insights.cjs').createNseInsights({
  patterns,
  marketContext:require('./market-context.cjs'),
  shortlistFn:()=>require('./equity-research.cjs').shortlist(services)
 });
 let autonomous=null;
 let advanceRunning=false,training=false,repairing=false;
 const updateGate=require('./update-gate.cjs').createUpdateGate({jobsIdle:async()=>{
  if(training||repairing||advanceRunning||pipelineRunning||collecting||patterns.busy()||localAI.busy()||equityResearchBusy(services)||
    fundComparison.status().busy||passiveFunds.status().busy||optionsChain.busy()||autonomous?.busy())return false;
  const status=await services.scorer.call('status');
  return status?.job?.running===false;
 }});
 app.locals.prepareUpdate=updateGate.prepare;
 app.locals.cancelUpdate=updateGate.cancel;
 const advance=async()=>{
  if(updateGate.paused()||training||repairing||advanceRunning)return;
  advanceRunning=true;
  try{
   directory.refresh();fundComparison.tick();passiveFunds.tick();warmEquityResearch(services);
   const scan=patterns.status();
   await Promise.allSettled([tickMorning(),modelSession().then(status=>status.ready&&research.tick(scan)),autonomous?.tick(),collectPublicEvidence()]);
  }finally{advanceRunning=false;}
 };
 const schedule=setInterval(advance,30000);schedule.unref();
 const token=req=>/(?:^|;\s*)desk_sid=([a-f0-9]{64})(?=;|$)/.exec(req.headers.cookie||'')?.[1]||'';
 app.use((req,res,next)=>{
  const host=req.get('host')||'';
  if(!/^(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(host)||(req.socket.localPort&&Number(host.split(':')[1])!==req.socket.localPort))return res.status(403).json({error:'Local host required.'});
  if(!['GET','HEAD'].includes(req.method)&&(req.get('origin')!=='http://'+host||!req.is('application/json')))return res.status(403).json({error:'Use the local application to submit changes.'});
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'"+(req.path==='/scorer/'?" 'unsafe-inline'":"")+"; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; object-src 'none'; form-action 'self'"});
  next();
 });
 app.use(express.json({limit:'120kb'}));
 app.get('/',(req,res)=>res.sendFile(path.join(assets,'index.html')));
 app.get('/pricing',(req,res)=>res.sendFile(path.join(assets,'pricing.html')));
 app.use('/assets',express.static(assets,{index:false}));
 app.get('/health',api(async(req,res)=>{const checks=await Promise.all(Object.entries(services).map(async([name,s])=>{try{return [name,(await s.call('health')).ok===true];}catch{return [name,false];}}));res.status(checks.every(x=>x[1])?200:503).json({database:mode,version:require('./package.json').version,revision:process.env.DESK_REVISION||null,services:Object.fromEntries(checks)});}));
 app.use(['/api','/scorer'],(req,res,next)=>{
  if(updateGate.enter(res))next();
  else res.set('Retry-After','10').status(503).json({error:'Parallax is applying a tested update. Try again shortly.'});
 });
 for(const action of ['register','login'])app.post('/api/'+action,api(async(req,res)=>{
  const result=await services.identity.call(action,req.body);const {token:t,generation,...account}=result;
  updateGate.activity();
  brokerSessions.delete(token(req));
  research.forget(token(req));
  res.cookie('desk_sid',t,{httpOnly:true,sameSite:'strict',path:'/',...(req.body.remember===true?{maxAge:account.expires-Date.now()}:{})});res.json(account);
 }));
 app.use(['/api','/scorer'],(req,res,next)=>services.identity.call('me',{token:token(req)}).then(user=>{
  req.user=user;
  // Drain scheduled reads before restarting, without extending the idle timer.
  if(req.method!=='GET'||req.get('X-Desk-Poll')!=='1')updateGate.activity();
  next();
 },next));
 app.get('/api/instruments',api(async(req,res)=>res.json(directory.find(req.query))));
 app.get('/api/research/fund-comparison', (req,res)=>res.json(fundComparison.tick()));
 app.post('/api/research/fund-comparison/refresh',(req,res)=>res.json(fundComparison.refresh()));
 app.get('/api/research/passive-funds',(req,res)=>res.json(passiveFunds.tick()));
 app.post('/api/research/passive-funds/refresh',(req,res)=>res.json(passiveFunds.refresh()));
 app.get('/api/research/passive-funds/disclosure',api(async(req,res)=>{
  const {data}=passiveFunds.status(),code=String(req.query.code||'');
  const row=data.items.find(item=>item.code===code);
  if(!row)return res.status(404).json({error:'This AMFI code is outside the passive catalogue.'});
  const [tracking,facts]=await Promise.all([
   passiveTracking.find(row,row.navDate||data.asOf),
   require('./market-context.cjs').fundProfile(code).catch(()=>null)
  ]);
  res.json({...tracking,facts:facts?{benchmark:facts.benchmark,aumCr:facts.aumCr,aumDate:facts.aumDate,
   expensePct:facts.totalExpenseRatioPct,expenseDate:facts.totalExpenseDate,sources:facts.sources}:null});
 }));
 app.get('/api/research/patterns',api(async(req,res)=>res.json(patterns.status())));
 app.get('/api/research/options-chain',api(async(req,res)=>res.json(await optionsChain.get(String(req.query.symbol||'').toUpperCase()))));
 app.get('/api/releases',api(async(req,res)=>res.json({...await releaseStatus(),managed:process.env.DESK_MANAGED==='1'})));
 app.get('/api/me',(req,res)=>res.json(req.user));
 for(const action of ['logout','revoke'])app.post('/api/'+action,api(async(req,res)=>{await services.identity.call(action,{token:token(req)});brokerSessions.delete(token(req));if(action==='revoke')for(const [sid,b] of brokerSessions)if(b.owner===req.user.username)brokerSessions.delete(sid);research.forget(token(req),req.user.username,action==='revoke');res.clearCookie('desk_sid',{path:'/',sameSite:'strict',httpOnly:true});res.json({ok:true});}));
 app.use('/api/ai',(req,res,next)=>{
  if(req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  next();
 });
 app.get('/api/ai/session',api(async(req,res)=>res.json(await aiStatus(req.query.refresh==='1',token(req),req.user))));
 app.post('/api/ai/settings',api(async(req,res)=>{
  localAI.configure(req.body||{},req.user.username);
  res.json(await aiStatus(true,token(req),req.user));
 }));
 const learner=require('./chat-learner.cjs').createLearner({root:learningCipher?process.env.DESK_PRIVATE:null,cipher:learningCipher});
 autonomous=require('./autonomous-agents.cjs').createAutonomousDesk({
  services,localAI,nseInsights,usMarket,
  shortlistFn:()=>require('./equity-research.cjs').shortlist(services),
  patterns,marketContext:require('./market-context.cjs'),editions,learner,releaseStatus,
  warmFn:async()=>{directory.refresh();await nseInsights.insights({refresh:true});warmEquityResearch(services);await patterns.status();}
 });
 const {createChat,geminiModels}=require('./market-chat.cjs');
 const chat=createChat({
  localAI,directory,stockQuote,instrumentEvidence,headlines,macroHeadlines,
  announcements:require('./research-news.cjs').announcements,
  indices:require('./market-context.cjs').indices,
  archive:()=>editions.read(clock(Date.now()).day,'news')?.items||[],
  learner,nseInsights,usMarket,evidenceLearning:accountPipeline,
  optionsSetup:sym=>autonomous.recommendOptions({symbol:sym,askAI:false})
 });
 app.post('/api/ai/chat',api(async(req,res)=>{
  const controller=new AbortController(),sid=token(req);
  res.once('close',()=>controller.abort());
  const report=await chat(req.body,controller,async()=>services.identity.call('me',{token:sid}),req.user.username);
  if(!controller.signal.aborted)res.json(report);
 }));
 app.post('/api/ai/chat/feedback',api(async(req,res)=>{
  const learning=learner.feedback({...(req.body||{}),user:req.user.username});
  res.json({learning});
 }));
 app.post('/api/ai/learning',api(async(req,res)=>{
  const learning=learner.configure(req.user.username,req.body||{});
  res.json({learning});
 }));
 app.get('/api/ai/learning/status',api(async(req,res)=>res.json(await learningStatus(req.user.username))));
 for(const action of ['evaluate','promote','rollback'])app.post('/api/ai/learning/'+action,api(async(req,res)=>{
  const pipeline=accountPipeline(req.user.username);
  if(!pipeline)throw Object.assign(Error('The local evidence store is unavailable.'),{status:503});
  if(pipelineRunning||training||repairing)throw Object.assign(Error('Local learning work is in progress.'),{status:429});
  pipelineRunning=true;
  try{
   if(action==='evaluate')await pipeline.evaluate();
   else if(action==='promote'){
    const {runId,candidateIndex}=req.body||{};
    if(typeof runId!=='string'||!/^[a-f0-9]{64}$/.test(runId)||!Number.isSafeInteger(candidateIndex))
     throw Object.assign(Error('Choose a valid evaluated candidate.'),{status:400});
    try{await pipeline.promote(runId,candidateIndex);}
    catch(error){
     if(error.message.startsWith('Candidate has no eligible'))error.status=409;
     throw error;
    }
   }else{
    try{await pipeline.rollback();}
    catch(error){
     if(error.message==='No previous learning configuration')error.status=409;
     throw error;
    }
   }
   res.json(await learningStatus(req.user.username));
  }finally{pipelineRunning=false;}
 }));
 app.post('/api/ai/learning/train',api(async(req,res)=>{
  if(training||repairing||pipelineRunning||localAI.busy()||autonomous?.busy())throw Object.assign(Error('Local AI or background tasks are busy. Try again shortly.'),{status:429});
  training=true;
  try{
   const {runSelfTrain}=require('../tools/self-train.cjs');
   const details=await localAI.details(false,req.user.username);
   const base=details.availableModels?.includes('qwen3.5:4b')?'qwen3.5:4b':null;
   if(!base)throw Object.assign(Error('Install the local Qwen 4B base model before rebuilding the preset.'),{status:409});
   const result=await runSelfTrain({privateDir:process.env.DESK_PRIVATE,baseModel:base,numCtx:details.settings.numCtx,temperature:details.settings.temperature,applyOllama:true});
   res.json({applied:result.applied,message:result.message,status:await aiStatus(true,token(req),req.user)});
  }finally{training=false;}
 }));
 app.get('/api/research/editions',api(async(req,res)=>res.json(editions.list(clock(Date.now()).day))));
 app.post('/api/ai/brief',api(async(req,res)=>{
  await requireModel(req);
  const preview=await research.run(publicAI,true);
  res.json({...await aiStatus(),preview});
 }));
 app.post('/api/ai/options-setup',api(async(req,res)=>{
  const body=req.body||{};
  const symbol=String(body.symbol||'NIFTY').trim().toUpperCase();
  if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(symbol))return res.status(400).json({error:'Invalid ticker.'});
  const isIdx=['NIFTY','BANKNIFTY','FINNIFTY'].includes(symbol);
  const isUs=usMarket.US_UNIVERSE.some(([s])=>s===symbol);
  if(isUs){
   const uq=await usMarket.stock(symbol,brokerFor(req)).then(q=>q.synthetic?null:q).catch(()=>null);
   return res.json(await autonomous.recommendOptions({
    symbol,targetMonthlyPct:Number(body.targetMonthlyPct)||2,
    spot:Number(body.spot)||uq?.price,dte:body.dte||21,iv:body.iv||0.26,
    currency:'$',lotOverride:100,askAI:body.askAI!==false,bars:uq?.history||[]
   }));
  }
  const [chain,quote]=await Promise.all([
   isIdx?nseInsights.indexChain(symbol).catch(()=>null):optionsChain.get(symbol).catch(()=>null),
   isIdx?require('./market-context.cjs').indexBySymbol(symbol).then(row=>row.synthetic?null:row).catch(()=>null):stockQuote(symbol).catch(()=>null)
  ]);
  const bars=quote?.history||patterns.bars(symbol)||[];
  res.json(await autonomous.recommendOptions({
   symbol,targetMonthlyPct:Number(body.targetMonthlyPct)||2,
   spot:Number(body.spot)||chain?.spot||quote?.price,dte:body.dte,iv:body.iv,
   askAI:body.askAI!==false,bars,chain
  }));
 }));
 async function instrumentEvidence(topic,symbol){
  if(topic==='fund'){
    const d=await require('./market-context.cjs').fundProfile(symbol);
    return {name:d.name,asOf:d.asOf,nav:d.nav,plan:d.plan,returns:d.returns,risk:d.risk,holdings:d.holdings,portfolioDate:d.portfolioDate,
      benchmark:d.benchmark,aumCr:d.aumCr,aumDate:d.aumDate,totalExpenseRatioPct:d.totalExpenseRatioPct,totalExpenseDate:d.totalExpenseDate,
      baseExpenseRatioPct:d.baseExpenseRatioPct,baseExpenseDate:d.baseExpenseDate,sources:d.sources,gaps:d.gaps};
  }
  const d=await require('./equity-research.cjs').equity(symbol,services);
  return {symbol:d.symbol,name:d.name,asOf:d.asOf,metrics:d.metrics,financials:(d.financials||[]).slice(-10),presetScores:d.presetScores||null,sources:d.sources,coverageNote:d.coverageNote};
 }
 app.post('/api/ai/search',api(async(req,res)=>res.json(await research.resolveSearch(await requireModel(req),req.body.kind,req.body.query,directory.find))));
 app.post('/api/ai/explain',api(async(req,res)=>res.json(await research.explain(await requireModel(req),req.body.topic,req.body.symbol,instrumentEvidence))));
 async function readDecisions(username){
  const now=Date.now();
  const [book,feed,news]=await Promise.all([services.notebook.call('list',{owner:username}),
   macroHeadlines(now).catch(()=>null),headlines(now).catch(()=>null)]);
  const watch=book.entries.filter(entry=>entry.kind==='Watchlist');
  const usSet=new Set(usMarket.US_UNIVERSE.map(([code])=>code));
  const cache=new Map(await Promise.all(watch.map(async entry=>{
   const kind=entry.instrument||(/^\d{5,7}$/.test(entry.symbol)?'fund':usSet.has(entry.symbol)?'us':'stock');
   if(kind==='us'){
    const cached=usMarket.cachedStock?usMarket.cachedStock(entry.symbol):null;
    const uq=cached;
    return [kind+':'+entry.symbol,uq&&!uq.synthetic?uq:null];
   }
   return [kind+':'+entry.symbol,await cachedQuote(kind,entry.symbol)];
  })));
  const lookup=(kind,symbol)=>{
   if(kind==='us'){
    const meta=usMarket.US_UNIVERSE.find(([code])=>code===symbol);
    return meta?{code:meta[0],name:meta[1],category:meta[2],kind:'us'}:null;
   }
   return directory.lookup(kind,symbol);
  };
  const macro=macroContext(feed,now);
  const setups=new Map((watch.length?patterns.status().items:[]).map(item=>[item.symbol,item]));
  const companies=watch.length?scanFundamentals(services,now).companies:undefined;
  const items=rankedDecisions(watch,{bars:patterns.bars,signal:symbol=>setups.get(symbol),lookup,
   cache,macro,headlines:[...(news?.items||[]),...(feed?.items||[])],companies,now});
  const fx=usMarket.cachedFx();
  return {asOf:new Date(now).toISOString(),revision:book.revision,macro,
   summary:summarizePortfolio(items,fx),
   items};
 }
 app.get('/api/ai/decision-desk',api(async(req,res)=>res.json(await readDecisions(req.user.username))));
 app.post('/api/ai/decision-review',api(async(req,res)=>{
  const sid=await requireModel(req);
  const queue=await readDecisions(req.user.username);
  if(queue.revision!==req.body.revision)throw Object.assign(Error('Your watchlist changed. Refresh the priorities and try again.'),{status:422});
  if(!queue.items.length)throw Object.assign(Error('Save at least one instrument to review.'),{status:422});
  res.json(await research.reviewDecisions(sid,decisionBrief(queue.items,queue.asOf)));
 }));
 app.post('/api/ai/macro',api(async(req,res)=>res.json(await research.reviewMacro(await requireModel(req),async()=>{
  const now=Date.now(),feed=await macroHeadlines(now).catch(()=>null);
  return {asOf:new Date(now).toISOString(),drivers:macroContext(feed,now)};
 }))));
 app.post('/api/ai/chart',api(async(req,res)=>{
  const selected=chartRequest(req.body);
  const us=req.body.market==='us';
  res.json(await research.reviewChart(await requireModel(req),async()=>{
   const quote=us?await usMarket.stock(selected.symbol,brokerFor(req)):await stockQuote(selected.symbol);
   return chartEvidence(selected,quote);
  }));
 }));
 app.get('/api/research/opening',api(async(req,res)=>res.json(await openingDigest())));
 app.get('/api/research/news',api(async(req,res)=>res.json(await require('./research-news.cjs').headlines())));
 app.get('/api/research/indices',api(async(req,res)=>{
  const mc=require('./market-context.cjs');
  const raw=String(req.query.symbols||'').trim();
  if(!raw)return res.json(await mc.indices());
  const picked=raw.split(',').map(s=>s.trim().toUpperCase()).filter(Boolean).slice(0,2);
  const resolveOne=sym=>{
    const inCatalog=mc.listIndianCatalog().some(x=>x.symbol===sym);
    return inCatalog?mc.indexBySymbol(sym):usMarket.indexBySymbol(sym);
  };
  const rows=await Promise.all(picked.map(resolveOne));
  res.json({indices:rows,primary:picked[0],secondary:picked[1]||null,defaultRegion:'India',checkedAt:new Date().toISOString()});
 }));
 app.get('/api/indices/catalog',api(async(req,res)=>{
  const mc=require('./market-context.cjs');
  res.json({
   defaultPrimary:'NIFTY',
   defaultSecondary:'BANKNIFTY',
   defaultRegion:'India',
   openSources:[
    'NSE India Public Archives & Option Chain',
    'AMFI / MFAPI.in Open NAV API',
    'Yahoo Finance Public Chart JSON (Keyless)',
    'Stooq Open EOD CSV (Keyless)',
    'Ollama Open-Weight Local LLMs + SQLite'
   ],
   items:[...mc.listIndianCatalog(),...usMarket.listIndexCatalog()]
  });
 }));
 app.get('/api/research/fund',api(async(req,res)=>{
  const symbol=String(req.query.symbol||'');
  const feed=await services.feeds.call('fund',{symbol}).catch(()=>null);
  res.json(await require('./market-context.cjs').fundProfile(symbol,feed));
 }));
 app.get('/api/research/equity',api(async(req,res)=>{
  const symbol=String(req.query.symbol||'').toUpperCase();
  if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(symbol))return res.status(400).json({error:'Invalid NSE ticker.'});
  res.json(await require('./equity-research.cjs').equity(symbol,services));
 }));
 app.get('/api/research/score',api(async(req,res)=>{
  const symbol=String(req.query.symbol||'').toUpperCase();
  if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(symbol))return res.status(400).json({error:'Invalid NSE ticker.'});
  const d=await require('./equity-research.cjs').equity(symbol,services);
  res.json({symbol:d.symbol,name:d.name,sector:d.sector,asOf:d.asOf,presetScores:d.presetScores,financials:d.financials,sources:d.sources,coverageNote:d.coverageNote});
 }));
 app.get('/api/research/shortlist',api(async(req,res)=>res.json(await require('./equity-research.cjs').shortlist(services))));
 app.get('/api/research/nse-insights',api(async(req,res)=>res.json(await nseInsights.insights({refresh:req.query.refresh==='1'}))));
 app.get('/api/research/index-chain',api(async(req,res)=>res.json(await nseInsights.indexChain(req.query.symbol||'NIFTY'))));
 app.get('/api/research/morning-brief',api(async(req,res)=>res.json(await autonomous.getMorningBrief({refresh:req.query.refresh==='1',withAI:req.query.ai==='1'}))));
 app.get('/api/agents/status',api(async(req,res)=>{
  const [diag,prop]=await Promise.all([autonomous.diagnose(),Promise.resolve(autonomous.proposals())]);
  res.json({...diag,proposals:prop.items,lastAgentRun:prop.lastRun});
 }));
 app.post('/api/agents/repair',api(async(req,res)=>{
  if(req.get('X-Desk-User')&&req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  if(repairing||training||autonomous.busy())return res.status(429).json({error:'Maintenance in progress. Try again shortly.'});
  repairing=true;
  try{res.json(await autonomous.repair({withAI:req.body?.withAI!==false}));}finally{repairing=false;}
 }));
 app.get('/api/vcs/status',api(async(req,res)=>res.json(await inspectVcs())));
 app.post('/api/vcs/checkpoint',api(async(req,res)=>{
  if(req.get('X-Desk-User')&&req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  res.json(await createCheckpoint({note:req.body?.note}));
 }));
 app.post('/api/brokers/check',api(async(req,res)=>{
  if(req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  res.json(await brokerFor(req).checkConnection(req.body?.provider));
 }));
 app.get('/api/brokers/status',api(async(req,res)=>res.json(brokerFor(req).status())));
 app.post('/api/brokers/config',api(async(req,res)=>{
  if(req.get('X-Desk-User')&&req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  if(req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  res.json(brokerFor(req).configure(req.body||{}));
 }));
 app.get('/api/us/instruments',api(async(req,res)=>res.json(usMarket.findUs({q:req.query.q,offset:Number(req.query.offset)||0}))));
 app.get('/api/us/stock',api(async(req,res)=>res.json(await usMarket.stock(req.query.symbol||'AAPL',brokerFor(req)))));
 app.get('/api/us/indices',api(async(req,res)=>res.json(await usMarket.indices())));
 app.get('/api/us/shortlist',api(async(req,res)=>res.json(await usMarket.shortlist())));
 app.get('/api/book',api(async(req,res)=>res.json(await services.notebook.call('list',{owner:req.user.username}))));
 for(const action of ['save','remove','holding','position','preference'])app.post('/api/book/'+action,api(async(req,res)=>{
  if(req.get('X-Desk-User')&&req.get('X-Desk-User')!==req.user.username)return res.status(409).json({error:'Account changed. Reload this page.'});
  res.json(await services.notebook.call(action,{...req.body,owner:req.user.username}));
 }));
 async function stockQuote(symbol,bridge=null){
  const signal=patterns.signal(symbol),bars=patterns.bars(symbol);
  const [row,brokerQuote]=await Promise.all([
   services.feeds.call('stock',{symbol}).catch(e=>{if(!bars.length)throw e;return null;}),
   bridge?.fetchIndianQuote?bridge.fetchIndianQuote(symbol).catch(()=>null):Promise.resolve(null)
  ]);
  const base=!row?{symbol,name:directory.lookup('stock',symbol)?.name||symbol,
    signal,history:bars,price:bars.at(-1).close,asOf:bars.at(-1).date,delivery:'Saved NSE daily bars',source:'NSE daily reports',url:'https://www.nseindia.com/all-reports'}:row;
  const joined=new Map((base.history||[]).map(r=>[r.date,r]));
  for(const bar of bars)joined.set(bar.date,bar);
  if(brokerQuote?.bar)joined.set(brokerQuote.bar.date,brokerQuote.bar);
  const history=[...joined.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if(brokerQuote){
   return {...base,signal,history,price:brokerQuote.price,asOf:brokerQuote.asOf,delivery:brokerQuote.delivery,source:brokerQuote.source,url:brokerQuote.url};
  }
  return {...base,signal,history};
 }
 app.get('/api/stock',api(async(req,res)=>{
  const symbol=String(req.query.symbol||'').toUpperCase();
  if(!/^[A-Z0-9&_-][A-Z0-9.&_-]{0,31}$/.test(symbol))return res.status(400).json({error:'Invalid NSE ticker.'});
  res.json(await stockQuote(symbol,brokerFor(req)));
 }));
 for(const action of ['fund','search'])app.get('/api/'+action,api(async(req,res)=>res.json(await services.feeds.call(action,{symbol:req.query.symbol,q:req.query.q}))));
 app.get('/scorer/',(req,res)=>{
  const html=fs.readFileSync(path.join(legacy,'stock-scorer.html'),'utf8').replace("fetch(path,options)","fetch('/scorer'+path,options)").replaceAll("'stock-research-v1'","'desk-"+req.user.username+"-stock-research-v1'").replaceAll("'stock-recent'","'desk-"+req.user.username+"-stock-recent'").replaceAll('localStorage','sessionStorage');
  const view = req.query.view === 'desk' ? 'desk-embed' : 'lab-standalone';
  res.type('html').send(html.replace('<body>', '<body class="hosted '+view+'">').replace('</style>', '@font-face{font-family:"Barlow Semi Condensed";src:url("/assets/fonts/barlow-semi-condensed-600.ttf") format("truetype");font-weight:600;font-display:swap}</style>'));
 });
 app.get('/scorer/rulebook.md',(req,res)=>res.type('text/plain').sendFile(path.join(__dirname,'rulebook.md')));
 for(const action of ['status','dataset','diagnose','nse-tools'])app.get('/scorer/api/'+action,api(async(req,res)=>res.json(await services.scorer.call(action,{server:req.query.server}))));
 for(const action of ['universe','scan','stop','score','nse-call'])app.post('/scorer/api/'+action,api(async(req,res)=>res.json(await services.scorer.call(action,{...req.body,_token:req.get('X-Research-Token')}))));
 app.use((req,res)=>res.status(404).json({error:'Page not found.'}));
 app.use((err,req,res,next)=>{const status=err.status>=400&&err.status<=599?err.status:500;res.status(status).json({error:status===500?'Request failed.':err.type==='entity.parse.failed'?'Invalid JSON request.':err.message});});
 return app;
}
module.exports={gateway};
