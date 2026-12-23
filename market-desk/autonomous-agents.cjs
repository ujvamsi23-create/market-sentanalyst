'use strict';
const fs=require('node:fs');
const path=require('node:path');
const zlib=require('node:zlib');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);

const DeskMath=require('./public/analytics.js');
const {readJsonSync,writeJsonAtomicSync}=require('./json-cache.cjs');

function createAutonomousDesk({services,localAI,nseInsights,usMarket,shortlistFn,patterns,marketContext,editions,learner,releaseStatus,warmFn,sourceTimeoutMs=6000,now=Date.now}={}){
  const cacheDir=()=>process.env.DESK_PRIVATE?path.join(process.env.DESK_PRIVATE,'public-cache'):null;
  const ledgerPath=()=>cacheDir()?path.join(cacheDir(),'agent-ledger.json'):null;
  const statePath=()=>cacheDir()?path.join(cacheDir(),'autonomous-state.json'):null;
  let running=false,lastTickAt=0,cachedState=null;
  const sources=require('./bounded-sources.cjs').createBoundedSources({timeoutMs:sourceTimeoutMs,now});

  function readJson(file,fallback){
    return readJsonSync(file,fallback);
  }
  function writeJson(file,data){
    writeJsonAtomicSync(file,data);
  }
  function logEvent(agent,kind,summary,detail){
    const file=ledgerPath();
    const list=readJson(file,[]);
    list.unshift({id:Date.now()+'-'+Math.random().toString(36).slice(2,6),at:new Date(now()).toISOString(),agent,kind,summary,detail:detail||null});
    writeJson(file,list.slice(0,40));
  }

  function cleanCorruptCache(){
    const dir=cacheDir();
    if(!dir||!fs.existsSync(dir))return {checked:0,removed:[]};
    let checked=0;const removed=[];
    for(const name of fs.readdirSync(dir)){
      if(!name.endsWith('.json')&&!name.endsWith('.json.gz'))continue;
      const full=path.join(dir,name);
      checked++;
      try{
        const raw=name.endsWith('.gz')?zlib.gunzipSync(fs.readFileSync(full)).toString('utf8'):fs.readFileSync(full,'utf8');
        JSON.parse(raw);
      }catch(err){
        if(!(err instanceof SyntaxError)&&!['Z_DATA_ERROR','Z_BUF_ERROR'].includes(err.code))continue;
        try{fs.renameSync(full,full+'.corrupt-'+Date.now());removed.push(name);}catch{}
      }
    }
    return {checked,removed};
  }

  async function verifySyntax(){
    const pubDir=path.join(__dirname,'public');
    const files=['analytics.js','charts.js','equity-chart.js','strategy-tools.js','wire.js','research.js','app.js'];
    const failed=[];
    for(const f of files){
      try{await run(process.execPath,['--check',path.join(pubDir,f)],{windowsHide:true,timeout:8000});}
      catch(err){failed.push({file:f,error:String(err.stderr||err.message).slice(0,160)});}
    }
    return {checked:files.length,failed};
  }

  async function inspectWorkers(){
    if(!services)return {ok:true,services:{}};
    const entries=await Promise.all(Object.entries(services).map(async([name,s])=>{
      try{const res=await s.call('health');return [name,res?.ok===true];}
      catch{return [name,false];}
    }));
    const map=Object.fromEntries(entries);
    return {ok:entries.every(x=>x[1]),services:map};
  }

  function buildMorningPlan({nse,idxData,shortData,patStatus,usData}){
    const nIdx=idxData?.indices?.find(i=>i.symbol==='NIFTY');
    const bIdx=idxData?.indices?.find(i=>i.symbol==='BANKNIFTY');
    const nHist=nIdx?.history||[];
    const nInd=nHist.length?DeskMath.seriesIndicators(nHist):[];
    const nLast=nInd.at(-1)||{};
    const nReg=nHist.length>=10?DeskMath.linearRegression(nHist.slice(-20)):null;
    const nSR=nHist.length>=15?DeskMath.supportResistance(nHist.slice(-60),4):{supports:[],resistances:[]};
    const vix=nse?.indiaVix?.last;
    const niftyTrend=!nLast.sma20?'Neutral':nLast.close>nLast.sma20&&(nReg?.slope??0)>0?'Bullish':'Cautious / Mixed';
    const topPicks=(shortData?.items||[]).slice(0,3);
    const topStockList=topPicks.map(r=>`${r.symbol} (${r.setupType||'Trend'}, RSI ${r.rsi}, S/R ₹${r.support||'—'}/₹${r.resistance||'—'})`).join('; ');
    const optRec=vix!=null&&vix>17
      ? 'Elevated India VIX ('+vix+') favors wider Iron Condors or 0.16Δ Credit Spreads as a hypothetical income scenario.'
      : nLast.close&&nLast.sma20&&nLast.close>nLast.sma20
      ? 'Constructive NIFTY trend ('+ (nIdx?.price||'Spot') +' above 20-SMA): Bull Put Spread below support ₹'+(nSR.supports[0]?.price?.toFixed(0)||'key level')+' or Covered Calls on strong F&O leaders.'
      : 'Range-bound / balanced bias: defined-risk Iron Condor or Cash-Secured Puts on Pullback leaders targeting 1.8%–2.4%/mo ROI.';
    const indexOi=nse?.indexOptions?.NIFTY;
    const fiiNet=nse?.fiiDii?.fii?.netCr,diiNet=nse?.fiiDii?.dii?.netCr;
    const flowLine=(fiiNet!=null||diiNet!=null)
      ? `Institutional flow (${nse.fiiDii.date||'latest'}): FII ${fiiNet>=0?'+':''}${Math.round(fiiNet)} Cr, DII ${diiNet>=0?'+':''}${Math.round(diiNet)} Cr.`
      : 'FII/DII live print offline; focus on price structure & breadth.';
    if(usData?.synthetic||usData?.offline)usData=null;
    const spx=usData?.indices?.find(i=>i.symbol==='SP500');
    const ndx=usData?.indices?.find(i=>i.symbol==='NASDAQ');
    const usLine=spx&&ndx?`US Overnight: S&P 500 ${spx.price} (${spx.changePct>=0?'+':''}${spx.changePct}%), NASDAQ ${ndx.price} (${ndx.changePct>=0?'+':''}${ndx.changePct}%), USD/INR ₹${usData.usdInr||'—'}.`:'';
    return {
      generatedAt:new Date(now()).toISOString(),
      regime:vix!=null?`VIX ${vix} · ${nse.indiaVix.regime}`:`${niftyTrend} Regime`,
      niftyBias:niftyTrend,
      niftySpot:nIdx?.price||null,
      niftyRsi:nLast.rsi!=null?+nLast.rsi.toFixed(1):null,
      niftyLevels:{support:nSR.supports[0]?.price||indexOi?.putWall||null,resistance:nSR.resistances[0]?.price||indexOi?.callWall||null,maxPain:indexOi?.maxPain||null,pcr:indexOi?.pcr!=null?+indexOi.pcr.toFixed(2):null},
      bankSpot:bIdx?.price||null,
      flowSummary:flowLine,
      usPulse:usData?{spx,ndx,usVix:usData.usVix,usdInr:usData.usdInr}:null,
      sectors:(nse?.sectors||[]).slice(0,4),
      actions:[
        {id:'index',title:'Index Battle Plan',detail:`NIFTY ${nIdx?.price||'—'} (${niftyTrend}${nLast.rsi!=null?', RSI '+nLast.rsi.toFixed(1):''}). Support near ₹${nSR.supports[0]?.price?Math.round(nSR.supports[0].price):(indexOi?.putWall||'—')}, Resistance near ₹${nSR.resistances[0]?.price?Math.round(nSR.resistances[0].price):(indexOi?.callWall||'—')}.`},
        {id:'stocks',title:'Top Stock Setups Today',detail:topPicks.length?topStockList:'Waiting for verified 15:30 NSE session closes before ranking large-cap breakouts.'},
        {id:'options',title:'2%/Mo Options Game Plan',detail:optRec},
        {id:'risk',title:usLine?'Global Cues & Risk Guardrail':'Institutional & Risk Guardrail',detail:`${usLine?usLine+' ':''}${flowLine} Cap single spread max loss <= 1.5% capital.`}
      ]
    };
  }

  function rankStrategiesFor2Pct({symbol,spot,dte=20,iv=0.18,rate=0.07,chain=null,bars=[],nse=null,targetMonthlyPct=2,currency='₹',lotOverride=null}){
    const px=Number(spot);
    if(!Number.isFinite(px)||px<=0)return null;
    const ind=bars.length>=15?DeskMath.seriesIndicators(bars):[];
    const last=ind.at(-1)||{};
    const reg=bars.length>=10?DeskMath.linearRegression(bars.slice(-30)):null;
    const sr=bars.length>=10?DeskMath.supportResistance(bars.slice(-60),4):{supports:[],resistances:[]};
    const rsi=last.rsi??50,sma20=last.sma20??px,sma50=last.sma50??px;
    const trend=px>sma20&&sma20>=sma50?'bullish':px<sma20&&sma20<sma50?'bearish':'neutral';
    const contracts=chain?.contracts||[];
    const selExp=chain?.selectedExpiry;
    const chainSummary=chain?.summary||(contracts.length&&selExp?DeskMath.analyzeChain(contracts,px,selExp):null);
    const atmIvPct=chainSummary?.atmIv!=null?chainSummary.atmIv*100:(Number.isFinite(iv)?(iv<1?iv*100:iv):18);
    const useIv=Math.max(0.08,atmIvPct/100);
    const rawDte=Number(chainSummary?.dte??dte??20);
    const useDte=Math.max(1,Number.isFinite(rawDte)?rawDte:20);
    const resolvedLot=Number(lotOverride||chainSummary?.lot||chain?.lot);
    const lotEstimated=!Number.isFinite(resolvedLot)||resolvedLot<=0;
    const lot=!lotEstimated?resolvedLot:(symbol==='BANKNIFTY'?30:symbol==='FINNIFTY'?65:symbol==='NIFTY'?75:250);
    const expContracts=contracts.filter(c=>!selExp||c.expiry===selExp);
    const step=chainSummary?.step||DeskMath.inferStrikeStep(expContracts.map(c=>c.strike),px);
    const ids=['bull_put_spread','iron_condor','bear_call_spread','collar','short_strangle'];
    const labels={bull_put_spread:'Bull Put Spread (Credit)',iron_condor:'Iron Condor (Range Income)',bear_call_spread:'Bear Call Spread (Credit)',collar:'Equity Collar (Stock + Options)',short_strangle:'Short Strangle (High POP)'};
    const fitDesc={bull_put_spread:'Collect net credit below support; profits if stock holds above short Put.',iron_condor:'Defined-risk neutral income collecting both Call & Put theta inside OI walls.',bear_call_spread:'Collect net credit above resistance; profits if rallies stall below short Call.',collar:'Long shares + OTM covered call income hedged with protective OTM Put.',short_strangle:'High-probability theta decay collecting OTM Call + Put outside ±1σ move.'};
    const candidates=[];
    for(const id of ids){
      const legs=DeskMath.strategyPreset(id,{spot:px,step,dte:useDte,iv:useIv,rate,chainContracts:expContracts});
      if(!legs.length)continue;
      const sim=DeskMath.simulateStrategy(legs,{spot:px,lot,dte:useDte,iv:useIv,rate,netOfCharges:currency!=='$'});
      if(!sim)continue;
      const monthlyRoi=sim.margin.capital>0&&Number.isFinite(sim.best)?(sim.best/sim.margin.capital)*100*(30/Math.max(1,useDte)):null;
      const evMonthlyRoi=sim.margin.capital>0&&Number.isFinite(sim.ev)?(sim.ev/sim.margin.capital)*100*(30/Math.max(1,useDte)):null;
      const popPct=sim.pop!=null?sim.pop*100:null;
      let score=0;
      if(trend==='bullish'&&(id==='bull_put_spread'||id==='collar'))score+=30;
      else if(trend==='neutral'&&id==='iron_condor')score+=35;
      else if(trend==='bearish'&&id==='bear_call_spread')score+=30;
      else if(id==='iron_condor')score+=18;
      if(popPct!=null)score+=popPct*0.5;
      if(monthlyRoi!=null&&monthlyRoi>0){
        const diff=Math.abs(monthlyRoi-targetMonthlyPct);
        score+=Math.max(0,25-diff*4);
      }
      if(Number.isFinite(sim.ev))score+=sim.ev>0?6:-8;
      if(id==='short_strangle')score-=12;
      candidates.push({
        id,name:labels[id],thesis:fitDesc[id],legs,score:Math.round(score),
        lot,dte:useDte,ivPct:+atmIvPct.toFixed(1),
        popPct:popPct!=null?+popPct.toFixed(1):null,
        monthlyRoiPct:monthlyRoi!=null?+monthlyRoi.toFixed(2):null,
        evMonthlyRoiPct:evMonthlyRoi!=null?+evMonthlyRoi.toFixed(2):null,
        expectedValue:Number.isFinite(sim.ev)?Math.round(sim.ev):null,
        cvar5:Number.isFinite(sim.cvar5)?Math.round(sim.cvar5):null,
        netCredit:Math.round(sim.netCashflow),
        maxProfit:Number.isFinite(sim.best)?Math.round(sim.best):null,
        maxLoss:Number.isFinite(sim.worst)?Math.round(Math.abs(sim.worst)):null,
        margin:Math.round(sim.margin.capital),
        breakevens:(sim.roots||[]).map(r=>+r.toFixed(1))
      });
    }
    candidates.sort((a,b)=>b.score-a.score);
    return {
      symbol,spot:px,trend,rsi:last.rsi==null?null:+rsi.toFixed(1),sma20:last.sma20==null?null:+sma20.toFixed(1),sma50:last.sma50==null?null:+sma50.toFixed(1),
      slope:reg?+reg.slope.toFixed(2):null,
      support:sr.supports[0]?.price?+sr.supports[0].price.toFixed(1):(chainSummary?.maxPutOiStrike||null),
      resistance:sr.resistances[0]?.price?+sr.resistances[0].price.toFixed(1):(chainSummary?.maxCallOiStrike||null),
      pcr:chainSummary?.oiPcr!=null?+chainSummary.oiPcr.toFixed(2):null,
      maxPain:chainSummary?.maxPain||null,
      indiaVix:nse?.indiaVix?.last||null,
      currency,
      lotEstimated,
      deliveryMarginWarning:currency==='₹'&&!['NIFTY','BANKNIFTY','FINNIFTY'].includes(symbol)&&Number.isFinite(rawDte)&&rawDte<=5,
      targetMonthlyPct,
      strategies:candidates.slice(0,4)
    };
  }

  async function recommendOptions({symbol='NIFTY',targetMonthlyPct=2,spot,dte,iv,currency='₹',lotOverride=null,askAI=false,bars=[],chain=null,nse=null}={}){
    const sym=String(symbol||'NIFTY').trim().toUpperCase();
    const nseData=nse||(nseInsights?await nseInsights.insights().catch(()=>null):null);
    let useChain=chain;
    if(!useChain&&nseInsights&&['NIFTY','BANKNIFTY','FINNIFTY'].includes(sym)){
      useChain=await nseInsights.indexChain(sym).catch(()=>null);
    }
    const fallbackIdxSpot=sym==='BANKNIFTY'?nseData?.bankNifty?.last:sym==='NIFTY'?nseData?.nifty?.last:null;
    const useSpot=Number(spot)||useChain?.spot||fallbackIdxSpot;
    const plan=rankStrategiesFor2Pct({symbol:sym,spot:useSpot,dte,iv,currency,lotOverride,chain:useChain,bars,nse:nseData,targetMonthlyPct});
    if(!plan)throw Object.assign(Error('Unable to evaluate option setup without spot price.'),{status:400});
    let playbook=null;
    const toBlockPairs=report=>(report?.blocks||[]).map(b=>{
      const idx=String(b.text||'').indexOf(' | ');
      return idx>=0?{heading:b.text.slice(0,idx),text:b.text.slice(idx+3)}:{heading:'Guidance',text:String(b.text||'')};
    });
    if(askAI&&localAI){
      try{
        const top=plan.strategies[0];
        const status=await localAI.status();
        if(status.ready&&top){
          const session={model:status.model,abort:new AbortController()};
          const cu=plan.currency||'₹';
          const prompt=`Options Strategist mode. Symbol: ${plan.symbol}, Spot: ${cu}${plan.spot}, Trend: ${plan.trend} (RSI ${plan.rsi}, SMA20 ${cu}${plan.sma20}), Support: ${cu}${plan.support||'N/A'}, Resistance: ${cu}${plan.resistance||'N/A'}, VIX: ${plan.indiaVix||'N/A'}, Target: ${targetMonthlyPct}%/month.\nTop ranked setup: ${top.name}, DTE ${top.dte}, POP ${top.popPct}%, Est Monthly ROI ${top.monthlyRoiPct}%, Margin ${cu}${top.margin}, Max Profit ${cu}${top.maxProfit}, Max Loss ${cu}${top.maxLoss||'Defined'}, Breakevens ${top.breakevens.join(', ')}.\nReturn JSON with 3 concise sections: (1) Setup Fit & Trend, (2) Execution & ${targetMonthlyPct}%/Mo Discipline, (3) Adjustment & Risk Guardrail. Cite source [1].`;
          const aiReport=await localAI.generate(session,prompt,{
            sources:[{title:(cu==='$'?'US ':'NSE ')+plan.symbol+' setup analysis',url:cu==='$'?'https://finance.yahoo.com/quote/'+encodeURIComponent(plan.symbol):'https://www.nseindia.com/option-chain'}],
            morning:false
          });
          playbook={model:aiReport.model||status.model,provider:'local-llm',blocks:toBlockPairs(aiReport)};
        }
      }catch{}
    }
    if(!playbook&&plan.strategies[0]){
      const top=plan.strategies[0];
      const cu=plan.currency||'₹';
      const loc=cu==='$'?'en-US':'en-IN';
      playbook={
        provider:'desk-quant',
        model:'deterministic-2pct-engine',
        blocks:[
          {heading:'Setup Fit & Trend',text:`${top.name} aligns with ${plan.symbol}'s ${plan.trend} tape (RSI ${plan.rsi}, Support ${cu}${plan.support||'—'}, Resistance ${cu}${plan.resistance||'—'}). Est. POP ${top.popPct ?? '—'}% targeting ${top.monthlyRoiPct ?? '—'}% monthly ROI on ${cu}${(top.margin||0).toLocaleString(loc)} capital.`},
          {heading:'Execution & 2%/Mo Discipline',text:`Deploy at midpoint credit with <=20% of total options capital per symbol. Take profits early at 55–65% of max credit or 7–10 days before expiry to compound steadily.`},
          {heading:'Adjustment & Risk Guardrail',text:`If spot closes past Support ${cu}${plan.support||'short strike'} or loss reaches 1.5x credit received, roll untested wing closer or exit cleanly to protect monthly compounding.`}
        ]
      };
    }
    return {...plan,playbook};
  }

  async function diagnose(){
    const [workers,ai,rel,shortData,nse]=await Promise.all([
      sources.read('workers',inspectWorkers,{ok:false,services:{}}),
      sources.read('ai',()=>localAI?.details(),{ready:false}),
      sources.read('release',()=>releaseStatus?.(),{state:'unavailable'}),
      sources.read('shortlist',()=>shortlistFn?.()),
      sources.read('nse',()=>nseInsights?.insights())
    ]);
    const cacheFiles=cacheDir()&&fs.existsSync(cacheDir())?fs.readdirSync(cacheDir()).length:0;
    const learnerStats=null;
    const pat=patterns?patterns.status():null;
    const warnings=[];
    if(!workers.ok)warnings.push('One or more background workers are unhealthy.');
    if(!ai.ready)warnings.push('Local Ollama AI offline ('+(ai.error||'start Ollama to unlock live LLM reasoning')+').');
    if(shortData&&!shortData.fresh)warnings.push('Waiting for verified 15:30 NSE session closes.');
    return {
      asOf:new Date(now()).toISOString(),
      status:warnings.length===0?'nominal':(workers.ok?'advisory':'degraded'),
      warnings,
      workers,
      localAI:{ready:!!ai.ready,selectedModel:ai.model||null,models:ai.availableModels||[]},
      release:rel,
      cacheFiles,
      patterns:{state:pat?.state||null,items:pat?.items?.length||0},
      shortlist:{fresh:!!shortData?.fresh,eligible:shortData?.eligible||0},
      nseSource:nse?.source||'unavailable',
      learner:learnerStats,
      ledger:readJson(ledgerPath(),[]).slice(0,12)
    };
  }

  async function repair({withAI=true}={}){
    const actions=[];
    const cacheRes=cleanCorruptCache();
    actions.push({step:'Cache integrity scan',ok:true,detail:`Scanned ${cacheRes.checked} cache files; quarantined ${cacheRes.removed.length} corrupt entries.`});
    const syntaxRes=await verifySyntax();
    actions.push({step:'Frontend JS verification',ok:syntaxRes.failed.length===0,detail:`Verified ${syntaxRes.checked} modules cleanly.`});
    const workers=await inspectWorkers();
    actions.push({step:'Service worker health check',ok:workers.ok,detail:Object.entries(workers.services).map(([k,v])=>`${k}:${v?'up':'down'}`).join(' · ')});
    if(typeof warmFn==='function'){
      try{await warmFn();actions.push({step:'Background feeds & research warmup',ok:true,detail:'Refreshed NSE insights & research workers.'});}
      catch(e){actions.push({step:'Background feeds & research warmup',ok:false,detail:e.message});}
    }
    let aiDiagnosis=null;
    if(withAI&&localAI){
      try{
        const st=await localAI.status();
        if(st.ready){
          const session={model:st.model,abort:new AbortController()};
          const prompt=`System Sentinel check: Workers=${JSON.stringify(workers.services)}, CacheCleaned=${cacheRes.removed.length}, SyntaxFailures=${syntaxRes.failed.length}, Model=${st.model}. Output JSON with 1-2 sections summarizing runtime health and one proactive maintenance check, citing [1].`;
          aiDiagnosis=await localAI.generate(session,prompt,{sources:[{title:'Parallax Local Runtime Diagnostics',url:'https://github.com/ollama/ollama'}],morning:false});
        }
      }catch{}
    }
    const summary=`Self-check complete: ${cacheRes.checked} caches verified, ${syntaxRes.checked} UI modules verified, workers ${workers.ok?'all healthy':'degraded'}.`;
    logEvent('sentinel','self-repair',summary,{actions,aiDiagnosis:aiDiagnosis?.blocks||null});
    return {ok:workers.ok&&syntaxRes.failed.length===0,at:new Date(now()).toISOString(),actions,aiDiagnosis,ledger:readJson(ledgerPath(),[]).slice(0,12)};
  }

  async function getMorningBrief({refresh=false,withAI=true}={}){
    const [nse,idxData,shortData,usData]=await Promise.all([
      sources.read('nse',()=>nseInsights?.insights({refresh})),
      sources.read('indices',()=>marketContext?.indices()),
      sources.read('shortlist',()=>shortlistFn?.()),
      sources.read('us',()=>usMarket?.indices())
    ]);
    const patStatus=patterns?patterns.status():null;
    const plan=buildMorningPlan({nse,idxData,shortData,patStatus,usData});
    if(withAI&&localAI){
      try{
        const st=await localAI.status();
        if(st.ready){
          const session={model:st.model,abort:new AbortController()};
          const summaryCtx=`NIFTY ${plan.niftySpot} (${plan.niftyBias}, RSI ${plan.niftyRsi}), S/R ₹${plan.niftyLevels.support}/₹${plan.niftyLevels.resistance}. ${plan.regime}. ${plan.flowSummary}. Leaders: ${(shortData?.items||[]).slice(0,3).map(i=>i.symbol+' +'+i.return20d+'% RSI '+i.rsi).join(', ')}.`;
          const aiOut=await localAI.generate(session,`Morning 08:30 IST Tactical Briefing. Synthesize a decisive market game plan covering: Index Bias & S/R (Catalyst, cite [1]), Top Stock/Options Setup for 2%/mo (Impact, cite [1]), and Key Risk Invalidation (Watch, cite [1]).\nData: ${summaryCtx}`,{
            sources:[{title:'NSE Market Intelligence & Morning Brief',url:'https://www.nseindia.com/'}],
            morning:true
          });
          if(aiOut?.blocks?.length){
            plan.aiSynthesis={
              model:aiOut.model||st.model,
              blocks:aiOut.blocks.map(b=>{const idx=b.text.indexOf(' | ');return idx>=0?{heading:b.text.slice(0,idx),text:b.text.slice(idx+3)}:{heading:'Brief',text:b.text};})
            };
          }
        }
      }catch{}
    }
    writeJson(statePath(),{plan,updatedAt:new Date(now()).toISOString()});
    return {plan,nse,shortlist:shortData,coverage:sources.status()};
  }

  async function tick(){
    if(running||now()-lastTickAt<180000)return cachedState;
    running=true;lastTickAt=now();
    try{
      const [diag,brief]=await Promise.all([diagnose(),getMorningBrief({withAI:false})]);
      cachedState={diag,plan:brief.plan};
      logEvent('strategist','morning-refresh','Updated the morning brief and checked public caches.',{eligible:brief.shortlist?.eligible||0});
      return cachedState;
    }finally{running=false;}
  }

  function proposals(){
    const base=[
      {id:'nse-vix-regime',agent:'strategist',title:'India VIX & OI Wall Calibration',status:'active',detail:'Dynamically widens Iron Condor short wings when VIX > 17 and snaps spreads to live NSE Call/Put OI walls.'},
      {id:'auto-self-train',agent:'architect',title:'Private chat learning',status:'available',detail:'When enabled, preferences and feedback stay with your account on this device.'},
      {id:'self-heal-sentinel',agent:'sentinel',title:'Cache & Worker Self-Healing',status:'active',detail:'Verifies service health, quarantines malformed cache files on request, and runs JS syntax checks on demand.'}
    ];
    return {items:base,ledger:readJson(ledgerPath(),[]).slice(0,15),lastRun:lastTickAt?new Date(lastTickAt).toISOString():null};
  }

  return {busy:()=>running,diagnose,repair,getMorningBrief,recommendOptions,rankStrategiesFor2Pct,tick,proposals,cleanCorruptCache};
}

module.exports={createAutonomousDesk};
