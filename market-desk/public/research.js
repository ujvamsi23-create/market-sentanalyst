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
          const r=await fetch(path,{signal:abort.signal});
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
    const news=useResource('/api/research/news',300000);
    async function request(action,body){
      const r=await fetch('/api/ai/'+action,{method:body?'POST':'GET',headers:{'X-Desk-User':user.username,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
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
    async function change(action,body){
      const id=++requestVersion.current;
      const res=await request(action,body);
      if(id===requestVersion.current){setStatus(res);setAnswers({});setError('');}
      return res;
    }
    const value={status,setStatus,request,change,open:()=>setOpen(true),answers,setAnswers,news,error,requestVersion};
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
      !status.connected&&h('p',null,'Install or start Ollama and load the Parallax model. The research data and fund filters are available while the model is offline.'),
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
  function IndexTile({row}){
    const [period,P]=useState(30);
    const rows=row.history.slice(-period),values=rows.map(r=>r.close),lo=Math.min(...values),hi=Math.max(...values);
    const pts=values.map((v,i)=>[i*320/(values.length-1||1),60-(v-lo)*52/(hi-lo||1)].join(',')).join(' ');

    return h('section',{className:'index-tile'},h('div',{className:'index-title'},h('h3',null,row.name),h('span',{className:row.changePct>=0?'positive':'negative'},num(row.changePct)+'%')),
      h('strong',null,num(row.price)),h('svg',{viewBox:'0 0 320 70',preserveAspectRatio:'none',role:'img','aria-label':row.name+' daily closes in index points'},h('polygon',{points:'0,70 '+pts+' 320,70'}),h('polyline',{points:pts})),
      h('div',{className:'index-tools'},[5,30,90].map(n=>h('button',{key:n,'aria-pressed':period===n,onClick:()=>P(n)},n+'D')),external('TradingView',row.tradingViewUrl),external('Google Finance',row.googleFinanceUrl)),
      h('small',null,(rows[0]?.date||'—')+' – '+(rows.at(-1)?.date||'—')+' · '+row.delivery+' · ',external(row.source,row.url)));
  }
  function Indices(){
    const v=useResource('/api/research/indices');
    return v.data?h('div',{className:'indices'},v.data.indices.map(r=>h(IndexTile,{key:r.symbol,row:r}))):h(Pending,{value:v,label:'index observations'});
  }
  function Morning(){
    const ctx=useContext(Session),s=ctx.status;
    const [filter,setFilter]=useState(''),[busy,B]=useState(false),[err,E]=useState(''),[preview,P]=useState(null);
    const indices=useResource('/api/research/indices',300000),opening=useResource('/api/research/opening',60000);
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
          d.financials.length>0&&h('details',null,h('summary',null,'Annual statements · ₹ crore'),table(['FY','Sales','Profit','OPM %','ROCE %','Tax','Dividend'],d.financials.map(r=>[r.year,...['sales','pat','opm','roce','tax','dividend'].map(k=>num(r[k]))])))),
      h('h3',null,'What the data suggests'),h('ul',null,(d.inferences||d.insights||[]).map((t,i)=>h('li',{key:i},t))),
      h('p',{className:'muted'},(d.gaps||[]).join(' · ')||d.coverageNote),
      h('div',{className:'source-links'},(d.sources||[]).map((x,i)=>h('span',{key:i},external(x.name||x.label,x.url))))):h(Pending,{value:v,label:'research profile'}),
      !fund&&h('div',{className:'tools'},external('Chart on TradingView',linkTV(symbol)),external('View on Google Finance',linkGF(symbol)),external('Screener financials','https://www.screener.in/company/'+encodeURIComponent(symbol)+'/consolidated/')),
      h(Ask,{topic:fund?'fund':swing?'swing':'stock',symbol}));
  }
  function FundComparison({inspect}){
    const [refresh,setRefresh]=useState(0),[state,setState]=useState({busy:true}),[category,choose]=useState('');
    const [query,setQuery]=useState(''),[coverage,setCoverage]=useState('ranked'),[limit,setLimit]=useState(40);
    const [sort,setSort]=useState({key:'rank',direction:1}),[filters,setFilters]=useState(FundFilter.empty);
    const [selected,setSelected]=useState([]);
    useEffect(()=>{
      const abort=new AbortController();
      let timer;
      async function load(start){
        try{
          const res=await fetch('/api/research/fund-comparison'+(start?'/refresh':''),{method:start?'POST':'GET',signal:abort.signal,
            ...(start?{headers:{'Content-Type':'application/json'},body:'{}'}:{})});
          const next=await res.json();
          if(!res.ok)throw Error(next.error||'The fund comparison could not be loaded.');
          if(abort.signal.aborted)return;
          setState(next);
          if(next.busy)timer=setTimeout(()=>load(false),2500);
        }catch(err){if(!abort.signal.aborted)setState(old=>({...old,error:err.message,busy:false}));}
      }
      setState(old=>({...old,busy:true,error:''}));
      load(true);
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
    const qualified=active.reduce((sum,s)=>sum+s.ranked.length,0),coverageMode=starter?'all':coverage;
    function filter(key,value){setFilters(old=>({...old,[key]:value}));setLimit(40);}
    function selectCode(code){setSelected(codes=>codes.includes(code)||codes.length>=3?codes:[...codes,code]);}
    function remove(code){setSelected(codes=>codes.filter(value=>value!==code));}
    const metric=(value,suffix='')=>value==null?'—':num(value,4)+suffix;
    const columns=[['rank','Rank'],['name','Scheme'],['return3y','3-year CAGR'],['excess','Peer excess'],['aum','AUM (₹ crore)'],['ter','Expense ratio'],['alpha','Alpha'],['sortino','Sortino'],['navDate','NAV date'],[null,'Evidence']];
    const excess=FundFilter.excess;
    const value=(r,key)=>key==='excess'?excess(r):r[key]??r.metrics[key];
    const visible=allRows.filter(r=>activeGroups.has(r.category)&&FundFilter.matches(r,{...filters,query,coverage:coverageMode})).sort((a,b)=>{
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
        h('div',{key:label},h('dt',null,label),h('dd',null,metric(value,'%')),
          h('span',{'aria-hidden':true,className:'fund-return-track'},h('i',{style:{left:(Math.min(0,value)-low)/width*100+'%',width:Math.abs(value)/width*100+'%'}})))));
    }
    function rows(items){
      return h('div',{className:'tablewrap fund-results'},h('table',null,
        h('thead',null,h('tr',null,columns.map(([key,label])=>h('th',{key:label,scope:'col',
          'aria-sort':sort.key===key?(sort.direction===1?'ascending':'descending'):undefined},key?
          button(label+(sort.key===key?(sort.direction===1?' ↑':' ↓'):''),()=>order(key),'fund-sort'):label)))),
        h('tbody',null,items.map(r=>{
        const rank=r.rank,next=r.next,code=String(r.code),inComparison=selected.includes(code);
        const reason=rank?rankingReason(r,next)+(next&&r.code!==next.code?' · vs #'+(rank+1):''):null;
        const cells=[rank?h('span',{className:'fund-rank','data-leader':rank===1},'#'+rank):'—',
        h('div',{className:'fund-scheme-cell'},h('details',{className:'fund-scheme'},h('summary',null,r.name),
          h('small',null,'AMFI '+r.code+' · '+r.category+' · NAV '+(r.navDate||'unavailable')),
          h('p',null,'AUM '+metric(r.metrics.aum,' crore')+' · Inception '+(r.metrics.inception||'—')+' · Expense ratio '+metric(r.metrics.ter,'%')),
          h('p',null,'Sortino '+metric(r.metrics.sortino)+' · Alpha '+metric(r.metrics.alpha,'%')+' · 3-year CAGR '+metric(r.metrics.return3y,'%')+' · Peer average '+metric(r.categoryReturn,'%')),
          reason&&h('p',null,reason),r.failed.length>0&&h('p',null,'Failed · '+r.failed.join(', ')),r.missing.length>0&&h('p',null,'Missing · '+r.missing.join(', ')),
          h('div',{className:'tools'},button('Open NAV profile',()=>inspect(r.code),'pill'),external('Source figures',r.source))),
          button(inComparison?'✓ Added':'+ Compare',()=>inComparison?remove(code):selectCode(code),'fund-row-compare',
            {disabled:!inComparison&&selected.length>=3,'aria-pressed':inComparison,'aria-label':(inComparison?'Remove from comparison: ':'Add to comparison: ')+r.name})),
        metric(r.metrics.return3y,'%'),metric(excess(r),' pp'),metric(r.metrics.aum),metric(r.metrics.ter,'%'),metric(r.metrics.alpha,'%'),metric(r.metrics.sortino),r.navDate||'Unavailable',
        h('div',{className:'fund-evidence'},h('span',{className:'fund-evidence-state','data-status':r.status},r.status==='qualified'?'All six rules passed':r.status==='excluded'?'Excluded':'Unverified'),
          reason&&h('small',null,reason),
          r.failed.length>0&&h('small',null,'Failed · '+r.failed.join(', ')),r.missing.length>0&&h('small',null,'Missing · '+r.missing.join(', ')),
          typeof r.benchmark==='string'&&h('small',null,'Benchmark · '+r.benchmark))];
        return h('tr',{key:r.code},cells.map((cell,i)=>h('td',{key:i},cell)));
      }))));
    }
    const highlights=starter?[]:segments.filter((s,i)=>i<3||s.name===group);
    return h('section',{className:'card fund-lab','aria-labelledby':'fund-research'},
      h('header',{className:'fund-lab-head'},h('div',null,h('h2',{id:'fund-research'},'Fund research'),
        h('p',null,'Screen active Direct Growth plans and compare up to three exact AMFI codes.')),
        button(busy?'Checking publications…':'Refresh comparison',()=>setRefresh(n=>n+1),'pill',{disabled:busy})),
      data&&h('small',{className:'fund-market-date muted'},starter?'Bundled AMFI catalogue · '+data.asOf:'AMFI NAV as of '+data.asOf+' · Checked '+at(data.checkedAt)),
      notice(error||(busy?'Checking AMFI and scheme publications. Published results remain available during the check.':null)),
      data?.rateLimited&&notice('The scheme publisher rate-limited this refresh. Some evidence is unavailable.'),
      starter&&notice('Browse the bundled Direct Growth catalogue while the desk checks current publications. NAV dates, metrics and ranks appear after verification.'),
      active.length>0&&h(React.Fragment,null,
        highlights.length>0&&h('section',{'aria-labelledby':'fund-category-leaders'},h('h3',{id:'fund-category-leaders'},'Category leaders'),h('div',{className:'fund-highlights'},highlights.map(s=>{
          const lead=s.ranked[0];
          return h('article',{key:s.name,className:'fund-highlight','data-selected':group===s.name},
            h('div',{className:'fund-highlight-top'},h('small',null,s.name),lead&&h('span',{className:'fund-highlight-rank'},'#1')),
            h('strong',null,lead?.name||'No verified leader'),
            lead&&h('small',null,'3-year CAGR · '+(excess(lead)>0?'+':'')+metric(excess(lead),' pp')+' vs peers'),
            lead&&leagueBars(lead.metrics.return3y,lead.categoryReturn),
            !lead&&h('span',{className:'muted'},s.covered+' of '+s.total+' plans have verified returns.'),
            h('div',{className:'tools'},button('Compare '+s.name,()=>{choose(s.name);setCoverage('ranked');setLimit(40);},'pill fund-category-pick',{'aria-pressed':group===s.name}),
              lead&&button('Open NAV profile',()=>inspect(lead.code),'pill')));
        }))),
        h('section',{className:'fund-screener-controls','aria-labelledby':'fund-screen-heading'},h('h3',{id:'fund-screen-heading'},'Screen plans'),
        h('div',{className:'fund-filters'},
          h('label',null,'Scheme category',h('select',{value:category===FundFilter.ALL?category:group,onChange:e=>{choose(e.target.value);setLimit(40);}},
            h('option',{value:FundFilter.ALL},'All active categories'),segments.map(s=>h('option',{key:s.name,value:s.name},s.name)))),
          h('label',null,'Filter by AMC, scheme or AMFI code',h('input',{type:'search',value:query,onChange:e=>{setQuery(e.target.value);setLimit(40);},placeholder:'e.g. Invesco or 120403'})),
          h('label',null,'Coverage',h('select',{value:coverageMode,disabled:starter,onChange:e=>{setCoverage(e.target.value);setLimit(40);}},
            h('option',{value:'ranked'},'Ranked plans'),h('option',{value:'all'},'All plans'),h('option',{value:'unverified'},'Unverified plans'))),
          button('Clear filters',()=>{setQuery('');setFilters(FundFilter.empty());setCoverage('ranked');choose('');setLimit(40);setSort({key:'rank',direction:1});},'pill')),
        h(FundFilter.Filters,{filters,houses,onChange:filter})),
        h(FundFilter.Comparison,{selected,selectCode,remove,index,reason:rankingReason,inspect,format:metric}),
        h('div',{className:'breakout-counts'},stat(active.length===1?'Plans in category':'Plans across categories',total),
          stat('Verified returns',covered+' / '+total),stat('Qualified',qualified),
          active.length===1&&!starter&&stat('3-year peer average',metric(active[0].average,'%'))),
        !starter&&covered<total&&notice(active.length===1?'Partial peer coverage. The category average uses '+covered+' plans with verified returns.':
          'Partial peer coverage. Each category average uses plans with verified returns in that category.'),
        h('p',{role:'status',className:'muted'},num(visible.length,0)+' '+(visible.length===1?'scheme matches':'schemes match')+' · '+group),
        visible.length?rows(visible.slice(0,limit)):h('p',{className:'muted'},'No matching schemes. Clear a filter or broaden the coverage.'),
        visible.length>limit&&button('Show more · '+limit+' of '+visible.length,()=>setLimit(n=>n+40),'pill'),
        h('details',null,h('summary',null,'Screen rules and coverage'),
          h('p',null,'Open-ended active Direct Growth plans require AUM above ₹500 crore, more than five years since inception, expense ratio below 1%, Sortino above 0.01 (the numerical equivalent of 1%), alpha above 1%, and a 3-year return above the category average.'),
          h('p',null,'The first qualifying plan leads its category. Plans are ordered by 3-year CAGR, then by alpha, Sortino, lower expense ratio and AMFI code.'),
          !starter&&h('p',null,'Passive schemes are outside this ranking. AMFI listed '+num(Object.values(data.passive||{}).reduce((a,b)=>a+b,0),0)+' open-ended index or ETF entries across plan and option variants.'),
          h('div',{className:'source-links'},external('AMFI published NAVs','https://portal.amfiindia.com/spages/NAVAll.txt'),external('Groww mutual-fund directory','https://groww.in/mutual-funds')))));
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
    const v=useResource('/api/research/shortlist',600000),d=v.data;
    return card('Large-cap swing shortlist',d?h(React.Fragment,null,h('small',{className:'kicker'},'Up to 10 / '+d.asOf),
      h('p',null,d.assessed+' assessed · '+d.eligible+' qualified. '+d.coverageNote),
      d.items.length?table(['Rank','Company','Close ₹','20-session move','RSI','Setup'],d.items.map((r,i)=>[i+1,button(r.symbol,()=>inspect(r.symbol),'pill'),num(r.price),num(r.return20d)+'%',num(r.rsi),r.reason])):notice('No verified setup clears every filter in the available data.'),
      h('details',null,h('summary',null,'Universe, evidence and selection rules'),h('p',null,'Classification '+d.classificationDate),h('ul',null,d.rules.map((t,i)=>h('li',{key:i},t))),external('Classification source',d.source))):h(Pending,{value:v,label:'large-cap quality and swing screens'}));
  }
  function OptionsResearch(){
    const [symbol,setSymbol]=useState('TCS'),[query,setQuery]=useState('TCS');
    return card('Contract research',h(InstrumentPicker,{label:'Underlying NSE symbol',value:query,onChange:setQuery,onPick:r=>{setQuery(r.code);setSymbol(r.code);}}),external('Open underlying on TradingView',linkTV(symbol)),h(Ask,{key:symbol,topic:'options',symbol}));
  }
  return {useSession:()=>useContext(Session),Provider,RailBrief,Morning,Profile,Shortlist,Patterns,Indices,OptionsResearch,FundComparison,ChartReview,Answer};
})();
