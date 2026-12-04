'use strict';
const DecisionDesk=(()=>{
  const h=React.createElement,{useEffect,useState}=React;
  const number=(n,max=2)=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:max}):'—';
  const inr=(n,kind)=>'₹'+number(n,kind==='fund'?5:2);
  const date=value=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
  const link=(label,url)=>url?.startsWith('https://')?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},label):label;
  const labeled=(term,value)=>h(React.Fragment,{key:term},h('dt',null,term),h('dd',null,value));
  const head=(title,publisher,published,url)=>h('li',{key:url},link(title,url),h('small',null,(publisher?publisher+' · ':'')+date(published)));
  function Row({item,index,inspect}){
    const ev=item.evidence;
    const evidence=ev?h('span',null,ev.date+' · '+(item.kind==='fund'?'NAV':'Close')+' '+inr(ev.close,item.kind),
      ev.move!==null?' · 20-session change '+number(ev.move)+'%':null,ev.rsi!==null?' · RSI '+number(ev.rsi):null,
      ev.source&&h(React.Fragment,null,' · ',link(ev.source,ev.url))):'No dated observation saved';
    return h('li',{className:'card decision-row'},
      h('header',null,h('div',null,h('small',{className:'kicker'},'Priority '+(index+1)+' · '+(item.holding?'Holding':'Watchlist')),
        h('h3',null,item.name),h('div',{className:'muted'},item.symbol+(item.exposure?' · '+item.exposure:''))),
        button('Open',()=>inspect(item.symbol,item.kind),'pill',{'aria-label':'Open '+item.symbol})),
      h('strong',{className:'decision-action'},item.action),
      h('dl',null,labeled('Reason',item.reason),labeled('Evidence',evidence),labeled('Risk',item.risk),labeled('Reassess when',item.invalidation)),
      item.macroEvidence.length>0&&h('ul',{className:'decision-sources'},item.macroEvidence.map(n=>head(n.title,n.publisher,n.published,n.url))));
  }
  function Driver({item}){
    return h('article',{className:'card decision-driver'},h('h3',null,item.name),
      h('dl',null,labeled('Next few sessions',item.near),labeled('Next few quarters',item.long)),
      item.headlines.length?h('ul',{className:'decision-sources'},item.headlines.map(n=>head(n.title,n.publisher,n.published,n.url))):
        h('small',{className:'muted'},'No matching recent headlines are available.'));
  }
  function Page({revision,inspect,openWatchlist}){
    const {status,request,open,requestVersion}=Research.useSession();
    const [data,setData]=useState(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
    const [report,setReport]=useState(null),[loading,setLoading]=useState(false),[briefError,setBriefError]=useState('');
    const [filter,setFilter]=useState('All');
    useEffect(()=>{
      let active=true;
      setError('');
      request('decision-desk').then(value=>{if(active)setData(value);}).catch(e=>{if(active)setError(e.message);});
      return ()=>{active=false;};
    },[revision,refresh]);
    useEffect(()=>{if(!status.connected){setReport(null);setBriefError('');}},[status.connected]);
    async function generate(){
      const id=requestVersion.current;
      setLoading(true);setBriefError('');
      try{
        const result=await request('macro',{});
        if(id===requestVersion.current)setReport(result);
      }catch(e){if(id===requestVersion.current)setBriefError(e.message);}
      finally{setLoading(false);}
    }
    const shown=(data?.items||[]).map((item,index)=>({item,index}))
      .filter(({item})=>filter==='All'||item.holding===(filter==='Holdings'));
    return h('div',{className:'decision-desk'},
      h('section',{'aria-labelledby':'decision-queue'},h('header',{className:'decision-heading'},
        h('div',null,h('h2',{id:'decision-queue'},'Research priorities'),
          data&&h('small',{className:'muted'},'Local ranking · '+date(data.asOf))),
        h('div',{className:'tools'},button('Open watchlist',openWatchlist,'pill'),button('Refresh',()=>setRefresh(n=>n+1),'pill'))),
        error?h('p',{role:'status',className:'msg'},error):!data&&h('p',{role:'status',className:'muted'},'Loading local priorities…'),
        data&&(data.items.length?
          h(React.Fragment,null,h('div',{className:'tools',role:'group','aria-label':'Filter priorities'},
            ['All','Holdings','Watchlist'].map(label=>button(label,()=>setFilter(label),'pill',{key:label,'aria-pressed':filter===label}))),
            shown.length?h('ol',{className:'decision-rows'},shown.map(({item,index})=>h(Row,{key:item.kind+':'+item.symbol,item,index,inspect}))):
              h('p',{className:'muted'},'No instruments match this filter.')):
          h('p',{className:'muted'},'Add equities or funds in Watchlist. Mark an instrument as held to prioritize its risk checks.'))),
      h('section',{'aria-labelledby':'decision-macro'},h('header',{className:'decision-heading'},
        h('div',null,h('h2',{id:'decision-macro'},'Macro decision brief'),
          h('small',{className:'muted'},'Local AI reads the dated public macro evidence on this computer.')),
        status.connected?button(loading?'Researching…':'Research public markets',generate,'pill',{disabled:loading}):button('Local AI status',open,'pill')),
        data&&h('div',{className:'decision-drivers'},data.macro.map(item=>h(Driver,{key:item.name,item}))),
        briefError&&h('p',{role:'status',className:'msg'},briefError),
        loading&&h('p',{role:'status',className:'muted'},'Checking dated public sources…'),
        report&&h('div',{className:'card decision-brief'},h(Research.Answer,{report}))));
  }
  return {Page};
})();
