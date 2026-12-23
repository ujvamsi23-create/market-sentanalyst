'use strict';

(function (scope) {
  const h = (...args) => scope.React.createElement(...args);
  const rupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  });
  const compactRupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1
  });
  const scientificRupees = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', notation: 'scientific', maximumFractionDigits: 2
  });
  const cash = value => rupees.format(value);
  const chartCash = value => (Math.abs(value) >= 1e12 ? scientificRupees : compactRupees).format(value);
  const number = value => String(value ?? '').trim() === '' ? NaN : Number(value);
  const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const field = (label, value, onChange, props = {}) =>
    h('label', null, label, h('input', {
      type: 'number', step: 'any', min: 0, value, onChange: e => onChange(e.target.value), ...props
    }));
  const metric = (name, value) => h('div', {className: 'strategy-metric'},
    h('dt', null, name), h('dd', null, h('span', {title:value}, value)));
  const external = (label, url) => h('a', {href: url, target: '_blank', rel: 'noopener noreferrer'}, label);
  const panel = (name, className, ...body) =>
    h('section', {className: 'card '+className}, h('h2', null, name), ...body);

  function monthlyPlan(values) {
    const isCall = values.mode === 'ACC';
    const spot = number(values.spot), basis = isCall ? number(values.basis) : 0;
    const strike = number(values.strike), premium = number(values.premium);
    const lot = number(values.lot), lots = number(values.lots), available = number(values.available);
    const shares = lot * lots;
    if ((!isCall && values.mode !== 'CCP') ||
        ![spot, strike, premium, basis, available].every(Number.isFinite) ||
        spot <= 0 || strike <= 0 || premium < 0 || basis < 0 || available < 0 ||
        ![lot, lots, shares].every(n => Number.isSafeInteger(n) && n > 0) ||
        (isCall && !Number.isSafeInteger(available))) return null;
    const collateral = isCall ? shares : strike * shares;
    const pnl = expirySpot => shares * (isCall ?
      Math.min(expirySpot, strike) - basis + premium :
      premium - Math.max(strike - expirySpot, 0));
    const maxPnl = pnl(strike);
    const root = (isCall ? basis : strike) - premium;
    const breakEven = root >= 0 && root <= strike ? root : null;
    // Include the strike and any crossing exactly, even when far outside the current spot range.
    const highest = Math.max(spot, strike) * 1.25;
    const prices = [0, spot * 0.8, spot, strike, highest];
    if (breakEven !== null) prices.push(breakEven);
    const rows = [...new Set(prices)].sort((a,b) => a-b).map(price => ({spot:price, pnl:pnl(price)}));
    if (![maxPnl, collateral, ...rows.flatMap(point => [point.spot, point.pnl])].every(Number.isFinite)) return null;
    return {shares, collateral, shortfall:Math.max(0, collateral - available), credit:premium * shares,
      maxPnl, maxLoss: Math.max(0, -pnl(0)), breakEven, rows};
  }

  const initialContract = {
    mode:'ACC', symbol:'', expiry:'', spot:'1000', basis:'980', strike:'1050', premium:'20',
    lot:'100', lots:'1', available:'100'
  };

  function ListedOptions({symbol,side,apply}) {
    const {useEffect,useState}=scope.React;
    const [result,setResult]=useState(null),[error,setError]=useState('');
    const [expiry,setExpiry]=useState(''),[expanded,expand]=useState(false);
    useEffect(()=>{
      const abort=new AbortController();
      let timer;
      async function load(){
        try{
          const response=await fetch('/api/research/options-chain?symbol='+encodeURIComponent(symbol),{signal:abort.signal});
          const data=await response.json();
          if(!response.ok)throw Error(data.error||'Exchange report unavailable.');
          if(!abort.signal.aborted){
            setResult(data);
            if(data.refreshing)timer=setTimeout(load,2500);
          }
        }catch(e){if(!abort.signal.aborted)setError(e.message);}
      }
      load();
      return ()=>{clearTimeout(timer);abort.abort();};
    },[symbol]);
    if(!result)return h('p',{role:'status'},error||'Checking the NSE derivatives report…');
    const expiries=[...new Set(result.contracts.filter(r=>r.side===side).map(r=>r.expiry))];
    const chosen=expiries.includes(expiry)?expiry:expiries[0];
    const rows=result.contracts.filter(r=>r.side===side&&r.expiry===chosen);
    if(Number.isFinite(result.spot))rows.sort((a,b)=>Math.abs(a.strike-result.spot)-Math.abs(b.strike-result.spot)||a.strike-b.strike);
    return h('section',{className:'options-contracts'},
      h('h3',null,symbol+' · '+(side==='CE'?'Monthly calls':'Monthly puts')),
      h('p',{className:'muted'},'NSE end-of-day report · '+result.asOf+' · ',external('Download source report',result.source)),
      result.refreshing&&h('p',{role:'status'},'Checking for a more recent report…'),
      !rows.length?h('p',null,'No unexpired stock options are listed for this symbol in the available report.'):
      h(scope.React.Fragment,null,
        h('label',null,'Published expiry',h('select',{value:chosen,onChange:e=>{setExpiry(e.target.value);expand(false);}},
          expiries.map(d=>h('option',{key:d,value:d},d)))),
        h('div',{className:'tablewrap'},h('table',null,
          h('thead',null,h('tr',null,['Strike','Traded close','Lot','Trades','Open interest','Calculator'].map(x=>h('th',{key:x,scope:'col'},x)))),
          h('tbody',null,rows.slice(0,expanded?rows.length:12).map(r=>h('tr',{key:r.strike},
            h('td',null,cash(r.strike)),h('td',null,r.close===null?'No traded close':cash(r.close)),h('td',null,r.lot),
            h('td',null,r.trades??'—'),h('td',null,r.interest??'—'),
            h('td',null,h('button',{type:'button',className:'pill','aria-label':'Use '+cash(r.strike)+' contract',
              onClick:()=>apply(r,result.spot)},'Use contract'))))))),
        rows.length>12&&h('button',{type:'button',className:'pill','aria-expanded':expanded,onClick:()=>expand(!expanded)},
          expanded?'Show nearest strikes':'Show all '+rows.length+' strikes')));
  }

  function Monthlies({initialSymbol}) {
    const [v, set] = scope.React.useState(() => ({...initialContract, symbol: initialSymbol || initialContract.symbol}));
    const [lookup,setLookup]=scope.React.useState(() => ({symbol: initialSymbol || '', revision: initialSymbol ? 1 : 0}));
    scope.React.useEffect(() => {
      if (initialSymbol) {
        set(o => ({...o, symbol: initialSymbol}));
        setLookup(o => ({symbol: initialSymbol, revision: o.revision + 1}));
      }
    }, [initialSymbol]);
    const setField = (name, value) => set(old => ({...old, [name]:value}));
    const isCall = v.mode === 'ACC', model = monthlyPlan(v);
    const setMode = mode => set(old => ({...old, mode, available:'0', strike:old.spot}));
    const units = n => isCall ? n.toLocaleString('en-IN') + ' shares' : cash(n);
    const remaining = Math.round((Date.parse(v.expiry) - Date.parse(todayIST())) / 86400000);
    const hasContract = /^[A-Z0-9][A-Z0-9&._-]{0,31}$/.test(v.symbol.trim()) && Number.isFinite(remaining) && remaining >= 0;
    return panel('Monthly stock-option planner','strategy-monthlies',
      h('div', {className:'tools strategy-mode',role:'group','aria-label':'Monthly strategy'}, ['ACC','CCP'].map((mode,i) =>
        h('button', {key:mode, type:'button', className:v.mode===mode?'btn':'ghost', 'aria-pressed':v.mode===mode,
          onClick:()=>{if(mode!==v.mode)setMode(mode);}}, i===0?'ACC · Share-covered call':'CCP · Cash-secured put'))),
      h('p', null, isCall ?
        'Hold the deliverable shares and write a monthly call at a price where you would sell them. Gains above the strike accrue to the option buyer.' :
        'Reserve the full strike value and write a monthly put at a price where you would buy the shares. A fall below the effective acquisition price creates a loss.'),
      h('p', {className:'muted'}, 'Use a published contract to fill expiry, strike and lot size. The dated close is an editable reference premium.'),
      h('div',{className:'gridform strategy-contract-lookup'},
        h(InstrumentPicker,{label:'NSE underlying',value:v.symbol,onChange:x=>setField('symbol',x.toUpperCase()),
          onPick:r=>{setField('symbol',r.code);setLookup(o=>({symbol:r.code,revision:o.revision+1}));}}),
        h('button',{type:'button',className:'pill',disabled:!/^[A-Z0-9][A-Z0-9&._-]{0,31}$/.test(v.symbol.trim()),
          onClick:()=>setLookup(o=>({symbol:v.symbol.trim(),revision:o.revision+1}))},'Find listed contracts')),
      lookup.symbol&&lookup.symbol===v.symbol.trim()&&h(ListedOptions,{symbol:lookup.symbol,key:lookup.revision,side:isCall?'CE':'PE',
        apply:(r,spot)=>set(o=>({...o,expiry:r.expiry,spot:spot?String(spot):o.spot,strike:String(r.strike),lot:String(r.lot),
          premium:r.close===null?'':String(r.close)}))}),
      h('div', {className:'gridform'},
        field('Listed monthly expiry',v.expiry,x=>setField('expiry',x),{type:'date',min:todayIST()}),
        field('Current stock price (₹)',v.spot,x=>setField('spot',x)),
        field('Strike per share (₹)',v.strike,x=>setField('strike',x)),
        field('Premium received per share (₹)',v.premium,x=>setField('premium',x)),
        field('Shares per listed lot',v.lot,x=>setField('lot',x),{min:1,step:1}),
        field('Lots to write',v.lots,x=>setField('lots',x),{min:1,step:1}),
        isCall && field('Share acquisition price (₹)',v.basis,x=>setField('basis',x)),
        field(isCall?'Deliverable shares held':'Cash reserved (₹)',v.available,x=>setField('available',x),{step:isCall?1:'any'})),
      h('p', {className:'muted'}, hasContract ?
        v.symbol.trim()+' · '+v.expiry+' · '+remaining+' calendar days to the entered expiry.' :
        'Enter a ticker and an upcoming listed expiry to identify the contract.'),
      model ? h(scope.React.Fragment,null,
        h('dl',{className:'strategy-results'},metric(isCall?'Shares for delivery':'Cash for assignment',units(model.collateral)),
          metric('Gross premium',cash(model.credit)),metric('Best expiry P&L',cash(model.maxPnl)),
          metric('Loss if stock falls to zero',cash(model.maxLoss)),metric('Break-even per share',model.breakEven===null?'No crossing':cash(model.breakEven))),
        h('p',{className:model.shortfall?'msg':'positive',role:'status'}, model.shortfall ?
          'Collateral shortfall of '+units(model.shortfall)+'. Reduce the lot count or increase cover.' :
          'Entered cover meets the '+units(model.collateral)+' delivery requirement. Confirm broker margin before placing a trade.'),
        h('p',null,isCall ?
          'Above the strike at expiry, assignment obliges you to deliver '+units(model.shares)+' at '+cash(number(v.strike))+' each.' :
          'Below the strike at expiry, assignment obliges you to buy '+model.shares.toLocaleString('en-IN')+' shares at '+cash(number(v.strike))+' each.'),
        h(scope.DeskCharts.Payoff,{rows:model.rows}),
        h('details',null,h('summary',null,'Expiry outcomes'),h('div',{className:'tablewrap'},h('table',null,
          h('thead',null,h('tr',null,h('th',null,'Stock price'),h('th',null,'Gross P&L'))),
          h('tbody',null,model.rows.map(row=>h('tr',{key:row.spot},h('td',null,cash(row.spot)),h('td',null,cash(row.pnl))))))))) :
        h('p',{className:'msg',role:'status'},'Enter valid prices, available cover and positive whole lot sizes.'),
      h('small',null,'NSE single-stock options are European-style and physically settled. Use the exchange-listed holiday-adjusted expiry. Broker delivery margins, taxes, fees, dividends and early exits are outside this gross expiry model.'),
      h('div',{className:'tools'},external('NSE stock-option specifications','https://www.nseindia.com/static/products-services/equity-derivatives-individual-securities'),
        external('NSE option chain','https://www.nseindia.com/option-chain'),
        external('NSE Clearing margin rules','https://www.nseclearing.in/risk-management/equity-derivatives/client-margin-reporting')));
  }

  const presets = {
    'Equity fund':{type:'investment',principal:'100000',monthly:'5000',rate:'10',years:'10'},
    'Deposit':{type:'investment',principal:'100000',monthly:'0',rate:'6',years:'5'},
    'Home loan':{type:'loan',principal:'3000000',monthly:'0',rate:'8.5',years:'20'},
    'Car loan':{type:'loan',principal:'800000',monthly:'0',rate:'9',years:'5'},
    'Custom investment':{type:'investment',principal:'100000',monthly:'0',rate:'0',years:'5'},
    'Custom loan':{type:'loan',principal:'100000',monthly:'0',rate:'0',years:'5'}
  };

  function project(values) {
    const principal=number(values.principal), years=number(values.years), annual=number(values.rate);
    const loan=values.type==='loan', monthly=loan?0:number(values.monthly);
    if ((!loan && values.type!=='investment') || ![principal,years,annual,monthly].every(Number.isFinite) ||
      principal<0 || monthly<0 || annual<=-100 || annual>100 || (loan && (annual<0||principal===0)) ||
      !Number.isInteger(years) || years<1 || years>60) return null;
    const months=12*years, rate=annual/1200;
    const emi=loan?(rate===0?principal/months:principal*rate/-Math.expm1(-months*Math.log1p(rate))):0;
    let balance=principal;
    const rows=[{year:0,balance}];
    for (let month=1;month<=months;month++){
      balance=loan?Math.max(0,balance+balance*rate-emi):balance*(1+rate)+monthly;
      if(loan && month===months)balance=0;
      if(month%12===0)rows.push({year:month/12,balance});
    }
    const paid=loan?emi*months:principal+monthly*months;
    if(![balance,emi,paid,...rows.map(row=>row.balance)].every(Number.isFinite))return null;
    return {loan,rows,balance,paid,emi,interest:loan?Math.max(0,paid-principal):balance-paid};
  }

  function Scenario({id, data, set, result}) {
    const edit=(name,value)=>set(old=>({...old,[name]:value}));
    return panel('Scenario '+id,'strategy-scenario strategy-scenario-'+id.toLowerCase(),
      h('label',null,'Scenario preset',h('select',{value:data.preset,onChange:e=>set({...presets[e.target.value],preset:e.target.value})},
        Object.keys(presets).map(name=>h('option',{key:name,value:name},name)))),
      h('div',{className:'gridform'},
        field(data.type==='loan'?'Principal borrowed (₹)':'Initial investment (₹)',data.principal,v=>edit('principal',v)),
        field('Annual rate (%)',data.rate,v=>edit('rate',v),{min:data.type==='loan'?0:-99.99,max:100}),
        field('Term (years)',data.years,v=>edit('years',v),{min:1,max:60,step:1}),
        data.type==='investment' && field('Month-end contribution (₹)',data.monthly,v=>edit('monthly',v))),
      result?h('dl',{className:'strategy-results'},
        metric(result.loan?'Monthly payment (EMI)':'Ending value',cash(result.loan?result.emi:result.balance)),
        metric(result.loan?'Total repayments':'Total invested',cash(result.paid)),
        metric(result.loan?'Total interest':'Investment gain or loss',cash(result.interest))) :
        h('p',{className:'msg',role:'status'},'Check amounts, annual rate and a term of 1–60 full years.'));
  }

  function GrowthChart({a,b}) {
    const hYears=Math.max(a.rows.at(-1).year,b.rows.at(-1).year);
    const max=Math.max(1,...a.rows.concat(b.rows).map(r=>r.balance));
    const points=rows=>rows.map(r=>[2+996*r.year/hYears,158-156*(r.balance/max)].join(',')).join(' ');
    return h('figure',{className:'series'},h('figcaption',null,h('strong',null,'Balance by year'),h('span',null,'₹ at year end')),
      h('div',{className:'series-grid'},h('div',{className:'series-axis'},h('span',{title:cash(max)},chartCash(max)),h('span',null,'₹0')),
        h('svg',{viewBox:'0 0 1000 160',preserveAspectRatio:'none',role:'img','aria-label':'Scenario A and B balances, in rupees, over the two terms'},
          [2,80,158].map(y=>h('line',{key:y,x1:0,x2:1000,y1:y,y2:y,className:'grid-line'})),
          h('polyline',{points:points(a.rows),className:'series-line'}),
          h('polyline',{points:points(b.rows),fill:'none',stroke:'#bba5ff',strokeWidth:2.5,strokeDasharray:'7 4',vectorEffect:'non-scaling-stroke'}))),
      h('div',{className:'series-dates'},h('span',null,'Start'),h('span',null,'Year '+hYears)),
      h('div',{className:'strategy-legend'},
        h('span',null,'Scenario A · '+(a.loan?'Loan balance':'Investment value')),
        h('span',null,'Scenario B · '+(b.loan?'Loan balance':'Investment value'))));
  }

  function Calculator() {
    const [left,setLeft]=scope.React.useState({...presets['Equity fund'],preset:'Equity fund'});
    const [right,setRight]=scope.React.useState({...presets['Home loan'],preset:'Home loan'});
    const a=project(left),b=project(right);
    return h('div',{className:'strategy-calculator'},
      h('details',{className:'muted'},h('summary',null,'How the calculation works'),h('p',null,'Preset rates are illustrative. Investments compound monthly with month-end contributions. Fixed-rate loans use equal monthly payments. Figures exclude taxes, fees and rate changes.')),
      h('div',{className:'grid'},h(Scenario,{id:'A',data:left,set:setLeft,result:a}),h(Scenario,{id:'B',data:right,set:setRight,result:b})),
      a && b && panel('Compare balances','strategy-comparison',
        h(GrowthChart,{a,b}),
        a.loan===b.loan && Number.isFinite(a.interest-b.interest) && h('dl',{className:'strategy-results'},
          metric(a.loan?'Total interest difference (A − B)':'Investment gain difference (A − B)',cash(a.interest-b.interest))),
        h('p',{className:'muted'},'Each line ends at the term entered for that scenario.'),
        h('details',null,h('summary',null,'Year-by-year balances'),h('div',{className:'tablewrap'},
          h('table',null,h('thead',null,h('tr',null,...['Year','A balance','B balance'].map(t=>h('th',{key:t},t)))),
            h('tbody',null,Array.from({length:Math.max(a.rows.length,b.rows.length)},(_,i)=>h('tr',{key:i},
              h('td',null,i),h('td',null,a.rows[i]?cash(a.rows[i].balance):'Term ended'),h('td',null,b.rows[i]?cash(b.rows[i].balance):'Term ended')))))))));
  }

  function OptionChainStudio({symbol, onSyncChain, onAddLeg}) {
    const {useEffect, useMemo, useRef, useState} = scope.React;
    const [result, setResult] = useState(null), [error, setError] = useState('');
    const [expiry, setExpiry] = useState(''), [expanded, expand] = useState(false);
    const syncedKey = useRef('');
    useEffect(() => {
      if (!symbol) { setResult(null); setError(''); return; }
      const abort = new AbortController();
      let timer;
      setResult(null); setError('');
      async function load() {
        try {
          const isIdx=['NIFTY','BANKNIFTY','FINNIFTY'].includes(String(symbol||'').toUpperCase());
          const url=isIdx?('/api/research/index-chain?symbol='+encodeURIComponent(symbol)):('/api/research/options-chain?symbol='+encodeURIComponent(symbol));
          const response = await fetch(url, {signal: abort.signal});
          const data = await response.json();
          if (!response.ok) throw Error(data.error || 'Exchange report unavailable.');
          if (!abort.signal.aborted) {
            setResult(data);
            if (data.refreshing) timer = setTimeout(load, 2500);
          }
        } catch (e) { if (!abort.signal.aborted) setError(e.message); }
      }
      load();
      return () => { clearTimeout(timer); abort.abort(); };
    }, [symbol]);

    const expiries = useMemo(() => [...new Set((result?.contracts || []).map(r => r.expiry))], [result]);
    const chosen = expiries.includes(expiry) ? expiry : expiries[0];
    const analysis = useMemo(() => {
      if (!result || !chosen || !scope.DeskMath?.analyzeChain) return null;
      return scope.DeskMath.analyzeChain(result.contracts, result.spot, chosen, 0.07, result.asOf);
    }, [result, chosen]);

    useEffect(() => {
      if (!result || !onSyncChain) return;
      if (!analysis && result.source === 'offline-spot-only' && Number.isFinite(result.spot)) {
        const key = `${symbol}:${result.asOf}:offline`;
        if (syncedKey.current === key) return;
        syncedKey.current = key;
        onSyncChain({symbol, asOf: result.asOf, spot: result.spot, dte: 15, lot: result.lot || (symbol === 'BANKNIFTY' ? 30 : symbol === 'FINNIFTY' ? 65 : 75), step: symbol === 'BANKNIFTY' ? 100 : 50, atmIv: 0.16, contracts: []});
        return;
      }
      if (!analysis) return;
      const key = `${symbol}:${result.asOf}:${chosen}`;
      if (syncedKey.current === key) return;
      syncedKey.current = key;
      const contracts = (result.contracts || []).filter(c => c.expiry === chosen);
      onSyncChain({
        symbol, asOf: result.asOf, spot: result.spot, expiry: chosen,
        dte: analysis.dte, lot: analysis.lot, step: analysis.step,
        atmIv: analysis.atmIv, maxPain: analysis.maxPain,
        callWall: analysis.maxCallOiStrike, putSupport: analysis.maxPutOiStrike,
        contracts
      });
    }, [symbol, result, chosen, analysis]);

    if (!symbol) return null;
    if (!result) return h('p', {className: 'muted', role: 'status'}, error || 'Checking NSE option chain for ' + symbol + '…');
    if (!analysis) return h('p', {className: 'muted'}, result.sourceNote || ('No unexpired option contracts listed for ' + symbol + ' in the ' + result.asOf + ' NSE report. Preset & AI strategies use verified spot & BSM pricing.'));

    const atmIndex = analysis.rows.findIndex(r => r.strike === analysis.atmStrike);
    const sliceStart = expanded ? 0 : Math.max(0, (atmIndex >= 0 ? atmIndex : 0) - 6);
    const sliceEnd = expanded ? analysis.rows.length : Math.min(analysis.rows.length, sliceStart + 13);
    const visible = analysis.rows.slice(sliceStart, sliceEnd);
    const maxOi = Math.max(1, analysis.maxCallOi || 0, analysis.maxPutOi || 0);
    const fmtInt = n => Number.isFinite(n) ? n.toLocaleString('en-IN') : '—';
    const fmtDec = (n, d = 2) => Number.isFinite(n) ? n.toFixed(d) : '—';
    const add = (contract, type, side) => {
      if (!contract || !onAddLeg) return;
      const theo = scope.DeskMath?.bsGreeks?.({type, spot: result.spot || contract.strike, strike: contract.strike, years: analysis.dte / 365, rate: 0.07, vol: analysis.atmIv || 0.2})?.price;
      onAddLeg({
        type, side, strike: contract.strike,
        premium: contract.close ?? (Number.isFinite(theo) ? Math.round(theo * 100) / 100 : 0),
        qty: 1, iv: contract.iv || analysis.atmIv || 0.2,
        priceSource: contract.close != null ? 'close' : 'theo'
      });
    };

    return h('div', {className: 'chain-studio'},
      h('div', {className: 'chain-toolbar'},
        h('label', null, 'Expiry',
          h('select', {value: chosen, onChange: e => { setExpiry(e.target.value); expand(false); }},
            expiries.map(d => h('option', {key: d, value: d}, d)))),
        h('div', {className: 'chain-meta'},
          h('span', null, 'NSE EOD · ' + result.asOf),
          external('Source report', result.source),
          result.refreshing && h('span', {className: 'muted'}, 'Refreshing…'))),
      h('div', {className: 'chain-kpis'},
        h('div', {className: 'chain-kpi'}, h('small', null, 'Spot'), h('strong', null, Number.isFinite(result.spot) ? cash(result.spot) : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'DTE / Lot'), h('strong', null, analysis.dte + 'd · ' + fmtInt(analysis.lot))),
        h('div', {className: 'chain-kpi'}, h('small', null, 'ATM IV'), h('strong', null, analysis.atmIv ? fmtDec(analysis.atmIv * 100, 1) + '%' : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'ATM Straddle'), h('strong', null, analysis.atmStraddle != null ? cash(analysis.atmStraddle) + (analysis.atmStraddlePct ? ' (' + fmtDec(analysis.atmStraddlePct, 1) + '%)' : '') : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'OI PCR'), h('strong', null, analysis.oiPcr != null ? fmtDec(analysis.oiPcr, 2) : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'Trades PCR'), h('strong', null, analysis.tradesPcr != null ? fmtDec(analysis.tradesPcr, 2) : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'Max Pain'), h('strong', null, analysis.maxPain != null ? cash(analysis.maxPain) : '—')),
        h('div', {className: 'chain-kpi'}, h('small', null, 'OI Walls (CE / PE)'), h('strong', null, (analysis.maxCallOiStrike ? fmtInt(analysis.maxCallOiStrike) : '—') + ' / ' + (analysis.maxPutOiStrike ? fmtInt(analysis.maxPutOiStrike) : '—')))),
      h('div', {className: 'tablewrap chain-table-wrap'},
        h('table', {className: 'chain-table'},
          h('thead', null, h('tr', null,
            h('th', null, 'CE OI'), h('th', null, 'IV / Δ'), h('th', null, 'Call ₹'), h('th', null, 'Trade CE'),
            h('th', {className: 'chain-strike-col'}, 'Strike'),
            h('th', null, 'Trade PE'), h('th', null, 'Put ₹'), h('th', null, 'IV / Δ'), h('th', null, 'PE OI'))),
          h('tbody', null, visible.map(r => {
            const isAtm = r.strike === analysis.atmStrike;
            const tags = [isAtm && 'ATM', r.strike === analysis.maxPain && 'Pain', r.strike === analysis.maxCallOiStrike && 'CE Wall', r.strike === analysis.maxPutOiStrike && 'PE Wall'].filter(Boolean);
            const cePct = r.ce?.interest ? Math.min(100, Math.round((r.ce.interest / maxOi) * 100)) : 0;
            const pePct = r.pe?.interest ? Math.min(100, Math.round((r.pe.interest / maxOi) * 100)) : 0;
            return h('tr', {key: r.strike, className: isAtm ? 'chain-atm-row' : undefined},
              h('td', {className: 'chain-oi-cell'},
                h('div', {className: 'chain-oi-bar chain-oi-ce', style: {width: cePct + '%'}}),
                h('span', null, fmtInt(r.ce?.interest))),
              h('td', {className: 'muted'}, (r.ce?.iv ? fmtDec(r.ce.iv * 100, 1) + '%' : '—') + ' · ' + fmtDec(r.ce?.delta, 2)),
              h('td', null, r.ce?.close != null ? cash(r.ce.close) : '—'),
              h('td', {className: 'chain-act'},
                h('button', {type: 'button', className: 'chain-btn buy', disabled: !r.ce, title: 'Buy CE ' + r.strike, onClick: () => add(r.ce, 'call', 'buy')}, '+B'),
                h('button', {type: 'button', className: 'chain-btn sell', disabled: !r.ce, title: 'Sell CE ' + r.strike, onClick: () => add(r.ce, 'call', 'sell')}, '-S')),
              h('td', {className: 'chain-strike-col'},
                h('strong', null, fmtInt(r.strike)),
                tags.length > 0 && h('small', null, tags.join(' · '))),
              h('td', {className: 'chain-act'},
                h('button', {type: 'button', className: 'chain-btn buy', disabled: !r.pe, title: 'Buy PE ' + r.strike, onClick: () => add(r.pe, 'put', 'buy')}, '+B'),
                h('button', {type: 'button', className: 'chain-btn sell', disabled: !r.pe, title: 'Sell PE ' + r.strike, onClick: () => add(r.pe, 'put', 'sell')}, '-S')),
              h('td', null, r.pe?.close != null ? cash(r.pe.close) : '—'),
              h('td', {className: 'muted'}, (r.pe?.iv ? fmtDec(r.pe.iv * 100, 1) + '%' : '—') + ' · ' + fmtDec(r.pe?.delta, 2)),
              h('td', {className: 'chain-oi-cell'},
                h('div', {className: 'chain-oi-bar chain-oi-pe', style: {width: pePct + '%'}}),
                h('span', null, fmtInt(r.pe?.interest))));
          })))),
      analysis.rows.length > 13 && h('button', {type: 'button', className: 'pill', onClick: () => expand(!expanded)},
        expanded ? 'Show ATM ±6 strikes' : 'Show all ' + analysis.rows.length + ' strikes'));
  }

  function IncomeAdvisor({symbol,spot,dte,iv,onApplyStrategy,onResolvedSpot}){
    const {useState,useEffect,useRef}=scope.React;
    const [targetPct,setTargetPct]=useState('2');
    const [data,setData]=useState(null);
    const [busy,setBusy]=useState(false);
    const [err,setErr]=useState('');
    const activeSym=(symbol||'NIFTY').toUpperCase();
    const lastSym=useRef(''),requestId=useRef(0);

    async function run(askAI=true,useExplicitSpot=false){
      const request=++requestId.current;
      setBusy(true);setErr('');
      try{
        const headers={'Content-Type':'application/json'};
        const res=await fetch('/api/ai/options-setup',{
          method:'POST',
          headers:{...headers,...(scope.__deskUser?{'X-Desk-User':scope.__deskUser}:{})},
          body:JSON.stringify({
            symbol:activeSym,
            spot:useExplicitSpot?(Number(spot)||undefined):undefined,
            dte:Number(dte)||20,
            iv:useExplicitSpot?(Number(iv)||undefined):undefined,
            targetMonthlyPct:Number(targetPct)||2,
            askAI
          })
        });
        const body=await res.json();
        if(request!==requestId.current)return;
        if(!res.ok)throw Error(body.error||'Unable to analyze options setups.');
        setData(body);
        if(!useExplicitSpot&&onResolvedSpot&&Number.isFinite(body.spot)){
          onResolvedSpot(body);
        }
      }catch(e){if(request===requestId.current)setErr(e.message);}finally{if(request===requestId.current)setBusy(false);}
    }

    useEffect(()=>{
      const symChanged=lastSym.current!==activeSym;
      lastSym.current=activeSym;
      if(symChanged)setData(null);
      run(false,!symChanged);
      return ()=>{requestId.current++;};
    },[activeSym]);

    const fmtInt=n=>Number.isFinite(n)?Math.round(n).toLocaleString('en-IN'):'—';
    return h('section',{className:'card jarvis-advisor'},
      h('header',{className:'advisor-head'},
        h('div',null,
          h('small',{className:'kicker'},'JARVIS / LOCAL LLM OPTIONS ARCHITECT'),
          h('h3',null,'Options scenarios · '+activeSym)),
        h('div',{className:'tools'},
          ['1.5','2','2.5','3'].map(v=>h('button',{key:v,type:'button',className:'pill','aria-pressed':targetPct===v,onClick:()=>setTargetPct(v)},v+'%/mo')),
          h('button',{type:'button',className:'btn',disabled:busy,onClick:()=>run(true,true)},busy?'Thinking…':'Generate LLM Playbook'))),
      err&&h('p',{className:'notice',role:'alert'},err),
      h('p',{className:'muted'},'Model scenarios use estimated premiums and margin. Monthly targets are hypothetical. Check contract details and potential losses before acting.'),
      data?.symbol===activeSym&&h('div',{className:'advisor-body'},
        h('div',{className:'advisor-meta'},
          h('span',{className:'jarvis-badge','data-tone':data.trend==='bullish'?'good':data.trend==='bearish'?'bad':'neutral'},'Trend: '+data.trend.toUpperCase()),
          h('span',{className:'jarvis-badge'},'RSI '+data.rsi+' · SMA20 '+(data.currency||'₹')+fmtInt(data.sma20)),
          data.support&&h('span',{className:'jarvis-badge'},'S/R '+(data.currency||'₹')+fmtInt(data.support)+' / '+(data.currency||'₹')+fmtInt(data.resistance)),
          data.indiaVix&&h('span',{className:'jarvis-badge'},'VIX '+data.indiaVix),
          data.pcr!=null&&h('span',{className:'jarvis-badge'},'PCR '+data.pcr),
          data.lotEstimated&&h('span',{className:'jarvis-badge','data-tone':'bad'},'Lot size estimated (no live chain)')),
        data.deliveryMarginWarning&&h('p',{className:'notice',role:'status'},'Expiry-week physical settlement alert: NSE single-stock options with <=5 DTE carry stepped-up broker delivery margin requirements.'),
        h('div',{className:'advisor-grid'},
          (data.strategies||[]).map(s=>{
            const cu=data.currency||'₹';
            const money=v=>v==null?'Uncapped':cu==='₹'?cash(v):'$'+Math.round(v).toLocaleString('en-US');
            return h('article',{key:s.id,className:'advisor-card'},
            h('div',{className:'advisor-card-top'},
              h('strong',null,s.name),
              h('span',{className:'jarvis-roi'},(s.monthlyRoiPct!=null?s.monthlyRoiPct.toFixed(2)+'%':'—')+'/mo')),
            h('p',{className:'muted'},s.thesis),
            h('div',{className:'advisor-metrics'},
              h('span',null,'POP: '+(s.popPct!=null?s.popPct+'%':'—')),
              h('span',null,'Max P: '+money(s.maxProfit)),
              h('span',null,'Max L: '+money(s.maxLoss)),
              h('span',null,'Margin: '+money(s.margin)),
              s.expectedValue!=null&&h('span',null,'EV: '+money(s.expectedValue)),
              s.cvar5!=null&&h('span',null,'5% Tail: '+money(s.cvar5))),
            s.breakevens?.length>0&&h('small',{className:'muted'},'BE: '+s.breakevens.map(b=>cu+fmtInt(b)).join(', ')+' · '+s.dte+' DTE · Lot '+s.lot),
            onApplyStrategy&&h('button',{type:'button',className:'pill',onClick:()=>onApplyStrategy(s,data)},'Load into Payoff Studio'));
          })),
        data.playbook&&data.playbook.blocks?.length>0&&h('div',{className:'jarvis-playbook'},
          h('div',{className:'playbook-kicker'},h('span',{className:'jarvis-orb'}),data.playbook.model==='deterministic-2pct-engine'?'Quant Execution Guide (Connect Local AI in System Console for custom LLM commentary)':'Local LLM Playbook ('+(data.playbook.model||'parallax')+')'),
          h('div',{className:'playbook-blocks'},data.playbook.blocks.map((b,i)=>h('div',{key:i},h('strong',null,b.heading),h('p',null,b.text)))))));
  }

  function TaxCalculator({defaultUsdInr=null}){
    const {useState}=scope.React;
    const [residency,setResidency]=useState('india_domestic');
    const [buyInr,setBuyInr]=useState('500000');
    const [sellInr,setSellInr]=useState('760000');
    const [dividendsInr,setDividendsInr]=useState('12000');
    const [assetType,setAssetType]=useState('equity_mf');
    const [priorLtcgUsedInr,setPriorLtcgUsed]=useState('0');
    const [buyUsd,setBuyUsd]=useState('10000');
    const [sellUsd,setSellUsd]=useState('14500');
    const [holdingMonths,setHoldingMonths]=useState('18');
    const [dividendsUsd,setDividendsUsd]=useState('220');
    const [buyFx,setBuyFx]=useState('82.0');
    const [sellFx,setSellFx]=useState(String(defaultUsdInr||84.85));
    const [indiaSlabPct,setIndiaSlabPct]=useState('30');
    const [surchargePct,setSurchargePct]=useState('0');
    const [hasW8Ben,setW8Ben]=useState(true);
    const [lrsThresholdInr,setLrsThreshold]=useState('1000000');
    const [remittedInr,setRemittedInr]=useState('1200000');
    const [filingStatus,setFiling]=useState('single');
    const [otherIncomeUsd,setOtherIncome]=useState('110000');
    const [qualifiedDividend,setQualDiv]=useState(true);
    const [stateTaxPct,setStateTax]=useState('5');
    const [holdsIndianMf,setHoldsIndianMf]=useState(false);
    const [copied,setCopied]=useState('');

    const out=scope.DeskMath?.calculateTax?scope.DeskMath.calculateTax({
      residency,buyInr:Number(buyInr),sellInr:Number(sellInr),dividendsInr:Number(dividendsInr),assetType,priorLtcgUsedInr:Number(priorLtcgUsedInr),
      buyUsd:Number(buyUsd),sellUsd:Number(sellUsd),holdingMonths:Number(holdingMonths),
      dividendsUsd:Number(dividendsUsd),buyFx:Number(buyFx),sellFx:Number(sellFx),
      indiaSlabPct:Number(indiaSlabPct),surchargePct:Number(surchargePct),hasW8Ben,
      lrsThresholdInr:Number(lrsThresholdInr),remittedInr:Number(remittedInr),
      filingStatus,otherIncomeUsd:Number(otherIncomeUsd),qualifiedDividend,
      stateTaxPct:Number(stateTaxPct),holdsIndianMfOrEtf:holdsIndianMf
    }):null;

    const fmtUsd=n=>Number.isFinite(n)?'$'+n.toLocaleString('en-US',{maximumFractionDigits:2}):'—';
    const fmtInr=n=>Number.isFinite(n)?'₹'+Math.round(n).toLocaleString('en-IN'):'—';
    const copySummary=()=>{
      if(!out)return;
      const lines=taxWorksheetRows(out).map(([k,v,n])=>k+': '+v+(n?' ('+n+')':''));
      Promise.resolve(navigator.clipboard?.writeText?.(lines.join('\n'))).then(()=>{
        setCopied('Copied tax summary');
        setTimeout(()=>setCopied(''),2500);
      }).catch(()=>{});
    };
    const downloadCsv=()=>{
      if(!out)return;
      const cell=x=>{let s=String(x??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
      const rows=taxWorksheetRows(out);
      const csv='\ufeff'+[['Field','Amount / Value','Rule / Reference'],...rows].map(r=>r.map(cell).join(',')).join('\r\n');
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='parallax-tax-'+out.residency+'.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };

    return h('div',{className:'card jarvis-command-card tax-calculator'},
      h('header',{className:'advisor-head'},
        h('div',null,
          h('small',{className:'kicker'},'INDIA DEFAULT · CROSS-BORDER & US TAX ENGINE'),
          h('h2',null,'India Domestic, India ↔ US & US Citizen Tax Calculator')),
        h('div',{className:'tools',role:'group','aria-label':'Tax residency profile'},
          h('button',{type:'button',className:'pill','aria-pressed':residency==='india_domestic',onClick:()=>setResidency('india_domestic')},'India: NSE / MF (₹ Default)'),
          h('button',{type:'button',className:'pill','aria-pressed':residency==='india_resident_us',onClick:()=>setResidency('india_resident_us')},'Investing from India → US'),
          h('button',{type:'button',className:'pill','aria-pressed':residency==='us_citizen',onClick:()=>setResidency('us_citizen')},'US Citizen / Resident'))),
      h('p',{className:'muted'},'Illustrative tax estimate. Check the exchange rates, holding period, treaty eligibility and tax year with a qualified adviser before filing.'),
      h('div',{className:'gridform options-params'},
        residency==='india_domestic'&&field('Purchase value (₹ INR)',buyInr,setBuyInr,{min:0,step:'any'}),
        residency==='india_domestic'&&field('Sale value (₹ INR)',sellInr,setSellInr,{min:0,step:'any'}),
        residency!=='india_domestic'&&field('Purchase cost ($ USD)',buyUsd,setBuyUsd,{min:0,step:'any'}),
        residency!=='india_domestic'&&field('Sale value ($ USD)',sellUsd,setSellUsd,{min:0,step:'any'}),
        field('Holding period (months)',holdingMonths,setHoldingMonths,{min:0,max:600,step:1}),
        residency==='india_domestic'&&field('Dividends received (₹ INR)',dividendsInr,setDividendsInr,{min:0,step:'any'}),
        residency!=='india_domestic'&&field('Dividends received ($ USD)',dividendsUsd,setDividendsUsd,{min:0,step:'any'}),
        residency==='india_domestic'&&h('label',null,'Asset Class',
          h('select',{value:assetType,onChange:e=>setAssetType(e.target.value)},
            h('option',{value:'equity_mf'},'Listed Equity / Equity MF (>12m LTCG 12.5%)'),
            h('option',{value:'debt_other'},'Debt / Gold ETF / Slab-Taxed Fund'))),
        residency==='india_domestic'&&field('Other LTCG used this FY (₹)',priorLtcgUsedInr,setPriorLtcgUsed,{min:0,max:125000,step:'any'}),
        residency==='india_resident_us'&&field('Purchase FX (₹ per $)',buyFx,setBuyFx,{min:1,step:'any'}),
        residency==='india_resident_us'&&field('Sale / current FX (₹ per $)',sellFx,setSellFx,{min:1,step:'any'}),
        (residency==='india_resident_us'||residency==='india_domestic')&&h('label',null,'India Marginal Slab (%)',
          h('select',{value:indiaSlabPct,onChange:e=>setIndiaSlabPct(e.target.value)},
            [['0','0% (Exempt)'],['5','5%'],['10','10%'],['15','15%'],['20','20%'],['30','30%']].map(([v,lbl])=>h('option',{key:v,value:v},lbl)))),
        residency==='india_resident_us'&&field('Annual LRS remitted (₹)',remittedInr,setRemittedInr,{min:0,step:'any'}),
        residency==='india_resident_us'&&h('label',null,'LRS TCS Threshold (₹)',
          h('select',{value:lrsThresholdInr,onChange:e=>setLrsThreshold(e.target.value)},
            h('option',{value:'1000000'},'₹10,00,000 (FY25-26+)'),
            h('option',{value:'700000'},'₹7,00,000 (Prior rule)'))),
        residency==='us_citizen'&&h('label',null,'IRS Filing Status',
          h('select',{value:filingStatus,onChange:e=>setFiling(e.target.value)},
            h('option',{value:'single'},'Single'),
            h('option',{value:'mfj'},'Married Filing Jointly'),
            h('option',{value:'hoh'},'Head of Household'))),
        residency==='us_citizen'&&field('Other annual income ($ USD)',otherIncomeUsd,setOtherIncome,{min:0,step:'any'}),
        residency==='us_citizen'&&field('State tax rate (%)',stateTaxPct,setStateTax,{min:0,max:15,step:0.1})),
      residency==='us_citizen'&&h('div',{className:'tools',role:'group','aria-label':'US State tax presets'},
        h('small',{className:'muted'},'State Presets:'),
        [['0','TX / FL / WA (0%)'],['5','Flat (5%)'],['9.3','CA (9.3%)'],['10.9','NY (10.9%)']].map(([r,lbl])=>
          h('button',{key:r,type:'button',className:'pill','aria-pressed':String(stateTaxPct)===r,onClick:()=>setStateTax(r)},lbl))),
      h('div',{className:'tools'},
        residency==='india_resident_us'&&h('label',{className:'check'},h('input',{type:'checkbox',checked:hasW8Ben,onChange:e=>setW8Ben(e.target.checked)}),'W-8BEN filed (25% US dividend DTAA)'),
        (residency==='india_resident_us'||residency==='india_domestic')&&h('label',null,'Surcharge ',
          h('select',{value:surchargePct,onChange:e=>setSurchargePct(e.target.value)},
            [['0','0%'],['10','10%'],['15','15%']].map(([v,l])=>h('option',{key:v,value:v},l)))),
        residency==='us_citizen'&&h('label',{className:'check'},h('input',{type:'checkbox',checked:qualifiedDividend,onChange:e=>setQualDiv(e.target.checked)}),'Qualified Dividends (0%/15%/20% LTCG brackets)'),
        residency==='us_citizen'&&h('label',{className:'check'},h('input',{type:'checkbox',checked:holdsIndianMf,onChange:e=>setHoldsIndianMf(e.target.checked)}),'Also holding Indian MFs / local ETFs (PFIC check)'),
        h('button',{type:'button',className:'pill',onClick:copySummary},copied||'Copy Summary'),
        h('button',{type:'button',className:'pill',onClick:downloadCsv},'Export Worksheet (.csv)'),
        h('button',{type:'button',className:'pill',onClick:()=>window.print()},'Print Dossier')),
      out&&h('div',{className:'tax-output'},
        h('div',{className:'advisor-meta'},
          h('span',{className:'jarvis-badge','data-tone':'good'},out.regimeLabel),
          h('span',{className:'jarvis-badge'},'Effective Rate: '+out.effectiveTaxRatePct.toFixed(1)+'%'),
          out.estateTaxAlert&&h('span',{className:'jarvis-badge','data-tone':'bad'},'Estate Tax Alert (>$60k USD)'),
          out.pficAlert&&h('span',{className:'jarvis-badge','data-tone':'bad'},'IRS PFIC Form 8621 Triggered')),
        out.residency==='india_domestic'
          ? h('dl',{className:'strategy-results'},
              h('div',{className:'strategy-metric'},h('dt',null,'Gross Capital Gain'),h('dd',{className:out.capitalGainInr>=0?'positive':'negative'},fmtInr(out.capitalGainInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Sec 112A Exemption Used'),h('dd',null,fmtInr(out.ltcgExemptionUsedInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Taxable Gain'),h('dd',null,fmtInr(out.taxableGainInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Capital Gains Tax (incl. Cess)'),h('dd',null,fmtInr(out.cgTaxInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Dividend Tax (Slab + Cess)'),h('dd',null,fmtInr(out.divTaxInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Total Tax / Net Profit'),h('dd',{className:out.netProfitInr>=0?'positive':'negative'},fmtInr(out.totalFinalTaxInr)+' · Net '+fmtInr(out.netProfitInr))))
          : out.residency==='india_resident_us'
          ? h('dl',{className:'strategy-results'},
              h('div',{className:'strategy-metric'},h('dt',null,'USD Capital Gain'),h('dd',{className:out.capitalGainUsd>=0?'positive':'negative'},fmtUsd(out.capitalGainUsd))),
              h('div',{className:'strategy-metric'},h('dt',null,'INR Capital Gain (incl. FX)'),h('dd',{className:out.capitalGainInr>=0?'positive':'negative'},fmtInr(out.capitalGainInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Rule 115 FX Gain Share'),h('dd',null,fmtInr(out.fxComponentInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'India Capital Gains Tax'),h('dd',null,fmtInr(out.cgTaxInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'US Div Withheld (FTC Credit)'),h('dd',null,fmtInr(out.usDivWithheldInr)+' ('+fmtUsd(out.usDivWithheldUsd)+')')),
              h('div',{className:'strategy-metric'},h('dt',null,'Extra India Tax on Dividends'),h('dd',null,fmtInr(out.indiaNetDivTaxInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'LRS 20% TCS (Refundable)'),h('dd',null,fmtInr(out.tcsInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Total Final Tax / Net Profit'),h('dd',null,fmtInr(out.totalFinalTaxInr)+' · Net '+fmtInr(out.netProfitInr))))
          : h('dl',{className:'strategy-results'},
              h('div',{className:'strategy-metric'},h('dt',null,'Capital Gain'),h('dd',{className:out.capitalGainUsd>=0?'positive':'negative'},fmtUsd(out.capitalGainUsd))),
              h('div',{className:'strategy-metric'},h('dt',null,'Federal Cap Gains Tax'),h('dd',null,fmtUsd(out.fedCgTax))),
              h('div',{className:'strategy-metric'},h('dt',null,'Federal Dividend Tax'),h('dd',null,fmtUsd(out.fedDivTax))),
              h('div',{className:'strategy-metric'},h('dt',null,'NIIT (3.8% Medicare)'),h('dd',null,fmtUsd(out.niitTax))),
              h('div',{className:'strategy-metric'},h('dt',null,'State Tax'),h('dd',null,fmtUsd(out.stateTaxUsd))),
              h('div',{className:'strategy-metric'},h('dt',null,'Total Tax ($ / ₹)'),h('dd',null,fmtUsd(out.totalTaxUsd)+' · '+fmtInr(out.totalTaxInr))),
              h('div',{className:'strategy-metric'},h('dt',null,'Net Post-Tax Profit'),h('dd',{className:out.netProfitUsd>=0?'positive':'negative'},fmtUsd(out.netProfitUsd)))),
        h('ul',{className:'tax-notes'},out.notes.map((n,i)=>h('li',{key:i,className:/Alert/i.test(n)?'note-banner note-alert':'note-banner'},n))),
        h('p',{className:'muted',style:{marginTop:'10px',fontSize:'.8rem'}},'Tax Planning Disclaimer: Illustrative estimates under India Finance Act 2024/2025 & IRS TY 2025 brackets. Verify Schedule FA, Form 67, Form 1040, or Form 8621 filings with a qualified CA / CPA.')));
  }

  function taxWorksheetRows(out){
    if(!out)return [];
    const usd=n=>Number.isFinite(n)?'$'+n.toFixed(2):'0';
    const inr=n=>Number.isFinite(n)?'INR '+Math.round(n):'0';
    const common=[['Profile',out.residency,'Regime classification'],['Tax Classification',out.regimeLabel,out.isLongTerm?'Long-term':'Short-term'],['Effective Tax Rate',out.effectiveTaxRatePct.toFixed(2)+'%','Tax / gross gain + dividends']];
    if(out.residency==='india_domestic'){
      return [...common,['Gross Capital Gain',inr(out.capitalGainInr),'Sale minus purchase INR'],['Sec 112A Exemption Applied',inr(out.ltcgExemptionUsedInr),'Up to INR 1,25,000 FY25-26'],['Taxable Capital Gain',inr(out.taxableGainInr),'After exemption'],['Capital Gains Tax (incl. Surcharge+Cess)',inr(out.cgTaxInr),'12.5% LTCG / 20% 111A STCG'],['Dividend Tax (Slab+Cess)',inr(out.divTaxInr),'Marginal slab rate'],['Total Tax Payable',inr(out.totalFinalTaxInr),'Final tax liability'],['Net Post-Tax Profit',inr(out.netProfitInr),'Gross profit minus tax']];
    }
    if(out.residency==='india_resident_us'){
      return [...common,['Purchase / Sale USD',usd(out.buyUsd)+' -> '+usd(out.sellUsd),'Buy FX '+out.buyFx+' / Sell FX '+out.sellFx],['USD Capital Gain',usd(out.capitalGainUsd),'USD price appreciation'],['INR Capital Gain (incl. FX)',inr(out.capitalGainInr),'Rule 115 SBI TTBR conversion'],['Rule 115 FX Gain Component',inr(out.fxComponentInr),'Currency portion of gain'],['India Capital Gains Tax',inr(out.cgTaxInr),out.isLongTerm?'12.5% >24m + Cess':'Slab <=24m + Cess'],['US Dividend Withholding (W-8BEN)',inr(out.usDivWithheldInr)+' ('+usd(out.usDivWithheldUsd)+')','Claim via Form 67 FTC'],['Extra India Tax on Dividends',inr(out.indiaNetDivTaxInr),'Net after DTAA credit'],['LRS 20% TCS (Refundable)',inr(out.tcsInr),'Credit against ITR / Advance Tax'],['Total Final Tax',inr(out.totalFinalTaxInr),'Cap gains + net div + US withheld'],['Net Post-Tax Profit',inr(out.netProfitInr),'Net INR gain'],['US Estate Tax Exposure Alert',out.estateTaxAlert?'TRIGGERED (>$60k)':'Within $60k','US NRA situs threshold']];
    }
    return [...common,['Filing Status / Other Income',out.filingStatus.toUpperCase()+' / '+usd(out.otherIncome),'Std deduction '+usd(out.stdDed)],['USD Capital Gain',usd(out.capitalGainUsd),'Hold '+out.holdingThresholdMonths+'m threshold'],['Federal Cap Gains Tax',usd(out.fedCgTax),'0%/15%/20% LTCG or ordinary'],['Federal Dividend Tax',usd(out.fedDivTax),'Qualified or ordinary'],['NIIT (3.8% Medicare)',usd(out.niitTax),'Above $200k/$250k MAGI'],['State Tax',usd(out.stateTaxUsd),'State marginal estimate'],['Total Federal + State Tax',usd(out.totalTaxUsd)+' ('+inr(out.totalTaxInr)+')','Combined liability'],['Net Post-Tax Profit',usd(out.netProfitUsd),'After federal, NIIT & state'],['IRS Form 8621 PFIC Alert',out.pficAlert?'TRIGGERED':'Not flagged','Indian MFs/local ETFs']];
  }

  if(typeof module!=='undefined' && module.exports)module.exports={monthlyPlan,project,taxWorksheetRows};
  else scope.StrategyTools={Monthlies,Calculator,OptionChainStudio,IncomeAdvisor,TaxCalculator,taxWorksheetRows};
})(globalThis);
