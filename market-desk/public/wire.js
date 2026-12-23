'use strict';
const Wire=(()=>{
  const h=React.createElement,{useState}=React;
  const colors=['#ff6b4a','#79c7f1','#48d6a7','#bba5ff'];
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
  function Benchmarks({resource,kicker='NSE / DAILY CLOSES',title='Benchmark pulse',picker=null}){
    const [period,setPeriod]=useState(20);
    const [rawUi,setUi]=useState(null);
    const ui=rawUi&&typeof rawUi==='object'?rawUi:{focus:0,hover:null,showReg:false,showSR:false,draw:false,draft:null,lines:[],showSpread:false,showRsi:false,showMacd:false};
    const update=patch=>setUi({...ui,...(typeof patch==='function'?patch(ui):patch)});
    const allRows=resource.data?.indices||[];
    const rows=allRows.slice(0,2);
    const math=typeof DeskMath!=='undefined'?DeskMath:null;
    const gid='bench-'+(React.useId?React.useId():'pulse');
    const maps=rows.map(r=>new Map(r.history.filter(p=>Number.isFinite(p.close)&&p.close>0).map(p=>[p.date,p])));
    const shared=maps.length===2?[...maps[0].keys()].filter(d=>maps.every(m=>m.has(d))).sort():[];
    const dates=period>0?shared.slice(-period):shared;
    const series=maps.map(m=>dates.map(d=>(m.get(d).close/m.get(dates[0]).close-1)*100));
    const focusIdx=ui.focus===1&&rows.length>1?1:0;
    const focusedHistory=rows[focusIdx]?.history||[];
    const focusedComputed=math&&focusedHistory.length?math.seriesIndicators(focusedHistory):[];
    const indByDate=new Map(focusedComputed.map(b=>[b.date,b]));
    const focusedBars=dates.map(d=>({...(maps[focusIdx]?.get(d)||{date:d,close:0}),...(indByDate.get(d)||{}),pct:series[focusIdx]?.[dates.indexOf(d)]??0}));
    const focusedPctBars=dates.map((d,i)=>({date:d,close:series[focusIdx]?.[i]??0}));
    const reg=ui.showReg&&math&&focusedPctBars.length>=2?math.linearRegression(focusedPctBars):null;
    const baseClose=maps[focusIdx]?.get(dates[0])?.close||1;
    const srRaw=ui.showSR&&math&&focusedBars.length>=5?math.supportResistance(focusedBars,4):null;
    const sr=srRaw?{
      resistances:srRaw.resistances.map(l=>({...l,pct:(l.price/baseClose-1)*100})),
      supports:srRaw.supports.map(l=>({...l,pct:(l.price/baseClose-1)*100})),
      levels:srRaw.levels.map(l=>({...l,pct:(l.price/baseClose-1)*100}))
    }:null;
    const resolvedLines=math&&ui.lines?.length?ui.lines.map((pair,idx)=>({idx,line:math.trendline(focusedPctBars,pair)})).filter(x=>x.line):[];
    const extentVals=[...series.flat()];
    if(reg)reg.fit.forEach(v=>extentVals.push(v-reg.deviation*2,v+reg.deviation*2));
    if(sr)sr.levels.forEach(l=>extentVals.push(l.pct));
    let top=Math.max(.1,...extentVals,0),bottom=Math.min(-.1,...extentVals,0);
    if(top===bottom){top+=0.5;bottom-=0.5;}
    const x=i=>dates.length>1?i*1000/(dates.length-1):500,y=v=>16+158*(top-v)/(top-bottom);
    const active=dates.length?Math.min(Math.max(0,ui.hover??(dates.length-1)),dates.length-1):0;
    const activeDate=dates[active];
    const activePct0=series[0]?.[active]??0,activePct1=series[1]?.[active]??0;
    const spreadSeries=dates.map((_,i)=>(series[1]?.[i]??0)-(series[0]?.[i]??0));
    const spreadMax=Math.max(0.25,...spreadSeries.map(Math.abs)),spreadY=v=>40-(v/spreadMax)*32;
    const rsiY=v=>70-v*0.62;
    const macdVals=ui.showMacd?focusedBars.flatMap(b=>[b.macd,b.macdSignal,b.macdHist]).filter(Number.isFinite):[];
    const macdMax=Math.max(0.01,...macdVals.map(Math.abs)),macdY=v=>40-(v/macdMax)*33;
    const barW=Math.max(2,Math.min(10,700/Math.max(1,dates.length)));
    const fmtPx=v=>Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    const fmtNum=v=>Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    const yTicks=Array.from({length:5},(_,i)=>{const v=top-(top-bottom)*i/4;return {value:v,pos:y(v)/1.9};});
    const dTicks=dates.length>=2?Array.from({length:dates.length<8?2:5},(_,i)=>dates[Math.round((dates.length-1)*i/((dates.length<8?2:5)-1))]):[];
    const previewIdx=ui.draft?dates.indexOf(ui.draft.date):-1;
    const indexAt=e=>{
      const box=e.currentTarget.getBoundingClientRect();
      if(!box.width||dates.length<2)return 0;
      const frac=Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));
      return Math.round(frac*(dates.length-1));
    };
    const handleMove=e=>{
      const idx=indexAt(e);
      if(ui.hover!==idx)update({hover:idx});
    };
    const handleLeave=()=>{if(ui.hover!=null)update({hover:null});};
    const handleClick=e=>{
      if(!ui.draw||dates.length<2)return;
      const idx=indexAt(e),d=dates[idx];
      if(!d)return;
      const pt={date:d,price:series[focusIdx]?.[idx]??0};
      if(!ui.draft){update({draft:pt,hover:idx});return;}
      if(ui.draft.date===pt.date)return;
      update(prev=>({lines:[...(prev.lines||[]),[prev.draft,pt]],draft:null,draw:false}));
    };
    const handleKey=e=>{
      if(e.key==='Escape'&&(ui.draw||ui.draft)){e.preventDefault();update({draw:false,draft:null});return;}
      const step={ArrowLeft:active-1,ArrowRight:active+1,Home:0,End:dates.length-1}[e.key];
      if(step==null)return;
      e.preventDefault();update({hover:Math.max(0,Math.min(dates.length-1,step))});
    };
    const regBandPoints=reg?reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v+reg.deviation*2).toFixed(2)).concat(
      reg.fit.slice().reverse().map((v,i)=>x(dates.length-1-i).toFixed(2)+','+y(v-reg.deviation*2).toFixed(2))
    ).join(' '):'';
    const subPoly=(field,yMap)=>focusedBars.map((b,i)=>Number.isFinite(b[field])?x(i).toFixed(2)+','+yMap(b[field]).toFixed(2):'').filter(Boolean).join(' ');
    const hoverLeft=dates.length>1?x(active)/10:50;
    const focusedColor=colors[focusIdx]||colors[0];
    const focusedPoint=focusedBars[active]||{};
    const groupedCatalog=picker?.catalog?.length
      ?Array.from(picker.catalog.reduce((m,it)=>{const k=it.region||'India';if(!m.has(k))m.set(k,[]);m.get(k).push(it);return m;},new Map()))
      :[];
    return h('section',{className:'wire-panel benchmark'},panelTitle(kicker,title,
      h('div',{className:'wire-period','aria-label':'Chart period in trading sessions'},[5,20,60,120,0].map(n=>h('button',{key:n,'aria-pressed':n===period,onClick:()=>setPeriod(n)},n?n+' sessions':'All')))),
      picker&&h('div',{className:'bench-picker',role:'group','aria-label':'Choose stock market indices'},
        picker.presets?.length>0&&h('div',{className:'bench-presets'},picker.presets.map(p=>{
          const activePreset=picker.primary===p.pair[0]&&picker.secondary===p.pair[1];
          return h('button',{key:p.label,type:'button',className:'pill','aria-pressed':activePreset,onClick:()=>picker.onSelect(p.pair[0],p.pair[1])},p.label);
        })),
        groupedCatalog.length>0&&h('div',{className:'bench-selects'},
          h('label',null,'Index 1 ',h('select',{value:picker.primary,onChange:e=>picker.onSelect(e.target.value,picker.secondary)},
            groupedCatalog.map(([region,items])=>h('optgroup',{key:region,label:region},
              items.map(it=>h('option',{key:it.symbol,value:it.symbol,disabled:it.symbol===picker.secondary},it.name)))))),
          h('label',null,'Index 2 ',h('select',{value:picker.secondary,onChange:e=>picker.onSelect(picker.primary,e.target.value)},
            groupedCatalog.map(([region,items])=>h('optgroup',{key:region,label:region},
              items.map(it=>h('option',{key:it.symbol,value:it.symbol,disabled:it.symbol===picker.primary},it.name)))))))),
      rows.some(r=>r.synthetic)&&h('p',{className:'notice',role:'status'},'Simulation only. A feed is unavailable and the comparison includes generated prices.'),
      h('div',{className:'quote-strip'},rows.map((r,i)=>{
        const move=dates.length>=2?series[i].at(-1):null;
        return h('div',{key:r.symbol,className:ui.focus===i?'is-focused':undefined},h('small',null,h('i',{style:{background:colors[i]}}),r.name+' · '+day(r.asOf)),
          h('b',null,r.price.toLocaleString('en-IN',{maximumFractionDigits:2})),
          h('span',{className:move==null?'muted':move>=0?'positive':'negative'},move==null?'Awaiting shared closes':signed(move)+' in view'));
      })),
      dates.length>=2&&h('div',{className:'chart-studies-bar bench-tools',role:'group','aria-label':'Benchmark technical tools'},
        rows.length===2&&h('div',{className:'bench-focus-group'},
          rows.map((r,i)=>h('button',{key:r.symbol,type:'button','aria-pressed':focusIdx===i,onClick:()=>update({focus:i,lines:[],draft:null})},
            h('i',{style:{background:colors[i]}}),r.name))),
        h('button',{type:'button','aria-pressed':!!ui.showReg,onClick:()=>update(p=>({showReg:!p.showReg}))},'Regression'),
        h('button',{type:'button','aria-pressed':!!ui.showSR,onClick:()=>update(p=>({showSR:!p.showSR}))},'Support / Resistance'),
        h('button',{type:'button','aria-pressed':!!ui.draw,onClick:()=>update(p=>({draw:!p.draw,draft:null}))},
          ui.lines?.length?'Trendline ('+ui.lines.length+')':'Trendline'),
        ui.lines?.length>0&&h('button',{type:'button',onClick:()=>update(p=>({lines:p.lines.slice(0,-1)}))},'Undo'),
        ui.lines?.length>0&&h('button',{type:'button',onClick:()=>update({lines:[],draft:null})},'Clear'),
        h('span',{className:'chart-studies-divider','aria-hidden':true}),
        h('button',{type:'button','aria-pressed':!!ui.showSpread,onClick:()=>update(p=>({showSpread:!p.showSpread}))},'Spread'),
        h('button',{type:'button','aria-pressed':!!ui.showRsi,onClick:()=>update(p=>({showRsi:!p.showRsi}))},'RSI'),
        h('button',{type:'button','aria-pressed':!!ui.showMacd,onClick:()=>update(p=>({showMacd:!p.showMacd}))},'MACD')),
      ui.draw&&h('div',{className:'chart-draw-hint',role:'status'},
        ui.draft?'Start anchored at '+day(ui.draft.date)+' ('+signed(ui.draft.price)+'). Click 2nd point on chart or press Esc to cancel.':
          'Trendline active on '+(rows[focusIdx]?.name||'index')+': click two points on the graph to plot a line.'),
      (ui.showReg||ui.showSR||resolvedLines.length>0)&&h('div',{className:'chart-studies-legend'},
        reg&&h('span',{className:'legend-reg'},(rows[focusIdx]?.name||'Index')+' Reg '+(reg.slope>=0?'↑ ':'↓ ')+reg.slope.toFixed(2)+'%/pt · R² '+(reg.r2!=null?reg.r2.toFixed(2):'—')),
        sr&&sr.resistances.length>0&&h('span',{className:'legend-res'},'R: '+sr.resistances.map(l=>signed(l.pct)+' ('+fmtPx(l.price)+')').join(', ')),
        sr&&sr.supports.length>0&&h('span',{className:'legend-sup'},'S: '+sr.supports.map(l=>signed(l.pct)+' ('+fmtPx(l.price)+')').join(', ')),
        resolvedLines.length>0&&h('span',{className:'legend-tl'},'Trendlines: '+resolvedLines.length+' (last '+resolvedLines.at(-1).line.slope.toFixed(2)+'%/pt)')),
      dates.length>=2?h(React.Fragment,null,
        h('div',{className:'price-history-frame bench-frame'},
          h('div',{className:'price-history-plot bench-plot'+(ui.draw?' is-drawing':''),role:'slider',tabIndex:0,
            'aria-label':'Benchmark comparison from '+day(dates[0])+' to '+day(dates.at(-1)),
            'aria-valuemin':1,'aria-valuemax':dates.length,'aria-valuenow':active+1,
            onPointerMove:handleMove,onPointerDown:handleMove,onClick:handleClick,onPointerLeave:handleLeave,onBlur:handleLeave,onKeyDown:handleKey},
            h('svg',{viewBox:'0 0 1000 190',preserveAspectRatio:'none','aria-hidden':true},
              h('defs',null,h('linearGradient',{id:gid,x1:0,x2:0,y1:0,y2:1},
                h('stop',{offset:'0%',stopColor:focusedColor,stopOpacity:.24}),
                h('stop',{offset:'100%',stopColor:focusedColor,stopOpacity:.01}))),
              yTicks.map(({pos},i)=>h('line',{key:'yg'+i,x1:0,x2:1000,y1:pos*1.9,y2:pos*1.9,className:'grid-line'})),
              dates.length>=8&&[0.25,0.5,0.75].map((f,i)=>h('line',{key:'xg'+i,x1:f*1000,x2:f*1000,y1:0,y2:190,className:'grid-line'})),
              h('line',{x1:0,x2:1000,y1:y(0),y2:y(0),stroke:'#39465c',strokeDasharray:'5 4',strokeWidth:1.2}),
              reg&&h('polygon',{points:regBandPoints,fill:'#f6b55c',fillOpacity:.09}),
              reg&&[-2,2].map(n=>h('polyline',{key:'rb'+n,points:reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v+n*reg.deviation).toFixed(2)).join(' '),fill:'none',stroke:'#f6b55c',strokeOpacity:.65,strokeDasharray:'3 5',strokeWidth:1.3})),
              reg&&h('polyline',{points:reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' '),fill:'none',stroke:'#ff6b4a',strokeDasharray:'7 4',strokeWidth:1.7}),
              sr&&sr.resistances.map((l,i)=>h('line',{key:'sr-r'+i,x1:0,x2:1000,y1:y(l.pct),y2:y(l.pct),stroke:'#ff7185',strokeDasharray:'6 4',strokeWidth:1.4})),
              sr&&sr.supports.map((l,i)=>h('line',{key:'sr-s'+i,x1:0,x2:1000,y1:y(l.pct),y2:y(l.pct),stroke:'#48d6a7',strokeDasharray:'6 4',strokeWidth:1.4})),
              h('polygon',{points:'0,'+y(0).toFixed(2)+' '+series[focusIdx].map((p,j)=>x(j).toFixed(2)+','+y(p).toFixed(2)).join(' ')+' 1000,'+y(0).toFixed(2),fill:'url(#'+gid+')'}),
              series.map((s,i)=>h('polyline',{key:'s'+i,points:s.map((p,j)=>x(j).toFixed(2)+','+y(p).toFixed(2)).join(' '),fill:'none',stroke:colors[i],strokeWidth:i===focusIdx?2.6:2.1,strokeLinejoin:'round'})),
              resolvedLines.map(({idx,line:l})=>h('line',{key:'btl'+idx,x1:x(l.start),y1:y(l.fromPrice),x2:x(l.end),y2:y(l.toPrice),stroke:'#79c7f1',strokeWidth:2})),
              ui.draw&&previewIdx>=0&&h('line',{x1:x(previewIdx),y1:y(ui.draft.price),x2:x(active),y2:y(series[focusIdx]?.[active]??0),stroke:'#79c7f1',strokeDasharray:'4 4',strokeWidth:1.8}),
              ui.hover!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:190,className:'cursor-line'})),
            sr&&math&&math.layoutBadges(sr.levels,l=>y(l.pct)/1.9).map(({lvl:l,style},i)=>h('span',{key:'bsr'+i,className:'sr-level-badge','data-kind':l.kind,style},
              (l.kind==='resistance'?'R ':'S ')+signed(l.pct))),
            resolvedLines.flatMap(({idx,line:l})=>[
              h('span',{key:'bta'+idx,className:'chart-anchor-dot',style:{left:x(l.start)/10+'%',top:y(l.fromPrice)/1.9+'%'}}),
              h('span',{key:'btb'+idx,className:'chart-anchor-dot',style:{left:x(l.end)/10+'%',top:y(l.toPrice)/1.9+'%'}})
            ]),
            ui.draw&&previewIdx>=0&&h('span',{className:'chart-anchor-dot is-draft',style:{left:x(previewIdx)/10+'%',top:y(ui.draft.price)/1.9+'%'}}),
            series.map((s,i)=>h('span',{key:'enddot'+i,className:'bench-dot',style:{left:(ui.hover!=null?hoverLeft:100)+'%',top:y(s[ui.hover!=null?active:s.length-1])/1.9+'%',background:colors[i],opacity:ui.hover!=null||i===focusIdx?1:.85},'aria-hidden':true})),
            ui.hover!=null&&activeDate&&h('div',{className:'price-history-tooltip bench-tooltip','aria-hidden':true,style:{left:Math.max(2,Math.min(98,hoverLeft))+'%'},'data-edge':hoverLeft>56?'right':'left'},
              h('time',{dateTime:activeDate},day(activeDate)),
              rows.map((r,i)=>h('span',{key:r.symbol,style:{color:colors[i]}},r.name+': '+fmtPx(maps[i]?.get(activeDate)?.close)+' ('+signed(series[i][active])+')')),
              rows.length===2&&h('span',{className:activePct1-activePct0>=0?'positive':'negative'},'Spread: '+signed(activePct1-activePct0)))),
          h('div',{className:'price-history-scale','aria-hidden':true},yTicks.map(({value,pos},i)=>h('span',{key:i,style:{top:pos+'%'}},signed(value)))),
          ui.showSpread&&h('div',{className:'price-history-subpane',onPointerMove:handleMove,onClick:handleClick},
            h('div',{className:'price-history-subhead'},h('strong',null,'Relative Spread ('+(rows[1]?.name||'Index 2')+' − '+(rows[0]?.name||'Index 1')+')'),
              h('span',{className:spreadSeries[active]>=0?'positive':'negative'},signed(spreadSeries[active]??0))),
            h('svg',{viewBox:'0 0 1000 80',preserveAspectRatio:'none','aria-label':'Relative benchmark spread'},
              h('line',{x1:0,x2:1000,y1:spreadY(0),y2:spreadY(0),stroke:'#2b3547',strokeDasharray:'3 3'}),
              spreadSeries.map((v,i)=>{
                const y0=spreadY(0),yv=spreadY(v);
                return h('rect',{key:dates[i],x:x(i)-barW/2,y:Math.min(y0,yv),width:barW,height:Math.max(1,Math.abs(yv-y0)),fill:v>=0?'#10b981':'#f43f5e',opacity:.75});
              }),
              ui.hover!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:80,className:'cursor-line'}))),
          ui.showSpread&&h('div',{className:'price-history-subscale','aria-hidden':true},h('span',null,signed(spreadMax)),h('span',null,'0.0%'),h('span',null,signed(-spreadMax))),
          ui.showRsi&&h('div',{className:'price-history-subpane',onPointerMove:handleMove,onClick:handleClick},
            h('div',{className:'price-history-subhead'},h('strong',null,'RSI (14) · '+(rows[focusIdx]?.name||'Index')),
              h('span',{className:focusedPoint.rsi>=70?'negative':focusedPoint.rsi<=30?'positive':undefined},Number.isFinite(focusedPoint.rsi)?focusedPoint.rsi.toFixed(1):'—')),
            h('svg',{viewBox:'0 0 1000 76',preserveAspectRatio:'none','aria-label':'RSI 14 momentum'},
              h('rect',{x:0,y:rsiY(70),width:1000,height:rsiY(30)-rsiY(70),fill:'rgba(109, 40, 217, 0.06)'}),
              [70,50,30].map(lvl=>h('line',{key:lvl,x1:0,x2:1000,y1:rsiY(lvl),y2:rsiY(lvl),stroke:lvl===50?'#2b3547':'#445269',strokeDasharray:lvl===50?'2 4':'4 4'})),
              h('polyline',{points:subPoly('rsi',rsiY),fill:'none',stroke:'#bba5ff',strokeWidth:1.7}),
              ui.hover!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:76,className:'cursor-line'}))),
          ui.showRsi&&h('div',{className:'price-history-subscale','aria-hidden':true},h('span',null,'70'),h('span',null,'30')),
          ui.showMacd&&h('div',{className:'price-history-subpane',onPointerMove:handleMove,onClick:handleClick},
            h('div',{className:'price-history-subhead'},h('strong',null,'MACD (12, 26, 9) · '+(rows[focusIdx]?.name||'Index')),
              h('span',null,'M '+fmtNum(focusedPoint.macd)+' · S '+fmtNum(focusedPoint.macdSignal)+' · H '+fmtNum(focusedPoint.macdHist))),
            h('svg',{viewBox:'0 0 1000 80',preserveAspectRatio:'none','aria-label':'MACD oscillator'},
              h('line',{x1:0,x2:1000,y1:macdY(0),y2:macdY(0),stroke:'#2b3547',strokeDasharray:'3 3'}),
              focusedBars.map((b,i)=>{
                if(!Number.isFinite(b.macdHist))return null;
                const y0=macdY(0),yv=macdY(b.macdHist);
                return h('rect',{key:dates[i],x:x(i)-barW/2,y:Math.min(y0,yv),width:barW,height:Math.max(1,Math.abs(yv-y0)),fill:b.macdHist>=0?'#10b981':'#f43f5e',opacity:.75});
              }),
              h('polyline',{points:subPoly('macd',macdY),fill:'none',stroke:'#79c7f1',strokeWidth:1.6}),
              h('polyline',{points:subPoly('macdSignal',macdY),fill:'none',stroke:'#f6b55c',strokeWidth:1.4}),
              ui.hover!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:80,className:'cursor-line'}))),
          ui.showMacd&&h('div',{className:'price-history-subscale','aria-hidden':true},h('span',null,fmtNum(macdMax)),h('span',null,'0'),h('span',null,fmtNum(-macdMax))),
          h('div',{className:'price-history-dates','aria-hidden':true},dTicks.map((d,i)=>h('span',{key:i},day(d))))),
        h('details',{className:'wire-foot'},h('summary',null,'Relative return · '+dates.length+' shared sessions'),rows.map(r=>h('p',{key:r.symbol},r.name+' · '+r.asOf+' · '+r.delivery+' · ',link('Source',r.url),' / ',link('TradingView',r.tradingViewUrl),' / ',link('Google Finance',r.googleFinanceUrl)))))
        :h('p',{role:'status'},resource.error||(!resource.data?'Loading index histories…':'Insufficient shared closes for this period.')));
  }
  function Coverage({data,choose,active}){
    const sections=data?.sections||[],total=data?.total||0;
    let offset=0;
    return h('section',{className:'wire-panel coverage'},panelTitle('08:30 IST / NEWS COVERAGE','In the headlines'),
      h('div',{className:'coverage-body'},h('svg',{className:'topic-ring',viewBox:'0 0 120 120',role:'img','aria-label':total+' dated headlines across '+sections.length+' topics'},
        h('circle',{cx:60,cy:60,r:48,fill:'none',stroke:'#232b3a',strokeWidth:9}),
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
