'use strict';
(function(scope){
 function metrics(rows){
  const p=rows.map(r=>r.close).filter(x=>Number.isFinite(x)&&x>0);
  const mean=n=>p.length>=n?p.slice(-n).reduce((a,b)=>a+b)/n:null;
  let gain=0,loss=0,rsi=null;
  if(p.length>=15){
   for(let i=1;i<p.length;i++){
    const diff=p[i]-p[i-1],g=Math.max(0,diff),l=Math.max(0,-diff);
    if(i<=14){gain+=g/14;loss+=l/14;}else{gain=(gain*13+g)/14;loss=(loss*13+l)/14;}
   }
   rsi=gain===loss&&gain===0?50:loss===0?100:100-100/(1+gain/loss);
  }
  return {last:p.at(-1),sma20:mean(20),sma50:mean(50),rsi,change:p.length>1?(p.at(-1)/p.at(-2)-1)*100:null};
 }
 function position(capital,risk,entry,stop){
  if(![capital,risk,entry,stop].every(x=>Number.isFinite(x)&&x>0)||risk>100||stop>=entry)return null;
  const budget=capital*risk/100,unitRisk=entry-stop,qty=Math.min(Math.floor(budget/unitRisk),Math.floor(capital/entry));
  return {qty,budget,risk:qty*unitRisk,cost:qty*entry};
 }
 function expiry(legs,spot,lot){
  if(!Number.isFinite(spot)||spot<=0||!Number.isSafeInteger(lot)||lot<=0||!legs.length||legs.length>4)return null;
  if(legs.some(l=>!['call','put'].includes(l.type)||!['buy','sell'].includes(l.side)||!Number.isFinite(l.strike)||l.strike<=0||!Number.isFinite(l.premium)||l.premium<0||!Number.isSafeInteger(l.qty)||l.qty<1))return null;
  function payoff(s){return legs.reduce((sum,l)=>sum+(l.side==='buy'?1:-1)*l.qty*lot*(Math.max(0,l.type==='call'?s-l.strike:l.strike-s)-l.premium),0);}
  const knots=[...new Set([0,...legs.map(l=>l.strike)])].sort((a,b)=>a-b),slope=legs.reduce((sum,l)=>sum+(l.type==='call'?(l.side==='buy'?1:-1)*l.qty*lot:0),0);
  const levels=knots.map(payoff),roots=[];
  for(let i=0;i<knots.length;i++){
   if(Math.abs(levels[i])<1e-8)roots.push(knots[i]);
   if(i&&levels[i]*levels[i-1]<0)roots.push(knots[i-1]-levels[i-1]*(knots[i]-knots[i-1])/(levels[i]-levels[i-1]));
  }
  if(slope){const root=knots.at(-1)-levels.at(-1)/slope;if(root>knots.at(-1))roots.push(root);}
  const best=slope>0?Infinity:Math.max(...levels),worst=slope<0?-Infinity:Math.min(...levels);
  const lower=spot*.8,upper=spot*1.2;
  const chart=[...new Set([lower,upper,...knots.filter(v=>v>lower&&v<upper),...roots.filter(v=>v>lower&&v<upper)])].sort((a,b)=>a-b).map(s=>({spot:s,pnl:payoff(s)}));
  return {chart,levels:[...new Set([0.8,0.9,0.95,1,1.05,1.1,1.2].map(x=>Math.round(spot*x*100)/100))].map(s=>({spot:s,pnl:payoff(s)})),roots:[...new Set(roots)].sort((a,b)=>a-b),flatZero:levels.some((v,i)=>Math.abs(v)<1e-8&&(i===levels.length-1?slope===0:Math.abs(levels[i+1])<1e-8)),best,worst};
 }
 const api={metrics,position,expiry};if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.DeskMath=api;
})(globalThis);
