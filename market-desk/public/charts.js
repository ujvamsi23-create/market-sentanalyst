'use strict';
(function(scope){
  const math=scope.DeskMath||(typeof require==='function'?require('./analytics.js'):null);
  const day=86400000;
  function windowRows(rows,days){
    if(!rows.length||!days)return rows;
    const since=Date.parse(rows.at(-1).date)-days*day;
    return rows.filter(row=>Date.parse(row.date)>=since);
  }
  function extent(values){
    let low=Math.min(...values),high=Math.max(...values);
    if(low===high){const padding=Math.max(Math.abs(low)*0.01,0.01);low-=padding;high+=padding;}
    return {low,high};
  }
  const periods=['1D','5D','1M','3M','6M','YTD','1Y','5Y','All'];
  const fullDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const shortDate=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
  const monthDate=new Intl.DateTimeFormat('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'});
  const percent=value=>(value>0?'+':'')+value.toFixed(2)+'%';
  const move=(first,last)=>(last.close/first.close-1)*100;
  function rangeStart(rows,period){
    if(rows.length<2||!periods.includes(period))return -1;
    if(period==='All')return 0;
    if(period==='1D')return rows.length-2;
    const last=new Date(rows.at(-1).date),cutoff=new Date(last);
    if(period==='5D'){
      const since=last.getTime()-4*day;
      if(Date.parse(rows[0].date)>since)return -1;
      const start=rows.findIndex(r=>Date.parse(r.date)>=since);
      return start<rows.length-1?start:-1;
    }
    else if(period==='YTD')cutoff.setUTCFullYear(last.getUTCFullYear(),0,0);
    else{
      const months={'1M':1,'3M':3,'6M':6,'1Y':12,'5Y':60}[period];
      cutoff.setUTCDate(1);cutoff.setUTCMonth(last.getUTCMonth()-months);
      const monthEnd=new Date(Date.UTC(cutoff.getUTCFullYear(),cutoff.getUTCMonth()+1,0)).getUTCDate();
      cutoff.setUTCDate(Math.min(last.getUTCDate(),monthEnd));
    }
    for(let i=rows.length-2;i>=0;i--)if(Date.parse(rows[i].date)<=cutoff)return i;
    return -1;
  }
  function PriceHistory({rows,fund,indexName,currency='₹'}){
    const {createElement:h,useState,useId,useRef}=scope.React;
    const useMemoFn=scope.React.useMemo||(fn=>fn());
    const [period,setPeriod]=useState('All'),[picked,setPicked]=useState(null),[zoom,setZoom]=useState(null),[expanded,setExpanded]=useState(false);
    const [showReg,setShowReg]=useState(false),[showSR,setShowSR]=useState(false);
    const [drawMode,setDrawMode]=useState(false),[draftAnchor,setDraftAnchor]=useState(null),[trendlines,setTrendlines]=useState([]);
    const [showRsi,setShowRsi]=useState(false),[showMacd,setShowMacd]=useState(false);
    const labelId=useId(),gradientId=useId(),plotRef=useRef(null),drag=useRef(null);
    const computed=useMemoFn(()=>math&&rows.length?math.seriesIndicators(rows):rows,[rows]);
    if(rows.length<2)return h('p',{className:'muted'},rows.length?'Only one dated observation is available.':'No dated observations available.');
    const last=computed.at(-1),ranges=periods.map(label=>({label,start:rangeStart(computed,label)}));
    const startIndex=Math.max(0,ranges.find(range=>range.label===period).start);
    const selected=computed.slice(startIndex),total=selected.length;
    const count=Math.min(zoom?.count??total,total),offset=Math.min(zoom?.offset??0,total-count);
    const data=selected.slice(offset,offset+count);
    const reg=showReg&&math?math.linearRegression(data):null;
    const sr=showSR&&math?math.supportResistance(data,4):null;
    const resolvedLines=math?trendlines.map((pair,idx)=>({idx,pair,line:math.trendline(data,pair)})).filter(item=>item.line):[];
    const priceValues=data.map(row=>row.close);
    if(reg)reg.fit.forEach(v=>priceValues.push(v-reg.deviation*2,v+reg.deviation*2));
    const {low,high}=extent(priceValues);
    const start=Date.parse(data[0].date),end=Date.parse(data.at(-1).date);
    const x=i=>1000*(Date.parse(data[i].date)-start)/(end-start||1),y=v=>16+(high-v)*148/(high-low);
    const active=Math.min(picked??data.length-1,data.length-1),point=data[active];
    const format=v=>v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:fund?4:2});
    const fmtNum=v=>Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    const paths=data.map((r,i)=>x(i).toFixed(2)+','+y(r.close).toFixed(2)).join(' ');
    const delta=move(data[0],data.at(-1));
    const ticks=Array.from({length:5},(_,i)=>({value:high-(high-low)*i/4,position:(16+37*i)/1.8}));
    const dateTickCount=end-start<14*day?2:5;
    const dates=Array.from({length:dateTickCount},(_,i)=>new Date(start+(end-start)*i/(dateTickCount-1)));
    const dateFormat=end-start<155*day?shortDate:monthDate;
    const rsiY=v=>70-v*0.62;
    const macdVals=showMacd?data.flatMap(b=>[b.macd,b.macdSignal,b.macdHist]).filter(Number.isFinite):[];
    const macdMax=Math.max(0.01,...macdVals.map(Math.abs));
    const macdY=v=>40-(v/macdMax)*33;
    const barW=Math.max(1.5,Math.min(8,700/data.length));
    const previewIdx=draftAnchor?data.findIndex(b=>b.date===draftAnchor.date):-1;
    function nearestIndexAt(e){
      const bounds=e.currentTarget.getBoundingClientRect();
      if(!bounds.width)return active;
      const t=start+Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width))*(end-start);
      let nearest=0;for(let i=1;i<data.length;i++)if(Math.abs(Date.parse(data[i].date)-t)<Math.abs(Date.parse(data[nearest].date)-t))nearest=i;
      return nearest;
    }
    function changeZoom(direction){
      const next=Math.max(Math.min(8,total),Math.min(total,Math.round(count*(direction>0 ? .6 : 1.67))));
      const endIndex=offset+count;
      setZoom(next===total?null:{count:next,offset:Math.max(0,endIndex-next)});
      setPicked(null);
    }
    function pointAt(e){
      const bounds=e.currentTarget.getBoundingClientRect();
      if(drag.current&&count<total&&!drawMode){
        const shift=Math.round((drag.current.x-e.clientX)/bounds.width*count);
        if(shift&&e.pointerType!=='touch'){
          setZoom({count,offset:Math.max(0,Math.min(total-count,drag.current.offset+shift))});
          setPicked(null);
          return;
        }
      }
      setPicked(nearestIndexAt(e));
    }
    function pickPlotPoint(e){
      if(!drawMode)return;
      const idx=nearestIndexAt(e),row=data[idx];
      if(!row)return;
      const pt={date:row.date,price:row.close};
      if(!draftAnchor){setDraftAnchor(pt);return;}
      if(draftAnchor.date===pt.date)return;
      setTrendlines(prev=>[...prev,[draftAnchor,pt]]);
      setDraftAnchor(null);
      setDrawMode(false);
    }
    function inspectKey(e){
      if(e.key==='Escape'&&(drawMode||draftAnchor)){
        e.preventDefault();setDraftAnchor(null);setDrawMode(false);return;
      }
      const next={ArrowLeft:active-1,ArrowRight:active+1,ArrowDown:active-1,ArrowUp:active+1,Home:0,End:data.length-1}[e.key];
      if(next==null)return;
      e.preventDefault();setPicked(Math.max(0,Math.min(data.length-1,next)));
    }
    function polylinePoints(field,yMap){
      return data.map((b,i)=>Number.isFinite(b[field])?x(i).toFixed(2)+','+yMap(b[field]).toFixed(2):'').filter(Boolean).join(' ');
    }
    const title=indexName||(fund?'NAV history':'Daily closing price'),left=x(active)/10;
    const cu=currency||'₹';
    const price=v=>indexName?format(v)+' pts':cu+format(v);
    const unitTag=v=>indexName?format(v):cu+format(v);
    const regBandPoints=reg?reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v+reg.deviation*2).toFixed(2)).concat(
      reg.fit.slice().reverse().map((v,i)=>x(data.length-1-i).toFixed(2)+','+y(v-reg.deviation*2).toFixed(2))
    ).join(' '):'';
    return h('figure',{className:'series price-history','data-direction':delta<0?'down':'up','data-expanded':expanded},
      h('figcaption',null,h('div',null,h('strong',{id:labelId},title),
        h('div',{className:'price-history-headline'},h('b',null,price(data.at(-1).close)),h('span',null,percent(delta)+' in view'),h('time',{dateTime:data.at(-1).date},fullDate.format(new Date(data.at(-1).date))))),
        h('div',{className:'price-history-tools',role:'group','aria-label':'Chart view'},
          h('button',{type:'button','aria-label':'Zoom in',disabled:count<=8,onClick:()=>changeZoom(1)},'+'),
          h('button',{type:'button','aria-label':'Zoom out',disabled:!zoom,onClick:()=>changeZoom(-1)},'−'),
          h('button',{type:'button','aria-pressed':expanded,onClick:()=>setExpanded(!expanded)},expanded?'Collapse':'Expand')),
        h('div',{className:'chart-studies-bar',role:'group','aria-label':'Technical indicators and drawing tools'},
          h('span',{className:'chart-studies-label'},'Tools'),
          h('button',{type:'button','aria-pressed':showReg,onClick:()=>setShowReg(!showReg)},'Regression'),
          h('button',{type:'button','aria-pressed':showSR,onClick:()=>setShowSR(!showSR)},'Support / Resistance'),
          h('button',{type:'button','aria-pressed':drawMode,onClick:()=>{setDrawMode(!drawMode);setDraftAnchor(null);}},
            trendlines.length?'Trendline ('+trendlines.length+')':'Trendline'),
          trendlines.length>0&&h('button',{type:'button',onClick:()=>setTrendlines(prev=>prev.slice(0,-1))},'Undo'),
          trendlines.length>0&&h('button',{type:'button',onClick:()=>{setTrendlines([]);setDraftAnchor(null);}},'Clear'),
          h('span',{className:'chart-studies-divider','aria-hidden':true}),
          h('button',{type:'button','aria-pressed':showRsi,onClick:()=>setShowRsi(!showRsi)},'RSI'),
          h('button',{type:'button','aria-pressed':showMacd,onClick:()=>setShowMacd(!showMacd)},'MACD')),
        drawMode&&h('div',{className:'chart-draw-hint',role:'status'},
          draftAnchor?'Start anchored at '+fullDate.format(new Date(draftAnchor.date))+' ('+unitTag(draftAnchor.price)+'). Click 2nd point on chart or press Esc to cancel.':
            'Trendline draw active: click two points on the graph to plot a line.'),
        (showReg||showSR||resolvedLines.length>0)&&h('div',{className:'chart-studies-legend'},
          reg&&h('span',{className:'legend-reg'},'Reg '+(reg.slope>=0?'↑ ':'↓ ')+format(reg.slope)+'/pt · R² '+(reg.r2!=null?reg.r2.toFixed(2):'—')),
          sr&&sr.resistances.length>0&&h('span',{className:'legend-res'},'R: '+sr.resistances.map(l=>unitTag(l.price)).join(', ')),
          sr&&sr.supports.length>0&&h('span',{className:'legend-sup'},'S: '+sr.supports.map(l=>unitTag(l.price)).join(', ')),
          resolvedLines.length>0&&h('span',{className:'legend-tl'},'Trendlines: '+resolvedLines.length+' (last '+format(resolvedLines.at(-1).line.slope)+'/pt)'))),
      h('div',{className:'price-history-ranges',role:'group','aria-label':'Chart period and return'},ranges.map(({label,start})=>{
        const value=start<0?null:move(computed[start],last);
        return h('button',{key:label,type:'button',disabled:value==null,'aria-pressed':period===label,
          'aria-label':label+', '+(value==null?'insufficient history':percent(value)),onClick:()=>{setPeriod(label);setZoom(null);setPicked(null);}},
          h('strong',null,label),h('small',{'data-direction':value==null?'missing':value<0?'down':'up'},value==null?'—':percent(value)));
      })),
      h('div',{className:'price-history-frame'},
        h('div',{ref:plotRef,className:'price-history-plot'+(drawMode?' is-drawing':''),role:'slider',tabIndex:0,'aria-labelledby':labelId,'aria-valuemin':1,'aria-valuemax':data.length,'aria-valuenow':active+1,
          'aria-valuetext':fullDate.format(new Date(point.date))+', '+format(point.close)+(indexName?' points':' rupees'),onKeyDown:inspectKey,onFocus:()=>setPicked(current=>current??active),onBlur:()=>setPicked(null),
          onPointerMove:pointAt,onPointerDown:e=>{pointAt(e);if(e.pointerType==='mouse'&&count<total&&!drawMode){drag.current={x:e.clientX,offset};e.currentTarget.setPointerCapture(e.pointerId);}},
          onClick:pickPlotPoint,
          onPointerUp:()=>{drag.current=null;},onPointerCancel:()=>{drag.current=null;setPicked(null);},onPointerLeave:()=>{if(!drag.current&&document.activeElement!==plotRef.current)setPicked(null);}},
          h('svg',{viewBox:'0 0 1000 180',preserveAspectRatio:'none','aria-hidden':true},
            h('defs',null,h('linearGradient',{id:gradientId,x1:0,x2:0,y1:0,y2:1},h('stop',{offset:'0%',stopColor:'currentColor',stopOpacity:.27}),h('stop',{offset:'100%',stopColor:'currentColor',stopOpacity:.015}))),
            ticks.map(({position})=>h('line',{key:position,x1:0,x2:1000,y1:position*1.8,y2:position*1.8,className:'grid-line'})),
            dates.slice(1,-1).map((date,i)=>h('line',{key:i,x1:(i+1)*250,x2:(i+1)*250,y1:0,y2:180,className:'grid-line'})),
            reg&&h('polygon',{points:regBandPoints,fill:'#d97706',fillOpacity:.09}),
            reg&&[-2,2].map(n=>h('polyline',{key:'band'+n,points:reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v+n*reg.deviation).toFixed(2)).join(' '),fill:'none',stroke:'#d97706',strokeOpacity:.65,strokeDasharray:'3 5',strokeWidth:1.3})),
            reg&&h('polyline',{points:reg.fit.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' '),fill:'none',stroke:'#b45309',strokeDasharray:'7 4',strokeWidth:1.7}),
            sr&&sr.resistances.map((lvl,i)=>h('line',{key:'r'+i,x1:0,x2:1000,y1:y(lvl.price),y2:y(lvl.price),stroke:'#dc2626',strokeDasharray:'6 4',strokeWidth:1.4})),
            sr&&sr.supports.map((lvl,i)=>h('line',{key:'s'+i,x1:0,x2:1000,y1:y(lvl.price),y2:y(lvl.price),stroke:'#059669',strokeDasharray:'6 4',strokeWidth:1.4})),
            h('polygon',{points:'0,180 '+paths+' 1000,180',fill:'url(#'+gradientId+')'}),h('polyline',{points:paths,className:'series-line'}),
            resolvedLines.map(({idx,line:l})=>h('line',{key:'tl'+idx,x1:x(l.start),y1:y(l.fromPrice),x2:x(l.end),y2:y(l.toPrice),stroke:'#0284c7',strokeWidth:2})),
            drawMode&&previewIdx>=0&&h('line',{x1:x(previewIdx),y1:y(draftAnchor.price),x2:x(active),y2:y(point.close),stroke:'#0284c7',strokeDasharray:'4 4',strokeWidth:1.8}),
            picked!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:180,className:'cursor-line'})),
          sr&&math&&math.layoutBadges(sr.levels,l=>y(l.price)/1.8).map(({lvl,style},i)=>h('span',{key:'sr-tag'+i,className:'sr-level-badge','data-kind':lvl.kind,style},
            (lvl.kind==='resistance'?'R ':'S ')+unitTag(lvl.price))),
          resolvedLines.flatMap(({idx,line:l})=>[
            h('span',{key:'tla'+idx,className:'chart-anchor-dot',style:{left:x(l.start)/10+'%',top:y(l.fromPrice)/1.8+'%'}}),
            h('span',{key:'tlb'+idx,className:'chart-anchor-dot',style:{left:x(l.end)/10+'%',top:y(l.toPrice)/1.8+'%'}})
          ]),
          drawMode&&previewIdx>=0&&h('span',{className:'chart-anchor-dot is-draft',style:{left:x(previewIdx)/10+'%',top:y(draftAnchor.price)/1.8+'%'}}),
          picked!=null&&h('div',{className:'price-history-dot','aria-hidden':true,style:{left:left+'%',top:y(point.close)/1.8+'%'}}),
          picked!=null&&h('div',{className:'price-history-tooltip','aria-hidden':true,style:{left:Math.max(1,Math.min(99,left))+'%'},'data-edge':left>56?'right':'left'},
            h('time',{dateTime:point.date},fullDate.format(new Date(point.date))),h('strong',null,price(point.close)))),
        h('div',{className:'price-history-scale','aria-hidden':true},ticks.map(({value,position})=>h('span',{key:position,style:{top:position+'%'}},format(value)))),
        showRsi&&h('div',{className:'price-history-subpane',onPointerMove:pointAt,onClick:pickPlotPoint},
          h('div',{className:'price-history-subhead'},h('strong',null,'RSI (14)'),h('span',{className:point.rsi>=70?'negative':point.rsi<=30?'positive':undefined},Number.isFinite(point.rsi)?point.rsi.toFixed(1):'—')),
          h('svg',{viewBox:'0 0 1000 76',preserveAspectRatio:'none','aria-label':'RSI 14 momentum oscillator'},
            h('rect',{x:0,y:rsiY(70),width:1000,height:rsiY(30)-rsiY(70),fill:'rgba(109, 40, 217, 0.06)'}),
            [70,50,30].map(lvl=>h('line',{key:lvl,x1:0,x2:1000,y1:rsiY(lvl),y2:rsiY(lvl),stroke:lvl===50?'#cbd5e1':'#94a3b8',strokeDasharray:lvl===50?'2 4':'4 4'})),
            h('polyline',{points:polylinePoints('rsi',rsiY),fill:'none',stroke:'#6d28d9',strokeWidth:1.7}),
            picked!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:76,className:'cursor-line'}))),
        showRsi&&h('div',{className:'price-history-subscale','aria-hidden':true},h('span',null,'70'),h('span',null,'30')),
        showMacd&&h('div',{className:'price-history-subpane',onPointerMove:pointAt,onClick:pickPlotPoint},
          h('div',{className:'price-history-subhead'},h('strong',null,'MACD (12, 26, 9)'),
            h('span',null,'M '+fmtNum(point.macd)+' · S '+fmtNum(point.macdSignal)+' · H '+fmtNum(point.macdHist))),
          h('svg',{viewBox:'0 0 1000 80',preserveAspectRatio:'none','aria-label':'MACD oscillator and histogram'},
            h('line',{x1:0,x2:1000,y1:macdY(0),y2:macdY(0),stroke:'#cbd5e1',strokeDasharray:'3 3'}),
            data.map((b,i)=>{
              if(!Number.isFinite(b.macdHist))return null;
              const y0=macdY(0),yv=macdY(b.macdHist);
              return h('rect',{key:b.date,x:x(i)-barW/2,y:Math.min(y0,yv),width:barW,height:Math.max(1,Math.abs(yv-y0)),fill:b.macdHist>=0?'#10b981':'#f43f5e',opacity:.75});
            }),
            h('polyline',{points:polylinePoints('macd',macdY),fill:'none',stroke:'#0284c7',strokeWidth:1.6}),
            h('polyline',{points:polylinePoints('macdSignal',macdY),fill:'none',stroke:'#d97706',strokeWidth:1.4}),
            picked!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:80,className:'cursor-line'}))),
        showMacd&&h('div',{className:'price-history-subscale','aria-hidden':true},h('span',null,fmtNum(macdMax)),h('span',null,'0'),h('span',null,fmtNum(-macdMax))),
        h('div',{className:'price-history-dates','aria-hidden':true},dates.map((date,i)=>h('span',{key:i},dateFormat.format(date))))));
  }
  function Payoff({rows,curves,spot,shockedSpot,breakevens,markers,currency='₹'}){
    const cu=currency||'₹';
    const {useId,useRef,useState}=scope.React,h=scope.React.createElement;
    const [picked,setPicked]=useState(null),plotRef=useRef(null),clipId=useId();
    const pts=Array.isArray(curves)&&curves.length>=2
      ? curves
      : Array.isArray(rows)&&rows.length>=2
        ? rows.map(r=>({spot:r.spot,expiryPnl:r.pnl}))
        : null;
    if(!pts)return null;
    const allPnl=[0,...pts.flatMap(r=>[r.expiryPnl,r.t0Pnl,r.tHalfPnl].filter(Number.isFinite))];
    const {low,high}=extent(allPnl),start=pts[0].spot,end=pts.at(-1).spot;
    const x=s=>1000*(s-start)/(end-start||1),y=p=>12+156*(high-p)/(high-low);
    const y0=Math.max(0,Math.min(180,y(0)));
    const fmt=value=>value.toLocaleString('en-IN',{maximumFractionDigits:2});
    const signedFmt=value=>(value>0?'+':'')+fmt(value);
    const hasSim=pts.some(r=>Number.isFinite(r.t0Pnl));
    const polyPts=pts.map(r=>x(r.spot)+','+y(r.expiryPnl)).join(' ');
    const areaPts=`${x(start)},${y0} ${polyPts} ${x(end)},${y0}`;
    const active=picked==null?null:Math.max(0,Math.min(pts.length-1,picked));
    const activePt=active==null?null:pts[active];
    function inspectAt(event){
      const box=plotRef.current?.getBoundingClientRect();
      if(!box||!box.width)return;
      const targetSpot=start+(end-start)*Math.max(0,Math.min(1,(event.clientX-box.left)/box.width));
      let bestIdx=0,bestDist=Infinity;
      for(let i=0;i<pts.length;i++){
        const d=Math.abs(pts[i].spot-targetSpot);
        if(d<bestDist){bestDist=d;bestIdx=i;}
      }
      setPicked(bestIdx);
    }
    function inspectKey(event){
      const base=active??Math.floor(pts.length/2);
      const step=Math.max(1,Math.round(pts.length/25));
      if(event.key==='ArrowLeft'){event.preventDefault();setPicked(Math.max(0,base-step));}
      else if(event.key==='ArrowRight'){event.preventDefault();setPicked(Math.min(pts.length-1,base+step));}
      else if(event.key==='Home'){event.preventDefault();setPicked(0);}
      else if(event.key==='End'){event.preventDefault();setPicked(pts.length-1);}
      else if(event.key==='Escape'){setPicked(null);}
    }
    const ticks=[0,0.25,0.5,0.75,1].map(f=>start+(end-start)*f);
    const activeLeft=activePt?Math.max(0,Math.min(100,x(activePt.spot)/10)):0;
    const activeTop=activePt?Math.max(4,Math.min(96,y(activePt.expiryPnl)/1.8)):50;
    const movePct=activePt&&Number.isFinite(spot)&&spot>0?((activePt.spot/spot-1)*100):null;
    const beList=(breakevens||[]).filter(b=>Number.isFinite(b)&&b>=start&&b<=end);
    return h('figure',{className:'series payoff-series'},
      h('figcaption',null,h('strong',null,'Gross / Simulated P&L at expiry'),h('span',null,cu+' per strategy · hover or Arrow keys to inspect')),
      h('div',{className:'series-grid'},
        h('div',{className:'series-axis'},h('span',null,fmt(high)),h('span',null,cu+'0'),h('span',null,fmt(low))),
        h('div',{ref:plotRef,className:'payoff-plot',role:'slider',tabIndex:0,'aria-label':'Interactive option payoff chart',
          'aria-valuemin':Math.round(start),'aria-valuemax':Math.round(end),
          'aria-valuenow':activePt?Math.round(activePt.spot):Math.round(spot||start),
          'aria-valuetext':activePt?`Spot ${cu}${fmt(activePt.spot)}, Expiry P&L ${cu}${fmt(activePt.expiryPnl)}`:'Use arrow keys or pointer to inspect prices',
          onPointerMove:inspectAt,onPointerDown:inspectAt,onPointerLeave:()=>setPicked(null),onBlur:()=>setPicked(null),onKeyDown:inspectKey},
          h('svg',{viewBox:'0 0 1000 180',preserveAspectRatio:'none','aria-hidden':true},
            h('defs',null,
              h('clipPath',{id:clipId+'-gain'},h('rect',{x:0,y:0,width:1000,height:y0})),
              h('clipPath',{id:clipId+'-loss'},h('rect',{x:0,y:y0,width:1000,height:180-y0}))),
            h('polygon',{points:areaPts,clipPath:`url(#${clipId}-gain)`,className:'payoff-gain-poly'}),
            h('polygon',{points:areaPts,clipPath:`url(#${clipId}-loss)`,className:'payoff-loss-poly'}),
            h('line',{x1:0,x2:1000,y1:y0,y2:y0,className:'cursor-line'}),
            Number.isFinite(spot)&&spot>=start&&spot<=end&&h('line',{x1:x(spot),x2:x(spot),y1:4,y2:176,className:'payoff-spot-line'}),
            Number.isFinite(shockedSpot)&&Math.abs(shockedSpot-spot)>1e-3&&shockedSpot>=start&&shockedSpot<=end&&
              h('line',{x1:x(shockedSpot),x2:x(shockedSpot),y1:4,y2:176,className:'payoff-shock-line'}),
            Number.isFinite(markers?.maxPain)&&markers.maxPain>=start&&markers.maxPain<=end&&
              h('line',{x1:x(markers.maxPain),x2:x(markers.maxPain),y1:8,y2:172,className:'payoff-pain-line'}),
            hasSim&&h('polyline',{points:pts.map(r=>x(r.spot)+','+y(r.tHalfPnl)).join(' '),className:'payoff-thalf-line'}),
            hasSim&&h('polyline',{points:pts.map(r=>x(r.spot)+','+y(r.t0Pnl)).join(' '),className:'payoff-t0-line'}),
            h('polyline',{points:polyPts,className:'series-line'}),
            beList.map((b,i)=>h('circle',{key:i,cx:x(b),cy:y0,r:4.5,className:'payoff-be-dot'})),
            activePt&&h('line',{x1:x(activePt.spot),x2:x(activePt.spot),y1:0,y2:180,className:'cursor-line'})),
          activePt&&h('div',{className:'price-history-dot','aria-hidden':true,style:{left:activeLeft+'%',top:activeTop+'%',background:activePt.expiryPnl>=0?'var(--good)':'var(--bad)'}}),
          activePt&&h('div',{className:'price-history-tooltip payoff-tooltip','aria-hidden':true,
            style:activeLeft>50?{right:Math.max(2,100-activeLeft)+'%',left:'auto',transform:'translateX(-6px)'}:{left:Math.max(2,activeLeft)+'%',transform:'translateX(6px)'}},
            h('strong',null,'Spot '+cu+fmt(activePt.spot)+(movePct==null?'':' ('+(movePct>0?'+':'')+movePct.toFixed(1)+'%)')),
            h('span',{className:activePt.expiryPnl>=0?'positive':'negative'},'Expiry: '+cu+signedFmt(activePt.expiryPnl)),
            Number.isFinite(activePt.t0Pnl)&&h('span',{style:{color:'#6d28d9'}},'T+0: '+cu+signedFmt(activePt.t0Pnl)),
            Number.isFinite(activePt.delta)&&h('span',{style:{color:'#475569'}},'Net Δ: '+activePt.delta.toFixed(1))))),
      h('div',{className:'series-dates'},ticks.map((t,i)=>h('span',{key:i},cu+fmt(t)))),
      hasSim&&h('div',{className:'strategy-legend'},
        h('span',null,'At expiry'),
        h('span',null,'T+0 simulated'),
        h('span',{className:'legend-thalf'},'Mid-expiry'),
        Number.isFinite(spot)&&h('span',{className:'legend-spot'},'Spot '+cu+fmt(spot)),
        beList.length>0&&h('span',{className:'legend-be'},'Break-even: '+beList.map(b=>cu+fmt(b)).join(', '))),
      !hasSim&&h('small',null,'The dashed line marks zero profit. Hover or use arrow keys to inspect scenario values.'));
  }
  const api={windowRows,extent,PriceHistory,Payoff,rangeStart,periods};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.DeskCharts=api;
})(globalThis);
