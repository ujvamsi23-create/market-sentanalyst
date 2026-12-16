'use strict';
const h=React.createElement,{useState:state,useEffect:effect,useRef:ref}=React;
const tabs=['Morning','AIDesk','Stocks','Scorer','Funds','Swing','Options','Watchlist','Notebook','Account'];
const navGroups=[['Markets',['Morning','Stocks','Funds']],['Research',['AIDesk','Scorer','Swing','Options']],['Personal',['Watchlist','Notebook','Account']]];

const sections = {
  Morning:['Morning wire','Market intelligence','Overnight news, benchmark moves and swing setups ahead of the opening bell.'],
  AIDesk:['AI desk','Decision desk','Ask about markets, review holdings and explore macro trends.'],
  Calculator:['Scenario calculator','Portfolio tools','Compare compounding and borrowing across two editable scenarios.'],
  Stocks: ['Equity tape', 'NSE equities', 'Inspect price action, company results and market benchmarks.'],
  Scorer: ['Signal lab', 'Fundamental research', 'Score financial growth, test long-term trends and screen listed equities.'],
  Funds: ['Fund explorer', 'Mutual funds', 'Compare funds by category or look up a scheme by name or AMFI code.'],
  Swing: ['Swing desk', 'Technical research', 'Review daily setups and size an equity position against your stop.'],
  Options: ['Payoff studio', 'Derivatives', 'Model up to four legs and compare gross payoff across expiry prices.'],
  Watchlist: ['Watchlist','Personal research','Track equities, mutual funds and the positions you hold.'],
  Notebook: ['Field notes', 'Research journal', 'Keep trade theses and observations alongside your saved instruments.'],
  Account: ['System console', 'Account', 'Review your sign-ins, desk preferences, services and running release.']
};
const iconPaths = {
  Morning:'M3 16h18M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2m16-2-2 2M4 20h16',
  AIDesk:'M4 19V5h16v14H4zM8 9h8M8 13h5M8 16h3',
  Stocks:'M3 18h18M5 15l5-6 4 3 6-8', Scorer:'M3 17l4-1 3-12 4 16 3-10 4-2',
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
function QuickSearch({inspect,close}){
  const dialog=ref(null),[kind,setKind]=state('stock');
  effect(()=>{dialog.current.showModal();},[]);
  effect(()=>{dialog.current.querySelector('input')?.focus();},[kind]);
  function pick(row){
    dialog.current.close();
    inspect(row.code,kind);
  }
  return h('dialog',{ref:dialog,className:'quick-search','aria-labelledby':'quick-title',onClose:close},
    h('header',null,h('h2',{id:'quick-title'},'Search markets'),button('Close',()=>dialog.current.close(),'pill')),
    h('div',{className:'tools'},['stock','fund'].map(k=>button(k==='stock'?'Equities':'Mutual funds',()=>setKind(k),'pill',{key:k,'aria-pressed':kind===k}))),
    h(InstrumentPicker,{key:kind,kind,filters:kind==='fund',label:kind==='stock'?'Company or NSE ticker':'Scheme or AMFI code',onPick:pick}));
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
function Rail({tab,onTab}){
  const [expanded,toggle]=state(false),menu=ref(null);
  effect(()=>toggle(false),[tab]);
  function visit(section){toggle(false);onTab(section);}
  function escape(e){if(e.key==='Escape'&&expanded){toggle(false);menu.current.focus();}}
  return h('aside',{className:'rail',onKeyDown:escape},
    h('div',{className:'mobile-rail'},
      h('button',{ref:menu,type:'button',className:'mobile-menu','aria-expanded':expanded,'aria-controls':'work-nav',onClick:()=>toggle(!expanded)},h(Icon,{name:'menu'}),expanded?'Close menu':'All sections'),
      h('span',{className:'mobile-section'},tab==='Calculator'?'Calculator':sections[tab]?.[0])),
    h('nav',{id:'work-nav',className:'work-nav','aria-label':'Research sections'},navGroups.map(([group,names])=>
      h('div',{className:'nav-group',key:group},h('div',{className:'rail-label'},group),names.map(t=>
        h('button',{type:'button',className:'navitem',key:t,'aria-current':tab===t?'page':undefined,onClick:()=>visit(t)},h(Icon,{name:t}),sections[t][0]))))),
    h('details',{className:'rail-more',key:tab,open:tab==='Calculator'||undefined},h('summary',null,'More tools'),
      h('button',{type:'button',className:'navitem','aria-current':tab==='Calculator'?'page':undefined,onClick:()=>visit('Calculator')},h(Icon,{name:'Calculator'}),sections.Calculator[0])),
    h(Research.RailBrief,{onOpen:()=>visit('Morning')}));
}
const fmt=x=>x==null?'—':Number.isFinite(x)?new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(x):'Unbounded';
const navFmt=x=>new Intl.NumberFormat('en-IN',{maximumFractionDigits:5}).format(x);
const when=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'First sign-in';
const dateLabel=x=>x?.includes('T')?when(x):x;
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
function Sizes(){
 const [c,C]=state('100000'),[r,R]=state('1'),[e,E]=state('1000'),[s,S]=state('970');
 const plan=DeskMath.position(+c,+r,+e,+s);
 return card('Position size',h('p',{className:'muted'},'Long cash equity, whole shares. Gaps and trading costs can increase the realised loss.'),h('div',{className:'gridform'},input('Capital (₹)',c,C,{type:'number'}),input('Risk per trade (%)',r,R,{type:'number',step:'any'}),input('Planned entry (₹)',e,E,{type:'number',step:'any'}),input('Stop price (₹)',s,S,{type:'number',step:'any'})),plan?h('div',{className:'stats'},stat('Shares',fmt(plan.qty)),stat('Risk at stop','₹'+fmt(plan.risk)),stat('Capital used','₹'+fmt(plan.cost))):msg('Enter positive amounts, a risk of up to 100% and a stop below entry.'));
}
function Market({fund=false,swing=false,watch,entries=[],initialSymbol}){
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
 const change=stats?.change;
 const quote=data&&(fund?h('div',null,h('h3',null,data.name),h('div',{className:'stats'},stat('NAV per unit','₹'+navFmt(data.price)),stat('Daily change',change==null?'—':fmt(change)+'%')),
  h('p',null,h('strong',null,data.delivery),' · ',dateLabel(data.asOf)),h('p',{className:'muted'},h('a',{href:data.url,target:'_blank',rel:'noreferrer'},data.source))):
  h('header',{className:'equity-quote-header'},
   h('div',{className:'equity-identity'},h('h2',null,data.symbol),h('p',null,data.name)),
   h('div',{className:'equity-price'},h('strong',null,'₹'+fmt(data.price)),
    h('span',{className:change==null?'muted':change<0?'negative':'positive'},change==null?'Daily change unavailable':(change>0?'+':'')+fmt(change)+'% daily')),
   h('div',{className:'equity-watch-action'},save,msg(note)),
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
 !fund&&h('section',{className:'equity-market-context','aria-label':'Market indices'},h('h2',null,'Market indices'),h(Research.Indices)),swing?h(Sizes):null);
}
function Options(){
 const [spot,U]=state('25000'),[lot,L]=state('1'),[legs,A]=state([{type:'call',side:'buy',strike:'25000',premium:'150',qty:'1'}]);
 function change(i,key,value){A(legs.map((l,j)=>i===j?{...l,[key]:value}:l));}
 const computed=DeskMath.expiry(legs.map(l=>({...l,strike:Number(l.strike||NaN),premium:Number(l.premium===''?NaN:l.premium),qty:Number(l.qty)})),+spot,+lot);
 return h(React.Fragment,null,card('Expiry scenario',h('p',{className:'muted'},'Enter your own premiums and verified contract lot size. Results show gross expiry P&L in rupees. Fees, taxes, early exits and margin are excluded.'),h('div',{className:'row'},input('Reference spot (₹)',spot,U,{type:'number',min:0,step:'any'}),input('Units per lot',lot,L,{type:'number',min:1})),legs.map((l,i)=>h('div',{className:'leg',key:i},select('Option',l.type,v=>change(i,'type',v),['call','put']),select('Side',l.side,v=>change(i,'side',v),['buy','sell']),...['strike','premium','qty'].map((key,j)=>h('label',{key},['Strike','Premium per unit','Lots'][j],h('input',{type:'number',step:key==='qty'?1:'any',value:l[key],onChange:e=>change(i,key,e.target.value)}))),button('Remove',()=>A(legs.filter((_,j)=>j!==i)),'ghost',{disabled:legs.length===1}))),button('Add leg',()=>A([...legs,{...legs[0]}]),'ghost',{disabled:legs.length>=4})),
 computed?h('div',{className:'grid'},card('Payoff limits',h('div',{className:'stats'},stat('Maximum profit',fmt(Math.max(0,computed.best))),stat('Maximum loss',fmt(Math.max(0,-computed.worst)))),h('p',null,'Break-even spot (₹): '+(computed.roots.map(fmt).join(', ')||'None')),computed.flatZero?h('p',null,'The payoff is zero across a range of spots.'):null),card('Spot at expiry',h(DeskCharts.Payoff,{rows:computed.chart}),table(['Underlying (₹)','Gross P&L (₹)'],computed.levels.map(r=>[fmt(r.spot),h('strong',{className:r.pnl<0?'negative':'positive'},fmt(r.pnl))])))):msg('Check the strike, lot size, quantities and premiums.'));
}
function Watchlist({book,update,inspect,review}){
 const [kind,K]=state('stock'),[error,E]=state(''),[busy,B]=state(false);
 const [view,show]=state('All'),[removing,confirm]=state(null),[notice,announce]=state('');
 const [editing,setEditing]=state(null),[quantity,setQuantity]=state(''),[unitCost,setUnitCost]=state('');
 const rows=book.entries.filter(e=>e.kind==='Watchlist'),position=rows.find(r=>r.id===editing);
 const instrument=r=>r.instrument||(/^\d{5,7}$/.test(r.symbol)?'fund':'stock');
 const groups={All:rows,Holdings:rows.filter(r=>r.holding),Equities:rows.filter(r=>instrument(r)==='stock'),Funds:rows.filter(r=>instrument(r)==='fund')};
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
 h('div',{className:'tools',role:'group','aria-label':'Search in'},['stock','fund'].map(k=>button(k==='stock'?'Equities':'Funds',()=>K(k),'pill',{key:k,'aria-pressed':kind===k}))),
 h(InstrumentPicker,{key:kind,kind,label:'Find an instrument to add',filters:kind==='fund',privateSearch:true,onPick:add})),
 h('div',{role:'status',className:'watch-status'},busy?'Saving…':notice),msg(error)),
 position&&h('form',{className:'card',onSubmit:save,'aria-label':'Edit position for '+position.symbol},
   h('h3',null,'Position · '+position.symbol),
   h('p',{className:'muted'},'Enter current quantity and average purchase cost per '+(instrument(position)==='fund'?'unit':'share')+'. Both fields are optional and saved to this account on this device.'),
   h('div',{className:'row'},input(instrument(position)==='fund'?'Units held':'Shares held',quantity,setQuantity,
     {type:'number',step:instrument(position)==='fund'?'any':1,min:0,max:1e12,autoFocus:true}),
     input('Average cost per '+(instrument(position)==='fund'?'unit':'share')+' (₹)',unitCost,setUnitCost,{type:'number',step:'any',min:0,max:1e12})),
   h('div',{className:'tools'},submit('Save position',busy),button('Cancel',()=>setEditing(null),'pill',{disabled:busy}))),
 rows.length?h(React.Fragment,null,
   h('div',{className:'watch-bar'},h('div',{className:'tools',role:'group','aria-label':'Filter saved instruments'},
     Object.entries(groups).map(([label,items])=>button(label+' · '+items.length,()=>{show(label);confirm(null);},'pill',{key:label,'aria-pressed':label===view}))),
     button('Review in AI desk',review,'ghost')),
   groups[view].length?h('ul',{className:'watch-list'},groups[view].map(r=>
     h('li',{key:r.id},
       h('div',{className:'watch-name'},h('strong',null,r.symbol),h('small',null,instrument(r)==='fund'?'AMFI':'NSE'),h('span',null,r.note||r.symbol)),
       h('label',{className:'check'},h('input',{type:'checkbox',checked:r.holding===true,disabled:busy,'aria-label':'I hold '+r.symbol,onChange:e=>{const holding=e.target.checked;act(()=>update('holding',{id:r.id,holding}));}}),r.holding?'Held':'Watch only'),
       h('div',{className:'tools'},button('Open',()=>inspect(r.symbol,instrument(r)),'pill'),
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
function Notebook({book,update}){
 const [kind,K]=state('Watchlist'),[symbol,S]=state(''),[note,N]=state(''),[err,E]=state(''),[busy,B]=state(false);
 async function run(fn){B(true);E('');try{await fn();}catch(x){E(x.message);}finally{B(false);}}
 return h('div',{className:'grid'},card('New entry',h('form',{onSubmit:e=>{e.preventDefault();run(async()=>{await update('save',{kind,symbol:symbol.trim().toUpperCase(),note});S('');N('');});}},select('Entry type',kind,K,['Watchlist','Journal']),h(InstrumentPicker,{label:'Symbol or scheme code',value:symbol,kind:/^\d/.test(symbol)?'fund':'stock',onChange:S,privateSearch:true,onPick:r=>S(r.code)}),h('label',null,'Trade thesis or note',h('textarea',{value:note,maxLength:3000,onChange:e=>N(e.target.value)})),h('div',{className:'tools'},submit('Save entry',busy))),msg(err)),card('Saved entries · '+book.entries.length,book.entries.length?book.entries.map(x=>h('article',{className:'entry',key:x.id},h('small',null,x.kind+' · '+when(x.when)),h('h3',null,x.symbol),h('p',null,x.note),button('Remove entry',()=>run(()=>update('remove',{id:x.id})),'pill',{disabled:busy}))):h('p',{className:'muted'},'Your saved symbols and journal entries appear here.')));
}
function Account({user,book,update,onExit}){
 const [health,H]=state(null),[err,E]=state('');effect(()=>{fetch('/health').then(r=>r.json()).then(H).catch(()=>E('Health check unavailable.'));},[]);
 async function run(fn){E('');try{await fn();}catch(x){E(x.message);}}
 return h('div',{className:'grid'},card(user.username,h('p',null,'Signed in '+when(user.login)),h('p',null,'Previous login: '+when(user.previousLogin)),select('Open this section after sign-in',book.home,v=>run(()=>update('preference',{home:v})),tabs),h('div',{className:'tools'},button('Sign out',()=>run(()=>onExit('logout'))),button('Sign out all sessions',()=>run(()=>onExit('revoke')))),msg(err)),card('Recent sign-ins',table(['Time in India'],user.logins.map(x=>[when(x)]))),card('Local services',health?h('div',null,h('p',null,'Storage: '+(health.database==='mongo'?'MongoDB':'SQLite offline mode')),h('p',{className:'muted'},'Release '+(health.version||'Unknown')+(health.revision?' · Git '+health.revision.slice(0,10):' · development checkout')),table(['Service','Status'],Object.entries(health.services).map(([k,v])=>[k,v?'Ready':'Unavailable']))):'Checking…'));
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
const sectionPaths={Watchlist:'watchlist',Morning:'morning-wire',AIDesk:'ai-desk',Calculator:'calculator',Stocks:'equity-tape',Scorer:'signal-lab',Funds:'fund-explorer',Swing:'swing-desk',Options:'payoff-studio',Notebook:'field-notes',Account:'system-console'};
function sectionFromAddress(){
  return Object.keys(sectionPaths).find(name=>'#'+sectionPaths[name]===window.location.hash);
}
function App(){
 const [ticker,setTicker]=state('TCS'),[stockRequest,setStockRequest]=state(0),[scheme,setScheme]=state('119018'),[schemeRequest,setSchemeRequest]=state(0),[passive,setPassive]=state(false);
 const schemePanel=ref(null),focusScheme=ref(false);
 const heading=ref(null),focusSection=ref(false);
 const [user,U]=state(null),[ready,R]=state(false),[tab,T]=state('Stocks'),[book,B]=state(null),[error,E]=state('');
 const identity=ref(user);identity.current=user;
 const [searching,setSearching]=state(false);
 function out(){identity.current=null;setSearching(false);setTicker('TCS');setScheme('119018');U(null);B(null);E('');T('Stocks');}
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
 effect(()=>{let active=true;if(user){api('/api/book').then(b=>{if(active){B(b);T(sectionFromAddress()||b.home);E('');}}).catch(x=>{if(active)E(x.message);});}return ()=>{active=false;};},[user]);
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
 const inspect=(s,k)=>{if(k==='fund'){showScheme(s);openSection('Funds');}else{setTicker(s);setStockRequest(n=>n+1);openSection('Stocks');}};
 const shortlist=()=>h(Research.Shortlist,{inspect});
 const screens={
   AIDesk:()=>h(DecisionDesk.Page,{revision:book.revision,inspect,openWatchlist:()=>openSection('Watchlist')}),
   Morning:()=>h(React.Fragment,null,h(Research.Morning),h(Research.Patterns,{inspect}),shortlist()), Calculator:()=>h(StrategyTools.Calculator),
   Stocks:()=>h(Market,{key:'equity/'+stockRequest,watch,entries:book.entries,initialSymbol:ticker}), Funds:()=>h(React.Fragment,null,
     h('div',{className:'tools fund-jump','aria-label':'Fund Explorer views'},
       button('Active funds',()=>setPassive(false),'pill',{'aria-pressed':!passive}),
       button('Index funds & ETFs',()=>setPassive(true),'pill',{'aria-pressed':passive}),
       button('Find scheme',()=>{focusFundPanel();schemePanel.current?.querySelector('input')?.focus({preventScroll:true});},'pill')),
     h(passive?Research.PassiveFunds:Research.FundComparison,{inspect:showScheme}),
     h('section',{ref:schemePanel,tabIndex:-1,'aria-label':'Individual scheme',className:'fund-profile-panel'},
       h(Market,{key:'fund/'+schemeRequest,fund:true,watch,entries:book.entries,initialSymbol:scheme}))),
   Swing:()=>h(React.Fragment,null,h(Research.Patterns,{inspect}),shortlist(),h(Market,{key:'swing',swing:true,watch,entries:book.entries,initialSymbol:ticker})), Options:()=>h(React.Fragment,null,h(StrategyTools.Monthlies),h(Research.OptionsResearch),h(Options)), Scorer:()=>h(ScorerSection),
   Watchlist:()=>h(Watchlist,{book,update,inspect,review:()=>openSection('AIDesk')}),
   Notebook:()=>h(Notebook,{book,update}), Account:()=>h(Account,{user,book,update,onExit})
 };
 let body;
 if(!ready)body=h('p',{className:'launch',role:'status'},'Opening terminal…');
 else if(!user)body=h('main',{className:'login-stage',id:'workspace',tabIndex:-1},
   h('section',{className:'login-art','aria-label':'Market research terminal'},
     h('span',{className:'kicker'},'Indian markets'),h('h2',null,'Market research terminal'),
     h('p',null,'Equities, funds and derivatives in one local workspace.')),
   h('div',{className:'login-side'},msg(error),h(Login,{onUser:U})));
 else body=h('div',{className:'frame'},h(Rail,{tab,onTab:openSection}),
   h('main',{className:'shell',id:'workspace',tabIndex:-1},
     h('header',{className:tab==='Morning'?'page-head page-head-wire':'page-head'},
       h('div',{className:'page-icon'},h(Icon,{name:sections[tab]?tab:'Stocks'})),
       h('div',null,h('span',{className:'page-category'},view[1]),h('h1',{ref:heading,tabIndex:-1},view[0]),
         h('p',{className:'page-description'},view[2]))),
     msg(error),book?(screens[tab]||screens.Stocks)():h('p',{role:'status'},'Loading your workspace…'),
     h('footer',null,'Parallax / Indian markets · INR · Asia/Kolkata')));
 return h(React.Fragment,null,h('a',{className:'skip',href:'#workspace',onClick:e=>{e.preventDefault();document.getElementById('workspace')?.focus();}},'Skip to workspace'),
   h(Header,{user,onSearch:()=>setSearching(true),onAccount:()=>openSection('Account')}),
   user?h(Research.Provider,{user,key:user.username+'/'+user.login},body,searching&&h(QuickSearch,{inspect,close:()=>setSearching(false)})):body);
}
ReactDOM.createRoot(document.getElementById('root')).render(h(App));
