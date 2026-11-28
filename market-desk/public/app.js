'use strict';
const h=React.createElement,{useState:state,useEffect:effect,useRef:ref}=React;
const tabs=['Stocks','Scorer','Funds','Swing','Options','Notebook','Account'];
const titles={Stocks:['Equity prices','Look up an NSE ticker and inspect the latest available price and daily closes.'],Scorer:['Investment scorer','Run the original research workflows, inspect rule outcomes and rank the loaded universe.'],Funds:['Mutual funds','Find an Indian scheme by name or AMFI code and inspect its published NAV.'],Swing:['Swing workbench','Read price trends and size a cash-equity position against a stop.'],Options:['Options payoff','Model up to four legs on the same underlying and expiry.'],Notebook:['Trading notebook','Keep a watchlist and record the reasons behind your trades.'],Account:['Your account','Review local sign-ins, stored preferences and service availability.']};
const fmt=x=>x==null?'—':Number.isFinite(x)?new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(x):'Unbounded';
const navFmt=x=>new Intl.NumberFormat('en-IN',{maximumFractionDigits:5}).format(x);
const when=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'First sign-in';
const dateLabel=x=>x?.includes('T')?when(x):x;
async function api(url,body){
 const res=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await res.json();if(!res.ok){if(res.status===401&&!['/api/login','/api/register','/api/me'].includes(url))window.dispatchEvent(new Event('desk-signout'));throw Error(data.error||'Request failed.');}return data;
}
const button=(label,onClick,cls='ghost',extra={})=>h('button',{type:'button',className:cls,onClick,...extra},label);
const submit=(label,busy)=>h('button',{className:'btn',type:'submit',disabled:busy},busy?'Working…':label);
const card=(title,...children)=>h('section',{className:'card'},title?h('h2',null,title):null,...children);
const stat=(name,v)=>h('div',{className:'stat'},h('small',null,name),h('strong',null,v));
const msg=s=>s?h('p',{className:'msg',role:'status'},s):null;
const input=(name,value,onChange,props={})=>h('label',null,name,h('input',{value,onChange:e=>onChange(e.target.value),...props}));
const select=(name,value,onChange,options)=>h('label',null,name,h('select',{value,onChange:e=>onChange(e.target.value)},options.map(o=>h('option',{key:o,value:o},o))));
const table=(heads,rows)=>h('div',{className:'tablewrap'},h('table',null,h('thead',null,h('tr',null,heads.map(x=>h('th',{key:x},x)))),h('tbody',null,rows.map((row,i)=>h('tr',{key:i},row.map((v,j)=>h('td',{key:j},v)))))));
function Login({onUser}){
 const [register,R]=state(false),[username,U]=state(''),[password,P]=state(''),[remember,M]=state(false),[busy,B]=state(false),[err,E]=state('');
 async function send(e){e.preventDefault();B(true);E('');try{onUser(await api('/api/'+(register?'register':'login'),{username,password,remember}));}catch(x){E(x.message);}finally{B(false);}}
 return h('main',{className:'login'},h('span',{className:'kicker'},'Private research workspace'),h('h1',null,register?'Create your desk':'Open your desk'),h('p',{className:'muted'},'Your account, watchlist and journal stay on this computer.'),h('form',{onSubmit:send},input('Username',username,U,{autoComplete:'username',required:true,pattern:'[A-Za-z0-9_.\\-]{3,40}',title:'3–40 letters, numbers, periods, hyphens or underscores'}),input('Password',password,P,{type:'password',required:true,minLength:register?12:1,maxLength:256,autoComplete:register?'new-password':'current-password'}),register?h('small',null,'Use at least 12 characters.'):null,h('label',{className:'check'},h('input',{type:'checkbox',checked:remember,onChange:e=>M(e.target.checked)}),'Remember this session for 30 days'),msg(err),submit(register?'Create account':'Sign in',busy)),button(register?'Use an existing account':'Create a local account',()=>{R(!register);E('');P('');},'tab'));
}
function useLoad(kind,initial){
 const [query,Q]=state(initial),[data,D]=state(null),[busy,B]=state(false),[error,E]=state(''),request=ref(0);
 async function load(value=query){
  const id=++request.current;Q(value);B(true);E('');D(null);
  try{const result=await api('/api/'+kind+'?symbol='+encodeURIComponent(value.trim()));if(id===request.current)D(result);}catch(x){if(id===request.current)E(x.message);}finally{if(id===request.current)B(false);}
 }
 effect(()=>{load(initial);return ()=>{request.current++;};},[initial,kind]);return {query,Q,data,busy,error,load};
}
function Sizes(){
 const [c,C]=state('100000'),[r,R]=state('1'),[e,E]=state('1000'),[s,S]=state('970');
 const plan=DeskMath.position(+c,+r,+e,+s);
 return card('Position size',h('p',{className:'muted'},'Long cash equity, whole shares. Gaps and trading costs can increase the realised loss.'),h('div',{className:'gridform'},input('Capital (₹)',c,C,{type:'number'}),input('Risk per trade (%)',r,R,{type:'number',step:'any'}),input('Planned entry (₹)',e,E,{type:'number',step:'any'}),input('Stop price (₹)',s,S,{type:'number',step:'any'})),plan?h('div',{className:'stats'},stat('Shares',fmt(plan.qty)),stat('Risk at stop','₹'+fmt(plan.risk)),stat('Capital used','₹'+fmt(plan.cost))):msg('Enter positive amounts, a risk of up to 100% and a stop below entry.'));
}
function Market({fund=false,swing=false,watch}){
 const info=useLoad(fund?'fund':'stock',fund?'119018':'TCS'),{data}=info;
 const [term,T]=state(''),[results,S]=state(null),[busy,B]=state(false),[warning,W]=state(''),[note,N]=state(''),[auto,A]=state(false);
 effect(()=>{
  if(!auto||!data||info.query.trim().toUpperCase()!==data.symbol)return;
  const id=setInterval(()=>{if(!document.hidden)info.load(data.symbol);},fund?3600000:60000);
  return ()=>clearInterval(id);
 },[auto,data,info.query,fund]);
 const searchID=ref(0);
 async function search(e){e.preventDefault();const id=++searchID.current;B(true);W('');S(null);try{const x=await api('/api/search?q='+encodeURIComponent(term));if(id===searchID.current)S(x);}catch(x){if(id===searchID.current)W(x.message);}finally{if(id===searchID.current)B(false);}}
 const shortcuts=fund?['119018','118955']:['TCS','INFY','HCLTECH','TECHM','WIPRO'];
 const stats=data?DeskMath.metrics(data.history):null;
 return h(React.Fragment,null,fund?card('Find a scheme',h('form',{className:'row',onSubmit:search},input('Scheme name',term,T,{placeholder:'e.g. HDFC Flexi Cap',minLength:2,required:true}),submit('Search',busy)),msg(warning),results?h('div',null,h('small',null,results.delivery),results.items.length?results.items.map(x=>h('div',{key:x.code,className:'entry'},button(x.name+' · '+x.code,()=>{info.load(x.code);N('');},'pill'))):h('p',null,'No matching schemes in this result.')):null):null,
 h('div',{className:'grid'},card(fund?'Scheme NAV':'NSE equity',h('form',{className:'row',onSubmit:e=>{e.preventDefault();N('');info.load();}},input(fund?'AMFI scheme code':'Ticker symbol',info.query,info.Q,{required:true,placeholder:fund?'119018':'TCS'}),submit('Refresh',info.busy)),h('label',{className:'check'},h('input',{type:'checkbox',checked:auto,onChange:e=>A(e.target.checked)}),fund?'Refresh hourly while open':'Refresh every minute while open'),h('div',{className:'tools'},shortcuts.map(x=>h('button',{className:'pill',key:x,onClick:()=>{info.load(x);N('');}},x))),msg(info.error),
 data?h('div',null,h('h3',null,data.name),h('div',{className:'stats'},stat(fund?'NAV per unit':'Price','₹'+(fund?navFmt(data.price):fmt(data.price))),stat('Daily change',stats.change==null?'—':fmt(stats.change)+'%')),h('p',null,h('strong',null,data.delivery),' · ',dateLabel(data.asOf)),h('p',{className:'muted'},h('a',{href:data.url,target:'_blank',rel:'noreferrer'},data.source)),h(DeskCharts.PriceHistory,{key:data.symbol,rows:data.history,fund}),h('details',null,h('summary',null,'Latest observations'),table(['Date','₹ per '+(fund?'unit':'share')],data.history.slice(-10).reverse().map(x=>[x.date,fund?navFmt(x.close):fmt(x.close)]))),h('div',{className:'tools'},button('Save to watchlist',async()=>{try{await watch(data.symbol,data.name);N('Saved to your watchlist.');}catch(x){N(x.message);}})),msg(note)):null),
 swing?card('Trend indicators',h('p',{className:'muted'},'Calculated from available, unadjusted daily closes. Corporate actions can distort comparisons.'),stats?h('div',null,h('div',{className:'stats'},stat('20-session SMA',fmt(stats.sma20)),stat('50-session SMA',fmt(stats.sma50)),stat('14-session RSI',fmt(stats.rsi))),h('p',null,'Observations: '+data.history.length+' · Last dated close: '+data.history.at(-1).date)):msg(info.busy?'Loading history…':'Price history unavailable.')):null),
 swing?h(Sizes):null);
}
function Options(){
 const [spot,U]=state('25000'),[lot,L]=state('1'),[legs,A]=state([{type:'call',side:'buy',strike:'25000',premium:'150',qty:'1'}]);
 function change(i,key,value){A(legs.map((l,j)=>i===j?{...l,[key]:value}:l));}
 const computed=DeskMath.expiry(legs.map(l=>({...l,strike:Number(l.strike||NaN),premium:Number(l.premium===''?NaN:l.premium),qty:Number(l.qty)})),+spot,+lot);
 return h(React.Fragment,null,card('Expiry scenario',h('p',{className:'muted'},'Enter your own premiums and verified contract lot size. Results show gross expiry P&L in rupees. Fees, taxes, early exits and margin are excluded.'),h('div',{className:'row'},input('Reference spot (₹)',spot,U,{type:'number',min:0,step:'any'}),input('Units per lot',lot,L,{type:'number',min:1})),legs.map((l,i)=>h('div',{className:'leg',key:i},select('Option',l.type,v=>change(i,'type',v),['call','put']),select('Side',l.side,v=>change(i,'side',v),['buy','sell']),...['strike','premium','qty'].map((key,j)=>h('label',{key},['Strike','Premium per unit','Lots'][j],h('input',{type:'number',step:key==='qty'?1:'any',value:l[key],onChange:e=>change(i,key,e.target.value)}))),button('Remove',()=>A(legs.filter((_,j)=>j!==i)),'ghost',{disabled:legs.length===1}))),button('Add leg',()=>A([...legs,{...legs[0]}]),'ghost',{disabled:legs.length>=4})),
 computed?h('div',{className:'grid'},card('Payoff limits',h('div',{className:'stats'},stat('Maximum profit',fmt(Math.max(0,computed.best))),stat('Maximum loss',fmt(Math.max(0,-computed.worst)))),h('p',null,'Break-even spot (₹): '+(computed.roots.map(fmt).join(', ')||'None')),computed.flatZero?h('p',null,'The payoff is zero across a range of spots.'):null),card('Spot at expiry',h(DeskCharts.Payoff,{rows:computed.chart}),table(['Underlying (₹)','Gross P&L (₹)'],computed.levels.map(r=>[fmt(r.spot),h('strong',{className:r.pnl<0?'negative':'positive'},fmt(r.pnl))])))):msg('Check the strike, lot size, quantities and premiums.'));
}
function Notebook({book,update}){
 const [kind,K]=state('Watchlist'),[symbol,S]=state(''),[note,N]=state(''),[err,E]=state(''),[busy,B]=state(false);
 async function run(fn){B(true);E('');try{await fn();}catch(x){E(x.message);}finally{B(false);}}
 return h('div',{className:'grid'},card('New entry',h('form',{onSubmit:e=>{e.preventDefault();run(async()=>{await update('save',{kind,symbol:symbol.trim().toUpperCase(),note});S('');N('');});}},select('Entry type',kind,K,['Watchlist','Journal']),input('Symbol or scheme code',symbol,S,{required:true,maxLength:32}),h('label',null,'Trade thesis or note',h('textarea',{value:note,maxLength:3000,onChange:e=>N(e.target.value)})),h('div',{className:'tools'},submit('Save entry',busy))),msg(err)),card('Saved entries · '+book.entries.length,book.entries.length?book.entries.map(x=>h('article',{className:'entry',key:x.id},h('small',null,x.kind+' · '+when(x.when)),h('h3',null,x.symbol),h('p',null,x.note),button('Remove entry',()=>run(()=>update('remove',{id:x.id})),'pill',{disabled:busy}))):h('p',{className:'muted'},'Your saved symbols and journal entries appear here.')));
}
function Account({user,book,update,onExit}){
 const [health,H]=state(null),[err,E]=state('');effect(()=>{fetch('/health').then(r=>r.json()).then(H).catch(()=>E('Health check unavailable.'));},[]);
 async function run(fn){E('');try{await fn();}catch(x){E(x.message);}}
 return h('div',{className:'grid'},card(user.username,h('p',null,'Signed in '+when(user.login)),h('p',null,'Previous login: '+when(user.previousLogin)),select('Open this section after sign-in',book.home,v=>run(()=>update('preference',{home:v})),tabs),h('div',{className:'tools'},button('Sign out',()=>run(()=>onExit('logout'))),button('Sign out all sessions',()=>run(()=>onExit('revoke')))),msg(err)),card('Recent sign-ins',table(['Time in India'],user.logins.map(x=>[when(x)]))),card('Local services',health?h('div',null,h('p',null,'Storage: '+(health.database==='mongo'?'MongoDB':'SQLite offline mode')),h('p',{className:'muted'},'Version '+(health.version||'1.0.0')+(health.revision?' · '+health.revision.slice(0,10):'')),table(['Service','Status'],Object.entries(health.services).map(([k,v])=>[k,v?'Ready':'Unavailable']))):'Checking…'));
}
function ScorerSection(){
 const [workflow,choose]=state('');
 const choices=[
  ['growth','MDSPORT','Growth momentum','Review five years of sales, profit, margins, return on capital and tax. Each annual value contributes to a score out of 100.','Score a company'],
  ['trend','MPTDS','Trend sustainability','Check whether price, tax, dividends and sales rose consistently. Compare moderate and strict settings over five to ten years.','Check a trend'],
  ['ranking','NSE universe','Stock rankings','Filter the loaded companies by research status, inspect missing evidence and export the ranked table.','Browse rankings']
 ];
 const url=workflow?'/scorer/#'+workflow:'/scorer/';
 return h(React.Fragment,null,workflow?h('div',{className:'tools'},button('Back to scoring choices',()=>choose(''))):h('div',{className:'grid'},choices.map(([id,code,title,detail,action])=>h('section',{className:'card score-choice',key:id},h('small',{className:'kicker'},code),h('h2',null,title),h('p',null,detail),button(action,()=>choose(id),'btn')))),
 h('div',{className:'tools'},h('a',{href:'/scorer/rulebook.md',target:'_blank',rel:'noopener'},'Read scoring rules'),h('a',{href:url,target:'_blank',rel:'noopener'},'Open full scorer')),
 workflow?h('iframe',{key:workflow,title:'Company scoring workspace',src:url}):null);
}
function App(){
 const [user,U]=state(null),[ready,R]=state(false),[tab,T]=state('Stocks'),[book,B]=state(null),[error,E]=state('');
 function out(){U(null);B(null);E('');T('Stocks');}
 effect(()=>{api('/api/me').then(U).catch(x=>{if(!/sign in|session expired/i.test(x.message))E(x.message);}).finally(()=>R(true));window.addEventListener('desk-signout',out);return ()=>window.removeEventListener('desk-signout',out);},[]);
 effect(()=>{let active=true;if(user){api('/api/book').then(b=>{if(active){B(b);T(b.home);E('');}}).catch(x=>{if(active)E(x.message);});}return ()=>{active=false;};},[user]);
 async function update(action,body){const updated=await api('/api/book/'+action,body);B(updated);return updated;}
 async function onExit(action){await api('/api/'+action,{});out();}
 const watch=(symbol,note)=>update('save',{kind:'Watchlist',symbol,note});
 return h(React.Fragment,null,h('header',{className:'mast'},h('span',{className:'brand'},h('b',null,'Indian'),' Market Desk'),h('span',{className:'badge'},user?user.username:'Local workstation')),!ready?h('p',{className:'shell'},'Opening local workspace…'):!user?h(React.Fragment,null,msg(error),h(Login,{onUser:U})):h('main',{className:'shell'},h('nav',{'aria-label':'Research sections'},tabs.map(t=>h('button',{key:t,'aria-current':tab===t?'page':undefined,onClick:()=>T(t)},t))),h('div',{className:'hero'},h('span',{className:'kicker'},'India / '+tab),h('h1',null,titles[tab][0]),h('p',null,titles[tab][1])),msg(error),!book?h('p',null,'Loading account data…'):tab==='Stocks'?h(Market,{key:'equity',watch}):tab==='Funds'?h(Market,{key:'fund',fund:true,watch}):tab==='Swing'?h(Market,{key:'swing',swing:true,watch}):tab==='Options'?h(Options):tab==='Scorer'?h(ScorerSection):tab==='Notebook'?h(Notebook,{book,update}):h(Account,{user,book,update,onExit}),h('footer',null,'Indian Market Desk · INR · Asia/Kolkata')));
}
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
