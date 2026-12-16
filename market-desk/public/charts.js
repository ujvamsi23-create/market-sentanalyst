'use strict';
(function(scope){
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
  function PriceHistory({rows,fund,indexName}){
    const {createElement:h,useState,useId,useRef}=scope.React;
    const [period,setPeriod]=useState('All'),[picked,setPicked]=useState(null),[zoom,setZoom]=useState(null),[expanded,setExpanded]=useState(false);
    const labelId=useId(),gradientId=useId(),plotRef=useRef(null),drag=useRef(null);
    if(rows.length<2)return h('p',{className:'muted'},rows.length?'Only one dated observation is available.':'No dated observations available.');
    const last=rows.at(-1),ranges=periods.map(label=>({label,start:rangeStart(rows,label)}));
    const startIndex=Math.max(0,ranges.find(range=>range.label===period).start);
    const selected=rows.slice(startIndex),total=selected.length;
    const count=Math.min(zoom?.count??total,total),offset=Math.min(zoom?.offset??0,total-count);
    const data=selected.slice(offset,offset+count);
    const {low,high}=extent(data.map(row=>row.close));
    const start=Date.parse(data[0].date),end=Date.parse(data.at(-1).date);
    const x=i=>1000*(Date.parse(data[i].date)-start)/(end-start||1),y=v=>16+(high-v)*148/(high-low);
    const active=Math.min(picked??data.length-1,data.length-1),point=data[active];
    const format=v=>v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:fund?4:2});
    const paths=data.map((r,i)=>x(i).toFixed(2)+','+y(r.close).toFixed(2)).join(' ');
    const delta=move(data[0],data.at(-1));
    const ticks=Array.from({length:5},(_,i)=>({value:high-(high-low)*i/4,position:(16+37*i)/1.8}));
    const dateTickCount=end-start<14*day?2:5;
    const dates=Array.from({length:dateTickCount},(_,i)=>new Date(start+(end-start)*i/(dateTickCount-1)));
    const dateFormat=end-start<155*day?shortDate:monthDate;
    function changeZoom(direction){
      const next=Math.max(Math.min(8,total),Math.min(total,Math.round(count*(direction>0 ? .6 : 1.67))));
      const endIndex=offset+count;
      setZoom(next===total?null:{count:next,offset:Math.max(0,endIndex-next)});
      setPicked(null);
    }
    function pointAt(e){
      const bounds=e.currentTarget.getBoundingClientRect();
      if(drag.current&&count<total){
        const shift=Math.round((drag.current.x-e.clientX)/bounds.width*count);
        if(shift&&e.pointerType!=='touch'){
          setZoom({count,offset:Math.max(0,Math.min(total-count,drag.current.offset+shift))});
          setPicked(null);
          return;
        }
      }
      const t=start+Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width))*(end-start);
      let nearest=0;for(let i=1;i<data.length;i++)if(Math.abs(Date.parse(data[i].date)-t)<Math.abs(Date.parse(data[nearest].date)-t))nearest=i;
      setPicked(nearest);
    }
    function inspectKey(e){
      const next={ArrowLeft:active-1,ArrowRight:active+1,ArrowDown:active-1,ArrowUp:active+1,Home:0,End:data.length-1}[e.key];
      if(next==null)return;
      e.preventDefault();setPicked(Math.max(0,Math.min(data.length-1,next)));
    }
    const title=indexName||(fund?'NAV history':'Daily closing price'),left=x(active)/10;
    const price=v=>indexName?format(v)+' pts':'₹'+format(v);
    return h('figure',{className:'series price-history','data-direction':delta<0?'down':'up','data-expanded':expanded},
      h('figcaption',null,h('div',null,h('strong',{id:labelId},title),
        h('div',{className:'price-history-headline'},h('b',null,price(data.at(-1).close)),h('span',null,percent(delta)+' in view'),h('time',{dateTime:data.at(-1).date},fullDate.format(new Date(data.at(-1).date))))),
        h('div',{className:'price-history-tools',role:'group','aria-label':'Chart view'},
          h('button',{type:'button','aria-label':'Zoom in',disabled:count<=8,onClick:()=>changeZoom(1)},'+'),
          h('button',{type:'button','aria-label':'Zoom out',disabled:!zoom,onClick:()=>changeZoom(-1)},'−'),
          h('button',{type:'button','aria-pressed':expanded,onClick:()=>setExpanded(!expanded)},expanded?'Collapse':'Expand'))),
      h('div',{className:'price-history-ranges',role:'group','aria-label':'Chart period and return'},ranges.map(({label,start})=>{
        const value=start<0?null:move(rows[start],last);
        return h('button',{key:label,type:'button',disabled:value==null,'aria-pressed':period===label,
          'aria-label':label+', '+(value==null?'insufficient history':percent(value)),onClick:()=>{setPeriod(label);setZoom(null);setPicked(null);}},
          h('strong',null,label),h('small',{'data-direction':value==null?'missing':value<0?'down':'up'},value==null?'—':percent(value)));
      })),
      h('div',{className:'price-history-frame'},
        h('div',{ref:plotRef,className:'price-history-plot',role:'slider',tabIndex:0,'aria-labelledby':labelId,'aria-valuemin':1,'aria-valuemax':data.length,'aria-valuenow':active+1,
          'aria-valuetext':fullDate.format(new Date(point.date))+', '+format(point.close)+(indexName?' points':' rupees'),onKeyDown:inspectKey,onFocus:()=>setPicked(current=>current??active),onBlur:()=>setPicked(null),
          onPointerMove:pointAt,onPointerDown:e=>{pointAt(e);if(e.pointerType==='mouse'&&count<total){drag.current={x:e.clientX,offset};e.currentTarget.setPointerCapture(e.pointerId);}},
          onPointerUp:()=>{drag.current=null;},onPointerCancel:()=>{drag.current=null;setPicked(null);},onPointerLeave:()=>{if(!drag.current&&document.activeElement!==plotRef.current)setPicked(null);}},
          h('svg',{viewBox:'0 0 1000 180',preserveAspectRatio:'none','aria-hidden':true},
            h('defs',null,h('linearGradient',{id:gradientId,x1:0,x2:0,y1:0,y2:1},h('stop',{offset:'0%',stopColor:'currentColor',stopOpacity:.27}),h('stop',{offset:'100%',stopColor:'currentColor',stopOpacity:.015}))),
            ticks.map(({position})=>h('line',{key:position,x1:0,x2:1000,y1:position*1.8,y2:position*1.8,className:'grid-line'})),
            dates.slice(1,-1).map((date,i)=>h('line',{key:i,x1:(i+1)*250,x2:(i+1)*250,y1:0,y2:180,className:'grid-line'})),
            h('polygon',{points:'0,180 '+paths+' 1000,180',fill:'url(#'+gradientId+')'}),h('polyline',{points:paths,className:'series-line'}),
            picked!=null&&h('line',{x1:x(active),x2:x(active),y1:0,y2:180,className:'cursor-line'})),
          picked!=null&&h('div',{className:'price-history-dot','aria-hidden':true,style:{left:left+'%',top:y(point.close)/1.8+'%'}}),
          picked!=null&&h('div',{className:'price-history-tooltip','aria-hidden':true,style:{left:Math.max(1,Math.min(99,left))+'%'},'data-edge':left>56?'right':'left'},
            h('time',{dateTime:point.date},fullDate.format(new Date(point.date))),h('strong',null,price(point.close)))),
        h('div',{className:'price-history-scale','aria-hidden':true},ticks.map(({value,position})=>h('span',{key:position,style:{top:position+'%'}},format(value)))),
        h('div',{className:'price-history-dates','aria-hidden':true},dates.map((date,i)=>h('span',{key:i},dateFormat.format(date))))));
  }
  function Payoff({rows}){
    const h=scope.React.createElement;
    if(!rows||rows.length<2)return null;
    const {low,high}=extent([0,...rows.map(r=>r.pnl)]),start=rows[0].spot,end=rows.at(-1).spot;
    const x=s=>1000*(s-start)/(end-start||1),y=p=>12+156*(high-p)/(high-low);
    const fmt=value=>value.toLocaleString('en-IN',{maximumFractionDigits:2});
    return h('figure',{className:'series'},h('figcaption',null,h('strong',null,'Gross P&L at expiry'),h('span',null,'₹ per strategy')),
      h('div',{className:'series-grid'},h('div',{className:'series-axis'},h('span',null,fmt(high)),h('span',null,fmt(low))),
      h('svg',{viewBox:'0 0 1000 180',preserveAspectRatio:'none',role:'img','aria-label':'Gross option payoff across the displayed expiry prices.'},
        h('rect',{x:0,y:0,width:1000,height:y(0),className:'gain-field'}),h('rect',{x:0,y:y(0),width:1000,height:180-y(0),className:'loss-field'}),
        h('line',{x1:0,x2:1000,y1:y(0),y2:y(0),className:'cursor-line'}),
        h('polyline',{points:rows.map(r=>x(r.spot)+','+y(r.pnl)).join(' '),className:'series-line'}))),
      h('div',{className:'series-dates'},h('span',null,'Spot ₹'+fmt(start)),h('span',null,'₹'+fmt(end))),
      h('small',null,'The dashed line marks zero profit. The table gives exact scenario values.'));
  }
  const api={windowRows,extent,PriceHistory,Payoff,rangeStart,periods};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.DeskCharts=api;
})(globalThis);
