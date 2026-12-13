'use strict';
const Wire=(()=>{
  const h=React.createElement,{useState}=React;
  const colors=['#ffab72','#b49aff','#70d9ca','#77a8ff'];
  const topics=['Policy and rates','Global markets','Corporate events','Market positioning'];
  const paths={
    Catalyst:'m13 2-8 12h6l-1 8 9-13h-7z',
    Impact:'M3 17h4v4H3zm7-6h4v10h-4zm7-7h4v17h-4z',
    Watch:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
  };
  const icon=kind=>h('svg',{viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[kind]}));
  const date=(x,opts)=>new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',...opts});
  const day=x=>date(x,{day:'2-digit',month:'short'});
  const signed=x=>(x>0?'+':'')+x.toFixed(2)+'%';
  const link=(label,url)=>/^https:\/\//i.test(url||'')?h('a',{href:url,target:'_blank',rel:'noopener noreferrer'},label):label;
  const panelTitle=(label,title,tools)=>h('header',{className:'wire-title'},h('div',null,h('small',null,label),h('h2',null,title)),tools);
  function Benchmarks({resource}){
    const [period,setPeriod]=useState(20),rows=resource.data?.indices||[];
    const maps=rows.map(r=>new Map(r.history.filter(p=>Number.isFinite(p.close)&&p.close>0).map(p=>[p.date,p.close])));
    const dates=maps.length===2?[...maps[0].keys()].filter(d=>maps.every(m=>m.has(d))).sort().slice(-period):[];
    const series=maps.map(m=>dates.map(d=>(m.get(d)/m.get(dates[0])-1)*100));
    const top=Math.max(.1,...series.flat()),bottom=Math.min(-.1,...series.flat());
    const x=i=>48+i*500/Math.max(1,dates.length-1),y=v=>16+92*(top-v)/(top-bottom);
    return h('section',{className:'wire-panel benchmark'},panelTitle('NSE / DAILY CLOSES','Benchmark pulse',
      h('div',{className:'wire-period','aria-label':'Chart period in trading sessions'},[5,20,60].map(n=>h('button',{key:n,'aria-pressed':n===period,onClick:()=>setPeriod(n)},n+' sessions')))),
      h('div',{className:'quote-strip'},rows.map((r,i)=>{
        const move=dates.length>=2?series[i].at(-1):null;
        return h('div',{key:r.symbol},h('small',null,h('i',{style:{background:colors[i]}}),r.name+' · '+day(r.asOf)),
          h('b',null,r.price.toLocaleString('en-IN',{maximumFractionDigits:2})),
          h('span',{className:move==null?'muted':move>=0?'positive':'negative'},move==null?'Awaiting shared closes':signed(move)+' in view'));
      })),
      dates.length>=2?h(React.Fragment,null,h('svg',{viewBox:'0 0 560 136',role:'img','aria-label':'Percentage change from '+day(dates[0])+' to '+day(dates.at(-1))+'. '+rows.map((r,i)=>r.name+' '+signed(series[i].at(-1))).join(', ')},
        [top,0,bottom].map((v,i)=>h('g',{key:i},h('line',{x1:48,x2:548,y1:y(v),y2:y(v),stroke:i===1?'#536476':'#314254',strokeDasharray:i===1?'5 4':'2 6'}),h('text',{x:1,y:y(v)+4},v.toFixed(1)+'%'))),
        series.map((s,i)=>h('g',{key:i},h('polyline',{points:s.map((p,j)=>x(j)+','+y(p)).join(' '),fill:'none',stroke:colors[i],strokeWidth:2.8,strokeLinejoin:'round'}),h('circle',{cx:x(s.length-1),cy:y(s.at(-1)),r:4,fill:colors[i]}))),
        h('text',{x:48,y:130},day(dates[0])),h('text',{x:548,y:130,textAnchor:'end'},day(dates.at(-1)))),
        h('details',{className:'wire-foot'},h('summary',null,'Relative return · '+dates.length+' shared sessions'),rows.map(r=>h('p',{key:r.symbol},r.name+' · '+r.asOf+' · '+r.delivery+' · ',link('Source',r.url),' / ',link('TradingView',r.tradingViewUrl),' / ',link('Google Finance',r.googleFinanceUrl))),link('Sign in to TradingView','https://www.tradingview.com/accounts/signin/')))
        :h('p',{role:'status'},resource.error||(!resource.data?'Loading index histories…':'Insufficient shared closes for this period.')));
  }
  function Coverage({data,choose,active}){
    const sections=data?.sections||[],total=data?.total||0;
    let offset=0;
    return h('section',{className:'wire-panel coverage'},panelTitle('08:30 IST / NEWS COVERAGE','In the headlines'),
      h('div',{className:'coverage-body'},h('svg',{className:'topic-ring',viewBox:'0 0 120 120',role:'img','aria-label':total+' dated headlines across '+sections.length+' topics'},
        h('circle',{cx:60,cy:60,r:48,fill:'none',stroke:'#273344',strokeWidth:9}),
        sections.map(s=>{
          const width=s.items.length/total*100,start=offset;offset+=width;
          return h('circle',{key:s.label,cx:60,cy:60,r:48,pathLength:100,fill:'none',stroke:colors[topics.indexOf(s.label)],strokeWidth:9,strokeDasharray:Math.max(0,width-1.5)+' '+(100-width+1.5),strokeDashoffset:-start,transform:'rotate(-90 60 60)'});
        }),h('text',{x:60,y:63,textAnchor:'middle',className:'ring-value'},data?total:'—'),h('text',{x:60,y:80,textAnchor:'middle'},'STORIES')),
        h('div',{className:'topic-keys'},topics.map((t,i)=>{
          const count=sections.find(g=>g.label===t)?.items.length||0;
          return h('button',{key:t,disabled:!count,'aria-pressed':active===t,onClick:()=>choose(active===t?'':t)},h('i',{style:{background:colors[i]}}),t,h('b',null,count));
        }))),h('small',{className:'wire-foot'},data?.asOf?'Through '+date(data.asOf,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' IST':'Collecting dated stories…'));
  }
  function insights(report){
    const found={};
    for(const block of report?.blocks||[]){
      for(const line of block.text.split(/\r?\n/)){
        const match=line.trim().replace(/^[#*\s•-]+/,'').replace(/\*\*/g,'').match(/^(Catalyst|Impact|Watch)\s*[|:–—]\s*(.+)$/i);
        if(match)found[match[1].toLowerCase()]=match[2].trim();
      }
    }
    return found;
  }
  function Brief({report,data,onConnect,connected}){
    const extracted=insights(report),lead=data?.sections?.slice().sort((a,b)=>b.items.length-a.items.length)[0],item=lead?.items?.[0];
    const local=[item?link(item.title,item.url):'No dated morning headline available.',lead?lead.items.length+' of '+data.total+' morning stories cover '+lead.label.toLowerCase()+'.':'Waiting for source coverage.',lead?.implication||'Check the next published market update.'];
    return h('section',{className:'wire-signals'},panelTitle(report?'LOCAL AI / SOURCE ANALYSIS':'LOCAL / SOURCE DIGEST','Opening brief',
      !connected&&h('button',{className:'wire-action',onClick:onConnect},'Local AI status')),
      h('div',{className:'signal-trio'},Object.keys(paths).map((kind,i)=>h('article',{key:kind},h('h3',null,icon(kind),kind),
        h('p',null,extracted[kind.toLowerCase()]||local[i]),h('small',null,extracted[kind.toLowerCase()]?'Local AI analysis':i===0&&item?item.publisher:'Local news rules')))));
  }
  function Stories({items=[],title,empty}){
    const [expanded,setExpanded]=useState(false);
    const show=n=>h('li',{key:n.url},h('div',null,h('small',null,n.publisher+' · '+date(n.published,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' IST'),link(n.title,n.url)),h('span',{'aria-hidden':true},'↗'));
    return h('section',{className:'wire-panel wire-stories'},panelTitle('NEWS WIRE',title),
      items.length?h(React.Fragment,null,h('ul',null,items.slice(0,expanded?items.length:3).map(show)),items.length>3&&h('button',{className:'wire-action','aria-expanded':expanded,onClick:()=>setExpanded(!expanded)},expanded?'Show fewer stories':'Show '+(items.length-3)+' more stories')):h('p',null,empty));
  }
  return {Benchmarks,Coverage,Brief,Stories};
})();
