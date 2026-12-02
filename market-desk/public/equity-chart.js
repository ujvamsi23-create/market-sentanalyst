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
  function Chart({rows}){
    const h=scope.React.createElement,{useState,useMemo}=scope.React;
    const [span,S]=useState(60),[cursor,C]=useState(null),[showFit,F]=useState(true);
    const computed=useMemo(()=>indicators(rows),[rows]);
    const data=computed.slice(-(span||computed.length)),fit=regression(data);
    if(!fit)return h('p',{className:'muted'},'At least two dated closes are needed to chart this symbol.');
    const candles=data.some(b=>Number.isFinite(b.low)&&Number.isFinite(b.high)&&Number.isFinite(b.open));
    const volume=data.some(b=>Number.isFinite(b.volume));
    const maxVol=Math.max(1,...data.map(b=>b.volume||0));
    const values=data.flatMap(b=>[b.low,b.high,b.close,b.sma20,b.sma50].filter(Number.isFinite));
    if(showFit)values.push(...fit.fit.flatMap(n=>[n+fit.deviation*2,n-fit.deviation*2]));
    const {low,high}=scope.DeskCharts.extent(values),size=data.length;
    const x=i=>8+i*620/(size-1),y=v=>9+139*(high-v)/(high-low),rsiY=v=>74-v*.68;
    const current=Math.min(cursor??(size-1),size-1),bar=data[current],width=Math.min(8,300/size);
    const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:2}):'—';
    function point(e){
      const box=e.currentTarget.getBoundingClientRect(),i=Math.round(((e.clientX-box.left)/box.width*640-8)/620*(size-1));
      C(Math.min(size-1,Math.max(0,i)));
    }
    function line(field,color,yCoord,dash){
      const points=data.map((b,i)=>Number.isFinite(b[field])?x(i)+','+yCoord(b[field]):'').filter(Boolean);
      return h('polyline',{points:points.join(' '),stroke:color,strokeDasharray:dash,className:'equity-trace',fill:'none'});
    }
    const horizontal=(level,coord,color)=>h('line',{key:level,x1:0,x2:640,y1:coord(level),y2:coord(level),stroke:color,strokeDasharray:'4 4'});
    const guide=height=>h('line',{x1:x(current),x2:x(current),y1:0,y2:height,className:'cursor-line'});
    return h('figure',{className:'series equity-chart'},h('figcaption',null,h('strong',null,candles?'Price and volume':'Daily closing price'),
      h('span',null,showFit?'Trend '+(fit.slope>0?'↑ ':fit.slope<0?'↓ ':'→ ')+fmt(fit.slope)+' ₹ / session':null)),
      h('div',{className:'series-controls'},[20,60,120,0].map(n=>h('button',{type:'button',key:n,'aria-pressed':span===n,onClick:()=>{S(n);C(null);}},n?n+' sessions':'All')),h('button',{type:'button','aria-pressed':showFit,onClick:()=>F(!showFit)},'Regression')),
      h('small',{className:'equity-values'},bar.date+' · '+(Number.isFinite(bar.open)?'O '+fmt(bar.open)+' H '+fmt(bar.high)+' L '+fmt(bar.low)+' ':'')+'C '+fmt(bar.close)+(volume?' · Vol '+fmt(bar.volume):'')),
      h('div',{className:'equity-chart-grid'},
        h('svg',{viewBox:'0 0 640 160',preserveAspectRatio:'none',role:'img','aria-label':'Equity price, moving averages and fitted regression over '+size+' sessions',onPointerMove:point,onPointerDown:point},
          [low,(low+high)/2,high].map(v=>horizontal(v,y,'#344052')),
          line('close','#ffae79',y),
          candles&&data.map((b,i)=>{
            if(!Number.isFinite(b.open))return null;
            const color=b.close>=b.open?'#77dfc3':'#ff9f9b';
            return h('g',{key:b.date,fill:color,stroke:color},h('line',{x1:x(i),x2:x(i),y1:y(b.high),y2:y(b.low)}),
              h('rect',{x:x(i)-width/2,y:Math.min(y(b.open),y(b.close)),width,height:Math.max(1,Math.abs(y(b.open)-y(b.close)))}));
          }),line('sma20','#ad99ff',y),line('sma50','#71bfff',y),
          showFit&&[0,-2,2].map(n=>h('polyline',{key:n,stroke:'#d3b276',strokeDasharray:n?'2 5':'6 4',fill:'none',className:'equity-trace',points:fit.fit.map((v,i)=>x(i)+','+y(v+n*fit.deviation)).join(' ')})),
          guide(160)),
        h('div',{className:'series-axis'},h('span',null,fmt(high)),h('span',null,fmt((low+high)/2)),h('span',null,fmt(low)))),
      volume&&h('svg',{className:'equity-volume',viewBox:'0 0 640 40',preserveAspectRatio:'none',role:'img','aria-label':'Daily traded volume',onPointerMove:point},data.map((b,i)=>Number.isFinite(b.volume)?h('rect',{key:b.date,x:x(i)-width/2,y:40-b.volume/maxVol*38,width,height:b.volume/maxVol*38,fill:b.close>=(b.open??data[i-1]?.close??b.close)?'#53aa93':'#c37678'}):null),guide(40)),
      h('div',{className:'equity-legend'},h('span',null,'SMA 20 '+fmt(bar.sma20)),h('span',null,'SMA 50 '+fmt(bar.sma50)),showFit&&h('span',null,'Regression · R² '+fmt(fit.r2))),
      h('figcaption',null,h('strong',null,'Wilder RSI · 14 sessions'),h('span',null,fmt(bar.rsi))),
      h('div',{className:'equity-chart-grid'},
        h('svg',{className:'rsi-chart',viewBox:'0 0 640 80',preserveAspectRatio:'none',role:'img','aria-label':'RSI momentum with 30 and 70 reference lines',onPointerMove:point,onPointerDown:point},
          h('rect',{x:0,y:rsiY(70),width:640,height:rsiY(30)-rsiY(70),fill:'#242237'}),
          [30,70].map(n=>horizontal(n,rsiY,'#79699e')),line('rsi','#d1aaff',rsiY),guide(80)),
        h('div',{className:'series-axis'},h('span',null,'70'),h('span',null,'30'))),
      h('div',{className:'series-dates'},h('span',null,data[0].date),h('span',null,data.at(-1).date)),
      h('label',{className:'series-slider'},'Inspect a session',h('input',{type:'range',min:0,max:size-1,value:current,'aria-valuetext':bar.date+' close '+fmt(bar.close)+', RSI '+fmt(bar.rsi),onChange:e=>C(Number(e.target.value))})),
      h('small',null,'Daily observations in INR. The regression fits the visible closes with bands at ±2 residual standard deviations.'));
  }
  const api={Chart,indicators,regression};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.EquityChart=api;
})(globalThis);
