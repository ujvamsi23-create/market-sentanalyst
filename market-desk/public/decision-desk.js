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
    const position=item.position;
    const money=value=>value==null?'Unavailable':'₹'+number(value);
    const holding=item.holding?h('div',{className:'decision-position'},position?
      h(React.Fragment,null,
        h('span',null,'Quantity '+(position.quantity===null?'unavailable':number(position.quantity,8))+
          ' · Average cost '+money(position.unitCost)),
        h('span',null,'Value '+money(position.value)+' · Cost basis '+money(position.cost)),
        h('span',null,'Unrealized P/L ',h('strong',{className:position.pnl===null?'':position.pnl<0?'negative':'positive'},money(position.pnl)),
          position.pnlPct===null?'':' · '+number(position.pnlPct)+'%',
          position.valuedOn?' · '+position.valuedOn+(position.stale?' · older observation':''):' · No dated price')):
      'Position details are optional. Add them in Watchlist.'):null;
    const facts=item.company;
    const percent=value=>value===null?'unavailable':number(value)+'%';
    const company=facts?h('span',null,'FY '+facts.year+' · sales YoY '+percent(facts.salesChange)+' · profit YoY '+percent(facts.profitChange)+
      ' · ROCE '+percent(facts.roce)+' · captured '+facts.asOf.slice(0,10)+(facts.stale?' · older snapshot':''),
      ' · ',link('Annual figures',facts.url)):null;
    const news=[...new Map([...item.news,...item.macroEvidence].map(n=>[n.url,n])).values()];
    return h('li',{className:'card decision-row'},
      h('header',null,h('div',null,h('small',{className:'kicker'},'Priority '+(index+1)+' · '+(item.holding?'Holding':'Watchlist')),
        h('h3',null,item.name),h('div',{className:'muted'},item.symbol+(item.exposure?' · '+item.exposure:''))),
        button('Open',()=>inspect(item.symbol,item.kind),'pill',{'aria-label':'Open '+item.symbol})),
      h('strong',{className:'decision-action'},item.action),
      h('dl',null,labeled('Reason',item.reason),labeled('Market data',evidence),company&&labeled('Company data',company),holding&&labeled('Position',holding),labeled('Risk',item.risk),labeled('Reassess when',item.invalidation)),
      news.length>0&&h('ul',{className:'decision-sources','aria-label':'Related public news'},news.map(n=>head(n.title,n.publisher,n.published,n.url))));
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
    const [review,setReview]=useState(null),[reviewBusy,setReviewBusy]=useState(false),[reviewError,setReviewError]=useState('');
    useEffect(()=>{
      let active=true;
      setError('');
      request('decision-desk').then(value=>{if(active)setData(value);}).catch(e=>{if(active)setError(e.message);});
      return ()=>{active=false;};
    },[revision,refresh]);
    useEffect(()=>{if(!status.connected){setReport(null);setBriefError('');setReview(null);setReviewError('');}},[status.connected]);
    async function reviewQueue(){
      const id=requestVersion.current,viewedRevision=data.revision;
      setReviewBusy(true);setReviewError('');setReview(null);
      try{
        const result=await request('decision-review',{revision:viewedRevision});
        if(id===requestVersion.current)setReview({result,revision:viewedRevision});
      }catch(e){if(id===requestVersion.current)setReviewError(e.message);}
      finally{setReviewBusy(false);}
    }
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
    const held=(data?.items||[]).filter(item=>item.holding);
    const valued=held.filter(item=>item.position?.value!=null).length;
    return h('div',{className:'decision-desk'},
      h('section',{'aria-labelledby':'decision-queue'},h('header',{className:'decision-heading'},
        h('div',null,h('h2',{id:'decision-queue'},'Research priorities'),
          data&&h('small',{className:'muted'},'Local ranking · '+date(data.asOf))),
        h('div',{className:'tools'},button('Open watchlist',openWatchlist,'pill'),button('Refresh',()=>{setReview(null);setReviewError('');setRefresh(n=>n+1);},'pill'),
          data?.items.length?button(reviewBusy?'Reviewing…':'Review top priorities with local AI',status.connected?reviewQueue:open,'pill',
            {disabled:reviewBusy||data.revision!==revision}):null)),
        error?h('p',{role:'status',className:'msg'},error):!data&&h('p',{role:'status',className:'muted'},'Loading local priorities…'),
        data&&(data.items.length?
          h(React.Fragment,null,h('div',{className:'tools',role:'group','aria-label':'Filter priorities'},
            ['All','Holdings','Watchlist'].map(label=>button(label,()=>setFilter(label),'pill',{key:label,'aria-pressed':filter===label}))),
            filter==='Holdings'&&h('small',{className:'muted'},held.length+' holdings · '+valued+' with dated valuations. Unrealized results use your average cost and exclude fees and taxes.'),
            shown.length?h('ol',{className:'decision-rows'},shown.map(({item,index})=>h(Row,{key:item.kind+':'+item.symbol,item,index,inspect}))):
              h('p',{className:'muted'},'No instruments match this filter.')):
          h('p',{className:'muted'},'Add equities or funds in Watchlist. Mark an instrument as held to prioritize its risk checks.')),
        reviewBusy&&h('p',{role:'status',className:'muted'},'The local model is reviewing up to four ranked instruments.'),
        reviewError&&h('p',{role:'status',className:'msg'},reviewError),
        review?.revision===revision&&h('div',{className:'card decision-brief'},h('h3',null,'Local AI priority review'),
          h('small',{className:'muted'},'Reviewed '+review.result.scope.join(', ')),h(Research.Answer,{report:review.result}))),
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
