'use strict';
const express=require('express'),fs=require('node:fs'),path=require('node:path');
const legacy=path.resolve(__dirname,'../stock-research'),assets=path.join(__dirname,'public');
function gateway(services,mode){
 const app=express();app.disable('x-powered-by');
 const api=(fn)=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).catch(next);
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
 app.use('/assets',express.static(assets,{index:false}));
 app.get('/health',api(async(req,res)=>{const checks=await Promise.all(Object.entries(services).map(async([name,s])=>{try{return [name,(await s.call('health')).ok===true];}catch{return [name,false];}}));res.status(checks.every(x=>x[1])?200:503).json({database:mode,version:require('./package.json').version,revision:process.env.DESK_REVISION||null,services:Object.fromEntries(checks)});}));
 for(const action of ['register','login'])app.post('/api/'+action,api(async(req,res)=>{
  const result=await services.identity.call(action,req.body);const {token:t,generation,...account}=result;
  res.cookie('desk_sid',t,{httpOnly:true,sameSite:'strict',path:'/',...(req.body.remember===true?{maxAge:account.expires-Date.now()}:{})});res.json(account);
 }));
 app.use(['/api','/scorer'],(req,res,next)=>services.identity.call('me',{token:token(req)}).then(user=>{req.user=user;next();},next));
 app.get('/api/me',(req,res)=>res.json(req.user));
 for(const action of ['logout','revoke'])app.post('/api/'+action,api(async(req,res)=>{await services.identity.call(action,{token:token(req)});res.clearCookie('desk_sid',{path:'/',sameSite:'strict',httpOnly:true});res.json({ok:true});}));
 app.get('/api/book',api(async(req,res)=>res.json(await services.notebook.call('list',{owner:req.user.username}))));
 for(const action of ['save','remove','preference'])app.post('/api/book/'+action,api(async(req,res)=>res.json(await services.notebook.call(action,{...req.body,owner:req.user.username}))));
 for(const action of ['stock','fund','search'])app.get('/api/'+action,api(async(req,res)=>res.json(await services.feeds.call(action,{symbol:req.query.symbol,q:req.query.q}))));
 app.get('/scorer/',(req,res)=>{
  const html=fs.readFileSync(path.join(legacy,'stock-scorer.html'),'utf8').replace("fetch(path,options)","fetch('/scorer'+path,options)").replaceAll("'stock-research-v1'","'desk-"+req.user.username+"-stock-research-v1'").replaceAll("'stock-recent'","'desk-"+req.user.username+"-stock-recent'").replaceAll('localStorage','sessionStorage');
  const view = req.query.view === 'desk' ? 'desk-embed' : 'lab-standalone';
  res.type('html').send(html.replace('<body>', '<body class="hosted '+view+'">').replace('</style>', '@font-face{font-family:"Barlow Semi Condensed";src:url("/assets/fonts/barlow-semi-condensed-600.ttf") format("truetype");font-weight:600;font-display:swap}</style>'));
 });
 app.get('/scorer/rulebook.md',(req,res)=>res.type('text/plain').sendFile(path.join(__dirname,'rulebook.md')));
 for(const action of ['status','dataset','diagnose','nse-tools'])app.get('/scorer/api/'+action,api(async(req,res)=>res.json(await services.scorer.call(action,{server:req.query.server}))));
 for(const action of ['universe','scan','stop','nse-call'])app.post('/scorer/api/'+action,api(async(req,res)=>res.json(await services.scorer.call(action,{...req.body,_token:req.get('X-Research-Token')}))));
 app.use((req,res)=>res.status(404).json({error:'Page not found.'}));
 app.use((err,req,res,next)=>{const status=err.status>=400&&err.status<=599?err.status:500;res.status(status).json({error:status===500?'Request failed.':err.message});});
 return app;
}
module.exports={gateway};
