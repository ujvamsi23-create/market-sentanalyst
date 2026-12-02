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
      let live=true;
      async function poll(){
        const id=requestVersion.current;
        try{const data=await request('session');if(live&&id===requestVersion.current){setStatus(data);setError('');if(!data.connected)setAnswers({});}}
        catch(e){if(live)setError(e.message);}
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
    const {status,change}=useContext(Session),dialog=useRef(null),secret=useRef(null);
    const [auto,setAuto]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
    useEffect(()=>{dialog.current.showModal();return ()=>{if(secret.current)secret.current.value='';};},[]);
    async function save(e){
      e.preventDefault();setBusy(true);setError('');
      const key=secret.current.value.trim();secret.current.value='';
      try{await change('connect',{key,auto});close();}catch(err){setError(err.message);}finally{setBusy(false);}
    }
    return h('dialog',{ref:dialog,className:'key-dialog',onCancel:close,'aria-labelledby':'key-title'},
      h('span',{className:'kicker'},'Personal connection'),h('h2',{id:'key-title'},'Connect Google Gemini'),
      h('p',null,'Use a key from your own Google AI Studio project. Parallax holds it in server memory for this signed-in session. Signing out, disconnecting or restarting the desk clears it.'),
      h('p',null,'Google receives public research queries and applies its project quotas and billing. ',external('Get your API key','https://aistudio.google.com/apikey')),
      h('form',{onSubmit:save},h('label',null,'Gemini API key',h('input',{ref:secret,type:'password',autoComplete:'off',spellCheck:false,required:true,maxLength:512,placeholder:'Paste your key'})),
        h('label',{className:'check'},h('input',{type:'checkbox',checked:auto,onChange:e=>setAuto(e.target.checked)}),'Run the daily 08:00 search and 08:30 briefing (IST)'),
        notice(error),h('div',{className:'tools'},submit('Connect for this session',busy),button('Close',close,'ghost',{disabled:busy}))),
      status.connected&&button('Disconnect Gemini',async()=>{try{await change('disconnect',{});close();}catch(e){setError(e.message);}},'pill',{disabled:busy}));
  }
  function RailBrief({onOpen}){
    const {status,open}=useContext(Session),report=status.edition;
    return h('section',{className:'rail-brief','aria-label':'Morning analysis'},h('small',null,'MORNING EDITION'),h('button',{className:'brief-time',onClick:onOpen},'08:30 ',h('small',null,'IST')),
      h('p',null,report?'Gemini edition ready':status.auto?'Daily edition enabled':'Daily market briefing'),
      button('Read briefing',onOpen,'pill'),h('button',{className:'key-link',onClick:open},status.connected?'Manage Gemini':'Connect Gemini'));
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
  function GeminiHandoff({prompt}){
    const [feedback,setFeedback]=useState('');
    async function copy(){
      try{await navigator.clipboard.writeText(prompt);setFeedback('Copied. Paste the question in Gemini.');}
      catch{setFeedback('Select and copy the question below.');}
    }
    return h('details',{className:'gemini-handoff'},h('summary',null,'Use my Gemini account in another tab'),
      h('p',null,'Copy the public research question and open Gemini under your own Google account.'),
      h('textarea',{readOnly:true,value:prompt,'aria-label':'Research question for Gemini',rows:4}),
      h('div',{className:'tools'},button('Copy research question',copy,'pill'),external('Open Gemini','https://gemini.google.com/app')),notice(feedback));
  }
  function Ask({topic,symbol}){
    const ctx=useContext(Session),[busy,B]=useState(false),[error,E]=useState('');
    const id=topic+'/'+symbol;
    async function ask(){
      if(!ctx.status.connected){ctx.open();return;}
      B(true);E('');const v=ctx.requestVersion.current;
      try{const result=await ctx.request('explain',{topic,symbol});if(v===ctx.requestVersion.current)ctx.setAnswers(old=>({...old,[id]:result}));}catch(e){E(e.message);}finally{B(false);}
    }
    return h('div',{className:'ask-panel'},button(busy?'Researching sources…':'Research '+symbol+' with Gemini',ask,'ghost',{disabled:busy}),notice(error),h(Answer,{report:ctx.answers[id]}),h(GeminiHandoff,{prompt:'Research Indian '+topic+' '+symbol+' as of '+at(Date.now())+'. Search current primary sources, cite and date each claim. Explain fundamentals, valuation, trend, material news, downside risk and conditions that invalidate a setup. Use the AMFI scheme code for funds.'}));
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
    async function toggle(){
      B(true);E('');
      try{await ctx.change('schedule',{auto:!s.auto});}catch(e){E(e.message);}finally{B(false);}
    }
    const summary=s.edition?'Gemini edition ready':s.busy||busy?'Research in progress':isWaiting?'Local digest · Gemini retry scheduled':s.auto?'Gemini scheduled':s.connected?'Gemini on demand':'Local digest';
    return h('div',{className:'wire'},
      h('div',{className:'edition-track','aria-label':'Daily edition schedule'},h('b',null,h('i',null),summary),
        h('span',null,h('b',null,'08:00'),' Sources',d?.collectedAt?' ✓':''),h('span',null,h('b',null,'08:30'),' Edition',s.edition?' ✓':''),h('small',null,'IST · '+new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}))),
      h('div',{className:'wire-overview'},h(Wire.Benchmarks,{resource:indices}),h(Wire.Coverage,{data:d,active:selected?.label,choose:setFilter})),
      h(Wire.Brief,{report,data:d,onConnect:ctx.open,connected:s.connected}),
      report&&h('details',{className:'wire-detail'},h('summary',null,'Full Gemini analysis and citations'),h(Answer,{report:{...report,suggestions:[]}})),
      report?.suggestions?.length>0&&h(Suggestions,{items:report.suggestions}),
      h('details',{className:'wire-detail'},h('summary',null,'Edition settings',s.auto?' · Daily updates on':''),h('p',null,'Public headlines are collected at 08:00 IST. A connected Gemini session researches the 08:30 edition while the desk is running.'),
        notice(err||s.error||ctx.error||opening.error),isWaiting&&h('p',null,'Next eligible attempt · '+at(s.retryAt)),
        h('div',{className:'tools'},button(s.connected?'Connection settings':'Connect Gemini',ctx.open,'pill'),s.connected&&button(s.auto?'Pause daily edition':'Enable daily edition',toggle,'pill',{disabled:busy}),
          s.connected&&!s.edition&&button('Research now',run,'pill',{disabled:busy||s.busy||isWaiting})),
        h(GeminiHandoff,{prompt:'Prepare the Indian pre-open market briefing for '+new Date(Date.now()+19800000).toISOString().slice(0,10)+' using dated sources available by 08:30 IST. Cite the material catalyst, sector impact and swing confirmation, and identify monthly option and fund risks.'})),
      h(Wire.Stories,{key:selected?.label||'latest',items:selected?selected.items:ctx.news.data?.items,title:selected?selected.label+' · morning sources':'Latest market news',empty:ctx.news.error||(ctx.news.data?'No dated headlines available.':'Loading latest headlines…')}),
      selected&&button('Show latest news',()=>setFilter(''),'pill'));
  }
  function Profile({fund=false,swing=false,symbol}){
    const v=useResource('/api/research/'+(fund?'fund':'equity')+'?symbol='+encodeURIComponent(symbol)),d=v.data;
    return card(fund?'Fund research':'Company research',d?h(React.Fragment,null,
      h('small',{className:'kicker'},(d.category||d.sector||'Research profile')+' / '+symbol),h('h3',null,d.name||symbol),
      h('p',{className:'muted'},'Evidence as of '+(d.asOf||'unavailable')),
      fund?h(React.Fragment,null,h('p',null,[d.amc,d.schemeType].filter(Boolean).join(' · ')),
        h('div',{className:'stats'},stat('Base expense ratio',num(d.expenseRatioPct)+'%'),stat('AUM (₹ crore)',num(d.aumCr)),stat('Benchmark',d.benchmark||'—')),
        h('small',null,'Factsheet '+(d.factsDate||'unavailable')),h('h3',null,'NAV performance'),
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
  function Patterns({inspect}){
    const value=useResource('/api/research/patterns',30000),scan=value.data;
    const {status}=useContext(Session);
    if(!scan)return card('08:00 breakout scan',h(Pending,{value,label:'public NSE chart coverage'}));
    return card('08:00 breakout scan',h('small',{className:'muted'},'IST · NSE daily bars · session '+scan.session),
      h('div',{className:'breakout-counts'},stat('Scanned',scan.assessed+' / '+scan.universe),stat('New 20-session highs',scan.breakouts),
        stat('Volume confirmed',scan.volumeConfirmed),stat('Quality-filtered',scan.items.length)),
      scan.complete?null:h('p',{role:'status'},scan.busy?'Loading daily exchange reports…':'Awaiting complete history through '+scan.session+(scan.latest?' · Latest archive '+scan.latest:'')+'.'),
      scan.items.length?table(['NSE ticker','Close ₹','Prior 20-session high ₹','Volume vs. average'],scan.items.map(r=>[
        button(r.symbol,()=>inspect(r.symbol),'pill'),num(r.close),num(r.resistance),num(r.volumeRatio)+'×'])):scan.complete&&h('p',null,'No large-cap company cleared both the breakout and fundamental checks.'),
      h('details',null,h('summary',null,'Scan rules and sources'),h('p',null,'The latest close must exceed the previous 20-session intraday high with at least 1.5× their average volume. Highlights also require current AMFI large-cap membership and the desk’s fundamental checks.'),
        external('NSE daily reports',scan.source)),
      status.patternError&&h('small',{className:'muted'},status.patternError),
      status.patternReport&&h('details',null,h('summary',null,'Gemini breakout review and sources'),h(Answer,{report:status.patternReport})));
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
  return {useSession:()=>useContext(Session),Provider,RailBrief,Morning,Profile,Shortlist,Patterns,Indices,OptionsResearch};
})();
