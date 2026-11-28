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
  function PriceHistory({rows,fund}){
    const {createElement:h,useState}=scope.React;
    const [days,setDays]=useState(0),[picked,setPicked]=useState(null);
    const data=windowRows(rows,days);
    if(rows.length<2)return h('p',{className:'muted'},data.length?'Only one dated observation is available for this range.':'No dated observations available.');
    const {low,high}=extent(data.map(row=>row.close));
    const start=Date.parse(data[0].date),end=Date.parse(data.at(-1).date);
    const x=i=>1000*(Date.parse(data[i].date)-start)/(end-start||1),y=v=>12+(high-v)*156/(high-low);
    const active=Math.min(picked??data.length-1,data.length-1),point=data[active];
    const format=v=>v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:fund?4:2});
    const paths=data.map((r,i)=>x(i).toFixed(2)+','+y(r.close).toFixed(2)).join(' ');
    const delta=(data.at(-1).close/data[0].close-1)*100;
    function pointAt(e){
      const bounds=e.currentTarget.getBoundingClientRect();
      const t=start+Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width))*(end-start);
      let nearest=0;for(let i=1;i<data.length;i++)if(Math.abs(Date.parse(data[i].date)-t)<Math.abs(Date.parse(data[nearest].date)-t))nearest=i;
      setPicked(nearest);
    }
    return h('figure',{className:'series'},h('figcaption',null,h('strong',null,fund?'NAV history':'Daily closing price'),
      h('span',{className:delta>=0?'positive':'negative'},(delta>0?'+':'')+delta.toFixed(2)+'% in view')),
      h('div',{className:'series-controls','aria-label':'Chart period'},[[30,'1 month'],[90,'3 months'],[0,'All data']].map(([value,label])=>h('button',{type:'button',key:value,'aria-pressed':days===value,onClick:()=>{setDays(value);setPicked(null);}},label))),
      h('div',{className:'series-detail'},h('strong',null,'₹'+format(point.close)),h('span',null,point.date)),
      h('div',{className:'series-grid'},h('div',{className:'series-axis'},h('span',null,format(high)),h('span',null,format((low+high)/2)),h('span',null,format(low))),
        h('svg',{viewBox:'0 0 1000 180',preserveAspectRatio:'none',role:'img','aria-label':(fund?'NAV':'Closing price')+' in rupees from '+data[0].date+' to '+data.at(-1).date,onPointerMove:pointAt,onPointerDown:pointAt},
          ...[12,90,168].map(v=>h('line',{key:v,x1:0,x2:1000,y1:v,y2:v,className:'grid-line'})),
          h('polygon',{points:'0,180 '+paths+' 1000,180'}),h('polyline',{points:paths,className:'series-line'}),
          h('line',{x1:x(active),x2:x(active),y1:0,y2:180,className:'cursor-line'}))),
      h('div',{className:'series-dates'},h('span',null,data[0].date),h('span',null,data.at(-1).date)),
      h('label',{className:'series-slider'},'Inspect a date',h('input',{type:'range',min:0,max:data.length-1,step:1,value:active,'aria-valuetext':point.date+', '+format(point.close)+' rupees',onChange:e=>setPicked(Number(e.target.value))})));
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
  const api={windowRows,extent,PriceHistory,Payoff};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.DeskCharts=api;
})(globalThis);
