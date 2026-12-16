'use strict';
(function(scope){
  function indicators(rows){
    let up=0,down=0,sum20=0,sum50=0;
    return rows.map((bar,i)=>{
      sum20+=bar.close-(rows[i-20]?.close||0);
      sum50+=bar.close-(rows[i-50]?.close||0);
      const delta=i?bar.close-rows[i-1].close:0;
      const gain=Math.max(0,delta),loss=Math.max(0,-delta);
      up=i<=14?up+gain/14:(13*up+gain)/14;
      down=i<=14?down+loss/14:(13*down+loss)/14;
      const rsi=i<14?null:down===0?(up===0?50:100):100-100/(1+up/down);
      return {...bar,rsi,sma20:i>=19?sum20/20:null,sma50:i>=49?sum50/50:null};
    });
  }
  function regression(rows){
    if(rows.length<2)return null;
    const n=rows.length,xMean=(n-1)/2,yMean=rows.reduce((s,b)=>s+b.close,0)/n;
    let xx=0,xy=0,yy=0;
    rows.forEach((b,i)=>{const x=i-xMean,y=b.close-yMean;xx+=x*x;xy+=x*y;yy+=y*y;});
    const slope=xy/xx,fit=rows.map((_,i)=>yMean+slope*(i-xMean));
    const deviation=Math.sqrt(rows.reduce((s,b,i)=>s+(b.close-fit[i])**2,0)/n);
    return {slope,fit,deviation,r2:yy?Math.min(1,xy*xy/(xx*yy)):null};
  }
  function trendline(rows,anchors){
    if(anchors.length!==2||!anchors.every(Boolean)||anchors[0]===anchors[1])return null;
    const indices=anchors.map(date=>rows.findIndex(b=>b.date===date)).sort((a,b)=>a-b);
    if(indices[0]<0)return null;
    const [start,end]=indices;
    const from=rows[start],to=rows[end];
    if(!Number.isFinite(from.close)||!Number.isFinite(to.close))return null;
    return {start,end,from,to,slope:(to.close-from.close)/(end-start)};
  }
  const axisDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
  const fullDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  function Chart({rows,signal,symbol}){
    const h=scope.React.createElement,{useEffect,useId,useMemo,useRef,useState}=scope.React;
    const chartId=useId(),dialog=useRef(null),expandButton=useRef(null),closeButton=useRef(null);
    const [mode,setMode]=useState('area'),[expanded,setExpanded]=useState(false);
    const [inspecting,setInspecting]=useState(false),[keyboard,setKeyboard]=useState(false);
    const [span,S]=useState(60),[cursor,C]=useState(null),[showFit,F]=useState(true);
    const [showRsi,setRsi]=useState(true),[showVol,setVol]=useState(true),[anchors,setAnchors]=useState(['','']);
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
    const selectedLine=showFit?trendline(data,anchors):null;
    const values=data.flatMap(b=>[b.close,...(candleMode?[b.low,b.high]:[]),...(showFit?[b.sma20,b.sma50]:[])].filter(Number.isFinite));
    values.push(...alerts.map(m=>m.level));
    if(showFit)values.push(...fit.fit.flatMap(n=>[n+fit.deviation*2,n-fit.deviation*2]));
    const {low,high}=scope.DeskCharts.extent(values),size=data.length;
    const x=i=>8+i*620/(size-1),y=v=>9+139*(high-v)/(high-low),rsiY=v=>74-v*.68;
    const current=Math.min(cursor??(size-1),size-1),bar=data[current],width=Math.min(8,300/size);
    const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    const trendColor=data.at(-1).close>=data[0].close?'#49d9a4':'#ff929b';
    const closes=data.map((b,i)=>x(i)+','+y(b.close)).join(' ');
    const ticks=[...new Set([0,0.25,0.5,0.75,1].map(fraction=>Math.round((size-1)*fraction)))];
    const dotPosition={left:x(current)/640*100+'%',top:y(bar.close)/160*100+'%'};
    const gradientId='equity-area-'+chartId;
    function point(e){
      const box=e.currentTarget.getBoundingClientRect();
      if(!box.width)return;
      const i=Math.round(((e.clientX-box.left)/box.width*640-8)/620*(size-1));
      setKeyboard(false);
      setInspecting(true);
      C(Math.min(size-1,Math.max(0,i)));
    }
    function inspectKey(e){
      if(e.key==='Escape'&&inspecting){
        e.preventDefault();
        setInspecting(false);
        setKeyboard(false);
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
    const horizontal=(level,coord,color)=>h('line',{key:level,x1:0,x2:640,y1:coord(level),y2:coord(level),stroke:color,strokeDasharray:'4 4'});
    const guide=height=>h('line',{x1:x(current),x2:x(current),y1:0,y2:height,className:'cursor-line'});
    const toggle=(label,selected,change)=>h('button',{type:'button','aria-pressed':selected,onClick:()=>change(!selected)},label);
    const figure=h('figure',{className:'series equity-chart'},h('figcaption',null,h('strong',null,candleMode?'Daily price':'Daily closing price'),
      showFit&&h('span',null,'Trend '+(fit.slope>0?'↑ ':fit.slope<0?'↓ ':'→ ')+fmt(fit.slope)+' ₹ / session')),
      h('div',{className:'price-history-ranges equity-returns',role:'group','aria-label':'Price returns by period'},
        scope.DeskCharts.periods.map(label=>{
          const start=scope.DeskCharts.rangeStart(computed,label),period=label==='All'?0:label;
          const pct=start<0?null:100*(computed.at(-1).close/computed[start].close-1);
          return h('button',{type:'button',key:label,disabled:pct==null,'aria-pressed':span===period,
            onClick:()=>{if(span!==period){S(period);C(null);setAnchors(['','']);}}},
            h('strong',null,label),h('small',{'data-direction':pct==null?'missing':pct<0?'down':'up'},pct==null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%'));
        })),
      h('div',{className:'series-controls'},
        h('div',{className:'equity-control-group',role:'group','aria-label':'Chart range in trading sessions'},[20,60,120,0].map(n=>h('button',{type:'button',key:n,'aria-pressed':span===n,onClick:()=>{if(n!==span){S(n);C(null);setAnchors(['','']);}}},n?n+' sessions':'All'))),
        h('div',{className:'equity-control-group',role:'group','aria-label':'Chart display'},
          candles&&h(scope.React.Fragment,null,toggle('Line',!candleMode,()=>setMode('area')),toggle('Candles',candleMode,()=>setMode('candles'))),
          toggle('Trend',showFit,F),toggle('RSI',showRsi,setRsi),volume&&toggle('Volume',showVol,setVol),
          expanded?h('button',{type:'button',ref:closeButton,onClick:()=>dialog.current.close()},'Close expanded chart'):
            typeof scope.HTMLDialogElement?.prototype.showModal==='function'&&
              h('button',{type:'button',ref:expandButton,onClick:()=>setExpanded(true)},'Expand'))),
      h('small',{className:'equity-values'},h('time',{dateTime:bar.date},bar.date),
        Number.isFinite(bar.open)&&h('span',null,'O '+fmt(bar.open)+' · H '+fmt(bar.high)+' · L '+fmt(bar.low)),
        h('strong',null,'Close ₹'+fmt(bar.close)),volume&&showVol&&h('span',null,'Vol '+fmt(bar.volume))),
      h('p',{id:chartId,className:'equity-assistive'},'Use Left and Right Arrow to inspect a trading session. Home and End select the first or last session.'),
      h('div',{className:'equity-assistive','aria-live':'polite'},keyboard?fullDate.format(new Date(bar.date))+', close '+fmt(bar.close)+' rupees':''),
      h('div',{className:'equity-chart-grid'},
        h('div',{className:'equity-price-plot',tabIndex:0,role:'group','aria-label':'Inspect daily prices','aria-describedby':chartId,
          onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection,onKeyDown:inspectKey,
          onBlur:()=>{setKeyboard(false);setInspecting(false);}},
          h('svg',{viewBox:'0 0 640 160',preserveAspectRatio:'none',role:'img','aria-label':(showFit?'Equity price, moving averages and fitted regression':'Equity price')+' over '+size+' sessions'},
          !candleMode&&h('defs',null,h('linearGradient',{id:gradientId,x1:'0%',y1:'0%',x2:'0%',y2:'100%'},
            h('stop',{offset:'0%',stopColor:trendColor,stopOpacity:.36}),h('stop',{offset:'100%',stopColor:trendColor,stopOpacity:.03}))),
          ticks.map(i=>h('line',{key:i,x1:x(i),x2:x(i),y1:0,y2:160,className:'equity-time-grid'})),
          [low,(low+high)/2,high].map(v=>horizontal(v,y,'#344052')),
          candleMode?line('close','#a89582',y):
            h(scope.React.Fragment,null,
              h('polygon',{className:'equity-area-fill',points:x(0)+',160 '+closes+' '+x(size-1)+',160',style:{fill:'url(#'+gradientId+')'}}),
              h('polyline',{points:closes,stroke:trendColor,fill:'none',className:'equity-trace equity-area-line'})),
          candleMode&&data.map((b,i)=>{
            if(![b.open,b.high,b.low].every(Number.isFinite))return null;
            const color=b.close>=b.open?'#77dfc3':'#ff9f9b';
            return h('g',{key:b.date,fill:color,stroke:color},h('line',{x1:x(i),x2:x(i),y1:y(b.high),y2:y(b.low)}),
              h('rect',{x:x(i)-width/2,y:Math.min(y(b.open),y(b.close)),width,height:Math.max(1,Math.abs(y(b.open)-y(b.close)))}));
          }),showFit&&line('sma20','#ad99ff',y),showFit&&line('sma50','#71bfff',y),
          showFit&&[0,-2,2].map(n=>h('polyline',{key:n,stroke:'#d3b276',strokeDasharray:n?'2 5':'6 4',fill:'none',className:'equity-trace',points:fit.fit.map((v,i)=>x(i)+','+y(v+n*fit.deviation)).join(' ')})),
          selectedLine&&h('line',{className:'equity-trace',stroke:'#7ce6df',x1:x(selectedLine.start),y1:y(selectedLine.from.close),x2:x(selectedLine.end),y2:y(selectedLine.to.close)}),
          alerts.map(m=>{
            const start=data.findIndex(b=>b.date>=m.start);
            return h('line',{key:m.id,className:'equity-trace',stroke:'#f4ce81',strokeDasharray:'4 3',x1:x(Math.max(0,start)),x2:x(alertIndex),y1:y(m.level),y2:y(m.level)});
          }),
          alerts.length>0&&h('circle',{cx:x(alertIndex),cy:y(data[alertIndex].close),r:4,fill:'#f4ce81',stroke:'#171d2a'}),
          inspecting&&guide(160),
          inspecting&&h('line',{x1:0,x2:640,y1:y(bar.close),y2:y(bar.close),className:'cursor-line'})),
          inspecting&&h('span',{className:'equity-crosshair-dot',style:{...dotPosition,borderColor:trendColor},'aria-hidden':true}),
          inspecting&&h('div',{className:'equity-price-tooltip','data-below':y(bar.close)<55,style:{'--equity-point-x':dotPosition.left,top:dotPosition.top},'aria-hidden':true},
            h('time',{dateTime:bar.date},fullDate.format(new Date(bar.date))),
            h('strong',null,'₹'+fmt(bar.close)))),
        h('div',{className:'series-axis'},h('span',null,fmt(high)),h('span',null,fmt((low+high)/2)),h('span',null,fmt(low)))),
      volume&&showVol&&h('svg',{className:'equity-volume',viewBox:'0 0 640 40',preserveAspectRatio:'none',role:'img','aria-label':'Daily traded volume',onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection},data.map((b,i)=>Number.isFinite(b.volume)?h('rect',{key:b.date,x:x(i)-width/2,y:40-b.volume/maxVol*38,width,height:b.volume/maxVol*38,fill:b.close>=(b.open??data[i-1]?.close??b.close)?'#53aa93':'#c37678'}):null),inspecting&&guide(40)),
      showFit&&h('div',{className:'equity-legend'},h('span',null,'SMA 20 '+fmt(bar.sma20)),h('span',null,'SMA 50 '+fmt(bar.sma50)),h('span',null,'Regression · R² '+fmt(fit.r2))),
      alerts.length>0&&h('aside',{className:'chart-signal','aria-label':'Confirmed pattern alert'},
        h('strong',null,'Confirmed pattern · '+signal.session),h('ul',null,alerts.map(m=>h('li',{key:m.id},m.name+' above ₹'+fmt(m.level)))),
        h('small',null,'Volume '+fmt(signal.volumeRatio)+'× the prior 20-session average')),
      showRsi&&h('div',{className:'equity-rsi-caption'},h('strong',null,'Wilder RSI · 14 sessions'),h('span',null,fmt(bar.rsi))),
      showRsi&&h('div',{className:'equity-chart-grid'},
        h('svg',{className:'rsi-chart',viewBox:'0 0 640 80',preserveAspectRatio:'none',role:'img','aria-label':'RSI momentum with 30 and 70 reference lines',onPointerMove:point,onPointerDown:point,onPointerLeave:endInspection,onPointerCancel:endInspection},
          h('rect',{x:0,y:rsiY(70),width:640,height:rsiY(30)-rsiY(70),fill:'#242237'}),
          [30,70].map(n=>horizontal(n,rsiY,'#79699e')),line('rsi','#d1aaff',rsiY),inspecting&&guide(80)),
        h('div',{className:'series-axis'},h('span',null,'70'),h('span',null,'30'))),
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
            h('option',{value:''},'Select a session'),data.map(b=>h('option',{key:b.date,value:b.date,disabled:b.date===anchors[1-i]},b.date+' · ₹'+fmt(b.close)))))),
        h('button',{type:'button',className:'pill',disabled:!anchors.some(Boolean),onClick:()=>setAnchors(['',''])},'Clear trendline')),
        selectedLine&&h('small',null,selectedLine.from.date+' to '+selectedLine.to.date+' · '+fmt(selectedLine.slope)+' ₹ / session')),
      showFit&&h('small',null,'Daily observations in INR. The regression fits the visible closes with bands at ±2 residual standard deviations.'));
    return h('div',{className:'equity-chart-panel'},!expanded&&figure,
      h('dialog',{ref:dialog,className:'equity-expanded','aria-label':'Expanded daily equity chart',onClose:closeExpanded},expanded&&figure),
      symbol&&typeof Research!=='undefined'&&h(Research.ChartReview,{symbol,period:span,through:data.at(-1).date,anchors:showFit?anchors.filter(date=>date&&data.some(row=>row.date===date)):[]}));
  }
  const api={Chart,indicators,regression,trendline};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.EquityChart=api;
})(globalThis);
