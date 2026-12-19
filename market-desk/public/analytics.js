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
 function normPdf(x){
  return Math.exp(-0.5*x*x)/Math.sqrt(2*Math.PI);
 }
 function normCdf(x){
  if(!Number.isFinite(x))return x<0?0:1;
  if(x<-10)return 0;
  if(x>10)return 1;
  const sign=x<0?-1:1,ax=Math.abs(x);
  const t=1/(1+0.2316419*ax);
  const poly=((((1.330274429*t-1.821255978)*t+1.781477937)*t-0.356563782)*t+0.319381530)*t;
  const cdf=1-normPdf(ax)*poly;
  return sign<0?1-cdf:cdf;
 }
 function bsGreeks({type,spot,strike,years,rate=0.07,dividend=0,vol=0.2}){
  if(!Number.isFinite(spot)||spot<=0||!Number.isFinite(strike)||strike<=0)return null;
  if(type==='stock')return {price:spot,delta:1,gamma:0,theta:0,vega:0,rho:0};
  if(type!=='call'&&type!=='put')return null;
  const T=Math.max(0,Number(years)||0),r=Number.isFinite(rate)?rate:0.07,q=Number.isFinite(dividend)?dividend:0,sigma=Math.max(0,Number(vol)||0);
  if(T<=1e-8||sigma<=1e-8){
   const dfS=spot*Math.exp(-q*T),dfK=strike*Math.exp(-r*T);
   const intrinsic=type==='call'?Math.max(0,dfS-dfK):Math.max(0,dfK-dfS);
   const itm=type==='call'?(dfS>dfK?1:0):(dfK>dfS?-1:0);
   return {price:intrinsic,delta:itm*Math.exp(-q*T),gamma:0,theta:0,vega:0,rho:0};
  }
  const sqrtT=Math.sqrt(T),vs=sigma*sqrtT,dfQ=Math.exp(-q*T),dfR=Math.exp(-r*T);
  const d1=(Math.log(spot/strike)+(r-q+0.5*sigma*sigma)*T)/vs,d2=d1-vs;
  const nd1=normCdf(d1),nd2=normCdf(d2),pdf=normPdf(d1);
  const price=type==='call'?(spot*dfQ*nd1-strike*dfR*nd2):(strike*dfR*normCdf(-d2)-spot*dfQ*normCdf(-d1));
  const delta=type==='call'?dfQ*nd1:dfQ*(nd1-1);
  const gamma=(dfQ*pdf)/(spot*vs);
  const thetaAnnual=type==='call'
   ?(-spot*dfQ*pdf*sigma/(2*sqrtT)-r*strike*dfR*nd2+q*spot*dfQ*nd1)
   :(-spot*dfQ*pdf*sigma/(2*sqrtT)+r*strike*dfR*normCdf(-d2)-q*spot*dfQ*normCdf(-d1));
  const vega=spot*dfQ*pdf*sqrtT/100;
  const rho=(type==='call'?strike*T*dfR*nd2:-strike*T*dfR*normCdf(-d2))/100;
  return {price,delta,gamma,theta:thetaAnnual/365,vega,rho};
 }
 function impliedVol({type,spot,strike,years,rate=0.07,dividend=0,price}){
  if((type!=='call'&&type!=='put')||![spot,strike,years,price].every(Number.isFinite)||spot<=0||strike<=0||years<=0||price<=0)return null;
  const dfS=spot*Math.exp(-(dividend||0)*years),dfK=strike*Math.exp(-(rate||0)*years);
  const floor=type==='call'?Math.max(0,dfS-dfK):Math.max(0,dfK-dfS);
  const cap=type==='call'?dfS:dfK;
  if(price<=floor+1e-6||price>=cap-1e-6)return null;
  let lo=1e-4,hi=5.0;
  let sigma=Math.min(Math.max(Math.sqrt(2*Math.PI/years)*(price/spot),0.05),1.5);
  for(let i=0;i<40;i++){
   const g=bsGreeks({type,spot,strike,years,rate,dividend,vol:sigma});
   if(!g)return null;
   const diff=g.price-price;
   if(Math.abs(diff)<1e-6)return sigma;
   if(diff>0)hi=sigma;else lo=sigma;
   const vegaRaw=g.vega*100;
   const next=vegaRaw>1e-5?sigma-diff/vegaRaw:(lo+hi)/2;
   sigma=(next>lo&&next<hi)?next:(lo+hi)/2;
  }
  return sigma;
 }
 function legPayoffAt(l,s){
  const sign=l.side==='buy'?1:-1;
  if(l.type==='stock')return sign*l.qty*(s-l.strike-(l.premium||0)*0);
  return sign*l.qty*(Math.max(0,l.type==='call'?s-l.strike:l.strike-s)-l.premium);
 }
 function expiry(legs,spot,lot){
  if(!Number.isFinite(spot)||spot<=0||!Number.isSafeInteger(lot)||lot<=0||!Array.isArray(legs)||!legs.length||legs.length>8)return null;
  if(legs.some(l=>!['call','put','stock'].includes(l.type)||!['buy','sell'].includes(l.side)||!Number.isFinite(l.strike)||l.strike<=0||!Number.isFinite(l.premium)||l.premium<0||!Number.isSafeInteger(l.qty)||l.qty<1))return null;
  function payoff(s){return legs.reduce((sum,l)=>sum+lot*legPayoffAt(l,s),0);}
  const knots=[...new Set([0,...legs.map(l=>l.strike)])].sort((a,b)=>a-b);
  const slope=legs.reduce((sum,l)=>sum+(l.type==='call'||l.type==='stock'?(l.side==='buy'?1:-1)*l.qty*lot:0),0);
  const levels=knots.map(payoff),roots=[];
  for(let i=0;i<knots.length;i++){
   if(Math.abs(levels[i])<1e-8)roots.push(knots[i]);
   if(i&&levels[i]*levels[i-1]<0)roots.push(knots[i-1]-levels[i-1]*(knots[i]-knots[i-1])/(levels[i]-levels[i-1]));
  }
  if(slope){const root=knots.at(-1)-levels.at(-1)/slope;if(root>knots.at(-1))roots.push(root);}
  const best=slope>0?Infinity:Math.max(...levels),worst=slope<0?-Infinity:Math.min(...levels);
  const strikes=legs.map(l=>l.strike);
  const lower=Math.max(0,Math.min(spot*0.8,Math.min(...strikes)*0.92));
  const upper=Math.max(spot*1.2,Math.max(...strikes)*1.08);
  const chart=[...new Set([lower,upper,...knots.filter(v=>v>lower&&v<upper),...roots.filter(v=>v>lower&&v<upper)])].sort((a,b)=>a-b).map(s=>({spot:s,pnl:payoff(s)}));
  const samplePoints=[...new Set([0.8,0.9,0.95,1,1.05,1.1,1.2].map(x=>Math.round(spot*x*100)/100))].map(s=>({spot:s,pnl:payoff(s)}));
  return {chart,levels:samplePoints,roots:[...new Set(roots)].sort((a,b)=>a-b),flatZero:levels.some((v,i)=>Math.abs(v)<1e-8&&(i===levels.length-1?slope===0:Math.abs(levels[i+1])<1e-8)),best,worst};
 }
 function inferStrikeStep(strikes,spot){
  const uniq=[...new Set((strikes||[]).filter(x=>Number.isFinite(x)&&x>0))].sort((a,b)=>a-b);
  if(uniq.length>=2){
   let best=Infinity;
   for(let i=1;i<uniq.length;i++){
    const d=uniq[i]-uniq[i-1];
    if(d>0&&d<best)best=d;
   }
   if(Number.isFinite(best))return best;
  }
  if(!Number.isFinite(spot)||spot<=0)return 50;
  return spot<250?5:spot<1000?10:spot<3000?50:spot<10000?100:50;
 }
 function snapStrike(target,available,step){
  if(available?.length)return available.reduce((best,v)=>Math.abs(v-target)<Math.abs(best-target)?v:best,available[0]);
  return Math.max(step,Math.round(target/step)*step);
 }
 function strategyPreset(id,{spot,step,dte=15,iv=0.2,rate=0.07,chainContracts=null}){
  const s=Number.isFinite(spot)&&spot>0?spot:25000;
  const kStep=Number.isFinite(step)&&step>0?step:inferStrikeStep((chainContracts||[]).map(c=>c.strike),s);
  const T=Math.max(0.5/365,(Number(dte)||15)/365);
  const list=Array.isArray(chainContracts)?chainContracts:[];
  const strikes=[...new Set(list.map(c=>c.strike))];
  const atm=snapStrike(s,strikes,kStep);
  const templates={
   long_call:[['call','buy',0,1]],
   long_put:[['put','buy',0,1]],
   bull_call_spread:[['call','buy',0,1],['call','sell',2,1]],
   bear_put_spread:[['put','buy',0,1],['put','sell',-2,1]],
   bull_put_spread:[['put','sell',0,1],['put','buy',-2,1]],
   bear_call_spread:[['call','sell',0,1],['call','buy',2,1]],
   long_straddle:[['call','buy',0,1],['put','buy',0,1]],
   short_straddle:[['call','sell',0,1],['put','sell',0,1]],
   long_strangle:[['call','buy',2,1],['put','buy',-2,1]],
   short_strangle:[['call','sell',2,1],['put','sell',-2,1]],
   iron_condor:[['put','buy',-4,1],['put','sell',-2,1],['call','sell',2,1],['call','buy',4,1]],
   iron_butterfly:[['put','buy',-2,1],['put','sell',0,1],['call','sell',0,1],['call','buy',2,1]],
   call_butterfly:[['call','buy',-2,1],['call','sell',0,2],['call','buy',2,1]],
   collar:[['stock','buy',0,1],['put','buy',-2,1],['call','sell',2,1]],
   call_ratio_1x2:[['call','buy',0,1],['call','sell',2,2]]
  };
  const spec=templates[id]||templates.bull_call_spread;
  return spec.map(([type,side,offset,qty])=>{
   if(type==='stock'){
    return {type:'stock',side,strike:Math.round(s*100)/100,premium:0,qty,active:true,priceSource:'spot'};
   }
   const target=Math.max(kStep,atm+offset*kStep);
   const sideCode=type==='call'?'CE':'PE';
   const sideStrikes=list.filter(c=>c.side===sideCode).map(c=>c.strike);
   const strike=snapStrike(target,sideStrikes.length?sideStrikes:strikes,kStep);
   const match=list.find(c=>c.side===sideCode&&c.strike===strike);
   if(match&&Number.isFinite(match.close)){
    const solved=impliedVol({type,spot:s,strike,years:T,rate,price:match.close});
    return {type,side,strike,premium:match.close,qty,active:true,iv:solved||iv,priceSource:'close'};
   }
   const theo=bsGreeks({type,spot:s,strike,years:T,rate,vol:iv})?.price??0;
   return {type,side,strike,premium:Math.round(theo*100)/100,qty,active:true,iv,priceSource:'theo'};
  });
 }
 function nseCharges(legs,spot,lot,{brokeragePerOrder=20,mode='squareoff'}={}){
  const active=(legs||[]).filter(l=>l&&l.active!==false);
  if(!active.length||!Number.isFinite(spot)||spot<=0||!Number.isSafeInteger(lot)||lot<=0){
   return {total:0,brokerage:0,stt:0,exchange:0,sebiIpft:0,stamp:0,gst:0};
  }
  const rounds=mode==='squareoff'?2:1;
  let brokerage=0,stt=0,exchange=0,sebiIpft=0,stamp=0;
  for(const l of active){
   const qty=l.qty*lot;
   const optVal=(l.type==='stock'?l.strike:l.premium)*qty;
   const turn=optVal*rounds;
   brokerage+=brokeragePerOrder*rounds;
   if(l.type==='stock'){
    if(mode==='squareoff')stt+=l.strike*qty*0.00025;
    else if(l.side==='sell')stt+=l.strike*qty*0.001;
    exchange+=turn*0.0000307;
    sebiIpft+=turn*0.000001;
    stamp+=l.side==='buy'?optVal*0.00015:0;
   }else{
    if(l.side==='sell')stt+=optVal*0.001;
    else if(mode==='expiry'){
     const itm=l.type==='call'?Math.max(0,spot-l.strike):Math.max(0,l.strike-spot);
     if(itm>0)stt+=(l.strike*qty)*0.00125;
    }
    exchange+=turn*0.0003503;
    sebiIpft+=turn*0.000006;
    if(l.side==='buy')stamp+=optVal*0.00003;
   }
  }
  const gst=0.18*(brokerage+exchange+sebiIpft);
  const r2=n=>Math.round(n*100)/100;
  const total=r2(brokerage+stt+exchange+sebiIpft+stamp+gst);
  return {total,brokerage:r2(brokerage),stt:r2(stt),exchange:r2(exchange),sebiIpft:r2(sebiIpft),stamp:r2(stamp),gst:r2(gst)};
 }
 function estimateMargin(legs,spot,lot,iv=0.2,dte=15,customMargin=null,netCredit=0,maxLoss=0){
  if(Number.isFinite(customMargin)&&customMargin>0)return {capital:customMargin,kind:'custom'};
  const active=(legs||[]).filter(l=>l&&l.active!==false);
  const shortLegs=active.filter(l=>l.side==='sell');
  const stockLong=active.filter(l=>l.type==='stock'&&l.side==='buy').reduce((s,l)=>s+l.qty*l.strike*lot,0);
  if(!shortLegs.length){
   return {capital:Math.max(0,-netCredit)+stockLong,kind:'debit'};
  }
  const netCallQty=active.filter(l=>l.type==='call'||l.type==='stock').reduce((s,l)=>s+(l.side==='buy'?l.qty:-l.qty),0);
  const netPutQty=active.filter(l=>l.type==='put').reduce((s,l)=>s+(l.side==='buy'?l.qty:-l.qty),0);
  const hedged=netCallQty>=0&&netPutQty>=0&&Number.isFinite(maxLoss)&&maxLoss<Infinity;
  const shortNotional=shortLegs.reduce((s,l)=>s+l.qty*lot*l.strike,0);
  if(hedged){
   return {capital:Math.max(Math.max(0,maxLoss),0.03*shortNotional)+stockLong,kind:'hedged-span'};
  }
  const uncovered=Math.max(0,-netCallQty)+Math.max(0,-netPutQty)+active.filter(l=>l.side==='sell').reduce((s,l)=>s+l.qty,0)*0.25;
  const spanPct=Math.max(0.175,3.5*Math.max(0.1,iv)*Math.sqrt(Math.max(1,dte)/365)+0.03);
  const cap=Math.max(0,uncovered*lot*spot*spanPct-Math.max(0,netCredit))+stockLong;
  return {capital:Math.round(cap),kind:'naked-span-approx'};
 }
 function probabilityOfProfit(legs,spot,lot,years,vol,rate=0.07,dividend=0,offset=0){
  const base=expiry(legs,spot,lot);
  if(!base)return null;
  const T=Math.max(1/365,Number(years)||1/365),sigma=Math.max(0.01,Number(vol)||0.2),r=Number.isFinite(rate)?rate:0.07,q=Number.isFinite(dividend)?dividend:0;
  const vs=sigma*Math.sqrt(T),drift=(r-q-0.5*sigma*sigma)*T;
  const cdfSpotAbove=k=>k<=0?1:!Number.isFinite(k)?0:normCdf((Math.log(spot/k)+drift)/vs);
  const payoff=s=>legs.reduce((sum,l)=>sum+lot*legPayoffAt(l,s),0)-offset;
  // Recompute roots when net offset is applied
  const knots=[...new Set([0,...legs.map(l=>l.strike)])].sort((a,b)=>a-b);
  const slope=legs.reduce((sum,l)=>sum+(l.type==='call'||l.type==='stock'?(l.side==='buy'?1:-1)*l.qty*lot:0),0);
  const levels=knots.map(payoff),roots=[];
  for(let i=0;i<knots.length;i++){
   if(Math.abs(levels[i])<1e-8)roots.push(knots[i]);
   if(i&&levels[i]*levels[i-1]<0)roots.push(knots[i-1]-levels[i-1]*(knots[i]-knots[i-1])/(levels[i]-levels[i-1]));
  }
  if(slope){const root=knots.at(-1)-levels.at(-1)/slope;if(root>knots.at(-1))roots.push(root);}
  const bounds=[0,...[...new Set(roots.filter(x=>x>0))].sort((a,b)=>a-b),Infinity];
  let pop=0;
  for(let i=0;i<bounds.length-1;i++){
   const a=bounds[i],b=bounds[i+1];
   const probe=b===Infinity?(a===0?spot:a*1.15):(a+b)/2;
   if(payoff(probe)>0)pop+=Math.max(0,cdfSpotAbove(a)-cdfSpotAbove(b));
  }
  const expectedRange={
   sigma1:[spot*Math.exp(drift-vs),spot*Math.exp(drift+vs)],
   sigma2:[spot*Math.exp(drift-2*vs),spot*Math.exp(drift+2*vs)]
  };
  return {pop:Math.min(1,Math.max(0,pop)),expectedRange,roots:[...new Set(roots)].sort((a,b)=>a-b),best:slope>0?Infinity:Math.max(...levels),worst:slope<0?-Infinity:Math.min(...levels)};
 }
 function expectedValue(legs,spot,lot,years,vol,rate=0.07,dividend=0,offset=0){
  const base=expiry(legs,spot,lot);
  if(!base)return null;
  const T=Math.max(0.25/365,Number(years)||1/365),sigma=Math.max(0.01,Number(vol)||0.2);
  const r=Number.isFinite(rate)?rate:0.07,q=Number.isFinite(dividend)?dividend:0;
  const vs=sigma*Math.sqrt(T),drift=(r-q-0.5*sigma*sigma)*T;
  const payoff=s=>legs.reduce((sum,l)=>sum+lot*legPayoffAt(l,s),0)-offset;
  const N=240,lo=0.002,hi=0.998;
  let ev=0,tailSum=0;
  const pnls=[];
  const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.3577518672690,-30.66479806614716,2.506628277459239];
  const b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572];
  const c=[-0.007784894002430293,-0.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783];
  const d=[0.007784695709041462,0.3224671290700398,2.445134137142996,3.754408661907416];
  const plow=0.02425,phigh=1-plow;
  for(let i=0;i<N;i++){
   const p=lo+(hi-lo)*(i+0.5)/N;
   let z;
   if(p<plow){const qv=Math.sqrt(-2*Math.log(p));z=(((((c[0]*qv+c[1])*qv+c[2])*qv+c[3])*qv+c[4])*qv+c[5])/((((d[0]*qv+d[1])*qv+d[2])*qv+d[3])*qv+1);}
   else if(p>phigh){const qv=Math.sqrt(-2*Math.log(1-p));z=-(((((c[0]*qv+c[1])*qv+c[2])*qv+c[3])*qv+c[4])*qv+c[5])/((((d[0]*qv+d[1])*qv+d[2])*qv+d[3])*qv+1);}
   else{const qv=p-0.5,rv=qv*qv;z=(((((a[0]*rv+a[1])*rv+a[2])*rv+a[3])*rv+a[4])*rv+a[5])*qv/(((((b[0]*rv+b[1])*rv+b[2])*rv+b[3])*rv+b[4])*rv+1);}
   const sT=spot*Math.exp(drift+vs*z);
   const pnl=payoff(sT);
   ev+=pnl;
   pnls.push(pnl);
  }
  ev/=N;
  pnls.sort((x,y)=>x-y);
  const k=Math.max(1,Math.floor(N*0.05));
  for(let i=0;i<k;i++)tailSum+=pnls[i];
  return {ev,cvar5:tailSum/k};
 }
 function analyzeChain(contracts,spot,selectedExpiry,rate=0.07,asOf){
  const list=(contracts||[]).filter(c=>c&&c.expiry===selectedExpiry);
  if(!list.length)return null;
  const byStrike=new Map();
  let ceOiSum=0,peOiSum=0,ceTrades=0,peTrades=0,maxCallOi=-1,maxPutOi=-1,maxCallOiStrike=null,maxPutOiStrike=null;
  const baseDay=asOf&&/^\d{4}-\d{2}-\d{2}$/.test(asOf)?Date.parse(asOf):Date.now();
  const dte=Math.max(0,Math.round((Date.parse(selectedExpiry)-baseDay)/86400000));
  const years=Math.max(0.25/365,dte/365);
  for(const c of list){
   if(!byStrike.has(c.strike))byStrike.set(c.strike,{strike:c.strike,lot:c.lot,ce:null,pe:null});
   const row=byStrike.get(c.strike);
   const type=c.side==='CE'?'call':'put';
   const iv=Number.isFinite(spot)&&spot>0&&Number.isFinite(c.close)?impliedVol({type,spot,strike:c.strike,years,rate,price:c.close}):null;
   const g=Number.isFinite(spot)&&spot>0&&iv?bsGreeks({type,spot,strike:c.strike,years,rate,vol:iv}):null;
   const enriched={...c,iv,delta:g?.delta??null};
   if(c.side==='CE'){
    row.ce=enriched;
    if(Number.isFinite(c.interest)){ceOiSum+=c.interest;if(c.interest>maxCallOi){maxCallOi=c.interest;maxCallOiStrike=c.strike;}}
    if(Number.isFinite(c.trades))ceTrades+=c.trades;
   }else if(c.side==='PE'){
    row.pe=enriched;
    if(Number.isFinite(c.interest)){peOiSum+=c.interest;if(c.interest>maxPutOi){maxPutOi=c.interest;maxPutOiStrike=c.strike;}}
    if(Number.isFinite(c.trades))peTrades+=c.trades;
   }
  }
  const rows=[...byStrike.values()].sort((a,b)=>a.strike-b.strike);
  const strikes=rows.map(r=>r.strike);
  const step=inferStrikeStep(strikes,spot);
  const atmStrike=Number.isFinite(spot)?strikes.reduce((best,k)=>Math.abs(k-spot)<Math.abs(best-spot)?k:best,strikes[0]):strikes[Math.floor(strikes.length/2)];
  const atmRow=byStrike.get(atmStrike);
  const atmStraddle=atmRow?.ce?.close!=null&&atmRow?.pe?.close!=null?atmRow.ce.close+atmRow.pe.close:null;
  const atmIvs=[atmRow?.ce?.iv,atmRow?.pe?.iv].filter(Number.isFinite);
  const atmIv=atmIvs.length?atmIvs.reduce((a,b)=>a+b)/atmIvs.length:null;
  let maxPain=null,bestPain=Infinity;
  if(ceOiSum+peOiSum>0){
   for(const k of strikes){
    let pain=0;
    for(const r of rows){
     if(r.ce?.interest)pain+=r.ce.interest*Math.max(0,k-r.strike);
     if(r.pe?.interest)pain+=r.pe.interest*Math.max(0,r.strike-k);
    }
    if(pain<bestPain||(pain===bestPain&&Number.isFinite(spot)&&Math.abs(k-spot)<Math.abs(maxPain-spot))){bestPain=pain;maxPain=k;}
   }
  }
  return {
   expiry:selectedExpiry,dte,lot:rows[0].lot,step,rows,atmStrike,atmStraddle,
   atmStraddlePct:atmStraddle!=null&&spot>0?(atmStraddle/spot)*100:null,
   atmIv,oiPcr:ceOiSum>0?peOiSum/ceOiSum:null,tradesPcr:ceTrades>0?peTrades/ceTrades:null,
   maxCallOiStrike:maxCallOi>0?maxCallOiStrike:null,maxPutOiStrike:maxPutOi>0?maxPutOiStrike:null,
   maxCallOi:Math.max(0,maxCallOi),maxPutOi:Math.max(0,maxPutOi),maxPain
  };
 }
 function simulateStrategy(legs,params){
  const active=(legs||[]).filter(l=>l&&l.active!==false);
  const spot=Number(params?.spot),lot=Number(params?.lot),dte=Math.max(0,Number(params?.dte??15)),iv=Math.max(0.01,Number(params?.iv??0.2)),rate=Number.isFinite(params?.rate)?params.rate:0.07,dividend=Number.isFinite(params?.dividend)?Math.max(0,params.dividend):0;
  const base=expiry(active,spot,lot);
  if(!base)return null;
  const spotShock=Number(params?.spotShockPct||0),ivShock=Number(params?.ivShockPts||0),elapsed=Math.max(0,Math.min(dte,Number(params?.daysElapsed||0)));
  const shockedSpot=Math.max(0.01,spot*(1+spotShock/100)),remYears=Math.max(0,(dte-elapsed)/365),fullYears=Math.max(1/365,dte/365),halfYears=Math.max(0,(dte/2)/365);
  const netCashflow=active.reduce((sum,l)=>sum+(l.type==='stock'?0:(l.side==='sell'?1:-1)*l.qty*lot*l.premium),0);
  const charges=nseCharges(active,spot,lot,params?.chargeConfig);
  const chargeOffset=params?.netOfCharges?charges.total:0;
  const popInfo=probabilityOfProfit(active,spot,lot,fullYears,iv,rate,dividend,chargeOffset);
  const evInfo=expectedValue(active,spot,lot,fullYears,iv,rate,dividend,chargeOffset);
  const maxProfit=popInfo.best,maxLoss=popInfo.worst===-Infinity?Infinity:Math.max(0,-popInfo.worst);
  const marginBase=estimateMargin(active,spot,lot,iv,dte,params?.customMargin,netCashflow,maxLoss);
  const roiPct=marginBase.capital>0&&Number.isFinite(maxProfit)?(maxProfit/marginBase.capital)*100:null;
  const annualizedRoiPct=roiPct!=null&&dte>0?roiPct*(365/dte):null;

  const evalState=(s,y,ivShift)=>{
   let pnl=0,delta=0,gamma=0,theta=0,vega=0,rho=0;
   for(const l of active){
    const sign=(l.side==='buy'?1:-1)*l.qty*lot;
    const legIv=Math.max(0.005,(Number.isFinite(l.iv)?l.iv:iv)+ivShift);
    const g=bsGreeks({type:l.type,spot:s,strike:l.strike,years:y,rate,dividend,vol:legIv});
    const entry=l.type==='stock'?l.strike:l.premium;
    pnl+=sign*(g.price-entry);
    delta+=sign*g.delta;gamma+=sign*g.gamma;theta+=sign*g.theta;vega+=sign*g.vega;rho+=sign*g.rho;
   }
   return {pnl:pnl-chargeOffset,delta,gamma,theta,vega,rho};
  };
  const perLeg=active.map(l=>{
   const legIv=Number.isFinite(l.iv)?l.iv:iv;
   const g=bsGreeks({type:l.type,spot,strike:l.strike,years:fullYears,rate,dividend,vol:legIv});
   const sign=(l.side==='buy'?1:-1)*l.qty*lot;
   return {delta:g.delta*sign,gamma:g.gamma*sign,theta:g.theta*sign,vega:g.vega*sign,rho:g.rho*sign,iv:legIv};
  });
  const greeks=evalState(spot,fullYears,0);
  const shocked=evalState(shockedSpot,remYears,ivShock/100);
  const start=base.chart[0].spot,end=base.chart.at(-1).spot;
  const gridSet=new Set([start,end,spot,shockedSpot,...active.map(l=>l.strike),...popInfo.roots.filter(r=>r>=start&&r<=end)]);
  for(let i=0;i<=72;i++)gridSet.add(start+(end-start)*(i/72));
  const sortedGrid=[...gridSet].filter(s=>s>=start&&s<=end).sort((a,b)=>a-b);
  const curves=sortedGrid.map(s=>{
   const exp=active.reduce((sum,l)=>sum+lot*legPayoffAt(l,s),0)-chargeOffset;
   const t0=evalState(s,remYears,ivShock/100);
   const tHalf=evalState(s,halfYears,ivShock/100);
   return {spot:s,expiryPnl:exp,t0Pnl:t0.pnl,tHalfPnl:tHalf.pnl,delta:t0.delta};
  });
  return {
   netCashflow,charges,netOfCharges:Boolean(params?.netOfCharges),
   best:maxProfit,worst:popInfo.worst,roots:popInfo.roots,flatZero:base.flatZero,
   riskReward:Number.isFinite(maxProfit)&&Number.isFinite(maxLoss)&&maxLoss>0?maxProfit/maxLoss:null,
   margin:{...marginBase,roiPct,annualizedRoiPct},
   pop:popInfo.pop,ev:evInfo?.ev??null,cvar5:evInfo?.cvar5??null,expectedRange:popInfo.expectedRange,
   greeks,perLeg,shockedSpot,shocked,
   levels:base.levels.map(r=>({spot:r.spot,pnl:r.pnl-chargeOffset})),
   curves,chart:curves.map(c=>({spot:c.spot,pnl:c.expiryPnl}))
  };
 }
 function seriesIndicators(rows){
  if(!Array.isArray(rows)||!rows.length)return [];
  let up=0,down=0,sum20=0,sum50=0,sum12=0,sum26=0,ema12=null,ema26=null,macdSignal=null;
  const k12=2/13,k26=2/27,k9=2/10,macdSeed=[];
  return rows.map((bar,i)=>{
   const close=bar.close;
   sum20+=close-(rows[i-20]?.close||0);
   sum50+=close-(rows[i-50]?.close||0);
   const delta=i?close-rows[i-1].close:0;
   const gain=Math.max(0,delta),loss=Math.max(0,-delta);
   up=i<=14?up+gain/14:(13*up+gain)/14;
   down=i<=14?down+loss/14:(13*down+loss)/14;
   const rsi=i<14?null:down===0?(up===0?50:100):100-100/(1+up/down);
   if(i<12)sum12+=close;
   ema12=i===11?sum12/12:i>11?(close-ema12)*k12+ema12:null;
   if(i<26)sum26+=close;
   ema26=i===25?sum26/26:i>25?(close-ema26)*k26+ema26:null;
   const macd=ema12!=null&&ema26!=null?ema12-ema26:null;
   if(macd!=null){
    if(macdSignal==null){
     macdSeed.push(macd);
     if(macdSeed.length===9)macdSignal=macdSeed.reduce((a,b)=>a+b,0)/9;
    }else{
     macdSignal=(macd-macdSignal)*k9+macdSignal;
    }
   }
   const macdHist=macd!=null&&macdSignal!=null?macd-macdSignal:null;
   return {...bar,rsi,sma20:i>=19?sum20/20:null,sma50:i>=49?sum50/50:null,ema12,ema26,macd,macdSignal,macdHist};
  });
 }
 function linearRegression(rows){
  if(!Array.isArray(rows)||rows.length<2)return null;
  const n=rows.length,xMean=(n-1)/2,yMean=rows.reduce((s,b)=>s+b.close,0)/n;
  let xx=0,xy=0,yy=0;
  rows.forEach((b,i)=>{const x=i-xMean,y=b.close-yMean;xx+=x*x;xy+=x*y;yy+=y*y;});
  const slope=xx?xy/xx:0,fit=rows.map((_,i)=>yMean+slope*(i-xMean));
  const deviation=Math.sqrt(rows.reduce((s,b,i)=>s+(b.close-fit[i])**2,0)/n);
  return {slope,fit,deviation,r2:yy?Math.min(1,xy*xy/(xx*yy)):null};
 }
 function supportResistance(rows,maxLevels=4){
  if(!Array.isArray(rows)||rows.length<5)return {supports:[],resistances:[],levels:[]};
  const highs=rows.map(r=>Number.isFinite(r.high)?r.high:r.close);
  const lows=rows.map(r=>Number.isFinite(r.low)?r.low:r.close);
  const hi=Math.max(...highs),lo=Math.min(...lows),span=Math.max(1e-6,hi-lo);
  const tol=Math.max(span*0.038,hi*0.004);
  const win=Math.max(2,Math.min(5,Math.floor(rows.length/15)));
  const pivots=[];
  for(let i=win;i<rows.length-win;i++){
   let isHigh=true,isLow=true;
   for(let j=i-win;j<=i+win;j++){
    if(highs[j]>highs[i])isHigh=false;
    if(lows[j]<lows[i])isLow=false;
    if(!isHigh&&!isLow)break;
   }
   if(Number.isFinite(highs[i])&&isHigh)pivots.push({price:highs[i],index:i,type:'high'});
   if(Number.isFinite(lows[i])&&isLow)pivots.push({price:lows[i],index:i,type:'low'});
  }
  if(!pivots.length){
   const hiIdx=highs.indexOf(hi),loIdx=lows.indexOf(lo);
   if(hiIdx>=0)pivots.push({price:hi,index:hiIdx,type:'high'});
   if(loIdx>=0)pivots.push({price:lo,index:loIdx,type:'low'});
  }
  const clusters=[];
  for(const p of pivots){
   const match=clusters.find(c=>Math.abs(c.price-p.price)<=tol);
   if(match){
    const weight=match.touches+1;
    match.price=(match.price*match.touches+p.price)/weight;
    match.touches=weight;
    match.index=Math.min(match.index,p.index);
    match.lastIndex=Math.max(match.lastIndex,p.index);
   }else{
    clusters.push({price:p.price,touches:1,index:p.index,lastIndex:p.index});
   }
  }
  const lastClose=rows.at(-1).close;
  const ranked=clusters.map(c=>({
   ...c,
   kind:c.price>lastClose?'resistance':'support',
   score:c.touches*2+c.lastIndex/rows.length-Math.abs(c.price-lastClose)/span*0.5
  })).sort((a,b)=>b.score-a.score);
  const perSide=Math.max(1,Math.floor(maxLevels/2));
  const resistances=ranked.filter(l=>l.kind==='resistance').slice(0,perSide).sort((a,b)=>a.price-b.price);
  const supports=ranked.filter(l=>l.kind==='support').slice(0,perSide).sort((a,b)=>b.price-a.price);
  return {supports,resistances,levels:[...resistances,...supports]};
 }
 function trendline(rows,anchors){
  if(!Array.isArray(anchors)||anchors.length!==2||!anchors.every(Boolean))return null;
  const dateOf=a=>typeof a==='string'?a:a.date;
  const d0=dateOf(anchors[0]),d1=dateOf(anchors[1]);
  if(!d0||!d1||d0===d1)return null;
  const pairs=anchors.map((a,pos)=>{
   const d=dateOf(a),idx=rows.findIndex(b=>b.date===d);
   const p=typeof a==='object'&&Number.isFinite(a.price)?a.price:rows[idx]?.close;
   return {idx,p,pos};
  }).sort((x,y)=>x.idx-y.idx);
  if(pairs[0].idx<0)return null;
  const [start,end]=[pairs[0].idx,pairs[1].idx];
  const from=rows[start],to=rows[end];
  const p0=pairs[0].p,p1=pairs[1].p;
  if(!Number.isFinite(p0)||!Number.isFinite(p1))return null;
  const slope=(p1-p0)/(end-start);
  if(typeof anchors[0]==='string'&&typeof anchors[1]==='string')return {start,end,from,to,slope};
  return {start,end,from,to,fromPrice:p0,toPrice:p1,slope};
 }
 function layoutBadges(levels,topPctFn){
  if(!Array.isArray(levels)||!levels.length)return [];
  const placed=[],items=levels.map(l=>({lvl:l,top:Math.max(6,Math.min(93,topPctFn(l)))})).sort((a,b)=>a.top-b.top);
  let lastLeft=-20,lastRight=-20;
  for(const item of items){
   if(item.top-lastLeft>=9.5){lastLeft=item.top;placed.push({lvl:item.lvl,style:{top:item.top+'%',left:'6px',right:'auto'}});}
   else if(item.top-lastRight>=9.5){lastRight=item.top;placed.push({lvl:item.lvl,style:{top:item.top+'%',left:'auto',right:'6px'}});}
   else{const pushed=Math.min(93,lastLeft+9.5);lastLeft=pushed;placed.push({lvl:item.lvl,style:{top:pushed+'%',left:'6px',right:'auto'}});}
  }
  return placed;
 }
 function taxProgressive(base,gain,brackets){
  if(!Number.isFinite(gain)||gain<=0)return 0;
  let rem=gain,cursor=Math.max(0,base),tax=0;
  for(const [cap,rate] of brackets){
   if(rem<=0)break;
   if(cursor>=cap)continue;
   const chunk=Math.min(rem,cap-cursor);
   tax+=chunk*rate;
   cursor+=chunk;
   rem-=chunk;
  }
  return tax;
 }
 function calculateTax(params={}){
  const residency=params.residency==='us_citizen'?'us_citizen':params.residency==='india_resident_us'?'india_resident_us':'india_domestic';
  if(residency==='india_domestic'){
   const buyInr=Math.max(0,Number(params.buyInr)||0);
   const sellInr=Math.max(0,Number(params.sellInr)||0);
   const dividendsInr=Math.max(0,Number(params.dividendsInr)||0);
   const holdingMonths=Math.max(0,Math.round(Number(params.holdingMonths)||0));
   const assetType=params.assetType==='debt_other'?'debt_other':'equity_mf';
   const slabPct=Math.max(0,Math.min(45,Number(params.indiaSlabPct??30)));
   const surchargePct=Math.max(0,Math.min(37,Number(params.surchargePct??0)));
   const cessMult=1.04*(1+surchargePct/100);
   const capitalGainInr=sellInr-buyInr;
   const gainPos=Math.max(0,capitalGainInr);
   const isLongTerm=assetType==='equity_mf'&&holdingMonths>12;
   const exemptionAvail=isLongTerm?Math.max(0,125000-Math.max(0,Number(params.priorLtcgUsedInr)||0)):0;
   const ltcgExemptionUsedInr=isLongTerm?Math.min(gainPos,exemptionAvail):0;
   const taxableGainInr=Math.max(0,gainPos-ltcgExemptionUsedInr);
   const baseRate=assetType==='debt_other'?(slabPct/100):(isLongTerm?0.125:0.20);
   const cgTaxInr=taxableGainInr*baseRate*cessMult;
   const divTaxInr=dividendsInr*(slabPct/100)*cessMult;
   const totalFinalTaxInr=cgTaxInr+divTaxInr;
   const grossProfitInr=capitalGainInr+dividendsInr;
   const netProfitInr=grossProfitInr-totalFinalTaxInr;
   const regimeLabel=assetType==='debt_other'
    ?'India Debt / Other MF (Slab + Cess)'
    :(isLongTerm?'India Equity / MF LTCG (>12m · 12.5% above ₹1.25L + Cess)':'India Equity / MF STCG (≤12m · 20% + Cess)');
   return {
    residency,assetType,isLongTerm,holdingThresholdMonths:assetType==='equity_mf'?12:0,regimeLabel,
    buyInr,sellInr,dividendsInr,capitalGainInr,ltcgExemptionUsedInr,taxableGainInr,
    cgTaxInr,divTaxInr,totalFinalTaxInr,
    effectiveTaxRatePct:grossProfitInr>0?(totalFinalTaxInr/grossProfitInr)*100:0,
    netProfitInr,
    notes:[
     assetType==='equity_mf'
      ?'Finance Act 2024: Indian listed equities & equity-oriented MFs held >12m qualify for 12.5% LTCG with ₹1,25,000 annual exemption (Sec 112A); ≤12m gains are taxed at 20% STCG (Sec 111A).'
      :'Debt/hybrid funds (<35% equity) bought on/after 1 Apr 2023 are taxed at your marginal income tax slab + 4% Cess regardless of holding period.',
     dividendsInr>0?'Indian dividends are added to Total Income and taxed at your marginal slab rate + Cess (10% TDS above ₹5,000/₹10,000 per company/AMC).':'Enter dividends received to include marginal-slab dividend tax.'
    ]
   };
  }
  const buyUsd=Math.max(0,Number(params.buyUsd)||0);
  const sellUsd=Math.max(0,Number(params.sellUsd)||0);
  const dividendsUsd=Math.max(0,Number(params.dividendsUsd)||0);
  const holdingMonths=Math.max(0,Math.round(Number(params.holdingMonths)||0));
  const buyFx=Math.max(1,Number(params.buyFx)||83);
  const sellFx=Math.max(1,Number(params.sellFx)||85);
  const capitalGainUsd=sellUsd-buyUsd;
  const gainUsdPos=Math.max(0,capitalGainUsd);

  if(residency==='india_resident_us'){
   const isLongTerm=holdingMonths>24;
   const slabPct=Math.max(0,Math.min(45,Number(params.indiaSlabPct??30)));
   const surchargePct=Math.max(0,Math.min(37,Number(params.surchargePct??0)));
   const cessMult=1.04*(1+surchargePct/100);
   const costInr=buyUsd*buyFx;
   const proceedsInr=sellUsd*sellFx;
   const capitalGainInr=proceedsInr-costInr;
   const fxComponentInr=buyUsd*(sellFx-buyFx);
   const gainInrPos=Math.max(0,capitalGainInr);
   const baseCgRate=isLongTerm?0.125:slabPct/100;
   const cgTaxInr=gainInrPos*baseCgRate*cessMult;
   const w8ben=params.hasW8Ben!==false;
   const usWithholdRate=w8ben?0.25:0.30;
   const divInr=dividendsUsd*sellFx;
   const usDivWithheldUsd=dividendsUsd*usWithholdRate;
   const usDivWithheldInr=usDivWithheldUsd*sellFx;
   const indiaGrossDivTaxInr=divInr*(slabPct/100)*cessMult;
   const indiaNetDivTaxInr=Math.max(0,indiaGrossDivTaxInr-usDivWithheldInr);
   const ftcCreditInr=Math.min(indiaGrossDivTaxInr,usDivWithheldInr);
   const lrsThreshold=Number(params.lrsThresholdInr)||1000000;
   const remittedInr=Math.max(0,Number(params.remittedInr??costInr));
   const tcsInr=Math.max(0,remittedInr-lrsThreshold)*0.20;
   const totalFinalTaxInr=cgTaxInr+usDivWithheldInr+indiaNetDivTaxInr;
   const grossProfitInr=capitalGainInr+divInr;
   const netProfitInr=grossProfitInr-totalFinalTaxInr;
   return {
    residency,isLongTerm,holdingThresholdMonths:24,regimeLabel:isLongTerm?'India LTCG (>24m · 12.5% + Cess)':'India STCG (≤24m · Slab + Cess)',
    buyUsd,sellUsd,capitalGainUsd,dividendsUsd,buyFx,sellFx,
    costInr,proceedsInr,capitalGainInr,fxComponentInr,divInr,
    cgTaxInr,usDivWithheldUsd,usDivWithheldInr,indiaGrossDivTaxInr,indiaNetDivTaxInr,ftcCreditInr,
    tcsInr,lrsThreshold,remittedInr,totalFinalTaxInr,
    effectiveTaxRatePct:grossProfitInr>0?(totalFinalTaxInr/grossProfitInr)*100:0,
    netProfitInr,
    estateTaxAlert:sellUsd>60000,
    notes:[
     'Rule 115 FX impact: Capital gains in India include rupee depreciation between purchase FX and sale FX rates.',
     w8ben?'Form W-8BEN caps US dividend withholding at 25% under India–US DTAA Art. 10; claim FTC via Schedule TR + Form 67.':'Without W-8BEN, US brokers withhold 30% on dividends.',
     tcsInr>0?'20% LRS TCS above ₹'+(lrsThreshold/100000).toFixed(0)+'L is NOT a final cost—adjust against advance tax or claim ITR refund.':'Outward remittance is within the ₹'+(lrsThreshold/100000).toFixed(0)+'L LRS TCS-free threshold.',
     ...(sellUsd>60000?['Estate Tax Alert: Non-resident aliens have only a $60,000 US estate-tax exemption on US-situs stocks (avoid >$60k exposure directly without planning).']:[])
    ]
   };
  }

  // US Citizen mode (IRS progressive ordinary + stacked LTCG + 3.8% NIIT + optional State tax)
  const filing=params.filingStatus==='mfj'?'mfj':params.filingStatus==='hoh'?'hoh':'single';
  const isLongTerm=holdingMonths>12;
  const rawOther=params.otherIncomeUsd;
  const otherIncome=rawOther===undefined||rawOther===null||rawOther===''?85000:Math.max(0,Number(rawOther)||0);
  const stdDed=filing==='mfj'?30000:filing==='hoh'?22500:15000;
  const taxableOrdBase=Math.max(0,otherIncome-stdDed);
  const ordBrackets=filing==='mfj'
   ?[[23850,0.10],[96950,0.12],[206700,0.22],[394600,0.24],[501050,0.32],[751600,0.35],[Infinity,0.37]]
   :filing==='hoh'
   ?[[17000,0.10],[64850,0.12],[103350,0.22],[197300,0.24],[250500,0.32],[626350,0.35],[Infinity,0.37]]
   :[[11925,0.10],[48475,0.12],[103350,0.22],[197300,0.24],[250525,0.32],[626350,0.35],[Infinity,0.37]];
  const ltcgBrackets=filing==='mfj'
   ?[[96700,0],[600050,0.15],[Infinity,0.20]]
   :filing==='hoh'
   ?[[64750,0],[566700,0.15],[Infinity,0.20]]
   :[[48350,0],[533400,0.15],[Infinity,0.20]];
  const qualDiv=params.qualifiedDividend!==false;
  const fedCgTax=isLongTerm?taxProgressive(taxableOrdBase,gainUsdPos,ltcgBrackets):taxProgressive(taxableOrdBase,gainUsdPos,ordBrackets);
  const ordCursorAfterStcg=taxableOrdBase+(isLongTerm?0:gainUsdPos);
  const fedDivTax=qualDiv?taxProgressive(Math.max(taxableOrdBase,ordCursorAfterStcg),dividendsUsd,ltcgBrackets):taxProgressive(ordCursorAfterStcg,dividendsUsd,ordBrackets);
  const magi=otherIncome+gainUsdPos+dividendsUsd;
  const niitThresh=filing==='mfj'?250000:200000;
  const nii=gainUsdPos+dividendsUsd;
  const niitTax=magi>niitThresh?Math.min(nii,magi-niitThresh)*0.038:0;
  const stateRatePct=Math.max(0,Math.min(15,Number(params.stateTaxPct??0)));
  const stateTaxUsd=nii*(stateRatePct/100);
  const totalFederalUsd=fedCgTax+fedDivTax+niitTax;
  const totalTaxUsd=totalFederalUsd+stateTaxUsd;
  const grossProfitUsd=capitalGainUsd+dividendsUsd;
  const netProfitUsd=grossProfitUsd-totalTaxUsd;
  return {
   residency,filingStatus:filing,isLongTerm,holdingThresholdMonths:12,
   regimeLabel:isLongTerm?'US Long-Term (>12m · 0%/15%/20% + NIIT)':'US Short-Term (≤12m · Ordinary Brackets + NIIT)',
   buyUsd,sellUsd,capitalGainUsd,dividendsUsd,otherIncome,stdDed,
   fedCgTax,fedDivTax,niitTax,stateTaxUsd,totalFederalUsd,totalTaxUsd,
   totalTaxInr:totalTaxUsd*sellFx,buyFx,sellFx,
   effectiveTaxRatePct:grossProfitUsd>0?(totalTaxUsd/grossProfitUsd)*100:0,
   netProfitUsd,netProfitInr:netProfitUsd*sellFx,
   pficAlert:params.holdsIndianMfOrEtf===true,
   notes:[
    isLongTerm?'Long-term capital gains (>12 months) qualify for preferential 0% / 15% / 20% IRS brackets stacked over ordinary income.':'Short-term gains (<=12 months) are taxed at ordinary federal marginal rates.',
    niitTax>0?'Includes 3.8% Net Investment Income Tax (NIIT) on investment income above $'+(niitThresh/1000)+'k MAGI.':'Below the $'+(niitThresh/1000)+'k MAGI threshold—no 3.8% NIIT applies.',
    ...(params.holdsIndianMfOrEtf===true?['IRS PFIC Alert (Form 8621): Indian mutual funds & local ETFs count as Passive Foreign Investment Companies for US citizens—prefer direct stocks or US-domiciled ETFs (e.g. INDA) or elect Mark-to-Market annually.']:[])
   ]
  };
 }
 const api={metrics,position,expiry,normPdf,normCdf,bsGreeks,impliedVol,inferStrikeStep,strategyPreset,nseCharges,estimateMargin,probabilityOfProfit,expectedValue,analyzeChain,simulateStrategy,seriesIndicators,linearRegression,supportResistance,trendline,layoutBadges,calculateTax};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else scope.DeskMath=api;
})(globalThis);
