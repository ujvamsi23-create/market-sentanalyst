'use strict';
const h=React.createElement,{useState:state,useEffect:effect,useRef:ref}=React;
const tabs=['Morning','AIDesk','Stocks','Scorer','Funds','US','Swing','Options','Calculator','Watchlist','Notebook','Account'];
const navGroups=[['Markets',['Morning','Stocks','Funds','US']],['Research',['AIDesk','Scorer','Swing','Options','Calculator']],['Personal',['Watchlist','Notebook','Account']]];

const sections = {
  Morning:['Morning wire','Market intelligence','Overnight India & US cues, benchmark moves and swing setups ahead of the opening bell.'],
  AIDesk:['AI desk','Decision desk','Ask about markets, review holdings and explore macro trends.'],
  Calculator:['Scenario & Tax lab','Portfolio & cross-border tools','India↔US & US Citizen capital gains/DTAA/LRS/NIIT tax calculator plus wealth & loan scenarios.'],
  Stocks: ['Equity tape', 'NSE equities', 'Inspect price action, company results and market benchmarks.'],
  US: ['US markets', 'Wall Street · USD', 'S&P 500, NASDAQ, US mega-caps & ETFs with TradingView tools, USD options and India↔US tax workflows.'],
  Scorer: ['Signal lab', 'Fundamental research', 'Score financial growth, test long-term trends and screen listed equities.'],
  Funds: ['Fund explorer', 'Mutual funds', 'Compare funds by category or look up a scheme by name or AMFI code.'],
  Swing: ['Swing desk', 'Technical research', 'Review daily setups and size an equity position against your stop.'],
  Options: ['Payoff studio', 'Derivatives (NSE & US)', 'Build multi-leg options strategies with live NSE/US setups, 2%/month AI architect, Greeks and scenario shocks.'],
  Watchlist: ['Watchlist','Personal research','Track NSE equities, US stocks, mutual funds and held positions.'],
  Notebook: ['Field notes', 'Research journal', 'Keep trade theses and observations alongside your saved instruments.'],
  Account: ['System console', 'Account', 'Review sign-ins, autonomous AI self-repair, background agents and Git version control.']
};
const iconPaths = {
  Morning:'M3 16h18M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2m16-2-2 2M4 20h16',
  AIDesk:'M4 19V5h16v14H4zM8 9h8M8 13h5M8 16h3',
  Stocks:'M3 18h18M5 15l5-6 4 3 6-8', US:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm-7 10h14M12 2c2.5 2.7 4 6.2 4 10s-1.5 7.3-4 10c-2.5-2.7-4-6.2-4-10s1.5-7.3 4-10z',
  Scorer:'M3 17l4-1 3-12 4 16 3-10 4-2',
  Funds:'M4 8l8-5 8 5v2H4zM6 12v6m6-6v6m6-6v6M3 21h18',
  Swing:'M5 4v15m7-17v15m7-11v15M3 8h4v6H3zM10 5h4v6h-4zM17 12h4v5h-4z',
  Watchlist:'m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z',
  Options:'M3 20h18M4 16h5l7-10h4',Notebook:'M5 4h14v16H5zM3 8h4m-4 4h4m-4 4h4m3-7h6m-6 4h5',
  Account:'M4 5h16v13H4zM7 9l2 2-2 2m4 0h4M9 21h6', user:'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M5 20v-2a7 5 0 0 1 14 0v2',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  menu:'M3 5h18M3 12h18M3 19h18',
  Calculator:'M6 3h12v18H6zM9 7h6M9 11h1m4 0h1m-6 3h1m4 0h1m-6 3h1m4 0h1',
  lock:'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3'
};
function Icon({name}){
  return h('svg',{className:'glyph',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.65,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:iconPaths[name]}));
}
function Brand(){
  return h('span',{className:'brand'},h('span',{className:'brand-mark','aria-hidden':true}),'PARALLAX');
}
function QuickSearch({inspect,onOpenSection,onOpenOptions,onOpenSwing,close}){
  const dialog=ref(null),[kind,setKind]=state('stock'),[target,setTarget]=state('inspect');
  effect(()=>{dialog.current.showModal();},[]);
  effect(()=>{dialog.current.querySelector('input')?.focus();},[kind]);
  function pick(row){
    dialog.current.close();
    if((kind==='stock'||kind==='us')&&target==='options')onOpenOptions(row.code);
    else if(kind==='stock'&&target==='swing')onOpenSwing(row.code);
    else inspect(row.code,kind);
  }
  function jump(sec){
    dialog.current.close();
    onOpenSection(sec);
  }
  return h('dialog',{ref:dialog,className:'quick-search','aria-labelledby':'quick-title',onClose:close},
    h('header',null,h('h2',{id:'quick-title'},'Search & jump'),button('Close',()=>dialog.current.close(),'pill')),
    h('div',{className:'tools'},
      [['stock','NSE Equities'],['fund','Mutual funds'],['us','US Stocks & ETFs']].map(([k,lbl])=>button(lbl,()=>setKind(k),'pill',{key:k,'aria-pressed':kind===k})),
      (kind==='stock'||kind==='us')&&h('span',{className:'muted'},'Open in:'),
      kind==='stock'&&[['inspect','Equity'],['swing','Swing'],['options','Options']].map(([id,label])=>
        button(label,()=>setTarget(id),'pill',{key:id,'aria-pressed':target===id})),
      kind==='us'&&[['inspect','US Markets'],['options','USD Options']].map(([id,label])=>
        button(label,()=>setTarget(id),'pill',{key:id,'aria-pressed':target===id}))),
    h(InstrumentPicker,{key:kind,kind,filters:kind==='fund',label:kind==='stock'?'Company or NSE ticker':kind==='us'?'US ticker (AAPL, NVDA, SPY)':'Scheme or AMFI code',onPick:pick}),
    h('div',{className:'quick-jump'},h('small',{className:'muted'},'Jump to section:'),
      h('div',{className:'tools'},['Morning','AIDesk','Stocks','Funds','US','Options','Calculator','Watchlist'].map(sec=>
        button(sections[sec][0],()=>jump(sec),'pill',{key:sec})))));
}
function Header({user,onSearch,onAccount}){
  const [now,setNow]=state(()=>new Date());
  effect(()=>{const id=setInterval(()=>setNow(new Date()),30000);return ()=>clearInterval(id);},[]);
  const clock=now.toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'});
  return h('header',{className:'mast'+(user?'':' mast-login')},h(Brand),
    user&&h('button',{type:'button',className:'search-trigger',onClick:onSearch,'aria-label':'Search stocks and funds','aria-haspopup':'dialog','aria-keyshortcuts':'Control+K Meta+K'},
      h(Icon,{name:'search'}),h('span',null,'Search stocks and funds'),h('kbd',null,/Mac/.test(navigator.platform)?'⌘ K':'Ctrl K')),
    h('div',{className:'mast-meta'},user&&h(ReleaseNotice,{user,key:user.username}),h('time',{dateTime:now.toISOString()},clock+' IST'),
      user?h('button',{type:'button',className:'user-chip','aria-label':'Account settings for '+user.username,onClick:onAccount},h(Icon,{name:'user'}),h('span',null,user.username)):
        h('span',{className:'user-chip'},h(Icon,{name:'lock'}),'Local terminal')));
}
const investorTabs=new Set(['Morning','Stocks','Funds','US','AIDesk','Calculator','Watchlist','Notebook','Account']);
function Rail({tab,onTab,proMode,onToggleMode}){
  const [expanded,toggle]=state(false),menu=ref(null);
  effect(()=>toggle(false),[tab]);
  function visit(section){toggle(false);onTab(section);}
  function escape(e){if(e.key==='Escape'&&expanded){toggle(false);menu.current.focus();}}
  const groups=proMode?navGroups:navGroups.map(([g,names])=>[g,names.filter(t=>investorTabs.has(t)||t===tab)]).filter(([,names])=>names.length);
  return h('aside',{className:'rail',onKeyDown:escape},
    h('div',{className:'mobile-rail'},
      h('button',{ref:menu,type:'button',className:'mobile-menu','aria-expanded':expanded,'aria-controls':'work-nav',onClick:()=>toggle(!expanded)},h(Icon,{name:'menu'}),expanded?'Close menu':'All sections'),
      h('span',{className:'mobile-section'},tab==='Calculator'?'Calculator':sections[tab]?.[0])),
    h('nav',{id:'work-nav',className:'work-nav','aria-label':'Research sections'},
      h('div',{className:'tools',role:'group','aria-label':'Workspace complexity mode'},
        button('Pro Quant',()=>onToggleMode(true),'pill',{'aria-pressed':proMode}),
        button('Investor view',()=>onToggleMode(false),'pill',{'aria-pressed':!proMode})),
      groups.map(([group,names])=>
      h('div',{className:'nav-group',key:group},h('div',{className:'rail-label'},group),names.map(t=>
        h('button',{type:'button',className:'navitem',key:t,'aria-current':tab===t?'page':undefined,onClick:()=>visit(t)},h(Icon,{name:t}),sections[t][0]))))),
    h(Research.RailBrief,{onOpen:()=>visit('Morning')}));
}
const fmt=x=>x==null?'—':Number.isFinite(x)?new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(x):'Unbounded';
const navFmt=x=>new Intl.NumberFormat('en-IN',{maximumFractionDigits:5}).format(x);
const when=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'First sign-in';
const dateLabel=x=>x?.includes('T')?when(x):x;
function exportCsv(filename,headers,rows){
  const cell=x=>{let s=String(x??'');if(typeof x==='string'&&/^\s*[=+@\-\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const csv='\ufeff'+[headers,...rows].map(r=>r.map(cell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function api(url,body,owner,poll=false){
 const read=poll?{headers:{'X-Desk-Poll':'1'}}:{};
 const res=await fetch(url,body===undefined?read:{method:'POST',headers:{'Content-Type':'application/json',...(owner?{'X-Desk-User':owner}:{})},body:JSON.stringify(body)})
   .catch(()=>{throw Error('The local desk is reconnecting. Try again when the server is ready.');});
 const data=await res.json();if(!res.ok){if(res.status===401&&!['/api/login','/api/register','/api/me'].includes(url))window.dispatchEvent(new Event('desk-signout'));throw Error(data.error||'Request failed.');}return data;
}
const button=(label,onClick,cls='ghost',extra={})=>h('button',{type:'button',className:cls,onClick,...extra},label);
const submit=(label,busy)=>h('button',{className:'btn',type:'submit',disabled:busy},busy?'Working…':label);
const card=(title,...children)=>h('section',{className:'card'},title?h('h2',null,title):null,...children);
const stat=(name,v)=>h('div',{className:'stat'},h('small',null,name),h('strong',null,v));
const msg=s=>s?h('p',{className:'msg',role:'status'},s):null;
const input=(name,value,onChange,props={})=>h('label',null,name,h('input',{value,onChange:e=>onChange(e.target.value),...props}));
const select=(name,value,onChange,options)=>h('label',null,name,h('select',{value,onChange:e=>onChange(e.target.value)},options.map(o=>h('option',{key:o,value:o},sections[o]?.[0]||o))));
const table=(heads,rows)=>h('div',{className:'tablewrap'},h('table',null,h('thead',null,h('tr',null,heads.map(x=>h('th',{key:x},x)))),h('tbody',null,rows.map((row,i)=>h('tr',{key:i},row.map((v,j)=>h('td',{key:j},v)))))));
function Login({onUser}){
 const [register,R]=state(false),[username,U]=state(''),[password,P]=state(''),[remember,M]=state(false),[busy,B]=state(false),[err,E]=state('');
 async function send(e){e.preventDefault();B(true);E('');try{onUser(await api('/api/'+(register?'register':'login'),{username,password,remember}));}catch(x){E(x.message);}finally{B(false);}}
 return h('section',{className:'login'},h('span',{className:'login-lock'},h(Icon,{name:'lock'}),'Local account'),h('h1',null,register?'Create account':'Enter the terminal'),h('p',{className:'muted'},'Your account, watchlist and journal stay on this computer.'),h('form',{onSubmit:send},input('Username',username,U,{autoComplete:'username',required:true,pattern:'[A-Za-z0-9_.\\-]{3,40}',title:'3–40 letters, numbers, periods, hyphens or underscores'}),input('Password',password,P,{type:'password',required:true,minLength:register?12:1,maxLength:256,autoComplete:register?'new-password':'current-password'}),register?h('small',null,'Use at least 12 characters.'):null,h('label',{className:'check'},h('input',{type:'checkbox',checked:remember,onChange:e=>M(e.target.checked)}),'Remember this session for 30 days'),msg(err),submit(register?'Create account':'Sign in',busy)),button(register?'Use an existing account':'Create a local account',()=>{R(!register);E('');P('');},'tab'));
}
function useLoad(kind,initial){
 const [query,Q]=state(initial),[requested,setRequested]=state(initial),[data,D]=state(null),[busy,B]=state(false),[error,E]=state(''),request=ref(0);
 async function load(value=query,poll=false){
  const id=++request.current;setRequested(value.trim().toUpperCase());Q(value);B(true);E('');D(null);
  try{const result=await api('/api/'+kind+'?symbol='+encodeURIComponent(value.trim()),undefined,undefined,poll);if(id===request.current)D(result);}catch(x){if(id===request.current)E(x.message);}finally{if(id===request.current)B(false);}
 }
 effect(()=>{load(initial);return ()=>{request.current++;};},[initial,kind]);return {query,requested,Q,data,busy,error,load};
}
function Sizes({currentPrice,initialCurrency='₹'}){
 const [cu,setCu]=state(initialCurrency),[c,C]=state(initialCurrency==='$'?'10000':'100000'),[r,R]=state('1'),[e,E]=state(initialCurrency==='$'?'250':'1000'),[s,S]=state(initialCurrency==='$'?'240':'970');
 const plan=DeskMath.position(+c,+r,+e,+s);
 const useSpot=Number.isFinite(currentPrice)&&currentPrice>0&&button('Use '+cu+fmt(currentPrice)+' (−3% stop)',()=>{
  const entry=Math.round(currentPrice*100)/100;
  E(String(entry));S(String(Math.round(entry*0.97*100)/100));
 },'pill');
 return card('Position size',h('p',{className:'muted'},'Long cash equity, whole shares. Gaps and trading costs can increase the realised loss.'),
  h('div',{className:'tools'},
   button('INR (₹)',()=>{setCu('₹');if(cu==='$'){C('100000');E('1000');S('970');}},'pill',{'aria-pressed':cu==='₹'}),
   button('USD ($)',()=>{setCu('$');if(cu==='₹'){C('10000');E('250');S('240');}},'pill',{'aria-pressed':cu==='$'}),
   useSpot),
  h('div',{className:'gridform'},input('Capital ('+cu+')',c,C,{type:'number'}),input('Risk per trade (%)',r,R,{type:'number',step:'any'}),input('Planned entry ('+cu+')',e,E,{type:'number',step:'any'}),input('Stop price ('+cu+')',s,S,{type:'number',step:'any'})),
  plan?h('div',{className:'stats'},stat('Shares',fmt(plan.qty)),stat('Risk at stop',cu+fmt(plan.risk)),stat('Capital used',cu+fmt(plan.cost))):msg('Enter positive amounts, a risk of up to 100% and a stop below entry.'));
}
function Market({fund=false,swing=false,watch,entries=[],initialSymbol,onOpenOptions,onOpenSwing,onOpenNote}){
 const info=useLoad(fund?'fund':'stock',initialSymbol||(fund?'119018':'TCS')),{data}=info;
 const [note,N]=state(''),[auto,A]=state(false);
 effect(()=>{
  if(!auto||!data||info.query.trim().toUpperCase()!==data.symbol)return;
  const id=setInterval(()=>{if(!document.hidden)info.load(data.symbol,true);},fund?3600000:60000);
  return ()=>clearInterval(id);
 },[auto,data,info.query,fund]);
 const shortcuts=fund?['119018','118955']:['TCS','INFY','HCLTECH','TECHM','WIPRO'];
 const stats=data?DeskMath.metrics(data.history):null;
 const saved=data&&entries.some(e=>e.kind==='Watchlist'&&e.symbol===data.symbol);
 const save=data&&button(saved?'Saved to watchlist':'Add to watchlist',async()=>{
  try{await watch(data.symbol,data.name,fund?'fund':'stock');N('Saved on this device.');}catch(x){N(x.message);}
 },'pill',{disabled:saved});
 const crossLinks=data&&!fund&&h('div',{className:'equity-quick-links'},
  onOpenOptions&&button('Model options',()=>onOpenOptions(data.symbol),'pill'),
  !swing&&onOpenSwing&&button('Swing size',()=>onOpenSwing(data.symbol),'pill'),
  onOpenNote&&button('Add note',()=>onOpenNote(data.symbol),'pill'));
 const change=stats?.change;
 const quote=data&&(fund?h('div',null,h('h3',null,data.name),h('div',{className:'stats'},stat('NAV per unit','₹'+navFmt(data.price)),stat('Daily change',change==null?'—':fmt(change)+'%')),
  h('p',null,h('strong',null,data.delivery),' · ',dateLabel(data.asOf)),h('p',{className:'muted'},h('a',{href:data.url,target:'_blank',rel:'noreferrer'},data.source))):
  h('header',{className:'equity-quote-header'},
   h('div',{className:'equity-identity'},h('h2',null,data.symbol),h('p',null,data.name)),
   h('div',{className:'equity-price'},h('strong',null,'₹'+fmt(data.price)),
    h('span',{className:change==null?'muted':change<0?'negative':'positive'},change==null?'Daily change unavailable':(change>0?'+':'')+fmt(change)+'% daily')),
   h('div',{className:'equity-watch-action'},save,crossLinks,msg(note)),
   h('p',{className:'equity-quote-source'},[data.delivery,dateLabel(data.asOf)].filter(Boolean).join(' · '),data.source&&h(React.Fragment,null,' · ',h('a',{href:data.url,target:'_blank',rel:'noreferrer'},data.source)))));
 return h(React.Fragment,null,
 h('div',{className:'grid'},h('section',{className:fund?'card':'card equity-quote','aria-label':fund?undefined:'Equity quote and chart'},h('div',{className:'quote-controls'},
 h(InstrumentPicker,{key:fund?'fund':'stock',kind:fund?'fund':'stock',label:fund?'Find a mutual fund':'Find an equity',filters:fund,value:info.query,onChange:info.Q,onPick:r=>{N('');info.load(r.code);}}),
 button(info.busy?'Refreshing…':fund?'Refresh NAV':'Refresh quote',()=>info.load(info.requested),'ghost',{disabled:info.busy})),
 h('div',{className:'quote-options'},h('div',{className:'tools'},shortcuts.map(x=>h('button',{className:'pill',key:x,'aria-pressed':info.requested===x,onClick:()=>{info.load(x);N('');}},x))),
 h('label',{className:'check'},h('input',{type:'checkbox',checked:auto,onChange:e=>A(e.target.checked)}),fund?'Refresh hourly':'Refresh every minute')),msg(info.error),
 data?h('div',null,quote,h(fund?DeskCharts.PriceHistory:EquityChart.Chart,{key:data.symbol,rows:data.history,fund,signal:data.signal,symbol:data.symbol}),
  h('details',null,h('summary',null,'Latest observations'),table(['Date','₹ per '+(fund?'unit':'share')],data.history.slice(-10).reverse().map(x=>[x.date,fund?navFmt(x.close):fmt(x.close)]))),
  fund&&h('div',{className:'tools'},save),fund&&msg(note)):!fund&&info.busy?h('p',{className:'muted',role:'status'},'Loading '+info.requested+' quote…'):null),
 swing?card('Trend indicators',h('p',{className:'muted'},'Calculated from available, unadjusted daily closes. Corporate actions can distort comparisons.'),stats?h('div',null,h('div',{className:'stats'},stat('20-session SMA',fmt(stats.sma20)),stat('50-session SMA',fmt(stats.sma50)),stat('14-session RSI',fmt(stats.rsi))),h('p',null,'Observations: '+data.history.length+' · Last dated close: '+data.history.at(-1).date)):msg(info.busy?'Loading history…':'Price history unavailable.')):null),
 h(Research.Profile,{key:info.requested,symbol:info.requested,fund,swing}),
 !fund&&h('section',{className:'equity-market-context','aria-label':'Market indices'},h('h2',null,'Market indices'),h(Research.Indices)),swing?h(Sizes,{currentPrice:data?.price}):null);
}
const strategyPresets=[
 ['bull_call_spread','Bull Call Spread'],
 ['bear_put_spread','Bear Put Spread'],
 ['bull_put_spread','Bull Put Spread'],
 ['bear_call_spread','Bear Call Spread'],
 ['long_straddle','Long Straddle'],
 ['short_straddle','Short Straddle'],
 ['long_strangle','Long Strangle'],
 ['short_strangle','Short Strangle'],
 ['iron_condor','Iron Condor'],
 ['iron_butterfly','Iron Butterfly'],
 ['call_butterfly','Call Butterfly'],
 ['collar','Collar (Stock+Put+Call)'],
 ['call_ratio_1x2','Call Ratio 1×2'],
 ['long_call','Long Call'],
 ['long_put','Long Put']
];
const US_SYMBOLS=new Set(['AAPL','MSFT','NVDA','AMZN','GOOGL','META','TSLA','BRK-B','AVGO','LLY','JPM','V','MA','NFLX','COST','AMD','ADBE','CRM','PLTR','ORCL','COIN','SPY','QQQ','VOO','VTI','SCHD','SMH','GLD','TLT','INDA']);
function Options({initialSymbol}){
 const [viewMode,setViewMode]=state('studio');
 const [symbol,setSymbol]=state(initialSymbol||'NIFTY'),[query,setQuery]=state(initialSymbol||'NIFTY');
 const [pickerKind,setPickerKind]=state(US_SYMBOLS.has(initialSymbol)?'us':'stock');
 const [showChain,setShowChain]=state(true);
 const [chain,setChain]=state(null);
 const [spotStocks,setSpotStocks]=state([]);
 const [spot,setSpot]=state('25000'),[lot,setLot]=state('75'),[dte,setDte]=state('15'),[iv,setIv]=state('16'),[divYield,setDivYield]=state('0'),[customMargin,setCustomMargin]=state('');
 const [spotShock,setSpotShock]=state(0),[ivShock,setIvShock]=state(0),[elapsed,setElapsed]=state(0);
 const [netCharges,setNetCharges]=state(false),[preset,setPreset]=state('bull_put_spread');
 const [legs,setLegs]=state(()=>DeskMath.strategyPreset('bull_put_spread',{spot:25000,step:100,dte:15,iv:0.16}).map(l=>({...l,strike:String(l.strike),premium:String(l.premium),qty:String(l.qty)})));
 const isUs=US_SYMBOLS.has(symbol);
 const cu=isUs?'$':'₹';
 effect(()=>{if(initialSymbol){setSymbol(initialSymbol);setQuery(initialSymbol);setShowChain(!US_SYMBOLS.has(initialSymbol));if(US_SYMBOLS.has(initialSymbol))setPickerKind('us');}},[initialSymbol]);
 effect(()=>{fetch('/api/research/shortlist').then(r=>r.ok?r.json():null).then(d=>{if(d?.items?.length)setSpotStocks(d.items.slice(0,6));}).catch(()=>{});},[]);
 const step=chain?.step||DeskMath.inferStrikeStep([],+spot);
 function selectUnderlying(code,isUSMode=US_SYMBOLS.has(code)){
  setQuery(code);setSymbol(code);setChain(null);
  setShowChain(!isUSMode);
  if(isUSMode)setPickerKind('us');
 }
 function applyPreset(id,override){
  const cfg=override||{spot:+spot||25000,step,dte:+dte||15,iv:(+iv||20)/100,chainContracts:chain?.contracts||null};
  const next=DeskMath.strategyPreset(id,cfg).map(l=>({...l,strike:String(l.strike),premium:String(l.premium),qty:String(l.qty)}));
  setPreset(id);setLegs(next);
 }
 function onSyncChain(info){
  setChain(info);
  const nextSpot=Number.isFinite(info.spot)&&info.spot>0?info.spot:(+spot||1000);
  const nextIv=Number.isFinite(info.atmIv)&&info.atmIv>0?Math.round(info.atmIv*1000)/10:20;
  setSpot(String(nextSpot));setLot(String(info.lot||1));setDte(String(info.dte||15));setIv(String(nextIv));setElapsed(0);
  applyPreset(preset,{spot:nextSpot,step:info.step,dte:info.dte||15,iv:nextIv/100,chainContracts:info.contracts});
 }
 function onApplyRecommended(strategy,plan){
  if(!strategy?.legs?.length)return;
  if(plan?.spot)setSpot(String(plan.spot));
  if(strategy.lot)setLot(String(strategy.lot));
  if(strategy.dte)setDte(String(strategy.dte));
  if(strategy.ivPct)setIv(String(strategy.ivPct));
  setPreset(strategy.id);
  setLegs(strategy.legs.map(l=>({...l,strike:String(l.strike),premium:String(l.premium),qty:String(l.qty||1)})));
 }
 function onResolvedAdvisor(plan){
  if(!plan?.spot||chain?.symbol===symbol)return;
  const top=plan.strategies?.[0];
  setSpot(String(plan.spot));
  if(top?.lot)setLot(String(top.lot));
  if(top?.ivPct)setIv(String(top.ivPct));
  if(top?.legs?.length){setPreset(top.id);setLegs(top.legs.map(l=>({...l,strike:String(l.strike),premium:String(l.premium),qty:String(l.qty||1)})));}
 }
 function onAddChainLeg(leg){
  const row={...leg,strike:String(leg.strike),premium:String(leg.premium),qty:String(leg.qty||1),active:true};
  setLegs(old=>old.length>=8?old:[...old,row]);
 }
 function change(i,key,value){setLegs(old=>old.map((l,j)=>i===j?{...l,[key]:value}:l));}
 function stepStrike(i,delta){
  setLegs(old=>old.map((l,j)=>{
   if(j!==i)return l;
   const nextK=Math.max(step,Math.round(((+l.strike||+spot||step)+delta)/step)*step);
   return {...l,strike:String(nextK)};
  }));
 }
 function snapTheo(i){
  const l=legs[i];
  const g=DeskMath.bsGreeks({type:l.type,spot:+spot,strike:+l.strike,years:Math.max(0.5/365,(+dte||15)/365),rate:0.07,dividend:(+divYield||0)/100,vol:(Number.isFinite(l.iv)?l.iv:(+iv||20)/100)});
  if(g)change(i,'premium',String(Math.round(g.price*100)/100));
 }
 function flipSides(){
  setLegs(old=>old.map(l=>({...l,side:l.side==='buy'?'sell':'buy'})));
 }
 const numericLegs=legs.map(l=>({...l,strike:Number(l.strike||NaN),premium:Number(l.premium===''?NaN:l.premium),qty:Number(l.qty)}));
 const sim=DeskMath.simulateStrategy(numericLegs,{spot:+spot,lot:+lot,dte:+dte,iv:(+iv||20)/100,dividend:(+divYield||0)/100,spotShockPct:spotShock,ivShockPts:ivShock,daysElapsed:elapsed,netOfCharges:!isUs&&netCharges,customMargin:customMargin===''?null:Number(customMargin)});
 const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—';
 const greekFmt=(n,d=2)=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(d):'—';
 const studio=h('div',{className:'options-studio'},
  h(StrategyTools.IncomeAdvisor,{symbol,spot,dte,iv,onApplyStrategy:onApplyRecommended,onResolvedSpot:onResolvedAdvisor}),
  h('section',{className:'card payoff-builder'},
   h('div',{className:'options-studio-top'},
    h('div',{className:'options-picker-wrap'},
     h('div',{className:'tools'},
      button('NSE Market',()=>setPickerKind('stock'),'pill',{'aria-pressed':pickerKind==='stock'}),
      button('US Market ($)',()=>setPickerKind('us'),'pill',{'aria-pressed':pickerKind==='us'})),
     h(InstrumentPicker,{key:pickerKind,kind:pickerKind,label:pickerKind==='us'?'Underlying US Stock / ETF':'Underlying NSE Stock or Index',value:query,onChange:x=>{setQuery(x.toUpperCase());},onPick:r=>{selectUnderlying(r.code,pickerKind==='us');}}),
     h('div',{className:'tools'},
      ['NIFTY','BANKNIFTY','FINNIFTY','TCS','INFY','RELIANCE','HDFCBANK'].map(s=>button(s,()=>selectUnderlying(s,false),'pill',{key:s,'aria-pressed':symbol===s&&!isUs})),
      ['SPY','QQQ','AAPL','NVDA','TSLA','MSFT'].map(s=>button('$'+s,()=>selectUnderlying(s,true),'pill',{key:s,'aria-pressed':symbol===s&&isUs})),
      !isUs&&button(showChain?'Hide option chain':'Show option chain',()=>{if(!showChain&&query.trim())setSymbol(query.trim().toUpperCase());setShowChain(v=>!v);},'ghost')),
     spotStocks.length>0&&h('div',{className:'fo-stocks-strip'},
      h('small',{className:'kicker'},'F&O / SWING STOCK CANDIDATES'),
      h('div',{className:'tools'},spotStocks.map(st=>button(st.symbol+' · '+(st.optionsIdea||'Income')+' (RSI '+st.rsi+')',()=>selectUnderlying(st.symbol,false),'pill',{key:st.symbol,'aria-pressed':symbol===st.symbol}))))),
    showChain&&!isUs&&symbol&&h(StrategyTools.OptionChainStudio,{symbol,onSyncChain,onAddLeg:onAddChainLeg})),
   h('div',{className:'preset-bar'},
    h('span',{className:'muted'},'Strategy presets:'),
    h('div',{className:'tools'},strategyPresets.map(([id,label])=>
     button(label,()=>applyPreset(id),'pill',{key:id,'aria-pressed':preset===id})))),
   h('div',{className:'gridform options-params'},
    input('Reference spot ('+cu+')',spot,setSpot,{type:'number',min:0,step:'any'}),
    input('Units / shares per lot',lot,setLot,{type:'number',min:1,step:1}),
    input('Days to expiry (DTE)',dte,v=>{setDte(v);if(elapsed>Number(v))setElapsed(0);},{type:'number',min:0,max:365,step:1}),
    input('Base IV (%)',iv,setIv,{type:'number',min:1,max:300,step:0.5}),
    input('Div yield (%)',divYield,setDivYield,{type:'number',min:0,max:25,step:0.1}),
    input('Custom margin ('+cu+')',customMargin,setCustomMargin,{type:'number',min:0,step:'any',placeholder:'Auto SPAN proxy'})),
   h('div',{className:'tools options-toolbar'},
    !isUs&&button(netCharges?'Mode: Net of NSE charges':'Mode: Gross P&L',()=>setNetCharges(v=>!v),'pill',{'aria-pressed':netCharges}),
    button('Flip all Buy/Sell',flipSides,'ghost'),
    button('Add leg',()=>{const last=legs.at(-1);setLegs(old=>old.length>=8?old:[...old,{...last,strike:String((+last.strike||+spot)+step),active:true}]);},'ghost',{disabled:legs.length>=8}),
    button('Reset',()=>applyPreset('bull_call_spread'),'ghost')),
   h('div',{className:'payoff-legs'},legs.map((l,i)=>{
    const legGreek=sim?.perLeg?.[legs.slice(0,i).filter(x=>x.active!==false).length];
    const isActive=l.active!==false;
    return h('div',{className:'payoff-leg'+(isActive?'':' is-muted'),key:i},
     h('div',{className:'payoff-leg-head'},
      h('label',{className:'check'},h('input',{type:'checkbox',checked:isActive,onChange:e=>change(i,'active',e.target.checked)}),'Leg '+(i+1)),
      h('div',{className:'seg-group',role:'group','aria-label':'Side'},
       ['buy','sell'].map(s=>button(s==='buy'?'Buy':'Sell',()=>change(i,'side',s),'seg-btn '+s,{key:s,'aria-pressed':l.side===s}))),
      h('div',{className:'seg-group',role:'group','aria-label':'Type'},
       [['call','CE'],['put','PE'],['stock','Stock']].map(([t,lbl])=>button(lbl,()=>change(i,'type',t),'seg-btn',{key:t,'aria-pressed':l.type===t}))),
      isActive&&legGreek&&h('span',{className:'leg-greek'},'Δ '+greekFmt(legGreek.delta,1)+' · IV '+((legGreek.iv||0)*100).toFixed(1)+'%'),
      button('Remove',()=>setLegs(old=>old.filter((_,j)=>j!==i)),'ghost',{disabled:legs.length===1})),
     h('div',{className:'payoff-leg-fields'},
      h('div',{className:'strike-field'},
       h('label',null,l.type==='stock'?'Entry price ('+cu+')':'Strike ('+cu+')',
        h('div',{className:'strike-stepper'},
         button('−',()=>stepStrike(i,-step),'pill',{'aria-label':'Decrease strike'}),
         h('input',{type:'number',step:'any',min:0,value:l.strike,onChange:e=>change(i,'strike',e.target.value)}),
         button('+',()=>stepStrike(i,step),'pill',{'aria-label':'Increase strike'}),
         button('ATM',()=>{const atm=Math.round((+spot||0)/step)*step||+spot;change(i,'strike',String(atm));},'pill')))),
      l.type!=='stock'&&h('label',null,'Premium ('+cu+') ',l.priceSource==='theo'?h('small',{className:'muted'},'· Theo'):null,
       h('div',{className:'strike-stepper'},
        h('input',{type:'number',step:'any',min:0,value:l.premium,onChange:e=>{change(i,'premium',e.target.value);change(i,'priceSource','manual');}}),
        button('Theo',()=>snapTheo(i),'pill',{title:'Fill theoretical Black-Scholes price'}))),
      h('label',null,'Lots',h('input',{type:'number',step:1,min:1,value:l.qty,onChange:e=>change(i,'qty',e.target.value)}))));
   })),
   h('div',{className:'shock-panel'},
    h('div',{className:'shock-head'},
     h('strong',null,'What-If Scenario Simulator'),
     sim&&h('span',{className:sim.shocked.pnl>=0?'positive':'negative'},'Simulated P&L: '+cu+fmt(sim.shocked.pnl)+' (at '+cu+fmt(sim.shockedSpot)+')'),
     button('Reset shocks',()=>{setSpotShock(0);setIvShock(0);setElapsed(0);},'pill',{disabled:!spotShock&&!ivShock&&!elapsed})),
    h('div',{className:'shock-sliders'},
     h('label',null,'Spot shock: '+(spotShock>0?'+':'')+spotShock+'%',h('input',{type:'range',min:-20,max:20,step:0.5,value:spotShock,onChange:e=>setSpotShock(Number(e.target.value))})),
     h('label',null,'IV shock: '+(ivShock>0?'+':'')+ivShock+' pts',h('input',{type:'range',min:-15,max:15,step:0.5,value:ivShock,onChange:e=>setIvShock(Number(e.target.value))})),
     h('label',null,'Days elapsed: '+elapsed+' / '+Math.max(0,+dte||0)+'d',h('input',{type:'range',min:0,max:Math.max(0,+dte||0),step:1,value:elapsed,onChange:e=>setElapsed(Number(e.target.value))}))))) ,
  sim?h('div',{className:'options-output'},
   h('section',{className:'card payoff-summary'},
    h('h2',null,'Strategy metrics & Greeks ('+(isUs?'USD':'INR')+')'),
    h('dl',{className:'strategy-results'},
     h('div',{className:'strategy-metric'},h('dt',null,sim.netCashflow>=0?'Net credit received':'Net debit paid'),h('dd',{className:sim.netCashflow>=0?'positive':'negative'},cu+fmt(Math.abs(sim.netCashflow)))),
     h('div',{className:'strategy-metric'},h('dt',null,'Maximum profit'),h('dd',{className:sim.best>=0?'positive':'negative'},sim.best===Infinity?'Unbounded':cu+fmt(sim.best))),
     h('div',{className:'strategy-metric'},h('dt',null,'Maximum loss'),h('dd',{className:sim.worst<0?'negative':'positive'},sim.worst===-Infinity?'Unbounded':cu+fmt(Math.abs(sim.worst)))),
     h('div',{className:'strategy-metric'},h('dt',null,'Risk : Reward'),h('dd',null,sim.riskReward!=null?'1 : '+sim.riskReward.toFixed(2):'—')),
     h('div',{className:'strategy-metric'},h('dt',null,'Prob. of profit (POP)'),h('dd',null,(sim.pop*100).toFixed(1)+'%')),
     Number.isFinite(sim.ev)&&h('div',{className:'strategy-metric'},h('dt',null,'Expected Value (EV)'),h('dd',{className:sim.ev>=0?'positive':'negative'},cu+fmt(sim.ev))),
     Number.isFinite(sim.cvar5)&&h('div',{className:'strategy-metric'},h('dt',null,'5% Tail Risk (CVaR)'),h('dd',{className:sim.cvar5<0?'negative':'positive'},cu+fmt(sim.cvar5))),
     h('div',{className:'strategy-metric'},h('dt',null,'1σ expected expiry range'),h('dd',null,cu+fmt(sim.expectedRange.sigma1[0])+' – '+cu+fmt(sim.expectedRange.sigma1[1]))),
     h('div',{className:'strategy-metric'},h('dt',null,'Est. capital / margin ('+sim.margin.kind+')'),h('dd',null,cu+fmt(sim.margin.capital)+(sim.margin.roiPct!=null?' · ROI '+pct(sim.margin.roiPct):''))),
     !isUs&&h('div',{className:'strategy-metric'},h('dt',null,'Est. NSE charges (round-trip)'),h('dd',null,'₹'+fmt(sim.charges.total)))),
    h('div',{className:'greeks-strip'},
     stat('Net Delta (Δ)',greekFmt(sim.greeks.delta,1)),
     stat('Gamma (Γ)',greekFmt(sim.greeks.gamma,3)),
     stat('Theta / day (Θ)',greekFmt(sim.greeks.theta,1)),
     stat('Vega / 1% (ν)',greekFmt(sim.greeks.vega,1)),
     stat('Rho / 1% (ρ)',greekFmt(sim.greeks.rho,1))),
    h('p',{className:'muted'},'Break-even(s): '+(sim.roots.length?sim.roots.map(r=>cu+fmt(r)+' ('+pct((r/(+spot)-1)*100)+')').join(', '):'None')),
    !isUs&&h('details',null,h('summary',null,'NSE statutory & brokerage charges breakdown'),
     h('p',{className:'muted'},'Brokerage ₹'+fmt(sim.charges.brokerage)+' · STT ₹'+fmt(sim.charges.stt)+' · Exchange ₹'+fmt(sim.charges.exchange)+' · SEBI/IPFT ₹'+fmt(sim.charges.sebiIpft)+' · Stamp ₹'+fmt(sim.charges.stamp)+' · GST ₹'+fmt(sim.charges.gst)))),
   h('section',{className:'card payoff-chart-card'},
    h(DeskCharts.Payoff,{curves:sim.curves,spot:+spot,shockedSpot:sim.shockedSpot,breakevens:sim.roots,markers:chain?{maxPain:chain.maxPain}:null,currency:cu}),
    h('details',null,h('summary',null,'Expiry scenario table'),table(['Underlying ('+cu+')','Move vs spot','P&L ('+cu+')'],
     [...new Map([...sim.levels,...sim.roots.map(r=>({spot:r,pnl:0})),...numericLegs.map(l=>({spot:l.strike,pnl:DeskMath.expiry(numericLegs,+spot,+lot)?.chart?.find(c=>Math.abs(c.spot-l.strike)<1e-6)?.pnl}))].sort((a,b)=>a.spot-b.spot).map(x=>[Math.round(x.spot*100)/100,x])).values()]
      .filter(r=>Number.isFinite(r.pnl)).map(r=>[cu+fmt(r.spot),pct((r.spot/(+spot)-1)*100),h('strong',{className:r.pnl<0?'negative':'positive'},cu+fmt(r.pnl))])))
   )):msg('Check the spot, lot size, strikes and premiums.'));
 return h('div',{className:'options-workspace'},
  h('div',{className:'tools strategy-mode options-tabs',role:'group','aria-label':'Derivatives workspace mode'},
   [['studio','Multi-leg Payoff Studio'],['monthlies','Covered Call / CSP Planner'],['research','AI Contract Research']].map(([id,label])=>
    button(label,()=>setViewMode(id),'pill',{key:id,'aria-pressed':viewMode===id}))),
  viewMode==='studio'&&studio,
  viewMode==='monthlies'&&h(StrategyTools.Monthlies,{initialSymbol:symbol}),
  viewMode==='research'&&h(Research.OptionsResearch,{initialSymbol:symbol}));
}
function Watchlist({book,update,inspect,onOpenOptions,review}){
 const [kind,K]=state('stock'),[error,E]=state(''),[busy,B]=state(false);
 const [view,show]=state('All'),[removing,confirm]=state(null),[notice,announce]=state('');
 const [editing,setEditing]=state(null),[quantity,setQuantity]=state(''),[unitCost,setUnitCost]=state('');
 const rows=book.entries.filter(e=>e.kind==='Watchlist'),position=rows.find(r=>r.id===editing);
 const instrument=r=>r.instrument||(/^\d{5,7}$/.test(r.symbol)?'fund':US_SYMBOLS.has(r.symbol)?'us':'stock');
 const groups={All:rows,Holdings:rows.filter(r=>r.holding),'NSE Equities':rows.filter(r=>instrument(r)==='stock'),'US Equities':rows.filter(r=>instrument(r)==='us'),Funds:rows.filter(r=>instrument(r)==='fund')};
 function edit(r){confirm(null);setEditing(r.id);setQuantity(String(r.position?.quantity??''));setUnitCost(String(r.position?.unitCost??''));}
 function add(r){
   act(async()=>{
     const exists=rows.some(row=>row.symbol===r.code&&instrument(row)===r.kind);
     if(!exists)await update('save',{kind:'Watchlist',symbol:r.code,note:r.name,instrument:r.kind});
     show('All');announce(r.code+(exists?' is already on your watchlist.':' added to your watchlist.'));
   });
 }
 function save(e){
   e.preventDefault();
   act(async()=>{await update('position',{id:editing,quantity:quantity===''?null:Number(quantity),
     unitCost:unitCost===''?null:Number(unitCost)});setEditing(null);});
 }
 async function act(fn){B(true);E('');announce('');try{await fn();}catch(e){E(e.message);}finally{B(false);}}
 return h('section',{className:'watch-book'},
 h('div',{className:'card watch-add'},
 h('header',null,h('h2',null,'My watchlist'),h('small',null,h(Icon,{name:'lock'}),'Private to this account on this device')),
 h('div',{className:'watch-search'},
 h('div',{className:'tools',role:'group','aria-label':'Search in'},[['stock','NSE Equities'],['us','US Stocks & ETFs'],['fund','Funds']].map(([k,lbl])=>button(lbl,()=>K(k),'pill',{key:k,'aria-pressed':kind===k}))),
 h(InstrumentPicker,{key:kind,kind,label:'Find an instrument to add',filters:kind==='fund',privateSearch:true,onPick:add})),
 h('div',{role:'status',className:'watch-status'},busy?'Saving…':notice),msg(error)),
 position&&h('form',{className:'card',onSubmit:save,'aria-label':'Edit position for '+position.symbol},
   h('h3',null,'Position · '+position.symbol),
   h('p',{className:'muted'},'Enter current quantity and average purchase cost per '+(instrument(position)==='fund'?'unit':'share')+'. Both fields are optional and saved to this account on this device.'),
   h('div',{className:'row'},input(instrument(position)==='fund'?'Units held':'Shares held',quantity,setQuantity,
     {type:'number',step:instrument(position)==='fund'?'any':1,min:0,max:1e12,autoFocus:true}),
     input('Average cost per '+(instrument(position)==='fund'?'unit':'share')+' ('+(instrument(position)==='us'?'$':'₹')+')',unitCost,setUnitCost,{type:'number',step:'any',min:0,max:1e12})),
   h('div',{className:'tools'},submit('Save position',busy),button('Cancel',()=>setEditing(null),'pill',{disabled:busy}))),
 rows.length?h(React.Fragment,null,
   h('div',{className:'watch-bar'},h('div',{className:'tools',role:'group','aria-label':'Filter saved instruments'},
     Object.entries(groups).map(([label,items])=>button(label+' · '+items.length,()=>{show(label);confirm(null);},'pill',{key:label,'aria-pressed':label===view}))),
     h('div',{className:'tools'},
       button('Export CSV',()=>exportCsv('parallax-watchlist.csv',['symbol','instrument','name','holding','quantity','unit_cost','note'],
         groups[view].map(r=>[r.symbol,instrument(r),r.note||r.symbol,r.holding?'yes':'no',r.position?.quantity??'',r.position?.unitCost??'',r.note||''])),'pill'),
       button('Review in AI desk',review,'ghost'))),
   groups[view].length?h('ul',{className:'watch-list'},groups[view].map(r=>
     h('li',{key:r.id},
       h('div',{className:'watch-name'},h('strong',null,r.symbol),h('small',null,instrument(r)==='fund'?'AMFI':instrument(r)==='us'?'US · USD':'NSE'),h('span',null,r.note||r.symbol)),
       h('label',{className:'check'},h('input',{type:'checkbox',checked:r.holding===true,disabled:busy,'aria-label':'I hold '+r.symbol,onChange:e=>{const holding=e.target.checked;act(()=>update('holding',{id:r.id,holding}));}}),r.holding?'Held':'Watch only'),
       h('div',{className:'tools'},button('Open',()=>inspect(r.symbol,instrument(r)),'pill'),
         (instrument(r)==='stock'||instrument(r)==='us')&&onOpenOptions&&button('Options',()=>onOpenOptions(r.symbol),'pill'),
         button(r.position?'Edit position':'Add position',()=>edit(r),'pill',{disabled:busy,'aria-label':(r.position?'Edit position for ':'Add position for ')+r.symbol}),
         button('Remove',()=>confirm(r.id),'pill watch-remove',{disabled:busy,'aria-expanded':removing===r.id})),
       removing===r.id&&h('div',{className:'watch-confirm',role:'group','aria-label':'Remove '+r.symbol},
         h('span',null,'Remove '+r.symbol+' and its saved position?'),
         button('Cancel',()=>confirm(null),'pill',{disabled:busy}),
         button('Confirm removal',()=>act(async()=>{await update('remove',{id:r.id});confirm(null);if(editing===r.id)setEditing(null);announce(r.symbol+' removed.');}),'pill watch-remove',{disabled:busy}))))):
     h('p',{className:'muted'},view==='Holdings'?'Tick a saved instrument to mark it as held.':'No saved '+view.toLowerCase()+' yet.',' ',button('Show all',()=>show('All'),'pill'))):
   h('div',{className:'watch-empty'},h(Icon,{name:'Watchlist'}),h('strong',null,'Add your first '+(kind==='stock'?'equity':'fund')),
     h('p',null,'Choose a search result above to save it here. Add a position any time to track its value in AI desk.')));
}
function Notebook({book,update,initialSymbol}){
 const [kind,K]=state(initialSymbol?'Journal':'Watchlist'),[market,setMarket]=state('stock'),[symbol,S]=state(initialSymbol||''),[note,N]=state(''),[err,E]=state(''),[busy,B]=state(false);
 effect(()=>{if(initialSymbol){K('Journal');S(initialSymbol);}},[initialSymbol]);
 async function run(fn){B(true);E('');try{await fn();}catch(x){E(x.message);}finally{B(false);}}
 const inst=/^\d{5,7}$/.test(symbol)?'fund':market;
 return h('div',{className:'grid'},card('New entry',h('form',{onSubmit:e=>{e.preventDefault();run(async()=>{await update('save',{kind,symbol:symbol.trim().toUpperCase(),note,...(kind==='Watchlist'?{instrument:inst}:{})});S('');N('');});}},select('Entry type',kind,K,['Watchlist','Journal']),
  h('div',{className:'tools'},[['stock','NSE Equity'],['us','US Stock / ETF'],['fund','Mutual Fund']].map(([k,lbl])=>button(lbl,()=>setMarket(k),'pill',{key:k,'aria-pressed':market===k}))),
  h(InstrumentPicker,{key:inst,label:'Symbol or scheme code',value:symbol,kind:inst,onChange:S,privateSearch:true,onPick:r=>{S(r.code);if(r.kind)setMarket(r.kind);}}),h('label',null,'Trade thesis or note',h('textarea',{value:note,maxLength:3000,onChange:e=>N(e.target.value)})),h('div',{className:'tools'},submit('Save entry',busy))),msg(err)),card('Saved entries · '+book.entries.length,book.entries.length?book.entries.map(x=>h('article',{className:'entry',key:x.id},h('small',null,x.kind+' · '+when(x.when)),h('h3',null,x.symbol),h('p',null,x.note),button('Remove entry',()=>run(()=>update('remove',{id:x.id})),'pill',{disabled:busy}))):h('p',{className:'muted'},'Your saved symbols and journal entries appear here.')));
}
function Account({user,book,update,onExit}){
 const [health,H]=state(null),[agents,setAgents]=state(null),[vcs,setVcs]=state(null);
 const [repairRes,setRepairRes]=state(null),[cpRes,setCpRes]=state(null),[busy,setBusy]=state('');
 const [brokers,setBrokers]=state(null),[brokerProvider,setBrokerProvider]=state('alpaca'),[credA,setCredA]=state(''),[credB,setCredB]=state(''),[licKey,setLicKey]=state(''),[brokerMsg,setBrokerMsg]=state('');
 const [err,E]=state('');
 function loadTelemetry(){
  fetch('/health').then(r=>r.json()).then(H).catch(()=>E('Health check unavailable.'));
  fetch('/api/agents/status').then(r=>r.ok?r.json():null).then(setAgents).catch(()=>{});
  fetch('/api/vcs/status').then(r=>r.ok?r.json():null).then(setVcs).catch(()=>{});
  fetch('/api/brokers/status').then(r=>r.ok?r.json():null).then(setBrokers).catch(()=>{});
 }
 effect(loadTelemetry,[]);
 async function run(fn){E('');try{await fn();}catch(x){E(x.message);}}
 async function triggerRepair(){
  setBusy('repair');E('');
  try{
   const data=await api('/api/agents/repair',{withAI:true},user.username);
   setRepairRes(data);loadTelemetry();
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 async function createCheckpoint(){
  setBusy('vcs');E('');
  try{
   const data=await api('/api/vcs/checkpoint',{note:'User system console checkpoint'},user.username);
   setCpRes(data);loadTelemetry();
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 async function savePlan(planId){
  setBusy('broker');E('');setBrokerMsg('');
  try{
   const data=await api('/api/brokers/config',{plan:planId,...(licKey.trim()?{licenseKey:licKey.trim()}:{})},user.username);
   setBrokers(data);setLicKey('');setBrokerMsg('Preview updated for this session. No billing or entitlement changes.');
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 async function saveBroker(e){
  e.preventDefault();setBusy('broker');E('');setBrokerMsg('');
  try{
   const fields=brokerProvider==='alpaca'?{apiKey:credA,apiSecret:credB}:brokerProvider==='zerodha'?{apiKey:credA,accessToken:credB}:{clientId:credA,accessToken:credB};
   const data=await api('/api/brokers/config',{provider:brokerProvider,credentials:fields,...(licKey.trim()?{licenseKey:licKey.trim()}:{})},user.username);
   setBrokers(data);setLicKey('');setCredA('');setCredB('');setBrokerMsg(brokerProvider+' credentials are available for this session.');
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 async function checkBroker(id){
  setBusy('check');E('');setBrokerMsg('');
  try{
   const d=await api('/api/brokers/check',{provider:id},user.username);
   setBrokerMsg(id+' verified · '+d.symbol+' observation '+d.asOf+'.');
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 async function clearBroker(id){
  setBusy('broker');E('');setBrokerMsg('');
  try{
   const data=await api('/api/brokers/config',{provider:id,clear:true},user.username);
   setBrokers(data);setBrokerMsg('Removed '+id+' credentials.');
  }catch(x){E(x.message);}finally{setBusy('');}
 }
 return h('div',{className:'console-stack'},
  h('div',{className:'grid'},
   card(user.username,h('p',null,'Signed in '+when(user.login)),h('p',null,'Previous login: '+when(user.previousLogin)),
    select('Open this section after sign-in',book.home,v=>run(()=>update('preference',{home:v})),tabs),
    h('div',{className:'tools'},button('Sign out',()=>run(()=>onExit('logout'))),button('Sign out all sessions',()=>run(()=>onExit('revoke')))),msg(err)),
   card('Recent sign-ins',table(['Time in India'],user.logins.map(x=>[when(x)]))),
   card('Local services',health?h('div',null,h('p',null,'Storage: '+(health.database==='mongo'?'MongoDB':'SQLite offline mode')),
    h('p',{className:'muted'},'Release '+(health.version||'Unknown')+(health.revision?' · Git '+health.revision.slice(0,10):' · development checkout')),
    table(['Service','Status'],Object.entries(health.services).map(([k,v])=>[k,v?'Ready':'Unavailable']))):'Checking…')),
  h('section',{className:'card jarvis-command-card'},
   h('header',{className:'advisor-head'},
    h('div',null,h('small',{className:'kicker'},'JARVIS SENTINEL & AUTONOMOUS BACKGROUND AGENTS'),
     h('h2',null,'Self-Repair & Background Evolution')),
    h('div',{className:'tools'},
     button(busy==='repair'?'Diagnosing & Repairing…':'Run AI Self-Check & Auto-Repair',triggerRepair,'btn',{disabled:Boolean(busy)}),
     button('Refresh telemetry',loadTelemetry,'pill'))),
   agents?h('div',{className:'console-agents'},
    h('div',{className:'advisor-meta'},
     h('span',{className:'jarvis-badge','data-tone':agents.status==='nominal'?'good':'bad'},'Status: '+agents.status.toUpperCase()),
     h('span',{className:'jarvis-badge'},'Ollama AI: '+(agents.localAI?.ready?(agents.localAI.selectedModel||'Ready'):'Offline')),
     h('span',{className:'jarvis-badge'},'Cache Artifacts: '+agents.cacheFiles),
     h('span',{className:'jarvis-badge'},'NSE Source: '+(agents.nseSource||'—'))),
    agents.warnings?.length>0&&h('div',{className:'notice'},agents.warnings.join(' ')),
    h('div',{className:'agent-cards'},
     (agents.proposals||[]).map(p=>h('article',{key:p.id,className:'advisor-card'},
      h('div',{className:'advisor-card-top'},h('strong',null,p.title),h('span',{className:'jarvis-badge','data-tone':'good'},p.agent)),
      h('p',{className:'muted'},p.detail)))),
    repairRes&&h('div',{className:'jarvis-playbook'},
     h('div',{className:'playbook-kicker'},h('span',{className:'jarvis-orb'}),'Latest Self-Repair Report ('+when(repairRes.at)+')'),
     repairRes.actions.map((a,i)=>h('p',{key:i},h('strong',null,(a.ok?'✓ ':'✕ ')+a.step+': '),a.detail)),
     repairRes.aiDiagnosis?.blocks?.map((b,i)=>h('p',{key:'ai'+i},h('strong',null,'Local AI: '),b.text))),
    agents.ledger?.length>0&&h('details',null,h('summary',null,'Autonomous Agent Event Ledger ('+agents.ledger.length+')'),
     table(['Time','Agent','Action'],agents.ledger.map(ev=>[when(ev.at),ev.agent,ev.summary])))):'Loading autonomous agents…'),
  h('section',{className:'card jarvis-vcs-card'},
   h('header',{className:'advisor-head'},
    h('div',null,h('small',{className:'kicker'},'VERSION CONTROL & SAFE ROLLBACK GUARDRAIL'),
     h('h2',null,'Git Repository & Verified Checkpoints')),
    h('div',{className:'tools'},
     button(busy==='vcs'?'Tagging…':'Create Safe Checkpoint Tag',createCheckpoint,'btn',{disabled:Boolean(busy)}))),
   cpRes&&h('p',{className:'jarvis-badge','data-tone':'good'},'Created safety checkpoint tag '+cpRes.tag+' @ '+cpRes.head),
   vcs&&vcs.ok?h('div',null,
    h('div',{className:'advisor-meta'},
     h('span',{className:'jarvis-badge'},'Branch: '+vcs.branch),
     h('span',{className:'jarvis-badge'},'HEAD: '+(vcs.shortSha||'—')),
     h('span',{className:'jarvis-badge','data-tone':vcs.clean?'good':'neutral'},vcs.clean?'Clean checkout':vcs.dirtyCount+' modified file(s) preserved'),
     vcs.checkpoints?.length>0&&h('span',{className:'jarvis-badge'},'Latest Tag: '+vcs.checkpoints[0])),
    table(['Commit','Message','When'],(vcs.commits||[]).map(c=>[c.sha,c.subject,c.when]))):h('p',{className:'muted'},vcs?.error||'Inspecting local repository…')),
  h('section',{className:'card open-source-card'},
    h('small',{className:'kicker'},'COMMERCIAL READINESS & AUTHORIZED BYO-BROKER FEEDS'),
    h('h2',null,'Plan Tier & Broker Data Bridges'),
    h('p',{className:'muted'},'Keys stay in memory for this sign-in. Indian NSE stocks try Zerodha Kite first; US stocks try Alpaca first; both fall back to public/saved data. Tier preview buttons do not process payments.'),
    brokers&&h('div',{className:'advisor-meta',style:{marginBottom:'12px'}},
      h('span',{className:'jarvis-badge','data-tone':'good'},(brokers.licenseInfo?.valid?'Licensed: ':'Preview: ')+brokers.plan.label+' ('+(brokers.plan.monthlyInr?'₹'+brokers.plan.monthlyInr+'/mo · $'+brokers.plan.monthlyUsd+'/mo':'Free')+')'),
      h('span',{className:'jarvis-badge','data-tone':brokers.licenseInfo?.valid?'good':'neutral'},brokers.licenseInfo?.valid?'Ed25519 Verified · '+brokers.licenseInfo.holder+' (exp '+brokers.licenseInfo.expiresAt.slice(0,10)+')':brokers.licenseConfigured?'Preview License: '+brokers.licenseMasked:'Local Dev License Mode'),
      brokers.providers.map(p=>h('span',{key:p.id,className:'jarvis-badge','data-tone':p.configured?'good':'neutral'},p.id.toUpperCase()+': '+(p.configured?'Key supplied':'Public fallback')))),
    brokers&&h('div',{className:'tools',role:'group','aria-label':'Commercial tier preview'},
      brokers.plans.map(pl=>button(pl.label,()=>savePlan(pl.id),'pill',{key:pl.id,'aria-pressed':brokers.plan.id===pl.id,disabled:Boolean(busy)})),
      h('a',{href:'/pricing',target:'_blank',rel:'noopener noreferrer',className:'pill'},'View Plans & Pricing')),
    h('form',{onSubmit:saveBroker,style:{marginTop:'12px'}},
      h('div',{className:'gridform'},
        h('label',null,'Feed provider',h('select',{value:brokerProvider,onChange:e=>{setBrokerProvider(e.target.value);setCredA('');setCredB('');}},h('option',{value:'alpaca'},'Alpaca Markets · US daily bars'),h('option',{value:'zerodha'},'Zerodha Kite Connect · NSE live/OHLC'),h('option',{value:'dhan',disabled:true},'Dhan · requires securityId map'))),
        input(brokerProvider==='dhan'?'Client ID':'API Key',credA,setCredA,{type:'password',autoComplete:'off',required:true}),
        input(brokerProvider==='alpaca'?'API Secret Key':'Access Token',credB,setCredB,{type:'password',autoComplete:'off',required:true}),
        input('License key (PRLX1 signed or preview)',licKey,setLicKey,{type:'password',autoComplete:'off'})),
      h('div',{className:'tools'},submit('Use for this session',busy==='broker'),
        brokers?.providers.filter(p=>p.configured&&p.id!=='dhan').map(p=>button('Verify '+p.id,()=>checkBroker(p.id),'pill',{key:'check-'+p.id,disabled:Boolean(busy)})),
        brokers?.providers.filter(p=>p.configured).map(p=>button('Disconnect '+p.id,()=>clearBroker(p.id),'pill',{key:p.id,disabled:Boolean(busy)})))),
    brokerMsg&&h('p',{className:'jarvis-badge','data-tone':'good',style:{marginTop:'8px'}},brokerMsg)),
  h('section',{className:'card open-source-card'},
    h('small',{className:'kicker'},'PRIVACY & PROVIDERS'),
    h('h2',null,'Local services and market feeds'),
    h('p',{className:'muted'},'Local analysis runs on this device. Public feeds may be delayed. Gemini is optional and may incur charges.'),
    table(['Component','Stack / License','Cost & Key Policy'],[
      ['Web & API Server','Node.js + Express (MIT) + React (MIT)','Local-only'],
      ['Encrypted Private Vault','SQLite / MongoDB + AES-256-GCM + DPAPI','On-device'],
      ['Local AI Reasoning','Ollama Open-Weight LLMs (parallax-research)','No per-token fee'],
      ['Indian Market Data','Zerodha Kite BYO-Feed, AMFI, NSE Archives','Broker API or public fallback'],
      ['US & Global Market Data','Alpaca BYO-Feed, Yahoo / Stooq Public Fallback','Broker API or public fallback']
    ])));
}

function ScorerSection(){
  const frame=ref(null), observer=ref(null);
  const [standalone,link]=state('/scorer/#growth');
  effect(()=>()=>observer.current?.disconnect(),[]);
  function fit(){
    observer.current?.disconnect();
    const doc=frame.current.contentDocument;
    if(!doc?.body)return;
    function update(){
      frame.current.style.height=Math.ceil(doc.body.getBoundingClientRect().height+3)+'px';
      const id=doc.querySelector('.page:not(.hidden)')?.id;
      if(id)link('/scorer/#'+id);
    }
    update();
    observer.current=new ResizeObserver(update);
    observer.current.observe(doc.body);
    doc.addEventListener('lab-view',update);
  }
  return h('section',{'aria-label':'Scoring instruments'},
    h('iframe',{ref:frame,title:'Parallax scoring instruments',src:'/scorer/?view=desk#growth',className:'lab-frame',onLoad:fit}),
    h('div',{className:'lab-links'},h('a',{href:standalone,target:'_blank',rel:'noopener'},'Open lab in a new tab'),h('a',{href:'/scorer/rulebook.md',target:'_blank',rel:'noopener'},'Read methodology')));
}
function UsWorkspace({watch,entries,initialSymbol,onOpenOptions,onOpenTax}){
  const [symbol,setSymbol]=state(initialSymbol||'AAPL'),[query,setQuery]=state(initialSymbol||'AAPL');
  const [data,setData]=state(null),[indices,setIndices]=state(null),[shortlist,setShortlist]=state(null);
  const [usPair,setUsPair]=state(['SP500','NASDAQ']);
  const [usBench,setUsBench]=state(null);
  const [busy,setBusy]=state(false),[err,setErr]=state('');
  effect(()=>{if(initialSymbol){setSymbol(initialSymbol);setQuery(initialSymbol);}},[initialSymbol]);
  effect(()=>{
    fetch('/api/us/indices').then(r=>r.ok?r.json():null).then(d=>{setIndices(d);if(d)setUsBench(prev=>prev||d);}).catch(()=>{});
    fetch('/api/us/shortlist').then(r=>r.ok?r.json():null).then(setShortlist).catch(()=>{});
  },[]);
  effect(()=>{
    if(usPair[0]==='SP500'&&usPair[1]==='NASDAQ'){if(indices)setUsBench(indices);return;}
    fetch('/api/research/indices?symbols='+encodeURIComponent(usPair.join(','))).then(r=>r.ok?r.json():null).then(d=>{if(d)setUsBench(d);}).catch(()=>{});
  },[usPair]);
  effect(()=>{
    if(!symbol)return;
    let live=true;setData(null);setBusy(true);setErr('');
    fetch('/api/us/stock?symbol='+encodeURIComponent(symbol)).then(async r=>{
      const d=await r.json();if(!r.ok)throw Error(d.error||'US feed error');return d;
    }).then(d=>{if(live)setData(d);}).catch(e=>{if(live)setErr(e.message);}).finally(()=>{if(live)setBusy(false);});
    return ()=>{live=false;};
  },[symbol]);
  const saved=entries.some(e=>e.kind==='Watchlist'&&e.symbol===symbol);
  const fmtUsd=n=>Number.isFinite(n)?'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  const metrics=data?.history?.length>=2?DeskMath.metrics(data.history):null;
  const idxRes=usBench?{data:usBench,error:''}:{data:null,error:''};
  const isOfflineSynthetic=Boolean(data?.synthetic||indices?.offline||shortlist?.synthetic);
  return h('div',{className:'us-workspace'},
    isOfflineSynthetic&&h('div',{className:'notice',role:'status'},'Offline simulated US baseline active — free public US feeds are unreachable. Simulated charts are excluded from rankings, account values and AI analysis.'),
    indices&&h('div',{className:'nse-telemetry-strip'},
      (indices.indices||[]).map(idx=>h('div',{key:idx.symbol,className:'nse-chip'},
        h('small',null,idx.name),
        h('strong',null,idx.price.toLocaleString('en-US',{maximumFractionDigits:2})+' ',h('span',{className:idx.changePct>=0?'positive':'negative'},(idx.changePct>=0?'+':'')+idx.changePct+'%')))),
      h('div',{className:'nse-chip'},h('small',null,'CBOE VIX / USD-INR'),h('strong',null,'VIX '+(indices.usVix||'—')+' · ₹'+(indices.usdInr||'—')+'/$'))),
    usBench&&h(Wire.Benchmarks,{
      resource:idxRes,
      kicker:'US & GLOBAL / DAILY CLOSES',
      title:'Wall Street & Global pulse',
      picker:{
        catalog:[
          {symbol:'SP500',name:'S&P 500',region:'US'},
          {symbol:'NASDAQ',name:'NASDAQ Composite',region:'US'},
          {symbol:'DOW',name:'Dow Jones 30',region:'US'},
          {symbol:'RUT',name:'Russell 2000',region:'US'},
          {symbol:'NIFTY',name:'NIFTY 50 (India)',region:'India'},
          {symbol:'FTSE',name:'FTSE 100 (UK)',region:'Global'},
          {symbol:'NIKKEI',name:'Nikkei 225 (JP)',region:'Global'}
        ],
        primary:usPair[0],
        secondary:usPair[1],
        presets:[
          {label:'S&P 500 vs NASDAQ',pair:['SP500','NASDAQ']},
          {label:'S&P 500 vs Dow 30',pair:['SP500','DOW']},
          {label:'NASDAQ vs Russell 2000',pair:['NASDAQ','RUT']},
          {label:'S&P 500 vs NIFTY 50',pair:['SP500','NIFTY']}
        ],
        onSelect:(a,b)=>{if(a&&b&&a!==b)setUsPair([a,b]);}
      }
    }),
    h('section',{className:'card equity-quote'},
      h(InstrumentPicker,{kind:'us',label:'Search US stock or ETF (Apple, NVDA, SPY, INDA...)',value:query,onChange:x=>setQuery(x.toUpperCase()),onPick:r=>{setQuery(r.code);setSymbol(r.code);}}),
      h('div',{className:'tools'},
        ['AAPL','NVDA','MSFT','TSLA','AMZN','GOOGL','META','SPY','QQQ','VOO','INDA'].map(s=>button(s,()=>{setQuery(s);setSymbol(s);},'pill',{key:s,'aria-pressed':symbol===s}))),
      msg(err),busy&&h('p',{role:'status'},'Checking '+symbol+' quotes…'),
      data&&data.symbol===symbol&&h(React.Fragment,null,
        h('div',{className:'equity-quote-header'},
          h('div',{className:'equity-identity'},h('small',{className:'kicker'},(data.category||'US Equity')+' · USD'),h('h2',null,data.name),h('p',null,data.delivery+' · '+data.asOf)),
          h('div',{className:'equity-price'},h('strong',null,fmtUsd(data.price)),metrics&&h('span',{className:metrics.change>=0?'positive':'negative'},(metrics.change>=0?'+':'')+metrics.change.toFixed(2)+'% 1D')),
          h('div',{className:'equity-watch-action'},
            button(saved?'In Watchlist':'+ Watchlist',()=>watch(data.symbol,data.name,'us'),'pill',{disabled:saved}),
            button('Options ($)',()=>onOpenOptions(data.symbol),'btn'),
            button('Tax Calc ($↔₹)',onOpenTax,'pill'))),
        h(EquityChart.Chart,{key:data.symbol,rows:data.history,symbol:data.synthetic?null:data.symbol,currency:'$'}),
        metrics&&h('div',{className:'stats'},
          stat('Last Close',fmtUsd(data.price)),stat('RSI (14)',metrics.rsi?metrics.rsi.toFixed(1):'—'),
          stat('SMA 20',fmtUsd(metrics.sma20)),stat('SMA 50',fmtUsd(metrics.sma50))))),
    h(Sizes,{currentPrice:data?.synthetic?null:data?.price,initialCurrency:'$'}),
    shortlist?.unavailable&&h('p',{className:'notice'},'US rankings are paused until published quotes are available.'),
    shortlist?.items?.length>0&&h('section',{className:'card'},
      h('small',{className:'kicker'},'WALL STREET SWING & OPTIONS LEADERS · '+shortlist.asOf),
      h('h2',null,'US Mega-Cap & ETF Shortlist'),
      table(['Rank','Ticker','Price ($)','20D Move','RSI','Setup & Options'],shortlist.items.map((r,i)=>[
        i+1,
        h('div',{className:'shortlist-actions'},
          button(r.symbol,()=>{setQuery(r.symbol);setSymbol(r.symbol);},'pill'),
          button('Options $',()=>onOpenOptions(r.symbol),'ghost')),
        fmtUsd(r.price),(r.return20d>=0?'+':'')+r.return20d+'%',r.rsi??'—',
        h('div',{className:'shortlist-setup'},
          h('div',{className:'setup-tags'},h('span',{className:'jarvis-badge'},r.setupType),h('span',{className:'jarvis-badge','data-tone':'good'},r.optionsIdea),h('span',{className:'muted'},'Stop $'+r.stopLoss+' · Tgt $'+r.targetPrice)),
          h('span',null,r.reason))]))));
}
function CalculatorWorkspace({usdInr}){
  const [view,setView]=state('tax');
  return h('div',{className:'calculator-workspace'},
    h('div',{className:'tools strategy-mode',role:'group','aria-label':'Calculator mode'},
      button('India ↔ US / US Citizen Tax Calculator',()=>setView('tax'),'pill',{'aria-pressed':view==='tax'}),
      button('Compounding & Loan Scenarios',()=>setView('wealth'),'pill',{'aria-pressed':view==='wealth'})),
    view==='tax'?h(StrategyTools.TaxCalculator,{defaultUsdInr:usdInr}):h(React.Fragment,null,h(Sizes),h(StrategyTools.Calculator)));
}
const sectionPaths={Watchlist:'watchlist',Morning:'morning-wire',AIDesk:'ai-desk',Calculator:'calculator',Stocks:'equity-tape',US:'us-markets',Scorer:'signal-lab',Funds:'fund-explorer',Swing:'swing-desk',Options:'payoff-studio',Notebook:'field-notes',Account:'system-console'};
function sectionFromAddress(){
  return Object.keys(sectionPaths).find(name=>'#'+sectionPaths[name]===window.location.hash);
}
class WorkspaceBoundary extends React.Component{
  constructor(props){super(props);this.state={error:null};}
  static getDerivedStateFromError(error){return {error};}
  componentDidUpdate(prev){if(prev.resetKey!==this.props.resetKey&&this.state.error)this.setState({error:null});}
  render(){
    if(this.state.error)return h('section',{className:'card',role:'alert'},h('h2',null,'Section error'),
      h('p',{className:'msg'},this.state.error.message||'This section encountered an unexpected display error.'),
      button('Reload section',()=>this.setState({error:null}),'pill'));
    return this.props.children;
  }
}
function App(){
 const [ticker,setTicker]=state('TCS'),[usTicker,setUsTicker]=state('AAPL'),[usRequest,setUsRequest]=state(0),[stockRequest,setStockRequest]=state(0),[optTicker,setOptTicker]=state(''),[optRequest,setOptRequest]=state(0),[noteTicker,setNoteTicker]=state(''),[scheme,setScheme]=state('119018'),[schemeRequest,setSchemeRequest]=state(0),[passive,setPassive]=state(false);
 const schemePanel=ref(null),focusScheme=ref(false);
 const heading=ref(null),focusSection=ref(false);
 const [user,U]=state(null),[ready,R]=state(false),[tab,T]=state('Stocks'),[book,B]=state(null),[error,E]=state('');
 const [usdInr,setUsdInr]=state(null);
 const [proMode,setProMode]=state(()=>{try{return localStorage.getItem('parallax.proMode')!=='0';}catch{return true;}});
 const setWorkspaceMode=v=>{setProMode(v);try{localStorage.setItem('parallax.proMode',v?'1':'0');}catch{}};
 const identity=ref(user);identity.current=user;globalThis.__deskUser=user?.username||'';
 const [searching,setSearching]=state(false);
 function out(){identity.current=null;setSearching(false);setTicker('TCS');setUsTicker('AAPL');setOptTicker('');setNoteTicker('');setScheme('119018');U(null);B(null);E('');T('Stocks');}
 effect(()=>{
   if(!user)return;
   function shortcut(e){
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
       e.preventDefault();setSearching(true);
     }
   }
   window.addEventListener('keydown',shortcut);
   return ()=>window.removeEventListener('keydown',shortcut);
 },[user]);
 effect(()=>{api('/api/me').then(U).catch(x=>{if(!/sign in|session expired/i.test(x.message))E(x.message);}).finally(()=>R(true));window.addEventListener('desk-signout',out);return ()=>window.removeEventListener('desk-signout',out);},[]);
 effect(()=>{let active=true;if(user){api('/api/book').then(b=>{if(active){B(b);T(sectionFromAddress()||b.home);E('');}}).catch(x=>{if(active)E(x.message);});fetch('/api/us/indices').then(r=>r.ok?r.json():null).then(d=>{if(active&&Number.isFinite(d?.usdInr))setUsdInr(d.usdInr);}).catch(()=>{});}return ()=>{active=false;};},[user]);
 effect(()=>{
   if(!book)return;
   const navigate=()=>T(sectionFromAddress()||book.home);
   window.addEventListener('hashchange',navigate);
   return ()=>window.removeEventListener('hashchange',navigate);
 },[book?.home]);
 function openSection(name){
   if(window.location.hash!=='#'+sectionPaths[name])window.location.hash=sectionPaths[name];
   if(!focusScheme.current){
     if(name===tab)heading.current?.focus({preventScroll:true});
     else focusSection.current=true;
   }
   T(name);
   window.scrollTo(0,0);
 }
 effect(()=>{
   if(!focusSection.current)return;
   focusSection.current=false;
   heading.current?.focus({preventScroll:true});
 },[tab]);
 async function update(action,body){const updated=await api('/api/book/'+action,body,user.username);if(identity.current===user)B(old=>!old||updated.revision>=old.revision?updated:old);return updated;}
 async function onExit(action){await api('/api/'+action,{});out();}
 const watch=(symbol,note,instrument)=>update('save',{kind:'Watchlist',symbol,note,instrument});

 const view=sections[tab]||sections.Stocks;
 function focusFundPanel(){schemePanel.current?.focus();schemePanel.current?.scrollIntoView({block:'start'});}
 function showScheme(code){focusScheme.current=true;setScheme(code);setSchemeRequest(i=>i+1);}
 effect(()=>{
   if(tab!=='Funds'||!focusScheme.current)return;
   focusScheme.current=false;focusFundPanel();
 },[tab,schemeRequest]);
 const inspect=(s,k)=>{if(k==='fund'){showScheme(s);openSection('Funds');}else if(k==='us'||(!k&&US_SYMBOLS.has(s))){setUsTicker(s);setUsRequest(n=>n+1);openSection('US');}else{setTicker(s);setStockRequest(n=>n+1);openSection('Stocks');}};
 const openOptions=s=>{setOptTicker(s);setOptRequest(n=>n+1);openSection('Options');};
 const openSwing=s=>{setTicker(s);setStockRequest(n=>n+1);openSection('Swing');};
 const openNote=s=>{setNoteTicker(s);openSection('Notebook');};
 const shortlist=()=>h(Research.Shortlist,{inspect,onOpenOptions:openOptions});
 const screens={
   AIDesk:()=>h(DecisionDesk.Page,{revision:book.revision,inspect,openWatchlist:()=>openSection('Watchlist')}),
   Morning:()=>h(React.Fragment,null,h(Research.Morning),h(Research.Patterns,{inspect}),shortlist()),
   Calculator:()=>h(CalculatorWorkspace,{usdInr}),
   US:()=>h(UsWorkspace,{key:'us/'+usRequest,watch,entries:book.entries,initialSymbol:usTicker,onOpenOptions:openOptions,onOpenTax:()=>openSection('Calculator')}),
   Stocks:()=>h(Market,{key:'equity/'+stockRequest,watch,entries:book.entries,initialSymbol:ticker,onOpenOptions:openOptions,onOpenSwing:openSwing,onOpenNote:openNote}), Funds:()=>h(React.Fragment,null,
     h('div',{className:'tools fund-jump','aria-label':'Fund Explorer views'},
       button('Active funds',()=>setPassive(false),'pill',{'aria-pressed':!passive}),
       button('Index funds & ETFs',()=>setPassive(true),'pill',{'aria-pressed':passive}),
       button('Find scheme',()=>{focusFundPanel();schemePanel.current?.querySelector('input')?.focus({preventScroll:true});},'pill')),
     h(passive?Research.PassiveFunds:Research.FundComparison,{inspect:showScheme}),
     h('section',{ref:schemePanel,tabIndex:-1,'aria-label':'Individual scheme',className:'fund-profile-panel'},
       h(Market,{key:'fund/'+schemeRequest,fund:true,watch,entries:book.entries,initialSymbol:scheme}))),
   Swing:()=>h(React.Fragment,null,h(Research.Patterns,{inspect:openSwing}),h(Research.Shortlist,{inspect:openSwing,onOpenOptions:openOptions}),h(Market,{key:'swing/'+stockRequest,swing:true,watch,entries:book.entries,initialSymbol:ticker,onOpenOptions:openOptions,onOpenNote:openNote})),
   Options:()=>h(Options,{key:'opt/'+optRequest,initialSymbol:optTicker}),
   Scorer:()=>h(ScorerSection),
   Watchlist:()=>h(Watchlist,{book,update,inspect,onOpenOptions:openOptions,review:()=>openSection('AIDesk')}),
   Notebook:()=>h(Notebook,{book,update,initialSymbol:noteTicker}), Account:()=>h(Account,{user,book,update,onExit})
 };
 let body;
 if(!ready)body=h('p',{className:'launch',role:'status'},'Opening terminal…');
 else if(!user)body=h('main',{className:'login-stage',id:'workspace',tabIndex:-1},
   h('section',{className:'login-art','aria-label':'Market research terminal'},
     h('svg',{className:'market-motif',viewBox:'0 0 480 150','aria-hidden':true,preserveAspectRatio:'none'},
       h('defs',null,
         h('pattern',{id:'mesh',width:24,height:24,patternUnits:'userSpaceOnUse'},h('path',{d:'M24 0H0V24',stroke:'#96adc2',strokeOpacity:.23,fill:'none'})),
         h('linearGradient',{id:'ember',x1:0,y1:0,x2:0,y2:1},h('stop',{stopColor:'currentColor',stopOpacity:.35}),h('stop',{offset:1,stopColor:'currentColor',stopOpacity:0}))),
       h('rect',{width:480,height:150,fill:'url(#mesh)'}),
       h('path',{d:'M0 125L48 104L80 112L140 60L183 86L226 59L275 90L328 52L367 63L421 22L466 35',stroke:'#96adc2',strokeWidth:1.5,fill:'none',strokeDasharray:'4 5'}),
       h('path',{d:'M0 134L50 105L72 117L103 87L127 95L161 56L192 74L209 68L243 105L275 66L300 77L339 34L370 52L386 43L407 60L466 15V150H0Z',fill:'url(#ember)'}),
       h('path',{d:'M0 134L50 105L72 117L103 87L127 95L161 56L192 74L209 68L243 105L275 66L300 77L339 34L370 52L386 43L407 60L466 15',stroke:'currentColor',strokeWidth:3,strokeLinejoin:'round',fill:'none'}),
       h('circle',{cx:466,cy:15,r:6,fill:'currentColor',stroke:'#ff9466',strokeWidth:10,strokeOpacity:.23})),
     h('span',{className:'kicker'},'India & US Quant Workbench'),h('h2',null,'Parallax market terminal'),
     h('p',null,'Research stocks and funds, model options and compare cross-border taxes in one private workspace.'),
     h('p',{style:{marginTop:'12px'}},h('a',{href:'/pricing',target:'_blank',rel:'noopener noreferrer',className:'pill'},'View Plans & Cross-Border Features'))),
   h('div',{className:'login-side'},msg(error),h(Login,{onUser:U})));
 else body=h('div',{className:'frame'},h(Rail,{tab,onTab:openSection,proMode,onToggleMode:setWorkspaceMode}),
   h('main',{className:'shell',id:'workspace',tabIndex:-1},
     h('header',{className:tab==='Morning'?'page-head page-head-wire':'page-head'},
       h('div',{className:'page-icon'},h(Icon,{name:sections[tab]?tab:'Stocks'})),
       h('div',null,h('span',{className:'page-category'},view[1]),h('h1',{ref:heading,tabIndex:-1},view[0]),
         h('p',{className:'page-description'},view[2]))),
     msg(error),book?h(WorkspaceBoundary,{resetKey:tab+':'+stockRequest+':'+usRequest+':'+optRequest+':'+schemeRequest},(screens[tab]||screens.Stocks)()):h('p',{role:'status'},'Loading your workspace…'),
     h('footer',null,'Parallax · India (₹) & US ($) Quant & Cross-Border Tax Workbench · Research & scenario analytics only — not SEBI Research Analyst or SEC investment advice.')));
 return h(React.Fragment,null,h('a',{className:'skip',href:'#workspace',onClick:e=>{e.preventDefault();document.getElementById('workspace')?.focus();}},'Skip to workspace'),
   h(Header,{user,onSearch:()=>setSearching(true),onAccount:()=>openSection('Account')}),
   user?h(Research.Provider,{user,key:user.username+'/'+user.login},body,searching&&h(QuickSearch,{inspect,onOpenSection:openSection,onOpenOptions:openOptions,onOpenSwing:openSwing,close:()=>setSearching(false)})):body);
}
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
