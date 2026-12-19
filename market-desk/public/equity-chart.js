'use strict';
(function(scope){
  const math=scope.DeskMath||(typeof require==='function'?require('./analytics.js'):null);
  const indicators=math.seriesIndicators;
  const regression=math.linearRegression;
  const trendline=math.trendline;
  const supportResistance=math.supportResistance;
  const axisDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
  const fullDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  function Chart({rows,signal,symbol,currency='₹'}){
    const cu=currency||'₹',unitName=cu==='$'?'USD':'INR',unitWords=cu==='$'?'dollars':'rupees';
    const h=scope.React.createElement,{useEffect,useId,useMemo,useRef,useState}=scope.React;
    const chartId=useId(),dialog=useRef(null),expandButton=useRef(null),closeButton=useRef(null);
    const [mode,setMode]=useState('area'),[expanded,setExpanded]=useState(false);
    const [inspecting,setInspecting]=useState(false),[keyboard,setKeyboard]=useState(false);
    const [span,S]=useState(60),[cursor,C]=useState(null),[showFit,F]=useState(true);
    const [showRsi,setRsi]=useState(true),[showMacd,setMacd]=useState(false),[showVol,setVol]=useState(true);
    const [showSR,setSR]=useState(false),[drawMode,setDrawMode]=useState(false);
    const [draftAnchor,setDraftAnchor]=useState(null),[drawnLines,setDrawnLines]=useState([]);
    const [anchors,setAnchors]=useState(['','']);
    const computed=useMemo(()=>indicators(rows),[rows]);
    useEffect(()=>{
      if(expanded){
        dialog.current.showModal();
        closeButton.current?.focus();
      }
    },[expanded]);
    const first=typeof span==='string'?scope.DeskCharts.rangeStart(computed,span):Math.max(0,computed.length-(span||computed.length));
    const data=computed.slice(Math.max(0,first)),fit=regression(data);
    if(!fit)return h('p',{className:'muted'},'At least two dated closes are needed to chart this symbol.');
    const candles=data.some(b=>Number.isFinite(b.low)&&Number.isFinite(b.high)&&Number.isFinite(b.open));
    const candleMode=candles&&mode==='candles';
    const volume=data.some(b=>Number.isFinite(b.volume));
    const maxVol=Math.max(1,...data.map(b=>b.volume||0));
    const alertIndex=data.findIndex(b=>b.date===signal?.session);
    const alerts=alertIndex>=0?(signal.matches||[]).filter(m=>Number.isFinite(m.level)):[];
    const sr=showSR?supportResistance(data,4):null;
    const selectedLine=showFit?trendline(data,anchors):null;
    const resolvedDrawn=drawnLines.map((pair,idx)=>({idx,pair,line:trendline(data,pair)})).filter(item=>item.line);
    const values=data.flatMap(b=>[b.close,...(candleMode?[b.low,b.high]:[]),...(showFit?[b.sma20,b.sma50]:[])].filter(Number.isFinite));
    values.push(...alerts.map(m=>m.level));
    if(showFit)values.push(...fit.fit.flatMap(n=>[n+fit.deviation*2,n-fit.deviation*2]));
    const {low,high}=scope.DeskCharts.extent(values),size=data.length;
    const x=i=>8+i*620/(size-1),y=v=>9+139*(high-v)/(high-low),rsiY=v=>74-v*.68;
    const macdVals=showMacd?data.flatMap(b=>[b.macd,b.macdSignal,b.macdHist]).filter(Number.isFinite):[];
    const macdMax=Math.max(0.01,...macdVals.map(Math.abs));
    const macdY=v=>40-(v/macdMax)*33;
    const current=Math.min(cursor??(size-1),size-1),bar=data[current],width=Math.min(8,300/size);
    const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    const trendColor=data.at(-1).close>=data[0].close?'#059669':'#dc2626';
    const closes=data.map((b,i)=>x(i)+','+y(b.close)).join(' ');
    const ticks=[...new Set([0,0.25,0.5,0.75,1].map(fraction=>Math.round((size-1)*fraction)))];
    const dotPosition={left:x(current)/640*100+'%',top:y(bar.close)/160*100+'%'};
    const gradientId='equity-area-'+chartId;
    const indexAt=(e)=>{
      const box=e.currentTarget.getBoundingClientRect();
      if(!box.width)return current;
      const i=Math.round(((e.clientX-box.left)/box.width*640-8)/620*(size-1));
      return Math.min(size-1,Math.max(0,i));
    };
    const resetDrawState=()=>{setAnchors(['','']);setDrawnLines([]);setDraftAnchor(null);setDrawMode(false);};
    function point(e){
      const i=indexAt(e);
      setKeyboard(false);
      setInspecting(true);
      C(i);
    }
    function pickPlotPoint(e){
      if(!drawMode)return;
      const i=indexAt(e);
      const b=data[i];
      if(!b)return;
      const box=e.currentTarget.getBoundingClientRect();
      let pickedPrice=b.close;
      if(candleMode&&box.height>0){
        const rawV=high-((e.clientY-box.top)/box.height*160-9)*(high-low)/139;
        const candidates=[b.high,b.low,b.close].filter(Number.isFinite);
        pickedPrice=candidates.reduce((best,c)=>Math.abs(c-rawV)<Math.abs(best-rawV)?c:best,b.close);
      }
      const pt={date:b.date,price:pickedPrice};
      if(!draftAnchor){setDraftAnchor(pt);return;}
      if(draftAnchor.date===pt.date)return;
      setDrawnLines(prev=>[...prev,[draftAnchor,pt]]);
      setAnchors([draftAnchor.date,pt.date]);
      setDraftAnchor(null);
      setDrawMode(false);
    }
    function inspectKey(e){
      if(e.key==='Escape'){
        if(draftAnchor||drawMode){e.preventDefault();setDraftAnchor(null);setDrawMode(false);return;}
        if(inspecting){
          e.preventDefault();
          setInspecting(false);
          setKeyboard(false);
        }
        return;
      }
      const steps={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:size-1};
      if(!Object.hasOwn(steps,e.key))return;
      e.preventDefault();
      setKeyboard(true);
      setInspecting(true);
      C(Math.min(size-1,Math.max(0,steps[e.key])));
    }
    function endInspection(e){
      if(!keyboard&&(e.pointerType!=='touch'||e.type==='pointercancel'))setInspecting(false);
    }
    function closeExpanded(){
      setExpanded(false);
      requestAnimationFrame(()=>expandButton.current?.focus());
    }
    function line(field,color,yCoord,dash){
      const points=data.map((b,i)=>Number.isFinite(b[field])?x(i)+','+yCoord(b[field]):'').filter(Boolean);
      return h('polyline',{points:points.join(' '),stroke:color,strokeDasharray:dash,className:'equity-trace',fill:'none'});
    }
    const horizontal=(level,coord,color,key)=>h('line',{key:key??level,x1:0,x2:640,y1:coord(level),y2:coord(level),stroke:color,strokeDasharray:'4 4'});
    const guide=height=>h('line',{x1:x(current),x2:x(current),y1:0,y2:height,className:'cursor-line'});
    const toggle=(label,selected,change)=>h('button',{type:'button','aria-pressed':selected,onClick:()=>change(!selected)},label);
    const previewIndex=draftAnchor?data.findIndex(b=>b.date===draftAnchor.date):-1;
    const figure=h('figure',{className:'series equity-chart'},h('figcaption',null,h('strong',null,candleMode?'Daily price':'Daily closing price'),
      showFit&&h('span',null,'Trend '+(fit.slope>0?'↑ ':fit.slope<0?'↓ ':'→ ')+fmt(fit.slope)+' '+cu+' / session')),
      h('div',{className:'price-history-ranges equity-returns',role:'group','aria-label':'Price returns by period'},
        scope.DeskCharts.periods.map(label=>{
          const start=scope.DeskCharts.rangeStart(computed,label),period=label==='All'?0:label;
          const pct=start<0?null:100*(computed.at(-1).close/computed[start].close-1);
          return h('button',{type:'button',key:label,disabled:pct==null,'aria-pressed':span===period,
            onClick:()=>{if(span!==period){S(period);C(null);resetDrawState();}}},
            h('strong',null,label),h('small',{'data-direction':pct==null?'missing':pct<0?'down':'up'},pct==null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%'));
        })),
      h('div',{className:'series-controls'},
        h('div',{className:'equity-control-group',role:'group','aria-label':'Chart range in trading sessions'},[20,60,120,0].map(n=>h('button',{type:'button',key:n,'aria-pressed':span===n,onClick:()=>{if(n!==span){S(n);C(null);resetDrawState();}}},n?n+' sessions':'All'))),
        h('div',{className:'equity-control-group',role:'group','aria-label':'Chart display and studies'},
          candles&&h(scope.React.Fragment,null,toggle('Line',!candleMode,()=>setMode('area')),toggle('Candles',candleMode,()=>setMode('candles'))),
          toggle('Trend / Reg',showFit,F),
          toggle('S/R',showSR,setSR),
          h('button',{type:'button','aria-pressed':drawMode,onClick:()=>{setDrawMode(!drawMode);setDraftAnchor(null);}},
            drawnLines.length?'Trendline ('+drawnLines.length+')':'Trendline'),
          drawnLines.length>0&&h(scope.React.Fragment,null,
            h('button',{type:'button',onClick:()=>setDrawnLines(prev=>prev.slice(0,-1))},'Undo line'),
            h('button',{type:'button',onClick:()=>{setDrawnLines([]);setAnchors(['','']);}},'Clear lines')),
          toggle('RSI',showRsi,setRsi),
          toggle('MACD',showMacd,setMacd),
          volume&&toggle('Volume',showVol,setVol),
          expanded?h('button',{type:'button',ref:closeButton,onClick:()=>dialog.current.close()},'Close expanded chart'):
            typeof scope.HTMLDialogElement?.prototype.showModal==='function'&&
              h('button',{type:'button',ref:expandButton,onClick:()=>setExpanded(true)},'Expand'))),
      drawMode&&h('div',{className:'chart-draw-hint',role:'status'},
        draftAnchor?'Anchored at '+draftAnchor.date+' ('+cu+fmt(draftAnchor.price)+'). Click 2nd point on chart or press Esc to cancel.':'Trendline tool active: click two points on the chart to draw a line.'),
      h('small',{className:'equity-values'},h('time',{dateTime:bar.date},bar.date),
        Number.isFinite(bar.open)&&h('span',null,'O '+fmt(bar.open)+' · H '+fmt(bar.high)+' · L '+fmt(bar.low)),
        h('strong',null,'Close '+cu+fmt(bar.close)),volume&&showVol&&h('span',null,'Vol '+fmt(bar.volume))),
      h('p',{id:chartId,className:'equity-assistive'},'Use Left and Right Arrow to inspect a trading session. Home and End select the first or last session.'),
      h('div',{className:'equity-assistive','aria-live':'polite'},keyboard?fullDate.format(new Date(bar.date))+', close '+fmt(bar.close)+' '+unitWords:''),
      h('div',{className:'equity-chart-grid'},
        h('div',{className:'equity-price-plot'+(drawMode?' is-drawing':''),tabIndex:0,role:'group','aria-label':'Inspect daily prices','aria-describedby':chartId,
          onPointerMove:point,onPointerDown:point,onClick:pickPlotPoint,onPointerLeave:endInspection,onPointerCancel:endInspection,onKeyDown:inspectKey,
          onBlur:()=>{setKeyboard(false);setInspecting(false);}},
          h('svg',{viewBox:'0 0 640 160',preserveAspectRatio:'none',role:'img','aria-label':(showFit?'Equity price, moving averages and fitted regression':'Equity price')+' over '+size+' sessions'},
          !candleMode&&h('defs',null,h('linearGradient',{id:gradientId,x1:'0%',y1:'0%',x2:'0%',y2:'100%'},
            h('stop',{offset:'0%',stopColor:trendColor,stopOpacity:.36}),h('stop',{offset:'100%',stopColor:trendColor,stopOpacity:.03}))),
          ticks.map(i=>h('line',{key:i,x1:x(i),x2:x(i),y1:0,y2:160,className:'equity-time-grid'})),
          [low,(low+high)/2,high].map((v,i)=>horizontal(v,y,'#e2e8f0','grid-'+i)),
          candleMode?line('close','#475569',y):
            h(scope.React.Fragment,null,
              h('polygon',{className:'equity-area-fill',points:x(0)+',160 '+closes+' '+x(size-1)+',160',style:{fill:'url(#'+gradientId+')'}}),
              h('polyline',{points:closes,stroke:trendColor,fill:'none',className:'equity-trace equity-area-line'})),
          candleMode&&data.map((b,i)=>{
            if(![b.open,b.high,b.low].every(Number.isFinite))return null;
            const color=b.close>=b.open?'#059669':'#dc2626';
            return h('g',{key:b.date,fill:color,stroke:color},h('line',{x1:x(i),x2:x(i),y1:y(b.high),y2:y(b.low)}),
              h('rect',{x:x(i)-width/2,y:Math.min(y(b.open),y(b.close)),width,height:Math.max(1,Math.abs(y(b.open)-y(b.close)))}));
          }),
          showSR&&sr&&sr.resistances.map((lvl,i)=>h('line',{key:'res-'+i,x1:0,x2:640,y1:y(lvl.price),y2:y(lvl.price),stroke:'#dc2626',strokeDasharray:'5 4',className:'equity-trace'})),
          showSR&&sr&&sr.supports.map((lvl,i)=>h('line',{key:'sup-'+i,x1:0,x2:640,y1:y(lvl.price),y2:y(lvl.price),stroke:'#059669',strokeDasharray:'5 4',className:'equity-trace'})),
          showFit&&line('sma20','#6d28d9',y),showFit&&line('sma50','#0284c7',y),
          showFit&&[0,-2,2].map(n=>h('polyline',{key:n,stroke:'#d97706',strokeDasharray:n?'2 5':'6 4',fill:'none',className:'equity-trace',points:fit.fit.map((v,i)=>x(i)+','+y(v+n*fit.deviation)).join(' ')})),
          selectedLine&&(!resolvedDrawn.length)&&h('line',{className:'equity-trace',stroke:'#0284c7',x1:x(selectedLine.start),y1:y(selectedLine.from.close),x2:x(selectedLine.end),y2:y(selectedLine.to.close)}),
          resolvedDrawn.map(({idx,line:l})=>h('line',{key:'tl-'+idx,className:'equity-trace',stroke:'#0284c7',x1:x(l.start),y1:y(l.fromPrice),x2:x(l.end),y2:y(l.toPrice)})),
          drawMode&&previewIndex>=0&&h('line',{className:'equity-trace',stroke:'#0284c7',strokeDasharray:'4 3',x1:x(previewIndex),y1:y(draftAnchor.price),x2:x(current),y2:y(bar.close)}),
          alerts.map(m=>{
            const start=data.findIndex(b=>b.date>=m.start);
            return h('line',{key:m.id,className:'equity-trace',stroke:'#d97706',strokeDasharray:'4 3',x1:x(Math.max(0,start)),x2:x(alertIndex),y1:y(m.level),y2:y(m.level)});
          }),
          alerts.length>0&&h('circle',{cx:x(alertIndex),cy:y(data[alertIndex].close),r:4,fill:'#d97706',stroke:'#ffffff'}),
          inspecting&&guide(160),
          inspecting&&h('line',{x1:0,x2:640,y1:y(bar.close),y2:y(bar.close),className:'cursor-line'})),
          showSR&&sr&&math.layoutBadges(sr.levels,l=>y(l.price)/160*100).map(({lvl,style},i)=>h('span',{key:'sr-tag-'+i,className:'sr-level-badge',
            'data-kind':lvl.kind,style},
            (lvl.kind==='resistance'?'R ':'S ')+fmt(lvl.price))),
          resolvedDrawn.flatMap(({idx,line:l})=>[
            h('span',{key:'a-'+idx,className:'chart-anchor-dot',style:{left:x(l.start)/640*100+'%',top:y(l.fromPrice)/160*100+'%'}}),
            h('span',{key:'b-'+idx,className:'chart-anchor-dot',style:{left:x(l.end)/640*100+'%',top:y(l.toPrice)/160*100+'%'}})
          ]),
          drawMode&&previewIndex>=0&&h('span',{className:'chart-anchor-dot is-draft',style:{left:x(previewIndex)/640*100+'%',top:y(draftAnchor.price)/160*100+'%'}}),
          inspecting&&h('span',{className:'equity-crosshair-dot',style:{...dotPosition,borderColor:trendColor},'aria-hidden':true}),
          inspecting&&h('div',{className:'equity-price-tooltip','data-below':y(bar.close)<55,style:{'--equity-point-x':dotPosition.left,top:dotPosition.top},'aria-hidden':true},
            h('time',{dateTime:bar.date},fullDate.format(new Date(bar.date))),
            h('strong',null,cu+fmt(bar.close)))),
        h('div',{className:'series-axis'},h('span',null,fmt(high)),h('span',null,fmt((low+high)/2)),h('span',null,fmt(low)))),
      volume&&showVol&&h('svg',{className:'equity-volume',viewBox:'0 0 640 40',preserveAspectRatio:'none',role:'img','aria-label':'Daily traded volume',onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection},data.map((b,i)=>Number.isFinite(b.volume)?h('rect',{key:b.date,x:x(i)-width/2,y:40-b.volume/maxVol*38,width,height:b.volume/maxVol*38,fill:b.close>=(b.open??data[i-1]?.close??b.close)?'#10b981':'#f43f5e'}):null),inspecting&&guide(40)),
      (showFit||showSR||resolvedDrawn.length>0)&&h('div',{className:'equity-legend'},
        showFit&&h(scope.React.Fragment,null,h('span',null,'SMA 20 '+fmt(bar.sma20)),h('span',null,'SMA 50 '+fmt(bar.sma50)),h('span',null,'Regression · R² '+fmt(fit.r2))),
        showSR&&sr&&sr.resistances.length>0&&h('span',{style:{color:'#dc2626'}},'R: '+sr.resistances.map(l=>cu+fmt(l.price)).join(', ')),
        showSR&&sr&&sr.supports.length>0&&h('span',{style:{color:'#059669'}},'S: '+sr.supports.map(l=>cu+fmt(l.price)).join(', ')),
        resolvedDrawn.length>0&&h('span',{style:{color:'#0284c7'}},'Lines: '+resolvedDrawn.length+' (last '+fmt(resolvedDrawn.at(-1).line.slope)+'/bar)')),
      alerts.length>0&&h('aside',{className:'chart-signal','aria-label':'Confirmed pattern alert'},
        h('strong',null,'Confirmed pattern · '+signal.session),h('ul',null,alerts.map(m=>h('li',{key:m.id},m.name+' above ₹'+fmt(m.level)))),
        h('small',null,'Volume '+fmt(signal.volumeRatio)+'× the prior 20-session average')),
      showRsi&&h('div',{className:'equity-rsi-caption'},h('strong',null,'Wilder RSI · 14 sessions'),h('span',null,fmt(bar.rsi))),
      showRsi&&h('div',{className:'equity-chart-grid'},
        h('svg',{className:'rsi-chart',viewBox:'0 0 640 80',preserveAspectRatio:'none',role:'img','aria-label':'RSI momentum with 30 and 70 reference lines',onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection},
          h('rect',{x:0,y:rsiY(70),width:640,height:rsiY(30)-rsiY(70),fill:'rgba(109, 40, 217, 0.06)'}),
          [30,70].map(n=>horizontal(n,rsiY,'#94a3b8')),line('rsi','#6d28d9',rsiY),inspecting&&guide(80)),
        h('div',{className:'series-axis'},h('span',null,'70'),h('span',null,'30'))),
      showMacd&&h('div',{className:'equity-rsi-caption'},h('strong',null,'MACD · 12, 26, 9'),
        h('span',null,'MACD '+fmt(bar.macd)+' · Sig '+fmt(bar.macdSignal)+' · Hist '+fmt(bar.macdHist))),
      showMacd&&h('div',{className:'equity-chart-grid'},
        h('svg',{className:'rsi-chart macd-chart',viewBox:'0 0 640 80',preserveAspectRatio:'none',role:'img','aria-label':'MACD oscillator and histogram',onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection},
          h('line',{x1:0,x2:640,y1:macdY(0),y2:macdY(0),stroke:'#cbd5e1',strokeDasharray:'3 3'}),
          data.map((b,i)=>{
            if(!Number.isFinite(b.macdHist))return null;
            const y0=macdY(0),yv=macdY(b.macdHist);
            return h('rect',{key:b.date,x:x(i)-width/2,y:Math.min(y0,yv),width:Math.max(1.5,width),height:Math.max(1,Math.abs(yv-y0)),fill:b.macdHist>=0?'#10b981':'#f43f5e',opacity:.75});
          }),
          line('macd','#0284c7',macdY),
          line('macdSignal','#d97706',macdY),
          inspecting&&guide(80)),
        h('div',{className:'series-axis'},h('span',null,fmt(macdMax)),h('span',null,'0'),h('span',null,fmt(-macdMax)))),
      h('div',{className:'equity-date-axis'},
        h('div',null,ticks.map((index,position)=>{
          const date=new Date(data[index].date);
          return h('time',{key:index,dateTime:data[index].date,title:fullDate.format(date),
            style:{left:x(index)/640*100+'%'},className:position>0&&position<ticks.length-1&&position%2?'equity-intermediate-tick':undefined},
            index===0||index===size-1?fullDate.format(date):axisDate.format(date));
        }))),
      showFit&&h('details',{className:'chart-trendline'},h('summary',null,'Draw a trendline between two closes'),
        h('div',{className:'chart-anchor-fields'},anchors.map((date,i)=>h('label',{key:i},i?'Second close':'First close',
          h('select',{value:date,onChange:e=>{const next=[...anchors];next[i]=e.target.value;setAnchors(next);}},
            h('option',{value:''},'Select a session'),data.map(b=>h('option',{key:b.date,value:b.date,disabled:b.date===anchors[1-i]},b.date+' · '+cu+fmt(b.close)))))),
        h('button',{type:'button',className:'pill',disabled:!anchors.some(Boolean),onClick:()=>setAnchors(['',''])},'Clear trendline')),
        selectedLine&&h('small',null,selectedLine.from.date+' to '+selectedLine.to.date+' · '+fmt(selectedLine.slope)+' '+cu+' / session')),
      showFit&&h('small',null,'Daily observations in '+unitName+'. The regression fits the visible closes with bands at ±2 residual standard deviations.'));
    return h('div',{className:'equity-chart-panel'},!expanded&&figure,
      h('dialog',{ref:dialog,className:'equity-expanded','aria-label':'Expanded daily equity chart',onClose:closeExpanded},expanded&&figure),
      symbol&&typeof Research!=='undefined'&&h(Research.ChartReview,{symbol,market:unitName==='USD'?'us':'stock',period:span,through:data.at(-1).date,anchors:showFit?anchors.filter(date=>date&&data.some(row=>row.date===date)):[]}));
  }
  const api={Chart,indicators,regression,trendline,supportResistance};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.EquityChart=api;
})(globalThis);
