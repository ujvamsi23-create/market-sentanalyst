'use strict';
const Research=(()=>{
  const h=React.createElement, {useState,useEffect,useRef,useContext}=React;
  const Session=React.createContext(null);
  const external=(name,url)=>/^https:\/\//i.test(url||'')?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},name):null;
  const notice=text=>text?h('p',{className:'msg',role:'status'},text):null;
  const num=(x,digits=2)=>x!=null && Number.isFinite(Number(x))?Number(x).toLocaleString('en-IN',{maximumFractionDigits:digits}):'—';
  const at=x=>x?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST':'—';
  const linkTV=s=>'https://www.tradingview.com/chart/?symbol='+encodeURIComponent('NSE:'+s);
  const linkGF=s=>'https://www.google.com/finance/quote/'+encodeURIComponent(s)+':NSE';
  const tradingViewSignIn=()=>external('Sign in to TradingView','https://www.tradingview.com/accounts/signin/');
  function useResource(path,refresh=0){
    const [v,set]=useState({}),[attempt,retry]=useState(0);
    useEffect(()=>{
      const abort=new AbortController();
      let pending=false;
      set({});
      async function update(){
        if(pending)return;
        pending=true;
        try{
          const r=await fetch(path,{signal:abort.signal,headers:refresh?{'X-Desk-Poll':'1'}:{}});
          const data=await r.json();
          if(!r.ok)throw Error(data.error||'Data unavailable.');
          if(!abort.signal.aborted)set({data});
        }catch(err){if(!abort.signal.aborted)set(old=>({...old,error:err.message}));}
        finally{pending=false;}
      }
      const onVisible=()=>{if(!document.hidden)update();};
      update();
      const timer=refresh&&setInterval(onVisible,refresh);
      if(refresh)document.addEventListener('visibilitychange',onVisible);
      return ()=>{abort.abort();clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
    },[path,attempt,refresh]);
    return {...v,retry:()=>retry(n=>n+1)};
  }
  function Pending({value,label}){
    return h('div',{className:'research-loading',role:'status'},value.error||'Loading '+label+'…',value.error&&button('Retry',value.retry,'pill'));
  }
  function Provider({user,children}){
    const [status,setStatus]=useState({connected:false}),[open,setOpen]=useState(false),[error,setError]=useState('');
    const [answers,setAnswers]=useState({}), requestVersion=useRef(0);
    const [chatTurns,setChatTurns]=useState([]),[chatPending,setChatPending]=useState(''),[chatError,setChatError]=useState('');
    const [backupEnabled,setBackupEnabled]=useState(false), backupKey=useRef(''), chatRequest=useRef(null);
    const [preferPro,setPreferPro]=useState(false);
    const news=useResource('/api/research/news',300000);
    async function request(action,body,signal){
      const headers={'X-Desk-User':user.username};
      if(body)headers['Content-Type']='application/json';
      if(action==='session')headers['X-Desk-Poll']='1';
      const r=await fetch('/api/ai/'+action,{method:body?'POST':'GET',headers,signal,...(body?{body:JSON.stringify(body)}:{})});
      const value=await r.json();if(!r.ok){if(r.status===401||r.status===409)window.dispatchEvent(new Event('desk-signout'));throw Error(value.error||'Research failed.');}
      return value;
    }
    useEffect(()=>{
      let live=true,pending=false;
      async function poll(){
        if(pending)return;
        pending=true;
        const id=requestVersion.current;
        try{const data=await request('session');if(live&&id===requestVersion.current){setStatus(data);setError('');if(!data.connected)setAnswers(current=>Object.keys(current).length?{}:current);}}
        catch(e){if(live&&id===requestVersion.current)setError(e.message);}
        finally{pending=false;}
      }
      const onVisible=()=>{if(!document.hidden)poll();};
      poll();const timer=setInterval(onVisible,30000);
      document.addEventListener('visibilitychange',onVisible);
      return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
    },[user.username]);
    useEffect(()=>()=>{chatRequest.current?.abort();chatRequest.current=null;backupKey.current='';},[]);
    function setBackup(key,pro=false){
      if(chatRequest.current){chatRequest.current.abort();chatRequest.current=null;setChatPending('');}
      if(key!==null)backupKey.current=key.trim();
      setPreferPro(Boolean(backupKey.current)&&pro);
      setBackupEnabled(Boolean(backupKey.current));
    }
    function clearChat(){
      chatRequest.current?.abort();
      chatRequest.current=null;
      setChatTurns([]);setChatPending('');setChatError('');
    }
    async function sendChat(input){
      const question=input.trim().slice(0,600);
      if(!question||chatRequest.current)return;
      const controller=new AbortController();
      chatRequest.current=controller;
      setChatPending(question);setChatError('');
      const history=chatTurns.slice(-3).map(({question,report})=>({question,
        answer:(report.blocks||[]).map(block=>block.text).join('\n').slice(0,600)}));
      try{
        const report=await request('chat',{question,history,...(backupKey.current?{geminiKey:backupKey.current,preferPro}:{})},controller.signal);
        if(chatRequest.current===controller)setChatTurns(turns=>[...turns,{question,report}].slice(-30));
      }catch(err){
        if(chatRequest.current===controller)setChatError(err.message);
      }finally{
        if(chatRequest.current===controller){chatRequest.current=null;setChatPending('');}
      }
    }
    async function change(action,body){
      const id=++requestVersion.current;
      const res=await request(action,body);
      if(id===requestVersion.current){setStatus(res);setAnswers({});setError('');}
      return res;
    }
    const chat={turns:chatTurns,pending:chatPending,error:chatError,backupEnabled,preferPro,send:sendChat,clear:clearChat,setBackup};
    const value={status,setStatus,request,change,open:()=>setOpen(true),answers,setAnswers,news,error,requestVersion,chat};
    return h(Session.Provider,{value},children,open&&h(KeyDialog,{close:()=>setOpen(false)}));
  }
  function KeyDialog({close}){
    const {status,change}=useContext(Session),dialog=useRef(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
    useEffect(()=>{dialog.current.showModal();},[]);
    async function refresh(){
      setBusy(true);setError('');
      try{await change('session');}catch(e){setError(e.message);}finally{setBusy(false);}
    }
    return h('dialog',{ref:dialog,className:'key-dialog',onCancel:close,'aria-labelledby':'key-title'},
      h('h2',{id:'key-title'},'Local AI'),
      h('p',{className:'model-status'},status.connected?'Ready · '+status.model:status.message||'Checking the model…'),
      h('p',null,'Research runs on this computer. The model uses dated material supplied by the desk.'),
      !status.connected&&!/low memory/.test(status.message)&&h('p',null,'Install or start Ollama and load the Parallax model. The research data and fund filters are available while the model is offline.'),
      !status.connected&&external('Local AI setup','https://github.com/ujvamsi23-create/market-sentanalyst/blob/main/tools/OPERATIONS.md#local-ai'),
      notice(error),h('div',{className:'tools'},!status.connected&&button('Check model',refresh,'pill',{disabled:busy}),button('Close',close,'ghost')));
  }
  function RailBrief({onOpen}){
    const {status,open}=useContext(Session),report=status.edition;
    return h('section',{className:'rail-brief','aria-label':'Morning analysis'},h('small',null,'MORNING EDITION'),h('button',{className:'brief-time',onClick:onOpen},'08:30 ',h('small',null,'IST')),
      h('p',null,report?'Local AI edition ready':status.auto?'Daily edition enabled':'Daily market briefing'),
      button('Read briefing',onOpen,'pill'),h('button',{className:'key-link',onClick:open},status.connected?'Local AI ready':'Local AI status'));
  }
  function Answer({report}){
    if(!report)return null;
    function block(b,i){
      let start=0;const parts=[];
      for(const c of [...b.citations].sort((a,z)=>a.end-z.end)){
        if(!Number.isInteger(c.end)||c.end<start||c.end>b.text.length)continue;
        parts.push(b.text.slice(start,c.end),h('sup',{key:parts.length},external(String(b.citations.indexOf(c)+1),c.url)));start=c.end;
      }
      parts.push(b.text.slice(start));
      return h('section',{key:i,className:'ai-block'},h('div',{className:'ai-text'},...parts),h('ol',null,b.citations.map((c,j)=>h('li',{key:j},external(c.title,c.url)))));
    }
    return h('article',{className:'ai-answer'},h('small',null,report.model+' · Generated '+at(report.generatedAt)),
      report.blocks.map(block),h(Suggestions,{items:report.suggestions}));
  }
  function Suggestions({items=[]}){return items.map((html,i)=>h('iframe',{key:i,title:'Google Search suggestions',className:'google-suggestions',sandbox:'allow-popups allow-popups-to-escape-sandbox',referrerPolicy:'no-referrer',srcDoc:'<meta http-equiv="Content-Security-Policy" content="default-src '+ "'none'; style-src 'unsafe-inline'; img-src data:" +'">'+html}));}
  function ChartReview({symbol,period,anchors,through}){
    const ctx=useContext(Session),[busy,setBusy]=useState(false),[error,setError]=useState('');
    const id=['chart',symbol,period,through,...anchors].join('/');
    async function review(){
      if(!ctx.status.connected){ctx.open();return;}
      setBusy(true);setError('');
      const version=ctx.requestVersion.current;
      try{
        const report=await ctx.request('chart',{symbol,period,anchors,through});
        if(version===ctx.requestVersion.current)ctx.setAnswers(old=>({...old,[id]:report}));
      }catch(err){setError(err.message);}
      finally{setBusy(false);}
    }
    return h('div',{className:'ask-panel'},button(busy?'Reviewing the chart…':'Summarize chart with Local AI',review,'pill',{disabled:busy}),
      notice(error),h(Answer,{report:ctx.answers[id]}));
  }
  function Ask({topic,symbol}){
    const ctx=useContext(Session),[busy,B]=useState(false),[error,E]=useState('');
    const id=topic+'/'+symbol;
    async function ask(){
      if(!ctx.status.connected){ctx.open();return;}
      B(true);E('');const v=ctx.requestVersion.current;
      try{const result=await ctx.request('explain',{topic,symbol});if(v===ctx.requestVersion.current)ctx.setAnswers(old=>({...old,[id]:result}));}catch(e){E(e.message);}finally{B(false);}
    }
    return h('div',{className:'ask-panel'},button(busy?'Researching sources…':'Research '+symbol+' with Local AI',ask,'ghost',{disabled:busy}),notice(error),h(Answer,{report:ctx.answers[id]}));
  }
  function Indices(){
    const v=useResource('/api/research/indices',300000),[selected,choose]=useState('');
    if(!v.data)return h(Pending,{value:v,label:'index observations'});
    const rows=v.data.indices,row=rows.find(r=>r.symbol===selected)||rows[0];
    if(!row)return h('p',{className:'muted'},'No index series available.');
    return h('div',{className:'index-workspace'},
      h('div',{className:'tools',role:'group','aria-label':'Choose an index'},rows.map(r=>button(
        h(React.Fragment,null,r.name,' · ',num(r.price),' ',h('span',{className:r.changePct<0?'negative':'positive'},(r.changePct>0?'+':'')+num(r.changePct)+'%')),
        ()=>choose(r.symbol),'pill',{key:r.symbol,'aria-pressed':row.symbol===r.symbol}))),
      h(DeskCharts.PriceHistory,{rows:row.history,key:row.symbol,indexName:row.name}),
      h('small',{className:'muted'},row.delivery,' · ',external(row.source,row.url)),
      h('div',{className:'source-links'},external('TradingView',row.tradingViewUrl),external('Google Finance',row.googleFinanceUrl),tradingViewSignIn()));
  }
  function Morning(){
    const ctx=useContext(Session),s=ctx.status;
    const [filter,setFilter]=useState(''),[busy,B]=useState(false),[err,E]=useState(''),[preview,P]=useState(null);
    const indices=useResource('/api/research/indices',300000),opening=useResource('/api/research/opening',60000);
    const archive=useResource('/api/research/editions',300000),[archiveDay,setArchiveDay]=useState('');
    const past=(archive.data||[]).filter(entry=>entry.day!==s.day);
    const saved=past.find(entry=>entry.day===archiveDay)||past[0];
    const d=opening.data,report=s.edition||(s.connected&&preview?.day===s.day&&preview.version===ctx.requestVersion.current?preview.report:null);
    const selected=d?.sections.find(g=>g.label===filter),isWaiting=s.retryAt>Date.now();
    async function run(){
      const id=ctx.requestVersion.current;
      B(true);E('');
      try{
        const res=await ctx.request('brief',{});
        if(id===ctx.requestVersion.current){ctx.setStatus(res);P(res.preview?{report:res.preview,day:res.day,version:id}:null);}
      }catch(e){E(e.message);}finally{B(false);}
    }
    const summary=s.edition?'AI edition ready':s.busy||busy?'Research in progress':isWaiting?'Source digest · retry scheduled':s.connected?'Local AI scheduled':'Source digest';
    return h('div',{className:'wire'},
      h('div',{className:'edition-track','aria-label':'Daily edition schedule'},h('b',null,h('i',null),summary),
        h('span',null,h('b',null,'08:00'),' Sources',d?.collectedAt?' ✓':''),h('span',null,h('b',null,'08:30'),' Edition',s.edition?' ✓':''),h('small',null,'IST · '+new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}))),
      h('div',{className:'wire-overview'},h(Wire.Benchmarks,{resource:indices}),h(Wire.Coverage,{data:d,active:selected?.label,choose:setFilter})),
      h(Wire.Brief,{report,data:d,onConnect:ctx.open,connected:s.connected}),
      report&&h('details',{className:'wire-detail'},h('summary',null,'Full Local AI analysis and citations'),h(Answer,{report:{...report,suggestions:[]}})),
      report?.suggestions?.length>0&&h(Suggestions,{items:report.suggestions}),
      h('details',{className:'wire-detail'},h('summary',null,'Edition schedule'),
        h('p',null,'Public headlines are collected at 08:00 IST. The local model prepares the 08:30 edition while the desk is running.'),
        notice(err||s.error||ctx.error||opening.error),isWaiting&&h('p',null,'Next eligible attempt · '+at(s.retryAt)),
        h('div',{className:'tools'},button('Local AI status',ctx.open,'pill'),
          s.connected&&!s.edition&&button('Research now',run,'pill',{disabled:busy||s.busy||isWaiting}))),
      past.length>0&&h('details',{className:'wire-detail'},h('summary',null,'Previous editions'),
        h('label',null,'Edition date',h('select',{value:saved.day,onChange:e=>setArchiveDay(e.target.value)},
          past.map(entry=>h('option',{value:entry.day,key:entry.day},entry.day)))),
        saved.edition&&h(Answer,{report:saved.edition}),
        saved.patternReport&&h(React.Fragment,null,h('h3',null,'08:00 breakout analysis'),h(Answer,{report:saved.patternReport}))),
      h(Wire.Stories,{key:selected?.label||'latest',items:selected?selected.items:ctx.news.data?.items,title:selected?selected.label+' · morning sources':'Latest market news',empty:ctx.news.error||(ctx.news.data?'No dated headlines available.':'Loading latest headlines…')}),
      selected&&button('Show latest news',()=>setFilter(''),'pill'));
  }
  function Profile({fund=false,swing=false,symbol}){
    const v=useResource('/api/research/'+(fund?'fund':'equity')+'?symbol='+encodeURIComponent(symbol)),d=v.data;
    return card(fund?'Scheme fundamentals':'Company research',d?h(React.Fragment,null,
      h('small',{className:'kicker'},(d.category||d.sector||'Research profile')+' / '+symbol),h('h3',null,d.name||symbol),
      h('p',{className:'muted'},'Evidence as of '+(d.asOf||'unavailable')),
      fund?h(React.Fragment,null,h('p',null,[d.amc,d.schemeType,d.plan,d.inception&&'Inception '+d.inception].filter(Boolean).join(' · ')),
        h('div',{className:'stats'},stat('Total expense ratio',d.totalExpenseRatioPct==null?'—':num(d.totalExpenseRatioPct)+'%'),
          stat('Base expense ratio',d.baseExpenseRatioPct==null?'—':num(d.baseExpenseRatioPct)+'%'),stat('AUM (₹ crore)',num(d.aumCr)),stat('Benchmark',d.benchmark||'—')),
        h('small',null,[[d.totalExpenseDate,'TER'],[d.baseExpenseDate,'Base expense'],[d.aumDate,'AUM']].filter(([date])=>date).map(([date,label])=>label+' · '+date).join(' / ')),
        h('h3',null,'NAV performance'),
        table(['Period','Return','From','To'],d.returns.map(r=>[r.label,num(r.valuePct)+'%',r.from||'—',r.to||'—'])),
        h('p',null,'Annualised volatility '+num(d.risk.volatilityPct)+'% · Maximum drawdown '+num(d.risk.maxDrawdownPct)+'%'),
        h('small',null,d.risk.observations+' NAV observations · '+(d.risk.from||'—')+' to '+(d.risk.to||'—')),
        d.holdings.length>0&&h('details',null,h('summary',null,'Portfolio holdings · '+d.portfolioDate),table(['Holding','Weight'],d.holdings.map(r=>[r.name,num(r.weightPct)+'%'])))):
        h(React.Fragment,null,h('div',{className:'profile-metrics'},d.metrics.map((m,i)=>h('div',{key:i},h('small',null,m.label),h('strong',null,m.value==null?'—':typeof m.value==='number'?num(m.value):m.value,' ',m.unit)))),
          d.financials.length>0&&h('details',null,h('summary',null,'Annual statements · ₹ crore'),table(['Period ending','Sales','Profit','OPM %','ROCE %','Tax','Dividend'],d.financials.map(r=>[r.period||'Mar '+r.year,...['sales','pat','opm','roce','tax','dividend'].map(k=>num(r[k]))])))),
      h('h3',null,'What the data suggests'),h('ul',null,(d.inferences||d.insights||[]).map((t,i)=>h('li',{key:i},t))),
      h('p',{className:'muted'},(d.gaps||[]).join(' · ')||d.coverageNote),
      h('div',{className:'source-links'},(d.sources||[]).map((x,i)=>h('span',{key:i},external(x.name||x.label,x.url))))):h(Pending,{value:v,label:'research profile'}),
      !fund&&h('div',{className:'tools'},external('Chart on TradingView',linkTV(symbol)),external('View on Google Finance',linkGF(symbol)),tradingViewSignIn(),external('Screener financials','https://www.screener.in/company/'+encodeURIComponent(symbol)+'/consolidated/')),
      h(Ask,{topic:fund?'fund':swing?'swing':'stock',symbol}));
  }
  function FundComparison({inspect}){
    const [refresh,setRefresh]=useState(0),[state,setState]=useState({busy:true}),[category,choose]=useState('');
    const [query,setQuery]=useState(''),[coverage,setCoverage]=useState('ranked'),[limit,setLimit]=useState(40);
    const [sort,setSort]=useState({key:'rank',direction:1}),[filters,setFilters]=useState(FundFilter.empty);
    const [selected,setSelected]=useState([]);
    const resultsHeading=useRef(null);
    useEffect(()=>{
      const abort=new AbortController();
      let timer;
      async function load(start){
        try{
          const res=await fetch('/api/research/fund-comparison'+(start?'/refresh':''),{method:start?'POST':'GET',signal:abort.signal,
            ...(start?{headers:{'Content-Type':'application/json'},body:'{}'}:{headers:{'X-Desk-Poll':'1'}})});
          const next=await res.json();
          if(!res.ok)throw Error(next.error||'The fund comparison could not be loaded.');
          if(abort.signal.aborted)return;
          setState(next);
          timer=setTimeout(()=>load(false),next.busy?2500:60000);
        }catch(err){if(!abort.signal.aborted){setState(old=>({...old,error:err.message,busy:false}));timer=setTimeout(()=>load(false),60000);}}
      }
      setState(old=>({...old,busy:true,error:''}));
      load(refresh>0);
      return ()=>{abort.abort();clearTimeout(timer);};
    },[refresh]);
    const {data,busy,error}=state;
    const segments=data?.segments||[],starter=data?.starter===true;
    const active=category===FundFilter.ALL?segments:[segments.find(s=>s.name===category)||segments[0]].filter(Boolean);
    const group=category===FundFilter.ALL?'All active categories':active[0]?.name;
    const allRows=React.useMemo(()=>FundFilter.combine(data?.segments||[]),[data]);
    const index=React.useMemo(()=>new Map(allRows.map(row=>[String(row.code),row])),[allRows]);
    const houses=React.useMemo(()=>FundFilter.houseNames(allRows),[allRows]);
    const activeGroups=new Set(active.map(s=>s.name));
    const total=active.reduce((sum,s)=>sum+s.total,0),covered=active.reduce((sum,s)=>sum+s.covered,0);
    const qualified=active.reduce((sum,s)=>sum+s.ranked.length,0),coverageMode=starter?'all':data?.progress&&coverage==='ranked'&&!qualified?'all':coverage;
    function filter(key,value){setFilters(old=>({...old,[key]:value}));setLimit(40);}
    function selectCode(code){setSelected(codes=>codes.includes(code)||codes.length>=3?codes:[...codes,code]);}
    function remove(code){setSelected(codes=>codes.filter(value=>value!==code));}
    const metric=(value,suffix='')=>value==null?'—':num(value,4)+suffix;
    const summaryMetric=(value,suffix='')=>Number.isFinite(value)?value.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})+suffix:'—';
    function resetScreen(nextCategory){
      choose(nextCategory);setQuery('');setCoverage('all');setFilters(FundFilter.empty());
      setLimit(40);setSort({key:'rank',direction:1});
    }
    function compareCategory(name){
      resetScreen(name);
      requestAnimationFrame(()=>{
        resultsHeading.current?.focus({preventScroll:true});
        resultsHeading.current?.scrollIntoView({block:'start'});
      });
    }
    const columns=[['rank','Rank'],['name','Scheme'],['return3y','3-year CAGR'],['excess','Peer excess'],['aum','AUM (₹ crore)'],['ter','Expense ratio'],['alpha','Alpha'],['sortino','Sortino'],['navDate','NAV date'],[null,'Evidence']];
    const excess=FundFilter.excess;
    const value=(r,key)=>key==='excess'?excess(r):r[key]??FundFilter.screenMetric(r,key);
    const visible=allRows.filter(r=>activeGroups.has(r.category)&&FundFilter.matches(r,{...filters,query,coverage:coverageMode})).sort((a,b)=>{
      if(starter&&sort.key==='rank'&&Boolean(a.preview)!==Boolean(b.preview))return a.preview?-1:1;
      const av=value(a,sort.key),bv=value(b,sort.key);
      if(av==null||bv==null)return Number(av==null)-Number(bv==null);
      return (typeof av==='number'?av-bv:String(av).localeCompare(String(bv)))*sort.direction;
    });
    function order(key){
      const direction=sort.key===key?-sort.direction:['rank','name','ter'].includes(key)?1:-1;
      setSort({key,direction});setLimit(40);
    }
    function rankingReason(row,next){
      if(!next)return 'Last qualifying plan in this category.';
      const current=row.metrics,other=next.metrics;
      if(current.return3y!==other.return3y)return num(current.return3y-other.return3y,6)+' percentage points higher 3-year CAGR';
      if(current.alpha!==other.alpha)return num(current.alpha-other.alpha,6)+' percentage points higher alpha at equal CAGR';
      if(current.sortino!==other.sortino)return num(current.sortino-other.sortino,6)+' higher Sortino at equal CAGR and alpha';
      if(current.ter!==other.ter)return num(other.ter-current.ter,6)+' percentage points lower expense ratio at equal CAGR, alpha and Sortino';
      return 'Lower AMFI code '+row.code+' vs '+next.code+' at equal metrics';
    }
    function leagueBars(fund,peer){
      if(!Number.isFinite(fund)||!Number.isFinite(peer))return null;
      const low=Math.min(0,fund,peer),width=Math.max(0,fund,peer)-low||1;
      return h('dl',{className:'fund-return-bars'},[['Leader',fund],['Peer average',peer]].map(([label,value])=>
        h('div',{key:label},h('dt',null,label),h('dd',{title:metric(value,'%')},summaryMetric(value,'%')),
          h('span',{'aria-hidden':true,className:'fund-return-track'},h('i',{style:{left:(Math.min(0,value)-low)/width*100+'%',width:Math.abs(value)/width*100+'%'}})))));
    }
    function rows(items){
      return h('div',{className:'tablewrap fund-results'},h('table',null,
        h('thead',null,h('tr',null,columns.map(([key,label])=>h('th',{key:label,scope:'col',
          'aria-sort':sort.key===key?(sort.direction===1?'ascending':'descending'):undefined},key?
          button(label+(sort.key===key?(sort.direction===1?' ↑':' ↓'):''),()=>order(key),'fund-sort'):label)))),
        h('tbody',null,items.map(r=>{
        const rank=r.rank,next=r.next,code=String(r.code),inComparison=selected.includes(code),preview=r.preview;
        const reason=rank?rankingReason(r,next)+(next&&r.code!==next.code?' · vs #'+(rank+1):''):null;
        const cells=[rank?h('span',{className:'fund-rank','data-leader':rank===1},'#'+rank):'—',
        h('div',{className:'fund-scheme-cell'},h('details',{className:'fund-scheme'},h('summary',null,r.name),
          h('small',null,'AMFI '+r.code+' · '+r.category+' · NAV '+(r.navDate||'unavailable')),
          h('p',null,'AUM '+metric(r.metrics.aum,' crore')+' · Inception '+(r.metrics.inception||'—')+' · Expense ratio '+metric(r.metrics.ter,'%')),
          h('p',null,'Sortino '+metric(r.metrics.sortino)+' · Alpha '+metric(r.metrics.alpha,'%')+' · 3-year CAGR '+metric(r.metrics.return3y,'%')+' · Peer average '+metric(r.categoryReturn,'%')),
          preview&&h('p',null,'Archived NAV return '+metric(preview.return3y,'%')+' from '+preview.returnFrom+' to '+preview.navDate+
            ' · Base expense ratio '+metric(preview.baseExpense,'%')+' as of '+preview.factsDate),
          reason&&h('p',null,reason),r.failed.length>0&&h('p',null,'Failed · '+r.failed.join(', ')),r.missing.length>0&&h('p',null,'Missing · '+r.missing.join(', ')),
          h('div',{className:'tools'},button('Open NAV profile',()=>inspect(r.code),'pill'),external('Source figures',r.source),
            external('Archived NAV history',preview?.source),external('Dated AMC factsheet',preview?.factsSource))),
          button(inComparison?'✓ Added':'+ Compare',()=>inComparison?remove(code):selectCode(code),'fund-row-compare',
            {disabled:!inComparison&&selected.length>=3,'aria-pressed':inComparison,'aria-label':(inComparison?'Remove from comparison: ':'Add to comparison: ')+r.name})),
        preview?metric(preview.return3y,'%')+' · '+preview.navDate:metric(r.metrics.return3y,'%'),metric(excess(r),' pp'),
        preview?metric(preview.aum)+' · '+preview.factsDate:metric(r.metrics.aum),metric(r.metrics.ter,'%'),metric(r.metrics.alpha,'%'),metric(r.metrics.sortino),r.navDate||preview?.navDate||'Unavailable',
        h('div',{className:'fund-evidence'},h('span',{className:'fund-evidence-state','data-status':r.status},r.status==='qualified'?'All six rules passed':r.status==='excluded'?'Excluded':'Unverified'),
          reason&&h('small',null,reason),
          r.failed.length>0&&h('small',null,'Failed · '+r.failed.join(', ')),r.missing.length>0&&h('small',null,'Missing · '+r.missing.join(', ')),
          typeof r.benchmark==='string'&&h('small',null,'Benchmark · '+r.benchmark))];
        return h('tr',{key:r.code},cells.map((cell,i)=>h('td',{key:i},cell)));
      }))));
    }
    const highlights=segments.filter((s,i)=>i<3||s.name===group);
    return h('section',{className:'card fund-lab','aria-labelledby':'fund-research'},
      h('header',{className:'fund-lab-head'},h('div',null,h('h2',{id:'fund-research'},'Fund research'),
        h('p',null,'Screen active Direct Growth plans and compare up to three exact AMFI codes.')),
        button(busy?'Checking publications…':'Refresh comparison',()=>setRefresh(n=>n+1),'pill',{disabled:busy})),
      data&&h('small',{className:'fund-market-date muted'},starter?'Bundled AMFI catalogue · '+data.asOf:'Latest matched NAV '+data.asOf+' · Checked '+at(data.checkedAt)),
      notice(error||(busy?'Checking AMFI and scheme publications. Published results remain available during the check.':null)),
      data?.rateLimited&&notice('The scheme publisher rate-limited this refresh. Some evidence is unavailable.'),
      starter&&notice('The bundled catalogue includes selected dated NAV returns and AUM. A current peer average, total expense ratio, alpha and Sortino require verified publications before ranks can appear.'),
      data?.progress&&notice('Current, matched NAV figures are available. Priority categories are being checked first for remaining ranking evidence.'),
      active.length>0&&h(React.Fragment,null,
        highlights.length>0&&h('section',{'aria-labelledby':'fund-category-leaders'},h('h3',{id:'fund-category-leaders'},starter?'Priority categories':'Category leaders'),h('div',{className:'fund-highlights'},highlights.map(s=>{
          const [lead,runnerUp]=s.ranked,archived=!lead&&s.others.find(r=>r.preview?.return3y!=null);
          const peerExcess=lead?excess(lead):null;
          return h('article',{key:s.name,className:'fund-highlight','data-selected':group===s.name},
            h('div',{className:'fund-highlight-top'},h('small',null,s.name+(s.asOf?' · '+s.asOf:'')),lead&&h('span',{className:'fund-highlight-rank'},'#1')),
            h('strong',null,lead?.name||archived?.name||(s.pending?'Checking ranking evidence':starter?'No bundled NAV return':'No verified leader')),
            lead&&peerExcess!=null&&h('small',{title:metric(peerExcess,' pp')},'3-year CAGR · '+(peerExcess>0?'+':'')+summaryMetric(peerExcess,' pp')+' vs peers'),
            lead&&leagueBars(lead.metrics.return3y,lead.categoryReturn),
            archived&&h('span',{className:'muted',title:metric(archived.preview.return3y,'%')},'Archived 3-year CAGR '+summaryMetric(archived.preview.return3y,'%')+' · '+archived.preview.navDate),
            !lead&&!archived&&h('span',{className:'muted'},starter?s.total+' Direct Growth entries in the bundled catalogue.':s.covered+' of '+s.total+' plans have verified returns.'),
            h('div',{className:'fund-highlight-actions'},button('Compare category',()=>compareCategory(s.name),'pill fund-category-pick',{'aria-label':'Compare category: '+s.name,'aria-pressed':group===s.name}),
              (lead||archived)&&button('Open NAV profile',()=>inspect((lead||archived).code),'pill')),
            lead&&h('details',{className:'fund-leader-reason'},h('summary',null,'Why this fund ranks #1'),
              h('p',null,runnerUp?'Passed all six screening rules.':'This was the only plan to pass all six screening rules.'),
              runnerUp&&h('p',null,'#2 '+runnerUp.name),
              runnerUp&&h('p',null,rankingReason(lead,runnerUp)+'.'),
              runnerUp&&h('small',null,'3-year CAGR · #1 '+metric(lead.metrics.return3y,'%')+' · #2 '+metric(runnerUp.metrics.return3y,'%'))));
        }))),
        h('section',{className:'fund-screener-controls','aria-labelledby':'fund-screen-heading'},h('h3',{id:'fund-screen-heading'},'Screen plans'),
        h('div',{className:'fund-filters'},
          h('label',null,'Scheme category',h('select',{value:category===FundFilter.ALL?category:group,onChange:e=>{choose(e.target.value);setLimit(40);}},
            h('option',{value:FundFilter.ALL},'All active categories'),segments.map(s=>h('option',{key:s.name,value:s.name},s.name)))),
          h('label',null,'Filter by AMC, scheme or AMFI code',h('input',{type:'search',value:query,onChange:e=>{setQuery(e.target.value);setLimit(40);},placeholder:'e.g. Invesco or 120403'})),
          h('label',null,'Coverage',h('select',{value:coverageMode,disabled:starter,onChange:e=>{setCoverage(e.target.value);setLimit(40);}},
            h('option',{value:'ranked'},'Ranked plans'),h('option',{value:'all'},'All plans'),h('option',{value:'unverified'},'Unverified plans'))),
          button('Clear filters',()=>resetScreen(FundFilter.ALL),'pill')),
        h(FundFilter.Filters,{filters,houses,onChange:filter})),
        h(FundFilter.Comparison,{selected,selectCode,remove,index,reason:rankingReason,inspect,format:metric}),
        h('div',{className:'breakout-counts'},stat(active.length===1?'Plans in category':'Plans across categories',total),
          stat(starter?'Archived NAV returns':'Verified returns',(starter?allRows.filter(r=>activeGroups.has(r.category)&&r.preview?.return3y!=null).length:covered)+' / '+total),stat('Qualified',starter?'—':qualified),
          active.length===1&&!starter&&stat('3-year peer average',metric(active[0].average,'%'))),
        !starter&&covered<total&&notice(active.length===1?'Partial peer coverage. The category average uses '+covered+' plans with verified returns.':
          'Partial peer coverage. Each category average uses plans with verified returns in that category.'),
        h('h3',{className:'fund-results-heading',ref:resultsHeading,tabIndex:-1},group),
        h('p',{role:'status',className:'muted'},num(visible.length,0)+' '+(visible.length===1?'matching plan':'matching plans')),
        visible.length?rows(visible.slice(0,limit)):h('div',{className:'fund-empty'},
          h('p',null,!total?'The available catalogue has no plans in this category.':
            coverageMode==='ranked'&&!qualified?'No plans in this category have a verified rank yet.':'The current search and filters exclude all plans in this category.'),
          button('Show all plans in '+group,()=>resetScreen(group==='All active categories'?FundFilter.ALL:group),'pill')),
        visible.length>limit&&button('Show more · '+limit+' of '+visible.length,()=>setLimit(n=>n+40),'pill'),
        h('details',null,h('summary',null,'Screen rules and coverage'),
          h('p',null,'Open-ended active Direct Growth plans require AUM above ₹500 crore, more than five years since inception, expense ratio below 1%, Sortino above 0.01 (the numerical equivalent of 1%), alpha above 1%, and a 3-year return above the category average.'),
          h('p',null,'Within each category the desk compares plans on the date with the most matched NAVs. The newer date wins a tie. A separate calendar date can apply to categories with weekend or holiday NAVs.'),
          h('p',null,'The first qualifying plan leads its category. Plans are ordered by 3-year CAGR, then by alpha, Sortino, lower expense ratio and AMFI code.'),
          !starter&&h('p',null,'Passive schemes are outside this ranking. AMFI listed '+num(Object.values(data.passive||{}).reduce((a,b)=>a+b,0),0)+' open-ended index or ETF entries across plan and option variants.'),
          h('div',{className:'source-links'},external('AMFI published NAVs','https://portal.amfiindia.com/spages/NAVAll.txt'),external('Groww mutual-fund directory','https://groww.in/mutual-funds')))));
  }
  function PassiveDisclosure({row,inspect,source}){
    const details=useResource('/api/research/passive-funds/disclosure?code='+encodeURIComponent(row.code)),data=details.data;
    const facts=data?.facts,turnover=row.liquidity,figures=row.figures;
    const pct=value=>value==null?'Unavailable':num(value,4)+'%';
    const value=(n,suffix='')=>n==null?'Unavailable':num(n,3)+suffix;
    const aum=facts?.aumCr??figures?.aumCr,expense=facts?.expensePct??figures?.expensePct;
    return h('article',{className:'passive-disclosure','aria-label':'Passive scheme disclosure'},
      h('h3',null,row.name),h('p',{className:'muted'},'AMFI '+row.code+' · '+row.kind+(turnover?' · NSE '+turnover.ticker:'')+(row.navDate?' · NAV '+row.navDate:'')),
      h('div',{className:'breakout-counts'},stat('Scheme AUM',value(aum,' crore')),stat('Total expense ratio',pct(expense)),
        stat('1Y tracking error',pct(data?.trackingError?.value)),stat('1Y tracking difference',value(data?.trackingDifference?.periods.find(p=>p.label==='1Y')?.value,' pp'))),
      !data&&h(Pending,{value:details,label:'AMFI tracking and plan expense disclosures'}),
      h('ul',null,
        h('li',null,'Benchmark · '+(data?.benchmark||facts?.benchmark||'Unavailable')),
        h('li',null,'AUM date · '+(facts?.aumDate||figures?.aumDate||(aum!=null?'Not supplied by the publisher':'No verified value'))),
        h('li',null,'Expense observation · '+(facts?.expenseDate||(expense!=null?'Publisher supplied no effective date':'No verified value'))),
        h('li',null,'Tracking error · '+(data?.trackingError?.asOf||'No verified disclosure')),
        h('li',null,'Tracking difference · '+(data?.trackingDifference?'AMFI reporting month '+data.trackingDifference.asOf.slice(0,7):'No verified disclosure')),
        h('li',null,turnover?'NSE '+turnover.asOf+' · '+value(turnover.turnoverCr,' crore traded')+' · '+num(turnover.volume,0)+' units':row.kind==='ETF'?'NSE liquidity · No verified ISIN match in an available report':'Exchange liquidity · Not applicable to an unlisted index fund')),
      data?.trackingDifference&&table(['Tracking difference period','Difference (percentage points)'],data.trackingDifference.periods.map(p=>[p.label,num(p.value,4)])),
      h('div',{className:'source-links'},button('Open NAV profile',()=>inspect(row.code),'pill'),external('AMFI NAV publication',source),
        external('AMFI tracking disclosures',data?.source||'https://www.amfiindia.com/otherdata/tracking-error'),
        external('NSE session bhavcopy',turnover?.url),external('Plan figures',figures?.url),
        ...(facts?.sources||[]).filter(r=>r.url!==figures?.url).map(r=>h('span',{key:r.url},external(r.name,r.url)))));
  }
  function PassiveFunds({inspect}){
    const path='/api/research/passive-funds',resource=useResource(path,15000);
    const [query,setQuery]=useState(''),[kind,setKind]=useState(''),[selected,setSelected]=useState(''),
      [sort,setSort]=useState('name'),[limit,setLimit]=useState(32),[refreshing,setRefreshing]=useState(false),[error,setError]=useState('');
    const report=resource.data,d=report?.data,items=d?.items||[];
    const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const rows=items.filter(r=>(!kind||r.kind===kind)&&words.every(w=>[r.name,r.code,r.amc,r.liquidity?.ticker].join(' ').toLowerCase().includes(w)));
    if(sort!=='name')rows.sort((a,b)=>{
      const value=r=>sort==='turnover'?r.liquidity?.turnoverCr:sort==='aum'?r.figures?.aumCr:r.figures?.expensePct;
      const left=value(a),right=value(b);
      if(left==null||right==null)return Number(left==null)-Number(right==null);
      return (left-right)*(sort==='expense'?1:-1);
    });
    const disclosure=items.find(r=>r.code===selected);
    function choose(code){setSelected(code);requestAnimationFrame(()=>document.getElementById('passive-disclosure')?.focus());}
    async function refresh(){
      setRefreshing(true);setError('');
      try{await api(path+'/refresh',{});resource.retry();}catch(err){setError(err.message);}
      finally{setRefreshing(false);}
    }
    return h('section',{className:'card fund-lab','aria-labelledby':'passive-research'},
      h('header',{className:'fund-lab-head'},h('div',null,h('h2',{id:'passive-research'},'Passive index funds and ETFs'),
        h('p',null,'Find an AMFI plan or NSE ETF and open its dated cost, liquidity and tracking evidence.')),
        button('Refresh passive data',refresh,'pill',{disabled:refreshing||report?.busy})),
      notice(error||report?.error||(report?.busy?'Checking the latest AMFI and NSE publications.':null)),
      !report&&h(Pending,{value:resource,label:'passive catalogue'}),
      d&&h(React.Fragment,null,h('p',{className:'fund-market-date muted'},(d.starter?'Bundled AMFI catalogue':'Latest AMFI NAV publication')+' · '+d.asOf+(d.nseDate?' · Latest verified NSE session '+d.nseDate:'')),
        h('div',{className:'fund-filters'},h('label',null,'Find passive schemes',h('input',{type:'search',value:query,placeholder:'Scheme, AMFI code, fund house or NSE ticker',onChange:e=>{setQuery(e.target.value);setLimit(32);}})),
          h('label',null,'Instrument type',h('select',{value:kind,onChange:e=>{setKind(e.target.value);setLimit(32);}},['','Index fund','ETF'].map(type=>h('option',{key:type,value:type},type||'Index funds and ETFs')))),
          h('label',null,'Sort passive schemes',h('select',{value:sort,onChange:e=>{setSort(e.target.value);setLimit(32);}},
            [['name','Scheme name'],['turnover','NSE turnover · Highest first'],['aum','AUM · Highest first'],['expense','TER · Lowest first']].map(([key,label])=>h('option',{key,value:key},label))))),
        h('p',{role:'status',className:'muted'},num(rows.length,0)+' matching AMFI plans · '+num(rows.filter(r=>r.figures?.expensePct!=null).length,0)+' with verified expense figures · '+num(rows.filter(r=>r.liquidity).length,0)+' matched to NSE traded value'),
        disclosure&&h('section',{id:'passive-disclosure',tabIndex:-1},h(PassiveDisclosure,{key:selected,row:disclosure,inspect,source:d.source})),
        rows.length?table(['Scheme','Type','AUM (₹ crore)','TER','NSE turnover (₹ crore)','NSE volume (units)','NSE session'],rows.slice(0,limit).map(r=>[
          h('div',{className:'fund-scheme-cell'},button(r.name,()=>choose(r.code),'pill',{'aria-pressed':selected===r.code}),h('small',null,'AMFI '+r.code+(r.liquidity?' · '+r.liquidity.ticker:''))),r.kind,
          num(r.figures?.aumCr),r.figures?.expensePct==null?'—':num(r.figures.expensePct,4)+'%',
          r.kind==='ETF'?num(r.liquidity?.turnoverCr):'N/A',r.kind==='ETF'?num(r.liquidity?.volume,0):'N/A',r.kind==='ETF'?(r.liquidity?.asOf||'—'):'N/A'])):notice('No passive schemes match these filters.'),
        rows.length>limit&&button('Show more · '+limit+' of '+rows.length,()=>setLimit(n=>n+32),'pill'),
        h('details',null,h('summary',null,'Metric definitions and sources'),
          h('p',null,'ETF liquidity is the exchange’s reported value and units traded in one dated NSE session. It measures observed trading activity. Bid–ask spreads and executable order size are unavailable. Unlisted index funds transact at NAV.'),
          h('p',null,'Tracking error measures the variability of daily return differences over a rolling year. Tracking difference is the signed fund-versus-benchmark performance gap, in percentage points, published by AMFI. Open an exact AMFI scheme to check available periods and disclosures.'),
          h('p',null,'Expense ratio is the total expense ratio for the exact plan. AUM is scheme size. Publisher and observation dates may differ across metrics.'),
          h('div',{className:'source-links'},external('AMFI NAV publication',d.source),external('NSE official reports',d.nseSource||'https://www.nseindia.com/all-reports'),external('AMFI tracking disclosures','https://www.amfiindia.com/otherdata/tracking-error')))));
  }
  function Patterns({inspect}){
    const value=useResource('/api/research/patterns',30000),scan=value.data;
    const {status}=useContext(Session);
    if(!scan)return card('08:00 breakout scan',h(Pending,{value,label:'public NSE chart coverage'}));
    return card('08:00 pattern scan',h('small',{className:'muted'},'IST · NSE daily bars'+(scan.session?' · Session '+scan.session:'')),
      h('div',{className:'breakout-counts'},stat('Scanned',scan.assessed+' / '+scan.universe),stat('Symbols with a pattern',scan.complete?scan.triggered:'—'),
        ...(scan.models||[]).map(model=>stat(model.name,scan.complete?model.count:'—')),
        stat('Volume confirmed',scan.complete?scan.volumeConfirmed:'—'),stat('Quality-filtered',scan.complete?scan.items.length:'—')),
      scan.complete&&scan.assessed<scan.universe&&notice('Partial universe coverage. Symbols require valid bars for every session in the scan window.'),
      !scan.complete&&notice(scan.busy?'Loading daily exchange reports…':'Awaiting verified NSE sessions through '+scan.through+(scan.latest?' · Latest archive '+scan.latest:'')+'.'),
      scan.missingSessions?.length>0&&h('p',{className:'muted'},'Missing reports · '+scan.missingSessions.join(', ')),
      scan.complete&&!scan.classificationCurrent&&notice('The quality shortlist needs a current AMFI large-cap classification.'),
      scan.items.length?table(['NSE ticker','Close (₹)','Confirmed pattern and trigger (₹)','Volume vs. average'],scan.items.map(r=>[
        button(r.symbol,()=>inspect(r.symbol),'pill'),num(r.close),h('ul',{className:'pattern-matches'},r.matches.map(m=>h('li',{key:m.id},(scan.models.find(x=>x.id===m.id)?.name||m.id)+' · '+num(m.level)))),num(r.volumeRatio)+'×'])):
        scan.complete&&scan.classificationCurrent&&h('p',null,'No large-cap company cleared the pattern, volume and fundamental checks.'),
      h('details',null,h('summary',null,'Scan rules and sources'),h('ul',null,(scan.models||[]).map(m=>h('li',{key:m.id},h('strong',null,m.name+' · '),m.rule))),
        h('p',null,'Highlighted companies cleared the pattern with at least 1.5× the average volume of the previous 20 sessions, current AMFI large-cap membership and the desk’s fundamental checks. Individual pattern counts can overlap.'),
        external('NSE daily reports',scan.source)),
      status.patternError&&h('small',{className:'muted'},status.patternError),
      status.patternReport&&h('details',null,h('summary',null,'Local AI breakout review and sources'),h(Answer,{report:status.patternReport})));
  }
  function Shortlist({inspect}){
    const v=useResource('/api/research/shortlist',60000),d=v.data;
    if(!d)return card('Large-cap swing shortlist',h(Pending,{value:v,label:'large-cap quality and swing screens'}));
    return card('Large-cap swing shortlist',
      h('small',{className:'kicker'},d.fresh?'Verified NSE close · '+d.priceSession:'Checking the latest NSE close'),
      h('p',null,d.universe+' large caps · '+d.fundamentalsPassed+' passed fundamentals · '+d.assessed+' assessed for trend · '+d.eligible+' qualified.'),
      h('p',null,d.coverageNote),
      d.items.length?table(['Rank','Company','Close ₹','20-session move','RSI','Setup'],d.items.map((r,i)=>[i+1,button(r.symbol,()=>inspect(r.symbol),'pill'),num(r.price),num(r.return20d)+'%',num(r.rsi),r.reason])):
        d.fresh&&d.assessed>0?notice('No company with complete evidence cleared every swing rule.'):null,
      h('details',null,h('summary',null,'Coverage, evidence and selection rules'),
        h('p',null,'Expected session '+(d.expectedSession||'awaiting calendar')+' · Latest published close '+(d.priceSession||'awaiting archive')+
          ' · Checked '+at(d.checkedAt)+' · AMFI classification '+d.classificationDate),
        table(['Screen outcome','Companies'],Object.entries(d.stages||{})),
        h('ul',null,d.rules.map((t,i)=>h('li',{key:i},t))),
        h('div',{className:'tools'},external('AMFI classification',d.source),external('NSE trading calendar',d.calendarSource),external('NSE daily close',d.archiveSource))),
      h('div',{className:'tools'},button('Refresh shortlist',v.retry,'pill'),d.refreshing&&h('small',null,'Updating source coverage in the background.')),notice(v.error));
  }
  function OptionsResearch(){
    const [symbol,setSymbol]=useState('TCS'),[query,setQuery]=useState('TCS');
    return card('Contract research',h(InstrumentPicker,{label:'Underlying NSE symbol',value:query,onChange:setQuery,onPick:r=>{setQuery(r.code);setSymbol(r.code);}}),external('Open underlying on TradingView',linkTV(symbol)),external('Google Finance',linkGF(symbol)),tradingViewSignIn(),h(Ask,{key:symbol,topic:'options',symbol}));
  }
  return {useSession:()=>useContext(Session),Provider,RailBrief,Morning,Profile,Shortlist,Patterns,Indices,OptionsResearch,FundComparison,PassiveFunds,ChartReview,Answer};
})();
